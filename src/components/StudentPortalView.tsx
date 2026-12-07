import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderGit2,
  Link2,
  Lock,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import {
  BrandingTemplateConfig,
  MdaDatabase,
  PortfolioMediaItem,
} from '../types/mda';
import {
  filterActiveDigitalSkills,
  formatRupiah,
  generateParentPortfolioNarrative,
  getGoogleDriveDownloadUrl,
  getKategoriPredikat,
  getStudentPortfolioLinks,
  groupPortfolioProjects,
  hitungRataRataDigital,
  hitungRataRataDiniyah,
  resolveTanggalRapor,
} from '../utils/grading';
import {
  compressImageToDataUrl,
  normalizeDisplayImageUrl,
} from '../utils/imageHelper';
import { resolveKepalaUnitName, resolveMudirName } from '../utils/officials';
import { getThemeStyles, mergeTemplateConfig } from '../utils/theme';
import {
  RadarFivePillarsChart,
  SemesterProgressChart,
  TrendSeriesPoint,
} from './Charts';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';
import { MdaLogo, PortfolioArtwork, StudentAvatar } from './MdaLogo';
import { TahfidzJuzDonutChart } from './TahfidzJuzDonutChart';

interface StudentPortalViewProps {
  db: MdaDatabase;
  studentId: string;
  selectedYear: string;
  selectedSemester: 'Gasal' | 'Genap';
  allowStudentSwitch: boolean;
  templateConfig?: BrandingTemplateConfig;
  onSelectStudent: (id: string) => void;
  onUpdateStudentPhoto?: (studentId: string, fotoUrl: string) => void;
  onUploadPhotoToDrive?: (file: File) => Promise<string | null>;
  onOpenPrint: (studentId: string) => void;
  onOpenPortfolio: (studentId: string) => void;
}

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  db,
  studentId,
  selectedYear,
  selectedSemester,
  allowStudentSwitch,
  templateConfig,
  onSelectStudent,
  onUpdateStudentPhoto,
  onUploadPhotoToDrive,
  onOpenPrint,
  onOpenPortfolio,
}) => {
  const [copiedKey, setCopiedKey] = useState<'link1' | 'link2' | 'link3' | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [previewMedia, setPreviewMedia] = useState<{
    item: PortfolioMediaItem;
    title: string;
    jenis: string;
  } | null>(null);

  const tpl = mergeTemplateConfig(templateConfig || db.templateConfig, DEFAULT_TEMPLATE_CONFIG);
  const theme = getThemeStyles(tpl.accentTheme);

  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) || db.students[0],
    [db.students, studentId]
  );

  const studentReports = useMemo(() => {
    if (!student) return [];
    return db.reports
      .filter((r) => r.studentId === student.id)
      .sort((a, b) => {
        const keyA = `${a.tahunAkademik}-${a.semester === 'Gasal' ? '1' : '2'}`;
        const keyB = `${b.tahunAkademik}-${b.semester === 'Gasal' ? '1' : '2'}`;
        return keyA.localeCompare(keyB);
      });
  }, [db.reports, student]);

  const currentReport = useMemo(() => {
    return (
      studentReports.find(
        (r) => r.tahunAkademik === selectedYear && r.semester === selectedSemester
      ) || studentReports[studentReports.length - 1]
    );
  }, [studentReports, selectedYear, selectedSemester]);

  const previousReport = useMemo(() => {
    if (!currentReport) return undefined;
    const idx = studentReports.findIndex((r) => r.id === currentReport.id);
    return idx > 0 ? studentReports[idx - 1] : undefined;
  }, [studentReports, currentReport]);

  const activePeriod = useMemo(
    () =>
      db.periods.find(
        (p) =>
          p.tahunAkademik === (currentReport?.tahunAkademik || selectedYear) &&
          p.semester === (currentReport?.semester || selectedSemester)
      ) ||
      db.periods.find((p) => p.isActive) ||
      db.periods[0],
    [db.periods, currentReport, selectedYear, selectedSemester]
  );

  const waliTeacher = useMemo(
    () =>
      db.teachers.find(
        (t) =>
          t.id === student?.waliKelasId ||
          t.nama.trim().toLowerCase() === (student?.waliKelasNama || '').trim().toLowerCase()
      ),
    [db.teachers, student]
  );

  const trendData: TrendSeriesPoint[] = useMemo(() => {
    return studentReports.map((r) => {
      const avg =
        Math.round(
          ((r.pilar.penguasaanMultimedia +
            r.pilar.diniyahPembelajaran +
            r.pilar.tahfidzulQuran +
            r.pilar.characterBuilding) /
            4) *
            10
        ) / 10;
      return {
        label: `${r.semester} ${r.tahunAkademik}`,
        multimedia: r.pilar.penguasaanMultimedia,
        diniyah: r.pilar.diniyahPembelajaran,
        tahfidz: r.pilar.tahfidzulQuran,
        character: r.pilar.characterBuilding,
        rataRata: avg,
      };
    });
  }, [studentReports]);

  const studentProjects = useMemo(
    () => groupPortfolioProjects(db.portfolios.filter((p) => p.studentId === student?.id)),
    [db.portfolios, student]
  );

  const portfolioLinks = useMemo(
    () =>
      student
        ? getStudentPortfolioLinks(student, db.spreadsheetId)
        : { sidangUrl: '', behanceUrl: '', pdfUrl: '', pdfSubject: '' },
    [student, db.spreadsheetId]
  );

  const qrTargetUrl = portfolioLinks.pdfUrl || portfolioLinks.behanceUrl || '';

  useEffect(() => {
    let cancelled = false;
    if (!qrTargetUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrTargetUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0E2228', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrTargetUrl]);

  const effectivePortfolioSummary = useMemo(() => {
    const manual = (currentReport?.ringkasanPortofolio || '').trim();
    if (manual) return manual;
    return generateParentPortfolioNarrative({
      report: currentReport,
      projects: studentProjects,
    });
  }, [currentReport, studentProjects]);

  if (!student || !currentReport) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
        Laporan hasil belajar untuk santri ini belum tersedia pada semester terpilih.
      </div>
    );
  }

  const diniyahAvg = hitungRataRataDiniyah(currentReport.diniyah);
  const activeDigitalSkills = filterActiveDigitalSkills(currentReport.skillDigital);
  const digitalAvg = hitungRataRataDigital(activeDigitalSkills);

  const handleCopySpecificLink = async (
    key: 'link1' | 'link2' | 'link3',
    urlToCopy: string
  ) => {
    if (!urlToCopy) return;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateStudentPhoto) return;
    setUploadingPhoto(true);
    try {
      let url: string | null = null;
      if (onUploadPhotoToDrive) {
        url = await onUploadPhotoToDrive(file);
      }
      if (!url) {
        url = await compressImageToDataUrl(file, 360, 0.84);
      }
      if (url) {
        onUpdateStudentPhoto(student.id, url);
      }
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-4 min-w-0 max-w-full">
      {/* Mobile Quick Section Jump Bar */}
      <div className="sm:hidden -mx-1 px-1 flex items-center gap-2 overflow-x-auto pb-1">
        {[
          ['sec-identitas', 'Identitas'],
          ['sec-pilar', '5 Pilar'],
          ['sec-tahfidz', 'Tahfidz & Karakter'],
          ['sec-akademik', 'Diniyah & Skill'],
          ['sec-catatan', 'Catatan Wali'],
          ['sec-pengesahan', 'Pengesahan'],
          ['sec-karya', `Hasil Karya (${studentProjects.length})`],
        ].map(([targetId, label]) => (
          <button
            key={targetId}
            type="button"
            onClick={() => scrollToSection(targetId)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap shrink-0 shadow-2xs"
          >
            {label}
          </button>
        ))}
      </div>

      {/* MDA Branded Top Competence Banner & Student Identity Card */}
      <div
        id="sec-identitas"
        className="rounded-2xl overflow-hidden border border-emerald-200 shadow-xs scroll-mt-20"
        style={{ backgroundColor: theme.pageTint }}
      >
        {/* MDA Gradient Strip Header */}
        <div
          className="px-4 sm:px-6 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          style={{ background: theme.bannerGradient }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="inline-flex items-center justify-center bg-white rounded-xl px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-xs shrink-0">
              <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display font-extrabold text-base sm:text-lg leading-tight break-words">
                {tpl.subjudulCompetence}
              </div>
              <div className="text-xs sm:text-sm text-emerald-100 truncate">
                {tpl.namaLembaga} · {tpl.namaPesantren}
              </div>
            </div>
          </div>

          {!allowStudentSwitch && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/35 border border-white/25 text-xs sm:text-sm font-semibold text-white self-start sm:self-auto">
              <Lock className="w-3.5 h-3.5 text-[#1DF27A] shrink-0" />
              <span className="truncate">Akses Privat Wali · {student.nama}</span>
            </div>
          )}
        </div>

        {/* Clean Responsive Student Identity Layout */}
        <div className="p-5 sm:p-6 bg-white/90 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 flex-1 min-w-0">
            {/* Avatar + Direct Photo Upload Button */}
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              <StudentAvatar
                name={student.nama}
                fotoUrl={student.fotoUrl}
                className="w-24 h-28 sm:w-28 sm:h-32 text-2xl shadow-xs"
              />
              {allowStudentSwitch && onUpdateStudentPhoto && (
                <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-50 text-xs sm:text-sm font-semibold text-emerald-800 cursor-pointer transition-colors">
                  <Camera className="w-4 h-4" />
                  <span>{uploadingPhoto ? 'Mengunggah...' : 'Ubah Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* Identity Details Grid */}
            <div className="w-full min-w-0 space-y-3 text-left">
              <div className="text-center sm:text-left">
                <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                  Nama Lengkap Santri
                </div>
                {allowStudentSwitch ? (
                  <select
                    value={student.id}
                    onChange={(e) => onSelectStudent(e.target.value)}
                    className="mt-1 min-h-[44px] font-display font-extrabold text-xl sm:text-2xl text-slate-950 bg-transparent border-b border-dashed border-emerald-400 focus:outline-none focus:border-emerald-600 pr-4 w-full sm:w-auto max-w-full min-w-0 truncate"
                  >
                    {db.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama}
                      </option>
                    ))}
                  </select>
                ) : (
                  <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-950 leading-tight mt-0.5 break-words">
                    {student.nama}
                  </h1>
                )}
                <div className="font-mono font-bold text-xs sm:text-sm text-emerald-700 mt-1">
                  ID: {student.nisnMda}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-slate-100">
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                    Program &amp; Kelas
                  </div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5">
                    {student.program}
                  </div>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                    Semester &amp; Tahun Akademik
                  </div>
                  <div className="text-sm font-medium text-slate-700 mt-0.5">
                    Semester {currentReport.semester} · TA {currentReport.tahunAkademik}
                  </div>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                    Wali Kelas
                  </div>
                  <div className="text-sm font-semibold text-slate-800 mt-0.5">
                    {student.waliKelasNama}
                  </div>
                </div>

                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                    Tanggal Pembagian Rapor
                  </div>
                  <div className="text-sm text-slate-700 mt-0.5 tabular-nums">
                    {resolveTanggalRapor(
                      currentReport.tanggalRapor,
                      currentReport.semester,
                      currentReport.tahunAkademik
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                    Keputusan Semester
                  </div>
                  <div className="text-sm font-bold text-emerald-700 mt-0.5">
                    {currentReport.keputusanSemester}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPrint(student.id)}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0E2228] text-white hover:bg-slate-800 text-sm font-semibold"
            >
              <Printer className="w-4 h-4 text-[#1DF27A] shrink-0" />
              <span>Cetak / Ekspor PDF Rapor</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPortfolio(student.id)}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-white text-slate-800 hover:bg-emerald-50 text-sm font-semibold"
            >
              <FolderGit2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Buka Semua Portofolio ({studentProjects.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* MDA 5-Pillar Horizontal Mint Progress Bars (Matching PDF Page 2) */}
      <div
        id="sec-pilar"
        className="border border-emerald-200 rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-20"
        style={{ backgroundColor: theme.pageTint }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div
              className="inline-block text-slate-950 font-display font-extrabold text-xs px-3.5 py-1 rounded-full mb-2"
              style={{ backgroundColor: theme.sectionSky }}
            >
              RINGKASAN CAPAIAN 5 PILAR
            </div>
            <h2 className="font-display font-bold text-slate-900 text-lg sm:text-xl">
              Capaian Kompetensi {student.nama}
            </h2>
          </div>
          <div className="text-xs sm:text-sm text-slate-600 italic">
            Semester {currentReport.semester} TA {currentReport.tahunAkademik}
          </div>
        </div>

        <div className="space-y-3">
          {[
            ['Penguasaan Multimedia', currentReport.pilar.penguasaanMultimedia],
            ['Diniyah dan Pembelajaran', currentReport.pilar.diniyahPembelajaran],
            ["Tahfidzul Qur'an", currentReport.pilar.tahfidzulQuran],
            ['Kesantrian dan Keasramaan', currentReport.pilar.kesantrianKeasramaan],
            ['Character Building', currentReport.pilar.characterBuilding],
          ].map(([label, pct]) => (
            <div key={label as string} className="flex items-center gap-2.5 sm:gap-3">
              <div className="relative flex-1 h-10 bg-white rounded-full border border-emerald-200 overflow-hidden flex items-center">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: theme.barTrack,
                  }}
                />
                <span className="absolute left-3.5 sm:left-4 text-xs sm:text-sm font-bold text-slate-900 truncate pr-2">
                  {label}
                </span>
              </div>
              <div
                className="w-16 sm:w-[72px] h-10 text-white rounded-full flex items-center justify-center font-mono text-sm font-bold tabular-nums shrink-0"
                style={{ backgroundColor: theme.darkPill }}
              >
                {pct}%
              </div>
            </div>
          ))}
        </div>

        {/* 6 MDA KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
          {[
            ['Character Building', `${currentReport.kpiMda.characterBuildingCount}`],
            ['Multimedia Project', `${currentReport.kpiMda.multimediaProjectCount}`],
            ['Client Project', `${currentReport.kpiMda.clientProjectCount}`],
            ['MDA Mengajar', `${currentReport.kpiMda.mdaMengajarCount}x`],
            ['Income', formatRupiah(currentReport.kpiMda.incomeRp)],
            ['Produksi Konten', `${currentReport.kpiMda.produksiKontenCount}`],
          ].map(([title, val]) => (
            <div
              key={title}
              className="bg-white border border-emerald-100 rounded-xl p-3.5 flex flex-col justify-between gap-2 text-center"
            >
              <div className="text-xs font-semibold text-slate-700">{title}</div>
              <div className="bg-[#1DF27A] text-slate-950 font-mono font-bold text-xs sm:text-sm py-1.5 px-2.5 rounded-full tabular-nums truncate">
                {val}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5 Pillars Radar + Multi-Semester Growth Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
        <div className="lg:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="font-display font-bold text-slate-900 text-lg">
            Grafik Radar 5 Pilar
          </h2>
          <p className="text-sm text-slate-500 mb-3 mt-0.5">
            Perbandingan kompetensi semester aktif vs sebelumnya
          </p>
          <RadarFivePillarsChart
            current={currentReport.pilar}
            previous={previousReport?.pilar}
            currentLabel={`${currentReport.semester} ${currentReport.tahunAkademik}`}
            previousLabel={
              previousReport
                ? `${previousReport.semester} ${previousReport.tahunAkademik}`
                : undefined
            }
          />
        </div>

        <div className="lg:col-span-7 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-slate-900 text-lg">
              {tpl.portalTrendTitle}
            </h2>
            <p className="text-sm text-slate-500 mb-4 mt-0.5">
              {tpl.portalTrendSubtitle}
            </p>
            <SemesterProgressChart data={trendData} />
          </div>
        </div>
      </div>

      {/* Tahfidz + Sikap & Character Building */}
      <div id="sec-tahfidz" className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 scroll-mt-20 min-w-0">
        <div className="lg:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-slate-900 text-lg inline-flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Tahfidz Al-Qur’an</span>
            </h2>
            <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums shrink-0">
              {currentReport.tahfidz.nilaiAkhir} ({currentReport.tahfidz.predikat})
            </span>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            {[
              ['Total Hafalan', currentReport.tahfidz.totalHafalan],
              ['Capaian Semester Ini', currentReport.tahfidz.capaianSemesterIni],
              ['Total Juziyah', currentReport.tahfidz.totalJuziyah],
              ['Setoran Ziyadah', currentReport.tahfidz.totalSetoranZiyadah],
              ['Total Murojaah', currentReport.tahfidz.totalMurojaah],
            ].map(([lbl, val]) => (
              <div key={lbl} className="py-2.5 flex items-center justify-between gap-2">
                <span className="font-normal text-slate-600">{lbl}</span>
                <span className="font-bold text-slate-950 text-right tabular-nums">{val || '—'}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            {[
              ['Kelancaran', currentReport.tahfidz.kelancaran],
              ['Tajwid', currentReport.tahfidz.tajwid],
              ['Makhraj', currentReport.tahfidz.makhrajFashahah],
              ['Ketepatan Ayat', currentReport.tahfidz.ketepatanAyat],
            ].map(([lbl, score]) => (
              <div
                key={lbl as string}
                className="p-3 rounded-xl bg-[#E8FAF3] border border-emerald-100 flex items-center justify-between text-xs sm:text-sm"
              >
                <span className="text-slate-700 font-medium">{lbl}</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {score}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-3.5 sm:p-4 flex flex-col min-[420px]:flex-row min-[420px]:items-center justify-between gap-3.5">
            <div className="flex-1 min-w-0 text-sm text-slate-700 leading-relaxed">
              <span className="font-bold text-slate-900">Deskripsi capaian tahfidz:</span>{' '}
              <span>{currentReport.tahfidz.deskripsi || '—'}</span>
            </div>
            <div className="shrink-0 pt-3 min-[420px]:pt-0 min-[420px]:pl-3.5 border-t min-[420px]:border-t-0 min-[420px]:border-l border-emerald-200 flex items-center">
              <TahfidzJuzDonutChart
                tahfidz={currentReport.tahfidz}
                accentColor={tpl.accentTheme === 'darul-forest' ? '#0D9488' : '#0284C7'}
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display font-bold text-slate-900 text-lg">
            Sikap, Karakter &amp; Program Character Building
          </h2>

          {/* Mobile Stacked Attitude Cards */}
          <div className="space-y-2.5 md:hidden">
            {currentReport.sikap.map((s) => (
              <div
                key={s.aspek}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{s.aspek}</span>
                  <span className="font-mono text-xs font-bold text-emerald-700 shrink-0">
                    {s.predikat} · {getKategoriPredikat(s.predikat)}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{s.deskripsi}</p>
              </div>
            ))}
          </div>

          {/* Desktop Attitude Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-white text-xs sm:text-sm" style={{ backgroundColor: theme.darkPill }}>
                  <th className="py-2.5 px-3.5">Aspek Sikap</th>
                  <th className="py-2.5 px-3.5 w-36">Predikat</th>
                  <th className="py-2.5 px-3.5">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentReport.sikap.map((s) => (
                  <tr key={s.aspek}>
                    <td className="py-2.5 px-3.5 font-medium text-slate-800">{s.aspek}</td>
                    <td className="py-2.5 px-3.5 font-mono font-bold text-emerald-700">
                      {s.predikat} · {getKategoriPredikat(s.predikat)}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 leading-relaxed">{s.deskripsi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="font-display font-bold text-base text-slate-950">
              Program Character Building
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {currentReport.characterPrograms.map((c) => (
                <div
                  key={c.kegiatan}
                  className="p-3.5 rounded-xl bg-[#E8FAF3] border border-emerald-200/80 text-xs sm:text-sm"
                >
                  <div className="font-bold text-slate-950 leading-snug">{c.kegiatan}</div>
                  <div className="text-slate-700 mt-1.5 leading-relaxed">
                    {c.keterangan || '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Diniyah & Skill Digital (Responsive Mobile Cards + Desktop Tables) */}
      <div id="sec-akademik" className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 scroll-mt-20 min-w-0">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-slate-900 text-base sm:text-lg">
              Mata Pelajaran Diniyah
            </h3>
            <span className="font-mono text-xs sm:text-sm font-bold text-emerald-700 tabular-nums shrink-0">
              Rata-rata: {diniyahAvg}
            </span>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {currentReport.diniyah.map((d) => (
              <div key={d.no} className="p-4 space-y-1.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{d.mataPelajaran}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{d.kitabMateri}</div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-bold text-base text-slate-900 tabular-nums">
                      {d.nilai} ({d.predikat})
                    </div>
                    <div className="text-xs text-emerald-700 font-sans font-semibold">
                      KKM {d.kkm} · {d.nilai >= d.kkm ? 'Tuntas' : 'Bimbingan'}
                    </div>
                  </div>
                </div>
                {d.deskripsi && <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{d.deskripsi}</p>}
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="text-white text-xs sm:text-sm" style={{ backgroundColor: theme.darkPill }}>
                <th className="py-3 px-4">Mapel &amp; Kitab</th>
                <th className="py-3 px-3 text-right">KKM</th>
                <th className="py-3 px-3 text-right">Nilai</th>
                <th className="py-3 px-4">Predikat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentReport.diniyah.map((d) => (
                <tr key={d.no}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{d.mataPelajaran}</div>
                    <div className="text-xs text-slate-500">{d.kitabMateri}</div>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {d.kkm}
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums">
                    {d.nilai}
                  </td>
                  <td className="py-3 px-4 font-semibold text-emerald-700">
                    {d.predikat} · {d.nilai >= d.kkm ? 'Tuntas' : 'Perlu Bimbingan'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-slate-900 text-base sm:text-lg">
              Kompetensi Skill Digital
            </h3>
            <span className="font-mono text-xs sm:text-sm font-bold text-emerald-700 tabular-nums shrink-0">
              Rata-rata: {digitalAvg}
            </span>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {activeDigitalSkills
              .filter((s) => s.nilaiAkhir > 0)
              .map((s) => (
                <div key={s.no} className="p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{s.materiSkill}</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {s.nilaiAkhir} ({s.predikat})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl">
                    <div>
                      Pengetahuan:{' '}
                      <strong className="font-mono text-slate-900">{s.pengetahuan}</strong>
                    </div>
                    <div>
                      Keterampilan:{' '}
                      <strong className="font-mono text-slate-900">{s.keterampilan}</strong>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="text-white text-xs sm:text-sm" style={{ backgroundColor: theme.darkPill }}>
                <th className="py-3 px-4">Materi Skill</th>
                <th className="py-3 px-3 text-right">Pengetahuan</th>
                <th className="py-3 px-3 text-right">Keterampilan</th>
                <th className="py-3 px-4 text-right">Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeDigitalSkills
                .filter((s) => s.nilaiAkhir > 0)
                .map((s) => (
                  <tr key={s.no}>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {s.materiSkill}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {s.pengetahuan}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {s.keterampilan}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-700 tabular-nums">
                      {s.nilaiAkhir} ({s.predikat})
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      {/* Catatan Wali Kelas */}
      <div id="sec-catatan" className="space-y-5 sm:space-y-6 scroll-mt-20 min-w-0">
        <div className="min-w-0 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3.5 text-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="font-display font-bold text-slate-900 text-lg">
              Catatan Wali Kelas &amp; Kehadiran
            </h3>
            <div className="font-mono text-xs sm:text-sm text-slate-600 tabular-nums">
              Sakit: {currentReport.kehadiran.sakit} hr · Izin: {currentReport.kehadiran.izin} hr ·
              Alpa: {currentReport.kehadiran.alpa} hr
            </div>
          </div>

          <div className="space-y-2.5 text-slate-700 leading-relaxed">
            <p>
              <strong className="text-slate-900">Perkembangan:</strong>{' '}
              {currentReport.catatanWali.perkembangan}
            </p>
            <p>
              <strong className="text-slate-900">Kekuatan:</strong>{' '}
              {currentReport.catatanWali.kekuatan}
            </p>
            <p>
              <strong className="text-slate-900">Saran Semester Depan:</strong>{' '}
              {currentReport.catatanWali.saranSemesterDepan}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-emerald-950 italic leading-relaxed">
            “{currentReport.catatanWali.pesanSingkat}”
          </div>
        </div>

        {/* Perkembangan Karya & Kompetensi (Bahasa Orang Tua) + 2 Link & QR Code */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 min-w-0">
          <div className="lg:col-span-7 min-w-0 bg-white border border-emerald-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-3.5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-3">
                <div className="inline-flex items-center gap-2 text-emerald-800 font-display font-bold text-base sm:text-lg">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Perkembangan Karya &amp; Kompetensi</span>
                </div>
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                  {currentReport.semester} {currentReport.tahunAkademik}
                </span>
              </div>
              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">
                {effectivePortfolioSummary}
              </div>
            </div>
            <div className="text-xs text-slate-500 pt-2.5 border-t border-slate-100">
              Rangkuman capaian praktik, proyek, dan kompetensi digital ananda selama 1 semester.
            </div>
          </div>

          <div
            className="lg:col-span-5 min-w-0 text-white rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            style={{ backgroundColor: theme.darkPill }}
          >
            <div className="space-y-3.5 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[#1DF27A] text-xs font-semibold">
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span>Akses Karya Online</span>
                  </div>
                  <h3 className="font-display font-bold text-lg break-words mt-1">
                    {tpl.portalQrTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1 break-words">
                    {tpl.portalQrDescription}
                  </p>
                </div>

                {qrTargetUrl && qrDataUrl && (
                  <div className="shrink-0 flex flex-col items-center gap-1.5">
                    <div className="w-20 h-20 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center">
                      <img
                        src={qrDataUrl}
                        alt="QR Code Portofolio Santri"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <span className="text-xs text-emerald-200 font-semibold text-center leading-tight max-w-[96px]">
                      Scan untuk lihat semua karya
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {/* Link 1: Portofolio Behance / Google Drive */}
                {(() => {
                  const portfolioDownloadUrl = getGoogleDriveDownloadUrl(
                    portfolioLinks.behanceUrl
                  );
                  return (
                    <div className="rounded-xl bg-white/10 border border-white/15 p-3 space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold uppercase tracking-wide text-[#1DF27A]">
                          1. Link Portofolio (Behance)
                        </span>
                        {portfolioLinks.behanceUrl && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopySpecificLink('link2', portfolioLinks.behanceUrl)
                              }
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
                            >
                              {copiedKey === 'link2' ? (
                                <Check className="w-3.5 h-3.5 text-[#1DF27A]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === 'link2' ? 'Disalin' : 'Salin'}</span>
                            </button>
                            <a
                              href={portfolioLinks.behanceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1DF27A] hover:bg-emerald-300 text-slate-950 text-xs font-bold transition-colors"
                            >
                              <span>Buka</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            {portfolioDownloadUrl && (
                              <a
                                href={portfolioDownloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-slate-950 text-xs font-bold transition-colors"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Unduh</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                      {portfolioLinks.behanceUrl ? (
                        <a
                          href={portfolioLinks.behanceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs font-mono text-emerald-100 break-all hover:underline"
                        >
                          {portfolioLinks.behanceUrl}
                        </a>
                      ) : (
                        <div className="text-xs text-slate-400 italic">
                          Belum ada link Behance ditambahkan.
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Link 2: PDF Kumpulan Karya 1 Semester + Nama Pelajaran */}
                {(() => {
                  const pdfDownloadUrl = getGoogleDriveDownloadUrl(
                    portfolioLinks.pdfUrl
                  );
                  return (
                    <div className="rounded-xl bg-white/10 border border-white/15 p-3 space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold uppercase tracking-wide text-amber-300">
                            2. Link Kumpulan Karya (PDF)
                          </span>
                          {portfolioLinks.pdfSubject && (
                            <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/30 text-xs font-semibold text-amber-200">
                              {portfolioLinks.pdfSubject}
                            </span>
                          )}
                        </div>
                        {portfolioLinks.pdfUrl && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopySpecificLink('link3', portfolioLinks.pdfUrl)
                              }
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
                            >
                              {copiedKey === 'link3' ? (
                                <Check className="w-3.5 h-3.5 text-[#1DF27A]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === 'link3' ? 'Disalin' : 'Salin'}</span>
                            </button>
                            <a
                              href={portfolioLinks.pdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 text-slate-950 text-xs font-bold transition-colors"
                            >
                              <span>Buka</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            {pdfDownloadUrl && (
                              <a
                                href={pdfDownloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 text-slate-950 text-xs font-bold transition-colors"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Unduh</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                      {portfolioLinks.pdfUrl ? (
                        <a
                          href={portfolioLinks.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs font-mono text-amber-100 break-all hover:underline"
                        >
                          {portfolioLinks.pdfUrl}
                        </a>
                      ) : (
                        <div className="text-xs text-slate-400 italic">
                          Belum ada link PDF kumpulan karya semester.
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-white/15">
              <button
                type="button"
                onClick={() => onOpenPortfolio(student.id)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1DF27A] hover:bg-emerald-400 text-sm font-bold text-slate-950 transition-colors"
              >
                <span>Buka Halaman Galeri Portofolio</span>
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* KOLOM PENGESAHAN RESMI E-RAPOR WEB */}
      <div
        id="sec-pengesahan"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-20 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display font-bold text-slate-900 text-base sm:text-lg">
              Pengesahan Resmi e-Rapor
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Keputusan Semester: <strong className="text-emerald-700">{currentReport.keputusanSemester}</strong>
            </p>
          </div>
          <div className="text-xs sm:text-sm font-semibold text-slate-700 tabular-nums">
            {tpl.kotaTanggal},{' '}
            {resolveTanggalRapor(
              currentReport.tanggalRapor,
              currentReport.semester,
              currentReport.tahunAkademik
            )}
          </div>
        </div>

        {(() => {
          const ttdScalePct = Math.max(
            60,
            Math.min(140, Math.round(Number(tpl.ttdScalePct ?? 100)))
          );
          const ttdFactor = ttdScalePct / 100;
          const stempelScalePct = Math.max(
            70,
            Math.min(130, Math.round(Number(tpl.stempelScalePct ?? 100)))
          );
          const stempelFactor = stempelScalePct / 100;
          const boxHeightPx = Math.round(78 * Math.max(0.85, Math.min(1.24, ttdFactor)));
          const imgHeightPx = Math.round(60 * ttdFactor);
          const imgMaxHeightPx = Math.round(64 * ttdFactor);
          const stampSizePx = Math.round(66 * stempelFactor);
          const showStempelOnMudir =
            Boolean(tpl.stempelUrl && tpl.stempelUrl.trim()) && tpl.stempelOnMudir !== false;

          return (
            <div className="grid grid-cols-1 md:grid-cols-3 rounded-xl border border-slate-200 overflow-hidden bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200 text-center">
              {/* Kepala Unit MDA */}
              <div className="flex flex-col justify-between min-w-0">
                <div
                  className="py-2.5 px-3 text-white text-xs sm:text-sm font-bold"
                  style={{ backgroundColor: theme.darkPill }}
                >
                  Kepala Unit MDA
                </div>
                <div className="p-4 flex flex-col items-center justify-end flex-1">
                  <div
                    className="flex items-center justify-center mb-1.5 w-full"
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
                          maxWidth: '185px',
                          width: 'auto',
                        }}
                      />
                    ) : (
                      <span className="text-xs text-slate-400">Belum diunggah</span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                    ( {resolveKepalaUnitName(activePeriod?.kepalaUnitMda)} )
                  </div>
                </div>
              </div>

              {/* Wali Kelas */}
              <div className="flex flex-col justify-between min-w-0">
                <div
                  className="py-2.5 px-3 text-white text-xs sm:text-sm font-bold"
                  style={{ backgroundColor: theme.darkPill }}
                >
                  Wali Kelas ({student.kelas})
                </div>
                <div className="p-4 flex flex-col items-center justify-end flex-1">
                  <div
                    className="flex items-center justify-center mb-1.5 w-full"
                    style={{ height: `${boxHeightPx}px` }}
                  >
                    {waliTeacher?.ttdUrl ? (
                      <EnhancedSignatureImage
                        src={waliTeacher.ttdUrl}
                        alt="TTD Wali Kelas"
                        mode="signature"
                        className="object-contain select-none"
                        style={{
                          height: `${imgHeightPx}px`,
                          maxHeight: `${imgMaxHeightPx}px`,
                          maxWidth: '185px',
                          width: 'auto',
                        }}
                      />
                    ) : (
                      <span className="text-xs text-slate-400">Belum diunggah</span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                    ( {student.waliKelasNama || waliTeacher?.nama || 'Wali Kelas'} )
                  </div>
                </div>
              </div>

              {/* Mudir / Kepala Pesantren */}
              <div className="flex flex-col justify-between min-w-0">
                <div
                  className="py-2.5 px-3 text-white text-xs sm:text-sm font-bold"
                  style={{ backgroundColor: theme.darkPill }}
                >
                  Mudir / Kepala Pesantren
                </div>
                <div className="p-4 flex flex-col items-center justify-end flex-1">
                  <div
                    className="relative flex items-center justify-center mb-1.5 w-full"
                    style={{ height: `${boxHeightPx}px` }}
                  >
                    {showStempelOnMudir && (
                      <EnhancedSignatureImage
                        src={tpl.stempelUrl}
                        alt="Stempel Lembaga"
                        mode="stamp"
                        maxWidth={240}
                        className="absolute left-6 sm:left-4 top-1/2 -translate-y-1/2 object-contain pointer-events-none bg-transparent mix-blend-multiply opacity-90 z-10 select-none"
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
                          maxWidth: '185px',
                          width: 'auto',
                        }}
                      />
                    ) : (
                      <span className="relative z-20 text-xs text-slate-400">
                        Belum diunggah
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                    ( {resolveMudirName(activePeriod?.mudirPesantren)} )
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* HASIL KARYA & PORTOFOLIO ANAK (Ditaruh di bagian akhir halaman rapor wali) */}
      <div
        id="sec-karya"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-20"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div
              className="inline-block text-slate-950 font-display font-extrabold text-xs px-3.5 py-1 rounded-full mb-2"
              style={{ backgroundColor: theme.sectionSky }}
            >
              HASIL KARYA &amp; PORTOFOLIO ANAK
            </div>
            <h2 className="font-display font-bold text-slate-900 text-lg sm:text-xl">
              Galeri Karya {student.nama} ({studentProjects.length} Karya)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {tpl.portalPortfolioSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenPortfolio(student.id)}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 whitespace-nowrap self-start sm:self-auto"
          >
            <FolderGit2 className="w-4 h-4" />
            <span>Lihat Halaman Portofolio Penuh</span>
          </button>
        </div>

        {studentProjects.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-500">
            Belum ada karya portofolio yang diunggah untuk santri ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {studentProjects.map((proj) => {
              const activeMedia = (proj.mediaItems || [])
                .map((m) => ({ ...m, url: normalizeDisplayImageUrl(m.url) }))
                .filter((m) => m.url !== '')
                .slice(0, 3);
              const firstMedia = activeMedia[0] || proj.mediaItems[0];
              const resolvedFirstUrl = firstMedia ? normalizeDisplayImageUrl(firstMedia.url) : '';
              return (
                <div
                  key={proj.id}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between hover:border-emerald-300 transition-colors"
                >
                  <div>
                    {activeMedia.length >= 2 ? (
                      <div
                        className={`grid gap-1.5 p-2 bg-slate-50 border-b border-slate-100 ${
                          activeMedia.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        {activeMedia.map((media, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setPreviewMedia({
                                item: media,
                                title: proj.judul,
                                jenis: proj.jenis,
                              })
                            }
                            className="h-36 sm:h-40 rounded-lg bg-white border border-slate-200 overflow-hidden p-1 flex items-center justify-center hover:border-emerald-400 transition-colors"
                          >
                            {media.type === 'video' ? (
                              <iframe
                                src={media.url}
                                title={media.caption || proj.judul}
                                className="w-full h-full pointer-events-none rounded"
                              />
                            ) : (
                              <img
                                src={media.url}
                                alt={media.caption || proj.judul}
                                referrerPolicy="no-referrer"
                                className="max-w-full max-h-full object-contain"
                              />
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="h-44 sm:h-48 bg-white relative overflow-hidden p-2 flex items-center justify-center border-b border-slate-100">
                        {resolvedFirstUrl ? (
                          firstMedia?.type === 'video' ? (
                            <iframe
                              src={resolvedFirstUrl}
                              title={proj.judul}
                              className="w-full h-full pointer-events-none rounded-lg"
                            />
                          ) : (
                            <img
                              src={resolvedFirstUrl}
                              alt={proj.judul}
                              referrerPolicy="no-referrer"
                              className="max-w-full max-h-full object-contain"
                            />
                          )
                        ) : (
                          <PortfolioArtwork
                            preset={firstMedia?.presetArt || 'poster'}
                            title={proj.judul}
                          />
                        )}
                      </div>
                    )}

                    <div className="p-4 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-700 uppercase tracking-wide">
                        {proj.jenis} · {proj.semester} {proj.tahunAkademik}
                      </div>
                      <h3 className="font-display font-bold text-base text-slate-900 leading-snug">
                        {proj.judul}
                      </h3>
                      {proj.keteranganSingkat && (
                        <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                          {proj.keteranganSingkat}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-2.5 flex items-center gap-2 border-t border-slate-100">
                    {firstMedia && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewMedia({
                            item: { ...firstMedia, url: resolvedFirstUrl },
                            title: proj.judul,
                            jenis: proj.jenis,
                          })
                        }
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#0E2228] text-white hover:bg-slate-800 text-sm font-semibold"
                      >
                        <Eye className="w-4 h-4 text-[#1DF27A]" />
                        <span>Lihat Karya</span>
                      </button>
                    )}
                    {proj.externalLink && (
                      <a
                        href={proj.externalLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700"
                      >
                        <span>Link</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Media Lightbox Modal */}
      {previewMedia && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[90dvh] overflow-y-auto my-auto bg-white rounded-2xl shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 px-4 sm:px-5 py-4 border-b border-slate-200">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-emerald-700 uppercase">
                  {previewMedia.jenis}
                </div>
                <div className="font-display font-bold text-base text-slate-900 break-words">
                  {previewMedia.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-[280px] sm:h-[400px] shrink-0 bg-slate-900 flex items-center justify-center">
              {previewMedia.item.url ? (
                previewMedia.item.type === 'video' ? (
                  <iframe
                    src={previewMedia.item.url}
                    title={previewMedia.title}
                    className="w-full h-full"
                    allowFullScreen
                  />
                ) : (
                  <img
                    src={previewMedia.item.url}
                    alt={previewMedia.title}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                )
              ) : (
                <PortfolioArtwork
                  preset={previewMedia.item.presetArt}
                  title={previewMedia.item.caption || previewMedia.title}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
