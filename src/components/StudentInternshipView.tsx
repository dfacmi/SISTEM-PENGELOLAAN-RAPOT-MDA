import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpenCheck,
  Briefcase,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  PenLine,
  PlayCircle,
  Printer,
  Save,
  Target,
  Trash2,
  Video,
  Wallet,
  X,
  ZoomIn,
} from 'lucide-react';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import {
  BrandingTemplateConfig,
  InternDailyLog,
  InternHourlyBlocks,
  InternProfile,
  InternTrackerGroup,
  MdaDatabase,
} from '../types/mda';
import { formatRupiah } from '../utils/grading';
import {
  compressSidangImageWebp,
  normalizeDisplayImageUrl,
  shrinkImageDataUrlWebp,
} from '../utils/imageHelper';
import {
  computeInternTrackerStats,
  computeStudentDivisionCompetence,
  computeTilawahProgress,
  EMPTY_HOURLY_BLOCKS,
  formatMagangPeriodRange,
  formatTanggalIndonesia,
  formatTanggalShort,
  getStudentPlacement,
  getTodayIsoDateLocal,
  getTrackerGroupLabel,
  INTERN_HOURLY_BLOCK_DEFS,
  normalizeExternalMediaUrl,
  resolveInternHalamanPerJuz,
  resolveInternProgramConfig,
  resolveInternTrackerItems,
  resolveLogTilawahHalaman,
  resolveStudentDailySchedule,
  resolveStudentRelevantDivisions,
} from '../utils/internship';
import { mergeTemplateConfig } from '../utils/theme';
import { DigitalSignatureField } from './DigitalSignatureField';
import { MagangPeriodPicker } from './MagangPeriodPicker';
import { MutabaahMatrixTable } from './MutabaahMatrixTable';
import { TilawahDonutChart } from './TilawahDonutChart';

interface StudentInternshipViewProps {
  db: MdaDatabase;
  studentId: string;
  templateConfig?: BrandingTemplateConfig;
  isBusy?: boolean;
  onSaveInternProfile: (profile: InternProfile) => Promise<boolean> | boolean;
  onSaveDailyLog: (log: InternDailyLog) => Promise<boolean> | boolean;
  onSaveInternSignature?: (ttdUrl: string) => Promise<boolean> | boolean;
  onOpenPrintInternReport: (studentId: string) => void;
}

type StudentInternTab = 'profil' | 'rekap' | 'isi';

const GROUP_ORDER: InternTrackerGroup[] = ['sholat', 'tilawah', 'kebersihan', 'lainnya'];

