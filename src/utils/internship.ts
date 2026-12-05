import {
  DEFAULT_INTERN_PROGRAM_CONFIG,
  DEFAULT_INTERN_TRACKER_ITEMS,
} from '../data/seedData.ts';
import type {
  BrandingTemplateConfig,
  ExamCardConfig,
  GradeWeights,
  InternDailyLog,
  InternDailyScheduleSlot,
  InternDivision,
  InternGroupConfig,
  InternHourlyBlocks,
  InternProfile,
  InternProgramConfig,
  InternStudentPlacement,
  InternTargetRealization,
  InternTargetStatus,
  InternTrackerGroup,
  InternTrackerItem,
  InternTrackerMode,
} from '../types/mda.ts';
import { normalizeExamCardConfig } from './examCard.ts';

export const INTERN_STANDARD_GROUP_NAMES = [
  'MDA Putri',
  'MDA Senior',
  'MDA Junior',
] as const;

export const INTERN_PROGRAM_CONFIG_CARRIER_ID = '__MDA_INTERN_PROGRAM_CONFIG__';
export const GRADE_WEIGHTS_CONFIG_CARRIER_ID = '__MDA_GRADE_WEIGHTS_CONFIG__';
export const TRACKER_ITEMS_CONFIG_CARRIER_ID = '__MDA_TRACKER_ITEMS_CONFIG__';
export const SIGNATURE_CONFIG_CARRIER_ID = '__MDA_SIGNATURE_CONFIG__';
export const EXAM_CARD_CONFIG_CARRIER_ID = '__MDA_EXAM_CARD_CONFIG__';
export const SANTRI_TTD_CARRIER_PREFIX = '__MDA_SANTRI_TTD__';
export const ADVISOR_TTD_CARRIER_PREFIX = '__MDA_ADVISOR_TTD__';

export function isSystemConfigCarrierProfile(
  p?: Partial<InternProfile> | null
): boolean {
  if (!p) return false;
  const id = String(p.id || '').trim();
  const sid = String(p.studentId || '').trim();
  return (
    id.startsWith('__MDA_') ||
    sid.startsWith('__MDA_') ||
    id === INTERN_PROGRAM_CONFIG_CARRIER_ID ||
    sid === INTERN_PROGRAM_CONFIG_CARRIER_ID ||
    id === GRADE_WEIGHTS_CONFIG_CARRIER_ID ||
    sid === GRADE_WEIGHTS_CONFIG_CARRIER_ID ||
    id === TRACKER_ITEMS_CONFIG_CARRIER_ID ||
    sid === TRACKER_ITEMS_CONFIG_CARRIER_ID ||
    id === SIGNATURE_CONFIG_CARRIER_ID ||
    sid === SIGNATURE_CONFIG_CARRIER_ID ||
    id === EXAM_CARD_CONFIG_CARRIER_ID ||
    sid === EXAM_CARD_CONFIG_CARRIER_ID
  );
}

export function normalizeInternGroupKey(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!clean) return '';
  if (/^mda\s*putri$/i.test(clean) || /\bputri\b/i.test(clean)) return 'MDA Putri';
  if (/^mda\s*senior$/i.test(clean) || /\bsenior\b/i.test(clean)) return 'MDA Senior';
  if (/^mda\s*junior$/i.test(clean) || /\bjunior\b/i.test(clean)) return 'MDA Junior';
  return clean;
}

export function normalizeInternGroupList(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const key = normalizeInternGroupKey(String(item || ''));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function matchesInternGroup(
  targetGroups?: string[] | null,
  studentClass?: string | null
): boolean {
  if (!Array.isArray(targetGroups) || targetGroups.length === 0) return true;
  const normalizedTargets = normalizeInternGroupList(targetGroups);
  if (normalizedTargets.length === 0) return true;
  const normalizedStudentGroup = normalizeInternGroupKey(studentClass);
  if (!normalizedStudentGroup) return true;
  return normalizedTargets.includes(normalizedStudentGroup);
}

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
      generalEvaluation: val.generalEvaluation ? String(val.generalEvaluation) : '',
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

export function cloneGroupConfigs(
  raw?: Record<string, InternGroupConfig> | null
): Record<string, InternGroupConfig> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, InternGroupConfig> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const groupName = normalizeInternGroupKey(val.groupName || key);
    if (!groupName) continue;
    result[groupName] = {
      groupName,
      divisionIds: Array.isArray(val.divisionIds)
        ? val.divisionIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [],
      ...(val.defaultTeamName ? { defaultTeamName: String(val.defaultTeamName) } : {}),
      ...(val.defaultPembimbing ? { defaultPembimbing: String(val.defaultPembimbing) } : {}),
      ...(val.defaultTarget ? { defaultTarget: String(val.defaultTarget) } : {}),
      ...(val.defaultScheduleLabel
        ? { defaultScheduleLabel: String(val.defaultScheduleLabel) }
        : {}),
      ...(val.updatedAt ? { updatedAt: String(val.updatedAt) } : {}),
    };
  }
  return result;
}

