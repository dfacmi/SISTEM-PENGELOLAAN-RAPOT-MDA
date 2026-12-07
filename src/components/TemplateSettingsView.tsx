import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  LayoutTemplate,
  Palette,
  PenTool,
  RotateCcw,
  Save,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import {
  AcademicPeriod,
  BrandingTemplateConfig,
  MdaAccentTheme,
  TeacherClass,
} from '../types/mda';
import {
  compressImageToDataUrl,
  processLogoImageToDataUrl,
  processSignatureImageToDataUrl,
  processStampImageToDataUrl,
} from '../utils/imageHelper';
import {
  DEFAULT_KEPALA_UNIT_NAME,
  DEFAULT_MUDIR_NAME,
  normalizeAcademicPeriods,
  resolveKepalaUnitName,
  resolveMudirName,
} from '../utils/officials';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';
import { MdaLogo } from './MdaLogo';

interface TemplateSettingsViewProps {
  config: BrandingTemplateConfig;
  periods?: AcademicPeriod[];
  teachers?: TeacherClass[];
  defaultYear?: string;
  defaultSemester?: 'Gasal' | 'Genap';
  syncError?: string | null;
  isGoogleConnected: boolean;
  isBusy?: boolean;
  initialTab?: 'tampilan' | 'narasi' | 'rapor' | 'ttd';
  onSaveConfig: (next: BrandingTemplateConfig) => void;
  onSaveSignatureSettings?: (payload: {
    templateConfig: BrandingTemplateConfig;
    periods: AcademicPeriod[];
    teachers: TeacherClass[];
  }) => Promise<void> | void;
  onUploadAssetToDrive: (file: File) => Promise<string | null>;
}

const THEME_OPTIONS: {
  id: MdaAccentTheme;
  name: string;
  desc: string;
  gradient: string;
}[] = [
  {
    id: 'mda-emerald',
    name: 'MDA Emerald – Cyan (Default)',
    desc: 'Identitas resmi PDF MDA: hijau emerald, mint lembut, toska, dan dark slate.',
    gradient: 'linear-gradient(135deg, #00D084 0%, #0D7A6F 55%, #0B4F6C 100%)',
  },
  {
    id: 'darul-forest',
    name: 'Darul Fithrah Forest – Slate',
    desc: 'Hijau zamrud pesantren yang tenang dipadu aksen slate profesional.',
    gradient: 'linear-gradient(135deg, #059669 0%, #065F46 60%, #0F172A 100%)',
  },
  {
    id: 'ocean-cyan',
    name: 'Digital Sky – Teal',
    desc: 'Nuansa teknologi modern toska-biru cerah khas akademi digital.',
    gradient: 'linear-gradient(135deg, #00B0FF 0%, #00A896 55%, #0F172A 100%)',
  },
];

