import {
  DEFAULT_INTERN_PROGRAM_CONFIG,
  DEFAULT_INTERN_TRACKER_ITEMS,
} from '../data/seedData';
import type {
  BrandingTemplateConfig,
  InternDailyLog,
  InternDailyScheduleSlot,
  InternDivision,
  InternHourlyBlocks,
  InternProfile,
  InternProgramConfig,
  InternStudentPlacement,
  InternTargetRealization,
  InternTargetStatus,
  InternTrackerGroup,
  InternTrackerItem,
  InternTrackerMode,
} from '../types/mda';

export interface HourlyBlockDefinition {
  key: keyof InternHourlyBlocks;
  timeRange: string;
  shortLabel: string;
  hint: string;
}

export const INTERN_HOURLY_BLOCK_DEFS: HourlyBlockDefinition[] = [
  {
    key: 'block_05_08',
    timeRange: '05.00 – 08.00',
    shortLabel: 'Pagi & Persiapan',
    hint: 'Aktivitas pagi, ibadah, sarapan, & persiapan berangkat magang',
  },
  {
    key: 'block_08_12',
    timeRange: '08.00 – 12.00',
    shortLabel: 'Sesi Magang Pagi',
    hint: 'Aktivitas kerja / praktik magang sesi pagi hingga menjelang dzuhur',
  },
  {
    key: 'block_13_17',
    timeRange: '13.00 – 17.00',
    shortLabel: 'Sesi Magang Siang–Sore',
    hint: 'Aktivitas kerja / proyek magang sesi siang hingga sore hari',
  },
  {
    key: 'block_18_21',
    timeRange: '18.00 – 21.00',
    shortLabel: 'Malam & Murojaah',
    hint: 'Aktivitas malam, evaluasi harian, ibadah maghrib/isya & murojaah',
  },
  {
    key: 'block_22_03',
    timeRange: '22.00 – 03.00',
    shortLabel: 'Istirahat & Qiyam',
    hint: 'Istirahat malam, qiyamul lail, atau aktivitas malam–dini hari',
  },
];

export const EMPTY_HOURLY_BLOCKS: InternHourlyBlocks = {
  block_05_08: '',
  block_08_12: '',
  block_13_17: '',
  block_18_21: '',
  block_22_03: '',
};

export function resolveInternTrackerItems(
  templateConfig?: BrandingTemplateConfig | null
): InternTrackerItem[] {
  const configured = templateConfig?.internTrackerItems;
  if (Array.isArray(configured)) {
    return configured.filter((item) => item && item.id && item.label && item.active !== false);
  }
  return DEFAULT_INTERN_TRACKER_ITEMS;
}

export function getTrackerButtonLabels(mode: InternTrackerMode): {
  yesLabel: string;
  noLabel: string;
  yesShort: string;
  noShort: string;
} {
  if (mode === 'jamaah') {
    return {
      yesLabel: 'Berjamaah',
      noLabel: 'Tidak Jamaah',
      yesShort: 'Berjamaah',
      noShort: 'Tdk Jamaah',
    };
  }
  return {
    yesLabel: 'Terlaksana',
    noLabel: 'Tidak',
    yesShort: 'Terlaksana',
    noShort: 'Tidak',
  };
}

export function getTrackerGroupLabel(group: InternTrackerGroup): string {
  switch (group) {
    case 'sholat':
      return 'Sholat 5 Waktu';
    case 'tilawah':
      return 'Tilawah Al-Qur’an';
    case 'kebersihan':
      return 'Amal Kebersihan';
    default:
      return 'Amal & Ibadah Tambahan';
  }
}