export function cloneInternProgramConfig(
  cfg?: InternProgramConfig | null
): InternProgramConfig {
  const safe = normalizeInternProgram(cfg, DEFAULT_INTERN_PROGRAM_CONFIG);
  return {
    dailySchedule: safe.dailySchedule.map((s) => ({
      ...s,
      ...(s.targetGroups && s.targetGroups.length > 0
        ? { targetGroups: [...s.targetGroups] }
        : {}),
    })),
    divisions: safe.divisions.map((d) => ({
      ...d,
      ...(d.targetGroups && d.targetGroups.length > 0
        ? { targetGroups: [...d.targetGroups] }
        : {}),
      subbabs: (d.subbabs || []).map((sb) => ({ ...sb })),
      jadwalMateri: (d.jadwalMateri || []).map((jm) => ({ ...jm })),
      targetHasil: [...(d.targetHasil || [])],
    })),
    groupConfigs: cloneGroupConfigs(safe.groupConfigs),
    studentPlacements: cloneStudentPlacements(safe.studentPlacements),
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

export function normalizeInternProgram(
  rawInput?: unknown,
  fallbackInput?: InternProgramConfig | null
): InternProgramConfig {
  const fallback =
    fallbackInput &&
    typeof fallbackInput === 'object' &&
    Array.isArray(fallbackInput.divisions) &&
    fallbackInput.divisions.length > 0 &&
    Array.isArray(fallbackInput.dailySchedule) &&
    fallbackInput.dailySchedule.length > 0
      ? fallbackInput
      : DEFAULT_INTERN_PROGRAM_CONFIG;

  let raw: Partial<InternProgramConfig> | null = null;
  if (typeof rawInput === 'string') {
    try {
      const parsed = JSON.parse(rawInput);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        raw = parsed as Partial<InternProgramConfig>;
      }
    } catch {
      raw = null;
    }
  } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    raw = rawInput as Partial<InternProgramConfig>;
  }

  const rawSchedule = Array.isArray(raw?.dailySchedule)
    ? raw!.dailySchedule
    : fallback.dailySchedule;
  const dailySchedule: InternDailyScheduleSlot[] = (Array.isArray(rawSchedule) ? rawSchedule : [])
    .map((slot, idx) => {
      const targetGroups = normalizeInternGroupList(slot?.targetGroups);
      return {
        id: String(slot?.id || `slot-${idx + 1}`).trim().slice(0, 64),
        waktu: String(slot?.waktu || '').trim().slice(0, 40),
        kegiatan: String(slot?.kegiatan || '').trim().slice(0, 160),
        checkable: slot?.checkable !== false,
        ...(targetGroups.length > 0 ? { targetGroups } : {}),
      };
    })
    .filter((slot) => slot.waktu.length > 0 || slot.kegiatan.length > 0);

  const safeDailySchedule =
    dailySchedule.length > 0
      ? dailySchedule
      : (fallback.dailySchedule || DEFAULT_INTERN_PROGRAM_CONFIG.dailySchedule).map((s) => ({
          ...s,
        }));

  const rawDivisions = Array.isArray(raw?.divisions) ? raw!.divisions : fallback.divisions;
  const divisions: InternDivision[] = (Array.isArray(rawDivisions) ? rawDivisions : [])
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

      const fallbackMatch = DEFAULT_INTERN_PROGRAM_CONFIG.divisions.find((d) => d.id === divId);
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

      const targetGroups = normalizeInternGroupList(div?.targetGroups);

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
        ...(targetGroups.length > 0 ? { targetGroups } : {}),
        subbabs,
        jadwalMateri,
        targetHasil,
      };
    })
    .filter((div) => div.nama.length > 0);

  const finalDivisions =
    divisions.length > 0
      ? divisions
      : (fallback.divisions || DEFAULT_INTERN_PROGRAM_CONFIG.divisions).map((d) => ({
          ...d,
          subbabs: (d.subbabs || []).map((sb) => ({ ...sb })),
          jadwalMateri: (d.jadwalMateri || []).map((jm) => ({ ...jm })),
          targetHasil: [...(d.targetHasil || [])],
        }));
  const validDivIds = new Set(finalDivisions.map((d) => d.id));

  const groupConfigs: Record<string, InternGroupConfig> = {};
  const rawGroupConfigs =
    raw?.groupConfigs && typeof raw.groupConfigs === 'object' && !Array.isArray(raw.groupConfigs)
      ? raw.groupConfigs
      : fallback.groupConfigs && typeof fallback.groupConfigs === 'object'
        ? fallback.groupConfigs
        : {};
  for (const [key, val] of Object.entries(rawGroupConfigs)) {
    if (!val || typeof val !== 'object') continue;
    const groupName = normalizeInternGroupKey(val.groupName || key).slice(0, 60);
    if (!groupName) continue;
    const divisionIds = Array.isArray(val.divisionIds)
      ? Array.from(
          new Set(
            val.divisionIds
              .map((id) => String(id || '').trim())
              .filter((id) => validDivIds.has(id))
          )
        )
      : [];
    const defaultTeamName = val.defaultTeamName
      ? String(val.defaultTeamName).trim().slice(0, 80)
      : '';
    const defaultPembimbing = val.defaultPembimbing
      ? String(val.defaultPembimbing).trim().slice(0, 120)
      : '';
    const defaultTarget = val.defaultTarget
      ? String(val.defaultTarget).trim().slice(0, 400)
      : '';
    const defaultScheduleLabel = val.defaultScheduleLabel
      ? String(val.defaultScheduleLabel).trim().slice(0, 120)
      : '';
    if (
      divisionIds.length > 0 ||
      defaultTeamName ||
      defaultPembimbing ||
      defaultTarget ||
      defaultScheduleLabel
    ) {
      groupConfigs[groupName] = {
        groupName,
        divisionIds,
        ...(defaultTeamName ? { defaultTeamName } : {}),
        ...(defaultPembimbing ? { defaultPembimbing } : {}),
        ...(defaultTarget ? { defaultTarget } : {}),
        ...(defaultScheduleLabel ? { defaultScheduleLabel } : {}),
        ...(val.updatedAt ? { updatedAt: String(val.updatedAt) } : {}),
      };
    }
  }

  const studentPlacements: Record<string, InternStudentPlacement> = {};
  const rawPlacements =
    raw?.studentPlacements &&
    typeof raw.studentPlacements === 'object' &&
    !Array.isArray(raw.studentPlacements)
      ? raw.studentPlacements
      : !raw?.studentPlacements && fallback.studentPlacements
        ? fallback.studentPlacements
        : {};
  if (rawPlacements && typeof rawPlacements === 'object') {
    for (const [key, entry] of Object.entries(rawPlacements)) {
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
      const generalEvaluation = entry.generalEvaluation
        ? String(entry.generalEvaluation).trim().slice(0, 700)
        : '';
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
        generalEvaluation ||
        completedJadwalIds.length > 0 ||
        Object.keys(divisionNotes).length > 0 ||
        Object.keys(targetRealizations).length > 0
      ) {
        studentPlacements[sid] = {
          studentId: sid,
          divisionIds,
          ...(teamName ? { teamName } : {}),
          ...(customTarget ? { customTarget } : {}),
          ...(generalEvaluation ? { generalEvaluation } : {}),
          ...(completedJadwalIds.length > 0 ? { completedJadwalIds } : {}),
          ...(Object.keys(divisionNotes).length > 0 ? { divisionNotes } : {}),
          ...(Object.keys(targetRealizations).length > 0 ? { targetRealizations } : {}),
          ...(entry.updatedAt ? { updatedAt: String(entry.updatedAt) } : {}),
        };
      }
    }
  }

  const externalAdvisorSignatures: Record<string, string> = {};
  const rawExternalSigs =
    raw?.externalAdvisorSignatures &&
    typeof raw.externalAdvisorSignatures === 'object' &&
    !Array.isArray(raw.externalAdvisorSignatures)
      ? raw.externalAdvisorSignatures
      : !raw?.externalAdvisorSignatures && fallback.externalAdvisorSignatures
        ? fallback.externalAdvisorSignatures
        : {};
  for (const [k, v] of Object.entries(rawExternalSigs)) {
    const cleanKey = String(k || '').trim().slice(0, 120);
    const cleanUrl = typeof v === 'string' ? v.trim() : '';
    if (cleanKey && cleanUrl && cleanUrl.length <= 45000) {
      externalAdvisorSignatures[cleanKey] = cleanUrl;
    }
  }

  return {
    dailySchedule: safeDailySchedule,
    divisions: finalDivisions,
    groupConfigs,
    studentPlacements,
    ...(Object.keys(externalAdvisorSignatures).length > 0
      ? { externalAdvisorSignatures }
      : {}),
  };
}