export const TemplateSettingsView: React.FC<TemplateSettingsViewProps> = ({
  config,
  periods = [],
  teachers = [],
  defaultYear = '2026/2027',
  defaultSemester = 'Gasal',
  syncError = null,
  isGoogleConnected,
  isBusy = false,
  initialTab = 'narasi',
  onSaveConfig,
  onSaveSignatureSettings,
  onUploadAssetToDrive,
}) => {
  const buildFallbackPeriods = (
    incoming: AcademicPeriod[],
    yr: string,
    sem: 'Gasal' | 'Genap'
  ): AcademicPeriod[] => {
    if (incoming.length > 0) return normalizeAcademicPeriods(incoming);
    return [
      {
        id: `per-${yr.replace(/[^0-9]/g, '') || '2026'}-${sem.toLowerCase()}`,
        tahunAkademik: yr || '2026/2027',
        semester: sem,
        tanggalRapor: 'Bekasi, 20 Desember 2026',
        kkmDiniyah: 60,
        kkmTahfidz: 70,
        kkmDigital: 70,
        kepalaUnitMda: DEFAULT_KEPALA_UNIT_NAME,
        mudirPesantren: DEFAULT_MUDIR_NAME,
        isActive: true,
        ttdKepalaUnitUrl: '',
        ttdMudirUrl: '',
      },
    ];
  };

  const [activeTab, setActiveTab] = useState<'tampilan' | 'narasi' | 'rapor' | 'ttd'>(initialTab);
  const [draft, setDraft] = useState<BrandingTemplateConfig>({
    ...DEFAULT_TEMPLATE_CONFIG,
    ...config,
  });
  const [draftPeriods, setDraftPeriods] = useState<AcademicPeriod[]>(() =>
    buildFallbackPeriods(periods, defaultYear, defaultSemester)
  );
  const [draftTeachers, setDraftTeachers] = useState<TeacherClass[]>(teachers);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(() => {
    const initial = buildFallbackPeriods(periods, defaultYear, defaultSemester);
    const active = initial.find((p) => p.isActive) || initial[0];
    return active?.id || '';
  });
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(() => {
    const wali =
      teachers.find((t) => t.role === 'guru' || /wali/i.test(t.jabatan)) || teachers[0];
    return wali?.id || '';
  });
  const [uploadingField, setUploadingField] = useState<
    'cover' | 'logo' | 'mudir' | 'kepala' | 'wali' | 'stempel' | null
  >(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft({
      ...DEFAULT_TEMPLATE_CONFIG,
      ...config,
    });
  }, [config]);

  useEffect(() => {
    const nextList = buildFallbackPeriods(periods, defaultYear, defaultSemester);
    setDraftPeriods(nextList);
    if (nextList.length > 0 && !nextList.some((p) => p.id === selectedPeriodId)) {
      const active = nextList.find((p) => p.isActive) || nextList[0];
      setSelectedPeriodId(active?.id || '');
    }
  }, [periods, defaultYear, defaultSemester, selectedPeriodId]);

  useEffect(() => {
    setDraftTeachers(teachers);
    if (teachers.length > 0 && !teachers.some((t) => t.id === selectedTeacherId)) {
      const wali =
        teachers.find((t) => t.role === 'guru' || /wali/i.test(t.jabatan)) || teachers[0];
      setSelectedTeacherId(wali?.id || '');
    }
  }, [teachers, selectedTeacherId]);

  const activePeriod = useMemo(
    () =>
      draftPeriods.find((p) => p.id === selectedPeriodId) ||
      draftPeriods.find((p) => p.isActive) ||
      draftPeriods[0],
    [draftPeriods, selectedPeriodId]
  );

  const selectedTeacher = useMemo(
    () => draftTeachers.find((t) => t.id === selectedTeacherId) || draftTeachers[0],
    [draftTeachers, selectedTeacherId]
  );

  const ttdScalePct = Math.max(60, Math.min(140, Math.round(Number(draft.ttdScalePct ?? 100))));
  const stempelScalePct = Math.max(
    70,
    Math.min(130, Math.round(Number(draft.stempelScalePct ?? 100)))
  );
  const stempelOnMudir = draft.stempelOnMudir !== false;

  const hasPeriodOrTeacherChanges = useMemo(
    () =>
      JSON.stringify(draftPeriods) !== JSON.stringify(periods) ||
      JSON.stringify(draftTeachers) !== JSON.stringify(teachers),
    [draftPeriods, periods, draftTeachers, teachers]
  );

  const handleImagePick = async (
    field: 'cover' | 'logo',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    setUploadNotice(null);
    try {
      let url: string | null = null;
      if (isGoogleConnected) {
        url = await onUploadAssetToDrive(file);
      }
      if (!url) {
        url =
          field === 'logo'
            ? await processLogoImageToDataUrl(file, 420)
            : await compressImageToDataUrl(file, 900, 0.85);
      }
      if (field === 'cover') {
        setDraft((p) => ({ ...p, coverPhotoUrl: url || '' }));
      } else {
        setDraft((p) => ({ ...p, customLogoUrl: url || '' }));
      }
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSignatureAssetPick = async (
    target: 'mudir' | 'kepala' | 'wali' | 'stempel',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(target);
    setUploadNotice(null);
    try {
      const processed =
        target === 'stempel'
          ? await processStampImageToDataUrl(file, 240)
          : await processSignatureImageToDataUrl(file, 280);
      const dataUrl = processed.dataUrl;
      if (!dataUrl) {
        setUploadNotice('Gambar tidak dapat diproses. Coba pilih file PNG atau JPG yang jelas.');
        return;
      }

      if (target === 'stempel') {
        setDraft((prev) => ({ ...prev, stempelUrl: dataUrl }));
      } else if (target === 'mudir' && activePeriod) {
        setDraftPeriods((prev) =>
          prev.map((p) => (p.id === activePeriod.id ? { ...p, ttdMudirUrl: dataUrl } : p))
        );
      } else if (target === 'kepala' && activePeriod) {
        setDraftPeriods((prev) =>
          prev.map((p) => (p.id === activePeriod.id ? { ...p, ttdKepalaUnitUrl: dataUrl } : p))
        );
      } else if (target === 'wali' && selectedTeacher) {
        setDraftTeachers((prev) =>
          prev.map((t) => (t.id === selectedTeacher.id ? { ...t, ttdUrl: dataUrl } : t))
        );
      }
    } catch (err: any) {
      setUploadNotice(err?.message || 'Gagal memproses gambar.');
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleRemoveSignatureAsset = (target: 'mudir' | 'kepala' | 'wali' | 'stempel') => {
    if (target === 'stempel') {
      setDraft((prev) => ({ ...prev, stempelUrl: '' }));
    } else if (target === 'mudir' && activePeriod) {
      setDraftPeriods((prev) =>
        prev.map((p) => (p.id === activePeriod.id ? { ...p, ttdMudirUrl: '' } : p))
      );
    } else if (target === 'kepala' && activePeriod) {
      setDraftPeriods((prev) =>
        prev.map((p) => (p.id === activePeriod.id ? { ...p, ttdKepalaUnitUrl: '' } : p))
      );
    } else if (target === 'wali' && selectedTeacher) {
      setDraftTeachers((prev) =>
        prev.map((t) => (t.id === selectedTeacher.id ? { ...t, ttdUrl: '' } : t))
      );
    }
  };

  const handleSaveAll = () => {
    if ((activeTab === 'ttd' || hasPeriodOrTeacherChanges) && onSaveSignatureSettings) {
      void onSaveSignatureSettings({
        templateConfig: draft,
        periods: draftPeriods,
        teachers: draftTeachers,
      });
      return;
    }
    onSaveConfig(draft);
  };

  const selectedTheme =
    THEME_OPTIONS.find((t) => t.id === draft.accentTheme) || THEME_OPTIONS[0];

  const updateField = (key: keyof BrandingTemplateConfig, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateActivePeriodField = (patch: Partial<AcademicPeriod>) => {
    if (!activePeriod) return;
    setDraftPeriods((prev) =>
      prev.map((p) => (p.id === activePeriod.id ? { ...p, ...patch } : p))
    );
  };

  const findMatchingTeacherId = (currentName?: string | null) => {
    const clean = (currentName || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!clean) return '';
    return (
      draftTeachers.find(
        (t) => t.nama.replace(/\s+/g, ' ').trim().toLowerCase() === clean
      )?.id || ''
    );
  };

  const handleSelectOfficialFromMaster = (
    role: 'kepala' | 'mudir',
    teacherId: string
  ) => {
    if (!teacherId || !activePeriod) return;
    const teacher = draftTeachers.find((t) => t.id === teacherId);
    if (!teacher) return;
    if (role === 'kepala') {
      updateActivePeriodField({
        kepalaUnitMda: teacher.nama,
        ...(!activePeriod.ttdKepalaUnitUrl && teacher.ttdUrl
          ? { ttdKepalaUnitUrl: teacher.ttdUrl }
          : {}),
      });
    } else {
      updateActivePeriodField({
        mudirPesantren: teacher.nama,
        ...(!activePeriod.ttdMudirUrl && teacher.ttdUrl
          ? { ttdMudirUrl: teacher.ttdUrl }
          : {}),
      });
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Header & Save Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-slate-900 text-base sm:text-lg break-words">
              Pengaturan Tampilan, Narasi Dashboard &amp; Template Rapor
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 break-words leading-relaxed">
              Rapikan susunan kalimat di halaman masuk, dashboard admin, portal wali, serta ubah tema &amp; identitas rapor PDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setDraft({ ...DEFAULT_TEMPLATE_CONFIG });
              setDraftPeriods(buildFallbackPeriods(periods, defaultYear, defaultSemester));
              setDraftTeachers(teachers);
            }}
            className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleSaveAll}
            className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{isBusy ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="w-full max-w-full flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('narasi')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'narasi'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>Teks &amp; Beranda</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rapor')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'rapor'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <LayoutTemplate className="w-4 h-4 shrink-0" />
          <span>Identitas Lembaga</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tampilan')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'tampilan'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Palette className="w-4 h-4 shrink-0" />
          <span>Tema Warna &amp; Logo</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ttd')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'ttd'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <PenTool className="w-4 h-4 shrink-0" />
          <span>Tanda Tangan &amp; Stempel</span>
        </button>
      </div>

      {syncError && activeTab !== 'ttd' && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-800 break-words">
          <span className="font-bold">Gagal Sinkron Google Sheets: </span>
          <span>{syncError}</span>
        </div>
      )}

      {/* TAB 1: NARASI & KALIMAT DASHBOARD */}
      {activeTab === 'narasi' && (
        <div className="space-y-6">
          {/* Group A: Dashboard Ringkasan Akademik */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="font-display font-bold text-slate-900 text-sm">
                1. Narasi Dashboard Utama (Ringkasan Akademik)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kalimat judul dan keterangan yang muncul pada halaman Ringkasan Akademik Admin &amp; Guru.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Banner Atas Dashboard (Competence Header)
                </label>
                <input
                  type="text"
                  value={draft.subjudulCompetence}
                  onChange={(e) => updateField('subjudulCompetence', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Kartu Grafik Radar 5 Pilar
                </label>
                <input
                  type="text"
                  value={draft.dashboardRadarTitle}
                  onChange={(e) => updateField('dashboardRadarTitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Kartu Kalkulasi 5 Pilar Utama
                </label>
                <input
                  type="text"
                  value={draft.dashboardPillarTitle}
                  onChange={(e) => updateField('dashboardPillarTitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Subjudul Kartu Kalkulasi 5 Pilar Utama
                </label>
                <input
                  type="text"
                  value={draft.dashboardPillarSubtitle}
                  onChange={(e) => updateField('dashboardPillarSubtitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Catatan Kaki Kartu 5 Pilar (Dasar Penilaian)
                </label>
                <input
                  type="text"
                  value={draft.dashboardPillarNote}
                  onChange={(e) => updateField('dashboardPillarNote', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Tabel Daftar Rapor Santri
                </label>
                <input
                  type="text"
                  value={draft.dashboardTableTitle}
                  onChange={(e) => updateField('dashboardTableTitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Kalimat Keterangan Tabel Daftar Rapor Santri
                </label>
                <input
                  type="text"
                  value={draft.dashboardTableSubtitle}
                  onChange={(e) => updateField('dashboardTableSubtitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Group B: Portal Santri & Orang Tua */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="font-display font-bold text-slate-900 text-sm">
                2. Narasi Portal Santri &amp; Orang Tua
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kalimat yang dibaca oleh wali santri dan santri saat membuka rapor digital serta galeri karya.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Grafik Perkembangan Kompetensi
                </label>
                <input
                  type="text"
                  value={draft.portalTrendTitle}
                  onChange={(e) => updateField('portalTrendTitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Subjudul Grafik Perkembangan Kompetensi
                </label>
                <input
                  type="text"
                  value={draft.portalTrendSubtitle}
                  onChange={(e) => updateField('portalTrendSubtitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Subjudul Galeri Hasil Karya &amp; Portofolio Anak
                </label>
                <input
                  type="text"
                  value={draft.portalPortfolioSubtitle}
                  onChange={(e) => updateField('portalPortfolioSubtitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Kartu Link Portofolio Online
                </label>
                <input
                  type="text"
                  value={draft.portalQrTitle}
                  onChange={(e) => updateField('portalQrTitle', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Deskripsi Kartu Link Portofolio Online
                </label>
                <textarea
                  rows={2}
                  value={draft.portalQrDescription}
                  onChange={(e) => updateField('portalQrDescription', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Group C: Halaman Login (Sampul Awal Web) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="font-display font-bold text-slate-900 text-sm">
                3. Narasi Halaman Masuk (Login Portal MDA)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kalimat sambutan pada panel sebelah kiri saat guru atau wali membuka aplikasi pertama kali.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Judul Utama Halaman Masuk
                </label>
                <input
                  type="text"
                  value={draft.loginHeadline}
                  onChange={(e) => updateField('loginHeadline', e.target.value)}
                  className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Paragraf Deskripsi Utama Halaman Masuk
                </label>
                <textarea
                  rows={3}
                  value={draft.loginDescription}
                  onChange={(e) => updateField('loginDescription', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Keterangan Kolom Admin &amp; Guru
                </label>
                <textarea
                  rows={2}
                  value={draft.loginAdminInfo}
                  onChange={(e) => updateField('loginAdminInfo', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Keterangan Kolom Orang Tua &amp; Santri
                </label>
                <textarea
                  rows={2}
                  value={draft.loginParentInfo}
                  onChange={(e) => updateField('loginParentInfo', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: IDENTITAS LEMBAGA & TEKS RAPOR PDF */}
      {activeTab === 'rapor' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display font-bold text-slate-900 text-sm">
              Identitas Lembaga, Kontak &amp; Kalimat Rapor PDF (5 Halaman)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Mengubah teks pada sampul rapor PDF, header halaman 2–5, motto penutup, dan informasi kontak resmi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Nama Program / Lembaga
              </label>
              <input
                type="text"
                value={draft.namaLembaga}
                onChange={(e) => updateField('namaLembaga', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Nama Pondok Pesantren
              </label>
              <input
                type="text"
                value={draft.namaPesantren}
                onChange={(e) => updateField('namaPesantren', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Judul Utama Rapor
              </label>
              <input
                type="text"
                value={draft.judulRapor}
                onChange={(e) => updateField('judulRapor', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Header Lampiran Portofolio &amp; Sidang Karya (Halaman 5)
              </label>
              <input
                type="text"
                value={draft.labelCoverPortfolio}
                onChange={(e) => updateField('labelCoverPortfolio', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Narasi Ringkas Sampul PDF (Halaman 1)
              </label>
              <textarea
                rows={2}
                value={draft.coverTagline}
                onChange={(e) => updateField('coverTagline', e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Motto Footer Halaman 2
              </label>
              <input
                type="text"
                value={draft.pesanPenutupHalaman2}
                onChange={(e) => updateField('pesanPenutupHalaman2', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Doa Penutup Footer Halaman 1 &amp; 5
              </label>
              <input
                type="text"
                value={draft.pesanPenutupHalaman6}
                onChange={(e) => updateField('pesanPenutupHalaman6', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Judul Blok Link Portofolio (Halaman 5)
              </label>
              <input
                type="text"
                value={draft.qrBannerTitle}
                onChange={(e) => updateField('qrBannerTitle', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Kota Pengesahan Tanda Tangan
              </label>
              <input
                type="text"
                value={draft.kotaTanggal}
                onChange={(e) => updateField('kotaTanggal', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Kalimat Penjelasan Blok Link Portofolio (Halaman 5)
              </label>
              <textarea
                rows={2}
                value={draft.qrBannerDescription}
                onChange={(e) => updateField('qrBannerDescription', e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Nomor WhatsApp Resmi
              </label>
              <input
                type="text"
                value={draft.whatsapp}
                onChange={(e) => updateField('whatsapp', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Instagram Resmi
              </label>
              <input
                type="text"
                value={draft.instagram}
                onChange={(e) => updateField('instagram', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Email Resmi
              </label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => updateField('email', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                Alamat Lengkap Lembaga
              </label>
              <input
                type="text"
                value={draft.alamat}
                onChange={(e) => updateField('alamat', e.target.value)}
                className="w-full h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          {/* Pejabat Pengesahan Rapor Resmi */}
          {activePeriod && (
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div>
                <h4 className="font-display font-bold text-slate-900 text-sm">
                  Pejabat Pengesahan Rapor Resmi ({activePeriod.semester} {activePeriod.tahunAkademik})
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih dari Data Master Guru atau ketik manual nama beserta gelar pejabat untuk e-Rapor Web, PDF Rapor, dan LPJ Magang.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <label className="block text-xs sm:text-sm font-semibold text-slate-800">
                    Kepala Unit MDA
                  </label>
                  <select
                    value={findMatchingTeacherId(activePeriod.kepalaUnitMda)}
                    onChange={(e) => handleSelectOfficialFromMaster('kepala', e.target.value)}
                    className="w-full h-10 px-3 py-1.5 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">-- Pilih dari Data Master Guru --</option>
                    {draftTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nama} — {t.kelasDiampu || t.jabatan}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={activePeriod.kepalaUnitMda ?? DEFAULT_KEPALA_UNIT_NAME}
                    onChange={(e) =>
                      updateActivePeriodField({ kepalaUnitMda: e.target.value })
                    }
                    placeholder={DEFAULT_KEPALA_UNIT_NAME}
                    className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <label className="block text-xs sm:text-sm font-semibold text-slate-800">
                    Mudir / Kepala Pesantren
                  </label>
                  <select
                    value={findMatchingTeacherId(activePeriod.mudirPesantren)}
                    onChange={(e) => handleSelectOfficialFromMaster('mudir', e.target.value)}
                    className="w-full h-10 px-3 py-1.5 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">-- Pilih dari Data Master Guru --</option>
                    {draftTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nama} — {t.kelasDiampu || t.jabatan}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={activePeriod.mudirPesantren ?? DEFAULT_MUDIR_NAME}
                    onChange={(e) =>
                      updateActivePeriodField({ mudirPesantren: e.target.value })
                    }
                    placeholder={DEFAULT_MUDIR_NAME}
                    className="w-full h-11 px-3.5 py-2 text-base sm:text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TEMA WARNA, LOGO & FOTO COVER */}
      {activeTab === 'tampilan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          <div className="lg:col-span-5 min-w-0 space-y-3">
            <div className="text-xs font-semibold text-slate-700">
              Pratinjau Langsung Sampul &amp; Identitas MDA
            </div>
            <div
              className="rounded-2xl p-6 text-white shadow-md relative overflow-hidden min-h-[280px] flex flex-col justify-between"
              style={{ background: selectedTheme.gradient }}
            >
              {draft.coverPhotoUrl && (
                <img
                  src={draft.coverPhotoUrl}
                  alt="Cover Preview"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
                />
              )}
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="inline-flex items-center justify-center bg-white rounded-xl px-3.5 py-2 shadow-sm">
                  <MdaLogo size="sm" customLogoUrl={draft.customLogoUrl} />
                </div>
                <div className="bg-[#1DF27A] text-slate-950 font-display font-bold text-xs px-3 py-1 rounded-full">
                  SEMESTER GASAL
                </div>
              </div>

              <div className="relative z-10 my-5 space-y-1.5">
                <div className="font-display font-extrabold text-xl leading-tight">
                  {draft.judulRapor}
                </div>
                <div className="text-xs sm:text-sm text-emerald-100 font-medium">
                  {draft.namaLembaga} · {draft.namaPesantren}
                </div>
                <div className="text-xs text-white/85 italic pt-1">
                  {draft.subjudulCompetence}
                </div>
              </div>

              <div className="relative z-10 bg-white/95 text-slate-900 rounded-xl px-3.5 py-2.5 text-xs font-medium flex flex-col gap-0.5">
                <div className="font-bold text-emerald-800">
                  {draft.whatsapp} · {draft.instagram}
                </div>
                <div className="text-slate-600 truncate">{draft.alamat}</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 min-w-0 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
            <div>
              <h3 className="font-display font-bold text-slate-900 text-base mb-3">
                Tema Warna Aksen Dashboard &amp; Rapor
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {THEME_OPTIONS.map((t) => {
                  const active = draft.accentTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, accentTheme: t.id })}
                      className={`text-left p-3.5 rounded-xl border transition-all ${
                        active
                          ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className="h-8 w-full rounded-lg mb-2.5"
                        style={{ background: t.gradient }}
                      />
                      <div className="text-sm font-bold text-slate-900">{t.name}</div>
                      <div className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {t.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                  Foto Latar Cover PDF (Halaman 1)
                </label>
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={draft.coverPhotoUrl}
                    onChange={(e) => updateField('coverPhotoUrl', e.target.value)}
                    placeholder="URL foto kegiatan santri..."
                    className="flex-1 min-w-0 h-11 px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                  <label className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 cursor-pointer shrink-0">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingField === 'cover' ? '...' : 'Unggah'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImagePick('cover', e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700">
                    Logo Lembaga Kustom (Opsional)
                  </label>
                  {draft.customLogoUrl && (
                    <button
                      type="button"
                      onClick={() => updateField('customLogoUrl', '')}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Reset ke Logo Asli MDA
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={draft.customLogoUrl}
                    onChange={(e) => updateField('customLogoUrl', e.target.value)}
                    placeholder="Kosongkan untuk logo asli MDA permanen"
                    className="flex-1 min-w-0 h-11 px-3.5 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                  <label className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 cursor-pointer shrink-0">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingField === 'logo' ? '...' : 'Unggah'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImagePick('logo', e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  Logo resmi MDA sudah tertanam permanen. Kosongkan kolom ini agar logo asli tampil konsisten di semua tautan &amp; perangkat.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TANDA TANGAN & STEMPEL E-RAPOR */}
      {activeTab === 'ttd' && (
        <div className="space-y-6 min-w-0">
          {/* Control Header + Live Preview Panel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-slate-900 text-base sm:text-lg">
                  Kolom Tanda Tangan Resmi e-Rapor (Auto-Crop &amp; Skala Optimal)
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
                  Setiap gambar tanda tangan dan stempel yang diunggah otomatis dipangkas ruang kosongnya, dibersihkan latar kertasnya, dan dipertajam tintanya agar tampil besar, tegas, dan proporsional pada e-Rapor Web maupun ekspor PDF.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveAll}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isBusy ? 'Menyimpan...' : 'Simpan TTD & Stempel'}</span>
              </button>
            </div>

            {(uploadNotice || syncError) && (
              <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-800 break-words space-y-1">
                {uploadNotice && <div>{uploadNotice}</div>}
                {syncError && (
                  <div>
                    <span className="font-bold">Gagal Sinkron Google Sheets: </span>
                    <span>{syncError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Signature Size Preset & Fine Slider */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">
                    Skala Ukuran Tanda Tangan di PDF &amp; Rapor
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Default <span className="font-semibold text-emerald-700">100% (Besar / Optimal)</span> mengisi ~75–80% tinggi kotak pengesahan seperti standar dokumen resmi.
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {[
                    { pct: 85, label: 'Sedang (85%)' },
                    { pct: 100, label: 'Besar / Optimal (100%)' },
                    { pct: 120, label: 'Ekstra Besar (120%)' },
                  ].map((preset) => {
                    const active = ttdScalePct === preset.pct;
                    return (
                      <button
                        key={preset.pct}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, ttdScalePct: preset.pct }))
                        }
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                          active
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-slate-200/80">
                <label
                  htmlFor="ttd-scale-slider"
                  className="text-xs sm:text-sm font-semibold text-slate-700 whitespace-nowrap shrink-0"
                >
                  Penyesuaian Halus:
                </label>
                <input
                  id="ttd-scale-slider"
                  type="range"
                  min={60}
                  max={140}
                  step={1}
                  value={ttdScalePct}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      ttdScalePct: Number(e.target.value) || 100,
                    }))
                  }
                  className="w-full flex-1 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                />
                <span className="text-sm font-bold text-emerald-700 tabular-nums w-14 sm:text-right shrink-0">
                  {ttdScalePct}%
                </span>
              </div>
            </div>

            {/* Live 3-Column Approval Table Preview */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-bold text-slate-900">
                  Pratinjau Langsung Kolom Pengesahan PDF Rapor
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {draftPeriods.length > 1 && (
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 overflow-x-auto max-w-full">
                      {draftPeriods.map((p) => {
                        const active = p.id === activePeriod?.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPeriodId(p.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {p.semester} {p.tahunAkademik}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {draftPeriods.length === 1 && activePeriod && (
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      Periode {activePeriod.semester} · {activePeriod.tahunAkademik}
                    </span>
                  )}
                </div>
              </div>

              {(() => {
                const factor = ttdScalePct / 100;
                const stampFactor = stempelScalePct / 100;
                const boxHeightPx = Math.round(78 * Math.max(0.85, Math.min(1.24, factor)));
                const imgHeightPx = Math.round(60 * factor);
                const imgMaxHeightPx = Math.round(64 * factor);
                const stampSizePx = Math.round(66 * stampFactor);

                return (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full min-w-[560px] border-collapse text-center text-xs bg-white">
                      <thead>
                        <tr className="bg-[#0E2228] text-white">
                          <th className="border-r border-slate-700 py-2.5 px-3 w-1/3 font-bold">
                            Kepala Unit MDA
                          </th>
                          <th className="border-r border-slate-700 py-2.5 px-3 w-1/3 font-bold">
                            Wali Kelas{selectedTeacher?.kelasDiampu ? ` (${selectedTeacher.kelasDiampu})` : ''}
                          </th>
                          <th className="py-2.5 px-3 w-1/3 font-bold">
                            Mudir / Kepala Pesantren
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border-r border-slate-200 py-3 px-3 align-bottom font-semibold text-slate-800">
                            <div
                              className="flex items-center justify-center mb-1.5"
                              style={{ height: `${boxHeightPx}px` }}
                            >
                              {activePeriod?.ttdKepalaUnitUrl ? (
                                <EnhancedSignatureImage
                                  src={activePeriod.ttdKepalaUnitUrl}
                                  alt="TTD Kepala Unit MDA"
                                  mode="signature"
                                  className="object-contain select-none"
                                  style={{
                                    height: `${imgHeightPx}px`,
                                    maxHeight: `${imgMaxHeightPx}px`,
                                    maxWidth: '175px',
                                    width: 'auto',
                                  }}
                                />
                              ) : (
                                <span className="text-xs font-normal text-slate-400">
                                  Belum diunggah
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-slate-900">
                              ( {resolveKepalaUnitName(activePeriod?.kepalaUnitMda)} )
                            </div>
                          </td>

                          <td className="border-r border-slate-200 py-3 px-3 align-bottom font-semibold text-slate-800">
                            <div
                              className="flex items-center justify-center mb-1.5"
                              style={{ height: `${boxHeightPx}px` }}
                            >
                              {selectedTeacher?.ttdUrl ? (
                                <EnhancedSignatureImage
                                  src={selectedTeacher.ttdUrl}
                                  alt="TTD Wali Kelas"
                                  mode="signature"
                                  className="object-contain select-none"
                                  style={{
                                    height: `${imgHeightPx}px`,
                                    maxHeight: `${imgMaxHeightPx}px`,
                                    maxWidth: '175px',
                                    width: 'auto',
                                  }}
                                />
                              ) : (
                                <span className="text-xs font-normal text-slate-400">
                                  Belum diunggah
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-slate-900">
                              ( {selectedTeacher?.nama || 'Wali Kelas'} )
                            </div>
                          </td>

                          <td className="py-3 px-3 align-bottom font-semibold text-slate-800">
                            <div
                              className="relative flex items-center justify-center mb-1.5"
                              style={{ height: `${boxHeightPx}px` }}
                            >
                              {draft.stempelUrl && draft.stempelUrl.trim() !== '' && stempelOnMudir && (
                                <EnhancedSignatureImage
                                  src={draft.stempelUrl}
                                  alt="Stempel Lembaga"
                                  mode="stamp"
                                  maxWidth={240}
                                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 object-contain pointer-events-none bg-transparent mix-blend-multiply opacity-90 z-10 select-none"
                                  style={{
                                    width: `${stampSizePx}px`,
                                    height: `${stampSizePx}px`,
                                  }}
                                />
                              )}
                              {activePeriod?.ttdMudirUrl ? (
                                <EnhancedSignatureImage
                                  src={activePeriod.ttdMudirUrl}
                                  alt="TTD Mudir Pesantren"
                                  mode="signature"
                                  className="relative z-20 object-contain bg-transparent select-none"
                                  style={{
                                    height: `${imgHeightPx}px`,
                                    maxHeight: `${imgMaxHeightPx}px`,
                                    maxWidth: '175px',
                                    width: 'auto',
                                  }}
                                />
                              ) : (
                                <span className="relative z-20 text-xs font-normal text-slate-400">
                                  Belum diunggah
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-slate-900">
                              ( {resolveMudirName(activePeriod?.mudirPesantren)} )
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 4 Upload Cards Grid: Mudir, Kepala Unit, Wali Kelas, Stempel Lembaga */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
            {/* Card 1: Mudir / Kepala Pesantren */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-2.5">
                <div>
                  <div className="text-xs font-bold text-emerald-700">
                    Mudir / Kepala Pesantren
                  </div>
                  <div className="font-display font-bold text-sm sm:text-base text-slate-900 mt-0.5 truncate">
                    {resolveMudirName(activePeriod?.mudirPesantren)}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Pilih dari Data Master Guru
                    </label>
                    <select
                      value={findMatchingTeacherId(activePeriod?.mudirPesantren)}
                      disabled={!activePeriod}
                      onChange={(e) => handleSelectOfficialFromMaster('mudir', e.target.value)}
                      className="w-full h-10 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-900 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500"
                    >
                      <option value="">-- Pilih dari Master Guru / Ketik Manual --</option>
                      {draftTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nama} — {t.kelasDiampu || t.jabatan}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nama &amp; Gelar (Dapat Diedit)
                    </label>
                    <input
                      type="text"
                      disabled={!activePeriod}
                      value={activePeriod?.mudirPesantren ?? DEFAULT_MUDIR_NAME}
                      onChange={(e) =>
                        updateActivePeriodField({ mudirPesantren: e.target.value })
                      }
                      placeholder={DEFAULT_MUDIR_NAME}
                      className="w-full h-10 px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center p-3 overflow-hidden">
                {activePeriod?.ttdMudirUrl ? (
                  <EnhancedSignatureImage
                    src={activePeriod.ttdMudirUrl}
                    alt="Preview TTD Mudir"
                    mode="signature"
                    className="max-h-20 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada tanda tangan</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>
                    {uploadingField === 'mudir'
                      ? 'Memproses...'
                      : activePeriod?.ttdMudirUrl
                        ? 'Ganti TTD'
                        : 'Unggah TTD'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingField !== null || !activePeriod}
                    onChange={(e) => handleSignatureAssetPick('mudir', e)}
                    className="hidden"
                  />
                </label>
                {activePeriod?.ttdMudirUrl && (
                  <button
                    type="button"
                    aria-label="Hapus TTD Mudir"
                    onClick={() => handleRemoveSignatureAsset('mudir')}
                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Card 2: Kepala Unit MDA */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-2.5">
                <div>
                  <div className="text-xs font-bold text-emerald-700">
                    Kepala Unit MDA
                  </div>
                  <div className="font-display font-bold text-sm sm:text-base text-slate-900 mt-0.5 truncate">
                    {resolveKepalaUnitName(activePeriod?.kepalaUnitMda)}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Pilih dari Data Master Guru
                    </label>
                    <select
                      value={findMatchingTeacherId(activePeriod?.kepalaUnitMda)}
                      disabled={!activePeriod}
                      onChange={(e) => handleSelectOfficialFromMaster('kepala', e.target.value)}
                      className="w-full h-10 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-900 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500"
                    >
                      <option value="">-- Pilih dari Master Guru / Ketik Manual --</option>
                      {draftTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nama} — {t.kelasDiampu || t.jabatan}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nama &amp; Gelar (Dapat Diedit)
                    </label>
                    <input
                      type="text"
                      disabled={!activePeriod}
                      value={activePeriod?.kepalaUnitMda ?? DEFAULT_KEPALA_UNIT_NAME}
                      onChange={(e) =>
                        updateActivePeriodField({ kepalaUnitMda: e.target.value })
                      }
                      placeholder={DEFAULT_KEPALA_UNIT_NAME}
                      className="w-full h-10 px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center p-3 overflow-hidden">
                {activePeriod?.ttdKepalaUnitUrl ? (
                  <EnhancedSignatureImage
                    src={activePeriod.ttdKepalaUnitUrl}
                    alt="Preview TTD Kepala Unit MDA"
                    mode="signature"
                    className="max-h-20 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada tanda tangan</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>
                    {uploadingField === 'kepala'
                      ? 'Memproses...'
                      : activePeriod?.ttdKepalaUnitUrl
                        ? 'Ganti TTD'
                        : 'Unggah TTD'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingField !== null || !activePeriod}
                    onChange={(e) => handleSignatureAssetPick('kepala', e)}
                    className="hidden"
                  />
                </label>
                {activePeriod?.ttdKepalaUnitUrl && (
                  <button
                    type="button"
                    aria-label="Hapus TTD Kepala Unit MDA"
                    onClick={() => handleRemoveSignatureAsset('kepala')}
                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Card 3: Wali Kelas */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-2">
                <div className="text-xs font-bold text-emerald-700">
                  Wali Kelas (Pilih Guru / Kelas)
                </div>
                <select
                  value={selectedTeacher?.id || ''}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="w-full h-10 px-3 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                >
                  {draftTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nama} — {t.kelasDiampu || t.jabatan}
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center p-3 overflow-hidden">
                {selectedTeacher?.ttdUrl ? (
                  <EnhancedSignatureImage
                    src={selectedTeacher.ttdUrl}
                    alt="Preview TTD Wali Kelas"
                    mode="signature"
                    className="max-h-20 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada tanda tangan</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>
                    {uploadingField === 'wali'
                      ? 'Memproses...'
                      : selectedTeacher?.ttdUrl
                        ? 'Ganti TTD'
                        : 'Unggah TTD'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingField !== null || !selectedTeacher}
                    onChange={(e) => handleSignatureAssetPick('wali', e)}
                    className="hidden"
                  />
                </label>
                {selectedTeacher?.ttdUrl && (
                  <button
                    type="button"
                    aria-label="Hapus TTD Wali Kelas"
                    onClick={() => handleRemoveSignatureAsset('wali')}
                    className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Card 4: Stempel Lembaga / Pesantren */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <Stamp className="w-3.5 h-3.5 shrink-0" />
                  <span>Stempel Lembaga / Pesantren</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Mendukung PNG transparan atau JPG (latar kertas dibersihkan otomatis).
                </div>
              </div>

              <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center p-3 overflow-hidden">
                {draft.stempelUrl ? (
                  <EnhancedSignatureImage
                    src={draft.stempelUrl}
                    alt="Preview Stempel Lembaga"
                    mode="stamp"
                    maxWidth={240}
                    className="max-h-22 max-w-full object-contain mix-blend-multiply"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Belum ada stempel diunggah</span>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <label className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>
                      {uploadingField === 'stempel'
                        ? 'Memproses...'
                        : draft.stempelUrl
                          ? 'Ganti Stempel'
                          : 'Unggah Stempel'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingField !== null}
                      onChange={(e) => handleSignatureAssetPick('stempel', e)}
                      className="hidden"
                    />
                  </label>
                  {draft.stempelUrl && (
                    <button
                      type="button"
                      aria-label="Hapus Stempel Lembaga"
                      onClick={() => handleRemoveSignatureAsset('stempel')}
                      className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <label
                      htmlFor="stempel-scale-slider"
                      className="text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                    >
                      Ukuran Stempel:
                    </label>
                    <input
                      id="stempel-scale-slider"
                      type="range"
                      min={70}
                      max={130}
                      step={1}
                      value={stempelScalePct}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          stempelScalePct: Number(e.target.value) || 100,
                        }))
                      }
                      className="w-full flex-1 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                    />
                    <span className="text-xs font-bold text-emerald-700 tabular-nums w-10 text-right shrink-0">
                      {stempelScalePct}%
                    </span>
                  </div>

                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                    <span className="text-xs font-semibold text-slate-700">
                      Tempelkan Stempel di Kolom Mudir
                    </span>
                    <input
                      type="checkbox"
                      checked={stempelOnMudir}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          stempelOnMudir: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
