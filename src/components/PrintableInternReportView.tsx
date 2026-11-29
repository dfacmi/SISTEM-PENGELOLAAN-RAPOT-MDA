import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Maximize2, Minimize2, PlayCircle, Printer } from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import {
  BrandingTemplateConfig,
  InternDailyLog,
  InternDivision,
  InternDivisionScheduleItem,
  InternDivisionSubbab,
  InternStudentPlacement,
  MdaDatabase,
} from '../types/mda';
import { formatRupiah } from '../utils/grading';
import { normalizeDisplayImageUrl } from '../utils/imageHelper';
import {
  buildMutabaahMatrixData,
  computeInternTrackerStats,
  computeStudentDivisionCompetence,
  computeTilawahProgress,
  formatMagangPeriodRange,
  formatMonthYearIndonesia,
  formatTanggalIndonesia,
  formatTanggalShort,
  getAvailableLogMonths,
  getCurrentYearMonthLocal,
  getDaysInYearMonth,
  getInternTargetKey,
  getStudentPlacement,
  INTERN_HOURLY_BLOCK_DEFS,
  type MutabaahMatrixResult,
  normalizeExternalMediaUrl,
  resolveInternHalamanPerJuz,
  resolveInternProgramConfig,
  resolveInternTrackerItems,
  resolveLogTilawahHalaman,
  resolveStudentRelevantDivisions,
} from '../utils/internship';
import { getThemeStyles, mergeTemplateConfig } from '../utils/theme';
import { MdaLogo } from './MdaLogo';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const PDF_FONT_FAMILY = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const ScaledA4Page: React.FC<{
  scale: number;
  pageNumber: number;
  totalPages: number;
  children: React.ReactNode;
}> = ({ scale, pageNumber, totalPages, children }) => (
  <div className="print:block">
    <div className="no-print text-center mb-1.5 sm:hidden">
      <span className="inline-block px-3 py-0.5 rounded-full bg-white/90 border border-slate-300 text-xs font-semibold text-slate-700 tabular-nums">
        Halaman {pageNumber} / {totalPages}
      </span>
    </div>
    <div
      className="a4-scale-outer relative mx-auto rounded-lg sm:rounded-none shadow-xl print:shadow-none overflow-hidden bg-white"
      style={{
        width: `${A4_WIDTH_PX * scale}px`,
        height: `${A4_HEIGHT_PX * scale}px`,
      }}
    >
      <div
        className="a4-scale-inner origin-top-left"
        style={{
          width: `${A4_WIDTH_PX}px`,
          height: `${A4_HEIGHT_PX}px`,
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  </div>
);

async function waitForImagesInElement(el: HTMLElement): Promise<void> {
  const imgs = Array.from(el.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
}

async function inlineExternalImagesForPdf(el: HTMLElement): Promise<() => void> {
  const imgs = Array.from(el.querySelectorAll('img'));
  const restorations: Array<{ img: HTMLImageElement; prevSrc: string }> = [];

  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') || '';
      if (!/^https?:\/\//i.test(src)) return;
      try {
        let res: Response | null = null;
        try {
          res = await fetch(`/api/image-proxy?url=${encodeURIComponent(src)}`);
          if (!res.ok) res = null;
        } catch {
          res = null;
        }
        if (!res) {
          res = await fetch(src, { mode: 'cors' });
          if (!res.ok) return;
        }
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read error'));
          reader.readAsDataURL(blob);
        });
        if (dataUrl.startsWith('data:')) {
          restorations.push({ img, prevSrc: src });
          img.setAttribute('src', dataUrl);
        }
      } catch {
        // Keep original src if unavailable
      }
    })
  );

  if (restorations.length > 0) {
    await waitForImagesInElement(el);
  }

  return () => {
    for (const item of restorations) {
      item.img.setAttribute('src', item.prevSrc);
    }
  };
}

function normalizePdfLinkUrl(rawUrl?: string | null): string {
  return normalizeExternalMediaUrl(rawUrl);
}

export type JadwalStageStatus = 'tercapai' | 'berjalan' | 'terjadwal';

export interface DivisionJadwalStats {
  stages: Array<{
    item: InternDivisionScheduleItem;
    status: JadwalStageStatus;
  }>;
  doneCount: number;
  inProgressCount: number;
  totalCount: number;
  pct: number;
}

export function computeDivisionJadwalStats(
  div: InternDivision,
  placement: InternStudentPlacement,
  divLogsCount: number,
  compCount: number,
  totalSubbabCount: number
): DivisionJadwalStats {
  const totalCount = div.jadwalMateri.length;
  if (totalCount === 0) {
    return { stages: [], doneCount: 0, inProgressCount: 0, totalCount: 0, pct: 0 };
  }

  const checkedSet = new Set(placement.completedJadwalIds || []);
  const hasExplicitChecked = div.jadwalMateri.some((jm) => checkedSet.has(jm.id));

  let stages: Array<{ item: InternDivisionScheduleItem; status: JadwalStageStatus }>;
  if (hasExplicitChecked) {
    let firstUncheckedMarkedRunning = false;
    stages = div.jadwalMateri.map((jm) => {
      if (checkedSet.has(jm.id)) {
        return { item: jm, status: 'tercapai' as const };
      }
      if (!firstUncheckedMarkedRunning && (divLogsCount > 0 || compCount > 0)) {
        firstUncheckedMarkedRunning = true;
        return { item: jm, status: 'berjalan' as const };
      }
      return { item: jm, status: 'terjadwal' as const };
    });
  } else {
    const dayRatio = div.durasiHari > 0 ? divLogsCount / div.durasiHari : 0;
    const subbabRatio = totalSubbabCount > 0 ? compCount / totalSubbabCount : 0;
    const progressRatio = Math.max(0, Math.min(1, Math.max(dayRatio, subbabRatio)));
    const hasActivity = divLogsCount > 0 || compCount > 0;

    stages = div.jadwalMateri.map((jm, idx) => {
      const thresholdDone = (idx + 1) / totalCount;
      const thresholdStart = idx / totalCount;
      if (hasActivity && progressRatio >= thresholdDone - 0.001) {
        return { item: jm, status: 'tercapai' as const };
      }
      if (hasActivity && (progressRatio > thresholdStart || idx === 0)) {
        return { item: jm, status: 'berjalan' as const };
      }
      return { item: jm, status: 'terjadwal' as const };
    });
  }

  const doneCount = stages.filter((s) => s.status === 'tercapai').length;
  const inProgressCount = stages.filter((s) => s.status === 'berjalan').length;
  const pct = Math.round((doneCount / totalCount) * 100);
  return { stages, doneCount, inProgressCount, totalCount, pct };
}

export interface DivisionTargetStats {
  tercapaiCount: number;
  prosesCount: number;
  belumCount: number;
  totalCount: number;
  pct: number;
}

export function computeDivisionTargetStats(
  div: InternDivision,
  placement: InternStudentPlacement
): DivisionTargetStats {
  const totalCount = div.targetHasil.length;
  if (totalCount === 0) {
    return { tercapaiCount: 0, prosesCount: 0, belumCount: 0, totalCount: 0, pct: 0 };
  }
  let tercapaiCount = 0;
  let prosesCount = 0;
  let belumCount = 0;
  div.targetHasil.forEach((_, idx) => {
    const status = placement.targetRealizations?.[getInternTargetKey(div.id, idx)]?.status || 'belum';
    if (status === 'tercapai') tercapaiCount += 1;
    else if (status === 'proses') prosesCount += 1;
    else belumCount += 1;
  });
  const pct = Math.round((tercapaiCount / totalCount) * 100);
  return { tercapaiCount, prosesCount, belumCount, totalCount, pct };
}

function estimateTwoColJournalRowHeightPx(log: InternDailyLog): number {
  const kejadianText = (log.kejadianPenting || '').trim();
  const kejadianLeftHeight = kejadianText
    ? Math.max(1, Math.ceil(kejadianText.length / 22)) * 16 + 26
    : 0;
  const tilawahHalaman = resolveLogTilawahHalaman(log);
  const hasDivisionBadge = Boolean(log.divisionName);
  const hasScheduleBadge =
    Array.isArray(log.completedScheduleIds) && log.completedScheduleIds.length > 0;
  const leftHeight =
    68 +
    (tilawahHalaman > 0 ? 22 : 0) +
    (hasDivisionBadge ? 24 : 0) +
    (hasScheduleBadge ? 22 : 0) +
    kejadianLeftHeight;

  const subbabCount = Array.isArray(log.completedSubbabIds) ? log.completedSubbabIds.length : 0;
  const subbabStripHeight = subbabCount > 0 ? Math.ceil(subbabCount / 3) * 18 + 20 : 0;

  let blockLinesHeight = 0;
  for (const def of INTERN_HOURLY_BLOCK_DEFS) {
    const val = (log.hourlyBlocks?.[def.key] || '').trim();
    if (!val) continue;
    const lines = Math.max(1, Math.ceil(val.length / 56));
    blockLinesHeight += lines * 16.5 + 8;
  }
  if (blockLinesHeight === 0) blockLinesHeight = 32;

  const noteText = (log.catatanPembimbing || '').trim();
  const noteHeight = noteText
    ? Math.max(1, Math.ceil(noteText.length / 56)) * 16 + 26
    : 0;

  const fotoCount = Array.isArray(log.fotoUrls) ? log.fotoUrls.filter(Boolean).slice(0, 2).length : 0;
  const photoHeight = fotoCount > 0 ? 120 : 0;
  const videoHeight = normalizeExternalMediaUrl(log.videoUrl) ? 38 : 0;

  return (
    Math.max(
      leftHeight,
      subbabStripHeight + blockLinesHeight + noteHeight + photoHeight + videoHeight
    ) + 26
  );
}