export function sanitizeInternProgramConfig(
  raw?: Partial<InternProgramConfig> | null
): InternProgramConfig {
  return normalizeInternProgram(raw, DEFAULT_INTERN_PROGRAM_CONFIG);
}

export function resolveInternProgramConfig(
  templateConfig?: BrandingTemplateConfig | null
): InternProgramConfig {
  return normalizeInternProgram(
    templateConfig?.internProgramConfig,
    DEFAULT_INTERN_PROGRAM_CONFIG
  );
}

export function getInternTargetKey(divisionId: string, targetIndex: number): string {
  return `${divisionId}::${targetIndex}`;
}

export function getStudentPlacement(
  program: InternProgramConfig | null | undefined,
  studentId?: string
): InternStudentPlacement {
  if (!studentId || !program) {
    return { studentId: studentId || '', divisionIds: [] };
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
    generalEvaluation: existing.generalEvaluation || '',
    completedJadwalIds: Array.isArray(existing.completedJadwalIds)
      ? existing.completedJadwalIds
      : [],
    divisionNotes: existing.divisionNotes || {},
    targetRealizations: existing.targetRealizations || {},
    updatedAt: existing.updatedAt,
  };
}

export function resolveStudentGroupConfig(
  program: InternProgramConfig | null | undefined,
  studentClass?: string | null
): InternGroupConfig | null {
  if (!program || !studentClass) return null;
  const key = normalizeInternGroupKey(studentClass);
  if (!key) return null;
  const map = program.groupConfigs || {};
  if (map[key]) return map[key];
  for (const [k, val] of Object.entries(map)) {
    if (normalizeInternGroupKey(val?.groupName || k) === key) {
      return val;
    }
  }
  return null;
}

