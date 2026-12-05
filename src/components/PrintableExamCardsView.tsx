import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import type {
  BrandingTemplateConfig,
  ExamCardConfig,
  MdaDatabase,
  Student,
} from '../types/mda';
import {
  buildDefaultExamCardTitle,
  normalizeExamCardConfig,
  resolveClassExamRoom,
  resolveStudentExamNumber,
  resolveStudentExamRoom,
} from '../utils/examCard';
import {
  DEFAULT_CLASS_PRESETS,
  extractUniqueClasses,
  matchesClassFilter,
  normalizeClassName,
} from '../utils/grading';
import {
  compressSidangImageWebp,
  normalizeDisplayImageUrl,
} from '../utils/imageHelper';
import { resolveKepalaUnitName } from '../utils/officials';
import { getThemeStyles, mergeTemplateConfig } from '../utils/theme';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';
import { StudentAvatar } from './MdaLogo';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const CARDS_PER_PAGE = 8;
const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

type PrintTargetMode = 'all' | 'class' | 'selected';

interface PrintableExamCardsViewProps {
  db: MdaDatabase;
  selectedYear: string;
  selectedSemester: 'Gasal' | 'Genap';
  templateConfig?: BrandingTemplateConfig;
  isBusy?: boolean;
  onSaveExamCardConfig: (nextConfig: ExamCardConfig) => Promise<boolean>;
  onUpdateStudentPhotoDirect: (studentId: string, fotoUrl: string) => Promise<boolean>;
  onBack: () => void;
}