type LpjBlockSpec =
  | {
      kind: 'div_header';
      div: InternDivision;
      isFirstDivision: boolean;
      estimatedHeight: number;
    }
  | {
      kind: 'div_subbabs';
      div: InternDivision;
      rows: InternDivisionSubbab[];
      startIndex: number;
      estimatedHeight: number;
    }
  | {
      kind: 'div_jadwal';
      div: InternDivision;
      rows: InternDivisionScheduleItem[];
      startIndex: number;
      estimatedHeight: number;
    }
  | {
      kind: 'div_targets';
      div: InternDivision;
      rows: Array<{ target: string; targetIndex: number }>;
      estimatedHeight: number;
    };

function estimateSubbabRowHeightPx(sb: InternDivisionSubbab): number {
  const nameLines = Math.max(1, Math.ceil((sb.nama || '').length / 24));
  const descLines = Math.max(1, Math.ceil((sb.tugasUtama || '').length / 44));
  return Math.max(26, Math.max(nameLines, descLines) * 16 + 12);
}

function estimateJadwalRowHeightPx(jm: InternDivisionScheduleItem): number {
  const perLines = Math.max(1, Math.ceil((jm.periode || '').length / 18));
  const matLines = Math.max(1, Math.ceil((jm.materi || '').length / 44));
  return Math.max(26, Math.max(perLines, matLines) * 16 + 12);
}

function estimateTargetRowHeightPx(
  target: string,
  divId: string,
  targetIndex: number,
  placement: InternStudentPlacement
): number {
  const real = placement.targetRealizations?.[getInternTargetKey(divId, targetIndex)];
  const realText = [real?.realisasi, real?.catatanPembimbing ? `Catatan: ${real.catatanPembimbing}` : '']
    .filter(Boolean)
    .join(' ');
  const tLines = Math.max(1, Math.ceil(target.length / 32));
  const rLines = Math.max(1, Math.ceil(realText.length / 30));
  return Math.max(28, Math.max(tLines, rLines) * 16 + 14);
}

function buildAtomicLpjBlocksForDivision(
  div: InternDivision,
  isFirstDivision: boolean,
  placement: InternStudentPlacement
): LpjBlockSpec[] {
  const blocks: LpjBlockSpec[] = [];

  // 1. Division Header + 3 Donut Charts + Tim/SOP + optional Custom Target
  let headerH = 198; // title bar + 3 donut cards (~124px) + padding
  if (div.pembagianTim) {
    headerH += Math.max(1, Math.ceil(div.pembagianTim.length / 76)) * 16 + 16;
  }
  if (div.catatanSop) {
    headerH += Math.max(1, Math.ceil(div.catatanSop.length / 76)) * 16 + 16;
  }
  if (isFirstDivision && placement.customTarget) {
    headerH += Math.max(1, Math.ceil(placement.customTarget.length / 74)) * 16 + 24;
  }
  blocks.push({
    kind: 'div_header',
    div,
    isFirstDivision,
    estimatedHeight: headerH,
  });

  // 2. Subbab Tugas table (chunked cleanly if > ~420px per chunk)
  if (div.subbabs.length > 0) {
    let chunk: InternDivisionSubbab[] = [];
    let chunkStart = 0;
    let chunkH = 54; // Section title + table thead
    div.subbabs.forEach((sb, idx) => {
      const rH = estimateSubbabRowHeightPx(sb);
      if (chunk.length > 0 && chunkH + rH > 460) {
        blocks.push({
          kind: 'div_subbabs',
          div,
          rows: chunk,
          startIndex: chunkStart,
          estimatedHeight: chunkH + 12,
        });
        chunk = [sb];
        chunkStart = idx;
        chunkH = 54 + rH;
      } else {
        chunk.push(sb);
        chunkH += rH;
      }
    });
    if (chunk.length > 0) {
      blocks.push({
        kind: 'div_subbabs',
        div,
        rows: chunk,
        startIndex: chunkStart,
        estimatedHeight: chunkH + 12,
      });
    }
  }

  // 3. Jadwal Pembelajaran & Progres Materi table
  if (div.jadwalMateri.length > 0) {
    let chunk: InternDivisionScheduleItem[] = [];
    let chunkStart = 0;
    let chunkH = 54;
    div.jadwalMateri.forEach((jm, idx) => {
      const rH = estimateJadwalRowHeightPx(jm);
      if (chunk.length > 0 && chunkH + rH > 420) {
        blocks.push({
          kind: 'div_jadwal',
          div,
          rows: chunk,
          startIndex: chunkStart,
          estimatedHeight: chunkH + 12,
        });
        chunk = [jm];
        chunkStart = idx;
        chunkH = 54 + rH;
      } else {
        chunk.push(jm);
        chunkH += rH;
      }
    });
    if (chunk.length > 0) {
      blocks.push({
        kind: 'div_jadwal',
        div,
        rows: chunk,
        startIndex: chunkStart,
        estimatedHeight: chunkH + 12,
      });
    }
  }

  // 4. Target Hasil & Realisasi table
  if (div.targetHasil.length > 0) {
    let chunk: Array<{ target: string; targetIndex: number }> = [];
    let chunkH = 54;
    div.targetHasil.forEach((target, tIdx) => {
      const rH = estimateTargetRowHeightPx(target, div.id, tIdx, placement);
      if (chunk.length > 0 && chunkH + rH > 420) {
        blocks.push({
          kind: 'div_targets',
          div,
          rows: chunk,
          estimatedHeight: chunkH + 12,
        });
        chunk = [{ target, targetIndex: tIdx }];
        chunkH = 54 + rH;
      } else {
        chunk.push({ target, targetIndex: tIdx });
        chunkH += rH;
      }
    });
    if (chunk.length > 0) {
      blocks.push({
        kind: 'div_targets',
        div,
        rows: chunk,
        estimatedHeight: chunkH + 12,
      });
    }
  }

  return blocks;
}

interface InternPageSpec {
  type: 'summary' | 'matrix_full' | 'lpj_division' | 'journal';
  logs: InternDailyLog[];
  lpjBlocks?: LpjBlockSpec[];
  isFirstLpjPage?: boolean;
  showSignature: boolean;
}

function buildInternPdfPages(
  logs: InternDailyLog[],
  itemsCount: number,
  relevantDivisions: InternDivision[],
  placement: InternStudentPlacement
): InternPageSpec[] {
  const fullMatrixOnPage1 = itemsCount <= 10;
  const pageBudget = 900;
  const signatureNeededPx = 185;

  const pages: InternPageSpec[] = [
    {
      type: 'summary',
      logs: [],
      showSignature: false,
    },
  ];

  // If custom tracker has >10 items, place both halves (1-15 & 16-30/31) together on Page 2
  if (!fullMatrixOnPage1) {
    pages.push({
      type: 'matrix_full',
      logs: [],
      showSignature: false,
    });
  }

  // Paginate atomic LPJ Division blocks
  if (relevantDivisions.length > 0) {
    const allBlocks: LpjBlockSpec[] = [];
    relevantDivisions.forEach((div, dIdx) => {
      allBlocks.push(...buildAtomicLpjBlocksForDivision(div, dIdx === 0, placement));
    });

    let currentBlocks: LpjBlockSpec[] = [];
    let usedPx = 0;
    let isFirstLpjPage = true;

    for (let i = 0; i < allBlocks.length; i++) {
      const blk = allBlocks[i];
      const nextBlk = allBlocks[i + 1];
      // Prevent orphaned div_header at bottom of page without its first table
      const minFollowOnSamePage =
        blk.kind === 'div_header' && nextBlk && nextBlk.div.id === blk.div.id ? 120 : 0;

      if (
        currentBlocks.length > 0 &&
        usedPx + blk.estimatedHeight + minFollowOnSamePage > pageBudget
      ) {
        pages.push({
          type: 'lpj_division',
          logs: [],
          lpjBlocks: currentBlocks,
          isFirstLpjPage,
          showSignature: false,
        });
        isFirstLpjPage = false;
        currentBlocks = [blk];
        usedPx = blk.estimatedHeight;
      } else {
        currentBlocks.push(blk);
        usedPx += blk.estimatedHeight;
      }
    }

    if (currentBlocks.length > 0) {
      const canPutSignatureHere = logs.length === 0 && usedPx + signatureNeededPx <= pageBudget;
      pages.push({
        type: 'lpj_division',
        logs: [],
        lpjBlocks: currentBlocks,
        isFirstLpjPage,
        showSignature: canPutSignatureHere,
      });
      if (logs.length === 0 && !canPutSignatureHere) {
        pages.push({
          type: 'journal',
          logs: [],
          showSignature: true,
        });
      }
    }
  }

  // Paginate Daily Journal rows
  if (logs.length === 0) {
    if (relevantDivisions.length === 0) {
      pages.push({
        type: 'journal',
        logs: [],
        showSignature: true,
      });
    }
    return pages;
  }

  let currentLogs: InternDailyLog[] = [];
  let usedPx = 0;

  for (const log of logs) {
    const rowH = Math.min(pageBudget - 40, estimateTwoColJournalRowHeightPx(log));
    if (currentLogs.length > 0 && usedPx + rowH > pageBudget) {
      pages.push({
        type: 'journal',
        logs: currentLogs,
        showSignature: false,
      });
      currentLogs = [log];
      usedPx = rowH;
    } else {
      currentLogs.push(log);
      usedPx += rowH;
    }
  }

  if (currentLogs.length > 0) {
    const fitsSignature = usedPx + signatureNeededPx <= pageBudget;
    pages.push({
      type: 'journal',
      logs: currentLogs,
      showSignature: fitsSignature,
    });
    if (!fitsSignature) {
      pages.push({
        type: 'journal',
        logs: [],
        showSignature: true,
      });
    }
  }

  return pages;
}