export function resolveStudentDailySchedule(
  program: InternProgramConfig | null | undefined,
  studentClass?: string | null
): InternDailyScheduleSlot[] {
  const safe = normalizeInternProgram(program);
  if (!studentClass) return safe.dailySchedule;
  const filtered = safe.dailySchedule.filter((slot) =>
    matchesInternGroup(slot.targetGroups, studentClass)
  );
  return filtered.length > 0 ? filtered : safe.dailySchedule;
}

export function resolveStudentRelevantDivisions(
  programInput: InternProgramConfig | null | undefined,
  studentId: string | undefined,
  logs: InternDailyLog[],
  profile?: Pick<InternProfile, 'mulaiTanggal' | 'selesaiTanggal'> | null,
  studentClass?: string | null
): {
  divisions: InternDivision[];
  placedDivisions: InternDivision[];
  isExplicitlyPlaced: boolean;
  placementSource: 'individual' | 'group' | 'division_group' | 'logged' | 'all';
  groupConfig: InternGroupConfig | null;
  effectiveTeamName: string;
  effectiveCustomTarget: string;
  effectivePembimbing: string;
  effectiveScheduleLabel: string;
  targetDaysTotal: number;
} {
  const program = normalizeInternProgram(programInput);
  const placement = getStudentPlacement(program, studentId);
  const groupConfig = resolveStudentGroupConfig(program, studentClass);

  const individualSet = new Set(placement.divisionIds);
  const individualDivisions = program.divisions.filter((d) => individualSet.has(d.id));

  const groupSet = new Set(groupConfig?.divisionIds || []);
  const groupDivisions = program.divisions.filter((d) => groupSet.has(d.id));

  const scopedGroupDivisions = studentClass
    ? program.divisions.filter(
        (d) =>
          Array.isArray(d.targetGroups) &&
          d.targetGroups.length > 0 &&
          matchesInternGroup(d.targetGroups, studentClass)
      )
    : [];

  const placedDivisions =
    individualDivisions.length > 0
      ? individualDivisions
      : groupDivisions.length > 0
        ? groupDivisions
        : scopedGroupDivisions;

  const placedSet = new Set(placedDivisions.map((d) => d.id));
  const loggedDivSet = new Set(logs.map((l) => l.divisionId).filter(Boolean) as string[]);

  let divisions: InternDivision[];
  let placementSource: 'individual' | 'group' | 'division_group' | 'logged' | 'all';

  if (individualDivisions.length > 0) {
    const extraLogged = program.divisions.filter(
      (d) => !placedSet.has(d.id) && loggedDivSet.has(d.id)
    );
    divisions = [...individualDivisions, ...extraLogged];
    placementSource = 'individual';
  } else if (groupDivisions.length > 0) {
    const extraLogged = program.divisions.filter(
      (d) => !placedSet.has(d.id) && loggedDivSet.has(d.id)
    );
    divisions = [...groupDivisions, ...extraLogged];
    placementSource = 'group';
  } else if (scopedGroupDivisions.length > 0) {
    const extraLogged = program.divisions.filter(
      (d) => !placedSet.has(d.id) && loggedDivSet.has(d.id)
    );
    divisions = [...scopedGroupDivisions, ...extraLogged];
    placementSource = 'division_group';
  } else if (loggedDivSet.size > 0) {
    divisions = program.divisions.filter((d) => loggedDivSet.has(d.id));
    placementSource = 'logged';
  } else {
    divisions = [...program.divisions];
    placementSource = 'all';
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
    placementSource,
    groupConfig,
    effectiveTeamName: placement.teamName || groupConfig?.defaultTeamName || '',
    effectiveCustomTarget: placement.customTarget || groupConfig?.defaultTarget || '',
    effectivePembimbing: groupConfig?.defaultPembimbing || '',
    effectiveScheduleLabel: groupConfig?.defaultScheduleLabel || '',
    targetDaysTotal,
  };
}

