import type { AcademicPeriod, TeacherClass } from '../types/mda';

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

export function normalizePersonNameForMatch(raw?: string | null): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[.,;:/\\()[\]{}'"`_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .replace(/^(ustadzah|ustazah|ustdzh|ust|ustd|ustadz)\b\s*/i, 'ustadz ')
    .replace(/^(bapak|bpk|bp)\b\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const DEGREE_TOKEN_SET = new Set([
  's',
  'm',
  'dr',
  'pd',
  'pdi',
  'kom',
  'tr',
  'str',
  'strkom',
  'skom',
  'spd',
  'spdi',
  'mpd',
  'mpdi',
  'ag',
  'sag',
  'mag',
  'sos',
  'si',
  'msi',
  'ssi',
  'se',
  'sh',
  'amd',
  'lc',
  'ma',
  'phd',
  'st',
  'mt',
  'hum',
  'mhum',
  'psi',
  'mpsi',
  'kes',
  'skm',
  'ak',
  'mm',
  'mh',
]);

export function extractCorePersonName(raw?: string | null): string {
  const beforeComma = String(raw || '').split(',')[0] || '';
  const base = normalizePersonNameForMatch(beforeComma)
    .replace(/^(ustadzah|ustazah|ustadz|ibu|kh|k|h|hj|kyai)\b\s*/gi, '')
    .trim();
  const tokens = base
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  while (tokens.length > 1 && DEGREE_TOKEN_SET.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  return tokens.join(' ').trim();
}

export function normalizeAdvisorSignatureKey(raw?: string | null): string {
  const core = extractCorePersonName(raw);
  const base = core || normalizePersonNameForMatch(raw);
  return base.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function resolveAdvisorSignatureUrl(params: {
  pembimbingName?: string | null;
  teachers?: TeacherClass[];
  periods?: AcademicPeriod[];
  waliKelasId?: string | null;
  waliKelasNama?: string | null;
  profilePembimbingTtdUrl?: string | null;
  externalAdvisorSignatures?: Record<string, string> | null;
}): { ttdUrl: string; matchedSource: string } {
  const explicitUrl = String(params.profilePembimbingTtdUrl || '').trim();
  if (explicitUrl) {
    return { ttdUrl: explicitUrl, matchedSource: 'profile' };
  }

  const targetName = String(params.pembimbingName || '').trim();
  const extMap = params.externalAdvisorSignatures || {};
  const teachers = Array.isArray(params.teachers) ? params.teachers : [];
  const periods = Array.isArray(params.periods) ? params.periods : [];

  type Candidate = { label: string; ttdUrl: string; source: string };
  const candidates: Candidate[] = [];

  for (const [k, url] of Object.entries(extMap)) {
    const cleanUrl = String(url || '').trim();
    if (cleanUrl) candidates.push({ label: k, ttdUrl: cleanUrl, source: 'external' });
  }
  for (const t of teachers) {
    const cleanUrl = String(t.ttdUrl || '').trim();
    if (cleanUrl) candidates.push({ label: t.nama, ttdUrl: cleanUrl, source: 'teacher' });
  }
  for (const p of periods) {
    if (p.ttdKepalaUnitUrl && p.kepalaUnitMda) {
      candidates.push({
        label: resolveKepalaUnitName(p.kepalaUnitMda),
        ttdUrl: p.ttdKepalaUnitUrl.trim(),
        source: 'kepala_unit',
      });
    }
    if (p.ttdMudirUrl && p.mudirPesantren) {
      candidates.push({
        label: resolveMudirName(p.mudirPesantren),
        ttdUrl: p.ttdMudirUrl.trim(),
        source: 'mudir',
      });
    }
  }

  if (targetName) {
    const targetFull = normalizePersonNameForMatch(targetName);
    const targetCompact = targetFull.replace(/\s+/g, '');
    const targetCore = extractCorePersonName(targetName);
    const targetKey = normalizeAdvisorSignatureKey(targetName);

    // Check direct key match in externalAdvisorSignatures first
    if (targetKey && extMap[targetKey]) {
      return { ttdUrl: String(extMap[targetKey]).trim(), matchedSource: 'external' };
    }

    // 1. Exact full or compact punctuation-stripped match
    for (const c of candidates) {
      const cFull = normalizePersonNameForMatch(c.label);
      if (cFull && (cFull === targetFull || cFull.replace(/\s+/g, '') === targetCompact)) {
        return { ttdUrl: c.ttdUrl, matchedSource: c.source };
      }
    }

    // 2. Core name match (insensitive to Ust/Ustadz, dots, commas, academic titles)
    if (targetCore.length >= 4) {
      for (const c of candidates) {
        const cCore = extractCorePersonName(c.label);
        if (
          cCore &&
          (cCore === targetCore ||
            cCore.replace(/\s+/g, '') === targetCore.replace(/\s+/g, '') ||
            normalizeAdvisorSignatureKey(c.label) === targetKey)
        ) {
          return { ttdUrl: c.ttdUrl, matchedSource: c.source };
        }
      }

      // 3. Multi-word token subset match (e.g., "Teguh Ade" vs "Ust. Teguh Ade Mauladi")
      const targetTokens = targetCore.split(/\s+/).filter((t) => t.length >= 2);
      if (targetTokens.length >= 2) {
        for (const c of candidates) {
          const cCore = extractCorePersonName(c.label);
          const cTokens = cCore.split(/\s+/).filter((t) => t.length >= 2);
          if (cTokens.length < 2) continue;
          const [shorter, longer] =
            targetTokens.length <= cTokens.length
              ? [targetTokens, new Set(cTokens)]
              : [cTokens, new Set(targetTokens)];
          if (shorter.length >= 2 && shorter.every((tok) => longer.has(tok))) {
            return { ttdUrl: c.ttdUrl, matchedSource: c.source };
          }
        }
      }
    }
  }

  // 4. Fallback to student's assigned Wali Kelas only when no external/custom advisor name overrides it
  const shouldFallbackToWali =
    !targetName ||
    targetName.toLowerCase() === 'pembimbing pkl' ||
    (params.waliKelasNama &&
      extractCorePersonName(targetName) === extractCorePersonName(params.waliKelasNama));

  if (shouldFallbackToWali && params.waliKelasId) {
    const wali = teachers.find((t) => t.id === params.waliKelasId && String(t.ttdUrl || '').trim());
    if (wali?.ttdUrl) {
      return { ttdUrl: wali.ttdUrl.trim(), matchedSource: 'wali_kelas' };
    }
  }

  return { ttdUrl: '', matchedSource: '' };
}