export function getTodayIsoDateLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTanggalIndonesia(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  try {
    return dt.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export function formatTanggalShort(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  try {
    return dt.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export interface TrackerItemStat {
  item: InternTrackerItem;
  yesCount: number;
  noCount: number;
  totalAnswered: number;
  yesPct: number;
}

export function computeInternTrackerStats(
  logs: InternDailyLog[],
  items: InternTrackerItem[]
): {
  totalDays: number;
  itemStats: TrackerItemStat[];
  sholatYesTotal: number;
  sholatAnsweredTotal: number;
  sholatPct: number;
  otherYesTotal: number;
  otherAnsweredTotal: number;
  otherPct: number;
} {
  let sholatYesTotal = 0;
  let sholatAnsweredTotal = 0;
  let otherYesTotal = 0;
  let otherAnsweredTotal = 0;

  const itemStats: TrackerItemStat[] = items.map((item) => {
    let yesCount = 0;
    let noCount = 0;
    for (const log of logs) {
      const val = log.trackerResults?.[item.id];
      if (val === 'yes') yesCount += 1;
      else if (val === 'no') noCount += 1;
    }
    const totalAnswered = yesCount + noCount;
    const yesPct = totalAnswered > 0 ? Math.round((yesCount / totalAnswered) * 100) : 0;

    if (item.group === 'sholat') {
      sholatYesTotal += yesCount;
      sholatAnsweredTotal += totalAnswered;
    } else {
      otherYesTotal += yesCount;
      otherAnsweredTotal += totalAnswered;
    }

    return {
      item,
      yesCount,
      noCount,
      totalAnswered,
      yesPct,
    };
  });

  return {
    totalDays: logs.length,
    itemStats,
    sholatYesTotal,
    sholatAnsweredTotal,
    sholatPct:
      sholatAnsweredTotal > 0 ? Math.round((sholatYesTotal / sholatAnsweredTotal) * 100) : 0,
    otherYesTotal,
    otherAnsweredTotal,
    otherPct:
      otherAnsweredTotal > 0 ? Math.round((otherYesTotal / otherAnsweredTotal) * 100) : 0,
  };
}

export const INDONESIAN_MONTHS_SHORT: { value: string; label: string }[] = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Agu' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Okt' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Des' },
];

export function getYearPickerOptions(centerYear = new Date().getFullYear()): string[] {
  const start = Math.min(2024, centerYear - 2);
  const end = Math.max(2030, centerYear + 4);
  const years: string[] = [];
  for (let y = start; y <= end; y++) {
    years.push(String(y));
  }
  return years;
}

export function parseIsoDateParts(iso?: string): { day: string; month: string; year: string } {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
    return { day: '', month: '', year: '' };
  }
  const [year, month, day] = iso.trim().split('-');
  return { day, month, year };
}

export function buildIsoDateFromParts(day: string, month: string, year: string): string {
  if (!day || !month || !year) return '';
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return '';
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const maxDayInMonth = new Date(y, m, 0).getDate();
  const safeDay = Math.min(d, maxDayInMonth);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function countInclusiveDays(startIso?: string, endIso?: string): number {
  if (!startIso || !endIso) return 0;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}-\d{2}$/.test(endIso)) return 0;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return 0;
  return Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
}

export function formatMagangPeriodRange(
  mulaiTanggal?: string,
  selesaiTanggal?: string,
  jamKerjaHarian?: string,
  fallbackWaktu?: string
): string {
  const hasStart = Boolean(mulaiTanggal && /^\d{4}-\d{2}-\d{2}$/.test(mulaiTanggal));
  const hasEnd = Boolean(selesaiTanggal && /^\d{4}-\d{2}-\d{2}$/.test(selesaiTanggal));
  const jamClean = (jamKerjaHarian || '').trim();

  if (hasStart || hasEnd) {
    const startLabel = hasStart ? formatTanggalShort(mulaiTanggal!) : '...';
    const endLabel = hasEnd ? formatTanggalShort(selesaiTanggal!) : '...';
    const days = hasStart && hasEnd ? countInclusiveDays(mulaiTanggal, selesaiTanggal) : 0;
    const base =
      hasStart && hasEnd
        ? `${startLabel} – ${endLabel}${days > 0 ? ` (${days} Hari)` : ''}`
        : hasStart
          ? `Mulai ${startLabel}`
          : `Selesai ${endLabel}`;
    return jamClean ? `${base} · ${jamClean}` : base;
  }
  return (fallbackWaktu || '').trim();
}

export function normalizeExternalMediaUrl(rawUrl?: string | null): string {
  const clean = (rawUrl || '').replace(/[\r\n\t]+/g, '').trim();
  if (!clean) return '';
  if (/^(javascript|vbscript|data):/i.test(clean)) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('//')) return `https:${clean}`;
  return `https://${clean}`;
}

export function resolveInternHalamanPerJuz(
  templateConfig?: BrandingTemplateConfig | null
): number {
  const rawHalaman = Number(templateConfig?.internHalamanPerJuz);
  if (Number.isFinite(rawHalaman) && rawHalaman >= 1 && rawHalaman <= 200) {
    return Math.round(rawHalaman);
  }
  const rawLegacyLembar = Number(templateConfig?.internLembarPerJuz);
  if (
    Number.isFinite(rawLegacyLembar) &&
    rawLegacyLembar >= 1 &&
    rawLegacyLembar <= 100 &&
    rawLegacyLembar !== 10
  ) {
    return Math.min(200, Math.round(rawLegacyLembar * 2));
  }
  return 20;
}