export function generateAutoGeneralEvaluation(params: {
  studentName: string;
  divisionNames: string[];
  totalDays: number;
  completedSubbabsCount: number;
  tilawahHalaman: number;
  trackerCompliancePct: number;
}): string {
  const cleanName = (params.studentName || 'Santri').trim();
  const cleanDivs = params.divisionNames
    .map((d) => String(d || '').trim())
    .filter(Boolean);
  const divisionPhrase =
    cleanDivs.length > 0 ? cleanDivs.join(', ') : 'unit penempatan PKL';
  const days = Math.max(0, Math.round(params.totalDays || 0));
  const subbabs = Math.max(0, Math.round(params.completedSubbabsCount || 0));
  const tilawahStr = Math.max(0, Number(params.tilawahHalaman || 0)).toLocaleString(
    'id-ID',
    { maximumFractionDigits: 1 }
  );
  const mutabaahPct = Math.max(
    0,
    Math.min(100, Math.round(params.trackerCompliancePct || 0))
  );

  return `Ananda ${cleanName} telah mengikuti program PKL pada ${divisionPhrase} dengan ${days} hari jurnal tercatat, menyelesaikan ${subbabs} subbab tugas, capaian tilawah ${tilawahStr} halaman, serta kepatuhan mutabaah ibadah & kebersihan sebesar ${mutabaahPct}%. Diharapkan terus menjaga amanah, ketelitian kerja, dan konsistensi ibadah hingga akhir masa PKL.`;
}

const SHEET_CELL_SLICE_CHARS = 44000;

export function encodeConfigCarrierProfile(
  carrierId: string,
  marker: string,
  payload: unknown
): InternProfile {
  const json = JSON.stringify(payload);
  return {
    id: carrierId,
    studentId: carrierId,
    tempatMagang: marker,
    waktuMagang: 'v1',
    mulaiTanggal: '',
    selesaiTanggal: '',
    jamKerjaHarian: '',
    kompetensiMagang: json.slice(0, SHEET_CELL_SLICE_CHARS),
    incomeMagangRp: 0,
    pembimbingNama:
      json.length > SHEET_CELL_SLICE_CHARS
        ? json.slice(SHEET_CELL_SLICE_CHARS, SHEET_CELL_SLICE_CHARS * 2)
        : '',
    updatedAt: new Date().toISOString(),
  };
}

