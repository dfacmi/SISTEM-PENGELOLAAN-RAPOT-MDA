import type { AcademicPeriod } from '../types/mda';

export const DEFAULT_KEPALA_UNIT_NAME = 'Ustadz Azmuhu Syahid, S.Pd';
export const DEFAULT_MUDIR_NAME = 'Ustadz Yahya Setiyawan, S. Pd.I, M. Pd';

export function isPlaceholderKepalaUnitName(value?: string | null): boolean {
  const cleaned = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  if (/^kepala unit(\s+mda)?$/i.test(cleaned)) return true;
  if (/^ust(\.|adz)?\s*abdullah\.?$/i.test(cleaned)) return true;
  return false;
}

export function isPlaceholderMudirName(value?: string | null): boolean {
  const cleaned = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  if (/^mudir(\s*\/?\s*kepala\s*pesantren)?$/i.test(cleaned)) return true;
  return false;
}

export function resolveKepalaUnitName(value?: string | null): string {
  if (isPlaceholderKepalaUnitName(value)) {
    return DEFAULT_KEPALA_UNIT_NAME;
  }
  return String(value).replace(/\s+/g, ' ').trim();
}

export function resolveMudirName(value?: string | null): string {
  if (isPlaceholderMudirName(value)) {
    return DEFAULT_MUDIR_NAME;
  }
  return String(value).replace(/\s+/g, ' ').trim();
}

export function normalizeAcademicPeriod(period: AcademicPeriod): AcademicPeriod {
  return {
    ...period,
    kepalaUnitMda: resolveKepalaUnitName(period.kepalaUnitMda),
    mudirPesantren: resolveMudirName(period.mudirPesantren),
  };
}

export function normalizeAcademicPeriods(
  periods: AcademicPeriod[] | undefined | null
): AcademicPeriod[] {
  if (!Array.isArray(periods)) return [];
  return periods.map((p) => normalizeAcademicPeriod(p));
}