export function resolveLogTilawahHalaman(
  log?: Pick<InternDailyLog, 'tilawahHalaman' | 'tilawahLembar'> | null
): number {
  if (!log) return 0;
  if (
    typeof log.tilawahHalaman === 'number' &&
    Number.isFinite(log.tilawahHalaman) &&
    log.tilawahHalaman >= 0
  ) {
    return Math.round(log.tilawahHalaman * 10) / 10;
  }
  if (
    typeof log.tilawahLembar === 'number' &&
    Number.isFinite(log.tilawahLembar) &&
    log.tilawahLembar > 0
  ) {
    return Math.round(log.tilawahLembar * 2 * 10) / 10;
  }
  return 0;
}

export interface TilawahProgressSummary {
  totalHalaman: number;
  halamanPerJuz: number;
  totalJuz: number;
  targetJuz: number;
  targetHalaman: number;
  pct: number;
  logsWithTilawahCount: number;
}

export function computeTilawahProgress(
  logs: InternDailyLog[],
  halamanPerJuz = 20
): TilawahProgressSummary {
  const safePerJuz =
    Number.isFinite(halamanPerJuz) && halamanPerJuz >= 1 && halamanPerJuz <= 200
      ? Math.round(halamanPerJuz)
      : 20;
  const targetJuz = 30;
  const targetHalaman = targetJuz * safePerJuz;

  let totalHalaman = 0;
  let logsWithTilawahCount = 0;

  for (const log of logs) {
    const raw = resolveLogTilawahHalaman(log);
    if (raw > 0) {
      totalHalaman += raw;
      logsWithTilawahCount += 1;
    }
  }

  const roundedHalaman = Math.round(totalHalaman * 10) / 10;
  const totalJuz = Math.round((roundedHalaman / safePerJuz) * 10) / 10;
  const pct =
    targetHalaman > 0
      ? Math.min(100, Math.round((roundedHalaman / targetHalaman) * 100))
      : 0;

  return {
    totalHalaman: roundedHalaman,
    halamanPerJuz: safePerJuz,
    totalJuz,
    targetJuz,
    targetHalaman,
    pct,
    logsWithTilawahCount,
  };
}