export function decodeConfigCarrierProfile(profile?: Partial<InternProfile> | null): any | null {
  if (!profile) return null;
  const raw = `${profile.kompetensiMagang || ''}${profile.pembimbingNama || ''}`.trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function buildInternProgramCarrierProfile(
  programConfig?: InternProgramConfig | null
): InternProfile {
  const safeProgram = normalizeInternProgram(programConfig, DEFAULT_INTERN_PROGRAM_CONFIG);
  const { externalAdvisorSignatures: _extSigs, ...compactProgram } = safeProgram;
  return encodeConfigCarrierProfile(
    INTERN_PROGRAM_CONFIG_CARRIER_ID,
    'MDA_INTERN_PROGRAM_CONFIG_V1',
    compactProgram
  );
}

export function buildSantriSignatureCarrierProfile(
  studentId: string,
  ttdUrl: string
): InternProfile {
  const cleanId = String(studentId || '').trim();
  const carrierId = `${SANTRI_TTD_CARRIER_PREFIX}${cleanId}`;
  return encodeConfigCarrierProfile(carrierId, 'MDA_SANTRI_TTD_V1', {
    studentId: cleanId,
    ttdUrl: String(ttdUrl || '').trim(),
  });
}

export function buildAdvisorSignatureCarrierProfile(
  advisorKey: string,
  advisorName: string,
  ttdUrl: string
): InternProfile {
  const cleanKey = String(advisorKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  const carrierId = `${ADVISOR_TTD_CARRIER_PREFIX}${cleanKey}`;
  return encodeConfigCarrierProfile(carrierId, 'MDA_ADVISOR_TTD_V1', {
    advisorKey: cleanKey,
    advisorName: String(advisorName || cleanKey).trim().slice(0, 120),
    ttdUrl: String(ttdUrl || '').trim(),
  });
}

export function buildGradeWeightsCarrierProfile(
  gradeWeights?: GradeWeights,
  subjectGradeWeights?: Record<string, GradeWeights>
): InternProfile {
  return encodeConfigCarrierProfile(
    GRADE_WEIGHTS_CONFIG_CARRIER_ID,
    'MDA_GRADE_WEIGHTS_CONFIG_V1',
    {
      gradeWeights: gradeWeights || { sk: 25, tg: 25, ul: 25, uas: 25 },
      subjectGradeWeights: subjectGradeWeights || {},
    }
  );
}

export function buildTrackerItemsCarrierProfile(
  internTrackerItems?: InternTrackerItem[],
  internHalamanPerJuz?: number
): InternProfile {
  return encodeConfigCarrierProfile(
    TRACKER_ITEMS_CONFIG_CARRIER_ID,
    'MDA_TRACKER_ITEMS_CONFIG_V1',
    {
      internTrackerItems: Array.isArray(internTrackerItems)
        ? internTrackerItems
        : DEFAULT_INTERN_TRACKER_ITEMS,
      internHalamanPerJuz:
        Number.isFinite(Number(internHalamanPerJuz)) && Number(internHalamanPerJuz) >= 1
          ? Math.round(Number(internHalamanPerJuz))
          : 20,
    }
  );
}

export function buildSignatureConfigCarrierProfile(
  templateConfig?: Partial<BrandingTemplateConfig> | null
): InternProfile {
  const ttdScalePct = Number.isFinite(Number(templateConfig?.ttdScalePct))
    ? Math.max(60, Math.min(140, Math.round(Number(templateConfig?.ttdScalePct))))
    : 100;
  const stempelScalePct = Number.isFinite(Number(templateConfig?.stempelScalePct))
    ? Math.max(70, Math.min(130, Math.round(Number(templateConfig?.stempelScalePct))))
    : 100;
  const stempelUrl =
    typeof templateConfig?.stempelUrl === 'string' ? templateConfig.stempelUrl : '';
  const stempelOnMudir =
    typeof templateConfig?.stempelOnMudir === 'boolean'
      ? templateConfig.stempelOnMudir
      : true;

  return encodeConfigCarrierProfile(
    SIGNATURE_CONFIG_CARRIER_ID,
    'MDA_SIGNATURE_CONFIG_V1',
    {
      ttdScalePct,
      stempelScalePct,
      stempelUrl,
      stempelOnMudir,
    }
  );
}

export function buildExamCardConfigCarrierProfile(
  examCardConfig?: Partial<ExamCardConfig> | null
): InternProfile {
  return encodeConfigCarrierProfile(
    EXAM_CARD_CONFIG_CARRIER_ID,
    'MDA_EXAM_CARD_CONFIG_V1',
    normalizeExamCardConfig(examCardConfig)
  );
}

export function extractConfigCarriersFromProfiles(
  rawProfiles: InternProfile[] | undefined,
  baseTemplate: BrandingTemplateConfig
): {
  cleanProfiles: InternProfile[];
  templateConfig: BrandingTemplateConfig;
} {
  const list = Array.isArray(rawProfiles) ? rawProfiles : [];
  const rawNonCarrierProfiles: InternProfile[] = [];
  const santriTtdByStudentId = new Map<string, { ttdUrl: string; updatedAt: string }>();
  const externalAdvisorSignatures: Record<string, string> = {
    ...(baseTemplate.internProgramConfig?.externalAdvisorSignatures || {}),
  };

  let nextTpl: BrandingTemplateConfig = {
    ...baseTemplate,
    internProgramConfig: normalizeInternProgram(
      baseTemplate.internProgramConfig,
      DEFAULT_INTERN_PROGRAM_CONFIG
    ),
  };

  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    if (!isSystemConfigCarrierProfile(p)) {
      rawNonCarrierProfiles.push(p);
      continue;
    }
    const cid = String(p.studentId || p.id || '').trim();
    const decoded = decodeConfigCarrierProfile(p);
    if (!decoded || typeof decoded !== 'object') continue;

    if (cid === INTERN_PROGRAM_CONFIG_CARRIER_ID) {
      nextTpl = {
        ...nextTpl,
        internProgramConfig: normalizeInternProgram(
          {
            ...decoded,
            externalAdvisorSignatures: {
              ...externalAdvisorSignatures,
              ...(decoded.externalAdvisorSignatures &&
              typeof decoded.externalAdvisorSignatures === 'object'
                ? decoded.externalAdvisorSignatures
                : {}),
            },
          },
          nextTpl.internProgramConfig
        ),
      };
    } else if (cid.startsWith(SANTRI_TTD_CARRIER_PREFIX)) {
      const targetStudentId = String(
        decoded.studentId || cid.slice(SANTRI_TTD_CARRIER_PREFIX.length)
      ).trim();
      if (targetStudentId) {
        const nextUrl = typeof decoded.ttdUrl === 'string' ? decoded.ttdUrl.trim() : '';
        const prevEntry = santriTtdByStudentId.get(targetStudentId);
        const curUpdated = String(p.updatedAt || '');
        if (!prevEntry || curUpdated >= prevEntry.updatedAt) {
          santriTtdByStudentId.set(targetStudentId, {
            ttdUrl: nextUrl,
            updatedAt: curUpdated,
          });
        }
      }
    } else if (cid.startsWith(ADVISOR_TTD_CARRIER_PREFIX)) {
      const targetKey = String(
        decoded.advisorKey || cid.slice(ADVISOR_TTD_CARRIER_PREFIX.length)
      )
        .trim()
        .toLowerCase();
      if (targetKey) {
        const nextUrl = typeof decoded.ttdUrl === 'string' ? decoded.ttdUrl.trim() : '';
        if (nextUrl) {
          externalAdvisorSignatures[targetKey] = nextUrl;
        } else {
          delete externalAdvisorSignatures[targetKey];
        }
      }
    } else if (cid === GRADE_WEIGHTS_CONFIG_CARRIER_ID) {
      if (decoded.gradeWeights && typeof decoded.gradeWeights === 'object') {
        nextTpl = {
          ...nextTpl,
          gradeWeights: decoded.gradeWeights as GradeWeights,
        };
      }
      if (
        decoded.subjectGradeWeights &&
        typeof decoded.subjectGradeWeights === 'object' &&
        !Array.isArray(decoded.subjectGradeWeights)
      ) {
        nextTpl = {
          ...nextTpl,
          subjectGradeWeights: decoded.subjectGradeWeights as Record<string, GradeWeights>,
        };
      }
    } else if (cid === TRACKER_ITEMS_CONFIG_CARRIER_ID) {
      if (Array.isArray(decoded.internTrackerItems)) {
        nextTpl = {
          ...nextTpl,
          internTrackerItems: decoded.internTrackerItems as InternTrackerItem[],
        };
      }
      const h = Number(decoded.internHalamanPerJuz);
      if (Number.isFinite(h) && h >= 1 && h <= 200) {
        nextTpl = {
          ...nextTpl,
          internHalamanPerJuz: Math.round(h),
        };
      }
    } else if (cid === SIGNATURE_CONFIG_CARRIER_ID) {
      if (Number.isFinite(Number(decoded.ttdScalePct))) {
        nextTpl = {
          ...nextTpl,
          ttdScalePct: Math.max(60, Math.min(140, Math.round(Number(decoded.ttdScalePct)))),
        };
      }
      if (Number.isFinite(Number(decoded.stempelScalePct))) {
        nextTpl = {
          ...nextTpl,
          stempelScalePct: Math.max(70, Math.min(130, Math.round(Number(decoded.stempelScalePct)))),
        };
      }
      if (typeof decoded.stempelUrl === 'string') {
        nextTpl = {
          ...nextTpl,
          stempelUrl: decoded.stempelUrl,
        };
      }
      if (typeof decoded.stempelOnMudir === 'boolean') {
        nextTpl = {
          ...nextTpl,
          stempelOnMudir: decoded.stempelOnMudir,
        };
      }
    } else if (cid === EXAM_CARD_CONFIG_CARRIER_ID) {
      nextTpl = {
        ...nextTpl,
        examCardConfig: normalizeExamCardConfig(decoded, nextTpl.examCardConfig),
      };
    }
  }

  const seenStudentIds = new Set<string>();
  const cleanProfiles: InternProfile[] = rawNonCarrierProfiles.map((p) => {
    seenStudentIds.add(p.studentId);
    const carrierTtd = santriTtdByStudentId.get(p.studentId);
    if (carrierTtd !== undefined) {
      return {
        ...p,
        santriTtdUrl: carrierTtd.ttdUrl,
      };
    }
    return p;
  });

  for (const [sid, entry] of santriTtdByStudentId.entries()) {
    if (!seenStudentIds.has(sid) && entry.ttdUrl) {
      cleanProfiles.push({
        id: sid,
        studentId: sid,
        tempatMagang: '',
        waktuMagang: '',
        kompetensiMagang: '',
        incomeMagangRp: 0,
        pembimbingNama: '',
        santriTtdUrl: entry.ttdUrl,
        updatedAt: entry.updatedAt || new Date().toISOString(),
      });
    }
  }

  const cleanedExtMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(externalAdvisorSignatures)) {
    if (k && v && v.trim()) cleanedExtMap[k] = v.trim();
  }
  nextTpl = {
    ...nextTpl,
    internProgramConfig: normalizeInternProgram({
      ...nextTpl.internProgramConfig,
      externalAdvisorSignatures: cleanedExtMap,
    }),
  };

  return {
    cleanProfiles,
    templateConfig: nextTpl,
  };
}