export const StudentInternshipView: React.FC<StudentInternshipViewProps> = ({
  db,
  studentId,
  templateConfig,
  isBusy = false,
  onSaveInternProfile,
  onSaveDailyLog,
  onSaveInternSignature,
  onOpenPrintInternReport,
}) => {
  const tpl = useMemo(
    () => mergeTemplateConfig(templateConfig || db.templateConfig, DEFAULT_TEMPLATE_CONFIG),
    [templateConfig, db.templateConfig]
  );
  const trackerItems = useMemo(() => resolveInternTrackerItems(tpl), [tpl]);
  const programConfig = useMemo(() => resolveInternProgramConfig(tpl), [tpl]);
  const halamanPerJuz = useMemo(() => resolveInternHalamanPerJuz(tpl), [tpl]);

  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) || db.students[0],
    [db.students, studentId]
  );

  const existingProfile = useMemo(
    () => (db.internProfiles || []).find((p) => p.studentId === student?.id),
    [db.internProfiles, student?.id]
  );

  const studentLogs = useMemo(
    () =>
      (db.internDailyLogs || [])
        .filter((l) => l.studentId === student?.id)
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
    [db.internDailyLogs, student?.id]
  );

  const isProfileComplete = Boolean(
    existingProfile?.tempatMagang?.trim() &&
      ((existingProfile?.mulaiTanggal && existingProfile?.selesaiTanggal) ||
        existingProfile?.waktuMagang?.trim())
  );

  const [activeTab, setActiveTab] = useState<StudentInternTab>(() =>
    existingProfile?.tempatMagang?.trim() ? 'isi' : 'profil'
  );

  // Tab 1: Profil Tempat Magang state
  const [tempatMagang, setTempatMagang] = useState('');
  const [mulaiTanggal, setMulaiTanggal] = useState('');
  const [selesaiTanggal, setSelesaiTanggal] = useState('');
  const [jamKerjaHarian, setJamKerjaHarian] = useState('');
  const [kompetensiMagang, setKompetensiMagang] = useState('');
  const [incomeInput, setIncomeInput] = useState('0');
  const [pembimbingNama, setPembimbingNama] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSignature, setSavingSignature] = useState(false);

  useEffect(() => {
    setTempatMagang(existingProfile?.tempatMagang || '');
    setMulaiTanggal(existingProfile?.mulaiTanggal || '');
    setSelesaiTanggal(existingProfile?.selesaiTanggal || '');
    setJamKerjaHarian(existingProfile?.jamKerjaHarian || '');
    setKompetensiMagang(existingProfile?.kompetensiMagang || '');
    setIncomeInput(String(existingProfile?.incomeMagangRp ?? 0));
    setPembimbingNama(existingProfile?.pembimbingNama || '');
    setProfileError(null);
  }, [existingProfile, student?.id]);

  const studentPlacement = useMemo(
    () => getStudentPlacement(programConfig, student?.id),
    [programConfig, student?.id]
  );

  const relevantDivsInfo = useMemo(
    () =>
      resolveStudentRelevantDivisions(
        programConfig,
        student?.id,
        studentLogs,
        existingProfile,
        student?.kelas
      ),
    [programConfig, student?.id, student?.kelas, studentLogs, existingProfile]
  );

  const relevantScheduleSlots = useMemo(
    () => resolveStudentDailySchedule(programConfig, student?.kelas),
    [programConfig, student?.kelas]
  );

  // Collapsible Program Guide state (collapsed by default on mobile & desktop)
  const [isProgramGuideOpen, setIsProgramGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'jadwal' | 'divisi'>('jadwal');
  const [activeGuideDivisionId, setActiveGuideDivisionId] = useState<string>(
    () => relevantDivsInfo.divisions[0]?.id || (programConfig.divisions || [])[0]?.id || ''
  );

  useEffect(() => {
    if (
      relevantDivsInfo.divisions.length > 0 &&
      !relevantDivsInfo.divisions.some((d) => d.id === activeGuideDivisionId)
    ) {
      setActiveGuideDivisionId(relevantDivsInfo.divisions[0].id);
    }
  }, [relevantDivsInfo.divisions, activeGuideDivisionId]);

  // Tab 3: Isi Hari Ini state
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIsoDateLocal());
  const [trackerResults, setTrackerResults] = useState<Record<string, 'yes' | 'no'>>({});
  const [tilawahHalamanInput, setTilawahHalamanInput] = useState('');
  const [hourlyBlocks, setHourlyBlocks] = useState<InternHourlyBlocks>({ ...EMPTY_HOURLY_BLOCKS });
  const [kejadianPenting, setKejadianPenting] = useState('');
  const [fotoUrls, setFotoUrls] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState('');
  const [selectedDivisionId, setSelectedDivisionId] = useState('');
  const [completedSubbabIds, setCompletedSubbabIds] = useState<string[]>([]);
  const [completedScheduleIds, setCompletedScheduleIds] = useState<string[]>([]);
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savingLog, setSavingLog] = useState(false);

  const logForSelectedDate = useMemo(
    () => studentLogs.find((l) => l.tanggal === selectedDate),
    [studentLogs, selectedDate]
  );

  useEffect(() => {
    setValidationError(null);
    setPhotoError(null);
    if (logForSelectedDate) {
      setTrackerResults({ ...(logForSelectedDate.trackerResults || {}) });
      const resolvedHal = resolveLogTilawahHalaman(logForSelectedDate);
      setTilawahHalamanInput(resolvedHal > 0 ? String(resolvedHal) : '');
      setHourlyBlocks({
        ...EMPTY_HOURLY_BLOCKS,
        ...(logForSelectedDate.hourlyBlocks || {}),
      });
      setKejadianPenting(logForSelectedDate.kejadianPenting || '');
      setFotoUrls(
        Array.isArray(logForSelectedDate.fotoUrls)
          ? logForSelectedDate.fotoUrls.filter(Boolean).slice(0, 2)
          : []
      );
      setVideoUrl(logForSelectedDate.videoUrl || '');
      setSelectedDivisionId(logForSelectedDate.divisionId || '');
      setCompletedSubbabIds(
        Array.isArray(logForSelectedDate.completedSubbabIds)
          ? logForSelectedDate.completedSubbabIds.filter(Boolean)
          : []
      );
      setCompletedScheduleIds(
        Array.isArray(logForSelectedDate.completedScheduleIds)
          ? logForSelectedDate.completedScheduleIds.filter(Boolean)
          : []
      );
    } else {
      setTrackerResults({});
      setTilawahHalamanInput('');
      setHourlyBlocks({ ...EMPTY_HOURLY_BLOCKS });
      setKejadianPenting('');
      setFotoUrls([]);
      setVideoUrl('');
      setSelectedDivisionId(relevantDivsInfo.placedDivisions[0]?.id || '');
      setCompletedSubbabIds([]);
      setCompletedScheduleIds([]);
    }
  }, [logForSelectedDate, selectedDate, student?.id, relevantDivsInfo.placedDivisions]);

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
        relevantDivsInfo.divisions.map((d) => d.id)
      ),
    [studentLogs, programConfig, relevantDivsInfo.divisions]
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

  const formattedMagangPeriod = useMemo(
    () =>
      formatMagangPeriodRange(
        existingProfile?.mulaiTanggal,
        existingProfile?.selesaiTanggal,
        existingProfile?.jamKerjaHarian,
        existingProfile?.waktuMagang
      ),
    [
      existingProfile?.mulaiTanggal,
      existingProfile?.selesaiTanggal,
      existingProfile?.jamKerjaHarian,
      existingProfile?.waktuMagang,
    ]
  );

  const groupedTrackerItems = useMemo(() => {
    return GROUP_ORDER.map((group) => ({
      group,
      title: getTrackerGroupLabel(group),
      items: trackerItems.filter((it) => it.group === group),
    })).filter((g) => g.items.length > 0);
  }, [trackerItems]);

  const answeredCount = useMemo(
    () =>
      trackerItems.filter(
        (it) => trackerResults[it.id] === 'yes' || trackerResults[it.id] === 'no'
      ).length,
    [trackerItems, trackerResults]
  );

  const missingTrackerLabels = useMemo(
    () =>
      trackerItems
        .filter((it) => trackerResults[it.id] !== 'yes' && trackerResults[it.id] !== 'no')
        .map((it) => it.label),
    [trackerItems, trackerResults]
  );

  if (!student) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-600">
        Data santri tidak ditemukan.
      </div>
    );
  }

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (!tempatMagang.trim()) {
      setProfileError('Isi Nama Tempat Magang terlebih dahulu.');
      return;
    }
    setSavingProfile(true);
    try {
      const parsedIncome = Math.max(
        0,
        Number(String(incomeInput).replace(/[^\d]/g, '')) || 0
      );
      const formattedWaktu = formatMagangPeriodRange(
        mulaiTanggal,
        selesaiTanggal,
        jamKerjaHarian,
        existingProfile?.waktuMagang
      );
      await onSaveInternProfile({
        id: student.id,
        studentId: student.id,
        tempatMagang: tempatMagang.trim(),
        waktuMagang: formattedWaktu,
        mulaiTanggal,
        selesaiTanggal,
        jamKerjaHarian: jamKerjaHarian.trim(),
        kompetensiMagang: kompetensiMagang.trim(),
        incomeMagangRp: parsedIncome,
        pembimbingNama: pembimbingNama.trim(),
        santriTtdUrl: existingProfile?.santriTtdUrl,
        pembimbingTtdUrl: existingProfile?.pembimbingTtdUrl,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitDailyLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      setValidationError('Pilih tanggal jurnal yang valid.');
      return;
    }

    if (missingTrackerLabels.length > 0) {
      setValidationError(
        `Semua item Tracker Ibadah & Amal wajib dipilih (✓ atau ✗) sebelum menyimpan. Belum dipilih: ${missingTrackerLabels.join(', ')}.`
      );
      return;
    }

    const hasAnyJournalText = INTERN_HOURLY_BLOCK_DEFS.some(
      (def) => (hourlyBlocks[def.key] || '').trim().length > 0
    );
    if (!hasAnyJournalText) {
      setValidationError(
        'Isi minimal satu blok jam aktivitas harian (misal 08.00 – 12.00) sebelum menyimpan jurnal.'
      );
      return;
    }

    const sanitizedResults: Record<string, 'yes' | 'no'> = {};
    for (const item of trackerItems) {
      const val = trackerResults[item.id];
      if (val === 'yes' || val === 'no') {
        sanitizedResults[item.id] = val;
      }
    }

    const parsedHalaman = Number(String(tilawahHalamanInput).replace(',', '.'));
    const tilawahHalaman =
      Number.isFinite(parsedHalaman) && parsedHalaman >= 0
        ? Math.min(2000, Math.round(parsedHalaman * 10) / 10)
        : 0;

    const cleanVideoUrl = normalizeExternalMediaUrl(videoUrl);
    const cleanedFotos = fotoUrls.filter(Boolean).slice(0, 2);
    const selectedDivision = programConfig.divisions.find((d) => d.id === selectedDivisionId);

    setSavingLog(true);
    try {
      await onSaveDailyLog({
        id: `${student.id}_${selectedDate}`,
        studentId: student.id,
        tanggal: selectedDate,
        trackerResults: sanitizedResults,
        tilawahHalaman,
        hourlyBlocks: {
          block_05_08: (hourlyBlocks.block_05_08 || '').trim(),
          block_08_12: (hourlyBlocks.block_08_12 || '').trim(),
          block_13_17: (hourlyBlocks.block_13_17 || '').trim(),
          block_18_21: (hourlyBlocks.block_18_21 || '').trim(),
          block_22_03: (hourlyBlocks.block_22_03 || '').trim(),
        },
        kejadianPenting: kejadianPenting.trim(),
        fotoUrls: cleanedFotos,
        videoUrl: cleanVideoUrl,
        divisionId: selectedDivisionId || '',
        divisionName: selectedDivision?.nama || logForSelectedDate?.divisionName || '',
        completedSubbabIds,
        completedScheduleIds,
        catatanPembimbing: logForSelectedDate?.catatanPembimbing || '',
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSavingLog(false);
    }
  };

  const handleUploadActivityPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPhotoError(null);
    const remainingSlots = Math.max(0, 2 - fotoUrls.length);
    if (remainingSlots <= 0) {
      setPhotoError('Maksimal 2 foto dokumentasi kegiatan per hari.');
      return;
    }
    const chosen = Array.from(files).slice(0, remainingSlots);
    const projectedTotal = fotoUrls.length + chosen.length;
    const perPhotoMaxChars = projectedTotal >= 2 ? 16000 : 30000;

    setUploadingFoto(true);
    try {
      const existingShrunk =
        projectedTotal >= 2
          ? await Promise.all(
              fotoUrls.map((u) => shrinkImageDataUrlWebp(u, 16000, 720))
            )
          : [...fotoUrls];

      const newlyCompressed: string[] = [];
      for (const file of chosen) {
        const compressed = await compressSidangImageWebp(file, {
          maxWidth: 720,
          maxChars: perPhotoMaxChars,
        });
        if (compressed.dataUrl) {
          newlyCompressed.push(compressed.dataUrl);
        }
      }

      setFotoUrls([...existingShrunk, ...newlyCompressed].slice(0, 2));
    } catch (err: any) {
      setPhotoError(err?.message || 'Gagal memproses foto kegiatan.');
    } finally {
      setUploadingFoto(false);
    }
  };

  const handleOpenDateInEditor = (isoDate: string) => {
    setSelectedDate(isoDate);
    setActiveTab('isi');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const tabs: Array<{
    id: StudentInternTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'profil', label: 'Profil Tempat Magang', icon: Briefcase },
    { id: 'rekap', label: 'Rekap & Matriks', icon: BarChart3 },
    { id: 'isi', label: 'Isi Hari Ini', icon: PenLine },
  ];

  return (
    <div
      className="space-y-4 max-w-full"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      {/* Compact Header Banner */}
      <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="min-w-0">
          <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
            Magang &amp; Jurnal Harian Santri
          </div>
          <h1 className="font-bold text-lg sm:text-2xl text-slate-900 mt-0.5 truncate">
            {student.nama}
          </h1>
          <div className="text-xs sm:text-sm text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span className="font-bold text-slate-800">{student.nisnMda}</span>
            <span>·</span>
            <span>{student.kelas}</span>
            {existingProfile?.tempatMagang && (
              <>
                <span>·</span>
                <span className="font-bold text-emerald-800">
                  {existingProfile.tempatMagang}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenPrintInternReport(student.id)}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-sm font-bold shrink-0 transition-colors"
        >
          <Printer className="w-4 h-4 text-[#1DF27A]" />
          <span>Unduh PDF / Cetak Laporan</span>
        </button>
      </div>

      {/* 3-Tab Navigation Switcher (Exact Order: Profil Tempat Magang | Rekap & Matriks | Isi Hari Ini) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 shadow-xs">
        <div className="grid grid-cols-3 gap-1.5">
          {tabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
                  isActive
                    ? 'bg-[#0E2228] text-[#1DF27A] shadow-sm'
                    : 'bg-slate-50 text-slate-600 hover:bg-emerald-50 hover:text-emerald-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 hidden min-[380px]:block" />
                <span className="truncate">
                  <span className="hidden sm:inline">{idx + 1}. </span>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Compact Panel: Jadwal Kerja Harian & Panduan Divisi/Target PKL */}
      <div className="bg-white border border-emerald-200 rounded-2xl overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setIsProgramGuideOpen((prev) => !prev)}
          className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left bg-[#E8FAF3]/65 hover:bg-[#E8FAF3] transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpenCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-emerald-950 truncate">
                Jadwal Kerja Harian &amp; Panduan Divisi/Target PKL
              </div>
              <div className="text-xs text-emerald-800 truncate">
                {relevantScheduleSlots.length} slot kerja harian ·{' '}
                {relevantDivsInfo.divisions.length} divisi{' '}
                {relevantDivsInfo.isExplicitlyPlaced
                  ? relevantDivsInfo.placementSource === 'group' ||
                    relevantDivsInfo.placementSource === 'division_group'
                    ? `kelompok ${student?.kelas || 'Anda'}`
                    : 'penempatan Anda'
                  : 'PKL'}{' '}
                · {competenceSummary.totalSubbabs} subbab tugas
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-900 shrink-0">
            <span>{isProgramGuideOpen ? 'Tutup' : 'Buka Panduan'}</span>
            {isProgramGuideOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {isProgramGuideOpen && (
          <div className="p-4 sm:p-5 space-y-4 border-t border-emerald-200/70">
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl max-w-md">
              <button
                type="button"
                onClick={() => setGuideTab('jadwal')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                  guideTab === 'jadwal'
                    ? 'bg-[#0E2228] text-[#1DF27A]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Jadwal Kerja Harian
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('divisi')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                  guideTab === 'divisi'
                    ? 'bg-[#0E2228] text-[#1DF27A]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Divisi, Subbab &amp; Target
              </button>
            </div>

            {guideTab === 'jadwal' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {relevantScheduleSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-2.5"
                  >
                    <span className="px-2 py-1 rounded-lg bg-[#0E2228] text-[#1DF27A] text-xs font-mono font-bold shrink-0 tabular-nums">
                      {slot.waktu}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">
                      {slot.kegiatan}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {relevantDivsInfo.divisions.map((div, dIdx) => {
                    const active =
                      (activeGuideDivisionId || relevantDivsInfo.divisions[0]?.id) === div.id;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => setActiveGuideDivisionId(div.id)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                          active
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50'
                        }`}
                      >
                        {dIdx + 1}. {div.nama}
                        {div.periodeLabel
                          ? ` (${div.periodeLabel})`
                          : div.durasiHari > 0
                            ? ` (${div.durasiHari} Hr)`
                            : ''}
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const activeDiv =
                    relevantDivsInfo.divisions.find((d) => d.id === activeGuideDivisionId) ||
                    relevantDivsInfo.divisions[0];
                  if (!activeDiv) return null;
                  const advisorNote = studentPlacement.divisionNotes?.[activeDiv.id];
                  return (
                    <div className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                        <div>
                          <div className="text-sm sm:text-base font-bold text-slate-900">
                            {activeDiv.nama}
                          </div>
                          {(activeDiv.durasiHari > 0 || activeDiv.periodeLabel) && (
                            <div className="text-xs text-slate-600 mt-0.5">
                              {activeDiv.durasiHari > 0 ? `Durasi: ${activeDiv.durasiHari} Hari` : ''}
                              {activeDiv.durasiHari > 0 && activeDiv.periodeLabel ? ' · ' : ''}
                              {activeDiv.periodeLabel || ''}
                            </div>
                          )}
                        </div>
                      </div>

                      {advisorNote && (
                        <div className="p-2.5 rounded-xl bg-[#E8FAF3] border border-emerald-300 text-xs text-emerald-950 leading-relaxed">
                          <span className="font-bold text-emerald-900">
                            Catatan / Kesimpulan Pembimbing:{' '}
                          </span>
                          {advisorNote}
                        </div>
                      )}
                      {activeDiv.pembagianTim && (
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 leading-relaxed">
                          <span className="font-bold text-slate-900">Pembagian Tim: </span>
                          {activeDiv.pembagianTim}
                        </div>
                      )}
                      {activeDiv.catatanSop && (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                          <span className="font-bold text-amber-900">SOP / K3: </span>
                          {activeDiv.catatanSop}
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                            Subbab &amp; Bagian Tugas ({activeDiv.subbabs.length})
                          </div>
                          <div className="space-y-1.5">
                            {activeDiv.subbabs.map((sb, idx) => (
                              <div
                                key={sb.id}
                                className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                              >
                                <div className="font-bold text-slate-900">
                                  {idx + 1}. {sb.nama}
                                </div>
                                {sb.tugasUtama && (
                                  <div className="text-slate-600 mt-0.5 leading-relaxed">
                                    {sb.tugasUtama}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-3">
                          {activeDiv.jadwalMateri.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
                                Jadwal Pembelajaran / Materi
                              </div>
                              <div className="space-y-1.5">
                                {activeDiv.jadwalMateri.map((jm) => (
                                  <div
                                    key={jm.id}
                                    className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                                  >
                                    <span className="font-bold text-emerald-800">
                                      {jm.periode}:{' '}
                                    </span>
                                    <span className="text-slate-700">{jm.materi}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {activeDiv.targetHasil.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-xs font-bold uppercase tracking-wide text-emerald-800 flex items-center gap-1">
                                <Target className="w-3.5 h-3.5" />
                                <span>Target Hasil PKL</span>
                              </div>
                              <ul className="p-3 rounded-xl bg-white border border-slate-200 space-y-1 text-xs text-slate-700 list-disc list-inside">
                                {activeDiv.targetHasil.map((t, i) => (
                                  <li key={`${activeDiv.id}-t-${i}`}>{t}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}
      </div>

      {activeTab !== 'profil' && onSaveInternSignature && !existingProfile?.santriTtdUrl && (
        <div className="p-3.5 rounded-2xl bg-[#E8FAF3]/80 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm">
          <div className="flex items-start gap-2.5 min-w-0">
            <PenLine className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-bold text-emerald-950">
                Tanda Tangan Digital Santri Belum Diisi
              </div>
              <div className="text-emerald-900 text-xs mt-0.5 leading-relaxed">
                Lengkapi tanda tangan digital agar tampil otomatis di Lembar Pengesahan PDF LPJ Magang Anda.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('profil')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shrink-0 self-start sm:self-auto whitespace-nowrap"
          >
            Isi TTD di Profil →
          </button>
        </div>
      )}

      {/* ================= TAB 1: PROFIL TEMPAT MAGANG ================= */}
      {activeTab === 'profil' && (
        <div className="space-y-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* Status Kelengkapan Profil */}
          {isProfileComplete ? (
            <div className="p-4 rounded-xl bg-[#E8FAF3] border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-emerald-950">Profil Magang Sudah Lengkap</div>
                  <div className="text-emerald-900 mt-0.5">
                    <span className="font-bold">{existingProfile?.tempatMagang}</span>
                    {formattedMagangPeriod ? ` · ${formattedMagangPeriod}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('isi')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shrink-0 self-start sm:self-auto"
              >
                Lanjut Isi Hari Ini →
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Profil Magang Belum Dilengkapi</div>
                <div className="text-amber-900 mt-0.5 leading-relaxed">
                  Lengkapi nama tempat mitra magang serta jadwal tanggal mulai dan selesai magang di bawah ini.
                </div>
              </div>
            </div>
          )}

          <div className="flex items-start gap-3 border-b border-slate-100 pb-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5 text-emerald-700" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base sm:text-lg text-slate-900">
                Profil Tempat &amp; Jadwal Magang
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
                Data ini otomatis tampil di kop identitas Laporan PDF Magang Anda.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitProfile} className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                    Tempat Magang / Mitra Industri <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={tempatMagang}
                    onChange={(e) => setTempatMagang(e.target.value)}
                    placeholder="Contoh: Studio Kreatif Nusantara / PT Digital Media"
                    className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                    Kompetensi Magang
                  </label>
                  <textarea
                    rows={3}
                    value={kompetensiMagang}
                    onChange={(e) => setKompetensiMagang(e.target.value)}
                    placeholder="Contoh: UI/UX Design, Video Editing, Konten Sosmed, Web Development"
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                      Income Saat Magang (Rupiah)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={incomeInput}
                      onChange={(e) => setIncomeInput(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="0"
                      className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm font-bold tabular-nums border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <div className="text-xs text-emerald-700 font-bold mt-1.5 tabular-nums">
                      Terbaca: {formatRupiah(Number(incomeInput || 0))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                      Nama Pembimbing Magang (Opsional)
                    </label>
                    <input
                      type="text"
                      value={pembimbingNama}
                      onChange={(e) => setPembimbingNama(e.target.value)}
                      placeholder="Contoh: Ust. Ahmad / Mentor Lapangan"
                      className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>
                </div>
              </div>

              <div>
                <MagangPeriodPicker
                  mulaiTanggal={mulaiTanggal}
                  selesaiTanggal={selesaiTanggal}
                  jamKerjaHarian={jamKerjaHarian}
                  legacyWaktuMagang={existingProfile?.waktuMagang}
                  onChangeMulai={setMulaiTanggal}
                  onChangeSelesai={setSelesaiTanggal}
                  onChangeJamKerja={setJamKerjaHarian}
                />
              </div>
            </div>

            {profileError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{profileError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={savingProfile || isBusy}
                className="w-full sm:w-auto min-h-[44px] py-2.5 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil Magang'}</span>
              </button>
            </div>
          </form>
        </section>

        {onSaveInternSignature && (
          <DigitalSignatureField
            title="Tanda Tangan Digital Santri (untuk LPJ PKL)"
            subtitle="Goreskan langsung di layar (HP/mouse) atau unggah foto/scan tanda tangan (PNG/JPG). Tersimpan aman di Google Sheets dan otomatis tampil di Lembar Pengesahan PDF LPJ Magang."
            value={existingProfile?.santriTtdUrl}
            saving={savingSignature || isBusy}
            maxChars={8000}
            onSaveSignature={async (dataUrl) => {
              setSavingSignature(true);
              try {
                return await onSaveInternSignature(dataUrl);
              } finally {
                setSavingSignature(false);
              }
            }}
          />
        )}
        </div>
      )}

      {/* ================= TAB 2: REKAP & MATRIKS ================= */}
      {activeTab === 'rekap' && (
        <div className="space-y-4">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">Total Hari Jurnal</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {stats.totalDays}
                <span className="text-xs sm:text-sm font-normal text-slate-500 ml-1">hari</span>
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-4">
              <div className="text-xs font-bold text-emerald-700">Sholat Berjamaah ✓</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-800 mt-1 tabular-nums">
                {stats.sholatPct}%
                <span className="text-xs sm:text-sm font-normal text-slate-500 ml-1.5">
                  ({stats.sholatYesTotal}/{stats.sholatAnsweredTotal})
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500">Amal &amp; Kebersihan ✓</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {stats.otherPct}%
                <span className="text-xs sm:text-sm font-normal text-slate-500 ml-1.5">
                  ({stats.otherYesTotal}/{stats.otherAnsweredTotal})
                </span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-emerald-700" />
                <span>Income Magang</span>
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-emerald-800 mt-1.5 tabular-nums truncate">
                {formatRupiah(existingProfile?.incomeMagangRp || 0)}
              </div>
            </div>
          </div>

          {/* Diagram Lingkaran SVG Capaian Tilawah 30 Juz & Ringkasan Tempat Magang */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            <div className="lg:col-span-7">
              <TilawahDonutChart
                summary={tilawahProgress}
                title="Capaian Tilawah Al-Qur’an (Target 30 Juz)"
                subtitle="Akumulasi halaman tilawah harian yang tercatat pada jurnal magang Anda."
              />
            </div>
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Tempat &amp; Periode Magang
                </div>
                <div className="text-base font-bold text-slate-900 mt-1">
                  {existingProfile?.tempatMagang || 'Belum dilengkapi'}
                </div>
                <div className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  {formattedMagangPeriod || 'Lengkapi di Tab 1: Profil Tempat Magang.'}
                </div>
                {existingProfile?.pembimbingNama && (
                  <div className="text-xs text-slate-500 mt-2">
                    Pembimbing:{' '}
                    <span className="font-bold text-slate-800">
                      {existingProfile.pembimbingNama}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenPrintInternReport(student.id)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4 text-[#1DF27A]" />
                <span>Unduh PDF / Cetak Laporan Magang</span>
              </button>
            </div>
          </div>

          {/* Tabel Matriks Mutabaah Per Tanggal (Gaya Excel) */}
          <MutabaahMatrixTable
            logs={studentLogs}
            trackerItems={trackerItems}
            studentName={student.nama}
            onSelectDate={handleOpenDateInEditor}
          />

          {/* Progres Kompetensi Divisi & Subbab PKL */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-700" />
                    <span>Progres Kompetensi Divisi &amp; Subbab PKL</span>
                  </span>
                  {studentPlacement.teamName && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#0E2228] text-[#1DF27A] text-xs font-bold">
                      {studentPlacement.teamName}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {relevantDivsInfo.isExplicitlyPlaced
                    ? `Menampilkan divisi penempatan Anda (${relevantDivsInfo.placedDivisions
                        .map((d) => d.nama)
                        .join(', ')}) dari jurnal harian untuk bahan LPJ.`
                    : 'Terekam otomatis dari pilihan Divisi & Subbab pada halaman Isi Hari Ini untuk bahan Laporan Pertanggungjawaban (LPJ).'}
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-xs sm:text-sm font-bold text-emerald-900 tabular-nums self-start sm:self-auto">
                {competenceSummary.completedSubbabsCount} / {competenceSummary.totalSubbabs} Subbab (
                {competenceSummary.overallPct}%)
              </div>
            </div>

            {studentPlacement.customTarget && (
              <div className="p-3 rounded-xl bg-[#E8FAF3]/65 border border-emerald-200 text-xs sm:text-sm text-emerald-950">
                <span className="font-bold text-emerald-900">Target Khusus Anda: </span>
                <span>{studentPlacement.customTarget}</span>
              </div>
            )}

            <div
              className={`grid grid-cols-1 gap-3 ${
                competenceSummary.divisions.length === 1
                  ? 'lg:grid-cols-1'
                  : competenceSummary.divisions.length === 2
                    ? 'lg:grid-cols-2'
                    : 'lg:grid-cols-3'
              }`}
            >
              {competenceSummary.divisions.map((item) => (
                <div
                  key={item.division.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                        {item.division.nama}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {item.division.durasiHari > 0
                          ? `${item.division.durasiHari} Hari · `
                          : item.division.periodeLabel
                            ? `${item.division.periodeLabel} · `
                            : ''}
                        {item.logsCount} hari tercatat
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#0E2228] text-[#1DF27A] text-xs font-bold tabular-nums shrink-0">
                      {item.completedCount}/{item.totalCount}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.division.subbabs.map((sb) => {
                      const done = competenceSummary.completedSubbabIdsSet.has(sb.id);
                      return (
                        <span
                          key={sb.id}
                          className={`px-2 py-0.5 rounded-lg border text-xs font-semibold ${
                            done
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-white border-dashed border-slate-300 text-slate-400'
                          }`}
                        >
                          {done ? '✓ ' : '○ '}
                          {sb.nama}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Riwayat Jurnaling Harian (5 Blok Jam & Kejadian Penting) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-700" />
                  <span>Riwayat Jurnal 5 Blok Jam ({studentLogs.length} Entri)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Diurutkan dari tanggal terbaru. Ketuk Edit untuk mengubah isian pada Tab Isi Hari Ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('isi')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E8FAF3] hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <PenLine className="w-4 h-4" />
                <span>Isi Jurnal Baru</span>
              </button>
            </div>

            {studentLogs.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-sm text-slate-500 space-y-3">
                <div>
                  Belum ada riwayat jurnaling magang yang tersimpan.
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('isi')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0E2228] text-[#1DF27A] text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <PenLine className="w-4 h-4" />
                  <span>Mulai Isi Hari Ini</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {studentLogs.map((log) => {
                  const yesCount = trackerItems.filter(
                    (it) => log.trackerResults?.[it.id] === 'yes'
                  ).length;
                  const noCount = trackerItems.filter(
                    (it) => log.trackerResults?.[it.id] === 'no'
                  ).length;
                  const logTilawahHalaman = resolveLogTilawahHalaman(log);
                  const logFotos = Array.isArray(log.fotoUrls)
                    ? log.fotoUrls.filter(Boolean).slice(0, 2)
                    : [];
                  const logVideoUrl = normalizeExternalMediaUrl(log.videoUrl);

                  return (
                    <article
                      key={log.id}
                      className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm sm:text-base font-bold text-slate-900">
                            {formatTanggalIndonesia(log.tanggal)}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-bold text-emerald-700">✓ {yesCount} Terpenuhi</span>
                            <span>·</span>
                            <span className="font-bold text-rose-600">✗ {noCount} Tidak</span>
                            {logTilawahHalaman > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                  Tilawah: {logTilawahHalaman} Hal
                                </span>
                              </>
                            )}
                            {log.divisionName && (
                              <span className="font-bold text-slate-800 bg-white border border-slate-300 px-2 py-0.5 rounded">
                                {log.divisionName}
                              </span>
                            )}
                            {Array.isArray(log.completedScheduleIds) &&
                              log.completedScheduleIds.length > 0 && (
                                <span className="font-bold text-emerald-900 bg-[#E8FAF3] border border-emerald-200 px-2 py-0.5 rounded">
                                  Jadwal: {log.completedScheduleIds.length} sesi
                                </span>
                              )}
                          </div>
                          {Array.isArray(log.completedSubbabIds) &&
                            log.completedSubbabIds.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {log.completedSubbabIds.map((sid) => (
                                  <span
                                    key={`${log.id}-sb-${sid}`}
                                    className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900"
                                  >
                                    ✓ {subbabNameById.get(sid) || sid}
                                  </span>
                                ))}
                              </div>
                            )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenDateInEditor(log.tanggal)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-xs sm:text-sm font-bold text-slate-800 inline-flex items-center gap-1.5"
                        >
                          <Edit3 className="w-4 h-4 text-emerald-700" />
                          <span>Edit Tanggal Ini</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs sm:text-sm">
                        {INTERN_HOURLY_BLOCK_DEFS.map((def) => {
                          const text = (log.hourlyBlocks?.[def.key] || '').trim();
                          if (!text) return null;
                          return (
                            <div
                              key={def.key}
                              className="p-3 rounded-xl bg-white border border-slate-200 space-y-1"
                            >
                              <div className="text-xs font-bold text-emerald-800 tabular-nums">
                                {def.timeRange} · {def.shortLabel}
                              </div>
                              <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                                {text}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      {(log.kejadianPenting || '').trim() && (
                        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs sm:text-sm text-amber-950 leading-relaxed">
                          <span className="font-bold text-amber-900">Kejadian Penting: </span>
                          <span className="whitespace-pre-line">{log.kejadianPenting}</span>
                        </div>
                      )}

                      {(logFotos.length > 0 || logVideoUrl) && (
                        <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
                          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <Camera className="w-4 h-4 text-emerald-700" />
                            <span>Dokumentasi Kegiatan</span>
                          </div>
                          {logFotos.length > 0 && (
                            <div className="grid grid-cols-2 gap-2.5 max-w-md">
                              {logFotos.map((url, fIdx) => (
                                <button
                                  key={`${log.id}-foto-${fIdx}`}
                                  type="button"
                                  onClick={() => setLightboxPhoto(normalizeDisplayImageUrl(url))}
                                  className="group relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-video text-left"
                                >
                                  <img
                                    src={normalizeDisplayImageUrl(url)}
                                    alt={`Dokumentasi ${fIdx + 1}`}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                  <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-slate-950/75 text-white text-xs font-bold inline-flex items-center gap-1">
                                    <ZoomIn className="w-3 h-3" />
                                    <span>Perbesar</span>
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                          {logVideoUrl && (
                            <a
                              href={logVideoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold"
                            >
                              <PlayCircle className="w-4 h-4 text-[#1DF27A]" />
                              <span>Putar / Buka Video ↗</span>
                            </a>
                          )}
                        </div>
                      )}

                      {(log.catatanPembimbing || '').trim() && (
                        <div className="p-3 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-xs sm:text-sm text-emerald-950 leading-relaxed">
                          <span className="font-bold text-emerald-800">Catatan Pembimbing: </span>
                          <span>{log.catatanPembimbing}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================= TAB 3: ISI HARI INI ================= */}
      {activeTab === 'isi' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* 1-Baris Ringkasan Info Magang */}
          <div className="px-4 py-3 rounded-xl bg-[#E8FAF3]/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <Briefcase className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-bold text-emerald-950 truncate">
                {existingProfile?.tempatMagang || 'Tempat magang belum diisi'}
              </span>
              {formattedMagangPeriod && (
                <>
                  <span className="text-emerald-700">·</span>
                  <span className="text-emerald-900 truncate">{formattedMagangPeriod}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('profil')}
              className="text-xs sm:text-sm font-bold text-emerald-800 hover:underline shrink-0"
            >
              Ubah Profil →
            </button>
          </div>

          {/* Pemilih Tanggal & Status */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#E8FAF3] border border-emerald-200 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5 text-emerald-700" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-base sm:text-lg text-slate-900">
                  Isi Jurnaling &amp; Tracker Ibadah
                </h2>
                <div className="text-xs sm:text-sm text-slate-600 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span>{formatTanggalIndonesia(selectedDate)}</span>
                  <span>·</span>
                  <span
                    className={`font-bold ${
                      logForSelectedDate ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {logForSelectedDate ? 'Sudah Tersimpan (Mode Edit)' : 'Entri Baru'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Tanggal Jurnal"
                className="h-11 px-3.5 py-2 text-base sm:text-sm font-bold tabular-nums border border-slate-300 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayIsoDateLocal())}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-emerald-200 bg-[#E8FAF3] hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold shrink-0"
              >
                Hari Ini
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmitDailyLog} className="space-y-5">
            {/* 1. Checklist Tracker Ibadah & Amal KOMPAK */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-slate-500" />
                    <span>Checklist Tracker Ibadah &amp; Amal</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Ketuk tombol <strong>✓</strong> atau <strong>✗</strong> untuk setiap kegiatan di bawah ini.
                  </p>
                </div>
                <div className="text-xs sm:text-sm font-bold tabular-nums text-slate-800 bg-slate-100 px-3 py-1.5 rounded-lg">
                  {answeredCount} / {trackerItems.length} dipilih
                </div>
              </div>

              <div className="space-y-3">
                {groupedTrackerItems.map((grp) => {
                  const legendText =
                    grp.group === 'sholat'
                      ? '✓ Berjamaah · ✗ Tidak Jamaah'
                      : '✓ Terlaksana · ✗ Tidak';

                  return (
                    <div
                      key={grp.group}
                      className="border border-slate-200 rounded-2xl overflow-hidden bg-white"
                    >
                      <div className="px-4 py-2.5 bg-slate-100/95 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          {grp.title}
                        </span>
                        <span className="text-xs font-semibold text-emerald-800">
                          {legendText}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {grp.items.map((item) => {
                          const val = trackerResults[item.id];
                          return (
                            <div
                              key={item.id}
                              className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-slate-900 leading-snug break-words">
                                  {item.label}
                                </div>
                                {!val && (
                                  <div className="text-xs font-semibold text-amber-700 mt-0.5">
                                    Belum dipilih
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`${item.label}: ${
                                    item.mode === 'jamaah' ? 'Berjamaah' : 'Terlaksana'
                                  }`}
                                  onClick={() =>
                                    setTrackerResults((prev) => ({
                                      ...prev,
                                      [item.id]: 'yes',
                                    }))
                                  }
                                  className={`min-w-[48px] min-h-[40px] px-3.5 rounded-full border text-sm font-bold inline-flex items-center justify-center transition-all ${
                                    val === 'yes'
                                      ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                                      : 'bg-white border-slate-300 text-slate-600 hover:bg-emerald-50 hover:border-emerald-400 hover:text-emerald-700'
                                  }`}
                                >
                                  <Check className="w-4 h-4 stroke-[2.5]" />
                                </button>

                                <button
                                  type="button"
                                  aria-label={`${item.label}: ${
                                    item.mode === 'jamaah' ? 'Tidak Jamaah' : 'Tidak'
                                  }`}
                                  onClick={() =>
                                    setTrackerResults((prev) => ({
                                      ...prev,
                                      [item.id]: 'no',
                                    }))
                                  }
                                  className={`min-w-[48px] min-h-[40px] px-3.5 rounded-full border text-sm font-bold inline-flex items-center justify-center transition-all ${
                                    val === 'no'
                                      ? 'bg-rose-600 border-rose-700 text-white shadow-xs'
                                      : 'bg-white border-slate-300 text-slate-600 hover:bg-rose-50 hover:border-rose-400 hover:text-rose-700'
                                  }`}
                                >
                                  <X className="w-4 h-4 stroke-[2.5]" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Input Tilawah Harian (Opsional Halaman) */}
              <div className="p-4 rounded-2xl border border-emerald-200 bg-[#E8FAF3]/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-emerald-950">
                      Input Tilawah Harian (Opsional Halaman)
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Dihitung ke diagram capaian 30 Juz (Konversi: 1 Juz = {halamanPerJuz} Halaman).
                    </div>
                  </div>
                  {Number(tilawahHalamanInput) > 0 && (
                    <span className="px-3 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-emerald-800 tabular-nums">
                      ≈ {(Number(tilawahHalamanInput) / halamanPerJuz).toFixed(1).replace('.', ',')} Juz
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      step="0.5"
                      value={tilawahHalamanInput}
                      onChange={(e) => setTilawahHalamanInput(e.target.value)}
                      placeholder="0"
                      className="w-28 h-11 px-3 py-2 text-base sm:text-sm font-bold tabular-nums bg-white border border-emerald-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <span className="text-sm font-bold text-slate-700">Halaman</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 2, 5, 10, 20].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() =>
                          setTilawahHalamanInput((prev) =>
                            String(Math.min(2000, (Number(prev) || 0) + inc))
                          )
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-50 text-emerald-900 text-xs sm:text-sm font-bold tabular-nums"
                      >
                        +{inc} Hal
                      </button>
                    ))}
                    {tilawahHalamanInput && (
                      <button
                        type="button"
                        onClick={() => setTilawahHalamanInput('')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs sm:text-sm font-semibold"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 1B. Divisi, Subbab Tugas & Kepatuhan Jadwal Kerja Harian (Opsional) */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-700" />
                    <span>Divisi, Subbab Tugas &amp; Kepatuhan Jadwal PKL (Opsional)</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Pilih divisi PKL aktif hari ini, tandai subbab pekerjaan yang dipraktikkan, serta sesi jadwal harian yang terlaksana.
                  </p>
                </div>
              </div>

              {(relevantDivsInfo.placedDivisions.length > 0 ||
                relevantDivsInfo.effectiveTeamName ||
                relevantDivsInfo.effectiveCustomTarget ||
                relevantDivsInfo.effectivePembimbing ||
                relevantDivsInfo.effectiveScheduleLabel) && (
                <div className="p-3.5 rounded-xl bg-[#E8FAF3] border border-emerald-300 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm font-bold text-emerald-950">
                      Penempatan Divisi Anda
                      {relevantDivsInfo.effectiveTeamName
                        ? ` · ${relevantDivsInfo.effectiveTeamName}`
                        : ''}
                      {relevantDivsInfo.placementSource === 'group' && student?.kelas
                        ? ` (${student.kelas})`
                        : ''}
                    </div>
                    <span className="text-xs text-emerald-800 font-semibold">
                      Ketuk divisi untuk pilih cepat
                    </span>
                  </div>
                  {(relevantDivsInfo.effectivePembimbing ||
                    relevantDivsInfo.effectiveScheduleLabel) && (
                    <div className="text-xs text-emerald-900 flex flex-wrap gap-x-3 gap-y-0.5">
                      {relevantDivsInfo.effectivePembimbing && (
                        <span>
                          <strong>Pembimbing:</strong> {relevantDivsInfo.effectivePembimbing}
                        </span>
                      )}
                      {relevantDivsInfo.effectiveScheduleLabel && (
                        <span>
                          <strong>Jadwal Kelompok:</strong> {relevantDivsInfo.effectiveScheduleLabel}
                        </span>
                      )}
                    </div>
                  )}
                  {relevantDivsInfo.placedDivisions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {relevantDivsInfo.placedDivisions.map((div) => {
                        const active = selectedDivisionId === div.id;
                        return (
                          <button
                            key={`quick-div-${div.id}`}
                            type="button"
                            onClick={() => {
                              setSelectedDivisionId(div.id);
                              const allowedIds = new Set(div.subbabs.map((sb) => sb.id));
                              setCompletedSubbabIds((prev) =>
                                prev.filter((id) => allowedIds.has(id))
                              );
                            }}
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                              active
                                ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                                : 'bg-white border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {div.nama}
                            {div.periodeLabel
                              ? ` (${div.periodeLabel})`
                              : div.durasiHari > 0
                                ? ` (${div.durasiHari} Hr)`
                                : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {relevantDivsInfo.effectiveCustomTarget && (
                    <div className="text-xs text-emerald-900 leading-relaxed pt-0.5 border-t border-emerald-200/80">
                      <span className="font-bold">Target Khusus: </span>
                      {relevantDivsInfo.effectiveCustomTarget}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Divisi PKL Hari Ini
                </label>
                <select
                  value={selectedDivisionId}
                  onChange={(e) => {
                    const nextDivId = e.target.value;
                    setSelectedDivisionId(nextDivId);
                    const allowedIds = new Set(
                      (
                        (programConfig.divisions || []).find((d) => d.id === nextDivId)?.subbabs || []
                      ).map((sb) => sb.id)
                    );
                    setCompletedSubbabIds((prev) => prev.filter((id) => allowedIds.has(id)));
                  }}
                  className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-semibold bg-white border border-slate-300 rounded-xl text-slate-900"
                >
                  <option value="">-- Pilih Divisi PKL (Opsional) --</option>
                  {(() => {
                    const placedIds = new Set(relevantDivsInfo.placedDivisions.map((d) => d.id));
                    const options =
                      placedIds.size > 0
                        ? (programConfig.divisions || []).filter(
                            (d) => placedIds.has(d.id) || d.id === selectedDivisionId
                          )
                        : relevantDivsInfo.divisions;
                    return options.map((div) => (
                      <option key={div.id} value={div.id}>
                        {div.nama}
                        {div.periodeLabel
                          ? ` (${div.periodeLabel})`
                          : div.durasiHari > 0
                            ? ` (${div.durasiHari} Hari)`
                            : ''}
                        {placedIds.has(div.id) ? ' ★ Penempatan Anda' : ''}
                      </option>
                    ));
                  })()}
                </select>
              </div>

              {(() => {
                const activeDiv = programConfig.divisions.find((d) => d.id === selectedDivisionId);
                if (!activeDiv) return null;
                return (
                  <div className="p-3.5 rounded-xl bg-white border border-emerald-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-emerald-950">
                        Subbab Tugas — {activeDiv.nama} ({completedSubbabIds.length}/
                        {activeDiv.subbabs.length})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCompletedSubbabIds(activeDiv.subbabs.map((sb) => sb.id))
                          }
                          className="text-xs font-bold text-emerald-700 hover:underline"
                        >
                          Pilih Semua
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setCompletedSubbabIds([])}
                          className="text-xs font-semibold text-slate-500 hover:underline"
                        >
                          Kosongkan
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeDiv.subbabs.map((sb) => {
                        const checked = completedSubbabIds.includes(sb.id);
                        return (
                          <button
                            key={sb.id}
                            type="button"
                            onClick={() =>
                              setCompletedSubbabIds((prev) =>
                                prev.includes(sb.id)
                                  ? prev.filter((id) => id !== sb.id)
                                  : [...prev, sb.id]
                              )
                            }
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-all flex items-start gap-2 ${
                              checked
                                ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                                : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-emerald-50'
                            }`}
                          >
                            <span className="font-bold text-sm shrink-0 mt-0.5">
                              {checked ? '✓' : '○'}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold leading-snug">
                                {sb.nama}
                              </div>
                              {sb.tugasUtama && (
                                <div
                                  className={`text-xs mt-0.5 leading-snug ${
                                    checked ? 'text-emerald-50' : 'text-slate-500'
                                  }`}
                                >
                                  {sb.tugasUtama}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Checklist Kepatuhan Jadwal Kerja Harian */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Kepatuhan Jadwal Kerja Harian ({completedScheduleIds.length}/
                    {relevantScheduleSlots.filter((s) => s.checkable !== false).length} sesi)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCompletedScheduleIds(
                          relevantScheduleSlots
                            .filter((s) => s.checkable !== false)
                            .map((s) => s.id)
                        )
                      }
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      Centang Semua
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setCompletedScheduleIds([])}
                      className="text-xs font-semibold text-slate-500 hover:underline"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {relevantScheduleSlots
                    .filter((s) => s.checkable !== false)
                    .map((slot) => {
                      const active = completedScheduleIds.includes(slot.id);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() =>
                            setCompletedScheduleIds((prev) =>
                              prev.includes(slot.id)
                                ? prev.filter((id) => id !== slot.id)
                                : [...prev, slot.id]
                            )
                          }
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          <span className="font-mono">{slot.waktu}</span> · {slot.kegiatan}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* 2. 5 Blok Jam Jurnaling Harian & Kejadian Penting */}
            <div className="space-y-3 pt-1">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-700" />
                  <span>Jurnal Aktivitas Harian (5 Blok Jam)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Catat kegiatan nyata selama magang dan keseharian santri pada masing-masing blok jam.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {INTERN_HOURLY_BLOCK_DEFS.map((def, idx) => (
                  <div
                    key={def.key}
                    className={`p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2 ${
                      idx === INTERN_HOURLY_BLOCK_DEFS.length - 1 ? 'md:col-span-2' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                        {def.timeRange}
                      </span>
                      <span className="text-xs font-bold text-emerald-800">
                        {def.shortLabel}
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={hourlyBlocks[def.key]}
                      onChange={(e) =>
                        setHourlyBlocks((prev) => ({
                          ...prev,
                          [def.key]: e.target.value,
                        }))
                      }
                      placeholder={def.hint}
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 leading-relaxed"
                    />
                  </div>
                ))}

                {/* Kejadian Penting Hari Ini */}
                <div className="md:col-span-2 p-3.5 rounded-xl border border-amber-200 bg-amber-50/45 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      Kejadian Penting Hari Ini
                    </span>
                    <span className="text-xs font-semibold text-amber-800">
                      Momen, Kendala, atau Pencapaian Khusus
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={kejadianPenting}
                    onChange={(e) => setKejadianPenting(e.target.value)}
                    placeholder="Contoh: Presentasi desain disetujui klien, menemukan kendala teknis & cara mengatasinya, atau momen penting lainnya..."
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/30 leading-relaxed"
                  />
                </div>

                {/* Dokumentasi Foto / Video Kegiatan (Opsional) */}
                <div className="md:col-span-2 p-4 rounded-xl border border-emerald-200 bg-[#E8FAF3]/45 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-emerald-700" />
                        <span>Dokumentasi Foto / Video Kegiatan (Opsional)</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        Unggah maksimal 2 foto kegiatan (dikompres otomatis agar hemat kuota &amp; ringan di Google Sheets).
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-800 tabular-nums">
                      {fotoUrls.length} / 2 Foto
                    </span>
                  </div>

                  {fotoUrls.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {fotoUrls.map((url, idx) => (
                        <div
                          key={`draft-foto-${idx}`}
                          className="relative rounded-xl border border-slate-200 bg-white overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxPhoto(normalizeDisplayImageUrl(url))}
                            className="w-full aspect-video bg-slate-100 block"
                          >
                            <img
                              src={normalizeDisplayImageUrl(url)}
                              alt={`Foto Kegiatan ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                          <div className="px-3 py-2 flex items-center justify-between gap-2 bg-white border-t border-slate-100">
                            <span className="text-xs font-bold text-slate-700">
                              Foto Kegiatan {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setFotoUrls((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {fotoUrls.length < 2 && (
                    <div>
                      <label className="min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-emerald-400 bg-white hover:bg-emerald-50 text-emerald-900 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
                        {uploadingFoto ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                            <span>Mengompres Foto...</span>
                          </>
                        ) : (
                          <>
                            <ImagePlus className="w-4 h-4 text-emerald-700" />
                            <span>
                              {fotoUrls.length === 0
                                ? '+ Tambah Foto Kegiatan (Maks. 2)'
                                : '+ Tambah 1 Foto Lagi'}
                            </span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={uploadingFoto}
                          onChange={(e) => {
                            void handleUploadActivityPhotos(e.target.files);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  )}

                  {photoError && (
                    <div className="text-xs font-semibold text-rose-700">{photoError}</div>
                  )}

                  <div className="pt-2 border-t border-emerald-200/70 space-y-2">
                    <label className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Video className="w-4 h-4 text-emerald-700" />
                      <span>Link Video Kegiatan (Opsional — Google Drive / YouTube / Sosmed)</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        placeholder="https://drive.google.com/... atau https://youtu.be/..."
                        className="flex-1 min-w-0 h-11 px-3.5 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      {normalizeExternalMediaUrl(videoUrl) && (
                        <a
                          href={normalizeExternalMediaUrl(videoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-50 text-emerald-900 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>Buka Link</span>
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Unggah video dokumentasi ke Google Drive / YouTube / Media Sosial terlebih dahulu, lalu tempel link videonya di sini agar aplikasi tetap ringan.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {(logForSelectedDate?.catatanPembimbing || '').trim() && (
              <div className="p-4 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-xs sm:text-sm text-emerald-950 space-y-1">
                <div className="font-bold text-emerald-800">
                  Catatan Pembimbing ({formatTanggalShort(selectedDate)})
                </div>
                <p className="leading-relaxed">{logForSelectedDate?.catatanPembimbing}</p>
              </div>
            )}

            {validationError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{validationError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingLog || isBusy || uploadingFoto}
              className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-[#1DF27A]" />
              <span>
                {savingLog
                  ? 'Menyimpan Jurnal & Tracker...'
                  : `Simpan Jurnal & Tracker (${formatTanggalShort(selectedDate)})`}
              </span>
            </button>
          </form>
        </section>
      )}

      {/* Lightbox Modal Preview Foto */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[90dvh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxPhoto}
              alt="Pratinjau Dokumentasi Magang"
              className="max-h-[80dvh] w-auto max-w-full rounded-2xl border border-white/20 shadow-2xl object-contain bg-white"
            />
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-slate-900 text-sm font-bold inline-flex items-center gap-1.5 shadow-lg"
            >
              <X className="w-4 h-4" />
              <span>Tutup Foto</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