export function getCurrentYearMonthLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getAvailableLogMonths(logs: InternDailyLog[]): string[] {
  const set = new Set<string>();
  for (const l of logs) {
    if (l.tanggal && /^\d{4}-\d{2}-\d{2}$/.test(l.tanggal)) {
      set.add(l.tanggal.slice(0, 7));
    }
  }
  const currentYm = getCurrentYearMonthLocal();
  set.add(currentYm);
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function formatMonthYearIndonesia(yearMonth: string): string {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return yearMonth;
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  try {
    return dt.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  } catch {
    return yearMonth;
  }
}

export function getDaysInYearMonth(yearMonth: string): number {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return 30;
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export type MatrixHalfRange = '1-15' | '16-end' | 'all';

export interface MutabaahMatrixRow {
  no: number;
  item: InternTrackerItem;
  cells: Array<'yes' | 'no' | null>;
  yesCount: number;
  noCount: number;
  answeredCount: number;
}

export interface MutabaahMatrixResult {
  yearMonth: string;
  monthLabel: string;
  dayNumbers: number[];
  dayIsoDates: string[];
  logByDay: Record<number, InternDailyLog | undefined>;
  rows: MutabaahMatrixRow[];
  hasFirstHalfLogs: boolean;
  hasSecondHalfLogs: boolean;
}

export function buildMutabaahMatrixData(
  logs: InternDailyLog[],
  items: InternTrackerItem[],
  yearMonth: string,
  range: MatrixHalfRange = 'all'
): MutabaahMatrixResult {
  const safeYm = /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : getCurrentYearMonthLocal();
  const totalDaysInMonth = getDaysInYearMonth(safeYm);
  const logByDay: Record<number, InternDailyLog | undefined> = {};
  let hasFirstHalfLogs = false;
  let hasSecondHalfLogs = false;

  for (const log of logs) {
    if (!log.tanggal || !log.tanggal.startsWith(`${safeYm}-`)) continue;
    const day = Number(log.tanggal.slice(8, 10));
    if (Number.isFinite(day) && day >= 1 && day <= totalDaysInMonth) {
      logByDay[day] = log;
      if (day <= 15) hasFirstHalfLogs = true;
      else hasSecondHalfLogs = true;
    }
  }

  let startDay = 1;
  let endDay = totalDaysInMonth;
  if (range === '1-15') {
    startDay = 1;
    endDay = Math.min(15, totalDaysInMonth);
  } else if (range === '16-end') {
    startDay = 16;
    endDay = totalDaysInMonth;
  }

  const dayNumbers: number[] = [];
  const dayIsoDates: string[] = [];
  for (let d = startDay; d <= endDay; d++) {
    dayNumbers.push(d);
    dayIsoDates.push(`${safeYm}-${String(d).padStart(2, '0')}`);
  }

  const rows: MutabaahMatrixRow[] = items.map((item, idx) => {
    let yesCount = 0;
    let noCount = 0;
    const cells = dayNumbers.map((day) => {
      const log = logByDay[day];
      const val = log?.trackerResults?.[item.id];
      if (val === 'yes') {
        yesCount += 1;
        return 'yes' as const;
      }
      if (val === 'no') {
        noCount += 1;
        return 'no' as const;
      }
      return null;
    });
    return {
      no: idx + 1,
      item,
      cells,
      yesCount,
      noCount,
      answeredCount: yesCount + noCount,
    };
  });

  return {
    yearMonth: safeYm,
    monthLabel: formatMonthYearIndonesia(safeYm),
    dayNumbers,
    dayIsoDates,
    logByDay,
    rows,
    hasFirstHalfLogs,
    hasSecondHalfLogs,
  };
}

export function cloneStudentPlacements(
  raw?: Record<string, InternStudentPlacement> | null
): Record<string, InternStudentPlacement> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, InternStudentPlacement> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const sid = String(val.studentId || key).trim();
    if (!sid) continue;
    const targetRealizations: Record<string, InternTargetRealization> = {};
    if (val.targetRealizations && typeof val.targetRealizations === 'object') {
      for (const [tKey, tVal] of Object.entries(val.targetRealizations)) {
        if (!tVal || typeof tVal !== 'object') continue;
        targetRealizations[tKey] = {
          status:
            tVal.status === 'tercapai' || tVal.status === 'proses' ? tVal.status : 'belum',
          realisasi: tVal.realisasi ? String(tVal.realisasi) : '',
          catatanPembimbing: tVal.catatanPembimbing ? String(tVal.catatanPembimbing) : '',
        };
      }
    }
    const divisionNotes: Record<string, string> = {};
    if (val.divisionNotes && typeof val.divisionNotes === 'object') {
      for (const [dKey, dNote] of Object.entries(val.divisionNotes)) {
        const cleanDivKey = String(dKey || '').trim();
        const cleanNote = dNote ? String(dNote) : '';
        if (cleanDivKey && cleanNote) {
          divisionNotes[cleanDivKey] = cleanNote;
        }
      }
    }
    result[sid] = {
      studentId: sid,
      divisionIds: Array.isArray(val.divisionIds) ? [...val.divisionIds] : [],
      teamName: val.teamName ? String(val.teamName) : '',
      customTarget: val.customTarget ? String(val.customTarget) : '',
      completedJadwalIds: Array.isArray(val.completedJadwalIds)
        ? [...val.completedJadwalIds]
        : [],
      divisionNotes,
      targetRealizations,
      updatedAt: val.updatedAt ? String(val.updatedAt) : undefined,
    };
  }
  return result;
}

export function cloneInternProgramConfig(
  cfg?: InternProgramConfig | null
): InternProgramConfig {
  const source = cfg || DEFAULT_INTERN_PROGRAM_CONFIG;
  return {
    dailySchedule: (source.dailySchedule || []).map((s) => ({ ...s })),
    divisions: (source.divisions || []).map((d) => ({
      ...d,
      subbabs: (d.subbabs || []).map((sb) => ({ ...sb })),
      jadwalMateri: (d.jadwalMateri || []).map((jm) => ({ ...jm })),
      targetHasil: [...(d.targetHasil || [])],
    })),
    studentPlacements: cloneStudentPlacements(source.studentPlacements),
  };
}