export function embedConfigCarriersInProfiles(
  profiles: InternProfile[] | undefined,
  templateConfig?: BrandingTemplateConfig | null
): InternProfile[] {
  const rawList = (Array.isArray(profiles) ? profiles : []).filter(
    (p) => !isSystemConfigCarrierProfile(p)
  );
  const cleanProfiles: InternProfile[] = rawList.map((p) => {
    const { santriTtdUrl: _s, pembimbingTtdUrl: _pt, ...rest } = p;
    return rest;
  });
  const carriers: InternProfile[] = [
    buildInternProgramCarrierProfile(templateConfig?.internProgramConfig),
  ];
  for (const p of rawList) {
    const cleanTtd = typeof p.santriTtdUrl === 'string' ? p.santriTtdUrl.trim() : '';
    if (cleanTtd) {
      carriers.push(buildSantriSignatureCarrierProfile(p.studentId, cleanTtd));
    }
  }
  const extSigs = templateConfig?.internProgramConfig?.externalAdvisorSignatures || {};
  for (const [key, url] of Object.entries(extSigs)) {
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    if (key && cleanUrl) {
      carriers.push(buildAdvisorSignatureCarrierProfile(key, key, cleanUrl));
    }
  }
  if (templateConfig?.gradeWeights || templateConfig?.subjectGradeWeights) {
    carriers.push(
      buildGradeWeightsCarrierProfile(
        templateConfig.gradeWeights,
        templateConfig.subjectGradeWeights
      )
    );
  }
  if (Array.isArray(templateConfig?.internTrackerItems)) {
    carriers.push(
      buildTrackerItemsCarrierProfile(
        templateConfig.internTrackerItems,
        templateConfig.internHalamanPerJuz
      )
    );
  }
  if (
    templateConfig &&
    (templateConfig.stempelUrl ||
      templateConfig.ttdScalePct !== undefined ||
      templateConfig.stempelScalePct !== undefined ||
      templateConfig.stempelOnMudir !== undefined)
  ) {
    carriers.push(buildSignatureConfigCarrierProfile(templateConfig));
  }
  if (templateConfig?.examCardConfig) {
    carriers.push(buildExamCardConfigCarrierProfile(templateConfig.examCardConfig));
  }
  return [...cleanProfiles, ...carriers];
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
