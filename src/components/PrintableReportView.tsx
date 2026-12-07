import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ClipboardCheck,
  Coins,
  Download,
  HeartHandshake,
  Laptop,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  Printer,
  Video,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { DEFAULT_TEMPLATE_CONFIG } from '../data/seedData';
import { BrandingTemplateConfig, MdaDatabase } from '../types/mda';
import {
  formatRupiah,
  generateParentPortfolioNarrative,
  getKkmPredicateBounds,
  getStudentPortfolioLinks,
  groupPortfolioProjects,
  hitungPredikatByKkm,
  hitungRataRataDigital,
  hitungRataRataDiniyah,
  mergeActiveDigitalSkills,
  resolveTanggalRapor,
} from '../utils/grading';
import { normalizeDisplayImageUrl } from '../utils/imageHelper';
import { resolveKepalaUnitName, resolveMudirName } from '../utils/officials';
import { getThemeStyles, mergeTemplateConfig } from '../utils/theme';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';
import { MdaLogo, PortfolioArtwork, StudentAvatar } from './MdaLogo';
import { TahfidzJuzDonutChart } from './TahfidzJuzDonutChart';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const ScaledA4Page: React.FC<{
  scale: number;
  pageNumber: number;
  totalPages: number;
  children: React.ReactNode;
}> = ({ scale, pageNumber, totalPages, children }) => (
  <div className="rapor-page-sheet print:block">
    <div className="no-print text-center mb-1.5 sm:hidden">
      <span className="inline-block px-3 py-0.5 rounded-full bg-white/90 border border-slate-300 text-[11px] font-semibold text-slate-700 tabular-nums">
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
        }}
      >
        {children}
      </div>
    </div>
  </div>
);

type FitTier = 0 | 1 | 2 | 3;

const AdaptivePageBody: React.FC<{
  depsKey: string;
  renderContent: (tier: FitTier) => {
    className: string;
    children: React.ReactNode;
  };
}> = ({ depsKey, renderContent }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [tierState, setTierState] = useState<{ key: string; tier: FitTier }>({
    key: depsKey,
    tier: 0,
  });

  const activeTier: FitTier = tierState.key === depsKey ? tierState.tier : 0;

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const content = contentRef.current;
    if (!vp || !content) return;

    content.style.transform = '';
    content.style.transformOrigin = 'top center';

    const measure = () => {
      const availableH = vp.clientHeight;
      const contentH = content.scrollHeight;
      if (availableH > 0 && contentH > availableH + 2) {
        if (activeTier < 3) {
          setTierState({ key: depsKey, tier: (activeTier + 1) as FitTier });
          return;
        }
        const fitScale = Math.max(0.84, (availableH - 2) / contentH);
        content.style.transform = `scale(${fitScale})`;
      }
    };

    measure();
    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [depsKey, activeTier]);

  const { className, children } = renderContent(activeTier);

  return (
    <div ref={viewportRef} className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col">
      <div ref={contentRef} className={`flex-1 flex flex-col ${className}`}>
        {children}
      </div>
    </div>
  );
};