function isLegacySeededJadwal(
  divId: string,
  jadwalMateri: InternDivision['jadwalMateri']
): boolean {
  if (jadwalMateri.length === 0) return false;
  // Detect old 10-14 daily rows ("Hari 1", "Hari 2", ...)
  if (
    jadwalMateri.length >= 10 &&
    jadwalMateri.every((jm) => /^Hari\s+\d+$/i.test(jm.periode.trim()))
  ) {
    return true;
  }
  // Detect unmodified previous 5-row Hari 1-2..13-14 or Minggu 1..4 seeded defaults
  if (
    divId === 'div-konveksi-produksi' &&
    jadwalMateri.length === 5 &&
    jadwalMateri.every((jm, idx) => jm.id === `jdl-kp-${idx + 1}` && /^Hari\s+/i.test(jm.periode))
  ) {
    return true;
  }
  if (
    divId === 'div-gudang-packing' &&
    jadwalMateri.length === 5 &&
    jadwalMateri.every((jm, idx) => jm.id === `jdl-gp-${idx + 1}` && /^Hari\s+/i.test(jm.periode))
  ) {
    return true;
  }
  if (
    divId === 'div-konten-digital' &&
    jadwalMateri.length === 4 &&
    jadwalMateri.every((jm, idx) => jm.id === `jdl-kd-${idx + 1}` && /^Minggu\s+\d+$/i.test(jm.periode))
  ) {
    return true;
  }
  return false;
}

export function buildGeneralFourStagesForDivision(
  divId: string,
  divName: string
): InternDivision['jadwalMateri'] {
  const preset = DEFAULT_INTERN_PROGRAM_CONFIG.divisions.find((d) => d.id === divId);
  if (preset) {
    return preset.jadwalMateri.map((jm) => ({ ...jm }));
  }
  const cleanName = (divName || 'Divisi PKL').replace(/^Divisi\s+/i, '').trim();
  const stamp = Date.now().toString(36);
  return [
    {
      id: `jdl-${stamp}-1`,
      periode: 'Tahap 1 — Pengenalan & Dasar',
      materi: `Orientasi alur kerja, SOP, dan dasar kompetensi ${cleanName}`,
    },
    {
      id: `jdl-${stamp}-2`,
      periode: 'Tahap 2 — Praktik Inti / Teknis',
      materi: `Praktik teknis pekerjaan inti pada ${cleanName} dengan pendampingan`,
    },
    {
      id: `jdl-${stamp}-3`,
      periode: 'Tahap 3 — Produksi / Operasional',
      materi: `Eksekusi operasional harian, quality control, dan penyelesaian target ${cleanName}`,
    },
    {
      id: `jdl-${stamp}-4`,
      periode: 'Tahap 4 — Evaluasi & Mandiri',
      materi: `Pelaksanaan mandiri, rekap hasil kerja, dan evaluasi capaian ${cleanName}`,
    },
  ];
}

