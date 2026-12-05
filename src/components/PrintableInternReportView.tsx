import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Maximize2, Minimize2, PlayCircle, Printer } from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import {
  BrandingTemplateConfig,
  InternDailyLog,
  InternDivision,
  InternDivisionScheduleItem,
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
  generateAutoGeneralEvaluation,
  getAvailableLogMonths,
  getCurrentYearMonthLocal,
  getInternTargetKey,
  getStudentPlacement,
  INTERN_HOURLY_BLOCK_DEFS,
  type MutabaahMatrixResult,
  normalizeExternalMediaUrl,
  resolveInternHalamanPerJuz,
  resolveInternProgramConfig,
  resolveInternTrackerItems,
  resolveLogTilawahHalaman,
  resolveStudentDailySchedule,
  resolveStudentRelevantDivisions,
} from '../utils/internship';
import { resolveAdvisorSignatureUrl, resolveKepalaUnitName } from '../utils/officials';
import { getThemeStyles, mergeTemplateConfig } from '../utils/theme';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';
import { MdaLogo } from './MdaLogo';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const PDF_FONT_FAMILY = 'Arial, Helvetica, sans-serif';
const SECTION_PILL_BLUE = '#0099e5';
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
          WebkitTextSizeAdjust: '100%',
          textSizeAdjust: '100%',
        }}
      >
        {children}
      </div>
    </div>
  </div>
);

const AutoFitPageContent: React.FC<{
  depsKey: string;
  children: React.ReactNode;
}> = ({ depsKey, children }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const content = contentRef.current;
    if (!vp || !content) return;

    const applyFit = () => {
      content.style.transform = '';
      content.style.transformOrigin = 'top center';
      const availableH = vp.clientHeight;
      const contentH = content.scrollHeight;
      if (availableH > 0 && contentH > availableH + 2) {
        const fitScale = Math.max(0.7, (availableH - 4) / contentH);
        content.style.transform = `scale(${fitScale})`;
      }
    };

    applyFit();
    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!cancelled) applyFit();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [depsKey]);

  return (
    <div className="flex-1 min-h-0 px-4 pt-3.5 pb-2.5 flex flex-col bg-white">
      <div className="flex-1 min-h-0 rounded-[10px] border border-[#0f766e]/45 bg-white flex flex-col overflow-hidden">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background: 'linear-gradient(90deg, #059669 0%, #0d9488 55%, #0099e5 100%)',
          }}
        />
        <div ref={viewportRef} className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
          <div
            ref={contentRef}
            className="flex-1 w-full min-w-0 px-5 pt-3.5 pb-3 flex flex-col justify-between"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

async function waitForImagesInElement(el: HTMLElement): Promise<void> {
  // Wait briefly if any EnhancedSignatureImage is still processing auto-crop/enhancement
  const deadline = Date.now() + 1200;
  while (Date.now() < deadline) {
    const pendingEnhance = el.querySelector('img[data-enhancing="true"]');
    if (!pendingEnhance) break;
    await new Promise((r) => window.setTimeout(r, 40));
  }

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

function countWrappedLines(text: string, charsPerLine: number): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return clean
    .split(/\r?\n/)
    .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.trim().length / charsPerLine)), 0);
}

function estimateJournalTableRowHeightPx(log: InternDailyLog): number {
  const col1Lines = 4; // Date + Sholat/Amal
  const subbabCount = Array.isArray(log.completedSubbabIds) ? log.completedSubbabIds.length : 0;
  const col2Height =
    (log.divisionName ? 18 : 0) + (subbabCount > 0 ? Math.ceil(subbabCount / 2) * 13 + 10 : 14);

  const tilawahHalaman = resolveLogTilawahHalaman(log);
  let blockLinesHeight = 0;
  for (const def of INTERN_HOURLY_BLOCK_DEFS) {
    const val = (log.hourlyBlocks?.[def.key] || '').trim();
    if (!val) continue;
    const lines = Math.max(1, countWrappedLines(`[${def.timeRange}] ${val}`, 44));
    blockLinesHeight += lines * 13.5 + 4;
  }
  if ((log.kejadianPenting || '').trim()) {
    blockLinesHeight +=
      Math.max(1, countWrappedLines(`Kejadian Penting: ${log.kejadianPenting}`, 42)) * 12.5 + 10;
  }
  if ((log.catatanPembimbing || '').trim()) {
    blockLinesHeight +=
      Math.max(1, countWrappedLines(`Catatan Pembimbing: ${log.catatanPembimbing}`, 42)) * 12.5 + 10;
  }
  if (blockLinesHeight === 0 && tilawahHalaman === 0) blockLinesHeight = 20;

  const fotoCount = Array.isArray(log.fotoUrls) ? log.fotoUrls.filter(Boolean).slice(0, 2).length : 0;
  const videoHeight = normalizeExternalMediaUrl(log.videoUrl) ? 26 : 0;
  const col5Height = (fotoCount > 0 ? 54 : 0) + videoHeight;

  return Math.max(col1Lines * 12.5 + 12, col2Height, blockLinesHeight, col5Height) + 16;
}

const DIVISION_DENSITY_TIERS = [
  {
    containerSpacingCls: 'space-y-3.5 min-w-0',
    tableTextCls: 'text-[10.5px] leading-[1.4]',
    cellPadCls: 'px-2.5 py-2',
    headPadCls: 'px-2.5 py-2',
    noteBoxPadCls: 'px-3.5 py-2.5',
    rowPadPx: 16,
    linePx: 14.7,
    gapPx: 14,
    notePadPx: 20,
  },
  {
    containerSpacingCls: 'space-y-3 min-w-0',
    tableTextCls: 'text-[10.5px] leading-[1.36]',
    cellPadCls: 'px-2.5 py-[6.5px]',
    headPadCls: 'px-2.5 py-1.5',
    noteBoxPadCls: 'px-3.5 py-2',
    rowPadPx: 13,
    linePx: 14.3,
    gapPx: 12,
    notePadPx: 16,
  },
  {
    containerSpacingCls: 'space-y-2.5 min-w-0',
    tableTextCls: 'text-[10px] leading-[1.34]',
    cellPadCls: 'px-2.5 py-[5.5px]',
    headPadCls: 'px-2.5 py-1.5',
    noteBoxPadCls: 'px-3 py-1.5',
    rowPadPx: 11,
    linePx: 13.4,
    gapPx: 10,
    notePadPx: 12,
  },
  {
    containerSpacingCls: 'space-y-2 min-w-0',
    tableTextCls: 'text-[9.5px] leading-[1.28]',
    cellPadCls: 'px-2 py-1',
    headPadCls: 'px-2 py-1',
    noteBoxPadCls: 'px-3 py-1.5',
    rowPadPx: 8,
    linePx: 12.2,
    gapPx: 8,
    notePadPx: 12,
  },
] as const;

type DivisionDensityTier = (typeof DIVISION_DENSITY_TIERS)[number];

function estimateDivisionLayout(
  div: InternDivision,
  placement: InternStudentPlacement,
  divisionIndex: number,
  part: 'full' | 'top' | 'targets' = 'full'
): { chosenTier: DivisionDensityTier; fitsSinglePage: boolean } {
  const advisorDivisionNote =
    (placement.divisionNotes?.[div.id] || '').trim() ||
    (divisionIndex === 0 && placement.customTarget
      ? `Target Khusus: ${placement.customTarget}`
      : '');

  const includeTop = part === 'full' || part === 'top';
  const includeTargets = part === 'full' || part === 'targets';

  const jadwalLines = includeTop
    ? Math.max(
        1,
        div.jadwalMateri.reduce((sum, jm) => {
          const pLines = Math.max(1, countWrappedLines(jm.periode || '-', 28));
          const mLines = Math.max(1, countWrappedLines(jm.materi || '-', 56));
          return sum + Math.max(pLines, mLines);
        }, 0)
      )
    : 0;

  const subbabLines = includeTop
    ? Math.max(
        1,
        div.subbabs.reduce((sum, sb) => {
          const nLines = Math.max(1, countWrappedLines(sb.nama || '-', 23));
          const tLines = Math.max(1, countWrappedLines(sb.tugasUtama || '-', 60));
          return sum + Math.max(nLines, tLines);
        }, 0)
      )
    : 0;

  const targetLines = includeTargets
    ? Math.max(
        1,
        div.targetHasil.reduce((sum, tgt, tIdx) => {
          const real = placement.targetRealizations?.[getInternTargetKey(div.id, tIdx)];
          const tLines = Math.max(1, countWrappedLines(tgt || '-', 47));
          const realTextLines = countWrappedLines(real?.realisasi || '', 38);
          const catatanTextLines = (real?.catatanPembimbing || '').trim()
            ? countWrappedLines(`Catatan: ${real?.catatanPembimbing}`, 38)
            : 0;
          const rTotalLines = Math.max(1, realTextLines + catatanTextLines);
          return sum + Math.max(tLines, rTotalLines);
        }, 0)
      )
    : 0;

  const noteLines = includeTop ? Math.max(1, countWrappedLines(advisorDivisionNote || '-', 80)) : 0;

  const totalDivisionRows =
    (includeTop ? Math.max(1, div.jadwalMateri.length) + Math.max(1, div.subbabs.length) : 0) +
    (includeTargets ? Math.max(1, div.targetHasil.length) : 0);
  const totalTableLines = jadwalLines + subbabLines + targetLines;

  const sectionCount = (includeTop ? 2 : 0) + (includeTargets ? 1 : 0);
  const gapCount = includeTop ? (includeTargets ? 4 : 3) : 1;
  const maxDivisionContentPx = 885;

  const matchedTier = DIVISION_DENSITY_TIERS.find((tier) => {
    const estPx =
      84 +
      sectionCount * (18 + 27) +
      tier.gapPx * gapCount +
      (includeTop ? tier.notePadPx + noteLines * tier.linePx : 0) +
      totalDivisionRows * tier.rowPadPx +
      totalTableLines * tier.linePx;
    return estPx <= maxDivisionContentPx;
  });

  return {
    chosenTier: matchedTier || DIVISION_DENSITY_TIERS[DIVISION_DENSITY_TIERS.length - 1],
    fitsSinglePage: Boolean(matchedTier),
  };
}