async function waitForImagesInElement(el: HTMLElement): Promise<void> {
  const deadline = Date.now() + 1800;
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
        // Keep original src if network proxy unavailable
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

function normalizePdfLinkUrl(rawUrl: string | undefined | null): string {
  const cleanUrl = (rawUrl || '').replace(/[\r\n\t]+/g, '').trim();
  if (!cleanUrl || cleanUrl.startsWith('#') || /^javascript:/i.test(cleanUrl)) {
    return '';
  }
  if (/^https?:\/\//i.test(cleanUrl)) {
    return cleanUrl;
  }
  if (cleanUrl.startsWith('//')) {
    return `https:${cleanUrl}`;
  }
  if (cleanUrl.startsWith('/') && typeof window !== 'undefined') {
    return new URL(cleanUrl, window.location.origin).toString();
  }
  return `https://${cleanUrl}`;
}

interface PrintableReportViewProps {
  db: MdaDatabase;
  studentId: string;
  selectedYear: string;
  selectedSemester: 'Gasal' | 'Genap';
  templateConfig?: BrandingTemplateConfig;
  onBack: () => void;
}

export const PrintableReportView: React.FC<PrintableReportViewProps> = ({
  db,
  studentId,
  selectedYear,
  selectedSemester,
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
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const pageRefs = useRef<(HTMLElement | null)[]>([]);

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

  const tpl = mergeTemplateConfig(templateConfig || db.templateConfig, DEFAULT_TEMPLATE_CONFIG);
  const theme = getThemeStyles(tpl.accentTheme);

  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) || db.students[0],
    [db.students, studentId]
  );

  const report = useMemo(
    () =>
      db.reports.find(
        (r) =>
          r.studentId === student?.id &&
          r.tahunAkademik === selectedYear &&
          r.semester === selectedSemester
      ) || db.reports.find((r) => r.studentId === student?.id),
    [db.reports, student, selectedYear, selectedSemester]
  );

  const period = useMemo(
    () =>
      db.periods.find(
        (p) =>
          p.tahunAkademik === (report?.tahunAkademik || selectedYear) &&
          p.semester === (report?.semester || selectedSemester)
      ) || db.periods[0],
    [db.periods, report, selectedYear, selectedSemester]
  );

  const projects = useMemo(
    () => db.portfolios.filter((p) => p.studentId === student?.id),
    [db.portfolios, student]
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

  const portfolioLinks = useMemo(
    () =>
      student
        ? getStudentPortfolioLinks(student, db.spreadsheetId)
        : { sidangUrl: '', behanceUrl: '', pdfUrl: '', pdfSubject: '' },
    [student, db.spreadsheetId]
  );

  const behancePdfLink = normalizePdfLinkUrl(portfolioLinks.behanceUrl);
  const pdfKaryaLink = normalizePdfLinkUrl(portfolioLinks.pdfUrl);
  const pdfKaryaSubject = portfolioLinks.pdfSubject;
  const qrTargetUrl = pdfKaryaLink || behancePdfLink;

  useEffect(() => {
    let cancelled = false;
    if (!qrTargetUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrTargetUrl, {
      width: 260,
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

  const groupedProjects = useMemo(
    () => groupPortfolioProjects(projects),
    [projects]
  );

  const sidangProject = useMemo(
    () =>
      groupedProjects.find(
        (p) =>
          p.jenis.toLowerCase().includes('sidang') || p.judul.toLowerCase().includes('sidang')
      ) ||
      groupedProjects.find((p) => (p.mediaItems || []).some((m) => m.url && m.url.trim() !== '')) ||
      groupedProjects.find((p) => p.featured) ||
      groupedProjects[0],
    [groupedProjects]
  );

  const sidangVisualItems = useMemo(() => {
    const primaryMedia = (sidangProject?.mediaItems || [])
      .map((m) => ({ ...m, url: normalizeDisplayImageUrl(m.url) }))
      .filter((m) => m.url !== '');
    if (primaryMedia.length > 0) {
      return primaryMedia.slice(0, 3);
    }
    const fallbackMedia = groupedProjects
      .flatMap((p) => p.mediaItems || [])
      .map((m) => ({ ...m, url: normalizeDisplayImageUrl(m.url) }))
      .filter((m) => m.url !== '');
    return fallbackMedia.slice(0, 3);
  }, [sidangProject, groupedProjects]);

  const effectivePortfolioSummary = useMemo(() => {
    const manual = (report?.ringkasanPortofolio || '').trim();
    if (manual) return manual;
    return generateParentPortfolioNarrative({ report, projects: groupedProjects });
  }, [report, groupedProjects]);

  if (!student || !report) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-slate-600 mb-4">Data rapor belum tersedia.</p>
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

  const kkmDiniyah = period?.kkmDiniyah || 60;
  const kkmTahfidz = period?.kkmTahfidz || 70;
  const kkmDigital = period?.kkmDigital || 70;
  const boundsDigital = getKkmPredicateBounds(kkmDigital);
  const boundsDiniyah = getKkmPredicateBounds(kkmDiniyah);

  const diniyahAvg = hitungRataRataDiniyah(report.diniyah);
  const diniyahPredikat = hitungPredikatByKkm(diniyahAvg, kkmDiniyah);
  const activeDigitalSkills = mergeActiveDigitalSkills(report.skillDigital, kkmDigital);
  const digitalAvg = hitungRataRataDigital(activeDigitalSkills);
  const digitalPredikat = hitungPredikatByKkm(digitalAvg, kkmDigital);
  const effectiveTanggalRapor = resolveTanggalRapor(
    report.tanggalRapor || period?.tanggalRapor,
    report.semester,
    report.tahunAkademik
  );

  const totalPages = 5;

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

      const pages = pageRefs.current.filter((el): el is HTMLElement => Boolean(el));
      if (pages.length === 0) {
        throw new Error('Halaman rapor tidak ditemukan untuk diekspor.');
      }

      const imgX = 0;
      const imgY = 0;
      const imgWidth = 210;
      const imgHeight = 297;

      for (let i = 0; i < pages.length; i++) {
        setExportProgress(`Membuat PDF (${i + 1}/${pages.length})...`);
        const pageEl = pages[i];
        await waitForImagesInElement(pageEl);
        const restoreExternalImages = await inlineExternalImagesForPdf(pageEl);

        // Ukur koordinat link pada ukuran A4 murni (1:1 tanpa pengaruh scale/zoom layar HP)
        interface MeasuredPdfLink {
          cleanUrl: string;
          rects: Array<{ x: number; y: number; w: number; h: number }>;
        }
        const pageLinks: MeasuredPdfLink[] = [];
        const outerContainer = pageEl.closest('.a4-scale-outer') as HTMLElement | null;
        const scaleContainer = pageEl.closest('.a4-scale-inner') as HTMLElement | null;
        const prevOuterWidth = outerContainer ? outerContainer.style.width : '';
        const prevOuterHeight = outerContainer ? outerContainer.style.height : '';
        const prevOuterOverflow = outerContainer ? outerContainer.style.overflow : '';
        const prevTransform = scaleContainer ? scaleContainer.style.transform : '';
        if (outerContainer) {
          outerContainer.style.width = `${A4_WIDTH_PX}px`;
          outerContainer.style.height = `${A4_HEIGHT_PX}px`;
          outerContainer.style.overflow = 'visible';
        }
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
              left: '0',
              top: '0',
              width: `${A4_WIDTH_PX}px`,
              height: `${A4_HEIGHT_PX}px`,
            },
          });
        } finally {
          if (scaleContainer) {
            scaleContainer.style.transform = prevTransform;
          }
          if (outerContainer) {
            outerContainer.style.width = prevOuterWidth;
            outerContainer.style.height = prevOuterHeight;
            outerContainer.style.overflow = prevOuterOverflow;
          }
          restoreExternalImages();
        }

        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        // 1. Lapisan teks URL asli di bawah gambar agar viewer PDF HP (Android/iOS/Drive/WA) mengenali URL
        for (const linkItem of pageLinks) {
          const primaryRect = linkItem.rects[0];
          const textX = Math.max(0, Math.min(imgWidth - 10, primaryRect.x));
          const textY = Math.max(3, Math.min(imgHeight - 2, primaryRect.y + primaryRect.h * 0.7));
          pdf.setFontSize(8);
          pdf.text(linkItem.cleanUrl, textX, textY);
        }

        // 2. Gambar halaman A4 penuh di atas lapisan teks
        pdf.addImage(pngDataUrl, 'PNG', imgX, imgY, imgWidth, imgHeight, undefined, 'FAST');

        // 3. Anotasi link PDF interaktif dengan area sentuh lebih lebar untuk jari di layar HP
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

      const safeStudent =
        student.nama
          .trim()
          .replace(/[^a-zA-Z0-9\s-]/g, '')
          .replace(/\s+/g, '_') || 'Santri';
      const safePeriod = `${report.semester}_${report.tahunAkademik.replace(/\//g, '-')}`;
      pdf.save(`Rapor-${safeStudent}-${safePeriod}.pdf`);
    } catch (err: any) {
      setExportError(
        err?.message ||
          'Gagal membuat file PDF otomatis. Anda dapat menggunakan tombol "Cetak" lalu pilih Save as PDF.'
      );
    } finally {
      setExportProgress(null);
    }
  };

  const pesanWaliLen = (report.catatanWali.pesanSingkat || '').trim().length;
  const sikapTotalChars = report.sikap.reduce(
    (sum, item) => sum + (item.aspek?.length || 0) + (item.deskripsi?.length || 0),
    0
  );
  const cbTotalChars = report.characterPrograms.reduce(
    (sum, item) => sum + (item.kegiatan?.length || 0) + (item.keterangan?.length || 0),
    0
  );
  const tahfidzDescLen = (report.tahfidz.deskripsi || '').trim().length;
  const diniyahDescChars = report.diniyah.reduce(
    (sum, item) => sum + (item.deskripsi?.length || 0) + (item.kitabMateri?.length || 0),
    0
  );
  const catatanWaliTotalChars =
    (report.catatanWali.perkembangan || '').length +
    (report.catatanWali.kekuatan || '').length +
    (report.catatanWali.saranSemesterDepan || '').length;

  const SoftCornerAccent = () => (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-24 -right-20 w-[250px] h-[250px] rounded-full opacity-45 z-0"
      style={{ backgroundColor: theme.barTrack }}
    />
  );

  const MdaFooter = ({
    showMotto = true,
    compact = false,
  }: {
    showMotto?: boolean;
    compact?: boolean;
  }) => (
    <div
      className={`mt-auto relative z-10 shrink-0 px-8 flex items-center justify-between gap-4 text-slate-950 ${
        compact ? 'py-2 text-[9.5px]' : 'py-2.5 text-[10px]'
      }`}
      style={{
        background: theme.footerGradient,
        fontFamily: 'Arial, Helvetica, sans-serif',
      }}
    >
      <div className="font-semibold max-w-[270px] leading-snug">
        {showMotto ? tpl.pesanPenutupHalaman2 : tpl.pesanPenutupHalaman6}
      </div>
      <div className="text-right leading-snug tabular-nums">
        <div className="font-bold">WhatsApp: {tpl.whatsapp}</div>
        <div className="font-semibold">
          {tpl.instagram} · {tpl.email}
        </div>
        <div>{tpl.alamat}</div>
      </div>
    </div>
  );

  const PortfolioLinksBanner = () => (
    <div
      className="shrink-0 text-white rounded-2xl p-4 shadow-md"
      style={{ backgroundColor: theme.darkPill }}
    >
      <div className="flex items-stretch justify-between gap-4">
        {/* Kolom Kiri: 2 Link Clickable */}
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[15.5px] font-bold uppercase tracking-wide text-[#1DF27A] leading-tight">
              LIHAT KARYA SELENGKAPNYA
            </div>
            {behancePdfLink && (
              <a
                href={behancePdfLink}
                target="_blank"
                rel="noopener noreferrer"
                data-pdf-link="true"
                className="inline-block bg-[#1DF27A] text-slate-950 font-bold text-[11px] px-3 py-1 rounded-md no-underline shrink-0"
              >
                Buka Behance ↗
              </a>
            )}
          </div>

          <div className="space-y-2">
            {behancePdfLink ? (
              <a
                href={behancePdfLink}
                target="_blank"
                rel="noopener noreferrer"
                data-pdf-link="true"
                className="block bg-slate-950/60 border border-emerald-400/45 rounded-xl px-3.5 py-2.5 no-underline"
              >
                <div className="text-[11px] uppercase tracking-wide text-emerald-200 font-bold leading-snug">
                  1. LINK PORTOFOLIO (BEHANCE):
                </div>
                <div className="text-[12px] font-bold text-[#1DF27A] break-all underline decoration-emerald-400/60 leading-snug mt-1">
                  {behancePdfLink}
                </div>
              </a>
            ) : (
              <div className="bg-slate-950/50 border border-white/15 rounded-xl px-3.5 py-2.5">
                <div className="text-[11px] uppercase tracking-wide text-slate-300 font-bold leading-snug">
                  1. LINK PORTOFOLIO (BEHANCE):
                </div>
                <div className="text-[11.5px] text-slate-400 italic mt-1">
                  Link Behance santri belum diisi.
                </div>
              </div>
            )}

            {pdfKaryaLink ? (
              <a
                href={pdfKaryaLink}
                target="_blank"
                rel="noopener noreferrer"
                data-pdf-link="true"
                className="block bg-slate-950/60 border border-amber-400/40 rounded-xl px-3.5 py-2.5 no-underline"
              >
                <div className="text-[11px] uppercase tracking-wide text-amber-200 font-bold leading-snug">
                  2. LINK KUMPULAN KARYA 1 SEMESTER (PDF)
                  {pdfKaryaSubject ? ` — ${pdfKaryaSubject}` : ''}:
                </div>
                <div className="text-[12px] font-bold text-amber-300 break-all underline decoration-amber-400/60 leading-snug mt-1">
                  {pdfKaryaLink}
                </div>
              </a>
            ) : (
              <div className="bg-slate-950/50 border border-white/15 rounded-xl px-3.5 py-2.5">
                <div className="text-[11px] uppercase tracking-wide text-slate-300 font-bold leading-snug">
                  2. LINK KUMPULAN KARYA 1 SEMESTER (PDF)
                  {pdfKaryaSubject ? ` — ${pdfKaryaSubject}` : ''}:
                </div>
                <div className="text-[11.5px] text-slate-400 italic mt-1">
                  Link Google Drive PDF kumpulan karya belum diisi.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Kolom Kanan: QR Code Otomatis (Lokal PNG via qrcode) */}
        <div className="shrink-0 flex flex-col items-center justify-center gap-1.5 pl-3 border-l border-white/15">
          {qrTargetUrl && qrDataUrl ? (
            <div className="w-[100px] h-[100px] rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center">
              <img
                src={qrDataUrl}
                alt="QR Code Kumpulan Karya Santri"
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-[100px] h-[100px] rounded-xl bg-white/10 border border-white/20 p-2 flex items-center justify-center text-center text-[9.5px] text-slate-300 leading-tight">
              QR otomatis aktif setelah link PDF / Behance diisi
            </div>
          )}
          <div className="text-[9.5px] font-semibold text-emerald-200 text-center leading-tight max-w-[106px]">
            Scan untuk lihat semua karya
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-200 py-4 sm:py-6 print-only-wrapper">
      {/* Screen-only Print & PDF Toolbar */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 sm:mb-5 px-3 sm:px-0 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>

            {autoScale < 0.98 && (
              <button
                type="button"
                onClick={() => setZoomMode((m) => (m === 'fit' ? 'actual' : 'fit'))}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 shadow-xs"
              >
                {zoomMode === 'fit' ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Ukuran 100%</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Pas Layar</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={Boolean(exportProgress)}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0E2228] text-white text-xs font-bold hover:bg-slate-800 shadow-sm disabled:opacity-60"
            >
              <Printer className="w-4 h-4 text-[#1DF27A]" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={Boolean(exportProgress)}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-sm disabled:opacity-70"
            >
              {exportProgress ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{exportProgress}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Simpan / Unduh PDF</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 px-1">
          <span>
            Format Resmi A4 · {totalPages} Halaman (Font Arial Konsisten · Termasuk Sidang Karya &amp; Link Portofolio)
          </span>
          {autoScale < 0.98 && (
            <span className="text-emerald-800 font-medium sm:hidden">
              {zoomMode === 'fit'
                ? 'Ketuk "Ukuran 100%" untuk memperbesar & menggeser tabel.'
                : 'Geser ke samping untuk membaca penuh lebar halaman A4.'}
            </span>
          )}
        </div>

        {exportError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {exportError}
          </div>
        )}
      </div>

      {/* A4 Pages Stack (5 pages locked to 1 sheet = 210mm x 297mm) */}
      <div
        className={`rapor-print-stack w-full px-3 sm:px-0 space-y-5 sm:space-y-8 print:space-y-0 print:px-0 print:overflow-visible ${
          zoomMode === 'fit' ? 'overflow-x-hidden' : 'overflow-x-auto'
        }`}
      >
        {/* ================= PAGE 1: COVER ================= */}
        <ScaledA4Page scale={activeScale} pageNumber={1} totalPages={totalPages}>
          <section
            ref={(el) => {
              pageRefs.current[0] = el;
            }}
            className="report-page rapor-a4-page rapor-document-arial relative w-[794px] h-[1123px] print:w-[210mm] print:h-[296.5mm] box-border overflow-hidden flex flex-col text-white shrink-0"
            style={{
              background: theme.bannerGradient,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            {tpl.coverPhotoUrl && (
              <img
                src={tpl.coverPhotoUrl}
                alt="Cover MDA"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none"
              />
            )}

            <div className="m-6 flex-1 min-h-0 border-2 border-white/80 rounded-2xl px-10 py-8 flex flex-col justify-between relative z-10 overflow-hidden">
              {/* 1. Top row */}
              <div className="flex items-start justify-between gap-4 shrink-0">
                <div className="inline-flex items-center justify-center bg-white rounded-2xl px-5 py-3 shadow-md shrink-0">
                  <MdaLogo size="md" customLogoUrl={tpl.customLogoUrl} />
                </div>
                <div className="bg-[#1DF27A] text-slate-950 font-bold text-xs px-5 py-2.5 rounded-full tracking-wide shadow-sm tabular-nums whitespace-nowrap">
                  SEMESTER {report.semester.toUpperCase()} {report.tahunAkademik}
                </div>
              </div>

              {/* 2. Cover Title & Tiered Institution Block */}
              <div className="pt-2 shrink-0">
                <h1
                  style={{
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    fontWeight: 700,
                    fontSize: '54px',
                    lineHeight: 1.12,
                    color: '#FFFFFF',
                    textShadow: '0px 4px 10px rgba(0, 0, 0, 0.28)',
                  }}
                >
                  {tpl.judulRapor.trim().toLowerCase() === 'laporan hasil belajar santri' ? (
                    <>
                      Laporan Hasil
                      <br />
                      Belajar Santri
                    </>
                  ) : (
                    tpl.judulRapor.replace(
                      /\w\S*/g,
                      (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
                    )
                  )}
                </h1>

                <div
                  className="mt-3"
                  style={{
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    fontWeight: 700,
                    fontSize: '24px',
                    lineHeight: 1.3,
                    color: 'rgba(255, 255, 255, 0.88)',
                    textShadow: '0px 2px 6px rgba(0, 0, 0, 0.22)',
                  }}
                >
                  <div>{tpl.namaLembaga}</div>
                  <div>{tpl.namaPesantren}</div>
                </div>

                <div
                  className="mt-2 tabular-nums"
                  style={{
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    fontWeight: 400,
                    fontSize: '18px',
                    lineHeight: 1.35,
                    color: '#FFFFFF',
                    textShadow: '0px 1px 4px rgba(0, 0, 0, 0.15)',
                  }}
                >
                  Tahun Akademik {report.tahunAkademik}
                </div>
              </div>

              {/* 3. Stylized MDA Studio Banner */}
              <div className="shrink-0 rounded-2xl bg-slate-950/40 border border-white/25 p-5 space-y-2.5 shadow-sm">
                <div className="space-y-1.5">
                  <div className="text-xs font-bold tracking-wider text-emerald-300">
                    PROGRAM TAHFIDZ &amp; TEKNOLOGI DIGITAL
                  </div>
                  <div className="text-sm font-medium text-white/95 leading-relaxed">
                    {tpl.coverTagline}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-xs font-semibold text-emerald-200 tabular-nums">
                    <span>ID: {student.nisnMda}</span>
                    <span>·</span>
                    <span>{student.kelas}</span>
                  </div>
                </div>
                {behancePdfLink ? (
                  <a
                    href={behancePdfLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-pdf-link="true"
                    className="pt-2.5 border-t border-white/15 flex flex-col gap-1 no-underline"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-emerald-200 font-bold">
                      Link Portofolio Online Santri:
                    </span>
                    <span className="text-[11px] font-bold text-[#1DF27A] break-all underline decoration-emerald-300/50 leading-snug">
                      {behancePdfLink}
                    </span>
                  </a>
                ) : (
                  <div className="pt-2.5 border-t border-white/15 flex flex-col gap-1">
                    <span className="text-[10px] uppercase tracking-wider text-emerald-200 font-bold">
                      Link Portofolio Online Santri:
                    </span>
                    <span className="text-[11px] text-emerald-100/75 italic leading-snug">
                      Portofolio Behance belum diisi
                    </span>
                  </div>
                )}
              </div>

              {/* 4. Student Name Plaque */}
              <div
                className="mb-4 shrink-0 mx-auto w-full max-w-[460px] border-[3px] border-[#00B0FF] rounded-lg py-3.5 px-6 text-center shadow-lg relative z-20"
                style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
              >
                <div
                  className="font-bold text-[22px] leading-[1.3] tracking-wide uppercase"
                  style={{ color: '#0f172a' }}
                >
                  {student.nama || 'Nama Santri'}
                </div>
              </div>
            </div>

            <div className="mt-auto relative z-10 shrink-0">
              <MdaFooter showMotto={false} />
            </div>
          </section>
        </ScaledA4Page>

        {/* ================= PAGE 2: PROFIL & RINGKASAN CAPAIAN ================= */}
        <ScaledA4Page scale={activeScale} pageNumber={2} totalPages={totalPages}>
          <section
            ref={(el) => {
              pageRefs.current[1] = el;
            }}
            className="report-page rapor-a4-page rapor-document-arial relative w-[794px] h-[1123px] print:w-[210mm] print:h-[296.5mm] box-border flex flex-col text-slate-900 overflow-hidden shrink-0"
            style={{
              backgroundColor: theme.pageTint,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            <SoftCornerAccent />

            {/* 1. Kop Header Tetap */}
            <div className="relative z-10 px-8 pt-6 pb-3 shrink-0 flex items-start justify-between gap-4">
              <MdaLogo size="md" customLogoUrl={tpl.customLogoUrl} />
              <div className="text-right leading-snug min-w-0">
                <div className="font-bold text-lg text-slate-900 uppercase">
                  {tpl.judulRapor}
                </div>
                <div className="text-xs font-bold text-sky-600 tabular-nums">
                  Semester {report.semester} Tahun Akademik {report.tahunAkademik}
                </div>
                <div className="text-[11px] font-semibold text-slate-700">
                  {tpl.namaLembaga} · {tpl.namaPesantren}
                </div>
                <div className="text-[10px] text-slate-500">
                  Alamat : {tpl.alamat}
                </div>
              </div>
            </div>

            {/* 2. Area Konten Utama (Padat, Rapi, Tidak Berongga, Jarak Konsisten) */}
            <AdaptivePageBody
              depsKey={`p2-${student.id}-${report.semester}-${pesanWaliLen}`}
              renderContent={(tier) => {
                const isCompactP2 = tier >= 1 || pesanWaliLen > 200;
                const kpiCards = [
                  {
                    title: 'Character Building',
                    val: String(report.kpiMda.characterBuildingCount),
                    Icon: ClipboardCheck,
                  },
                  {
                    title: 'Multimedia Project',
                    val: String(report.kpiMda.multimediaProjectCount),
                    Icon: Laptop,
                  },
                  {
                    title: 'Client Project',
                    val: String(report.kpiMda.clientProjectCount),
                    Icon: HeartHandshake,
                  },
                  {
                    title: 'MDA Mengajar',
                    val: String(report.kpiMda.mdaMengajarCount),
                    Icon: Presentation,
                  },
                  {
                    title: 'Income',
                    val: formatRupiah(report.kpiMda.incomeRp),
                    Icon: Coins,
                  },
                  {
                    title: 'Produksi Konten',
                    val: String(report.kpiMda.produksiKontenCount),
                    Icon: Video,
                  },
                ];

                return {
                  className: isCompactP2
                    ? 'px-8 pb-3 justify-start gap-2.5'
                    : 'px-8 pb-4 justify-start gap-3',
                  children: (
                    <>
                      {/* Banner Title */}
                      <div className="shrink-0 bg-[#647D73] text-white text-center font-bold text-[16.5px] py-2.5 rounded-lg">
                        {(tpl.subjudulCompetence || 'Competence Report Of Muslim Digital Academy').replace(
                          /comptence/gi,
                          'Competence'
                        )}
                      </div>

                      {/* Profile Card */}
                      <div
                        className={`shrink-0 bg-white/90 border border-[#728C81] rounded-xl flex items-center gap-5 ${
                          isCompactP2 ? 'p-3.5' : 'p-5'
                        }`}
                      >
                        <StudentAvatar
                          name={student.nama}
                          fotoUrl={student.fotoUrl}
                          className={
                            isCompactP2
                              ? 'w-24 h-28 text-2xl shrink-0'
                              : 'w-[114px] h-[140px] text-2xl shrink-0'
                          }
                        />
                        <div className="space-y-1.5 text-[12.5px] leading-snug min-w-0">
                          <div className="font-bold text-slate-700 tabular-nums">{student.nisnMda}</div>
                          <div className="font-bold text-[22px] text-slate-950 leading-tight">
                            {student.nama}
                          </div>
                          <div className="font-bold text-slate-900">{student.program}</div>
                          <div className="text-slate-700 tabular-nums">
                            Semester {report.semester} Tahun Akademik {report.tahunAkademik}
                          </div>
                          <div className="pt-0.5 text-slate-700">
                            Wali Kelas: <span className="font-bold">{student.waliKelasNama}</span>
                          </div>
                          <div className="italic text-slate-600 tabular-nums">
                            Tanggal pembagian rapor : {effectiveTanggalRapor}
                          </div>
                        </div>
                      </div>

                      {/* RINGKASAN CAPAIAN */}
                      <div className="shrink-0">
                        <div
                          className="inline-block text-slate-950 font-bold text-xs px-4 py-1 rounded-full mb-2.5"
                          style={{ backgroundColor: theme.sectionSky }}
                        >
                          RINGKASAN CAPAIAN
                        </div>

                        <div className={isCompactP2 ? 'space-y-2' : 'space-y-3'}>
                          {[
                            ['Penguasaan Multimedia', report.pilar.penguasaanMultimedia],
                            ['Diniyah dan Pembelajaran', report.pilar.diniyahPembelajaran],
                            ["Tahfidzul Qur'an", report.pilar.tahfidzulQuran],
                            ['Kesantrian dan Keasramaan', report.pilar.kesantrianKeasramaan],
                            ['Character Building', report.pilar.characterBuilding],
                          ].map(([label, pct]) => (
                            <div key={label as string} className="flex items-center gap-3">
                              <div
                                className={`relative flex-1 bg-white rounded-full border border-emerald-200 overflow-hidden flex items-center ${
                                  isCompactP2 ? 'h-[31px]' : 'h-[40px]'
                                }`}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: theme.barTrack,
                                  }}
                                />
                                <span className="absolute left-4 text-[13px] font-bold text-slate-900">
                                  {label}
                                </span>
                              </div>
                              <div
                                className={`w-[90px] text-white rounded-full flex items-center justify-center text-[13px] font-bold tabular-nums shrink-0 ${
                                  isCompactP2 ? 'h-[31px]' : 'h-[40px]'
                                }`}
                                style={{ backgroundColor: theme.darkPill }}
                              >
                                {pct}%
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="text-[10.5px] italic text-slate-600 mt-2">
                          Dasar Perhitungan : Kalkulasi penilaian direktarium selama satu semester.
                        </div>
                      </div>

                      {/* RINGKASAN MDA SEMESTER INI */}
                      <div className="shrink-0">
                        <div
                          className="inline-block text-slate-950 font-bold text-xs px-4 py-1 rounded-full mb-2.5"
                          style={{ backgroundColor: theme.sectionSky }}
                        >
                          RINGKASAN MDA SEMESTER INI
                        </div>

                        <div className="grid grid-cols-3 gap-3.5">
                          {kpiCards.map(({ title, val, Icon }) => (
                            <div
                              key={title}
                              className={`bg-white border border-slate-200 rounded-xl flex flex-col justify-between shadow-2xs ${
                                isCompactP2 ? 'p-2.5 gap-1.5' : 'p-4 gap-3'
                              }`}
                            >
                              <div className="flex items-center justify-center gap-2 text-slate-900">
                                <Icon className="w-4 h-4 shrink-0 text-slate-800" strokeWidth={2.2} />
                                <span className="text-[12.5px] font-bold leading-tight text-center">
                                  {title}
                                </span>
                              </div>
                              <div className="bg-[#1DF27A] text-slate-950 font-bold text-[13.5px] py-2 px-2.5 rounded-full text-center tabular-nums">
                                {val}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Pesan Wali Kelas */}
                      <div
                        className={`shrink-0 bg-white/85 border border-emerald-200 rounded-xl text-center text-slate-800 leading-[1.5] ${
                          isCompactP2 ? 'px-4 py-2.5 text-[11px]' : 'px-5 py-4 text-[12.5px]'
                        }`}
                      >
                        <span className="font-bold">Pesan wali kelas:</span>{' '}
                        <span className="italic">{report.catatanWali.pesanSingkat}</span>
                      </div>
                    </>
                  ),
                };
              }}
            />

            {/* 3. Footer Gradasi MDA Tetap */}
            <MdaFooter showMotto />
          </section>
        </ScaledA4Page>

        {/* ================= PAGE 3: SIKAP, CHARACTER BUILDING, TAHFIDZ ================= */}
        <ScaledA4Page scale={activeScale} pageNumber={3} totalPages={totalPages}>
          <section
            ref={(el) => {
              pageRefs.current[2] = el;
            }}
            className="report-page rapor-a4-page rapor-document-arial relative w-[794px] h-[1123px] print:w-[210mm] print:h-[296.5mm] box-border flex flex-col text-slate-900 overflow-hidden shrink-0"
            style={{
              backgroundColor: theme.pageTint,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            <SoftCornerAccent />

            {/* 1. Kop Header Tetap (Padding atas aman & utuh) */}
            <div className="relative z-10 px-8 pt-6 pb-2.5 shrink-0 flex items-start justify-between gap-4">
              <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
              <div className="text-right leading-snug min-w-0">
                <div className="font-bold text-base text-slate-900 uppercase">
                  {tpl.judulRapor}
                </div>
                <div className="text-xs font-bold text-sky-600 tabular-nums">
                  Semester {report.semester} Tahun Akademik {report.tahunAkademik}
                </div>
                <div className="text-[11px] text-slate-700">
                  Nama Santri: {student.nama} · Kelas: {student.kelas}
                </div>
              </div>
            </div>

            {/* 2. Area Konten Utama + Footer Gradasi MDA di Bawah (Rapat Seragam, Tanpa Renggang) */}
            <AdaptivePageBody
              depsKey={`p3-${student.id}-${report.semester}-${sikapTotalChars}-${cbTotalChars}-${tahfidzDescLen}`}
              renderContent={(tier) => {
                const padP3 =
                  tier === 0
                    ? 'py-[6px]'
                    : tier === 1
                      ? 'py-[4.5px]'
                      : tier === 2
                        ? 'py-[3.5px]'
                        : 'py-[2px]';
                const padKeterangan =
                  tier === 0
                    ? 'py-[5.5px]'
                    : tier === 1
                      ? 'py-[4px]'
                      : tier === 2
                        ? 'py-[3px]'
                        : 'py-[2px]';
                const fontP3 =
                  tier === 0
                    ? 'text-[10.5px] leading-[1.35]'
                    : tier === 1
                      ? 'text-[10px] leading-snug'
                      : tier === 2
                        ? 'text-[9.5px] leading-tight'
                        : 'text-[9px] leading-tight';
                const bodyClass =
                  tier === 0
                    ? 'px-8 pb-3 justify-start gap-3'
                    : tier === 1
                      ? 'px-8 pb-2.5 justify-start gap-2.5'
                      : tier === 2
                        ? 'px-8 pb-2 justify-start gap-2'
                        : 'px-8 pb-2 justify-start gap-1.5';

                return {
                  className: bodyClass,
                  children: (
                    <>
                      {/* A. SIKAP DAN KARAKTER */}
                      <div className="shrink-0">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div
                            className="text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full"
                            style={{ backgroundColor: theme.sectionSky }}
                          >
                            A. SIKAP DAN KARAKTER
                          </div>
                          <div className="text-[10px] text-slate-600">
                            Predikat: A = Sangat Baik · B = Baik · C = Cukup · D = Perlu Bimbingan
                          </div>
                        </div>

                        <table className={`w-full border-collapse bg-white ${fontP3}`}>
                          <thead>
                            <tr className="bg-[#5E746C] text-white">
                              <th className={`border border-slate-400 px-2.5 text-left w-[28%] ${padP3}`}>
                                Aspek
                              </th>
                              <th className={`border border-slate-400 px-1.5 text-center w-[9%] ${padP3}`}>
                                Predikat
                              </th>
                              <th className={`border border-slate-400 px-2.5 text-left w-[63%] ${padP3}`}>
                                Deskripsi Singkat
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {report.sikap.map((s) => (
                              <tr key={s.aspek} className="even:bg-[#F4FBF8]">
                                <td className={`border border-slate-300 px-2.5 font-normal text-slate-900 ${padP3}`}>
                                  {s.aspek}
                                </td>
                                <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP3}`}>
                                  {s.predikat}
                                </td>
                                <td className={`border border-slate-300 px-2.5 text-slate-700 ${padP3}`}>
                                  {s.deskripsi}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* CHARACTER BUILDING PROGRAM */}
                      <div className="shrink-0">
                        <div
                          className="inline-block text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full mb-2"
                          style={{ backgroundColor: theme.sectionSky }}
                        >
                          CHARACTER BUILDING PROGRAM
                        </div>

                        <table className={`w-full border-collapse bg-white ${fontP3}`}>
                          <thead>
                            <tr className="bg-[#5E746C] text-white">
                              <th className={`border border-slate-400 px-2.5 text-left w-[21%] ${padP3}`}>
                                Kegiatan
                              </th>
                              <th className={`border border-slate-400 px-2.5 text-left w-[29%] ${padP3}`}>
                                Keterangan
                              </th>
                              <th className={`border border-slate-400 px-2.5 text-left w-[21%] ${padP3}`}>
                                Kegiatan
                              </th>
                              <th className={`border border-slate-400 px-2.5 text-left w-[29%] ${padP3}`}>
                                Keterangan
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {[0, 1, 2, 3].map((rowIdx) => {
                              const left = report.characterPrograms[rowIdx];
                              const right = report.characterPrograms[rowIdx + 4];
                              return (
                                <tr key={rowIdx} className="even:bg-[#F4FBF8]">
                                  <td className={`border border-slate-300 px-2.5 font-bold text-slate-950 ${padP3}`}>
                                    {left?.kegiatan || ''}
                                  </td>
                                  <td className={`border border-slate-300 px-2.5 text-slate-800 ${padP3}`}>
                                    {left?.keterangan || ''}
                                  </td>
                                  <td className={`border border-slate-300 px-2.5 font-bold text-slate-950 ${padP3}`}>
                                    {right?.kegiatan || ''}
                                  </td>
                                  <td className={`border border-slate-300 px-2.5 text-slate-800 ${padP3}`}>
                                    {right?.keterangan || ''}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* B. TAHFIDZ AL-QUR'AN */}
                      <div className="shrink-0">
                        <div
                          className="inline-block text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full mb-2"
                          style={{ backgroundColor: theme.sectionSky }}
                        >
                          B. TAHFIDZ AL-QUR&apos;AN
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <table className={`w-full border-collapse bg-white ${fontP3}`}>
                            <thead>
                              <tr className="bg-[#5E746C] text-white">
                                <th className={`border border-slate-400 px-2.5 text-left w-[56%] ${padP3}`}>
                                  Capaian Hafalan
                                </th>
                                <th className={`border border-slate-400 px-2.5 text-center w-[44%] ${padP3}`}>
                                  Isian
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                ['Total Hafalan', report.tahfidz.totalHafalan],
                                ['Capaian hafalan semester ini', report.tahfidz.capaianSemesterIni],
                                ['Total Juziyah', report.tahfidz.totalJuziyah],
                                ['Total Setoran Ziyadah', report.tahfidz.totalSetoranZiyadah],
                                ['Total Murojaah', report.tahfidz.totalMurojaah],
                              ].map(([lbl, val]) => (
                                <tr key={lbl} className="even:bg-[#F4FBF8]">
                                  <td className={`border border-slate-300 px-2.5 font-normal text-slate-800 ${padP3}`}>
                                    {lbl}
                                  </td>
                                  <td className={`border border-slate-300 px-2.5 text-center font-bold text-slate-950 tabular-nums ${padP3}`}>
                                    {val || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          <table className={`w-full border-collapse bg-white ${fontP3}`}>
                            <thead>
                              <tr className="bg-[#5E746C] text-white">
                                <th className={`border border-slate-400 px-2.5 text-left ${padP3}`}>
                                  Aspek Penilaian
                                </th>
                                <th className={`border border-slate-400 px-1.5 text-center w-[18%] ${padP3}`}>
                                  Nilai
                                </th>
                                <th className={`border border-slate-400 px-1.5 text-center w-[22%] ${padP3}`}>
                                  Predikat
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                ['Kelancaran hafalan', report.tahfidz.kelancaran],
                                ['Tajwid', report.tahfidz.tajwid],
                                ['Makhraj dan fashahah', report.tahfidz.makhrajFashahah],
                                ['Ketepatan ayat', report.tahfidz.ketepatanAyat],
                              ].map(([lbl, val]) => (
                                <tr key={lbl as string} className="even:bg-[#F4FBF8]">
                                  <td className={`border border-slate-300 px-2.5 font-normal text-slate-800 ${padP3}`}>
                                    {lbl}
                                  </td>
                                  <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP3}`}>
                                    {val}
                                  </td>
                                  <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP3}`}>
                                    {hitungPredikatByKkm(Number(val), kkmTahfidz)}
                                  </td>
                                </tr>
                              ))}
                              <tr className="bg-emerald-50 font-bold">
                                <td className={`border border-slate-300 px-2.5 ${padP3}`}>
                                  Nilai akhir tahfidz
                                </td>
                                <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP3}`}>
                                  {report.tahfidz.nilaiAkhir}
                                </td>
                                <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP3}`}>
                                  {report.tahfidz.predikat}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        <div
                          className={`mt-2.5 bg-white border border-slate-300 rounded-lg px-3.5 flex items-center justify-between gap-3 ${
                            tier >= 2 ? 'py-1.5' : 'py-2.5'
                          }`}
                        >
                          <div className={`flex-1 min-w-0 ${fontP3}`}>
                            <span className="font-bold text-slate-950">Deskripsi capaian tahfidz:</span>{' '}
                            <span className="text-slate-700">{report.tahfidz.deskripsi}</span>
                          </div>
                          <div className="shrink-0 pl-3 border-l border-slate-200 flex items-center">
                            <TahfidzJuzDonutChart
                              tahfidz={report.tahfidz}
                              compact={tier >= 1}
                              accentColor={tpl.accentTheme === 'darul-forest' ? '#0D9488' : '#0284C7'}
                            />
                          </div>
                        </div>
                      </div>

                      {/* KETERANGAN PENILAIAN */}
                      <div className="shrink-0 space-y-2">
                        <div
                          className="inline-block text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full"
                          style={{ backgroundColor: theme.sectionSky }}
                        >
                          KETERANGAN PENILAIAN
                        </div>
                        <table
                          className={`w-full border-collapse leading-snug bg-white text-center ${
                            tier >= 2 ? 'text-[9.5px]' : 'text-[10px]'
                          }`}
                        >
                          <thead>
                            <tr className="bg-slate-950 text-white">
                              <th className={`border border-slate-700 px-2.5 text-left ${padKeterangan}`}>
                                Predikat
                              </th>
                              <th className={`border border-slate-700 px-2 ${padKeterangan}`}>A</th>
                              <th className={`border border-slate-700 px-2 ${padKeterangan}`}>B</th>
                              <th className={`border border-slate-700 px-2 ${padKeterangan}`}>C</th>
                              <th className={`border border-slate-700 px-2 ${padKeterangan}`}>D</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="even:bg-[#F4FBF8]">
                              <td className={`border border-slate-300 px-2.5 text-left font-semibold ${padKeterangan}`}>
                                Tahfidz &amp; Digital (KKM {boundsDigital.kkm})
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDigital.minA}–100
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDigital.minB}–{boundsDigital.minA - 1}
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDigital.minC}–{boundsDigital.minB - 1}
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                &lt; {boundsDigital.minC}
                              </td>
                            </tr>
                            <tr className="even:bg-[#F4FBF8]">
                              <td className={`border border-slate-300 px-2.5 text-left font-semibold ${padKeterangan}`}>
                                Diniyah (KKM {boundsDiniyah.kkm})
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDiniyah.minA}–100
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDiniyah.minB}–{boundsDiniyah.minA - 1}
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                {boundsDiniyah.minC}–{boundsDiniyah.minB - 1}
                              </td>
                              <td className={`border border-slate-300 px-2 tabular-nums ${padKeterangan}`}>
                                &lt; {boundsDiniyah.minC}
                              </td>
                            </tr>
                            <tr className="even:bg-[#F4FBF8]">
                              <td className={`border border-slate-300 px-2.5 text-left font-semibold ${padKeterangan}`}>
                                Kategori
                              </td>
                              <td className={`border border-slate-300 px-2 ${padKeterangan}`}>Sangat Baik</td>
                              <td className={`border border-slate-300 px-2 ${padKeterangan}`}>Baik</td>
                              <td className={`border border-slate-300 px-2 ${padKeterangan}`}>Cukup</td>
                              <td className={`border border-slate-300 px-2 ${padKeterangan}`}>
                                Perlu Bimbingan
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        <div className="text-[10.5px] leading-snug text-slate-700 tabular-nums pt-0.5">
                          <span className="font-bold">KKM (Kriteria Ketuntasan Minimal):</span> Diniyah{' '}
                          <span className="font-bold">{kkmDiniyah}</span> · Tahfidz{' '}
                          <span className="font-bold">{kkmTahfidz}</span> · Skill Digital{' '}
                          <span className="font-bold">{kkmDigital}</span>
                        </div>
                      </div>
                    </>
                  ),
                };
              }}
            />

            {/* 3. Footer Gradasi MDA Tetap */}
            <MdaFooter
              compact={sikapTotalChars > 460 || cbTotalChars > 240 || tahfidzDescLen > 160}
              showMotto={false}
            />
          </section>
        </ScaledA4Page>

        {/* ================= PAGE 4: DINIYAH, SKILL DIGITAL, KEHADIRAN, TTD ================= */}
        <ScaledA4Page scale={activeScale} pageNumber={4} totalPages={totalPages}>
          <section
            ref={(el) => {
              pageRefs.current[3] = el;
            }}
            className="report-page rapor-a4-page rapor-document-arial relative w-[794px] h-[1123px] print:w-[210mm] print:h-[296.5mm] box-border flex flex-col text-slate-900 overflow-hidden shrink-0"
            style={{
              backgroundColor: theme.pageTint,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            <SoftCornerAccent />

            {/* 1. Kop Header Tetap (Padding atas aman & utuh) */}
            <div className="relative z-10 px-8 pt-6 pb-2.5 shrink-0 flex items-start justify-between gap-4">
              <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
              <div className="text-right leading-snug min-w-0">
                <div className="font-bold text-base text-slate-900 uppercase">
                  {tpl.judulRapor}
                </div>
                <div className="text-xs font-bold text-sky-600 tabular-nums">
                  Semester {report.semester} Tahun Akademik {report.tahunAkademik}
                </div>
                <div className="text-[11px] text-slate-700">
                  Nama Santri: {student.nama} · Kelas: {student.kelas}
                </div>
              </div>
            </div>

            {/* 2. Area Konten Utama + Footer Gradasi MDA di Bawah (Rapat Seragam, Tanpa Renggang) */}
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
              const showStempelOnMudir =
                Boolean(tpl.stempelUrl && tpl.stempelUrl.trim()) &&
                tpl.stempelOnMudir !== false;

              return (
                <AdaptivePageBody
                  depsKey={`p4-${student.id}-${report.semester}-${diniyahDescChars}-${catatanWaliTotalChars}-${activeDigitalSkills.length}-${ttdScalePct}-${stempelScalePct}`}
                  renderContent={(tier) => {
                    const padP4 =
                      tier === 0
                        ? 'py-[6px]'
                        : tier === 1
                          ? 'py-[4.5px]'
                          : tier === 2
                            ? 'py-[3.5px]'
                            : 'py-[2px]';
                    const fontP4 =
                      tier === 0
                        ? 'text-[10.5px] leading-[1.35]'
                        : tier === 1
                          ? 'text-[10px] leading-snug'
                          : tier === 2
                            ? 'text-[9.5px] leading-tight'
                            : 'text-[9px] leading-tight';
                    const padAttendance =
                      tier === 0
                        ? 'py-[8px]'
                        : tier === 1
                          ? 'py-[5.5px]'
                          : tier === 2
                            ? 'py-[4px]'
                            : 'py-[2.5px]';
                    const baseBox =
                      tier === 0 ? 82 : tier === 1 ? 70 : tier === 2 ? 60 : 54;
                    const ttdBoxHeightPx = Math.round(
                      baseBox * Math.max(0.85, Math.min(1.15, ttdFactor))
                    );
                    const ttdImgHeightPx = Math.min(
                      ttdBoxHeightPx - 4,
                      Math.round(58 * ttdFactor)
                    );
                    const ttdImgMaxHeightPx = ttdBoxHeightPx;
                    const stempelSizePx = Math.min(
                      ttdBoxHeightPx + 6,
                      Math.round(60 * stempelFactor)
                    );
                    const bodyClass =
                      tier === 0
                        ? 'px-8 pb-3 justify-start gap-3'
                        : tier === 1
                          ? 'px-8 pb-2.5 justify-start gap-2.5'
                          : tier === 2
                            ? 'px-8 pb-2 justify-start gap-2'
                            : 'px-8 pb-2 justify-start gap-1.5';

                    return {
                      className: bodyClass,
                      children: (
                        <>
                          {/* C. MATA PELAJARAN DINIYAH */}
                          <div className="shrink-0">
                            <div
                              className="inline-block text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full mb-1.5"
                              style={{ backgroundColor: theme.sectionSky }}
                            >
                              C. MATA PELAJARAN DINIYAH
                            </div>
                            <table className={`w-full border-collapse bg-white ${fontP4}`}>
                              <thead>
                                <tr className="bg-[#5E746C] text-white">
                                  <th className={`border border-slate-400 px-1.5 text-center w-[5%] ${padP4}`}>
                                    No
                                  </th>
                                  <th className={`border border-slate-400 px-2.5 text-left w-[15%] ${padP4}`}>
                                    Mata Pelajaran
                                  </th>
                                  <th className={`border border-slate-400 px-2.5 text-left w-[20%] ${padP4}`}>
                                    Kitab / Materi
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[7%] ${padP4}`}>
                                    KKM
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[8%] ${padP4}`}>
                                    Nilai
                                  </th>
                                  <th className={`border border-slate-400 px-2.5 text-left w-[45%] ${padP4}`}>
                                    Deskripsi Capaian
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {report.diniyah.map((d) => (
                                  <tr key={d.no} className="even:bg-[#F4FBF8]">
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {d.no}
                                    </td>
                                    <td className={`border border-slate-300 px-2.5 font-semibold ${padP4}`}>
                                      {d.mataPelajaran}
                                    </td>
                                    <td className={`border border-slate-300 px-2.5 ${padP4}`}>
                                      {d.kitabMateri}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {d.kkm}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP4}`}>
                                      {d.nilai}
                                    </td>
                                    <td className={`border border-slate-300 px-2.5 text-slate-700 ${padP4}`}>
                                      {d.deskripsi}
                                    </td>
                                  </tr>
                                ))}
                                <tr className="bg-emerald-50 font-bold">
                                  <td className={`border border-slate-300 px-1.5 ${padP4}`} />
                                  <td colSpan={3} className={`border border-slate-300 px-2.5 text-center ${padP4}`}>
                                    Rata-rata Nilai Diniyah
                                  </td>
                                  <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                    {diniyahAvg}
                                  </td>
                                  <td className={`border border-slate-300 px-2.5 tabular-nums ${padP4}`}>
                                    Predikat: {diniyahPredikat}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* D. SKILL DIGITAL */}
                          <div className="shrink-0">
                            <div
                              className="inline-block text-slate-950 font-bold text-xs px-3.5 py-1 rounded-full mb-1.5"
                              style={{ backgroundColor: theme.sectionSky }}
                            >
                              D. SKILL DIGITAL
                            </div>
                            <table className={`w-full border-collapse bg-white ${fontP4}`}>
                              <thead>
                                <tr className="bg-[#5E746C] text-white">
                                  <th className={`border border-slate-400 px-1.5 text-center w-[5%] ${padP4}`}>
                                    No
                                  </th>
                                  <th className={`border border-slate-400 px-2.5 text-left w-[33%] ${padP4}`}>
                                    Materi Skill
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[9%] ${padP4}`}>
                                    KKM
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[13.5%] ${padP4}`}>
                                    Pengetahuan
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[13.5%] ${padP4}`}>
                                    Keterampilan
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[14%] ${padP4}`}>
                                    Nilai Akhir
                                  </th>
                                  <th className={`border border-slate-400 px-1.5 text-center w-[12%] ${padP4}`}>
                                    Predikat
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {activeDigitalSkills.map((s) => (
                                  <tr key={`${s.no}-${s.materiSkill}`} className="even:bg-[#F4FBF8]">
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {s.no}
                                    </td>
                                    <td className={`border border-slate-300 px-2.5 font-semibold ${padP4}`}>
                                      {s.materiSkill}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {s.kkm}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {s.pengetahuan || '—'}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                      {s.keterampilan || '—'}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP4}`}>
                                      {s.nilaiAkhir || '—'}
                                    </td>
                                    <td className={`border border-slate-300 px-1.5 text-center font-bold tabular-nums ${padP4}`}>
                                      {s.nilaiAkhir ? s.predikat : '—'}
                                    </td>
                                  </tr>
                                ))}
                                <tr className="bg-emerald-50 font-bold">
                                  <td className={`border border-slate-300 px-1.5 ${padP4}`} />
                                  <td colSpan={4} className={`border border-slate-300 px-2.5 text-center ${padP4}`}>
                                    Rata-rata Skill Digital
                                  </td>
                                  <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                    {digitalAvg}
                                  </td>
                                  <td className={`border border-slate-300 px-1.5 text-center tabular-nums ${padP4}`}>
                                    {digitalPredikat}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* E. KEHADIRAN & F. CATATAN WALI KELAS */}
                          <div className="shrink-0 grid grid-cols-12 gap-3.5 items-stretch">
                            <div className="col-span-4 flex flex-col">
                              <div
                                className="self-start text-slate-950 font-bold text-xs px-3 py-1 rounded-full mb-2"
                                style={{ backgroundColor: theme.sectionSky }}
                              >
                                E. KEHADIRAN
                              </div>
                              <table
                                className={`w-full flex-1 border-collapse leading-snug bg-white ${
                                  tier >= 2 ? 'text-[9.5px]' : tier === 1 ? 'text-[10px]' : 'text-[10.5px]'
                                }`}
                              >
                                <thead>
                                  <tr className="bg-[#5E746C] text-white">
                                    <th className={`border border-slate-400 px-2.5 text-left ${padAttendance}`}>
                                      Keterangan
                                    </th>
                                    <th className={`border border-slate-400 px-2 text-center w-14 ${padAttendance}`}>
                                      Hari
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr className="even:bg-[#F4FBF8]">
                                    <td className={`border border-slate-300 px-2.5 font-normal ${padAttendance}`}>
                                      Sakit
                                    </td>
                                    <td className={`border border-slate-300 px-2 text-center font-bold tabular-nums ${padAttendance}`}>
                                      {report.kehadiran.sakit}
                                    </td>
                                  </tr>
                                  <tr className="even:bg-[#F4FBF8]">
                                    <td className={`border border-slate-300 px-2.5 font-normal ${padAttendance}`}>
                                      Izin
                                    </td>
                                    <td className={`border border-slate-300 px-2 text-center font-bold tabular-nums ${padAttendance}`}>
                                      {report.kehadiran.izin}
                                    </td>
                                  </tr>
                                  <tr className="even:bg-[#F4FBF8]">
                                    <td className={`border border-slate-300 px-2.5 font-normal ${padAttendance}`}>
                                      Alpa (tanpa keterangan)
                                    </td>
                                    <td className={`border border-slate-300 px-2 text-center font-bold tabular-nums ${padAttendance}`}>
                                      {report.kehadiran.alpa}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>

                            <div className="col-span-8 flex flex-col">
                              <div
                                className="self-start text-slate-950 font-bold text-xs px-3 py-1 rounded-full mb-2"
                                style={{ backgroundColor: theme.sectionSky }}
                              >
                                F. CATATAN WALI KELAS
                              </div>
                              <div
                                className={`flex-1 bg-white border border-slate-300 rounded-lg ${
                                  tier === 0
                                    ? 'min-h-[126px] p-3.5 text-[10.5px] leading-[1.45] space-y-2'
                                    : tier === 1
                                      ? 'p-2.5 text-[10px] leading-snug space-y-1.5'
                                      : tier === 2
                                        ? 'p-2 text-[9.5px] leading-tight space-y-1'
                                        : 'p-1.5 text-[9px] leading-[1.24] space-y-0.5'
                                }`}
                              >
                                <div>
                                  <span className="font-bold">Perkembangan:</span>{' '}
                                  {report.catatanWali.perkembangan}
                                </div>
                                <div>
                                  <span className="font-bold">Kekuatan:</span>{' '}
                                  {report.catatanWali.kekuatan}
                                </div>
                                <div>
                                  <span className="font-bold">Saran semester depan:</span>{' '}
                                  {report.catatanWali.saranSemesterDepan}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Keputusan Semester + Tempat/Tanggal + Pengesahan */}
                          <div className={`shrink-0 ${tier >= 2 ? 'space-y-1.5' : 'space-y-2.5'}`}>
                            <div
                              className={`bg-white/85 border border-[#728C81] rounded-lg px-3.5 flex flex-wrap items-center gap-3 ${
                                tier >= 2 ? 'py-1.5 text-[10px]' : 'py-2 text-[10.5px]'
                              }`}
                            >
                              <span className="font-bold">Keputusan semester:</span>
                              {[
                                'Lanjut ke semester genap',
                                'Lanjut dengan bimbingan',
                                'Naik tingkat program',
                              ].map((opt) => (
                                <span key={opt} className="inline-flex items-center gap-1">
                                  <span className="font-bold tabular-nums">
                                    ({report.keputusanSemester === opt ? '✓' : ' '})
                                  </span>
                                  <span>{opt}</span>
                                </span>
                              ))}
                            </div>

                            <div
                              className={`text-right text-slate-800 font-semibold tabular-nums ${
                                tier >= 2 ? 'text-[10px]' : 'text-[10.5px]'
                              }`}
                            >
                              {tpl.kotaTanggal}, {effectiveTanggalRapor}
                            </div>

                            <table className="w-full border-collapse text-[10px] leading-tight bg-white text-center">
                              <thead>
                                <tr className="bg-slate-950 text-white">
                                  <th className="border border-slate-700 py-2 px-2 w-1/3">
                                    Kepala Unit MDA
                                  </th>
                                  <th className="border border-slate-700 py-2 px-2 w-1/3">
                                    Wali Kelas
                                  </th>
                                  <th className="border border-slate-700 py-2 px-2 w-1/3">
                                    Mudir / Kepala Pesantren
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <td className="border border-slate-300 py-2 px-2 align-bottom font-semibold">
                                    <div
                                      className="flex items-center justify-center mb-1"
                                      style={{ height: `${ttdBoxHeightPx}px` }}
                                    >
                                      {period?.ttdKepalaUnitUrl && (
                                        <EnhancedSignatureImage
                                          src={period.ttdKepalaUnitUrl}
                                          alt="TTD Kepala Unit MDA"
                                          mode="signature"
                                          className="object-contain bg-transparent"
                                          style={{
                                            height: `${ttdImgHeightPx}px`,
                                            maxHeight: `${ttdImgMaxHeightPx}px`,
                                            maxWidth: '176px',
                                            width: 'auto',
                                          }}
                                        />
                                      )}
                                    </div>
                                    <div>({resolveKepalaUnitName(period?.kepalaUnitMda)})</div>
                                  </td>
                                  <td className="border border-slate-300 py-2 px-2 align-bottom font-semibold">
                                    <div
                                      className="flex items-center justify-center mb-1"
                                      style={{ height: `${ttdBoxHeightPx}px` }}
                                    >
                                      {waliTeacher?.ttdUrl && (
                                        <EnhancedSignatureImage
                                          src={waliTeacher.ttdUrl}
                                          alt="TTD Wali Kelas"
                                          mode="signature"
                                          className="object-contain bg-transparent"
                                          style={{
                                            height: `${ttdImgHeightPx}px`,
                                            maxHeight: `${ttdImgMaxHeightPx}px`,
                                            maxWidth: '176px',
                                            width: 'auto',
                                          }}
                                        />
                                      )}
                                    </div>
                                    <div>({student.waliKelasNama})</div>
                                  </td>
                                  <td className="border border-slate-300 py-2 px-2 align-bottom font-semibold">
                                    <div
                                      className="relative flex items-center justify-center mb-1"
                                      style={{ height: `${ttdBoxHeightPx}px` }}
                                    >
                                      {showStempelOnMudir && (
                                        <EnhancedSignatureImage
                                          src={tpl.stempelUrl}
                                          alt="Stempel Lembaga"
                                          mode="stamp"
                                          maxWidth={240}
                                          className="absolute left-2 top-1/2 -translate-y-1/2 object-contain pointer-events-none bg-transparent mix-blend-multiply opacity-90 z-10"
                                          style={{
                                            width: `${stempelSizePx}px`,
                                            height: `${stempelSizePx}px`,
                                          }}
                                        />
                                      )}
                                      {period?.ttdMudirUrl && (
                                        <EnhancedSignatureImage
                                          src={period.ttdMudirUrl}
                                          alt="TTD Mudir Pesantren"
                                          mode="signature"
                                          className="relative z-20 object-contain bg-transparent"
                                          style={{
                                            height: `${ttdImgHeightPx}px`,
                                            maxHeight: `${ttdImgMaxHeightPx}px`,
                                            maxWidth: '176px',
                                            width: 'auto',
                                          }}
                                        />
                                      )}
                                    </div>
                                    <div>
                                      ({resolveMudirName(period?.mudirPesantren)})
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </>
                      ),
                    };
                  }}
                />
              );
            })()}

            {/* 3. Footer Gradasi MDA Tetap */}
            <MdaFooter
              compact={diniyahDescChars > 320 || catatanWaliTotalChars > 320}
              showMotto={false}
            />
          </section>
        </ScaledA4Page>

        {/* ================= PAGE 5: DOKUMENTASI SIDANG KARYA (MINIMALIS & TAJAM) ================= */}
        <ScaledA4Page scale={activeScale} pageNumber={5} totalPages={totalPages}>
          <section
            ref={(el) => {
              pageRefs.current[4] = el;
            }}
            className="report-page rapor-a4-page rapor-document-arial relative w-[794px] h-[1123px] print:w-[210mm] print:h-[296.5mm] box-border flex flex-col text-slate-900 overflow-hidden shrink-0"
            style={{
              backgroundColor: theme.pageTint,
              fontFamily: 'Arial, Helvetica, sans-serif',
            }}
          >
            <SoftCornerAccent />

            {/* 1. Kop Header Tetap (Padding atas aman & utuh) */}
            <div className="relative z-10 px-8 pt-6 pb-2.5 shrink-0">
              <div className="flex items-center justify-between gap-4 border-b border-slate-300/80 pb-2.5">
                <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
                <div className="text-right min-w-0 leading-snug">
                  <div className="font-bold text-[17px] text-slate-900 uppercase tracking-tight">
                    {tpl.labelCoverPortfolio}
                  </div>
                  <div className="text-[12px] font-bold text-sky-600 tabular-nums">
                    Semester {report.semester} · Tahun Akademik {report.tahunAkademik}
                  </div>
                  <div className="text-[12px] text-slate-700 truncate">
                    Nama Santri: <span className="font-bold">{student.nama}</span> ({student.kelas})
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Area Konten Utama (Rapat Seragam, Kartu Karya Lebih Lega, Tanpa Celah Kosong Tengah) */}
            <AdaptivePageBody
              depsKey={`p5-${student.id}-${report.semester}-${effectivePortfolioSummary.length}-${sidangVisualItems.length}`}
              renderContent={(tier) => {
                const isCompactP5 = tier >= 1 || effectivePortfolioSummary.length > 360;
                const cardImgHeightClass =
                  tier === 0 ? 'h-[310px]' : tier === 1 ? 'h-[265px]' : 'h-[230px]';
                return {
                  className: isCompactP5
                    ? 'px-8 pb-3 justify-start gap-2.5'
                    : 'px-8 pb-3.5 justify-start gap-3.5',
                  children: (
                    <>
                      {/* Judul Karya & Nama Pelajaran */}
                      <div className="shrink-0 flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-1">
                          <span
                            className="inline-block text-slate-950 font-bold text-[10.5px] px-3 py-1 rounded-full tracking-wide uppercase"
                            style={{ backgroundColor: theme.sectionSky }}
                          >
                            Dokumentasi Sidang Karya
                          </span>
                          <div className="font-bold text-[22px] text-slate-950 leading-[1.2] line-clamp-2">
                            {sidangProject?.judul || 'Sidang Karya Akhir Semester'}
                          </div>
                          {sidangProject?.keteranganSingkat && (
                            <div className="text-[13px] font-medium text-[#334155] leading-snug line-clamp-2">
                              {sidangProject.keteranganSingkat}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 pt-1">
                          <span className="inline-block whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-bold">
                            {sidangProject?.jenis || pdfKaryaSubject || 'Sidang Karya'}
                          </span>
                        </div>
                      </div>

                      {/* 1. 3 Kolom Foto Hasil Sidang Karya Berjajar (Proporsional & Rapat) */}
                      <div className="shrink-0">
                        {sidangVisualItems.length > 0 ? (
                          <div className="grid grid-cols-3 gap-3 w-full items-stretch">
                            {[0, 1, 2].map((slotIdx) => {
                              const media = sidangVisualItems[slotIdx];
                              if (!media) {
                                return (
                                  <div
                                    key={slotIdx}
                                    className="flex flex-col border border-emerald-300/80 border-dashed rounded-2xl overflow-hidden bg-white/85 min-w-0"
                                  >
                                    <div
                                      className={`${cardImgHeightClass} w-full p-4 flex flex-col items-center justify-center text-center gap-2.5`}
                                    >
                                      <span
                                        className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide text-slate-900"
                                        style={{ backgroundColor: theme.sectionSky }}
                                      >
                                        Portofolio Lengkap
                                      </span>
                                      <p className="text-[12px] font-medium text-[#334155] leading-relaxed">
                                        Karya selengkapnya tersedia di Portofolio Behance &amp; PDF Kumpulan Karya
                                      </p>
                                    </div>
                                    <div className="shrink-0 bg-slate-800 text-emerald-200 text-[12px] font-bold px-2.5 py-2.5 text-center truncate">
                                      Lihat Link di Bawah
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={slotIdx}
                                  className="flex flex-col border border-emerald-400/80 rounded-2xl overflow-hidden bg-white shadow-xs min-w-0"
                                >
                                  <div
                                    className={`${cardImgHeightClass} w-full p-2.5 bg-white flex items-center justify-center overflow-hidden`}
                                  >
                                    {media.type === 'video' ? (
                                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-white rounded-xl p-3 text-center">
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#1DF27A]">
                                          Video Karya {slotIdx + 1}
                                        </span>
                                        <p className="text-xs font-bold mt-1.5 line-clamp-2">
                                          {media.caption || sidangProject?.judul}
                                        </p>
                                      </div>
                                    ) : (
                                      <img
                                        src={media.url}
                                        alt={
                                          media.caption ||
                                          sidangProject?.judul ||
                                          `Hasil Karya ${slotIdx + 1}`
                                        }
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-contain rounded-lg"
                                      />
                                    )}
                                  </div>
                                  <div className="shrink-0 bg-[#0E2228] text-white text-[12px] font-bold px-2.5 py-2.5 text-center truncate">
                                    {media.caption || `Hasil Karya ${slotIdx + 1}`}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="w-full max-w-[580px] h-[300px] mx-auto flex flex-col border border-emerald-300 rounded-2xl overflow-hidden bg-white shadow-xs">
                            <div className="flex-1 min-h-0 w-full overflow-hidden">
                              <PortfolioArtwork
                                preset={sidangProject?.mediaItems?.[0]?.presetArt || 'poster'}
                                title={sidangProject?.judul || 'Dokumentasi Sidang Karya Santri'}
                              />
                            </div>
                            <div className="shrink-0 bg-slate-900 text-slate-200 text-[11px] font-semibold px-4 py-2.5 text-center">
                              Silakan unggah 1–3 foto hasil Sidang Karya di menu Student Portfolio
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 2. Blok "Ringkasan Perkembangan Karya & Kompetensi" (Bahasa Orang Tua) */}
                      <div
                        className={`shrink-0 bg-white border border-emerald-300 rounded-2xl shadow-xs ${
                          isCompactP5 ? 'px-4 py-2.5 space-y-1.5' : 'px-4 py-3.5 space-y-2'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-emerald-100 pb-1.5">
                          <div className="text-[12px] font-bold uppercase tracking-wide text-emerald-900">
                            Ringkasan Perkembangan Karya &amp; Kompetensi
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700 shrink-0 whitespace-nowrap">
                            {report.semester} {report.tahunAkademik}
                          </span>
                        </div>
                        <div
                          className={`text-[#1E293B] whitespace-pre-line ${
                            isCompactP5
                              ? 'text-[11.5px] leading-[1.4]'
                              : 'text-[13px] leading-[1.52]'
                          }`}
                        >
                          {effectivePortfolioSummary}
                        </div>
                      </div>

                      {/* 3. Banner Bawah: 2 Link Clickable + QR Code Otomatis */}
                      <PortfolioLinksBanner />
                    </>
                  ),
                };
              }}
            />

            {/* 3. Footer Gradasi MDA Tetap */}
            <MdaFooter showMotto={false} />
          </section>
        </ScaledA4Page>
      </div>
    </div>
  );
};