export function sanitizeInternProgramConfig(
  raw?: Partial<InternProgramConfig> | null
): InternProgramConfig {
  const fallback = DEFAULT_INTERN_PROGRAM_CONFIG;
  const rawSchedule = Array.isArray(raw?.dailySchedule)
    ? raw!.dailySchedule
    : fallback.dailySchedule;
  const dailySchedule: InternDailyScheduleSlot[] = rawSchedule
    .map((slot, idx) => ({
      id: String(slot?.id || `slot-${idx + 1}`).trim().slice(0, 64),
      waktu: String(slot?.waktu || '').trim().slice(0, 40),
      kegiatan: String(slot?.kegiatan || '').trim().slice(0, 160),
      checkable: slot?.checkable !== false,
    }))
    .filter((slot) => slot.waktu.length > 0 || slot.kegiatan.length > 0);

  const rawDivisions = Array.isArray(raw?.divisions) ? raw!.divisions : fallback.divisions;
  const divisions: InternDivision[] = rawDivisions
    .map((div, dIdx) => {
      const divId = String(div?.id || `div-${dIdx + 1}`).trim().slice(0, 80);
      const durasiNum = Number(div?.durasiHari);
      const subbabs = (Array.isArray(div?.subbabs) ? div.subbabs : [])
        .map((sb, sIdx) => ({
          id: String(sb?.id || `sub-${dIdx + 1}-${sIdx + 1}`).trim().slice(0, 80),
          nama: String(sb?.nama || '').trim().slice(0, 120),
          tugasUtama: String(sb?.tugasUtama || '').trim().slice(0, 260),
        }))
        .filter((sb) => sb.nama.length > 0);

      const rawJadwalMateri = (Array.isArray(div?.jadwalMateri) ? div.jadwalMateri : [])
        .map((jm, jIdx) => ({
          id: String(jm?.id || `jdl-${dIdx + 1}-${jIdx + 1}`).trim().slice(0, 80),
          periode: String(jm?.periode || '').trim().slice(0, 60),
          materi: String(jm?.materi || '').trim().slice(0, 300),
        }))
        .filter((jm) => jm.periode.length > 0 || jm.materi.length > 0);

      const fallbackMatch = fallback.divisions.find((d) => d.id === divId);
      const jadwalMateri =
        fallbackMatch && isLegacySeededJadwal(divId, rawJadwalMateri)
          ? fallbackMatch.jadwalMateri.map((jm) => ({ ...jm }))
          : rawJadwalMateri;

      const targetHasil = (Array.isArray(div?.targetHasil) ? div.targetHasil : [])
        .map((t) => String(t || '').trim().slice(0, 220))
        .filter((t) => t.length > 0);

      const rawPeriodeLabel = String(div?.periodeLabel || '').trim().slice(0, 80);
      const isLegacyFixedPeriod =
        (divId === 'div-konten-digital' &&
          rawPeriodeLabel === '30 Hari (Bulan 1)' &&
          durasiNum === 30) ||
        (divId === 'div-konveksi-produksi' &&
          rawPeriodeLabel === '14 Hari (Bulan 2 · Minggu 1–2)' &&
          durasiNum === 14) ||
        (divId === 'div-gudang-packing' &&
          rawPeriodeLabel === '14 Hari (Bulan 2 · Minggu 3–4)' &&
          durasiNum === 14);

      return {
        id: divId,
        nama: String(div?.nama || '').trim().slice(0, 140),
        durasiHari: isLegacyFixedPeriod
          ? 0
          : Number.isFinite(durasiNum) && durasiNum > 0
            ? Math.min(365, Math.round(durasiNum))
            : 0,
        periodeLabel: isLegacyFixedPeriod ? '' : rawPeriodeLabel,
        pembagianTim: div?.pembagianTim ? String(div.pembagianTim).trim().slice(0, 400) : '',
        catatanSop: div?.catatanSop ? String(div.catatanSop).trim().slice(0, 500) : '',
        subbabs,
        jadwalMateri,
        targetHasil,
      };
    })
    .filter((div) => div.nama.length > 0);

  const finalDivisions =
    divisions.length > 0 ? divisions : cloneInternProgramConfig(fallback).divisions;
  const validDivIds = new Set(finalDivisions.map((d) => d.id));

  const studentPlacements: Record<string, InternStudentPlacement> = {};
  if (raw?.studentPlacements && typeof raw.studentPlacements === 'object') {
    for (const [key, entry] of Object.entries(raw.studentPlacements)) {
      if (!entry || typeof entry !== 'object') continue;
      const sid = String(entry.studentId || key).trim().slice(0, 80);
      if (!sid) continue;
      const divisionIds = Array.isArray(entry.divisionIds)
        ? Array.from(
            new Set(
              entry.divisionIds
                .map((id) => String(id || '').trim())
                .filter((id) => validDivIds.has(id))
            )
          )
        : [];
      const teamName = entry.teamName ? String(entry.teamName).trim().slice(0, 80) : '';
      const customTarget = entry.customTarget ? String(entry.customTarget).trim().slice(0, 400) : '';
      const completedJadwalIds = Array.isArray(entry.completedJadwalIds)
        ? Array.from(
            new Set(
              entry.completedJadwalIds
                .map((id) => String(id || '').trim().slice(0, 80))
                .filter((id) => id.length > 0)
            )
          ).slice(0, 100)
        : [];
      const targetRealizations: Record<string, InternTargetRealization> = {};
      if (entry.targetRealizations && typeof entry.targetRealizations === 'object') {
        for (const [tKey, tVal] of Object.entries(entry.targetRealizations)) {
          if (!tVal || typeof tVal !== 'object') continue;
          const cleanKey = String(tKey || '').trim().slice(0, 100);
          if (!cleanKey) continue;
          const status: InternTargetStatus =
            tVal.status === 'tercapai' || tVal.status === 'proses' ? tVal.status : 'belum';
          const realisasi = tVal.realisasi ? String(tVal.realisasi).trim().slice(0, 220) : '';
          const catatanPembimbing = tVal.catatanPembimbing
            ? String(tVal.catatanPembimbing).trim().slice(0, 260)
            : '';
          if (status !== 'belum' || realisasi || catatanPembimbing) {
            targetRealizations[cleanKey] = {
              status,
              ...(realisasi ? { realisasi } : {}),
              ...(catatanPembimbing ? { catatanPembimbing } : {}),
            };
          }
        }
      }
      const divisionNotes: Record<string, string> = {};
      if (entry.divisionNotes && typeof entry.divisionNotes === 'object') {
        for (const [dKey, dNote] of Object.entries(entry.divisionNotes)) {
          const cleanDivId = String(dKey || '').trim().slice(0, 80);
          const cleanNote = dNote ? String(dNote).trim().slice(0, 500) : '';
          if (cleanDivId && validDivIds.has(cleanDivId) && cleanNote) {
            divisionNotes[cleanDivId] = cleanNote;
          }
        }
      }
      if (
        divisionIds.length > 0 ||
        teamName ||
        customTarget ||
        completedJadwalIds.length > 0 ||
        Object.keys(divisionNotes).length > 0 ||
        Object.keys(targetRealizations).length > 0
      ) {
        studentPlacements[sid] = {
          studentId: sid,
          divisionIds,
          ...(teamName ? { teamName } : {}),
          ...(customTarget ? { customTarget } : {}),
          ...(completedJadwalIds.length > 0 ? { completedJadwalIds } : {}),
          ...(Object.keys(divisionNotes).length > 0 ? { divisionNotes } : {}),
          ...(Object.keys(targetRealizations).length > 0 ? { targetRealizations } : {}),
          ...(entry.updatedAt ? { updatedAt: String(entry.updatedAt) } : {}),
        };
      }
    }
  }

  return {
    dailySchedule:
      dailySchedule.length > 0 ? dailySchedule : cloneInternProgramConfig(fallback).dailySchedule,
    divisions: finalDivisions,
    ...(Object.keys(studentPlacements).length > 0 ? { studentPlacements } : {}),
  };
}