const ScaledA4Sheet: React.FC<{
  scale: number;
  pageNumber: number;
  totalPages: number;
  children: React.ReactNode;
}> = ({ scale, pageNumber, totalPages, children }) => (
  <div className="print:block">
    <div className="no-print flex items-center justify-center mb-2">
      <span className="inline-block px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 tabular-nums shadow-2xs">
        Halaman {pageNumber} dari {totalPages} (8 Kartu / A4)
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

const SilhouettePlaceholder: React.FC = () => (
  <svg
    viewBox="0 0 80 104"
    className="w-full h-full block bg-slate-200"
    aria-label="Foto Santri Belum Diunggah"
  >
    <rect width="80" height="104" fill="#E2E8F0" />
    <circle cx="40" cy="36" r="16" fill="#CBD5E1" />
    <path
      d="M12 96 C12 72, 24 58, 40 58 C56 58, 68 72, 68 96 Z"
      fill="#CBD5E1"
    />
  </svg>
);

async function waitForImagesInElement(el: HTMLElement): Promise<void> {
  const deadline = Date.now() + 2000;
  while (
    el.querySelector('img[data-enhancing="true"]') &&
    Date.now() < deadline
  ) {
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
        // Keep original src if proxy unavailable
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

export const PrintableExamCardsView: React.FC<PrintableExamCardsViewProps> = ({
  db,
  selectedYear,
  selectedSemester,
  templateConfig,
  isBusy = false,
  onSaveExamCardConfig,
  onUpdateStudentPhotoDirect,
  onBack,
}) => {
  const tpl = useMemo(
    () => mergeTemplateConfig(templateConfig || db.templateConfig, DEFAULT_TEMPLATE_CONFIG),
    [templateConfig, db.templateConfig]
  );
  const theme = getThemeStyles(tpl.accentTheme);

  const activePeriod = useMemo(
    () =>
      db.periods.find(
        (p) => p.tahunAkademik === selectedYear && p.semester === selectedSemester
      ) ||
      db.periods.find((p) => p.isActive) ||
      db.periods[0],
    [db.periods, selectedYear, selectedSemester]
  );

  const defaultTitleLine1 = useMemo(
    () =>
      buildDefaultExamCardTitle(
        activePeriod?.tahunAkademik || selectedYear,
        activePeriod?.semester || selectedSemester
      ),
    [activePeriod, selectedYear, selectedSemester]
  );

  const serverConfig = useMemo(
    () => normalizeExamCardConfig(tpl.examCardConfig, DEFAULT_TEMPLATE_CONFIG.examCardConfig),
    [tpl.examCardConfig]
  );

  const [draftConfig, setDraftConfig] = useState<ExamCardConfig>(() => ({
    ...serverConfig,
    titleLine1: serverConfig.titleLine1 || defaultTitleLine1,
  }));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveSuccessNote, setSaveSuccessNote] = useState<string | null>(null);
  const lastSavedSnapshotRef = useRef<string>(JSON.stringify(serverConfig));

  useEffect(() => {
    const serialized = JSON.stringify(serverConfig);
    if (!hasUnsavedChanges && serialized !== lastSavedSnapshotRef.current) {
      lastSavedSnapshotRef.current = serialized;
      setDraftConfig({
        ...serverConfig,
        titleLine1: serverConfig.titleLine1 || defaultTitleLine1,
      });
    }
  }, [serverConfig, defaultTitleLine1, hasUnsavedChanges]);

  // Auto-save draft changes gently after 1.3s of inactivity
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const timer = window.setTimeout(async () => {
      setSavingConfig(true);
      try {
        const normalized = normalizeExamCardConfig({
          ...draftConfig,
          updatedAt: new Date().toISOString(),
        });
        const ok = await onSaveExamCardConfig(normalized);
        if (ok) {
          lastSavedSnapshotRef.current = JSON.stringify(
            normalizeExamCardConfig(normalized)
          );
          setHasUnsavedChanges(false);
          setSaveSuccessNote('Tersimpan otomatis ke Google Sheets');
        }
      } finally {
        setSavingConfig(false);
      }
    }, 1300);
    return () => window.clearTimeout(timer);
  }, [draftConfig, hasUnsavedChanges, onSaveExamCardConfig]);

  const handleManualSave = async () => {
    setSavingConfig(true);
    setSaveSuccessNote(null);
    try {
      const normalized = normalizeExamCardConfig({
        ...draftConfig,
        updatedAt: new Date().toISOString(),
      });
      const ok = await onSaveExamCardConfig(normalized);
      if (ok) {
        lastSavedSnapshotRef.current = JSON.stringify(
          normalizeExamCardConfig(normalized)
        );
        setHasUnsavedChanges(false);
        setSaveSuccessNote('Pengaturan kartu ujian tersimpan ke Google Sheets.');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const updateDraft = (updater: (prev: ExamCardConfig) => ExamCardConfig) => {
    setSaveSuccessNote(null);
    setHasUnsavedChanges(true);
    setDraftConfig((prev) => updater(prev));
  };

  // Print target filtering
  const dynamicClasses = useMemo(
    () => extractUniqueClasses(db.students, db.teachers),
    [db.students, db.teachers]
  );
  const allClassNames = useMemo(() => {
    const set = new Set<string>(DEFAULT_CLASS_PRESETS);
    for (const c of dynamicClasses) {
      if (c.name) set.add(c.name);
    }
    return Array.from(set);
  }, [dynamicClasses]);

  const [targetMode, setTargetMode] = useState<PrintTargetMode>('all');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(
    () => dynamicClasses[0]?.name || 'MDA Junior'
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(() =>
    db.students.map((s) => s.id)
  );
  const [studentChecklistSearch, setStudentChecklistSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [showEditorTable, setShowEditorTable] = useState(true);
  const [uploadingStudentId, setUploadingStudentId] = useState<string | null>(null);

  // Viewport & PDF export state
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

  const autoScale = Math.min(1, Math.max(0.32, (viewportWidth - 28) / A4_WIDTH_PX));
  const activeScale = zoomMode === 'fit' ? autoScale : 1;

  const targetStudents = useMemo(() => {
    const activeFirst = [...db.students].filter((s) => s.statusAktif !== 'Alumni');
    const pool = activeFirst.length > 0 ? activeFirst : [...db.students];

    let filtered: Student[] = pool;
    if (targetMode === 'class') {
      filtered = pool.filter((s) => matchesClassFilter(s.kelas, selectedClassFilter));
    } else if (targetMode === 'selected') {
      const idSet = new Set(selectedStudentIds);
      filtered = pool.filter((s) => idSet.has(s.id));
    }
    return filtered;
  }, [db.students, targetMode, selectedClassFilter, selectedStudentIds]);

  const checklistStudents = useMemo(() => {
    const q = studentChecklistSearch.trim().toLowerCase();
    return db.students.filter((s) => {
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.nisnMda.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [db.students, studentChecklistSearch]);

  const tableFilteredStudents = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return targetStudents.filter((s) => {
      if (!q) return true;
      const num = resolveStudentExamNumber(s, draftConfig).toLowerCase();
      const room = resolveStudentExamRoom(s, draftConfig).toLowerCase();
      return (
        s.nama.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q) ||
        num.includes(q) ||
        room.includes(q)
      );
    });
  }, [targetStudents, tableSearch, draftConfig]);

  const cardPages = useMemo(() => {
    const chunks: Student[][] = [];
    for (let i = 0; i < targetStudents.length; i += CARDS_PER_PAGE) {
      chunks.push(targetStudents.slice(i, i + CARDS_PER_PAGE));
    }
    return chunks;
  }, [targetStudents]);

  const logoSrc =
    tpl.customLogoUrl && tpl.customLogoUrl.trim() !== ''
      ? normalizeDisplayImageUrl(tpl.customLogoUrl)
      : '/mda-logo-official.png';
  const kepalaUnitName = resolveKepalaUnitName(activePeriod?.kepalaUnitMda);
  const kepalaTtdUrl = normalizeDisplayImageUrl(activePeriod?.ttdKepalaUnitUrl);
  const stempelUrl = normalizeDisplayImageUrl(tpl.stempelUrl);

  const handleApplyClassRoomsToStudents = () => {
    updateDraft((prev) => {
      const nextStudentRooms = { ...prev.studentRooms };
      for (const s of db.students) {
        const clsRoom = resolveClassExamRoom(s.kelas, prev);
        nextStudentRooms[s.id] = clsRoom;
      }
      return {
        ...prev,
        studentRooms: nextStudentRooms,
      };
    });
  };

  const handleStudentPhotoChange = async (
    student: Student,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingStudentId(student.id);
    try {
      const compressed = await compressSidangImageWebp(file, {
        maxWidth: 320,
        maxChars: 12000,
      });
      if (compressed.dataUrl) {
        await onUpdateStudentPhotoDirect(student.id, compressed.dataUrl);
      }
    } finally {
      setUploadingStudentId(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (cardPages.length === 0) return;
    setExportError(null);
    setExportProgress('Menyiapkan lembar kartu ujian...');
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pages = pageRefs.current.filter((el): el is HTMLElement => Boolean(el));
      if (pages.length === 0) {
        throw new Error('Halaman kartu ujian tidak ditemukan untuk diekspor.');
      }

      for (let i = 0; i < pages.length; i++) {
        setExportProgress(`Membuat PDF Halaman ${i + 1}/${pages.length}...`);
        const pageEl = pages[i];
        await waitForImagesInElement(pageEl);
        const restoreExternalImages = await inlineExternalImagesForPdf(pageEl);

        const scaleContainer = pageEl.closest('.a4-scale-inner') as HTMLElement | null;
        const prevTransform = scaleContainer ? scaleContainer.style.transform : '';
        if (scaleContainer) {
          scaleContainer.style.transform = 'none';
          void pageEl.offsetWidth;
        }

        let pngDataUrl = '';
        try {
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
        pdf.addImage(pngDataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
      }

      const targetSuffix =
        targetMode === 'class'
          ? selectedClassFilter.replace(/\s+/g, '_')
          : targetMode === 'selected'
            ? `${targetStudents.length}_Santri`
            : 'Semua_Santri';
      const sem = (activePeriod?.semester || selectedSemester || 'Gasal').replace(/\s+/g, '_');
      const yr = (activePeriod?.tahunAkademik || selectedYear || '2026-2027').replace(/\//g, '-');
      pdf.save(`Kartu-Ujian-MDA-${sem}-${yr}-${targetSuffix}.pdf`);
    } catch (err: any) {
      setExportError(
        err?.message ||
          'Gagal membuat PDF otomatis. Gunakan tombol "Cetak" lalu pilih Save as PDF.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Action Bar (.no-print) */}
      <div className="no-print sticky top-0 z-30 bg-white border-b border-emerald-200/80 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <div className="min-w-0">
            <div className="font-display font-bold text-slate-900 text-sm sm:text-base truncate">
              Cetak Kartu Peserta Ujian MDA
            </div>
            <div className="text-xs text-slate-500 tabular-nums truncate">
              {targetStudents.length} santri terpilih · {cardPages.length} lembar A4 (8 kartu/hal)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <div className="hidden md:flex items-center text-xs font-medium text-slate-500 mr-1">
            {savingConfig || isBusy ? (
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menyimpan ke Sheets...</span>
              </span>
            ) : hasUnsavedChanges ? (
              <span className="text-amber-700">Perubahan siap disimpan...</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{saveSuccessNote || 'Tersinkron Sheets'}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleManualSave()}
            disabled={savingConfig || isBusy}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-[#E8FAF3] hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-semibold disabled:opacity-50"
          >
            {savingConfig ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            <span>Simpan Pengaturan</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomMode((z) => (z === 'fit' ? 'actual' : 'fit'))}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 sm:hidden"
          >
            {zoomMode === 'fit' ? (
              <>
                <Maximize2 className="w-4 h-4" />
                <span>Zoom 100%</span>
              </>
            ) : (
              <>
                <Minimize2 className="w-4 h-4" />
                <span>Pas Layar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={cardPages.length === 0 || Boolean(exportProgress)}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={cardPages.length === 0 || Boolean(exportProgress)}
            className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-60 whitespace-nowrap"
            style={{ background: theme.bannerGradient }}
          >
            {exportProgress ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{exportProgress}</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Unduh PDF A4</span>
              </>
            )}
          </button>
        </div>
      </div>

      {exportError && (
        <div className="no-print max-w-7xl w-full mx-auto px-4 pt-3">
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
            {exportError}
          </div>
        </div>
      )}

      {/* Configuration & Inline Student Editor Panel (.no-print) */}
      <div className="no-print max-w-7xl w-full mx-auto px-3 sm:px-6 pt-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Card 1: Pilihan Cetak & Atur Ruang Per Kelas */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Users className="w-4 h-4 text-emerald-700 shrink-0" />
              <h2 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                Pilihan Santri &amp; Pembagian Ruang Ujian
              </h2>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Target Cetak Kartu Ujian
                </label>
                <select
                  value={targetMode}
                  onChange={(e) => setTargetMode(e.target.value as PrintTargetMode)}
                  className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-medium border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="all">Semua Santri ({db.students.length} santri)</option>
                  <option value="class">Per Kelas (MDA Junior / MDA Senior / MDA Putri)</option>
                  <option value="selected">Pilih Santri Tertentu (Checklist)</option>
                </select>
              </div>

              {targetMode === 'class' && (
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                    Pilih Kelas
                  </label>
                  <select
                    value={selectedClassFilter}
                    onChange={(e) => setSelectedClassFilter(e.target.value)}
                    className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-medium border border-emerald-200 rounded-xl bg-[#E8FAF3] text-emerald-950"
                  >
                    {allClassNames.map((cls) => {
                      const count = db.students.filter((s) =>
                        matchesClassFilter(s.kelas, cls)
                      ).length;
                      return (
                        <option key={cls} value={cls}>
                          {cls} ({count} santri)
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {targetMode === 'selected' && (
                <div className="border border-emerald-200 rounded-xl p-3 bg-[#F6FBF9] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentChecklistSearch}
                        onChange={(e) => setStudentChecklistSearch(e.target.value)}
                        placeholder="Cari santri untuk dicentang..."
                        className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds(db.students.map((s) => s.id))}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentIds([])}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg">
                    {checklistStudents.map((s) => {
                      const checked = selectedStudentIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs sm:text-sm cursor-pointer hover:bg-emerald-50/60"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedStudentIds((prev) =>
                                  prev.includes(s.id) ? prev : [...prev, s.id]
                                );
                              } else {
                                setSelectedStudentIds((prev) =>
                                  prev.filter((id) => id !== s.id)
                                );
                              }
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                          />
                          <span className="font-semibold text-slate-900 truncate flex-1">
                            {s.nama}
                          </span>
                          <span className="text-xs text-slate-500 shrink-0">{s.kelas}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Bulk Action: Atur Ruang Per Kelas */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs sm:text-sm font-bold text-slate-800">
                    Atur Ruang Ujian Per Kelas
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyClassRoomsToStudents}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E2228] hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#1DF27A]" />
                    <span>Terapkan ke Semua Santri</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {allClassNames.map((cls) => {
                    const currentRoom = resolveClassExamRoom(cls, draftConfig);
                    return (
                      <div key={cls} className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-600 truncate">
                          {cls}
                        </label>
                        <input
                          type="text"
                          value={draftConfig.classRooms[cls] ?? currentRoom}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateDraft((prev) => ({
                              ...prev,
                              classRooms: {
                                ...prev.classRooms,
                                [cls]: val,
                              },
                            }));
                          }}
                          placeholder="Ruang A"
                          className="w-full h-10 px-3 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Santri otomatis mengikuti ruang kelasnya, atau Anda bisa mengubah ruang per santri langsung di tabel di bawah.
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Pengaturan Header & Pengesahan Kartu */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Settings2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <h2 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                Header Kop &amp; Pengesahan Kartu Ujian
              </h2>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Baris 1 (Editable)
                </label>
                <input
                  type="text"
                  value={draftConfig.titleLine1}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, titleLine1: e.target.value }))
                  }
                  placeholder={defaultTitleLine1}
                  className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Baris 2 / Lembaga (Editable)
                </label>
                <input
                  type="text"
                  value={draftConfig.titleLine2}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, titleLine2: e.target.value }))
                  }
                  placeholder="Muslim Digital Academy · Pesantren Darul Fithrah"
                  className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Kota &amp; Tanggal Disahkan (Editable)
                </label>
                <input
                  type="text"
                  value={draftConfig.cityDate}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, cityDate: e.target.value }))
                  }
                  placeholder="Sukoharjo, 5 Desember 2026"
                  className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              {/* Integrated Official Preview from Rapor MDA */}
              <div className="p-3 rounded-xl bg-[#E8FAF3] border border-emerald-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-10 rounded-lg bg-white border border-emerald-200 p-1 flex items-center justify-center shrink-0">
                    <img
                      src={logoSrc}
                      alt="Kop Logo MDA"
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Pengesahan: Kepala Unit MDA</span>
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {kepalaUnitName}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {kepalaTtdUrl ? (
                    <img
                      src={kepalaTtdUrl}
                      alt="TTD Kepala Unit"
                      className="h-9 w-auto object-contain ml-auto"
                    />
                  ) : (
                    <span className="text-xs text-amber-700 font-medium">
                      TTD belum diunggah
                    </span>
                  )}
                </div>
              </div>

              {/* Optional Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:bg-emerald-50/40">
                  <input
                    type="checkbox"
                    checked={Boolean(draftConfig.showStamp)}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, showStamp: e.target.checked }))
                    }
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-slate-800">
                      Tampilkan Stempel MDA
                    </div>
                    <div className="text-xs text-slate-500">
                      {stempelUrl
                        ? 'Stempel resmi tampil rapi di area TTD.'
                        : 'Unggah stempel di Tampilan & Template.'}
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:bg-emerald-50/40">
                  <input
                    type="checkbox"
                    checked={Boolean(draftConfig.showCbtPin)}
                    onChange={(e) =>
                      updateDraft((prev) => ({ ...prev, showCbtPin: e.target.checked }))
                    }
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-slate-800">
                      Tampilkan PIN Akses CBT
                    </div>
                    <div className="text-xs text-slate-500">
                      Cetak PIN pribadi santri di kartu ujian.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Inline Student Table Editor */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                Edit Nomor Peserta, Ruang Ujian &amp; Foto Santri ({targetStudents.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload foto dikompres otomatis ≤ 12.000 karakter (WebP/JPEG) dan langsung tersimpan ke Google Sheets.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Cari nama / nomor / ruang..."
                  className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowEditorTable((v) => !v)}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
              >
                {showEditorTable ? 'Sembunyikan Tabel' : 'Tampilkan Tabel'}
              </button>
            </div>
          </div>

          {showEditorTable && (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-10 text-center">No</th>
                    <th className="py-2.5 px-3 font-semibold w-32">Foto Santri</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[165px]">No. Peserta</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[180px]">Nama &amp; Kelas</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[140px]">Ruang Ujian</th>
                    <th className="py-2.5 px-3 font-semibold w-28">PIN CBT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableFilteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Tidak ada santri yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    tableFilteredStudents.map((s, idx) => {
                      const examNum = resolveStudentExamNumber(s, draftConfig);
                      const roomVal = resolveStudentExamRoom(s, draftConfig);
                      const isUploading = uploadingStudentId === s.id;
                      return (
                        <tr key={s.id} className="hover:bg-emerald-50/30">
                          <td className="py-2 px-3 text-center font-mono text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2">
                              <StudentAvatar
                                name={s.nama}
                                fotoUrl={s.fotoUrl}
                                className="w-9 h-11 text-xs shrink-0"
                              />
                              <label className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-[#E8FAF3] hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer whitespace-nowrap">
                                {isUploading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>{s.fotoUrl ? 'Ganti' : 'Foto'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={isUploading}
                                  onChange={(e) => void handleStudentPhotoChange(s, e)}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={draftConfig.studentExamNumbers[s.id] ?? examNum}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateDraft((prev) => ({
                                  ...prev,
                                  studentExamNumbers: {
                                    ...prev.studentExamNumbers,
                                    [s.id]: val,
                                  },
                                }));
                              }}
                              placeholder={s.nisnMda || s.id}
                              className="w-full h-9 px-2.5 text-xs sm:text-sm font-mono font-semibold border border-slate-200 rounded-lg bg-white"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-slate-900 leading-snug">
                              {s.nama}
                            </div>
                            <div className="text-xs text-slate-500">{s.kelas}</div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={draftConfig.studentRooms[s.id] ?? roomVal}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateDraft((prev) => ({
                                  ...prev,
                                  studentRooms: {
                                    ...prev.studentRooms,
                                    [s.id]: val,
                                  },
                                }));
                              }}
                              placeholder={resolveClassExamRoom(s.kelas, draftConfig)}
                              className="w-full h-9 px-2.5 text-xs sm:text-sm font-semibold border border-slate-200 rounded-lg bg-white"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono text-xs font-bold text-emerald-800">
                            {s.accessPin || '—'}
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
      </div>

      {/* Printable A4 Portrait Pages (8 Cards / Page) */}
      <div className="print-only-wrapper py-6 px-2 sm:px-6 space-y-6 print:p-0 print:space-y-0">
        {cardPages.length === 0 ? (
          <div className="no-print max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
            Pilih minimal satu santri di panel atas untuk menampilkan pratinjau kartu ujian.
          </div>
        ) : (
          cardPages.map((pageStudents, pageIdx) => (
            <ScaledA4Sheet
              key={`exam-page-${pageIdx}`}
              scale={activeScale}
              pageNumber={pageIdx + 1}
              totalPages={cardPages.length}
            >
              <section
                ref={(el) => {
                  pageRefs.current[pageIdx] = el;
                }}
                className="rapor-a4-page rapor-document-arial w-[210mm] h-[297mm] bg-white text-slate-950 overflow-hidden shrink-0 box-border"
                style={{
                  padding: '20px 22px',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <div className="grid grid-cols-2 gap-x-[12px] gap-y-[10px]">
                  {pageStudents.map((student) => {
                    const examNumber = resolveStudentExamNumber(student, draftConfig);
                    const examRoom = resolveStudentExamRoom(student, draftConfig);
                    const normalizedKelas = normalizeClassName(student.kelas) || student.kelas;
                    const photoUrl = normalizeDisplayImageUrl(student.fotoUrl);
                    const effectiveTitle1 =
                      draftConfig.titleLine1.trim() || defaultTitleLine1;
                    const effectiveTitle2 =
                      draftConfig.titleLine2.trim() ||
                      'Muslim Digital Academy · Pesantren Darul Fithrah';
                    const effectiveCityDate =
                      draftConfig.cityDate.trim() || 'Sukoharjo, 5 Desember 2026';
                    const showPin = Boolean(draftConfig.showCbtPin);
                    const showStamp = Boolean(draftConfig.showStamp && stempelUrl);

                    return (
                      <article
                        key={student.id}
                        className="border-[1.5px] border-slate-950 bg-white flex flex-col box-border overflow-hidden"
                        style={{ height: '263px' }}
                      >
                        {/* Top Kop Header */}
                        <div className="h-[50px] shrink-0 grid grid-cols-[88px_1fr] border-b-[1.5px] border-slate-950">
                          <div className="border-r-[1.5px] border-slate-950 px-1.5 py-1 flex items-center justify-center bg-white overflow-hidden">
                            <img
                              src={logoSrc}
                              alt="Logo MDA"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.src.endsWith('/mda-logo-official.png')) {
                                  img.src = '/mda-logo-official.png';
                                }
                              }}
                              className="max-h-[38px] max-w-[76px] w-auto object-contain"
                            />
                          </div>
                          <div className="px-2 py-1 flex flex-col items-center justify-center text-center leading-tight min-w-0">
                            <div className="font-bold text-[11px] text-slate-950 leading-[1.2] line-clamp-2 w-full">
                              {effectiveTitle1}
                            </div>
                            <div className="font-semibold text-[10px] text-slate-800 leading-[1.2] mt-0.5 line-clamp-2 w-full">
                              {effectiveTitle2}
                            </div>
                          </div>
                        </div>

                        {/* Card Body */}
                        <div className="flex-1 min-h-0 px-2.5 pt-2 pb-2 flex flex-col justify-between">
                          {/* Aligned Colon Metadata Block */}
                          <div className="text-[10.5px] leading-[1.35] text-slate-950 space-y-[1px]">
                            <div className="grid grid-cols-[72px_8px_1fr] items-baseline">
                              <span className="font-medium">No. Peserta</span>
                              <span>:</span>
                              <span className="font-bold tabular-nums truncate">
                                {examNumber}
                              </span>
                            </div>
                            <div className="grid grid-cols-[72px_8px_1fr] items-baseline">
                              <span className="font-medium">Nama</span>
                              <span>:</span>
                              <span className="font-bold truncate">{student.nama}</span>
                            </div>
                            <div className="grid grid-cols-[72px_8px_1fr] items-baseline">
                              <span className="font-medium">Kelas</span>
                              <span>:</span>
                              <span className="truncate">{normalizedKelas}</span>
                            </div>
                            <div className="grid grid-cols-[72px_8px_1fr] items-baseline">
                              <span className="font-medium">Ruang Ujian</span>
                              <span>:</span>
                              <span className="font-semibold truncate">{examRoom}</span>
                            </div>
                            {showPin && (
                              <div className="grid grid-cols-[72px_8px_1fr] items-baseline">
                                <span className="font-medium">PIN CBT</span>
                                <span>:</span>
                                <span className="font-bold tabular-nums tracking-wide text-slate-950 truncate">
                                  {student.accessPin || '-'}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Bottom Section: Photo Box + Pengesahan Kepala Unit MDA */}
                          <div className="flex items-end justify-between gap-2.5 pt-1">
                            {/* Photo Frame (3:4 Portrait) */}
                            <div
                              className="w-[74px] border-[1.5px] border-slate-950 bg-slate-100 shrink-0 overflow-hidden flex items-center justify-center"
                              style={{ height: showPin ? '88px' : '98px' }}
                            >
                              {photoUrl ? (
                                <img
                                  src={photoUrl}
                                  alt={student.nama}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover object-top"
                                />
                              ) : (
                                <SilhouettePlaceholder />
                              )}
                            </div>

                            {/* Pengesahan Column (Dedicated Centered TTD Box — Zero Overlap) */}
                            <div className="flex-1 min-w-0 flex flex-col items-center text-center leading-tight pb-0.5">
                              <div className="text-[9.5px] text-slate-900 truncate max-w-full">
                                {effectiveCityDate}
                              </div>
                              <div className="text-[9.5px] font-semibold text-slate-950 mt-0.5">
                                Kepala Unit MDA
                              </div>

                              {/* Bounded Middle Signature + Optional Stamp Container */}
                              <div
                                className="relative w-full flex items-center justify-center overflow-hidden my-0.5"
                                style={{ height: showPin ? '40px' : '46px' }}
                              >
                                {showStamp && (
                                  <EnhancedSignatureImage
                                    src={stempelUrl}
                                    alt="Stempel MDA"
                                    mode="stamp"
                                    maxWidth={160}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 w-[40px] h-[40px] object-contain pointer-events-none mix-blend-multiply opacity-85 z-20"
                                  />
                                )}
                                {kepalaTtdUrl && (
                                  <EnhancedSignatureImage
                                    src={kepalaTtdUrl}
                                    alt="TTD Kepala Unit MDA"
                                    mode="signature"
                                    className="relative z-10 max-h-[38px] max-w-[126px] w-auto object-contain"
                                  />
                                )}
                              </div>

                              <div className="text-[9.5px] font-bold text-slate-950 underline underline-offset-2 truncate max-w-full">
                                {kepalaUnitName}
                              </div>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            </ScaledA4Sheet>
          ))
        )}
      </div>
    </div>
  );
};