interface InternPageSpec {
  type: 'summary' | 'matrix_full' | 'lpj_division' | 'journal';
  logs: InternDailyLog[];
  division?: InternDivision;
  divisionIndex?: number;
  divisionPart?: 'full' | 'top' | 'targets';
  showSignature: boolean;
}

interface JournalPageChunk {
  logs: InternDailyLog[];
  showSignature: boolean;
}

function buildInternPdfPages(
  logs: InternDailyLog[],
  relevantDivisions: InternDivision[],
  placement: InternStudentPlacement,
  measuredJournalChunks?: JournalPageChunk[] | null
): InternPageSpec[] {
  const pageBudget = 865;
  const signatureNeededPx = 190;

  const pages: InternPageSpec[] = [
    {
      type: 'summary',
      logs: [],
      showSignature: false,
    },
    {
      type: 'matrix_full',
      logs: [],
      showSignature: false,
    },
  ];

  // 1 Division = 1 A4 Page normally; auto-split across 2 pages if content/notes exceed 1 A4 sheet
  relevantDivisions.forEach((div, idx) => {
    const { fitsSinglePage } = estimateDivisionLayout(div, placement, idx, 'full');
    if (fitsSinglePage) {
      pages.push({
        type: 'lpj_division',
        logs: [],
        division: div,
        divisionIndex: idx,
        divisionPart: 'full',
        showSignature: false,
      });
    } else {
      pages.push({
        type: 'lpj_division',
        logs: [],
        division: div,
        divisionIndex: idx,
        divisionPart: 'top',
        showSignature: false,
      });
      pages.push({
        type: 'lpj_division',
        logs: [],
        division: div,
        divisionIndex: idx,
        divisionPart: 'targets',
        showSignature: false,
      });
    }
  });

  // All Daily Journal records placed AFTER all division pages
  if (logs.length === 0) {
    pages.push({
      type: 'journal',
      logs: [],
      showSignature: true,
    });
    return pages;
  }

  if (measuredJournalChunks && measuredJournalChunks.length > 0) {
    for (const chunk of measuredJournalChunks) {
      pages.push({
        type: 'journal',
        logs: chunk.logs,
        showSignature: chunk.showSignature,
      });
    }
    return pages;
  }

  let currentLogs: InternDailyLog[] = [];
  let usedPx = 66; // Section pill + table header

  for (const log of logs) {
    const rowH = Math.min(pageBudget - 68, estimateJournalTableRowHeightPx(log));
    if (currentLogs.length > 0 && usedPx + rowH > pageBudget) {
      pages.push({
        type: 'journal',
        logs: currentLogs,
        showSignature: false,
      });
      currentLogs = [log];
      usedPx = 66 + rowH;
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

const MiniInlineDonut: React.FC<{
  label: string;
  pct: number;
  fractionText: string;
  accentColor: string;
  darkColor: string;
}> = ({ label, pct, fractionText, accentColor, darkColor }) => {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const r = 18;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (safePct / 100) * c;

  return (
    <div className="flex flex-col items-center text-center min-w-[68px] px-1.5 py-1 rounded-md border border-slate-300 bg-white">
      <div className="relative w-[44px] h-[44px] shrink-0">
        <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90">
          <circle cx="24" cy="24" r={r} fill="none" stroke="#e2e8f0" strokeWidth="5.5" />
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={accentColor}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div
          className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums"
          style={{ color: darkColor }}
        >
          {safePct}%
        </div>
      </div>
      <div className="text-[9.5px] font-bold text-slate-800 leading-tight mt-0.5">{label}</div>
      <div className="text-[9px] text-slate-500 tabular-nums leading-tight">{fractionText}</div>
    </div>
  );
};

const Page1MiniKpiDonut: React.FC<{
  title: string;
  pct: number;
  primaryText: string;
  secondaryText: string;
  accentColor: string;
  darkColor: string;
}> = ({ title, pct, primaryText, secondaryText, accentColor, darkColor }) => {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const r = 18;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (safePct / 100) * c;

  return (
    <div className="bg-white border border-[#0f766e]/40 rounded-lg px-2.5 pt-2 pb-2 flex flex-col gap-1.5 min-w-0">
      <div className="text-[8.5px] font-bold uppercase tracking-[0.03em] leading-[1.35] text-[#064e3b] text-center pb-1 border-b border-emerald-100">
        {title}
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative w-[42px] h-[42px] shrink-0">
          <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90">
            <circle cx="24" cy="24" r={r} fill="none" stroke="#e2e8f0" strokeWidth="5.5" />
            <circle
              cx="24"
              cy="24"
              r={r}
              fill="none"
              stroke={accentColor}
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div
            className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums"
            style={{ color: darkColor }}
          >
            {safePct}%
          </div>
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[10.5px] font-bold text-[#0f172a] tabular-nums truncate">
            {primaryText}
          </div>
          <div className="text-[8.5px] text-slate-600 tabular-nums leading-snug break-words">
            {secondaryText}
          </div>
        </div>
      </div>
    </div>
  );
};

const MatrixBlockTable: React.FC<{
  matrix: MutabaahMatrixResult;
  summaryHeaderLabel: string;
  fullMonthRowsByItemId?: Map<string, { yesCount: number; answeredCount: number }>;
  rowPadClass?: string;
}> = ({ matrix, summaryHeaderLabel, fullMonthRowsByItemId, rowPadClass = 'py-1.5' }) => {
  const startDay = matrix.dayNumbers[0] || 1;
  const endDay = matrix.dayNumbers[matrix.dayNumbers.length - 1] || startDay;

  return (
    <table
      className="w-full table-fixed border-collapse text-[10.5px] bg-white text-[#1e293b]"
      style={{ fontFamily: PDF_FONT_FAMILY }}
    >
      <thead>
        <tr className="bg-[#5E746C] text-white">
          <th
            rowSpan={2}
            className="border border-slate-400 px-1 py-1.5 text-center font-bold w-[24px]"
          >
            No
          </th>
          <th
            rowSpan={2}
            className="border border-slate-400 px-2.5 py-1.5 text-left font-bold w-[224px]"
          >
            Kegiatan Ibadah &amp; Amal
          </th>
          <th
            colSpan={matrix.dayNumbers.length}
            className="border border-slate-400 px-1 py-1 text-center font-bold tracking-wide"
          >
            Tanggal {startDay} – {endDay} ({matrix.monthLabel})
          </th>
          <th
            rowSpan={2}
            className="border border-slate-400 px-1 py-1.5 text-center font-bold w-[86px] leading-tight"
          >
            {summaryHeaderLabel}
          </th>
        </tr>
        <tr className="bg-[#4B6059] text-white">
          {matrix.dayNumbers.map((d) => {
            const hasLog = Boolean(matrix.logByDay[d]);
            return (
              <th
                key={d}
                className={`border border-slate-400 py-1 px-0 text-center font-bold tabular-nums text-[10px] ${
                  hasLog ? 'text-[#1DF27A]' : 'text-slate-100'
                }`}
              >
                {d}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {matrix.rows.map((row, rIdx) => {
          const fullRow = fullMonthRowsByItemId?.get(row.item.id);
          const displayYes = fullRow ? fullRow.yesCount : row.yesCount;
          const displayAnswered = fullRow ? fullRow.answeredCount : row.answeredCount;
          const rowPct =
            displayAnswered > 0 ? Math.round((displayYes / displayAnswered) * 100) : 0;

          return (
            <tr key={row.item.id} className={rIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}>
              <td
                className={`border border-slate-300 px-1 ${rowPadClass} text-center font-bold text-slate-600 tabular-nums`}
              >
                {row.no}
              </td>
              <td
                className={`border border-slate-300 px-2.5 ${rowPadClass} font-normal text-[#1e293b] whitespace-normal break-words leading-snug`}
              >
                {row.item.label}
              </td>
              {row.cells.map((cell, cIdx) => {
                const dNum = matrix.dayNumbers[cIdx];
                return (
                  <td
                    key={`${row.item.id}-${dNum}`}
                    className={`border border-slate-300 ${rowPadClass} px-0 text-center font-bold tabular-nums ${
                      cell === 'yes'
                        ? 'bg-emerald-50/75 text-emerald-700'
                        : cell === 'no'
                          ? 'bg-rose-50/75 text-rose-600'
                          : 'text-slate-300'
                    }`}
                  >
                    {cell === 'yes' ? '✓' : cell === 'no' ? '✗' : '-'}
                  </td>
                );
              })}
              <td
                className={`border border-slate-300 px-1 ${rowPadClass} text-center font-bold tabular-nums text-[#1e293b] whitespace-nowrap text-[10px]`}
              >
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
  const journalMeasureWrapperRef = useRef<HTMLDivElement | null>(null);
  const journalMeasureTbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const signatureMeasureRef = useRef<HTMLDivElement | null>(null);
  const footerMeasureRef = useRef<HTMLDivElement | null>(null);
  const [measuredJournalState, setMeasuredJournalState] = useState<{
    key: string;
    chunks: JournalPageChunk[];
  } | null>(null);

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
    () =>
      resolveStudentRelevantDivisions(
        programConfig,
        student?.id,
        studentLogs,
        profile,
        student?.kelas
      ),
    [programConfig, student?.id, student?.kelas, studentLogs, profile]
  );

  const relevantScheduleSlots = useMemo(
    () => resolveStudentDailySchedule(programConfig, student?.kelas),
    [programConfig, student?.kelas]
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
    for (const d of programConfig.divisions || []) {
      for (const sb of d.subbabs || []) {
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

  const page1MutabaahColumns = useMemo(() => {
    const monthHasAnswered = matrixFullMonth.rows.some((r) => r.answeredCount > 0);
    const overallStatById = new Map(stats.itemStats.map((st) => [st.item.id, st]));

    const mapped = matrixFullMonth.rows.map((row) => {
      const fallback = overallStatById.get(row.item.id);
      const useFallback = !monthHasAnswered && studentLogs.length > 0 && fallback;
      const yes = useFallback ? fallback.yesCount : row.yesCount;
      const answered = useFallback ? fallback.totalAnswered : row.answeredCount;
      const pct = answered > 0 ? Math.round((yes / answered) * 100) : 0;
      return {
        id: row.item.id,
        label: row.item.label,
        group: row.item.group,
        yes,
        answered,
        pct,
      };
    });

    return {
      leftSholat: mapped.filter((m) => m.group === 'sholat'),
      rightOther: mapped.filter((m) => m.group !== 'sholat'),
      usingFallbackOverall: !monthHasAnswered && studentLogs.length > 0,
    };
  }, [matrixFullMonth.rows, stats.itemStats, studentLogs.length]);

  const docRecap = useMemo(() => {
    let totalFotos = 0;
    let totalVideos = 0;
    for (const log of studentLogs) {
      if (Array.isArray(log.fotoUrls)) {
        totalFotos += log.fotoUrls.filter((u) => Boolean(String(u || '').trim())).length;
      }
      if (normalizeExternalMediaUrl(log.videoUrl)) {
        totalVideos += 1;
      }
    }
    const scheduleCompliancePct =
      stats.totalDays > 0
        ? Math.round((competenceSummary.logsWithScheduleCount / stats.totalDays) * 100)
        : 0;
    return {
      totalFotos,
      totalVideos,
      scheduleCompliancePct,
    };
  }, [studentLogs, stats.totalDays, competenceSummary.logsWithScheduleCount]);

  const totalTrackerYes = stats.sholatYesTotal + stats.otherYesTotal;
  const totalTrackerAnswered = stats.sholatAnsweredTotal + stats.otherAnsweredTotal;
  const trackerCompliancePct =
    totalTrackerAnswered > 0 ? Math.round((totalTrackerYes / totalTrackerAnswered) * 100) : 0;

  const advisorGeneralEvaluation = useMemo(() => {
    const manualSaved = (studentPlacement.generalEvaluation || '').trim();
    const autoSummary = generateAutoGeneralEvaluation({
      studentName: student?.nama || 'Santri',
      divisionNames: relevantDivInfo.divisions.map((d) => d.nama),
      totalDays: stats.totalDays,
      completedSubbabsCount: competenceSummary.completedSubbabsCount,
      tilawahHalaman: tilawahProgress.totalHalaman,
      trackerCompliancePct,
    });

    return {
      competenceFocus: (profile?.kompetensiMagang || '').trim(),
      isCustomSaved: Boolean(manualSaved),
      summaryText: manualSaved || autoSummary,
    };
  }, [
    studentPlacement.generalEvaluation,
    student?.nama,
    relevantDivInfo.divisions,
    stats.totalDays,
    competenceSummary.completedSubbabsCount,
    tilawahProgress.totalHalaman,
    trackerCompliancePct,
    profile?.kompetensiMagang,
  ]);

  const journalMeasureFingerprint = useMemo(
    () =>
      [
        student?.id || '',
        studentLogs
          .map(
            (l) =>
              `${l.id}:${l.updatedAt || ''}:${(l.catatanPembimbing || '').length}:${(l.fotoUrls || []).length}`
          )
          .join('|'),
        trackerItems.length,
        tpl.pesanPenutupHalaman2 || '',
        tpl.alamat || '',
        profile?.pembimbingNama || '',
      ].join('::'),
    [student?.id, studentLogs, trackerItems.length, tpl.pesanPenutupHalaman2, tpl.alamat, profile?.pembimbingNama]
  );

  useLayoutEffect(() => {
    if (!student || studentLogs.length === 0) {
      if (measuredJournalState !== null) {
        setMeasuredJournalState(null);
      }
      return;
    }

    const computeMeasuredChunks = () => {
      const wrapperEl = journalMeasureWrapperRef.current;
      const tbodyEl = journalMeasureTbodyRef.current;
      const sigEl = signatureMeasureRef.current;
      const footerEl = footerMeasureRef.current;
      if (!wrapperEl || !tbodyEl) return;

      const wrapperTop = wrapperEl.getBoundingClientRect().top;
      const tbodyTop = tbodyEl.getBoundingClientRect().top;
      const headerPlusTheadH = Math.max(120, Math.round(tbodyTop - wrapperTop));
      const footerH = footerEl ? Math.round(footerEl.getBoundingClientRect().height) : 60;
      const sigH = sigEl ? Math.round(sigEl.getBoundingClientRect().height) : 176;

      // 1123px A4 - footer - AutoFit wrapper chrome (pt-3.5+pb-2.5+border+bar = 29px) - content padding (pt-3.5+pb-3 = 26px) - 10px breathing margin
      const safePageContentBudget = Math.max(700, A4_HEIGHT_PX - footerH - 55 - 10);

      const rowNodes = Array.from(tbodyEl.children) as HTMLElement[];
      if (rowNodes.length !== studentLogs.length) return;

      const chunks: JournalPageChunk[] = [];
      let currentLogs: InternDailyLog[] = [];
      let currentY = headerPlusTheadH;

      for (let i = 0; i < studentLogs.length; i++) {
        const rowH = Math.ceil(rowNodes[i].getBoundingClientRect().height);
        if (currentLogs.length > 0 && currentY + rowH > safePageContentBudget) {
          chunks.push({ logs: currentLogs, showSignature: false });
          currentLogs = [studentLogs[i]];
          currentY = headerPlusTheadH + rowH;
        } else {
          currentLogs.push(studentLogs[i]);
          currentY += rowH;
        }
      }

      if (currentLogs.length > 0) {
        // SignatureBlock includes mt-3 (12px) gap above it
        const fitsSignatureOnLastJournalPage = currentY + sigH + 12 <= safePageContentBudget;
        chunks.push({
          logs: currentLogs,
          showSignature: fitsSignatureOnLastJournalPage,
        });
        if (!fitsSignatureOnLastJournalPage) {
          chunks.push({
            logs: [],
            showSignature: true,
          });
        }
      }

      const nextSig = chunks
        .map((c) => `${c.logs.map((l) => l.id).join(',')}:${c.showSignature ? 1 : 0}`)
        .join('|');
      const prevSig =
        measuredJournalState?.key === journalMeasureFingerprint
          ? measuredJournalState.chunks
              .map((c) => `${c.logs.map((l) => l.id).join(',')}:${c.showSignature ? 1 : 0}`)
              .join('|')
          : '';

      if (nextSig !== prevSig) {
        setMeasuredJournalState({
          key: journalMeasureFingerprint,
          chunks,
        });
      }
    };

    computeMeasuredChunks();
    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!cancelled) computeMeasuredChunks();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [journalMeasureFingerprint, student, studentLogs]);

  const activeMeasuredChunks =
    measuredJournalState?.key === journalMeasureFingerprint ? measuredJournalState.chunks : null;

  const pages = useMemo(
    () =>
      buildInternPdfPages(
        studentLogs,
        relevantDivInfo.divisions,
        studentPlacement,
        activeMeasuredChunks
      ),
    [studentLogs, relevantDivInfo.divisions, studentPlacement, activeMeasuredChunks]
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

        for (const linkItem of pageLinks) {
          const primaryRect = linkItem.rects[0];
          const textX = Math.max(0, Math.min(imgWidth - 10, primaryRect.x));
          const textY = Math.max(3, Math.min(imgHeight - 2, primaryRect.y + primaryRect.h * 0.7));
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8);
          pdf.text(linkItem.cleanUrl, textX, textY);
        }

        pdf.addImage(pngDataUrl, 'PNG', imgX, imgY, imgWidth, imgHeight, undefined, 'FAST');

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
      className="mt-auto shrink-0 px-8 py-2.5 flex items-center justify-between gap-4 text-[10px] text-slate-950"
      style={{
        background: theme.footerGradient,
        fontFamily: PDF_FONT_FAMILY,
      }}
    >
      <div className="font-semibold max-w-[290px] leading-snug break-words">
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

  const SignatureBlock = () => {
    const pembimbingName =
      profile?.pembimbingNama ||
      relevantDivInfo.effectivePembimbing ||
      student.waliKelasNama ||
      'Pembimbing PKL';

    const advisorSignature = resolveAdvisorSignatureUrl({
      pembimbingName,
      teachers: db.teachers,
      periods: db.periods,
      waliKelasId: student.waliKelasId,
      waliKelasNama: student.waliKelasNama,
      profilePembimbingTtdUrl: profile?.pembimbingTtdUrl,
      externalAdvisorSignatures: programConfig.externalAdvisorSignatures,
    });

    return (
      <div className="mt-3 border border-[#0f766e]/50 bg-white rounded-lg overflow-hidden">
        <div className="bg-[#f0fdf4] border-b border-emerald-200/80 px-4 py-1.5 flex items-center justify-between text-[10px]">
          <span className="font-bold text-[#064e3b] uppercase tracking-wide">
            Lembar Pengesahan Laporan PKL &amp; Mutabaah Ibadah
          </span>
          <span className="font-semibold text-slate-700">
            {tpl.kotaTanggal || 'Sukoharjo'},{' '}
            {new Date().toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </span>
        </div>
        <div className="px-4 py-3 grid grid-cols-3 gap-4 text-center text-[10.5px] text-[#1e293b]">
          <div className="flex flex-col items-center justify-between min-h-[116px]">
            <div>
              <div className="text-slate-600">Santri PKL / Peserta,</div>
              <div className="font-semibold text-slate-800">Peserta Magang</div>
            </div>
            <div className="flex flex-col items-center">
              <div className="h-16 w-[160px] flex items-center justify-center mb-1">
                {profile?.santriTtdUrl && (
                  <EnhancedSignatureImage
                    src={profile.santriTtdUrl}
                    alt={`TTD ${student.nama}`}
                    mode="signature"
                    maxWidth={240}
                    className="max-h-16 max-w-[160px] w-auto h-auto object-contain"
                  />
                )}
              </div>
              <div className="font-bold text-slate-900 underline break-words max-w-[190px]">
                {student.nama}
              </div>
              <div className="text-[9.5px] text-slate-500">
                ID: {student.nisnMda} · {student.kelas}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between min-h-[116px]">
            <div>
              <div className="text-slate-600">Mengetahui,</div>
              <div className="font-semibold text-slate-800">Pembimbing PKL</div>
            </div>
            <div className="flex flex-col items-center">
              <div className="h-16 w-[160px] flex items-center justify-center mb-1">
                {advisorSignature.ttdUrl && (
                  <EnhancedSignatureImage
                    src={advisorSignature.ttdUrl}
                    alt={`TTD ${pembimbingName}`}
                    mode="signature"
                    maxWidth={240}
                    className="max-h-16 max-w-[160px] w-auto h-auto object-contain"
                  />
                )}
              </div>
              <div className="font-bold text-slate-900 underline break-words max-w-[190px]">
                {pembimbingName}
              </div>
              <div className="text-[9.5px] text-slate-500">Pembimbing PKL</div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between min-h-[116px]">
            <div>
              <div className="text-slate-600">Disahkan oleh,</div>
              <div className="font-semibold text-slate-800">Kepala Unit MDA</div>
            </div>
            <div className="flex flex-col items-center">
              <div className="h-16 w-[160px] flex items-center justify-center mb-1">
                {activePeriod?.ttdKepalaUnitUrl && (
                  <EnhancedSignatureImage
                    src={activePeriod.ttdKepalaUnitUrl}
                    alt="TTD Kepala Unit"
                    mode="signature"
                    maxWidth={240}
                    className="max-h-16 max-w-[160px] w-auto h-auto object-contain"
                  />
                )}
              </div>
              <div className="font-bold text-slate-900 underline break-words max-w-[190px]">
                {resolveKepalaUnitName(activePeriod?.kepalaUnitMda)}
              </div>
              <div className="text-[9.5px] text-slate-500">Kepala Unit MDA</div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const activeRatioPct =
    relevantDivInfo.targetDaysTotal > 0
      ? Math.min(
          100,
          Math.round((stats.totalDays / relevantDivInfo.targetDaysTotal) * 100)
        )
      : stats.totalDays > 0
        ? 100
        : 0;
  const placedDivisionsSummaryText =
    relevantDivInfo.placedDivisions.length > 0
      ? relevantDivInfo.placedDivisions
          .map((d) =>
            d.durasiHari > 0
              ? `${d.nama} (${d.durasiHari} Hr)`
              : d.periodeLabel
                ? `${d.nama} (${d.periodeLabel})`
                : d.nama
          )
          .join(', ')
      : relevantDivInfo.divisions.length > 0
        ? relevantDivInfo.divisions.map((d) => d.nama).join(', ')
        : '-';

  const matrixRowPadClass = trackerItems.length >= 11 ? 'py-1.5' : 'py-2';

  const FullMonthMatrixSection = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-block text-slate-950 font-bold text-[11px] px-4 py-1 rounded-full tracking-wide"
          style={{ backgroundColor: SECTION_PILL_BLUE }}
        >
          MATRIKS MUTABAAH IBADAH (1 BULAN PENUH)
        </div>
        <div className="text-[10.5px] font-semibold text-slate-700">
          Periode: {matrixFirstHalf.monthLabel} ·{' '}
          <span className="text-emerald-700 font-bold">✓ Terpenuhi</span> /{' '}
          <span className="text-rose-600 font-bold">✗ Tidak</span>
        </div>
      </div>

      <div className="border border-slate-400">
        <MatrixBlockTable
          matrix={matrixFirstHalf}
          summaryHeaderLabel="Total 1–15"
          rowPadClass={matrixRowPadClass}
        />
      </div>

      <div className="border border-slate-400">
        <MatrixBlockTable
          matrix={matrixSecondHalf}
          summaryHeaderLabel="Total 1 Bulan (%)"
          fullMonthRowsByItemId={fullMonthRowsByItemId}
          rowPadClass={matrixRowPadClass}
        />
      </div>
    </div>
  );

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
                className="a4-page rapor-a4-page relative w-[794px] h-[1123px] print:w-[210mm] print:h-[297mm] mx-auto bg-white text-[#1e293b] flex flex-col justify-between overflow-hidden"
                style={{
                  backgroundColor: '#FFFFFF',
                  fontFamily: PDF_FONT_FAMILY,
                }}
              >
                {/* Page Main Body with automatic mobile overflow protection above official gradient footer */}
                <AutoFitPageContent
                  depsKey={`${pageNum}-${totalPages}-${student.id}-${selectedMatrixMonth}-${activeScale}-${page.type}-${page.division?.id || ''}-${page.divisionPart || ''}-${page.logs.length}`}
                >
                    <div className="space-y-3.5 min-w-0">
                    {/* Sub-header persis gaya Rapor Santri Hal. 2–4 dengan ruang kop lega */}
                    <div className="flex items-center justify-between gap-4 pb-3.5 border-b-[1.5px] border-slate-300">
                      <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
                      <div className="text-right leading-snug min-w-0">
                        <div className="font-bold text-[14.5px] text-slate-900 uppercase leading-tight">
                          LAPORAN PERTANGGUNGJAWABAN (LPJ) MAGANG &amp; MUTABAAH IBADAH
                        </div>
                        <div className="text-[11px] font-bold text-[#0099e5] mt-0.5">
                          {tpl.namaLembaga} · {tpl.namaPesantren}
                        </div>
                        <div className="text-[10.5px] text-slate-700 tabular-nums mt-0.5">
                          Nama Santri:{' '}
                          <span className="font-bold text-slate-950">{student.nama}</span> ·{' '}
                          {student.nisnMda} ({student.kelas}) ·{' '}
                          <span className="font-bold text-[#064e3b]">
                            Hal. {pageNum} dari {totalPages}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* ================= PAGE 1: IDENTITAS RINGKAS, 4 MINI KPI & MATRIKS 1 BULAN ================= */}
                    {page.type === 'summary' && (
                      <div className="space-y-2.5 min-w-0">
                        {/* Kotak Identitas Eye-Catching Khas MDA */}
                        <div className="bg-white border border-[#0f766e]/65 rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(6,78,59,0.06)] min-w-0">
                          <div
                            className="h-[4px] w-full"
                            style={{
                              background:
                                'linear-gradient(90deg, #059669 0%, #0d9488 55%, #0891b2 100%)',
                            }}
                          />
                          <div className="bg-[#f0fdf4] border-b border-emerald-200/80 px-3.5 py-1.5 flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#064e3b]">
                              Identitas, Penempatan &amp; Jadwal Kerja Harian
                            </span>
                            <span className="text-[10.5px] font-bold text-[#0f766e] tabular-nums shrink-0">
                              {relevantDivInfo.targetDaysTotal > 0
                                ? `${stats.totalDays} / ${relevantDivInfo.targetDaysTotal} Hari PKL Tercatat`
                                : `${stats.totalDays} Hari PKL Tercatat`}
                            </span>
                          </div>

                          <div className="px-4 py-2.5 text-[11px] bg-white min-w-0">
                            <div className="grid grid-cols-2 gap-4 min-w-0">
                              <table className="w-full table-fixed">
                                <tbody>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold w-[96px] align-top">
                                      Nama Santri
                                    </td>
                                    <td className="py-[3px] font-bold text-slate-950 align-top break-words leading-snug">
                                      : {student.nama}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold align-top">
                                      ID / Kelas
                                    </td>
                                    <td className="py-[3px] font-bold text-slate-900 tabular-nums align-top break-words leading-snug">
                                      : {student.nisnMda} · {student.kelas}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold align-top">
                                      Divisi PKL
                                    </td>
                                    <td className="py-[3px] font-bold text-slate-950 align-top break-words leading-snug">
                                      : {placedDivisionsSummaryText}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold align-top">
                                      Pembimbing
                                    </td>
                                    <td className="py-[3px] font-semibold text-slate-900 align-top break-words leading-snug">
                                      :{' '}
                                      {relevantDivInfo.effectiveTeamName
                                        ? `${relevantDivInfo.effectiveTeamName} · `
                                        : ''}
                                      {profile?.pembimbingNama ||
                                        relevantDivInfo.effectivePembimbing ||
                                        student.waliKelasNama ||
                                        '-'}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>

                              <table className="w-full table-fixed">
                                <tbody>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold w-[104px] align-top">
                                      Tempat Magang
                                    </td>
                                    <td className="py-[3px] font-bold text-slate-950 align-top break-words leading-snug">
                                      : {profile?.tempatMagang || '-'}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold align-top">
                                      Periode Magang
                                    </td>
                                    <td className="py-[3px] font-medium text-slate-900 align-top break-words leading-snug">
                                      :{' '}
                                      {formattedMagangPeriod ||
                                        relevantDivInfo.effectiveScheduleLabel ||
                                        '-'}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-[3px] text-[#065f46] font-semibold align-top">
                                      Income Magang
                                    </td>
                                    <td className="py-[3px] font-bold text-[#047857] tabular-nums align-top break-words leading-snug">
                                      : {formatRupiah(profile?.incomeMagangRp || 0)}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {relevantScheduleSlots.length > 0 && (
                            <div className="bg-[#f0fdf4] px-3.5 py-1.5 border-t border-emerald-200/80 text-[10px] leading-snug text-slate-900 break-words">
                              <span className="font-bold text-[#064e3b]">
                                Jadwal Kerja Harian:{' '}
                              </span>
                              {relevantScheduleSlots.map((slot, sIdx) => (
                                <span key={slot.id}>
                                  {sIdx > 0 ? ' · ' : ''}
                                  <strong className="text-[#0f766e] tabular-nums">
                                    {slot.waktu}
                                  </strong>{' '}
                                  <span className="text-slate-900">{slot.kegiatan}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* 4 Ringkasan KPI Mini */}
                        <div className="grid grid-cols-4 gap-2">
                          <Page1MiniKpiDonut
                            title="Tilawah Al-Qur'an"
                            pct={tilawahProgress.pct}
                            primaryText={`${tilawahProgress.totalJuz.toLocaleString('id-ID')} / 30 Juz`}
                            secondaryText={`${tilawahProgress.totalHalaman.toLocaleString('id-ID')} / ${tilawahProgress.targetHalaman} Hal`}
                            accentColor={theme.barFill}
                            darkColor={theme.darkPill}
                          />
                          <Page1MiniKpiDonut
                            title="Hari Aktif PKL"
                            pct={activeRatioPct}
                            primaryText={
                              relevantDivInfo.targetDaysTotal > 0
                                ? `${stats.totalDays} / ${relevantDivInfo.targetDaysTotal} Hari`
                                : `${stats.totalDays} Hari`
                            }
                            secondaryText={`Jadwal patuh: ${competenceSummary.logsWithScheduleCount} hr`}
                            accentColor="#059669"
                            darkColor={theme.darkPill}
                          />
                          <Page1MiniKpiDonut
                            title="Subbab Divisi"
                            pct={competenceSummary.overallPct}
                            primaryText={`${competenceSummary.completedSubbabsCount} / ${competenceSummary.totalSubbabs} Subbab`}
                            secondaryText={`${relevantDivInfo.divisions.length} divisi aktif`}
                            accentColor="#0284c7"
                            darkColor={theme.darkPill}
                          />
                          <Page1MiniKpiDonut
                            title="Mutabaah Ibadah"
                            pct={trackerCompliancePct}
                            primaryText={`${totalTrackerYes} / ${totalTrackerAnswered} Cek`}
                            secondaryText={`Sholat ${stats.sholatPct}% · Amal ${stats.otherPct}%`}
                            accentColor="#0d9488"
                            darkColor={theme.darkPill}
                          />
                        </div>

                        {/* Ringkasan Eksekutif Halaman 1: Capaian Divisi, Mutabaah Ibadah & Kebersihan, serta Rekap Dokumentasi */}
                        <div className="space-y-2.5">
                          <div className="bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-[11px] font-bold text-[#064e3b] uppercase tracking-wide">
                                Ringkasan Capaian Per Divisi PKL
                              </div>
                              <div className="text-[9.5px] font-semibold text-slate-500 tabular-nums">
                                {competenceSummary.divisions.length} Divisi Terjadwal
                              </div>
                            </div>
                            <div
                              className={
                                competenceSummary.divisions.length > 2
                                  ? 'grid grid-cols-2 gap-x-4 gap-y-1.5'
                                  : 'space-y-1.5'
                              }
                            >
                              {competenceSummary.divisions.map((item) => (
                                <div key={`summary-bar-${item.division.id}`} className="space-y-0.5 min-w-0">
                                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                                    <span className="text-slate-800 truncate">{item.division.nama}</span>
                                    <span className="text-emerald-800 tabular-nums shrink-0">
                                      {item.completedCount}/{item.totalCount} Subbab ({item.pct}%)
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200">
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
                          </div>

                          {/* Bagian A — Ringkasan Mutabaah Ibadah & Amal Kebersihan (2 Kolom Progress Bar Mini) */}
                          <div className="bg-white border border-[#0f766e]/40 rounded-lg overflow-hidden">
                            <div className="bg-[#f0fdf4] border-b border-emerald-200/80 px-3.5 py-1.5 flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#064e3b]">
                                Ringkasan Mutabaah Ibadah &amp; Amal Kebersihan
                              </span>
                              <span className="text-[9.5px] font-semibold text-[#0f766e] tabular-nums">
                                {page1MutabaahColumns.usingFallbackOverall
                                  ? 'Rekap Akumulasi Jurnal'
                                  : `Periode: ${matrixFullMonth.monthLabel}`}
                              </span>
                            </div>
                            <div className="px-3.5 py-2.5 grid grid-cols-2 gap-4 bg-white">
                              {/* Kolom Kiri: Sholat 5 Waktu */}
                              <div className="space-y-1.5 min-w-0">
                                <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#065f46] border-b border-emerald-100 pb-0.5">
                                  Sholat Wajib 5 Waktu
                                </div>
                                {page1MutabaahColumns.leftSholat.map((row) => (
                                  <div key={`p1-sholat-${row.id}`} className="space-y-0.5 min-w-0">
                                    <div className="flex items-center justify-between gap-2 text-[9.5px]">
                                      <span className="text-slate-800 font-medium truncate">
                                        {row.label}
                                      </span>
                                      <span className="font-bold text-[#047857] tabular-nums shrink-0">
                                        {row.pct}%
                                      </span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/80">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${row.pct}%`,
                                          backgroundColor: '#059669',
                                        }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {/* Kolom Kanan: Tilawah, Kebersihan & Amal Lainnya */}
                              <div className="space-y-1.5 min-w-0">
                                <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#0f766e] border-b border-teal-100 pb-0.5">
                                  Tilawah &amp; Amal Kebersihan
                                </div>
                                {page1MutabaahColumns.rightOther.map((row) => (
                                  <div key={`p1-other-${row.id}`} className="space-y-0.5 min-w-0">
                                    <div className="flex items-center justify-between gap-2 text-[9.5px]">
                                      <span className="text-slate-800 font-medium truncate">
                                        {row.label}
                                      </span>
                                      <span className="font-bold text-[#0f766e] tabular-nums shrink-0">
                                        {row.pct}%
                                      </span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden border border-slate-200/80">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${row.pct}%`,
                                          backgroundColor: '#0d9488',
                                        }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Bagian B — Rekap Dokumentasi & Catatan Evaluasi Umum Pembimbing PKL */}
                          <div className="space-y-2">
                            <div className="grid grid-cols-4 gap-2">
                              <div className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-center">
                                <div className="text-[8.5px] font-bold uppercase text-slate-500">
                                  Hari PKL Tercatat
                                </div>
                                <div className="text-[12px] font-bold text-[#064e3b] tabular-nums mt-0.5">
                                  {stats.totalDays} Hari
                                </div>
                              </div>
                              <div className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-center">
                                <div className="text-[8.5px] font-bold uppercase text-slate-500">
                                  Kepatuhan Jadwal Kerja
                                </div>
                                <div className="text-[12px] font-bold text-[#0f766e] tabular-nums mt-0.5">
                                  {docRecap.scheduleCompliancePct}% ({competenceSummary.logsWithScheduleCount} Hr)
                                </div>
                              </div>
                              <div className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-center">
                                <div className="text-[8.5px] font-bold uppercase text-slate-500">
                                  Total Foto Dokumentasi
                                </div>
                                <div className="text-[12px] font-bold text-[#0284c7] tabular-nums mt-0.5">
                                  {docRecap.totalFotos} Foto
                                </div>
                              </div>
                              <div className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-center">
                                <div className="text-[8.5px] font-bold uppercase text-slate-500">
                                  Total Tautan Video
                                </div>
                                <div className="text-[12px] font-bold text-slate-900 tabular-nums mt-0.5">
                                  {docRecap.totalVideos} Video
                                </div>
                              </div>
                            </div>

                            <div className="border border-[#0f766e]/40 rounded-lg bg-[#f4faf7] px-3.5 py-2 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-[10px] font-bold uppercase tracking-wide text-[#064e3b]">
                                  Catatan &amp; Evaluasi Umum Pembimbing PKL
                                </div>
                                {advisorGeneralEvaluation.competenceFocus && (
                                  <span className="text-[9px] font-semibold text-[#0f766e] truncate max-w-[280px]">
                                    Fokus: {advisorGeneralEvaluation.competenceFocus}
                                  </span>
                                )}
                              </div>
                              <p className="text-[9.5px] leading-[1.45] text-[#1e293b] whitespace-pre-line">
                                {advisorGeneralEvaluation.summaryText}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ================= PAGE 2: MATRIKS MUTABAAH IBADAH (1 BULAN PENUH) ================= */}
                    {page.type === 'matrix_full' && <FullMonthMatrixSection />}

                    {/* ================= LAPORAN PER DIVISI (1 HALAMAN A4 ATAU AUTO-LANJUTAN BILA CATATAN/BARIS PANJANG) ================= */}
                    {page.type === 'lpj_division' && page.division && (() => {
                      const div = page.division;
                      const part = page.divisionPart || 'full';
                      const showTopSections = part === 'full' || part === 'top';
                      const showTargetSection = part === 'full' || part === 'targets';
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
                      const advisorDivisionNote =
                        (studentPlacement.divisionNotes?.[div.id] || '').trim() ||
                        (page.divisionIndex === 0 && relevantDivInfo.effectiveCustomTarget
                          ? `Target Khusus: ${relevantDivInfo.effectiveCustomTarget}`
                          : '');

                      const { chosenTier } = estimateDivisionLayout(
                        div,
                        studentPlacement,
                        page.divisionIndex ?? 0,
                        part
                      );
                      const {
                        containerSpacingCls,
                        tableTextCls,
                        cellPadCls,
                        headPadCls,
                        noteBoxPadCls,
                      } = chosenTier;

                      return (
                        <div className={containerSpacingCls}>
                          {/* 1) Header Divisi (Pil Biru #0099e5 Rapor) + 3 Donut Chart Mini Compact */}
                          <div className="flex items-center justify-between gap-3 border border-slate-300 rounded-lg px-3.5 py-2 bg-white">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div
                                className="inline-block text-slate-950 font-bold text-[10.5px] px-3.5 py-0.5 rounded-full tracking-wide"
                                style={{ backgroundColor: SECTION_PILL_BLUE }}
                              >
                                LAPORAN DIVISI {(page.divisionIndex ?? 0) + 1} /{' '}
                                {relevantDivInfo.divisions.length}
                                {part === 'targets' ? ' (LANJUTAN)' : ''}
                              </div>
                              <div className="text-[13.5px] font-bold text-slate-950 leading-tight break-words">
                                {div.nama}
                              </div>
                              <div className="text-[10px] text-slate-600 tabular-nums leading-snug">
                                {div.durasiHari > 0 ? `Durasi: ${div.durasiHari} Hari · ` : ''}
                                {div.periodeLabel ? `${div.periodeLabel} · ` : ''}
                                {divLogsCount} hari jurnal tercatat
                              </div>
                            </div>

                            <div className="flex items-stretch gap-1.5 shrink-0">
                              <MiniInlineDonut
                                label="Subbab"
                                pct={compPct}
                                fractionText={`${compCount}/${totalCount}`}
                                accentColor="#0284c7"
                                darkColor={theme.darkPill}
                              />
                              <MiniInlineDonut
                                label="Materi"
                                pct={jadwalStats.pct}
                                fractionText={`${jadwalStats.doneCount}/${jadwalStats.totalCount}`}
                                accentColor="#059669"
                                darkColor={theme.darkPill}
                              />
                              <MiniInlineDonut
                                label="Target"
                                pct={targetStats.pct}
                                fractionText={`${targetStats.tercapaiCount}/${targetStats.totalCount}`}
                                accentColor={theme.barFill}
                                darkColor={theme.darkPill}
                              />
                            </div>
                          </div>

                          {showTopSections && (
                            <>
                              {/* 2) Tahap Pembelajaran & Progres Materi */}
                              <div className="space-y-1 min-w-0">
                            <div className="text-[10.5px] font-bold text-slate-900">
                              Tahap Pembelajaran &amp; Progres Materi
                            </div>
                            <table
                              className={`w-full table-fixed border-collapse bg-white ${tableTextCls}`}
                            >
                              <thead>
                                <tr className="bg-[#5E746C] text-white text-left">
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[28px]`}
                                  >
                                    No
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} w-[28%]`}
                                  >
                                    Periode / Tahap
                                  </th>
                                  <th className={`border border-slate-400 ${headPadCls}`}>
                                    Materi Pembelajaran
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[92px]`}
                                  >
                                    Status Progres
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {div.jadwalMateri.length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={4}
                                      className={`border border-slate-300 ${cellPadCls} text-center text-slate-500`}
                                    >
                                      Belum ada tahap pembelajaran pada divisi ini.
                                    </td>
                                  </tr>
                                ) : (
                                  div.jadwalMateri.map((jm, jIdx) => {
                                    const stage = jadwalStats.stages.find(
                                      (s) => s.item.id === jm.id
                                    );
                                    const st = stage?.status || 'terjadwal';
                                    return (
                                      <tr
                                        key={`lpj-jdl-${jm.id}`}
                                        className={jIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}
                                      >
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center font-bold text-slate-600 tabular-nums align-top`}
                                        >
                                          {jIdx + 1}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} font-bold text-[#1e293b] align-top break-words`}
                                        >
                                          {jm.periode || '-'}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-[#1e293b] align-top break-words`}
                                        >
                                          {jm.materi || '-'}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center font-bold align-top whitespace-nowrap`}
                                        >
                                          {st === 'tercapai' ? (
                                            <span className="text-emerald-700">✓ Tercapai</span>
                                          ) : st === 'berjalan' ? (
                                            <span className="text-amber-700">◐ Berjalan</span>
                                          ) : (
                                            <span className="text-slate-400">○ Terjadwal</span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>

                          {/* 3) Catatan / Kesimpulan Pembimbing atau Pengawas */}
                          <div
                            className={`border border-slate-300 rounded-md ${noteBoxPadCls} bg-[#f4faf7] text-[10px] leading-relaxed break-words`}
                          >
                            <span className="font-bold text-slate-950">
                              Catatan / Kesimpulan Pembimbing atau Pengawas:{' '}
                            </span>
                            <span
                              className={`whitespace-pre-line ${
                                advisorDivisionNote ? 'text-[#1e293b]' : 'text-slate-500'
                              }`}
                            >
                              {advisorDivisionNote || '-'}
                            </span>
                          </div>

                          {/* 4) A. Rincian Subbab Pekerjaan */}
                          <div className="space-y-1 min-w-0">
                            <div className="text-[10.5px] font-bold text-slate-900">
                              A. Rincian Subbab Pekerjaan
                            </div>
                            <table
                              className={`w-full table-fixed border-collapse bg-white ${tableTextCls}`}
                            >
                              <thead>
                                <tr className="bg-[#5E746C] text-white text-left">
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[28px]`}
                                  >
                                    No
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} w-[24%]`}
                                  >
                                    Subbab
                                  </th>
                                  <th className={`border border-slate-400 ${headPadCls}`}>
                                    Uraian Tugas
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[94px]`}
                                  >
                                    Frekuensi / Status
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {div.subbabs.length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={4}
                                      className={`border border-slate-300 ${cellPadCls} text-center text-slate-500`}
                                    >
                                      Belum ada daftar subbab pekerjaan pada divisi ini.
                                    </td>
                                  </tr>
                                ) : (
                                  div.subbabs.map((sb, sIdx) => {
                                    const freq = competenceSummary.subbabUsageCount[sb.id] || 0;
                                    return (
                                      <tr
                                        key={`lpj-sb-${sb.id}`}
                                        className={sIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}
                                      >
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center font-bold text-slate-600 tabular-nums align-top`}
                                        >
                                          {sIdx + 1}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} font-bold text-[#1e293b] align-top break-words`}
                                        >
                                          {sb.nama}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-[#1e293b] align-top break-words`}
                                        >
                                          {sb.tugasUtama || '-'}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center tabular-nums align-top whitespace-nowrap font-bold`}
                                        >
                                          {freq > 0 ? (
                                            <span className="text-emerald-700">
                                              ✓ {freq}x dikerjakan
                                            </span>
                                          ) : (
                                            <span className="text-slate-400 font-semibold">
                                              ○ Belum
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                            </>
                          )}

                          {/* 5) B. Target Hasil PKL */}
                          {showTargetSection && (
                          <div className="space-y-1 min-w-0">
                            <div className="text-[10.5px] font-bold text-slate-900">
                              B. Target Hasil PKL
                            </div>
                            <table
                              className={`w-full table-fixed border-collapse bg-white ${tableTextCls}`}
                            >
                              <thead>
                                <tr className="bg-[#5E746C] text-white text-left">
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[28px]`}
                                  >
                                    No
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} w-[47%]`}
                                  >
                                    Target Hasil PKL
                                  </th>
                                  <th
                                    className={`border border-slate-400 ${headPadCls} text-center w-[74px]`}
                                  >
                                    Status
                                  </th>
                                  <th className={`border border-slate-400 ${headPadCls}`}>
                                    Realisasi / Catatan
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {div.targetHasil.length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={4}
                                      className={`border border-slate-300 ${cellPadCls} text-center text-slate-500`}
                                    >
                                      Belum ada target hasil pada divisi ini.
                                    </td>
                                  </tr>
                                ) : (
                                  div.targetHasil.map((target, tIdx) => {
                                    const real =
                                      studentPlacement.targetRealizations?.[
                                        getInternTargetKey(div.id, tIdx)
                                      ];
                                    const status = real?.status || 'belum';
                                    return (
                                      <tr
                                        key={`lpj-tgt-${div.id}-${tIdx}`}
                                        className={tIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}
                                      >
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center font-bold text-slate-600 tabular-nums align-top`}
                                        >
                                          {tIdx + 1}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} font-normal text-[#1e293b] align-top break-words`}
                                        >
                                          {target}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-center font-bold whitespace-nowrap align-top`}
                                        >
                                          {status === 'tercapai' ? (
                                            <span className="text-emerald-700">✓ Tercapai</span>
                                          ) : status === 'proses' ? (
                                            <span className="text-amber-700">◐ Proses</span>
                                          ) : (
                                            <span className="text-slate-400">○ Belum</span>
                                          )}
                                        </td>
                                        <td
                                          className={`border border-slate-300 ${cellPadCls} text-[#1e293b] align-top break-words`}
                                        >
                                          {real?.realisasi && (
                                            <div className="font-semibold text-slate-900 break-words whitespace-pre-line">
                                              {real.realisasi}
                                            </div>
                                          )}
                                          {real?.catatanPembimbing && (
                                            <div className="text-slate-700 break-words whitespace-pre-line mt-0.5">
                                              Catatan: {real.catatanPembimbing}
                                            </div>
                                          )}
                                          {!real?.realisasi && !real?.catatanPembimbing && (
                                            <span className="text-slate-400">-</span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* ================= HALAMAN AKHIR: CATATAN JURNAL HARIAN SANTRI ================= */}
                    {page.type === 'journal' && (
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className="inline-block text-slate-950 font-bold text-[11px] px-4 py-1 rounded-full tracking-wide"
                            style={{ backgroundColor: SECTION_PILL_BLUE }}
                          >
                            CATATAN JURNAL HARIAN SANTRI
                          </div>
                          <div className="text-[10px] font-semibold text-slate-600 tabular-nums shrink-0">
                            {page.logs.length > 0
                              ? `${page.logs.length} entri pada halaman ini · Total ${studentLogs.length} hari`
                              : studentLogs.length > 0
                                ? `Rekap & Pengesahan (${studentLogs.length} hari tercatat)`
                                : '0 hari jurnal tercatat'}
                          </div>
                        </div>

                        {page.logs.length === 0 ? (
                          studentLogs.length === 0 ? (
                            <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
                              <div className="bg-[#f4faf7] border-b border-slate-200 px-4 py-2 text-[10.5px] font-bold text-slate-900">
                                Status Pengisian Jurnal Harian Aktivitas PKL
                              </div>
                              <div className="px-4 py-5 text-center space-y-1.5">
                                <div className="text-[11px] font-bold text-slate-800">
                                  Belum ada catatan jurnal harian kegiatan PKL yang diinput.
                                </div>
                                <div className="text-[10px] text-slate-600 max-w-[480px] mx-auto leading-relaxed">
                                  Jurnal aktivitas harian, dokumentasi foto/video, serta tilawah harian akan otomatis tersusun dalam tabel pada bagian ini setelah santri atau pembimbing mengisi log harian PKL.
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="border border-slate-300 rounded-lg bg-[#f4faf7] px-4 py-3 text-[10.5px] text-slate-800 leading-relaxed">
                              Seluruh{' '}
                              <strong className="text-slate-950">
                                {studentLogs.length} entri jurnal harian kegiatan PKL
                              </strong>{' '}
                              telah ditampilkan pada halaman sebelumnya. Lembar ini merupakan halaman pengesahan resmi Laporan Pertanggungjawaban (LPJ) Magang &amp; Mutabaah Ibadah.
                            </div>
                          )
                        ) : (
                          <table className="w-full table-fixed border-collapse text-[10px] bg-white">
                            <thead>
                              <tr className="bg-[#5E746C] text-white text-left">
                                <th className="border border-slate-400 px-2.5 py-2 w-[14%]">
                                  Tanggal
                                </th>
                                <th className="border border-slate-400 px-2.5 py-2 w-[20%]">
                                  Divisi &amp; Subbab
                                </th>
                                <th className="border border-slate-400 px-2.5 py-2 w-[35%]">
                                  Kegiatan &amp; Catatan Penting
                                </th>
                                <th className="border border-slate-400 px-2 py-2 text-center w-[11%]">
                                  Tilawah
                                </th>
                                <th className="border border-slate-400 px-2.5 py-2 w-[20%]">
                                  Dokumentasi Foto / Link Video
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {page.logs.map((log, lIdx) => {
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
                                    className={lIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}
                                  >
                                    <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                                      <div className="font-bold text-slate-950 leading-tight">
                                        {formatTanggalShort(log.tanggal)}
                                      </div>
                                      <div className="text-[9px] text-slate-500 leading-tight">
                                        {formatTanggalIndonesia(log.tanggal).split(',')[0]}
                                      </div>
                                      <div className="text-[9px] tabular-nums text-slate-700 pt-0.5 leading-tight">
                                        <div>
                                          Sholat:{' '}
                                          <strong className="text-emerald-700">
                                            {sholatYes}/{sholatItems.length}
                                          </strong>
                                        </div>
                                        <div>
                                          Amal:{' '}
                                          <strong className="text-emerald-700">
                                            {otherYes}/{nonSholatItems.length}
                                          </strong>
                                        </div>
                                      </div>
                                    </td>

                                    <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                                      <div className="font-bold text-slate-900 leading-snug">
                                        {log.divisionName || '-'}
                                      </div>
                                      {Array.isArray(log.completedSubbabIds) &&
                                        log.completedSubbabIds.length > 0 && (
                                          <div className="text-[9px] text-slate-700 leading-snug break-words">
                                            {log.completedSubbabIds
                                              .map((sid) => `✓ ${subbabNameById.get(sid) || sid}`)
                                              .join(', ')}
                                          </div>
                                        )}
                                    </td>

                                    <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                                      {INTERN_HOURLY_BLOCK_DEFS.map((def) => {
                                        const text = (log.hourlyBlocks?.[def.key] || '').trim();
                                        if (!text) return null;
                                        return (
                                          <div key={def.key} className="leading-snug break-words">
                                            <span className="font-bold text-[#064e3b] tabular-nums">
                                              [{def.timeRange}]
                                            </span>{' '}
                                            <span className="text-[#1e293b]">{text}</span>
                                          </div>
                                        );
                                      })}

                                      {(log.kejadianPenting || '').trim() && (
                                        <div className="text-[9px] text-amber-950 bg-amber-50/70 border border-amber-200 rounded px-1.5 py-0.5 leading-snug break-words">
                                          <strong>Kejadian Penting:</strong> {log.kejadianPenting}
                                        </div>
                                      )}

                                      {(log.catatanPembimbing || '').trim() && (
                                        <div className="text-[9px] text-emerald-950 bg-[#f0fdf4] border border-emerald-200 rounded px-1.5 py-0.5 leading-snug break-words">
                                          <strong>Catatan Pembimbing:</strong>{' '}
                                          {log.catatanPembimbing}
                                        </div>
                                      )}

                                      {!INTERN_HOURLY_BLOCK_DEFS.some((def) =>
                                        (log.hourlyBlocks?.[def.key] || '').trim()
                                      ) &&
                                        !(log.kejadianPenting || '').trim() &&
                                        !(log.catatanPembimbing || '').trim() && (
                                          <span className="text-slate-400">-</span>
                                        )}
                                    </td>

                                    <td className="border border-slate-300 px-2 py-2 text-center align-top tabular-nums font-bold">
                                      {logTilawahHalaman > 0 ? (
                                        <span className="text-[#047857]">
                                          {logTilawahHalaman} Hal
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 font-normal">-</span>
                                      )}
                                    </td>

                                    <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1.5 break-words">
                                      {logFotos.length > 0 && (
                                        <div
                                          className={`grid gap-1 ${
                                            logFotos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                                          }`}
                                        >
                                          {logFotos.map((foto, fIdx) => (
                                            <div
                                              key={`${log.id}-pdf-foto-${fIdx}`}
                                              className="rounded border border-slate-300 bg-slate-50 overflow-hidden h-[50px] flex items-center justify-center p-0.5"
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
                                      )}

                                      {logVideoUrl && (
                                        <a
                                          href={logVideoUrl}
                                          data-pdf-link="true"
                                          data-pdf-link-url={logVideoUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0E2228] text-white text-[9px] font-bold underline decoration-[#1DF27A] break-all"
                                        >
                                          <PlayCircle className="w-3 h-3 text-[#1DF27A] shrink-0" />
                                          <span>Video ↗</span>
                                        </a>
                                      )}

                                      {logFotos.length === 0 && !logVideoUrl && (
                                        <span className="text-slate-400">-</span>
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

                  {/* Signature Block on Final Page */}
                  {page.showSignature && <SignatureBlock />}
                </AutoFitPageContent>

                {/* MDA Gradient Footer Bar */}
                <MdaInternFooter pageNum={pageNum} totalPages={totalPages} />
              </section>
            </ScaledA4Page>
          );
        })}
      </div>

      {/* Off-screen exact-width DOM measurement block for dense A4 Daily Journal pagination */}
      {studentLogs.length > 0 && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed left-[-99999px] top-0 opacity-0"
          style={{ width: `${A4_WIDTH_PX}px`, fontFamily: PDF_FONT_FAMILY }}
        >
          <div className="px-4">
            <div className="border border-transparent px-5">
              <div ref={journalMeasureWrapperRef} className="space-y-3.5 min-w-0">
                <div className="flex items-center justify-between gap-4 pb-3.5 border-b-[1.5px] border-slate-300">
                  <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
                  <div className="text-right leading-snug min-w-0">
                    <div className="font-bold text-[14.5px] text-slate-900 uppercase leading-tight">
                      LAPORAN PERTANGGUNGJAWABAN (LPJ) MAGANG &amp; MUTABAAH IBADAH
                    </div>
                    <div className="text-[11px] font-bold text-[#0099e5] mt-0.5">
                      {tpl.namaLembaga} · {tpl.namaPesantren}
                    </div>
                    <div className="text-[10.5px] text-slate-700 tabular-nums mt-0.5">
                      Nama Santri:{' '}
                      <span className="font-bold text-slate-950">{student.nama}</span> ·{' '}
                      {student.nisnMda} ({student.kelas}) ·{' '}
                      <span className="font-bold text-[#064e3b]">Hal. 1 dari 1</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="inline-block text-slate-950 font-bold text-[11px] px-4 py-1 rounded-full tracking-wide"
                      style={{ backgroundColor: SECTION_PILL_BLUE }}
                    >
                      CATATAN JURNAL HARIAN SANTRI
                    </div>
                    <div className="text-[10px] font-semibold text-slate-600 tabular-nums shrink-0">
                      0 entri pada halaman ini · Total {studentLogs.length} hari
                    </div>
                  </div>

                  <table className="w-full table-fixed border-collapse text-[10px] bg-white">
                    <thead>
                      <tr className="bg-[#5E746C] text-white text-left">
                        <th className="border border-slate-400 px-2.5 py-2 w-[14%]">Tanggal</th>
                        <th className="border border-slate-400 px-2.5 py-2 w-[20%]">
                          Divisi &amp; Subbab
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 w-[35%]">
                          Kegiatan &amp; Catatan Penting
                        </th>
                        <th className="border border-slate-400 px-2 py-2 text-center w-[11%]">
                          Tilawah
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 w-[20%]">
                          Dokumentasi Foto / Link Video
                        </th>
                      </tr>
                    </thead>
                    <tbody ref={journalMeasureTbodyRef}>
                      {studentLogs.map((log, lIdx) => {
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
                            key={`measure-${log.id}`}
                            className={lIdx % 2 === 1 ? 'bg-[#f4faf7]' : 'bg-white'}
                          >
                            <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                              <div className="font-bold text-slate-950 leading-tight">
                                {formatTanggalShort(log.tanggal)}
                              </div>
                              <div className="text-[9px] text-slate-500 leading-tight">
                                {formatTanggalIndonesia(log.tanggal).split(',')[0]}
                              </div>
                              <div className="text-[9px] tabular-nums text-slate-700 pt-0.5 leading-tight">
                                <div>
                                  Sholat:{' '}
                                  <strong className="text-emerald-700">
                                    {sholatYes}/{sholatItems.length}
                                  </strong>
                                </div>
                                <div>
                                  Amal:{' '}
                                  <strong className="text-emerald-700">
                                    {otherYes}/{nonSholatItems.length}
                                  </strong>
                                </div>
                              </div>
                            </td>

                            <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                              <div className="font-bold text-slate-900 leading-snug">
                                {log.divisionName || '-'}
                              </div>
                              {Array.isArray(log.completedSubbabIds) &&
                                log.completedSubbabIds.length > 0 && (
                                  <div className="text-[9px] text-slate-700 leading-snug break-words">
                                    {log.completedSubbabIds
                                      .map((sid) => `✓ ${subbabNameById.get(sid) || sid}`)
                                      .join(', ')}
                                  </div>
                                )}
                            </td>

                            <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1 break-words">
                              {INTERN_HOURLY_BLOCK_DEFS.map((def) => {
                                const text = (log.hourlyBlocks?.[def.key] || '').trim();
                                if (!text) return null;
                                return (
                                  <div key={def.key} className="leading-snug break-words">
                                    <span className="font-bold text-[#064e3b] tabular-nums">
                                      [{def.timeRange}]
                                    </span>{' '}
                                    <span className="text-[#1e293b]">{text}</span>
                                  </div>
                                );
                              })}

                              {(log.kejadianPenting || '').trim() && (
                                <div className="text-[9px] text-amber-950 bg-amber-50/70 border border-amber-200 rounded px-1.5 py-0.5 leading-snug break-words">
                                  <strong>Kejadian Penting:</strong> {log.kejadianPenting}
                                </div>
                              )}

                              {(log.catatanPembimbing || '').trim() && (
                                <div className="text-[9px] text-emerald-950 bg-[#f0fdf4] border border-emerald-200 rounded px-1.5 py-0.5 leading-snug break-words">
                                  <strong>Catatan Pembimbing:</strong> {log.catatanPembimbing}
                                </div>
                              )}

                              {!INTERN_HOURLY_BLOCK_DEFS.some((def) =>
                                (log.hourlyBlocks?.[def.key] || '').trim()
                              ) &&
                                !(log.kejadianPenting || '').trim() &&
                                !(log.catatanPembimbing || '').trim() && (
                                  <span className="text-slate-400">-</span>
                                )}
                            </td>

                            <td className="border border-slate-300 px-2 py-2 text-center align-top tabular-nums font-bold">
                              {logTilawahHalaman > 0 ? (
                                <span className="text-[#047857]">{logTilawahHalaman} Hal</span>
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>

                            <td className="border border-slate-300 px-2.5 py-2 align-top space-y-1.5 break-words">
                              {logFotos.length > 0 && (
                                <div
                                  className={`grid gap-1 ${
                                    logFotos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                                  }`}
                                >
                                  {logFotos.map((_, fIdx) => (
                                    <div
                                      key={`measure-${log.id}-foto-${fIdx}`}
                                      className="rounded border border-slate-300 bg-slate-50 h-[50px]"
                                    />
                                  ))}
                                </div>
                              )}

                              {logVideoUrl && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0E2228] text-white text-[9px] font-bold">
                                  Video ↗
                                </span>
                              )}

                              {logFotos.length === 0 && !logVideoUrl && (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div ref={signatureMeasureRef}>
                <SignatureBlock />
              </div>
            </div>
          </div>
          <div ref={footerMeasureRef}>
            <MdaInternFooter pageNum={1} totalPages={1} />
          </div>
        </div>
      )}
    </div>
  );
};