export function resolveInternProgramConfig(
  templateConfig?: BrandingTemplateConfig | null
): InternProgramConfig {
  const cfg = templateConfig?.internProgramConfig;
  if (
    cfg &&
    typeof cfg === 'object' &&
    Array.isArray(cfg.dailySchedule) &&
    Array.isArray(cfg.divisions) &&
    (cfg.dailySchedule.length > 0 || cfg.divisions.length > 0)
  ) {
    return sanitizeInternProgramConfig(cfg);
  }
  return cloneInternProgramConfig(DEFAULT_INTERN_PROGRAM_CONFIG);
}

export function getInternTargetKey(divisionId: string, targetIndex: number): string {
  return `${divisionId}::${targetIndex}`;
}

export function getStudentPlacement(
  program: InternProgramConfig,
  studentId?: string
): InternStudentPlacement {
  if (!studentId) {
    return { studentId: '', divisionIds: [] };
  }
  const existing = program.studentPlacements?.[studentId];
  if (!existing) {
    return { studentId, divisionIds: [] };
  }
  return {
    studentId,
    divisionIds: Array.isArray(existing.divisionIds) ? existing.divisionIds : [],
    teamName: existing.teamName || '',
    customTarget: existing.customTarget || '',
    completedJadwalIds: Array.isArray(existing.completedJadwalIds)
      ? existing.completedJadwalIds
      : [],
    divisionNotes: existing.divisionNotes || {},
    targetRealizations: existing.targetRealizations || {},
    updatedAt: existing.updatedAt,
  };
}