const MiniLpjDonutCard: React.FC<{
  title: string;
  pct: number;
  primaryText: string;
  secondaryText: string;
  accentColor: string;
  darkColor: string;
  compact?: boolean;
}> = ({ title, pct, primaryText, secondaryText, accentColor, darkColor, compact = false }) => {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const r = 22;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (safePct / 100) * c;

  return (
    <div
      className={`bg-white/95 border border-[#728C81] rounded-xl flex flex-col items-center text-center justify-between gap-1 min-w-0 ${
        compact ? 'px-2 py-2' : 'px-2.5 py-2'
      }`}
    >
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 leading-tight break-words w-full">
        {title}
      </div>
      <div className="relative w-[54px] h-[54px] shrink-0">
        <svg viewBox="0 0 60 60" className="w-full h-full -rotate-90">
          <circle cx="30" cy="30" r={r} fill="none" stroke="#e2e8f0" strokeWidth="7" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={accentColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div
          className="absolute inset-0 flex items-center justify-center text-[12px] font-extrabold tabular-nums"
          style={{ color: darkColor }}
        >
          {safePct}%
        </div>
      </div>
      <div className="leading-snug w-full min-w-0">
        <div className="text-[11px] font-bold text-slate-950 tabular-nums break-words">
          {primaryText}
        </div>
        <div className="text-[9.5px] text-slate-500 tabular-nums break-words">
          {secondaryText}
        </div>
      </div>
    </div>
  );
};

const MatrixBlockTable: React.FC<{
  matrix: MutabaahMatrixResult;
  darkPill: string;
  summaryHeaderLabel: string;
  fullMonthRowsByItemId?: Map<string, { yesCount: number; answeredCount: number }>;
}> = ({ matrix, darkPill, summaryHeaderLabel, fullMonthRowsByItemId }) => {
  const startDay = matrix.dayNumbers[0] || 1;
  const endDay = matrix.dayNumbers[matrix.dayNumbers.length - 1] || startDay;

  return (
    <table
      className="w-full table-fixed border-collapse text-[11px] bg-white"
      style={{ fontFamily: PDF_FONT_FAMILY }}
    >
      <thead>
        <tr className="text-white" style={{ backgroundColor: darkPill }}>
          <th
            rowSpan={2}
            className="border border-slate-500 px-1 py-1 text-center font-bold w-[26px]"
          >
            No
          </th>
          <th
            rowSpan={2}
            className="border border-slate-500 px-2 py-1 text-left font-bold w-[206px]"
          >
            Kegiatan Ibadah &amp; Amal
          </th>
          <th
            colSpan={matrix.dayNumbers.length}
            className="border border-slate-500 px-1 py-0.5 text-center font-bold tracking-wide text-[#1DF27A]"
          >
            Tanggal {startDay} – {endDay} ({matrix.monthLabel})
          </th>
          <th
            rowSpan={2}
            className="border border-slate-500 px-1 py-1 text-center font-bold w-[92px] leading-tight"
          >
            {summaryHeaderLabel}
          </th>
        </tr>
        <tr className="bg-[#163842] text-white">
          {matrix.dayNumbers.map((d) => {
            const hasLog = Boolean(matrix.logByDay[d]);
            return (
              <th
                key={d}
                className={`border border-slate-500 py-0.5 px-0 text-center font-bold tabular-nums text-[10.5px] ${
                  hasLog ? 'text-[#1DF27A]' : 'text-slate-200'
                }`}
              >
                {d}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {matrix.rows.map((row, idx) => {
          const fullRow = fullMonthRowsByItemId?.get(row.item.id);
          const displayYes = fullRow ? fullRow.yesCount : row.yesCount;
          const displayAnswered = fullRow ? fullRow.answeredCount : row.answeredCount;
          const rowPct =
            displayAnswered > 0 ? Math.round((displayYes / displayAnswered) * 100) : 0;

          return (
            <tr key={row.item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'}>
              <td className="border border-slate-300 px-1 py-1 text-center font-bold text-slate-600 tabular-nums">
                {row.no}
              </td>
              <td className="border border-slate-300 px-2 py-1 font-semibold text-slate-900 whitespace-normal break-words leading-snug">
                {row.item.label}
              </td>
              {row.cells.map((cell, cIdx) => {
                const dNum = matrix.dayNumbers[cIdx];
                return (
                  <td
                    key={`${row.item.id}-${dNum}`}
                    className={`border border-slate-300 py-1 px-0 text-center font-bold tabular-nums ${
                      cell === 'yes'
                        ? 'bg-emerald-50 text-emerald-700'
                        : cell === 'no'
                          ? 'bg-rose-50 text-rose-600'
                          : 'text-slate-300'
                    }`}
                  >
                    {cell === 'yes' ? '✓' : cell === 'no' ? '✗' : '-'}
                  </td>
                );
              })}
              <td className="border border-slate-300 px-1 py-1 text-center font-bold tabular-nums bg-slate-50 text-slate-900 whitespace-nowrap text-[10.5px]">
                <span className="text-emerald-700">{displayYes}</span>
                <span className="text-slate-400 font-normal">/{displayAnswered}</span>
                <span className="text-slate-700 ml-0.5">({rowPct}%)</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

interface PrintableInternReportViewProps {
  db: MdaDatabase;
  studentId: string;
  templateConfig?: BrandingTemplateConfig;
  onBack: () => void;
}

export const PrintableInternReportView: React.FC<PrintableInternReportViewProps> = ({
  db,
  studentId,
  templateConfig,
  onBack,
}) => {
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined'
      ? Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth)
      : 1024
  );
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const pageRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const handleResize = () =>
      setViewportWidth(
        Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth)
      );
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const autoScale = Math.min(1, Math.max(0.32, (viewportWidth - 24) / A4_WIDTH_PX));
  const activeScale = zoomMode === 'fit' ? autoScale : 1;

  const tpl = useMemo(
    () => mergeTemplateConfig(templateConfig || db.templateConfig, DEFAULT_TEMPLATE_CONFIG),
    [templateConfig, db.templateConfig]
  );
  const theme = getThemeStyles(tpl.accentTheme);

  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) || db.students[0],
    [db.students, studentId]
  );

  const profile = useMemo(
    () => (db.internProfiles || []).find((p) => p.studentId === student?.id),
    [db.internProfiles, student?.id]
  );

  const formattedMagangPeriod = useMemo(
    () =>
      formatMagangPeriodRange(
        profile?.mulaiTanggal,
        profile?.selesaiTanggal,
        profile?.jamKerjaHarian,
        profile?.waktuMagang
      ),
    [profile?.mulaiTanggal, profile?.selesaiTanggal, profile?.jamKerjaHarian, profile?.waktuMagang]
  );

  const studentLogs = useMemo(
    () =>
      (db.internDailyLogs || [])
        .filter((l) => l.studentId === student?.id)
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
    [db.internDailyLogs, student?.id]
  );

  const availableMonths = useMemo(() => getAvailableLogMonths(studentLogs), [studentLogs]);
  const preferredInitialMonth = useMemo(() => {
    if (studentLogs.length > 0) {
      return studentLogs[studentLogs.length - 1].tanggal.slice(0, 7);
    }
    return availableMonths[0] || getCurrentYearMonthLocal();
  }, [studentLogs, availableMonths]);

  const [selectedMatrixMonth, setSelectedMatrixMonth] = useState<string>(preferredInitialMonth);

  useEffect(() => {
    if (!availableMonths.includes(selectedMatrixMonth)) {
      setSelectedMatrixMonth(preferredInitialMonth);
    }
  }, [availableMonths, preferredInitialMonth, selectedMatrixMonth]);

  const trackerItems = useMemo(() => resolveInternTrackerItems(tpl), [tpl]);
  const programConfig = useMemo(() => resolveInternProgramConfig(tpl), [tpl]);
  const sholatItems = useMemo(
    () => trackerItems.filter((it) => it.group === 'sholat'),
    [trackerItems]
  );
  const nonSholatItems = useMemo(
    () => trackerItems.filter((it) => it.group !== 'sholat'),
    [trackerItems]
  );
  const halamanPerJuz = useMemo(() => resolveInternHalamanPerJuz(tpl), [tpl]);

  const studentPlacement = useMemo(
    () => getStudentPlacement(programConfig, student?.id),
    [programConfig, student?.id]
  );

  const relevantDivInfo = useMemo(
    () => resolveStudentRelevantDivisions(programConfig, student?.id, studentLogs),
    [programConfig, student?.id, studentLogs]
  );

  const stats = useMemo(
    () => computeInternTrackerStats(studentLogs, trackerItems),
    [studentLogs, trackerItems]
  );
  const tilawahProgress = useMemo(
    () => computeTilawahProgress(studentLogs, halamanPerJuz),
    [studentLogs, halamanPerJuz]
  );
  const competenceSummary = useMemo(
    () =>
      computeStudentDivisionCompetence(
        studentLogs,
        programConfig,
        relevantDivInfo.divisions.map((d) => d.id)
      ),
    [studentLogs, programConfig, relevantDivInfo.divisions]
  );
  const subbabNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of programConfig.divisions) {
      for (const sb of d.subbabs) {
        map.set(sb.id, sb.nama);
      }
    }
    return map;
  }, [programConfig]);

  const matrixFirstHalf = useMemo(
    () => buildMutabaahMatrixData(studentLogs, trackerItems, selectedMatrixMonth, '1-15'),
    [studentLogs, trackerItems, selectedMatrixMonth]
  );
  const matrixSecondHalf = useMemo(
    () => buildMutabaahMatrixData(studentLogs, trackerItems, selectedMatrixMonth, '16-end'),
    [studentLogs, trackerItems, selectedMatrixMonth]
  );
  const matrixFullMonth = useMemo(
    () => buildMutabaahMatrixData(studentLogs, trackerItems, selectedMatrixMonth, 'all'),
    [studentLogs, trackerItems, selectedMatrixMonth]
  );

  const fullMonthRowsByItemId = useMemo(() => {
    const map = new Map<string, { yesCount: number; answeredCount: number }>();
    for (const row of matrixFullMonth.rows) {
      map.set(row.item.id, {
        yesCount: row.yesCount,
        answeredCount: row.answeredCount,
      });
    }
    return map;
  }, [matrixFullMonth]);

  const activePeriod = useMemo(
    () => db.periods.find((p) => p.isActive) || db.periods[db.periods.length - 1],
    [db.periods]
  );

  const pages = useMemo(
    () =>
      buildInternPdfPages(
        studentLogs,
        trackerItems.length,
        relevantDivInfo.divisions,
        studentPlacement
      ),
    [studentLogs, trackerItems.length, relevantDivInfo.divisions, studentPlacement]
  );

  if (!student) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-slate-600 mb-4">Data santri tidak ditemukan.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
        >
          Kembali
        </button>
      </div>
    );
  }

  const handleDownloadPdf = async () => {
    setExportError(null);
    setExportProgress('Menyiapkan halaman...');
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pageElements = pageRefs.current.filter((el): el is HTMLElement => Boolean(el));
      if (pageElements.length === 0) {
        throw new Error('Halaman laporan magang tidak ditemukan.');
      }

      const imgX = 0;
      const imgY = 0;
      const imgWidth = 210;
      const imgHeight = 297;

      for (let i = 0; i < pageElements.length; i++) {
        setExportProgress(`Membuat PDF (${i + 1}/${pageElements.length})...`);
        const pageEl = pageElements[i];
        await waitForImagesInElement(pageEl);
        const restoreExternalImages = await inlineExternalImagesForPdf(pageEl);

        interface MeasuredPdfLink {
          cleanUrl: string;
          rects: Array<{ x: number; y: number; w: number; h: number }>;
        }
        const pageLinks: MeasuredPdfLink[] = [];
        const scaleContainer = pageEl.closest('.a4-scale-inner') as HTMLElement | null;
        const prevTransform = scaleContainer ? scaleContainer.style.transform : '';
        if (scaleContainer) {
          scaleContainer.style.transform = 'none';
          void pageEl.offsetWidth;
        }

        let pngDataUrl = '';
        try {
          const pageRect = pageEl.getBoundingClientRect();
          if (pageRect.width > 0 && pageRect.height > 0) {
            const linkElements = Array.from(
              pageEl.querySelectorAll<HTMLElement>('a[href], [data-pdf-link]')
            );
            for (const linkEl of linkElements) {
              const cleanUrl = normalizePdfLinkUrl(
                linkEl.getAttribute('href') || linkEl.getAttribute('data-pdf-link-url')
              );
              if (!cleanUrl) continue;

              const clientRects = linkEl.getClientRects();
              const rawRects =
                clientRects.length > 0
                  ? Array.from(clientRects)
                  : [linkEl.getBoundingClientRect()];

              const mappedRects: Array<{ x: number; y: number; w: number; h: number }> = [];
              for (const rect of rawRects) {
                const x = imgX + ((rect.left - pageRect.left) / pageRect.width) * imgWidth;
                const y = imgY + ((rect.top - pageRect.top) / pageRect.height) * imgHeight;
                const w = (rect.width / pageRect.width) * imgWidth;
                const h = (rect.height / pageRect.height) * imgHeight;

                if (
                  w > 0 &&
                  h > 0 &&
                  x + w > imgX &&
                  y + h > imgY &&
                  x < imgX + imgWidth &&
                  y < imgY + imgHeight
                ) {
                  mappedRects.push({ x, y, w, h });
                }
              }

              if (mappedRects.length > 0) {
                pageLinks.push({ cleanUrl, rects: mappedRects });
              }
            }
          }

          pngDataUrl = await toPng(pageEl, {
            width: A4_WIDTH_PX,
            height: A4_HEIGHT_PX,
            canvasWidth: A4_WIDTH_PX * 2,
            canvasHeight: A4_HEIGHT_PX * 2,
            pixelRatio: 2,
            backgroundColor: '#ffffff',
            skipFonts: true,
            skipAutoScale: true,
            cacheBust: false,
            imagePlaceholder: TRANSPARENT_PIXEL,
            style: {
              transform: 'none',
              margin: '0',
              width: `${A4_WIDTH_PX}px`,
              height: `${A4_HEIGHT_PX}px`,
            },
          });
        } finally {
          if (scaleContainer) {
            scaleContainer.style.transform = prevTransform;
          }
          restoreExternalImages();
        }

        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        // 1. Lapisan teks URL asli di bawah gambar agar viewer PDF HP mengenali tautan video
        for (const linkItem of pageLinks) {
          const primaryRect = linkItem.rects[0];
          const textX = Math.max(0, Math.min(imgWidth - 10, primaryRect.x));
          const textY = Math.max(3, Math.min(imgHeight - 2, primaryRect.y + primaryRect.h * 0.7));
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8);
          pdf.text(linkItem.cleanUrl, textX, textY);
        }

        // 2. Gambar halaman A4 penuh di atas lapisan teks
        pdf.addImage(pngDataUrl, 'PNG', imgX, imgY, imgWidth, imgHeight, undefined, 'FAST');

        // 3. Anotasi link PDF interaktif
        for (const linkItem of pageLinks) {
          for (const rect of linkItem.rects) {
            const linkX = Math.max(0, rect.x - 1.5);
            const linkY = Math.max(0, rect.y - 1.5);
            const linkW = Math.min(imgWidth - linkX, rect.w + 3);
            const linkH = Math.min(imgHeight - linkY, Math.max(rect.h + 3, 9));
            if (linkW > 0 && linkH > 0) {
              pdf.link(linkX, linkY, linkW, linkH, { url: linkItem.cleanUrl });
            }
          }
        }
      }

      const safeName = student.nama.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      pdf.save(`LPJ_Magang_Ibadah_${safeName || student.nisnMda}.pdf`);
      setExportProgress(null);
    } catch (err: any) {
      setExportProgress(null);
      setExportError(
        err?.message || 'Gagal mengunduh file PDF. Gunakan tombol Cetak untuk simpan PDF.'
      );
    }
  };

  const MdaInternFooter = ({ pageNum, totalPages }: { pageNum: number; totalPages: number }) => (
    <div
      className="mt-auto shrink-0 px-7 py-2.5 flex items-center justify-between gap-4 text-[10.5px] text-slate-950"
      style={{
        background: theme.footerGradient,
        fontFamily: PDF_FONT_FAMILY,
      }}
    >
      <div className="font-semibold max-w-[330px] leading-snug break-words">
        {tpl.pesanPenutupHalaman2 ||
          'Semoga ilmu, akhlak, dan amal ibadah yang terjaga selama magang membawa keberkahan.'}
      </div>
      <div className="text-right leading-snug tabular-nums shrink-0">
        <div className="font-bold">
          WhatsApp: {tpl.whatsapp} · Hal. {pageNum} / {totalPages}
        </div>
        <div className="font-semibold">
          {tpl.instagram} · {tpl.email}
        </div>
        <div>{tpl.alamat}</div>
      </div>
    </div>
  );

  const SignatureBlock = () => (
    <div className="mt-4 pt-3 border-t border-emerald-700/25 bg-white/85 rounded-xl px-4 py-3 border border-emerald-200/70">
      <div className="text-right text-[11.5px] text-slate-700 mb-2">
        {tpl.kotaTanggal || 'Sukoharjo'},{' '}
        {new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
      </div>
      <div className="grid grid-cols-3 gap-4 text-center text-[11.5px]">
        <div className="flex flex-col items-center justify-between min-h-[100px]">
          <div className="text-slate-600">Santri Peserta Magang,</div>
          <div className="pt-10">
            <div className="font-bold text-slate-900 underline">{student.nama}</div>
            <div className="text-[10.5px] text-slate-500">ID: {student.nisnMda}</div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between min-h-[100px]">
          <div className="text-slate-600">Pembimbing Magang / Wali Kelas,</div>
          <div className="pt-10">
            <div className="font-bold text-slate-900 underline">
              {profile?.pembimbingNama || student.waliKelasNama || 'Pembimbing Magang'}
            </div>
            <div className="text-[10.5px] text-slate-500">Pembimbing Lapangan</div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between min-h-[100px]">
          <div>
            <div className="text-slate-600">Mengetahui,</div>
            <div className="font-semibold text-slate-800">Kepala Unit MDA</div>
          </div>
          <div className="flex flex-col items-center">
            {activePeriod?.ttdKepalaUnitUrl ? (
              <img
                src={activePeriod.ttdKepalaUnitUrl}
                alt="TTD Kepala Unit"
                referrerPolicy="no-referrer"
                className="h-10 object-contain mb-1"
              />
            ) : (
              <div className="h-10" />
            )}
            <div className="font-bold text-slate-900 underline">
              {activePeriod?.kepalaUnitMda || 'Kepala Unit MDA'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const daysInSelectedMonth = getDaysInYearMonth(selectedMatrixMonth);
  const fullMatrixOnPage1 = trackerItems.length <= 10;
  const activeRatioPct = Math.min(
    100,
    Math.round((stats.totalDays / Math.max(1, relevantDivInfo.targetDaysTotal)) * 100)
  );
  const totalTrackerYes = stats.sholatYesTotal + stats.otherYesTotal;
  const totalTrackerAnswered = stats.sholatAnsweredTotal + stats.otherAnsweredTotal;
  const trackerCompliancePct =
    totalTrackerAnswered > 0 ? Math.round((totalTrackerYes / totalTrackerAnswered) * 100) : 0;
  const placedDivisionsSummaryText =
    relevantDivInfo.placedDivisions.length > 0
      ? relevantDivInfo.placedDivisions
          .map((d) => `${d.nama} (${d.durasiHari} Hr)`)
          .join(', ')
      : relevantDivInfo.divisions.length > 0
        ? relevantDivInfo.divisions.map((d) => d.nama).join(', ')
        : '-';

  const FullMonthMatrixSection = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-block text-slate-950 font-bold text-[12px] px-4 py-1 rounded-full tracking-wide"
          style={{ backgroundColor: theme.sectionSky }}
        >
          MATRIKS MUTABAAH IBADAH (1 BULAN PENUH)
        </div>
        <div className="text-[11px] font-bold text-slate-700">
          Periode: {matrixFirstHalf.monthLabel} ·{' '}
          <span className="text-emerald-700">✓ Terpenuhi</span> /{' '}
          <span className="text-rose-600">✗ Tidak</span>
        </div>
      </div>

      {/* Blok 1: Tanggal 1 – 15 */}
      <div className="rounded-lg overflow-hidden border border-slate-400 shadow-xs">
        <MatrixBlockTable
          matrix={matrixFirstHalf}
          darkPill={theme.darkPill}
          summaryHeaderLabel="Total 1–15"
        />
      </div>

      {/* Blok 2: Tanggal 16 – 28/29/30/31 + Total 1 Bulan (%) */}
      <div className="rounded-lg overflow-hidden border border-slate-400 shadow-xs">
        <MatrixBlockTable
          matrix={matrixSecondHalf}
          darkPill={theme.darkPill}
          summaryHeaderLabel="Total 1 Bulan (%)"
          fullMonthRowsByItemId={fullMonthRowsByItemId}
        />
      </div>
    </div>
  );

  const renderDivisionBadgeHeader = (div: InternDivision, isContinuation: boolean) => {
    const compItem = competenceSummary.divisions.find((item) => item.division.id === div.id);
    const compCount = compItem?.completedCount || 0;
    const totalCount = compItem?.totalCount || div.subbabs.length;
    const compPct = compItem?.pct || 0;
    const divLogsCount = compItem?.logsCount || 0;

    return (
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-1.5">
        <div className="min-w-0">
          <div className="text-[14px] font-bold text-slate-950 leading-snug break-words">
            {isContinuation ? `Lanjutan Divisi: ${div.nama}` : div.nama}
          </div>
          <div className="text-[11px] text-slate-600 tabular-nums leading-snug">
            Durasi Standar: {div.durasiHari} Hari
            {div.periodeLabel ? ` · ${div.periodeLabel}` : ''} · {divLogsCount} hari jurnal
            tercatat di divisi ini
          </div>
        </div>
        <span
          className="px-2.5 py-1 rounded-md text-white text-[11px] font-bold tabular-nums shrink-0"
          style={{ backgroundColor: theme.darkPill }}
        >
          {compCount}/{totalCount} Subbab ({compPct}%)
        </span>
      </div>
    );
  };

  return (
    <div
      className="min-h-screen bg-slate-200/90 pb-12 print:bg-white print:pb-0"
      style={{ fontFamily: PDF_FONT_FAMILY }}
    >
      {/* Screen Toolbar */}
      <div className="no-print sticky top-0 z-30 bg-[#0E2228] text-white border-b border-slate-700 px-3 sm:px-6 py-2.5 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali</span>
            </button>
            <div className="min-w-0 hidden sm:block">
              <div className="text-xs font-bold truncate">{student.nama}</div>
              <div className="text-[11px] text-slate-300 truncate">
                LPJ Magang &amp; Mutabaah Ibadah · {pages.length} Halaman A4
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <select
              value={selectedMatrixMonth}
              onChange={(e) => setSelectedMatrixMonth(e.target.value)}
              aria-label="Bulan Matriks PDF"
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-semibold"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym} className="text-slate-900">
                  Matriks: {formatMonthYearIndonesia(ym)}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setZoomMode((m) => (m === 'fit' ? 'actual' : 'fit'))}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold sm:hidden"
            >
              {zoomMode === 'fit' ? (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>100%</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Pas Layar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              disabled={Boolean(exportProgress)}
              onClick={() => void handleDownloadPdf()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1DF27A] hover:bg-emerald-400 text-[#0E2228] text-xs font-bold disabled:opacity-60"
            >
              {exportProgress ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{exportProgress}</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PDF Laporan Magang</span>
                </>
              )}
            </button>
          </div>
        </div>
        {exportError && (
          <div className="max-w-5xl mx-auto mt-2 px-3 py-2 rounded-lg bg-rose-500/20 border border-rose-400/50 text-xs text-rose-100">
            {exportError}
          </div>
        )}
      </div>

      {/* A4 Pages */}
      <div
        className={`py-5 sm:py-8 px-2 sm:px-4 space-y-6 print:p-0 print:space-y-0 ${
          zoomMode === 'fit' ? 'overflow-x-hidden' : 'overflow-x-auto'
        }`}
      >
        {pages.map((page, idx) => {
          const pageNum = idx + 1;
          const totalPages = pages.length;

          return (
            <ScaledA4Page
              key={`intern-page-${pageNum}`}
              scale={activeScale}
              pageNumber={pageNum}
              totalPages={totalPages}
            >
              <section
                ref={(el) => {
                  pageRefs.current[idx] = el;
                }}
                className="a4-page rapor-a4-page relative w-[210mm] h-[297mm] mx-auto text-slate-900 flex flex-col justify-between overflow-hidden"
                style={{
                  backgroundColor: theme.pageTint,
                  fontFamily: PDF_FONT_FAMILY,
                }}
              >
                {/* Page Main Body */}
                <div className="px-7 pt-5 pb-2.5 flex-1 flex flex-col justify-between min-w-0">
                  <div className="space-y-2.5 min-w-0">
                    {/* MDA Rapor Header */}
                    <div
                      className="flex items-center justify-between gap-4 pb-2 border-b-2"
                      style={{ borderColor: theme.darkPill }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-sky-700 truncate">
                            {tpl.namaLembaga} · {tpl.namaPesantren}
                          </div>
                          <div className="text-[14.5px] font-bold text-slate-950 mt-0.5 uppercase leading-tight">
                            LAPORAN PERTANGGUNGJAWABAN (LPJ) MAGANG &amp; MUTABAAH IBADAH
                          </div>
                          <div className="text-[10.5px] text-slate-600 truncate">
                            Alamat: {tpl.alamat}
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-[11px] text-slate-700 shrink-0 tabular-nums leading-snug">
                        <div className="font-bold text-slate-950">{student.nama}</div>
                        <div>
                          {student.nisnMda} · {student.kelas}
                        </div>
                        <div className="font-bold text-emerald-800">
                          Hal. {pageNum} dari {totalPages}
                        </div>
                      </div>
                    </div>

                    {/* ================= PAGE 1: IDENTITAS, KPI DONUT & MATRIKS 1 BULAN ================= */}
                    {page.type === 'summary' && (
                      <div className="space-y-2.5 min-w-0">
                        {/* Pill Judul Seksi 1 */}
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="inline-block text-slate-950 font-bold text-[12px] px-4 py-1 rounded-full tracking-wide"
                            style={{ backgroundColor: theme.sectionSky }}
                          >
                            IDENTITAS, PENEMPATAN &amp; JADWAL KERJA HARIAN
                          </div>
                          <div className="text-[11.5px] font-bold text-slate-700 tabular-nums shrink-0">
                            {stats.totalDays} / {relevantDivInfo.targetDaysTotal} Hari PKL Tercatat
                          </div>
                        </div>

                        {/* Kartu Identitas & Penempatan 2 Kolom + Jadwal Kerja Harian Grid Rapi */}
                        <div className="bg-white/95 border border-[#728C81] rounded-xl px-3.5 py-2.5 text-[11.5px] shadow-xs space-y-2 min-w-0">
                          <div className="grid grid-cols-2 gap-4 min-w-0">
                            <table className="w-full table-fixed">
                              <tbody>
                                <tr>
                                  <td className="py-0.5 text-slate-500 w-[108px] align-top">
                                    Nama Santri
                                  </td>
                                  <td className="py-0.5 font-bold text-slate-950 align-top break-words leading-snug">
                                    : {student.nama}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">ID / Kelas</td>
                                  <td className="py-0.5 font-bold tabular-nums align-top break-words leading-snug">
                                    : {student.nisnMda} · {student.kelas}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">Divisi PKL</td>
                                  <td className="py-0.5 font-bold text-emerald-900 align-top break-words leading-snug">
                                    : {placedDivisionsSummaryText}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">
                                    Tim / Pembimbing
                                  </td>
                                  <td className="py-0.5 font-semibold align-top break-words leading-snug">
                                    :{' '}
                                    {studentPlacement.teamName
                                      ? `${studentPlacement.teamName} · `
                                      : ''}
                                    {profile?.pembimbingNama || student.waliKelasNama || '-'}
                                  </td>
                                </tr>
                              </tbody>
                            </table>

                            <table className="w-full table-fixed">
                              <tbody>
                                <tr>
                                  <td className="py-0.5 text-slate-500 w-[108px] align-top">
                                    Tempat Magang
                                  </td>
                                  <td className="py-0.5 font-bold text-slate-950 align-top break-words leading-snug">
                                    : {profile?.tempatMagang || '-'}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">
                                    Periode Magang
                                  </td>
                                  <td className="py-0.5 align-top break-words leading-snug">
                                    : {formattedMagangPeriod || '-'}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">Kompetensi</td>
                                  <td className="py-0.5 align-top break-words leading-snug">
                                    :{' '}
                                    {studentPlacement.customTarget ||
                                      profile?.kompetensiMagang ||
                                      '-'}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="py-0.5 text-slate-500 align-top">
                                    Income Magang
                                  </td>
                                  <td className="py-0.5 font-bold text-emerald-800 tabular-nums align-top break-words leading-snug">
                                    : {formatRupiah(profile?.incomeMagangRp || 0)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {programConfig.dailySchedule.length > 0 && (
                            <div className="pt-2 border-t border-slate-200/90 space-y-1 min-w-0">
                              <div className="text-[11px] font-bold text-slate-900">
                                Jadwal Kerja Harian Standar PKL:
                              </div>
                              <div className="grid grid-cols-3 gap-x-3 gap-y-1 text-[10.5px] leading-snug text-slate-700">
                                {programConfig.dailySchedule.map((slot) => (
                                  <div
                                    key={slot.id}
                                    className="min-w-0 break-words flex items-baseline gap-1"
                                  >
                                    <span className="font-bold text-emerald-900 shrink-0 tabular-nums">
                                      {slot.waktu}
                                    </span>
                                    <span className="min-w-0 break-words">{slot.kegiatan}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* 4 Diagram Lingkaran (Donut Chart SVG) KPI Utama LPJ */}
                        <div className="grid grid-cols-4 gap-2.5">
                          <MiniLpjDonutCard
                            title="Tilawah Al-Qur'an"
                            pct={tilawahProgress.pct}
                            primaryText={`${tilawahProgress.totalJuz.toLocaleString('id-ID')} / 30 Juz`}
                            secondaryText={`${tilawahProgress.totalHalaman.toLocaleString('id-ID')} / ${tilawahProgress.targetHalaman} Hal`}
                            accentColor={theme.barFill}
                            darkColor={theme.darkPill}
                          />
                          <MiniLpjDonutCard
                            title="Hari Aktif PKL"
                            pct={activeRatioPct}
                            primaryText={`${stats.totalDays} / ${relevantDivInfo.targetDaysTotal} Hari`}
                            secondaryText={`Jadwal patuh: ${competenceSummary.logsWithScheduleCount} hr`}
                            accentColor="#059669"
                            darkColor={theme.darkPill}
                          />
                          <MiniLpjDonutCard
                            title="Subbab Tugas Divisi"
                            pct={competenceSummary.overallPct}
                            primaryText={`${competenceSummary.completedSubbabsCount} / ${competenceSummary.totalSubbabs} Subbab`}
                            secondaryText={`${relevantDivInfo.divisions.length} divisi aktif`}
                            accentColor="#0284c7"
                            darkColor={theme.darkPill}
                          />
                          <MiniLpjDonutCard
                            title="Kepatuhan Mutabaah"
                            pct={trackerCompliancePct}
                            primaryText={`${totalTrackerYes} / ${totalTrackerAnswered} Cek`}
                            secondaryText={`Sholat ${stats.sholatPct}% · Amal ${stats.otherPct}%`}
                            accentColor="#0d9488"
                            darkColor={theme.darkPill}
                          />
                        </div>

                        {/* Matriks 1 Bulan Penuh (Tgl 1-15 & 16-30/31) di Halaman 1 jika <= 10 item */}
                        {fullMatrixOnPage1 ? (
                          <FullMonthMatrixSection />
                        ) : (
                          <div className="bg-white/95 border border-[#728C81] rounded-xl px-4 py-3 space-y-2.5">
                            <div className="text-[12.5px] font-bold text-slate-900">
                              Ringkasan Capaian Per Divisi PKL
                            </div>
                            <div className="space-y-2">
                              {competenceSummary.divisions.map((item) => (
                                <div key={`summary-bar-${item.division.id}`} className="space-y-1">
                                  <div className="flex items-center justify-between text-[11.5px] font-semibold">
                                    <span className="text-slate-800">{item.division.nama}</span>
                                    <span className="text-emerald-800 tabular-nums">
                                      {item.completedCount}/{item.totalCount} Subbab ({item.pct}%)
                                    </span>
                                  </div>
                                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${item.pct}%`,
                                        backgroundColor: theme.barFill,
                                      }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="text-[11px] text-slate-600 pt-1">
                              Matriks Mutabaah Ibadah 1 Bulan Penuh (Tanggal 1–{daysInSelectedMonth}
                              ) disajikan pada halaman berikutnya.
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ================= PAGE 2 (KHUSUS JIKA ITEM IBADAH > 10): MATRIKS 1 BULAN PENUH ================= */}
                    {page.type === 'matrix_full' && <FullMonthMatrixSection />}

                    {/* ================= HALAMAN LPJ DIVISI, SUBBAB, JADWAL & TARGET HASIL ================= */}
                    {page.type === 'lpj_division' && (page.lpjBlocks || []).length > 0 && (
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="inline-block text-slate-950 font-bold text-[12px] px-4 py-1 rounded-full tracking-wide"
                            style={{ backgroundColor: theme.sectionSky }}
                          >
                            LAPORAN PERTANGGUNGJAWABAN (LPJ) DIVISI, MATERI &amp; TARGET HASIL
                          </div>
                          <div className="text-[11.5px] font-bold text-emerald-900 tabular-nums shrink-0">
                            Total: {competenceSummary.completedSubbabsCount} /{' '}
                            {competenceSummary.totalSubbabs} Subbab ({competenceSummary.overallPct}
                            %)
                          </div>
                        </div>

                        {(page.lpjBlocks || []).map((block, bIdx) => {
                          const div = block.div;
                          const compItem = competenceSummary.divisions.find(
                            (item) => item.division.id === div.id
                          );
                          const compCount = compItem?.completedCount || 0;
                          const totalCount = compItem?.totalCount || div.subbabs.length;
                          const compPct = compItem?.pct || 0;
                          const divLogsCount = compItem?.logsCount || 0;

                          const jadwalStats = computeDivisionJadwalStats(
                            div,
                            studentPlacement,
                            divLogsCount,
                            compCount,
                            totalCount
                          );
                          const targetStats = computeDivisionTargetStats(div, studentPlacement);

                          // Check whether div_header for this division is already shown earlier on this page
                          const prevSameDivOnPage = (page.lpjBlocks || [])
                            .slice(0, bIdx)
                            .some((prev) => prev.div.id === div.id);

                          if (block.kind === 'div_header') {
                            return (
                              <div
                                key={`lpj-blk-hdr-${div.id}-${bIdx}`}
                                className="bg-white/95 border border-[#728C81] rounded-xl px-3.5 py-2.5 space-y-2.5 min-w-0"
                              >
                                {renderDivisionBadgeHeader(div, false)}

                                {/* 3 Visual Infographic Donut Charts per Divisi */}
                                <div className="grid grid-cols-3 gap-2.5">
                                  <MiniLpjDonutCard
                                    compact
                                    title="Progres Subbab Tugas"
                                    pct={compPct}
                                    primaryText={`${compCount} / ${totalCount} Subbab`}
                                    secondaryText={`${divLogsCount} hari jurnal divisi`}
                                    accentColor="#0284c7"
                                    darkColor={theme.darkPill}
                                  />
                                  <MiniLpjDonutCard
                                    compact
                                    title="Jadwal Pembelajaran"
                                    pct={jadwalStats.pct}
                                    primaryText={`${jadwalStats.doneCount} / ${jadwalStats.totalCount} Tahap`}
                                    secondaryText={
                                      jadwalStats.inProgressCount > 0
                                        ? `${jadwalStats.inProgressCount} tahap berjalan`
                                        : `${jadwalStats.totalCount} tahap materi`
                                    }
                                    accentColor="#059669"
                                    darkColor={theme.darkPill}
                                  />
                                  <MiniLpjDonutCard
                                    compact
                                    title="Capaian Target Hasil"
                                    pct={targetStats.pct}
                                    primaryText={`${targetStats.tercapaiCount} / ${targetStats.totalCount} Tercapai`}
                                    secondaryText={
                                      targetStats.prosesCount > 0
                                        ? `${targetStats.prosesCount} dalam proses`
                                        : `${targetStats.belumCount} belum tercapai`
                                    }
                                    accentColor={theme.barFill}
                                    darkColor={theme.darkPill}
                                  />
                                </div>

                                {(div.pembagianTim || div.catatanSop) && (
                                  <div className="text-[11px] text-slate-700 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 leading-relaxed space-y-1 min-w-0">
                                    {div.pembagianTim && (
                                      <div className="break-words whitespace-normal">
                                        <strong className="text-slate-900">Pembagian Tim:</strong>{' '}
                                        {div.pembagianTim}
                                      </div>
                                    )}
                                    {div.catatanSop && (
                                      <div className="break-words whitespace-normal">
                                        <strong className="text-amber-900">SOP / K3:</strong>{' '}
                                        {div.catatanSop}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {block.isFirstDivision && studentPlacement.customTarget && (
                                  <div className="px-3 py-2 rounded-lg bg-[#E8FAF3] border border-emerald-300 text-[11px] text-emerald-950 leading-relaxed break-words whitespace-normal">
                                    <strong className="text-emerald-900">
                                      Target Khusus Santri:{' '}
                                    </strong>
                                    {studentPlacement.customTarget}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          if (block.kind === 'div_subbabs') {
                            return (
                              <div
                                key={`lpj-blk-sub-${div.id}-${bIdx}`}
                                className="bg-white/95 border border-[#728C81] rounded-xl px-3.5 py-2.5 space-y-2 min-w-0"
                              >
                                {!prevSameDivOnPage && renderDivisionBadgeHeader(div, true)}
                                <div className="text-[12px] font-bold text-slate-900">
                                  A. Rincian Subbab Pekerjaan — {div.nama}
                                  {block.startIndex > 0 ? ' (Lanjutan)' : ''}
                                </div>
                                <table className="w-full table-fixed border-collapse text-[11.5px] bg-white">
                                  <thead>
                                    <tr
                                      className="text-white text-left"
                                      style={{ backgroundColor: theme.darkPill }}
                                    >
                                      <th className="border border-slate-500 px-2 py-1.5 text-center w-[32px]">
                                        No
                                      </th>
                                      <th className="border border-slate-500 px-2.5 py-1.5 w-[29%]">
                                        Subbab Pekerjaan
                                      </th>
                                      <th className="border border-slate-500 px-2.5 py-1.5">
                                        Uraian Tugas Utama
                                      </th>
                                      <th className="border border-slate-500 px-2 py-1.5 text-center w-[112px]">
                                        Frekuensi
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {block.rows.map((sb, idx) => {
                                      const sIdx = block.startIndex + idx;
                                      const freq = competenceSummary.subbabUsageCount[sb.id] || 0;
                                      return (
                                        <tr
                                          key={`lpj-sb-${sb.id}`}
                                          className={sIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/75'}
                                        >
                                          <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-slate-600 tabular-nums align-top">
                                            {sIdx + 1}
                                          </td>
                                          <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-900 leading-snug align-top break-words">
                                            {sb.nama}
                                          </td>
                                          <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700 leading-snug align-top break-words">
                                            {sb.tugasUtama || '-'}
                                          </td>
                                          <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums align-top">
                                            {freq > 0 ? (
                                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-[10.5px] whitespace-nowrap">
                                                ✓ {freq}x dikerjakan
                                              </span>
                                            ) : (
                                              <span className="text-slate-400 font-semibold text-[10.5px] whitespace-nowrap">
                                                ○ Belum
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            );
                          }

                          if (block.kind === 'div_jadwal') {
                            return (
                              <div
                                key={`lpj-blk-jdl-${div.id}-${bIdx}`}
                                className="bg-white/95 border border-[#728C81] rounded-xl px-3.5 py-2.5 space-y-2 min-w-0"
                              >
                                {!prevSameDivOnPage && renderDivisionBadgeHeader(div, true)}
                                <div className="text-[12px] font-bold text-slate-900">
                                  B. Jadwal Pembelajaran &amp; Progres Materi — {div.nama}
                                  {block.startIndex > 0 ? ' (Lanjutan)' : ''}
                                </div>
                                <table className="w-full table-fixed border-collapse text-[11.5px] bg-white">
                                  <thead>
                                    <tr className="bg-[#163842] text-white text-left">
                                      <th className="border border-slate-500 px-2 py-1.5 text-center w-[32px]">
                                        No
                                      </th>
                                      <th className="border border-slate-500 px-2.5 py-1.5 w-[22%]">
                                        Periode / Tahap
                                      </th>
                                      <th className="border border-slate-500 px-2.5 py-1.5">
                                        Materi Pembelajaran
                                      </th>
                                      <th className="border border-slate-500 px-2 py-1.5 text-center w-[104px]">
                                        Status Progres
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {block.rows.map((jm, idx) => {
                                      const jIdx = block.startIndex + idx;
                                      const stage = jadwalStats.stages.find(
                                        (s) => s.item.id === jm.id
                                      );
                                      const st = stage?.status || 'terjadwal';
                                      return (
                                        <tr
                                          key={`lpj-jdl-${jm.id}`}
                                          className={jIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/75'}
                                        >
                                          <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-slate-600 tabular-nums align-top">
                                            {jIdx + 1}
                                          </td>
                                          <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-emerald-900 leading-snug align-top break-words">
                                            {jm.periode || '-'}
                                          </td>
                                          <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800 leading-snug align-top break-words">
                                            {jm.materi || '-'}
                                          </td>
                                          <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold align-top whitespace-nowrap text-[10.5px]">
                                            {st === 'tercapai' ? (
                                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800">
                                                ✓ Tercapai
                                              </span>
                                            ) : st === 'berjalan' ? (
                                              <span className="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-800">
                                                ◐ Berjalan
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">○ Terjadwal</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={`lpj-blk-tgt-${div.id}-${bIdx}`}
                              className="bg-white/95 border border-[#728C81] rounded-xl px-3.5 py-2.5 space-y-2 min-w-0"
                            >
                              {!prevSameDivOnPage && renderDivisionBadgeHeader(div, true)}
                              <div className="text-[12px] font-bold text-slate-900">
                                C. Target Hasil PKL &amp; Realisasi Pembimbing — {div.nama}
                              </div>
                              <table className="w-full table-fixed border-collapse text-[11.5px] bg-white">
                                <thead>
                                  <tr
                                    className="text-white text-left"
                                    style={{ backgroundColor: theme.darkPill }}
                                  >
                                    <th className="border border-slate-500 px-2 py-1.5 text-center w-[32px]">
                                      No
                                    </th>
                                    <th className="border border-slate-500 px-2.5 py-1.5 w-[38%]">
                                      Target Hasil PKL
                                    </th>
                                    <th className="border border-slate-500 px-2 py-1.5 text-center w-[92px]">
                                      Status
                                    </th>
                                    <th className="border border-slate-500 px-2.5 py-1.5">
                                      Realisasi &amp; Catatan Pembimbing
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {block.rows.map(({ target, targetIndex }) => {
                                    const real =
                                      studentPlacement.targetRealizations?.[
                                        getInternTargetKey(div.id, targetIndex)
                                      ];
                                    const status = real?.status || 'belum';
                                    return (
                                      <tr
                                        key={`lpj-tgt-${div.id}-${targetIndex}`}
                                        className={
                                          targetIndex % 2 === 0 ? 'bg-white' : 'bg-slate-50/75'
                                        }
                                      >
                                        <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-slate-600 tabular-nums align-top">
                                          {targetIndex + 1}
                                        </td>
                                        <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900 leading-snug align-top break-words">
                                          {target}
                                        </td>
                                        <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold whitespace-nowrap align-top text-[10.5px]">
                                          {status === 'tercapai' ? (
                                            <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800">
                                              ✓ Tercapai
                                            </span>
                                          ) : status === 'proses' ? (
                                            <span className="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-800">
                                              ◐ Proses
                                            </span>
                                          ) : (
                                            <span className="text-slate-400">○ Belum</span>
                                          )}
                                        </td>
                                        <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700 leading-snug align-top break-words">
                                          {real?.realisasi && (
                                            <div className="font-semibold text-slate-900 break-words">
                                              {real.realisasi}
                                            </div>
                                          )}
                                          {real?.catatanPembimbing && (
                                            <div className="text-emerald-900 break-words">
                                              Catatan: {real.catatanPembimbing}
                                            </div>
                                          )}
                                          {!real?.realisasi && !real?.catatanPembimbing && (
                                            <span className="text-slate-400">-</span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* ================= HALAMAN JURNAL HARIAN 2 KOLOM LEGA ================= */}
                    {page.type === 'journal' && (
                      <div className="space-y-2.5 min-w-0">
                        {(page.logs.length > 0 || !page.showSignature) && (
                          <div className="space-y-2 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div
                                className="inline-block text-slate-950 font-bold text-[12px] px-4 py-1 rounded-full tracking-wide"
                                style={{ backgroundColor: theme.sectionSky }}
                              >
                                RINCIAN JURNAL AKTIVITAS HARIAN MAGANG (5 BLOK JAM)
                              </div>
                              <div className="text-[11px] font-semibold text-slate-600 tabular-nums shrink-0">
                                {page.logs.length} entri pada halaman ini
                              </div>
                            </div>

                            {page.logs.length === 0 ? (
                              <div className="bg-white/90 border border-dashed border-slate-300 rounded-xl p-6 text-center text-[12px] text-slate-500">
                                Belum ada entri jurnal aktivitas harian magang yang tersimpan untuk
                                santri ini.
                              </div>
                            ) : (
                              <table className="w-full table-fixed border-collapse text-[11.5px] bg-white rounded-lg overflow-hidden">
                                <thead>
                                  <tr
                                    className="text-white text-left"
                                    style={{ backgroundColor: theme.darkPill }}
                                  >
                                    <th className="border border-slate-500 px-2.5 py-1.5 w-[27%]">
                                      Tanggal, Ringkasan &amp; Kejadian Penting
                                    </th>
                                    <th className="border border-slate-500 px-3 py-1.5 w-[73%]">
                                      Aktivitas Harian (5 Blok Jam: 05.00 – 03.00) &amp; Catatan
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {page.logs.map((log, rowIdx) => {
                                    const sholatYes = sholatItems.filter(
                                      (it) => log.trackerResults?.[it.id] === 'yes'
                                    ).length;
                                    const otherYes = nonSholatItems.filter(
                                      (it) => log.trackerResults?.[it.id] === 'yes'
                                    ).length;
                                    const logTilawahHalaman = resolveLogTilawahHalaman(log);
                                    const logFotos = Array.isArray(log.fotoUrls)
                                      ? log.fotoUrls.filter(Boolean).slice(0, 2)
                                      : [];
                                    const logVideoUrl = normalizeExternalMediaUrl(log.videoUrl);

                                    return (
                                      <tr
                                        key={log.id}
                                        className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/75'}
                                      >
                                        <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1.5 break-words">
                                          <div>
                                            <div className="font-bold text-[12px] text-slate-950">
                                              {formatTanggalShort(log.tanggal)}
                                            </div>
                                            <div className="text-[10.5px] text-slate-500 leading-tight">
                                              {formatTanggalIndonesia(log.tanggal).split(',')[0]}
                                            </div>
                                          </div>

                                          <div className="text-[10.5px] font-bold tabular-nums text-slate-800 bg-slate-100 rounded px-2 py-1 border border-slate-200 leading-snug">
                                            <div>
                                              Sholat:{' '}
                                              <span className="text-emerald-700">
                                                {sholatYes}/{sholatItems.length}
                                              </span>
                                            </div>
                                            <div>
                                              Amal:{' '}
                                              <span className="text-emerald-700">
                                                {otherYes}/{nonSholatItems.length}
                                              </span>
                                            </div>
                                          </div>

                                          {logTilawahHalaman > 0 && (
                                            <div className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-800 tabular-nums">
                                              Tilawah {logTilawahHalaman} Hal
                                            </div>
                                          )}

                                          {log.divisionName && (
                                            <div className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10.5px] font-bold text-slate-800 leading-snug break-words">
                                              {log.divisionName}
                                            </div>
                                          )}

                                          {Array.isArray(log.completedScheduleIds) &&
                                            log.completedScheduleIds.length > 0 && (
                                              <div className="inline-block px-2 py-0.5 rounded bg-[#E8FAF3] border border-emerald-200 text-[10.5px] font-bold text-emerald-900 tabular-nums">
                                                Jadwal: {log.completedScheduleIds.length} sesi
                                              </div>
                                            )}

                                          {(log.kejadianPenting || '').trim() && (
                                            <div className="p-2 rounded bg-amber-50 border border-amber-200 text-[10.5px] text-amber-950 leading-snug break-words">
                                              <div className="font-bold text-amber-900">
                                                Kejadian Penting:
                                              </div>
                                              <div>{log.kejadianPenting}</div>
                                            </div>
                                          )}
                                        </td>

                                        <td className="border border-slate-300 px-3 py-2 align-top space-y-1.5 break-words">
                                          {Array.isArray(log.completedSubbabIds) &&
                                            log.completedSubbabIds.length > 0 && (
                                              <div className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-[10.5px] text-emerald-950 leading-snug break-words">
                                                <strong className="text-emerald-900">
                                                  Subbab PKL:{' '}
                                                </strong>
                                                {log.completedSubbabIds
                                                  .map((sid) => `✓ ${subbabNameById.get(sid) || sid}`)
                                                  .join(', ')}
                                              </div>
                                            )}

                                          {INTERN_HOURLY_BLOCK_DEFS.map((def) => {
                                            const text = (log.hourlyBlocks?.[def.key] || '').trim();
                                            if (!text) return null;
                                            return (
                                              <div
                                                key={def.key}
                                                className="leading-relaxed break-words"
                                              >
                                                <span className="font-bold text-emerald-900 tabular-nums">
                                                  [{def.timeRange}]
                                                </span>{' '}
                                                <span className="text-slate-800">{text}</span>
                                              </div>
                                            );
                                          })}

                                          {(log.catatanPembimbing || '').trim() && (
                                            <div className="mt-1.5 px-2.5 py-1.5 rounded bg-[#E8FAF3] border border-emerald-200 text-[10.5px] text-emerald-950 leading-snug break-words">
                                              <strong>Catatan Pembimbing:</strong>{' '}
                                              {log.catatanPembimbing}
                                            </div>
                                          )}

                                          {(logFotos.length > 0 || logVideoUrl) && (
                                            <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 space-y-1.5">
                                              {logFotos.length > 0 && (
                                                <div>
                                                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-1">
                                                    Dokumentasi Foto Kegiatan ({logFotos.length})
                                                  </div>
                                                  <div
                                                    className={`grid gap-2 ${
                                                      logFotos.length > 1
                                                        ? 'grid-cols-2 max-w-[340px]'
                                                        : 'grid-cols-1 max-w-[170px]'
                                                    }`}
                                                  >
                                                    {logFotos.map((foto, fIdx) => (
                                                      <div
                                                        key={`${log.id}-pdf-foto-${fIdx}`}
                                                        className="rounded border border-slate-300 bg-slate-50 overflow-hidden h-[84px] flex items-center justify-center p-0.5"
                                                      >
                                                        <img
                                                          src={normalizeDisplayImageUrl(foto)}
                                                          alt={`Dokumentasi ${fIdx + 1}`}
                                                          referrerPolicy="no-referrer"
                                                          className="max-w-full max-h-full object-contain"
                                                        />
                                                      </div>
                                                    ))}
                                                  </div>
                                                </div>
                                              )}

                                              {logVideoUrl && (
                                                <div>
                                                  <a
                                                    href={logVideoUrl}
                                                    data-pdf-link="true"
                                                    data-pdf-link-url={logVideoUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0E2228] text-white text-[10.5px] font-bold underline decoration-[#1DF27A] break-all"
                                                  >
                                                    <PlayCircle className="w-3.5 h-3.5 text-[#1DF27A] shrink-0" />
                                                    <span>
                                                      Putar / Buka Video Kegiatan ↗ ({logVideoUrl})
                                                    </span>
                                                  </a>
                                                </div>
                                              )}
                                            </div>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Signature Block on Final Page */}
                  {page.showSignature && <SignatureBlock />}
                </div>

                {/* MDA Gradient Footer Bar */}
                <MdaInternFooter pageNum={pageNum} totalPages={totalPages} />
              </section>
            </ScaledA4Page>
          );
        })}
      </div>
    </div>
  );
};
