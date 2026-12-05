import type { ExamCardConfig, Student } from '../types/mda.ts';
import { normalizeClassName } from './grading.ts';

export const DEFAULT_EXAM_CARD_CLASS_ROOMS: Record<string, string> = {
  'MDA Senior': 'Ruang A',
  'MDA Junior': 'Ruang B',
  'MDA Putri': 'Ruang C',
};

export const DEFAULT_EXAM_CARD_CONFIG: ExamCardConfig = {
  titleLine1: '',
  titleLine2: 'Muslim Digital Academy · Pesantren Darul Fithrah',
  cityDate: 'Sukoharjo, 5 Desember 2026',
  showStamp: false,
  showCbtPin: false,
  classRooms: { ...DEFAULT_EXAM_CARD_CLASS_ROOMS },
  studentRooms: {},
  studentExamNumbers: {},
};

export function buildDefaultExamCardTitle(
  tahunAkademik?: string | null,
  semester?: 'Gasal' | 'Genap' | string | null
): string {
  const cleanSem = (semester || '').trim() || 'Gasal';
  const cleanYear = (tahunAkademik || '').trim() || '2026/2027';
  return `Kartu Peserta UAS ${cleanSem} Tahun ${cleanYear}`;
}

export function normalizeExamCardConfig(
  raw: Partial<ExamCardConfig> | undefined | null,
  fallback?: ExamCardConfig
): ExamCardConfig {
  const baseClassRooms = fallback?.classRooms || DEFAULT_EXAM_CARD_CLASS_ROOMS;

  const cleanRecord = (obj: unknown): Record<string, string> => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const cleanKey = String(k || '').trim();
      const cleanVal = String(v ?? '').trim();
      if (cleanKey && cleanVal) {
        out[cleanKey] = cleanVal.slice(0, 120);
      }
    }
    return out;
  };

  const incomingClassRooms = cleanRecord(raw?.classRooms);
  return {
    titleLine1:
      typeof raw?.titleLine1 === 'string'
        ? raw.titleLine1.slice(0, 140)
        : fallback?.titleLine1 || '',
    titleLine2:
      typeof raw?.titleLine2 === 'string' && raw.titleLine2.trim()
        ? raw.titleLine2.slice(0, 160)
        : fallback?.titleLine2 || DEFAULT_EXAM_CARD_CONFIG.titleLine2,
    cityDate:
      typeof raw?.cityDate === 'string' && raw.cityDate.trim()
        ? raw.cityDate.slice(0, 100)
        : fallback?.cityDate || DEFAULT_EXAM_CARD_CONFIG.cityDate,
    showStamp:
      typeof raw?.showStamp === 'boolean'
        ? raw.showStamp
        : typeof raw?.showStamp === 'string'
          ? String(raw.showStamp).trim().toLowerCase() === 'true'
          : Boolean(fallback?.showStamp),
    showCbtPin:
      typeof raw?.showCbtPin === 'boolean'
        ? raw.showCbtPin
        : typeof raw?.showCbtPin === 'string'
          ? String(raw.showCbtPin).trim().toLowerCase() === 'true'
          : Boolean(fallback?.showCbtPin),
    classRooms:
      Object.keys(incomingClassRooms).length > 0
        ? { ...baseClassRooms, ...incomingClassRooms }
        : { ...baseClassRooms },
    studentRooms: cleanRecord(raw?.studentRooms),
    studentExamNumbers: cleanRecord(raw?.studentExamNumbers),
    ...(typeof raw?.updatedAt === 'string' && raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

export function resolveStudentExamNumber(
  student: Pick<Student, 'id' | 'nisnMda'>,
  config?: ExamCardConfig | null
): string {
  const custom = config?.studentExamNumbers?.[student.id];
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim();
  }
  return (student.nisnMda || '').trim() || student.id;
}

export function resolveClassExamRoom(
  className: string,
  config?: ExamCardConfig | null
): string {
  const normalized = normalizeClassName(className);
  const classRooms = config?.classRooms || DEFAULT_EXAM_CARD_CLASS_ROOMS;
  if (normalized && classRooms[normalized]) {
    return classRooms[normalized];
  }
  const lowerTarget = (normalized || className || '').trim().toLowerCase();
  for (const [key, val] of Object.entries(classRooms)) {
    if (key.trim().toLowerCase() === lowerTarget && val.trim()) {
      return val.trim();
    }
  }
  for (const [key, val] of Object.entries(DEFAULT_EXAM_CARD_CLASS_ROOMS)) {
    if (key.trim().toLowerCase() === lowerTarget) {
      return val;
    }
  }
  return 'Ruang A';
}

export function resolveStudentExamRoom(
  student: Pick<Student, 'id' | 'kelas'>,
  config?: ExamCardConfig | null
): string {
  const custom = config?.studentRooms?.[student.id];
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim();
  }
  return resolveClassExamRoom(student.kelas, config);
}