export function resolveStudentRelevantDivisions(
  program: InternProgramConfig,
  studentId: string | undefined,
  logs: InternDailyLog[],
  profile?: Pick<InternProfile, 'mulaiTanggal' | 'selesaiTanggal'> | null
): {
  divisions: InternDivision[];
  placedDivisions: InternDivision[];
  isExplicitlyPlaced: boolean;
  targetDaysTotal: number;
} {
  const placement = getStudentPlacement(program, studentId);
  const placedSet = new Set(placement.divisionIds);
  const placedDivisions = program.divisions.filter((d) => placedSet.has(d.id));
  const loggedDivSet = new Set(logs.map((l) => l.divisionId).filter(Boolean) as string[]);

  let divisions: InternDivision[];
  if (placedDivisions.length > 0) {
    const extraLogged = program.divisions.filter(
      (d) => !placedSet.has(d.id) && loggedDivSet.has(d.id)
    );
    divisions = [...placedDivisions, ...extraLogged];
  } else if (loggedDivSet.size > 0) {
    divisions = program.divisions.filter((d) => loggedDivSet.has(d.id));
  } else {
    divisions = [...program.divisions];
  }

  const profilePeriodDays = countInclusiveDays(profile?.mulaiTanggal, profile?.selesaiTanggal);
  const rawDaysSum = divisions.reduce((sum, d) => sum + (Number(d.durasiHari) || 0), 0);
  // Prioritaskan durasi kalender aktual pada profil santri (mis. 1 Des–9 Jan = 40 hari),
  // lalu jumlah target hari divisi jika diisi; jika fleksibel/kosong bernilai 0 tanpa asumsi 60 hari.
  const targetDaysTotal =
    profilePeriodDays > 0 ? profilePeriodDays : rawDaysSum > 0 ? rawDaysSum : 0;

  return {
    divisions,
    placedDivisions,
    isExplicitlyPlaced: placedDivisions.length > 0,
    targetDaysTotal,
  };
}

export interface StudentDivisionProgressItem {
  division: InternDivision;
  completedSubbabIds: string[];
  completedCount: number;
  totalCount: number;
  pct: number;
  logsCount: number;
}

export interface StudentCompetenceSummary {
  totalSubbabs: number;
  completedSubbabsCount: number;
  overallPct: number;
  completedSubbabIdsSet: Set<string>;
  subbabUsageCount: Record<string, number>;
  divisions: StudentDivisionProgressItem[];
  logsWithDivisionCount: number;
  logsWithScheduleCount: number;
  scheduleSlotUsageCount: Record<string, number>;
}

export function computeStudentDivisionCompetence(
  logs: InternDailyLog[],
  program: InternProgramConfig,
  scopedDivisionIds?: string[]
): StudentCompetenceSummary {
  const completedSubbabIdsSet = new Set<string>();
  const subbabUsageCount: Record<string, number> = {};
  const divisionLogsCount: Record<string, number> = {};
  const scheduleSlotUsageCount: Record<string, number> = {};
  let logsWithDivisionCount = 0;
  let logsWithScheduleCount = 0;

  for (const log of logs) {
    if (log.divisionId) {
      logsWithDivisionCount += 1;
      divisionLogsCount[log.divisionId] = (divisionLogsCount[log.divisionId] || 0) + 1;
    }
    if (Array.isArray(log.completedSubbabIds)) {
      for (const sid of log.completedSubbabIds) {
        if (!sid) continue;
        completedSubbabIdsSet.add(sid);
        subbabUsageCount[sid] = (subbabUsageCount[sid] || 0) + 1;
      }
    }
    if (Array.isArray(log.completedScheduleIds) && log.completedScheduleIds.length > 0) {
      logsWithScheduleCount += 1;
      for (const slotId of log.completedScheduleIds) {
        if (!slotId) continue;
        scheduleSlotUsageCount[slotId] = (scheduleSlotUsageCount[slotId] || 0) + 1;
      }
    }
  }

  const scopedSet =
    Array.isArray(scopedDivisionIds) && scopedDivisionIds.length > 0
      ? new Set(scopedDivisionIds)
      : null;
  const targetDivisions = scopedSet
    ? program.divisions.filter((d) => scopedSet.has(d.id))
    : program.divisions;

  let totalSubbabs = 0;
  let completedSubbabsCount = 0;

  const divisions: StudentDivisionProgressItem[] = targetDivisions.map((division) => {
    const totalCount = division.subbabs.length;
    const completedForDiv = division.subbabs
      .filter((sb) => completedSubbabIdsSet.has(sb.id))
      .map((sb) => sb.id);
    const completedCount = completedForDiv.length;
    totalSubbabs += totalCount;
    completedSubbabsCount += completedCount;
    return {
      division,
      completedSubbabIds: completedForDiv,
      completedCount,
      totalCount,
      pct: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
      logsCount: divisionLogsCount[division.id] || 0,
    };
  });

  return {
    totalSubbabs,
    completedSubbabsCount,
    overallPct: totalSubbabs > 0 ? Math.round((completedSubbabsCount / totalSubbabs) * 100) : 0,
    completedSubbabIdsSet,
    subbabUsageCount,
    divisions,
    logsWithDivisionCount,
    logsWithScheduleCount,
    scheduleSlotUsageCount,
  };
}
