import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderGit2,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Palette,
  PenSquare,
  PlusSquare,
  Printer,
  RefreshCw,
  Share,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CbtAdminView } from './components/CbtAdminView';
import { CbtStudentView } from './components/CbtStudentView';
import { ConfirmDialog } from './components/ConfirmDialog';
import {
  buildBaselineReportForStudent,
  GradeEditorView,
} from './components/GradeEditorView';
import { InternAdminView } from './components/InternAdminView';
import { MasterManagementView } from './components/MasterManagementView';
import { MdaLogo } from './components/MdaLogo';
import { PortfolioHubView } from './components/PortfolioHubView';
import { PrintableExamCardsView } from './components/PrintableExamCardsView';
import { PrintableInternReportView } from './components/PrintableInternReportView';
import { PrintableReportView } from './components/PrintableReportView';
import { SettingsSheetsView } from './components/SettingsSheetsView';
import { StudentInternshipView } from './components/StudentInternshipView';
import { StudentPortalView } from './components/StudentPortalView';
import { TemplateSettingsView } from './components/TemplateSettingsView';
import { DEFAULT_TEMPLATE_CONFIG, INITIAL_MDA_DATABASE } from './data/seedData';
import {
  ApiConflictError,
  BackendSessionUser,
  bulkImportStudentsOnServer,
  connectAppsScriptOnServer,
  connectSpreadsheetOnServer,
  deleteCbtExamOnServer,
  deletePortfolioOnServer,
  deleteStudentOnServer,
  deleteTeacherOnServer,
  fetchPublicBrandingConfig,
  fetchPublicPortfolioFromServer,
  fetchScopedDataFromServer,
  fetchServerHealth,
  getStoredSessionToken,
  loginCbtViaServer,
  loginParentViaServer,
  loginStaffPinViaServer,
  logoutViaServer,
  migrateLocalSnapshotToServer,
  proctorCbtActionOnServer,
  saveAccessOnServer,
  saveAllAppsScriptOnServer,
  saveCbtExamOnServer,
  saveCbtQuestionsOnServer,
  saveInternPlacementsOnServer,
  saveInternTrackerConfigOnServer,
  saveReportOnServer,
  saveReportsBatchOnServer,
  saveSignatureSettingsOnServer,
  saveTemplateOnServer,
  seedDefaultCbtExamsOnServer,
  ServerHealthStatus,
  setStoredSessionToken,
  toggleRaporLockOnServer,
  uploadAssetToDriveViaServer,
  upsertInternDailyLogOnServer,
  upsertInternProfileOnServer,
  upsertInternSignatureOnServer,
  upsertPeriodOnServer,
  upsertPortfolioOnServer,
  upsertPortfoliosBatchOnServer,
  upsertStudentOnServer,
  upsertTeacherOnServer,
} from './services/backendApi';
import { extractSpreadsheetId } from './services/sheetsDb';
import {
  compactSignatureAssetDataUrl,
  shrinkImageDataUrlWebp,
} from './utils/imageHelper';
import { normalizeAcademicPeriods } from './utils/officials';
import {
  AcademicPeriod,
  BrandingTemplateConfig,
  CbtExam,
  CbtQuestion,
  ConfirmDialogState,
  ExamCardConfig,
  GradeWeights,
  InternDailyLog,
  InternGroupConfig,
  InternProfile,
  InternProgramConfig,
  InternStudentPlacement,
  InternTrackerItem,
  MdaDatabase,
  PortfolioProject,
  SemesterReport,
  Student,
  TeacherClass,
  UserAccess,
  UserRole,
} from './types/mda';
import { normalizeInternProgram } from './utils/internship';
import { safeLocalStorage, safeSessionStorage } from './utils/safeStorage';
import { getThemeStyles, mergeTemplateConfig } from './utils/theme';
import { usePwaInstall } from './utils/usePwaInstall';
import { usePwaUpdate } from './utils/usePwaUpdate';

type NavSection =
  | 'overview'
  | 'master'
  | 'grading'
  | 'cbt'
  | 'portal'
  | 'portfolio'
  | 'internship'
  | 'template'
  | 'sheets';

type SyncIndicatorState = 'idle' | 'loading' | 'saving' | 'saved' | 'error' | 'offline';

const STORAGE_SHEET_ID_KEY = 'mda_connected_spreadsheet_id';
const LEGACY_LOCAL_DB_KEY = 'mda_cached_db_snapshot';
const SERVER_CACHE_KEY = 'mda_server_read_cache_v2';

const EMPTY_DATABASE: MdaDatabase = {
  periods: [],
  teachers: [],
  students: [],
  reports: [],
  portfolios: [],
  userAccess: [],
  templateConfig: DEFAULT_TEMPLATE_CONFIG,
};

function readLegacyLocalSnapshot(): MdaDatabase | null {
  try {
    const raw = safeLocalStorage.getItem(LEGACY_LOCAL_DB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MdaDatabase;
    if (!Array.isArray(parsed.students) || !Array.isArray(parsed.reports)) return null;
    return parsed;
  } catch {
    return null;
  }
}

const SAVED_DEVICE_CREDS_KEY = 'mda_saved_device_creds_v1';

interface SavedDeviceCredential {
  roleGroup: 'admin' | 'parent';
  identifier: string;
  displayName: string;
  pin: string;
  savedAt: string;
}

function readSavedDeviceCreds(): SavedDeviceCredential[] {
  try {
    const raw = safeLocalStorage.getItem(SAVED_DEVICE_CREDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function upsertSavedDeviceCred(cred: SavedDeviceCredential) {
  try {
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    const list = readSavedDeviceCreds().filter(
      (c) => !(c.roleGroup === cred.roleGroup && norm(c.identifier) === norm(cred.identifier))
    );
    const next = [cred, ...list].slice(0, 10);
    safeLocalStorage.setItem(SAVED_DEVICE_CREDS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

function findSavedPinForInput(
  creds: SavedDeviceCredential[],
  roleGroup: 'admin' | 'parent',
  inputVal: string
): string | null {
  const q = inputVal.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!q) return null;
  const match = creds.find(
    (c) =>
      c.roleGroup === roleGroup &&
      (c.identifier.trim().replace(/\s+/g, ' ').toLowerCase() === q ||
        c.displayName.trim().replace(/\s+/g, ' ').toLowerCase() === q)
  );
  return match?.pin || null;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialPortfolioSlug = urlParams.get('portfolio');
  const initialSheetParam = urlParams.get('sheet');
  const initialNisnParam = urlParams.get('nisn');
  const initialPinParam = urlParams.get('pin');

  const [preferredSheetId, setPreferredSheetId] = useState<string | undefined>(() => {
    return initialSheetParam || safeLocalStorage.getItem(STORAGE_SHEET_ID_KEY) || undefined;
  });

  const [db, setDb] = useState<MdaDatabase>(EMPTY_DATABASE);
  const [publicTemplateConfig, setPublicTemplateConfig] =
    useState<BrandingTemplateConfig>(DEFAULT_TEMPLATE_CONFIG);
  const [serverHealth, setServerHealth] = useState<ServerHealthStatus | null>(null);

  const [backendUser, setBackendUser] = useState<BackendSessionUser | null>(null);
  const [previewSampleMode, setPreviewSampleMode] = useState(false);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [dbLoadError, setDbLoadError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncIndicatorState>('idle');
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [loginTab, setLoginTab] = useState<'cbt' | 'parent' | 'admin'>(() =>
    initialNisnParam ? 'parent' : 'cbt'
  );
  const [loginNisn, setLoginNisn] = useState(initialNisnParam || '');
  const [loginPin, setLoginPin] = useState(initialPinParam || '');
  const [showParentPin, setShowParentPin] = useState(false);
  const [loginTeacherInput, setLoginTeacherInput] = useState('');
  const [loginTeacherPin, setLoginTeacherPin] = useState('');
  const [showTeacherPin, setShowTeacherPin] = useState(false);
  const [rememberLoginOnDevice, setRememberLoginOnDevice] = useState(true);
  const [savedDeviceCreds, setSavedDeviceCreds] = useState<SavedDeviceCredential[]>(() =>
    readSavedDeviceCreds()
  );

  const [publicPortfolioMode, setPublicPortfolioMode] = useState(
    Boolean(initialPortfolioSlug)
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [legacySnapshot, setLegacySnapshot] = useState<MdaDatabase | null>(() =>
    readLegacyLocalSnapshot()
  );

  const [conflictDialog, setConflictDialog] = useState<{
    report: SemesterReport;
    serverUpdatedAt: string;
    serverReport?: SemesterReport;
    message: string;
  } | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Konfirmasi',
    onConfirm: () => {},
  });

  const pwa = usePwaInstall();
  const pwaUpdate = usePwaUpdate();
  const [showPwaModal, setShowPwaModal] = useState(false);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    if (type === 'err') {
      setLastSyncError(text);
    } else {
      setLastSyncError(null);
    }
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 6500);
  }, []);

  useEffect(() => {
    if (syncState === 'saved' || syncState === 'idle') {
      setLastSyncError(null);
    }
  }, [syncState]);

  // Track online/offline browser state accurately
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => (prev === 'offline' ? 'idle' : prev));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
      showToast(
        'err',
        'Koneksi internet terputus. Perubahan tidak dapat disimpan ke Google Sheets hingga kembali online.'
      );
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  const applyServerDatabase = useCallback(
    (incomingDb: MdaDatabase) => {
      const normalizedTemplate = mergeTemplateConfig(
        incomingDb.templateConfig,
        DEFAULT_TEMPLATE_CONFIG
      );
      setDb({
        ...incomingDb,
        periods: normalizeAcademicPeriods(incomingDb.periods),
        templateConfig: normalizedTemplate,
      });
      setDbLoadError(null);
      if (incomingDb.spreadsheetId) {
        setPreferredSheetId(incomingDb.spreadsheetId);
        safeLocalStorage.setItem(STORAGE_SHEET_ID_KEY, incomingDb.spreadsheetId);
      }
      // Store strictly as read-only cache metadata; never overwrites legacy unmigrated snapshot
      safeSessionStorage.setItem(
        SERVER_CACHE_KEY,
        JSON.stringify({
          lastSyncedAt: incomingDb.lastSyncedAt || new Date().toISOString(),
          spreadsheetId: incomingDb.spreadsheetId,
        })
      );
    },
    []
  );

  // Bootstrap app strictly from backend & Google Sheets (no dummy override on connected errors)
  const bootstrapApp = useCallback(async () => {
    setIsBootstrapping(true);
    setSyncState('loading');
    setDbLoadError(null);
    const targetSheetId = initialSheetParam || safeLocalStorage.getItem(STORAGE_SHEET_ID_KEY) || undefined;

    try {
      const [healthRes, publicCfgRes] = await Promise.allSettled([
        fetchServerHealth(targetSheetId),
        fetchPublicBrandingConfig(targetSheetId),
      ]);

      const health = healthRes.status === 'fulfilled' ? healthRes.value : null;
      if (health) {
        setServerHealth(health);
        if (health.spreadsheetId) {
          setPreferredSheetId(health.spreadsheetId);
        }
      }

      if (publicCfgRes.status === 'fulfilled') {
        setPublicTemplateConfig(
          mergeTemplateConfig(publicCfgRes.value.templateConfig, DEFAULT_TEMPLATE_CONFIG)
        );
        if (publicCfgRes.value.spreadsheetId) {
          setPreferredSheetId(publicCfgRes.value.spreadsheetId);
        }
      }

      const activeSheetId =
        targetSheetId ||
        (publicCfgRes.status === 'fulfilled' ? publicCfgRes.value.spreadsheetId : undefined) ||
        health?.spreadsheetId ||
        undefined;

      // 1. Standalone Public Portfolio Link
      if (initialPortfolioSlug) {
        try {
          const portData = await fetchPublicPortfolioFromServer({
            slug: initialPortfolioSlug,
            spreadsheetId: activeSheetId,
          });
          applyServerDatabase({
            periods: [],
            teachers: [],
            students: [portData.student],
            reports: [],
            portfolios: portData.portfolios,
            userAccess: [],
            templateConfig: portData.templateConfig,
            spreadsheetId: portData.spreadsheetId || activeSheetId,
          });
          setSelectedStudentId(portData.student.id);
          return;
        } catch (err: any) {
          // Only allow sample portfolio preview if server has NO spreadsheet configured yet
          if (!health?.spreadsheetConfigured) {
            const sampleStu = INITIAL_MDA_DATABASE.students.find(
              (s) =>
                s.portfolioSlug === initialPortfolioSlug ||
                s.id === initialPortfolioSlug
            );
            if (sampleStu) {
              setPreviewSampleMode(true);
              setDb(INITIAL_MDA_DATABASE);
              setSelectedStudentId(sampleStu.id);
              return;
            }
          }
          setDbLoadError(err.message || 'Gagal memuat portofolio santri dari Google Sheets.');
          return;
        }
      }

      // 2. Direct Parent URL Login (?nisn=...&pin=...)
      if (initialNisnParam && initialPinParam) {
        try {
          const res = await loginParentViaServer({
            identifier: initialNisnParam,
            pin: initialPinParam,
            spreadsheetId: activeSheetId,
          });
          setBackendUser(res.user);
          applyServerDatabase(res.data);
          if (res.data.students[0]) {
            setSelectedStudentId(res.data.students[0].id);
          }
          setActiveNav(res.data.templateConfig?.lockRaporDuringExam ? 'internship' : 'portal');
          return;
        } catch (err: any) {
          setAuthError(err.message || 'Tautan akses wali tidak valid.');
          return;
        }
      }

      // 3. Restore existing signed session on refresh / page reload
      if (getStoredSessionToken()) {
        try {
          const scoped = await fetchScopedDataFromServer({
            spreadsheetId: activeSheetId,
          });
          setBackendUser(scoped.user);
          applyServerDatabase(scoped.data);
          if (scoped.user.role === 'santri_ortu') {
            if (scoped.data.students[0]) {
              setSelectedStudentId(scoped.data.students[0].id);
            }
            setActiveNav(
              scoped.data.templateConfig?.lockRaporDuringExam ? 'internship' : 'portal'
            );
          }
          setSyncState('saved');
        } catch (err: any) {
          const msg = String(err?.message || '');
          const code = String(err?.code || '');
          // If session expired/unauthorized or Rapor locked during exam -> clear token cleanly and return to login gate
          if (
            msg.includes('Sesi login tidak valid') ||
            msg.includes('401') ||
            code === 'RAPOR_LOCKED_FOR_EXAM'
          ) {
            setStoredSessionToken(null);
            setBackendUser(null);
            if (code === 'RAPOR_LOCKED_FOR_EXAM') {
              setLoginTab('parent');
              setAuthError(msg);
            }
          } else {
            // Keep authenticated error visible — NEVER fall back to dummy data!
            setDbLoadError(
              msg ||
                'Gagal memuat data terbaru dari Google Sheets. Pastikan koneksi aktif dan coba muat ulang.'
            );
            setSyncState('error');
          }
        }
      }
    } finally {
      setIsBootstrapping(false);
      setSyncState((prev) => (prev === 'loading' ? 'idle' : prev));
    }
  }, [
    applyServerDatabase,
    initialNisnParam,
    initialPinParam,
    initialPortfolioSlug,
    initialSheetParam,
  ]);

  useEffect(() => {
    void bootstrapApp();
  }, [bootstrapApp]);

  const tpl = useMemo(
    () =>
      mergeTemplateConfig(
        db.students.length > 0 || db.periods.length > 0 || previewSampleMode
          ? db.templateConfig
          : publicTemplateConfig,
        DEFAULT_TEMPLATE_CONFIG
      ),
    [db.templateConfig, db.students.length, db.periods.length, previewSampleMode, publicTemplateConfig]
  );
  const theme = useMemo(() => getThemeStyles(tpl.accentTheme), [tpl.accentTheme]);

  const activePeriod = useMemo(
    () => db.periods.find((p) => p.isActive) || db.periods[db.periods.length - 1],
    [db.periods]
  );

  const [selectedYear, setSelectedYear] = useState<string>('2026/2027');
  const [selectedSemester, setSelectedSemester] = useState<'Gasal' | 'Genap'>('Gasal');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('std-alwan');

  // Keep selectedYear/semester/student valid when Google Sheets data loads
  useEffect(() => {
    if (activePeriod) {
      setSelectedYear((prev) =>
        db.periods.some((p) => p.tahunAkademik === prev) ? prev : activePeriod.tahunAkademik
      );
      setSelectedSemester((prev) =>
        db.periods.some((p) => p.semester === prev) ? prev : activePeriod.semester
      );
    }
  }, [activePeriod, db.periods]);

  useEffect(() => {
    if (db.students.length > 0) {
      setSelectedStudentId((prev) =>
        db.students.some((s) => s.id === prev) ? prev : db.students[0].id
      );
    }
  }, [db.students]);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [printMode, setPrintMode] = useState(false);
  const [examCardPrintMode, setExamCardPrintMode] = useState(false);
  const [internReportStudentId, setInternReportStudentId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewRole, setPreviewRole] = useState<UserRole>('admin');

  const actualRole: UserRole | null = previewSampleMode
    ? 'admin'
    : backendUser?.role || null;

  const effectiveRole: UserRole =
    actualRole === 'admin' ? previewRole : actualRole || 'santri_ortu';

  const lockedStudentId = useMemo(() => {
    if (effectiveRole !== 'santri_ortu') return null;
    if (backendUser?.studentId) return backendUser.studentId;
    return db.students[0]?.id || null;
  }, [effectiveRole, backendUser?.studentId, db.students]);

  useEffect(() => {
    if (effectiveRole === 'santri_ortu') {
      if (lockedStudentId) setSelectedStudentId(lockedStudentId);
      if (
        activeNav !== 'portal' &&
        activeNav !== 'portfolio' &&
        activeNav !== 'internship'
      ) {
        setActiveNav(tpl.lockRaporDuringExam ? 'internship' : 'portal');
      }
    }
  }, [effectiveRole, lockedStudentId, activeNav, tpl.lockRaporDuringExam]);

  const enterAlwanHanifPreview = (targetRole: UserRole = 'admin') => {
    setPreviewSampleMode(true);
    setBackendUser(null);
    setDbLoadError(null);
    setAuthError(null);
    setDb({ ...INITIAL_MDA_DATABASE });
    setSelectedStudentId('std-alwan');
    setSelectedYear('2026/2027');
    setSelectedSemester('Gasal');
    setPreviewRole(targetRole);
    setActiveNav(
      targetRole === 'santri_ortu'
        ? tpl.lockRaporDuringExam
          ? 'internship'
          : 'portal'
        : 'overview'
    );
    showToast(
      'ok',
      'Mode Pratinjau aktif dengan data contoh santri Alwan Hanif (tidak mengubah Google Sheets).'
    );
  };

  const exitPreviewSampleMode = () => {
    setPreviewSampleMode(false);
    setDb(EMPTY_DATABASE);
    setPreviewRole('admin');
    setActiveNav('overview');
  };

  const refreshFromServer = async (silent = false) => {
    if (previewSampleMode) return;
    if (!isOnline) {
      setSyncState('offline');
      if (!silent) showToast('err', 'Tidak dapat memuat ulang: koneksi internet terputus.');
      return;
    }
    setIsSyncing(true);
    setSyncState('loading');
    try {
      const res = await fetchScopedDataFromServer({
        spreadsheetId: preferredSheetId || db.spreadsheetId,
      });
      setBackendUser(res.user);
      applyServerDatabase(res.data);
      setSyncState('saved');
      if (!silent) showToast('ok', 'Data terbaru berhasil dimuat dari Google Sheets.');
    } catch (err: any) {
      setSyncState('error');
      const msg = err.message || 'Gagal memuat ulang data dari Google Sheets.';
      if (!silent) showToast('err', msg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleParentPinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!isOnline) {
      setAuthError('Koneksi internet terputus. Periksa jaringan Anda lalu coba masuk kembali.');
      return;
    }
    const identifier = loginNisn.trim();
    const pin = loginPin.trim();
    if (!identifier || !pin) {
      setAuthError('Masukkan ID Santri MDA atau Nama Lengkap Santri beserta PIN Akses.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginParentViaServer({
        identifier,
        pin,
        spreadsheetId: preferredSheetId || db.spreadsheetId,
      });
      setPreviewSampleMode(false);
      setBackendUser(res.user);
      applyServerDatabase(res.data);
      if (rememberLoginOnDevice) {
        const studentName = res.data.students[0]?.nama || identifier;
        setSavedDeviceCreds(
          upsertSavedDeviceCred({
            roleGroup: 'parent',
            identifier,
            displayName: studentName,
            pin,
            savedAt: new Date().toISOString(),
          })
        );
      }
      if (res.data.students[0]) {
        setSelectedStudentId(res.data.students[0].id);
      }
      setActiveNav(res.data.templateConfig?.lockRaporDuringExam ? 'internship' : 'portal');
      setSyncState('saved');
      showToast('ok', `Selamat datang ${res.user.name}`);
    } catch (err: any) {
      setAuthError(err.message || 'ID/Nama Santri atau PIN Akses tidak sesuai.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleTeacherPinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!isOnline) {
      setAuthError('Koneksi internet terputus. Periksa jaringan Anda lalu coba masuk kembali.');
      return;
    }
    const identifier = loginTeacherInput.trim();
    const pin = loginTeacherPin.trim();
    if (!identifier || !pin) {
      setAuthError('Masukkan Nama Lengkap, ID/Kode Guru, atau Email beserta PIN Akses.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginStaffPinViaServer({
        identifier,
        pin,
        spreadsheetId: preferredSheetId || db.spreadsheetId,
      });
      setPreviewSampleMode(false);
      setBackendUser(res.user);
      applyServerDatabase(res.data);
      if (rememberLoginOnDevice) {
        setSavedDeviceCreds(
          upsertSavedDeviceCred({
            roleGroup: 'admin',
            identifier,
            displayName: res.user.name || identifier,
            pin,
            savedAt: new Date().toISOString(),
          })
        );
      }
      setActiveNav('overview');
      setSyncState('saved');
      showToast(
        'ok',
        `Berhasil masuk sebagai ${res.user.name} (${res.user.role === 'admin' ? 'Admin MDA' : 'Guru / Wali'})`
      );
    } catch (err: any) {
      setAuthError(err.message || 'Nama/ID/Email Guru atau PIN Akses tidak sesuai.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleCbtStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!isOnline) {
      setAuthError('Koneksi internet terputus. Periksa jaringan Anda lalu coba masuk kembali.');
      return;
    }
    const identifier = loginNisn.trim();
    const pin = loginPin.trim();
    if (!identifier || !pin) {
      setAuthError('Masukkan ID/NIS/Nama Lengkap Santri beserta PIN Akses Ujian.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await loginCbtViaServer({
        identifier,
        pin,
        spreadsheetId: preferredSheetId || db.spreadsheetId,
      });
      setPreviewSampleMode(false);
      setBackendUser(res.user);
      applyServerDatabase(res.data);
      if (rememberLoginOnDevice) {
        const studentName = res.data.students[0]?.nama || identifier;
        setSavedDeviceCreds(
          upsertSavedDeviceCred({
            roleGroup: 'parent',
            identifier,
            displayName: studentName,
            pin,
            savedAt: new Date().toISOString(),
          })
        );
      }
      setSyncState('saved');
    } catch (err: any) {
      setAuthError(err.message || 'ID/NIS Santri atau PIN Akses tidak sesuai.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutViaServer();
    setBackendUser(null);
    setPreviewSampleMode(false);
    setDb(EMPTY_DATABASE);
    setDbLoadError(null);
    setAuthError(null);
    setPreviewRole('admin');
    setSyncState('idle');
  };

  const ensureOnlineForWrite = () => {
    if (!isOnline) {
      setSyncState('offline');
      showToast(
        'err',
        'Koneksi internet terputus! Data TIDAK disimpan. Sambungkan internet terlebih dahulu lalu tekan Simpan ulang.'
      );
      return false;
    }
    return true;
  };

  const executeReportSave = async (
    report: SemesterReport,
    expectedUpdatedAt?: string,
    forceOverwrite = false
  ) => {
    if (!ensureOnlineForWrite()) return;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await saveReportOnServer({
        report,
        expectedUpdatedAt,
        forceOverwrite,
        spreadsheetId: db.spreadsheetId || preferredSheetId,
      });
      applyServerDatabase(res.data);
      setSyncState('saved');
      setConflictDialog(null);
      showToast('ok', 'Nilai rapor berhasil disimpan & tersinkron ke Google Sheets.');
    } catch (err: any) {
      if (err instanceof ApiConflictError) {
        setSyncState('error');
        setConflictDialog({
          report,
          serverUpdatedAt: err.serverUpdatedAt,
          serverReport: err.serverReport,
          message: err.message,
        });
        return;
      }
      setSyncState('error');
      showToast('err', `Gagal menyimpan ke Google Sheets: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveReport = (report: SemesterReport) => {
    const studentName =
      db.students.find((s) => s.id === report.studentId)?.nama || 'Santri';

    if (previewSampleMode) {
      const exists = db.reports.some((r) => r.id === report.id);
      const nextReports = exists
        ? db.reports.map((r) => (r.id === report.id ? report : r))
        : [...db.reports, report];
      setDb({ ...db, reports: nextReports });
      showToast(
        'ok',
        `Pratinjau rapor ${studentName} diperbarui (hanya simulasi, tidak mengubah Google Sheets).`
      );
      return;
    }

    const existing = db.reports.find((r) => r.id === report.id);
    setConfirmDialog({
      open: true,
      title: 'Simpan Perubahan Nilai Rapor?',
      message: `Nilai rapor semester ${report.semester} ${report.tahunAkademik} untuk ${studentName} akan disimpan permanen berdasarkan ID unik ke Google Sheets.`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        await executeReportSave(report, existing?.updatedAt, false);
      },
    });
  };

  const handleSaveBatchReports = (
    reports: SemesterReport[],
    summaryLabel?: string,
    gradeWeightsUpdate?: { subjectKey?: string; weights: GradeWeights }
  ): Promise<boolean> => {
    if (reports.length === 0 && !gradeWeightsUpdate?.weights) {
      return Promise.resolve(false);
    }

    if (previewSampleMode) {
      setDb((prev) => {
        const nextMap = new Map(prev.reports.map((r) => [r.id, r]));
        reports.forEach((r) => nextMap.set(r.id, r));
        let nextTemplate: BrandingTemplateConfig = mergeTemplateConfig(
          prev.templateConfig,
          DEFAULT_TEMPLATE_CONFIG
        );
        if (gradeWeightsUpdate?.weights) {
          if (gradeWeightsUpdate.subjectKey) {
            nextTemplate = {
              ...nextTemplate,
              subjectGradeWeights: {
                ...(nextTemplate.subjectGradeWeights || {}),
                [gradeWeightsUpdate.subjectKey]: gradeWeightsUpdate.weights,
              },
            };
          } else {
            nextTemplate = {
              ...nextTemplate,
              gradeWeights: gradeWeightsUpdate.weights,
            };
          }
        }
        return {
          ...prev,
          reports: Array.from(nextMap.values()),
          templateConfig: nextTemplate,
        };
      });
      showToast(
        'ok',
        reports.length > 0
          ? `Pratinjau ${reports.length} nilai rapor (${summaryLabel || 'Mapel'}) diperbarui.`
          : `Pratinjau bobot nilai (${summaryLabel || 'Mapel'}) diperbarui.`
      );
      return Promise.resolve(true);
    }

    const weightSummary = gradeWeightsUpdate?.weights
      ? `bobot (${gradeWeightsUpdate.weights.sk}/${gradeWeightsUpdate.weights.tg}/${gradeWeightsUpdate.weights.ul}/${gradeWeightsUpdate.weights.uas}%)`
      : '';
    const actionTargetLabel =
      reports.length > 0 && weightSummary
        ? `${reports.length} rapor santri & ${weightSummary}`
        : reports.length > 0
          ? `${reports.length} rapor santri`
          : `Pengaturan ${weightSummary}`;

    return new Promise<boolean>((resolve) => {
      setConfirmDialog({
        open: true,
        title:
          reports.length > 0
            ? 'Simpan Nilai & Bobot Mapel ke Google Sheets?'
            : 'Simpan Pengaturan Bobot Nilai ke Google Sheets?',
        message: `${actionTargetLabel}${summaryLabel ? ` (${summaryLabel})` : ''} akan diperbarui dan disinkronkan secara otomatis ke Google Sheets.`,
        confirmLabel:
          reports.length > 0 ? 'Simpan Semua Nilai' : 'Simpan Bobot Nilai',
        onConfirm: async () => {
          if (!ensureOnlineForWrite()) {
            resolve(false);
            return;
          }
          setIsSyncing(true);
          setSyncState('saving');
          try {
            const res = await saveReportsBatchOnServer({
              reports,
              spreadsheetId: db.spreadsheetId || preferredSheetId,
              gradeWeightsUpdate,
            });
            applyServerDatabase(res.data);
            if (res.data?.templateConfig) {
              setPublicTemplateConfig(res.data.templateConfig);
            }
            setSyncState('saved');
            showToast(
              'ok',
              reports.length > 0
                ? `${res.reports.length || reports.length} nilai rapor santri${weightSummary ? ` & ${weightSummary}` : ''} berhasil disimpan & tersinkron ke Google Sheets.`
                : `Pengaturan ${weightSummary || 'bobot nilai'} berhasil disimpan permanen ke Google Sheets.`
            );
            resolve(true);
          } catch (err: any) {
            setSyncState('error');
            showToast('err', `Gagal menyimpan massal ke Google Sheets: ${err.message}`);
            resolve(false);
          } finally {
            setIsSyncing(false);
          }
        },
        onCancel: () => {
          resolve(false);
        },
      });
    });
  };

  const handleSaveStudents = (nextStudents: Student[]) => {
    if (previewSampleMode) {
      setDb({ ...db, students: nextStudents });
      showToast('ok', 'Data santri diperbarui di mode pratinjau.');
      return;
    }

    const deleted = db.students.filter(
      (old) => !nextStudents.some((n) => n.id === old.id)
    );
    const upserted = nextStudents.filter((n) => {
      const prev = db.students.find((old) => old.id === n.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(n);
    });

    if (deleted.length === 0 && upserted.length === 0) return;

    setConfirmDialog({
      open: true,
      title:
        deleted.length > 0
          ? 'Hapus Data Santri dari Google Sheets?'
          : 'Simpan Perubahan Data Santri?',
      message:
        deleted.length > 0
          ? `Santri "${deleted[0].nama}" akan dihapus permanen dari tab Santri di Google Sheets.`
          : `Perubahan data (${upserted.map((s) => s.nama).join(', ')}) akan disimpan ke Google Sheets tanpa menimpa santri lain.`,
      confirmLabel: deleted.length > 0 ? 'Hapus Permanen' : 'Simpan ke Google Sheets',
      variant: deleted.length > 0 ? 'danger' : 'primary',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const sheetId = db.spreadsheetId || preferredSheetId;
          let latestDb = db;
          for (const d of deleted) {
            const res = await deleteStudentOnServer({
              studentId: d.id,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          for (const s of upserted) {
            const res = await upsertStudentOnServer({
              student: s,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          applyServerDatabase(latestDb);
          setSyncState('saved');
          showToast('ok', 'Data santri berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan data santri.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleBulkImportStudents = async (payload: {
    students: Student[];
    userAccess: UserAccess[];
    duplicatePolicy: 'skip' | 'update';
  }): Promise<boolean> => {
    if (payload.students.length === 0) return false;

    if (previewSampleMode) {
      setDb((prev) => {
        const nextStudents = [...prev.students];
        const idRemap = new Map<string, string>();
        let added = 0;
        let updated = 0;
        let skipped = 0;

        for (const incoming of payload.students) {
          const nisnKey = incoming.nisnMda.trim().toLowerCase();
          const idx = nextStudents.findIndex(
            (s) =>
              s.id === incoming.id ||
              (Boolean(nisnKey) && s.nisnMda.trim().toLowerCase() === nisnKey)
          );
          if (idx !== -1) {
            idRemap.set(incoming.id, nextStudents[idx].id);
            if (payload.duplicatePolicy === 'update') {
              nextStudents[idx] = { ...nextStudents[idx], ...incoming, id: nextStudents[idx].id };
              updated += 1;
            } else {
              skipped += 1;
            }
          } else {
            nextStudents.push(incoming);
            idRemap.set(incoming.id, incoming.id);
            added += 1;
          }
        }

        const nextAccess = [...prev.userAccess];
        let addedAcc = 0;
        for (const rawAcc of payload.userAccess) {
          const resolvedId = idRemap.get(rawAcc.linkedStudentId) || rawAcc.linkedStudentId;
          const existsAcc = nextAccess.some(
            (u) => u.id === rawAcc.id || (u.role === 'santri_ortu' && u.linkedStudentId === resolvedId)
          );
          if (!existsAcc) {
            nextAccess.push({ ...rawAcc, linkedStudentId: resolvedId });
            addedAcc += 1;
          }
        }

        showToast(
          'ok',
          `Pratinjau import: ${added} santri baru${updated > 0 ? `, ${updated} diperbarui` : ''}${skipped > 0 ? `, ${skipped} duplikat dilewati` : ''} (+${addedAcc} akses login).`
        );
        return { ...prev, students: nextStudents, userAccess: nextAccess };
      });
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await bulkImportStudentsOnServer({
        students: payload.students,
        userAccess: payload.userAccess,
        duplicatePolicy: payload.duplicatePolicy,
        spreadsheetId: db.spreadsheetId || preferredSheetId,
      });
      applyServerDatabase(res.data);
      setSyncState('saved');
      showToast(
        'ok',
        `Import sukses! ${res.addedCount} santri baru ditambahkan${
          res.updatedCount > 0 ? `, ${res.updatedCount} diperbarui` : ''
        }${res.skippedCount > 0 ? `, ${res.skippedCount} duplikat dilewati` : ''} (+${res.addedAccessCount} akses login ke Google Sheets).`
      );
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal mengimpor data santri secara massal.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateStudentPhoto = (studentId: string, fotoUrl: string) => {
    const target = db.students.find((s) => s.id === studentId);
    if (!target) return;
    const updatedStudent: Student = { ...target, fotoUrl };

    if (previewSampleMode) {
      setDb({
        ...db,
        students: db.students.map((s) => (s.id === studentId ? updatedStudent : s)),
      });
      showToast('ok', 'Foto santri diperbarui di mode pratinjau.');
      return;
    }

    setConfirmDialog({
      open: true,
      title: 'Simpan Foto Profil Santri?',
      message: `Foto profil ${target.nama} akan diperbarui di Google Sheets.`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await upsertStudentOnServer({
            student: updatedStudent,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.data);
          setSyncState('saved');
          showToast('ok', 'Foto profil santri tersimpan di Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan foto santri.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleUpdateStudentPortfolioLinks = (
    studentId: string,
    patch: {
      portfolioSlug?: string;
      behanceUrl?: string;
      portfolioPdfUrl?: string;
      portfolioPdfSubject?: string;
    }
  ) => {
    const target = db.students.find((s) => s.id === studentId);
    if (!target) return;
    const updatedStudent: Student = {
      ...target,
      ...(patch.portfolioSlug !== undefined ? { portfolioSlug: patch.portfolioSlug } : {}),
      ...(patch.behanceUrl !== undefined ? { behanceUrl: patch.behanceUrl } : {}),
      ...(patch.portfolioPdfUrl !== undefined
        ? { portfolioPdfUrl: patch.portfolioPdfUrl }
        : {}),
      ...(patch.portfolioPdfSubject !== undefined
        ? { portfolioPdfSubject: patch.portfolioPdfSubject }
        : {}),
    };

    if (previewSampleMode) {
      setDb({
        ...db,
        students: db.students.map((s) => (s.id === studentId ? updatedStudent : s)),
      });
      showToast('ok', 'Link portofolio diperbarui di mode pratinjau.');
      return;
    }

    setConfirmDialog({
      open: true,
      title: 'Simpan Link Portofolio Santri?',
      message: `Link Portofolio Behance dan PDF Kumpulan Karya untuk ${target.nama} akan disimpan ke Google Sheets.`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await upsertStudentOnServer({
            student: updatedStudent,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.data);
          setSyncState('saved');
          showToast('ok', 'Link portofolio santri berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan link portofolio.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSavePortfolioSummary = (
    studentId: string,
    tahunAkademik: string,
    semester: 'Gasal' | 'Genap',
    summaryText: string
  ) => {
    const targetStudent = db.students.find((s) => s.id === studentId);
    if (!targetStudent) return;
    const existing =
      db.reports.find(
        (r) =>
          r.studentId === studentId &&
          r.tahunAkademik === tahunAkademik &&
          r.semester === semester
      ) || db.reports.find((r) => r.studentId === studentId);

    const updatedReport: SemesterReport = existing
      ? {
          ...existing,
          ringkasanPortofolio: summaryText,
          updatedAt: new Date().toISOString(),
        }
      : {
          ...buildBaselineReportForStudent(targetStudent, tahunAkademik, semester, db),
          ringkasanPortofolio: summaryText,
          updatedAt: new Date().toISOString(),
        };

    handleSaveReport(updatedReport);
  };

  const handleSaveTeachers = (nextTeachers: TeacherClass[]) => {
    if (previewSampleMode) {
      setDb({ ...db, teachers: nextTeachers });
      showToast('ok', 'Data guru diperbarui di mode pratinjau.');
      return;
    }

    const deleted = db.teachers.filter(
      (old) => !nextTeachers.some((n) => n.id === old.id)
    );
    const upserted = nextTeachers.filter((n) => {
      const prev = db.teachers.find((old) => old.id === n.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(n);
    });
    if (deleted.length === 0 && upserted.length === 0) return;

    setConfirmDialog({
      open: true,
      title:
        deleted.length > 0
          ? 'Hapus Data Guru dari Google Sheets?'
          : 'Simpan Data Guru, TTD & Wali Kelas?',
      message: `Perubahan pada tab Guru_Kelas akan disimpan permanen ke Google Sheets.`,
      confirmLabel: deleted.length > 0 ? 'Hapus' : 'Simpan ke Google Sheets',
      variant: deleted.length > 0 ? 'danger' : 'primary',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const sheetId = db.spreadsheetId || preferredSheetId;
          let latestDb = db;
          for (const d of deleted) {
            const res = await deleteTeacherOnServer({
              teacherId: d.id,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          for (const t of upserted) {
            const res = await upsertTeacherOnServer({
              teacher: t,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          applyServerDatabase(latestDb);
          setSyncState('saved');
          showToast('ok', 'Data guru & TTD digital berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan data guru.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSavePeriods = (nextPeriods: AcademicPeriod[]) => {
    if (previewSampleMode) {
      setDb({ ...db, periods: nextPeriods });
      showToast('ok', 'Periode akademik diperbarui di mode pratinjau.');
      return;
    }

    const changed = nextPeriods.filter((n) => {
      const prev = db.periods.find((old) => old.id === n.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(n);
    });
    const targetPeriod = changed.find((p) => p.isActive) || changed[0] || nextPeriods[0];
    if (!targetPeriod) return;

    setConfirmDialog({
      open: true,
      title: 'Simpan Pengaturan Semester, KKM & TTD Pengesahan?',
      message: `Pengaturan periode ${targetPeriod.semester} ${targetPeriod.tahunAkademik} akan disimpan ke tab Master_Akademik Google Sheets.`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const sheetId = db.spreadsheetId || preferredSheetId;
          let latestDb = db;
          for (const p of changed) {
            const res = await upsertPeriodOnServer({
              period: p,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          applyServerDatabase(latestDb);
          setSyncState('saved');
          showToast('ok', 'Periode akademik & TTD pengesahan disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan periode akademik.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSavePortfolios = (nextPortfolios: PortfolioProject[]) => {
    if (previewSampleMode) {
      setDb({ ...db, portfolios: nextPortfolios });
      showToast('ok', 'Portofolio diperbarui di mode pratinjau.');
      return;
    }

    const deleted = db.portfolios.filter(
      (old) => !nextPortfolios.some((n) => n.id === old.id)
    );
    const upserted = nextPortfolios.filter((n) => {
      const prev = db.portfolios.find((old) => old.id === n.id);
      return !prev || JSON.stringify(prev) !== JSON.stringify(n);
    });
    if (deleted.length === 0 && upserted.length === 0) return;

    const isPureDelete = deleted.length > 0 && upserted.length === 0;
    setConfirmDialog({
      open: true,
      title: isPureDelete
        ? 'Hapus Karya Portofolio?'
        : upserted.length > 1
          ? `Simpan Perubahan Karya Portofolio?`
          : 'Simpan Karya Portofolio?',
      message: isPureDelete
        ? `Karya "${deleted[0].judul}" akan dihapus dari tab Portofolio Google Sheets.`
        : `Perubahan karya & dokumentasi foto Student Portfolio (${upserted.length} item data) akan disimpan ke Google Sheets.`,
      confirmLabel: isPureDelete ? 'Hapus' : 'Simpan ke Google Sheets',
      variant: isPureDelete ? 'danger' : 'primary',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const sheetId = db.spreadsheetId || preferredSheetId;
          let latestDb = db;
          for (const d of deleted) {
            const res = await deletePortfolioOnServer({
              portfolioId: d.id,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          }
          if (upserted.length > 1) {
            const res = await upsertPortfoliosBatchOnServer({
              projects: upserted,
              spreadsheetId: sheetId,
            });
            latestDb = res.data;
          } else {
            for (const p of upserted) {
              const res = await upsertPortfolioOnServer({
                project: p,
                spreadsheetId: sheetId,
              });
              latestDb = res.data;
            }
          }
          applyServerDatabase(latestDb);
          setSyncState('saved');
          showToast('ok', 'Portofolio karya berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan karya portofolio.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSaveTemplateConfig = (templateConfig: BrandingTemplateConfig) => {
    if (previewSampleMode) {
      setDb({ ...db, templateConfig });
      showToast('ok', 'Template tampilan diperbarui di mode pratinjau.');
      return;
    }

    setConfirmDialog({
      open: true,
      title: 'Simpan Pengaturan Tampilan & Template?',
      message:
        'Perubahan tulisan sampul, kontak, logo, foto cover, dan tema warna MDA akan disimpan ke Google Sheets.',
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const compactedTemplate: BrandingTemplateConfig = {
            ...templateConfig,
            stempelUrl: await compactSignatureAssetDataUrl(
              templateConfig.stempelUrl,
              'stamp',
              12000
            ),
            customLogoUrl: await shrinkImageDataUrlWebp(
              templateConfig.customLogoUrl || '',
              28000,
              420
            ),
            coverPhotoUrl: await shrinkImageDataUrlWebp(
              templateConfig.coverPhotoUrl || '',
              30000,
              720
            ),
          };
          const res = await saveTemplateOnServer({
            templateConfig: compactedTemplate,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.data);
          setPublicTemplateConfig(res.data.templateConfig || compactedTemplate);
          setSyncState('saved');
          setLastSyncError(null);
          showToast('ok', 'Template & branding berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          const errMsg = err?.message || 'Gagal menyimpan template ke Google Sheets.';
          setSyncState('error');
          setLastSyncError(errMsg);
          showToast('err', errMsg);
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleSaveExamCardConfigDirect = async (
    nextExamCardConfig: ExamCardConfig
  ): Promise<boolean> => {
    if (previewSampleMode) {
      setDb((prev) => ({
        ...prev,
        templateConfig: {
          ...tpl,
          examCardConfig: nextExamCardConfig,
        },
      }));
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const compactedTemplate: BrandingTemplateConfig = {
        ...tpl,
        examCardConfig: nextExamCardConfig,
        stempelUrl: await compactSignatureAssetDataUrl(tpl.stempelUrl, 'stamp', 12000),
        customLogoUrl: await shrinkImageDataUrlWebp(tpl.customLogoUrl || '', 28000, 420),
        coverPhotoUrl: await shrinkImageDataUrlWebp(tpl.coverPhotoUrl || '', 30000, 720),
      };
      const res = await saveTemplateOnServer({
        templateConfig: compactedTemplate,
        spreadsheetId: db.spreadsheetId || preferredSheetId,
      });
      applyServerDatabase(res.data);
      setPublicTemplateConfig(res.data.templateConfig || compactedTemplate);
      setSyncState('saved');
      setLastSyncError(null);
      return true;
    } catch (err: any) {
      const errMsg =
        err?.message || 'Gagal menyimpan pengaturan kartu ujian ke Google Sheets.';
      setSyncState('error');
      setLastSyncError(errMsg);
      showToast('err', errMsg);
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateStudentPhotoDirect = async (
    studentId: string,
    fotoUrl: string
  ): Promise<boolean> => {
    const target = db.students.find((s) => s.id === studentId);
    if (!target) return false;
    const safeFotoUrl = fotoUrl.startsWith('data:image/')
      ? await shrinkImageDataUrlWebp(fotoUrl, 12000, 320)
      : fotoUrl;
    const updatedStudent: Student = { ...target, fotoUrl: safeFotoUrl };

    if (previewSampleMode) {
      setDb((prev) => ({
        ...prev,
        students: prev.students.map((s) => (s.id === studentId ? updatedStudent : s)),
      }));
      showToast('ok', `Foto ${target.nama} diperbarui di mode pratinjau.`);
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await upsertStudentOnServer({
        student: updatedStudent,
        spreadsheetId: db.spreadsheetId || preferredSheetId,
      });
      applyServerDatabase(res.data);
      setSyncState('saved');
      setLastSyncError(null);
      showToast('ok', `Foto ${target.nama} tersimpan ke Google Sheets.`);
      return true;
    } catch (err: any) {
      const errMsg = err?.message || 'Gagal menyimpan foto santri.';
      setSyncState('error');
      setLastSyncError(errMsg);
      showToast('err', errMsg);
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveSignatureSettings = async ({
    templateConfig,
    periods: nextPeriods,
    teachers: nextTeachers,
  }: {
    templateConfig: BrandingTemplateConfig;
    periods: AcademicPeriod[];
    teachers: TeacherClass[];
  }) => {
    if (previewSampleMode) {
      setDb((prev) => ({
        ...prev,
        templateConfig,
        periods: nextPeriods,
        teachers: nextTeachers,
      }));
      showToast('ok', 'Pengaturan TTD, stempel & skala diperbarui di mode pratinjau.');
      return;
    }

    if (!ensureOnlineForWrite()) return;
    setIsSyncing(true);
    setSyncState('saving');
    setLastSyncError(null);

    try {
      // Auto-compact any oversized/legacy signature, stamp, logo, or cover DataURLs to ultra-light transparent WebP <= 12k chars
      const compactedTemplate: BrandingTemplateConfig = {
        ...templateConfig,
        stempelUrl: await compactSignatureAssetDataUrl(
          templateConfig.stempelUrl,
          'stamp',
          12000
        ),
        customLogoUrl: await shrinkImageDataUrlWebp(
          templateConfig.customLogoUrl || '',
          28000,
          420
        ),
        coverPhotoUrl: await shrinkImageDataUrlWebp(
          templateConfig.coverPhotoUrl || '',
          30000,
          720
        ),
      };

      const compactedPeriods: AcademicPeriod[] = await Promise.all(
        normalizeAcademicPeriods(nextPeriods).map(async (p) => ({
          ...p,
          ttdMudirUrl: await compactSignatureAssetDataUrl(p.ttdMudirUrl, 'signature', 12000),
          ttdKepalaUnitUrl: await compactSignatureAssetDataUrl(
            p.ttdKepalaUnitUrl,
            'signature',
            12000
          ),
        }))
      );

      const compactedTeachers: TeacherClass[] = await Promise.all(
        nextTeachers.map(async (t) => ({
          ...t,
          ttdUrl: await compactSignatureAssetDataUrl(t.ttdUrl, 'signature', 12000),
        }))
      );

      const changedPeriods = compactedPeriods.filter((n) => {
        const prev = db.periods.find((old) => old.id === n.id);
        return !prev || JSON.stringify(prev) !== JSON.stringify(n);
      });
      const changedTeachers = compactedTeachers.filter((n) => {
        const prev = db.teachers.find((old) => old.id === n.id);
        return !prev || JSON.stringify(prev) !== JSON.stringify(n);
      });
      const templateChanged =
        JSON.stringify(compactedTemplate) !== JSON.stringify(db.templateConfig);

      if (
        changedPeriods.length === 0 &&
        changedTeachers.length === 0 &&
        !templateChanged
      ) {
        setSyncState('saved');
        showToast('ok', 'Pengaturan TTD & stempel sudah mutakhir.');
        return;
      }

      const sheetId = db.spreadsheetId || preferredSheetId;
      const res = await saveSignatureSettingsOnServer({
        templateConfig: compactedTemplate,
        periods: changedPeriods,
        teachers: changedTeachers,
        spreadsheetId: sheetId,
      });

      applyServerDatabase(res.data);
      setPublicTemplateConfig(res.data.templateConfig || compactedTemplate);
      setSyncState('saved');
      setLastSyncError(null);
      showToast(
        'ok',
        'Tanda tangan, stempel & skala e-Rapor berhasil tersinkron ke Google Sheets.'
      );
    } catch (err: any) {
      const errMsg =
        err?.message || 'Gagal menyimpan tanda tangan & stempel ke Google Sheets.';
      setSyncState('error');
      setLastSyncError(errMsg);
      showToast('err', errMsg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternProfile = async (profile: InternProfile): Promise<boolean> => {
    if (previewSampleMode) {
      setDb((prev) => {
        const list = prev.internProfiles || [];
        const exists = list.some((p) => p.studentId === profile.studentId);
        return {
          ...prev,
          internProfiles: exists
            ? list.map((p) => (p.studentId === profile.studentId ? profile : p))
            : [...list, profile],
        };
      });
      showToast('ok', 'Profil magang diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await upsertInternProfileOnServer(profile);
      applyServerDatabase(res.data);
      setSyncState('saved');
      showToast('ok', 'Profil magang santri berhasil disimpan ke Google Sheets.');
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menyimpan profil magang.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternSignature = async (
    params:
      | { kind: 'santri'; studentId: string; ttdUrl: string }
      | { kind: 'advisor'; advisorName: string; ttdUrl: string }
  ): Promise<boolean> => {
    if (previewSampleMode) {
      if (params.kind === 'santri') {
        setDb((prev) => {
          const list = prev.internProfiles || [];
          const exists = list.some((p) => p.studentId === params.studentId);
          return {
            ...prev,
            internProfiles: exists
              ? list.map((p) =>
                  p.studentId === params.studentId
                    ? { ...p, santriTtdUrl: params.ttdUrl, updatedAt: new Date().toISOString() }
                    : p
                )
              : [
                  ...list,
                  {
                    id: params.studentId,
                    studentId: params.studentId,
                    tempatMagang: '',
                    waktuMagang: '',
                    kompetensiMagang: '',
                    incomeMagangRp: 0,
                    pembimbingNama: '',
                    santriTtdUrl: params.ttdUrl,
                    updatedAt: new Date().toISOString(),
                  },
                ],
          };
        });
      }
      showToast('ok', 'Tanda tangan digital diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await upsertInternSignatureOnServer(params);
      applyServerDatabase(res.data);
      setSyncState('saved');
      showToast(
        'ok',
        params.ttdUrl
          ? 'Tanda tangan digital PKL berhasil disimpan ke Google Sheets.'
          : 'Tanda tangan digital PKL berhasil dihapus.'
      );
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err?.message || 'Gagal menyimpan tanda tangan digital PKL.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternDailyLog = async (log: InternDailyLog): Promise<boolean> => {
    if (previewSampleMode) {
      setDb((prev) => {
        const list = prev.internDailyLogs || [];
        const exists = list.some(
          (l) => l.studentId === log.studentId && l.tanggal === log.tanggal
        );
        return {
          ...prev,
          internDailyLogs: exists
            ? list.map((l) =>
                l.studentId === log.studentId && l.tanggal === log.tanggal ? log : l
              )
            : [...list, log],
        };
      });
      showToast('ok', 'Jurnal harian & tracker ibadah diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await upsertInternDailyLogOnServer(log);
      applyServerDatabase(res.data);
      setSyncState('saved');
      showToast('ok', 'Jurnal harian magang & tracker ibadah tersimpan ke Google Sheets.');
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menyimpan jurnal harian magang.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternTrackerItems = async (
    items: InternTrackerItem[],
    halamanPerJuz?: number
  ): Promise<boolean> => {
    const cleanPerJuz =
      typeof halamanPerJuz === 'number' && Number.isFinite(halamanPerJuz) && halamanPerJuz >= 1
        ? Math.round(halamanPerJuz)
        : tpl.internHalamanPerJuz || 20;

    if (previewSampleMode) {
      setDb((prev) => ({
        ...prev,
        templateConfig: {
          ...tpl,
          internTrackerItems: items,
          internHalamanPerJuz: cleanPerJuz,
        },
      }));
      showToast('ok', 'Item tracker ibadah diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await saveInternTrackerConfigOnServer(items, cleanPerJuz);
      applyServerDatabase(res.data);
      if (res.data.templateConfig) {
        setPublicTemplateConfig(res.data.templateConfig);
      }
      setSyncState('saved');
      showToast('ok', 'Pengaturan tracker ibadah & target Juz berhasil disimpan ke Google Sheets.');
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menyimpan item tracker ibadah.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternProgramConfig = async (
    programConfig: InternProgramConfig
  ): Promise<boolean> => {
    const currentItems = Array.isArray(tpl.internTrackerItems)
      ? tpl.internTrackerItems
      : DEFAULT_TEMPLATE_CONFIG.internTrackerItems || [];
    const currentPerJuz = tpl.internHalamanPerJuz || 20;

    if (previewSampleMode) {
      setDb((prev) => ({
        ...prev,
        templateConfig: {
          ...tpl,
          internProgramConfig: programConfig,
        },
      }));
      showToast('ok', 'Program, jadwal & divisi PKL diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await saveInternTrackerConfigOnServer(
        currentItems,
        currentPerJuz,
        programConfig
      );
      applyServerDatabase(res.data);
      if (res.data.templateConfig) {
        setPublicTemplateConfig(res.data.templateConfig);
      }
      setSyncState('saved');
      showToast('ok', 'Pengaturan program, jadwal & divisi PKL tersimpan ke Google Sheets.');
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menyimpan pengaturan program PKL.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveInternPlacements = async (
    studentPlacements: Record<string, InternStudentPlacement>,
    groupConfigs?: Record<string, InternGroupConfig>
  ): Promise<boolean> => {
    const baseProgram = normalizeInternProgram(
      tpl.internProgramConfig,
      DEFAULT_TEMPLATE_CONFIG.internProgramConfig
    );

    if (previewSampleMode) {
      const mergedProgram = normalizeInternProgram(
        {
          ...baseProgram,
          studentPlacements,
          ...(groupConfigs ? { groupConfigs } : {}),
        },
        baseProgram
      );
      setDb((prev) => ({
        ...prev,
        templateConfig: {
          ...tpl,
          internProgramConfig: mergedProgram,
        },
      }));
      showToast('ok', 'Penempatan divisi, kelompok & target PKL santri diperbarui di mode pratinjau.');
      return true;
    }

    if (!ensureOnlineForWrite()) return false;
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const res = await saveInternPlacementsOnServer(studentPlacements, groupConfigs);
      applyServerDatabase(res.data);
      if (res.data.templateConfig) {
        setPublicTemplateConfig(
          mergeTemplateConfig(res.data.templateConfig, DEFAULT_TEMPLATE_CONFIG)
        );
      }
      setSyncState('saved');
      showToast('ok', 'Penempatan divisi, kelompok & target santri tersimpan ke Google Sheets.');
      return true;
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menyimpan penempatan santri.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveUserAccess = (userAccess: UserAccess[]) => {
    if (previewSampleMode) {
      setDb({ ...db, userAccess });
      showToast('ok', 'Hak akses diperbarui di mode pratinjau.');
      return;
    }

    setConfirmDialog({
      open: true,
      title: 'Perbarui Hak Akses Pengguna?',
      message: `Pengaturan hak akses (${userAccess.length} akun) akan disimpan ke tab Hak_Akses Google Sheets.`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await saveAccessOnServer({
            userAccess,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.data);
          setSyncState('saved');
          showToast('ok', 'Hak akses pengguna berhasil disimpan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan hak akses.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleConnectSpreadsheet = async (urlOrId: string) => {
    if (!ensureOnlineForWrite()) return;
    const id = extractSpreadsheetId(urlOrId);
    setIsSyncing(true);
    setSyncState('saving');
    try {
      const connected = await connectSpreadsheetOnServer({
        spreadsheetId: id,
      });
      applyServerDatabase(connected.data);
      setSyncState('saved');
      showToast(
        'ok',
        `Berhasil terhubung ke "${connected.data.spreadsheetTitle}". Data diambil langsung dari Google Sheets.`
      );
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menghubungkan spreadsheet tersebut.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConnectAppsScript = async (appsScriptUrl: string) => {
    if (!ensureOnlineForWrite()) return;
    setIsSyncing(true);
    setSyncState('loading');
    try {
      const connected = await connectAppsScriptOnServer({ appsScriptUrl });
      applyServerDatabase(connected.data);
      const latestHealth = await fetchServerHealth(connected.data.spreadsheetId);
      setServerHealth(latestHealth);
      setSyncState('saved');
      showToast(
        'ok',
        'Google Apps Script Web App berhasil terhubung & data terbaru dimuat dari Google Sheets.'
      );
    } catch (err: any) {
      setSyncState('error');
      showToast('err', err.message || 'Gagal menghubungkan URL Google Apps Script.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveAllAppsScript = () => {
    if (!ensureOnlineForWrite()) return;
    const sourceData =
      db.students.length > 0 || db.reports.length > 0 ? db : INITIAL_MDA_DATABASE;
    setConfirmDialog({
      open: true,
      title: 'Kirim Seluruh Data ke Google Apps Script (POST saveAll)?',
      message: `Sebanyak ${sourceData.students.length} santri, ${sourceData.reports.length} rapor, ${sourceData.teachers.length} guru, dan ${sourceData.portfolios.length} karya akan dikirim ke endpoint Google Apps Script Anda.`,
      confirmLabel: 'Kirim (POST saveAll)',
      onConfirm: async () => {
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await saveAllAppsScriptOnServer({ data: sourceData });
          applyServerDatabase(res.data);
          setSyncState('saved');
          showToast('ok', 'Seluruh data berhasil dikirim & tersimpan di Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal menyimpan data ke Google Apps Script.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handlePushToSheets = () => {
    if (serverHealth?.appsScriptConfigured) {
      handleSaveAllAppsScript();
      return;
    }
    showToast(
      'err',
      'Koneksi Google Apps Script Web App API belum aktif. Tempel URL /exec pada Pengaturan & Sheets.'
    );
  };

  const handleMigrateLocalToSheets = () => {
    if (!legacySnapshot || !(db.spreadsheetId || preferredSheetId)) return;
    setConfirmDialog({
      open: true,
      title: 'Migrasikan Data Lokal ke Google Sheets (Tanpa Duplikasi)?',
      message: `Data lama di browser (${legacySnapshot.students.length} santri, ${legacySnapshot.reports.length} rapor, ${legacySnapshot.portfolios.length} karya) akan digabungkan ke Google Sheets. Data yang ID/NISN-nya sudah ada di Google Sheets TIDAK akan ditimpa atau diduplikasi.`,
      confirmLabel: 'Migrasikan Sekarang',
      onConfirm: async () => {
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await migrateLocalSnapshotToServer({
            localDb: legacySnapshot,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.db);
          safeLocalStorage.removeItem(LEGACY_LOCAL_DB_KEY);
          setLegacySnapshot(null);
          setSyncState('saved');
          const totalAdded =
            res.addedCounts.students +
            res.addedCounts.reports +
            res.addedCounts.portfolios +
            res.addedCounts.teachers +
            res.addedCounts.periods +
            res.addedCounts.userAccess;
          showToast(
            'ok',
            totalAdded > 0
              ? `Migrasi sukses! ${totalAdded} entri baru ditambahkan tanpa menimpa data Google Sheets yang ada.`
              : 'Seluruh data lokal sudah ada di Google Sheets (0 duplikasi).'
          );
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal memigrasikan data lokal.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRestoreBackup = (restored: MdaDatabase) => {
    setConfirmDialog({
      open: true,
      title: 'Pulihkan & Gabungkan Data dari File Backup JSON?',
      message: `Data dari file backup (${restored.students.length} santri, ${restored.reports.length} rapor) akan digabungkan/dipulihkan ke Google Sheets aktif tanpa duplikasi ID.`,
      confirmLabel: 'Pulihkan ke Sheets',
      variant: 'danger',
      onConfirm: async () => {
        if (previewSampleMode) {
          setDb(restored);
          showToast('ok', 'Data backup dimuat di mode pratinjau.');
          return;
        }
        if (!ensureOnlineForWrite()) return;
        setIsSyncing(true);
        setSyncState('saving');
        try {
          const res = await migrateLocalSnapshotToServer({
            localDb: restored,
            spreadsheetId: db.spreadsheetId || preferredSheetId,
          });
          applyServerDatabase(res.db);
          setSyncState('saved');
          showToast('ok', 'Data backup berhasil dipulihkan ke Google Sheets.');
        } catch (err: any) {
          setSyncState('error');
          showToast('err', err.message || 'Gagal memulihkan backup.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleUploadToDrive = async (
    file: File
  ): Promise<{ url: string; type: 'image' | 'video' } | null> => {
    if (previewSampleMode) return null;
    if (!serverHealth?.serviceAccountConfigured) return null;

    return new Promise((resolve) => {
      setConfirmDialog({
        open: true,
        title: 'Unggah File ke Google Drive?',
        message: `File "${file.name}" (${Math.round(
          file.size / 1024
        )} KB) akan diunggah ke Google Drive MDA dan diatur agar dapat tampil di rapor/portofolio santri.`,
        confirmLabel: 'Unggah ke Drive',
        onConfirm: async () => {
          try {
            const dataUrl = await fileToDataUrl(file);
            const uploaded = await uploadAssetToDriveViaServer({
              dataUrl,
              fileName: file.name,
            });
            showToast('ok', `File "${file.name}" berhasil diunggah ke Google Drive.`);
            resolve({
              url: uploaded.url,
              type: uploaded.mimeType.startsWith('video/') ? 'video' : 'image',
            });
          } catch (err: any) {
            showToast('err', err.message || 'Gagal mengunggah ke Google Drive.');
            resolve(null);
          }
        },
      });
    });
  };

  // Loading Screen on Initial Boot / Refresh
  if (isBootstrapping) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: theme.pageTint }}
      >
        <div className="bg-white border border-emerald-200 rounded-3xl p-8 max-w-sm w-full text-center space-y-4 shadow-xs">
          <div className="inline-flex items-center justify-center bg-white rounded-2xl px-4 py-2 border border-slate-100">
            <MdaLogo size="md" customLogoUrl={tpl.customLogoUrl} />
          </div>
          <div className="flex items-center justify-center gap-2 text-emerald-700 text-sm font-semibold">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Menghubungkan ke Google Sheets MDA...</span>
          </div>
          <p className="text-xs text-slate-500">
            Mengambil data akademik dan sesi terbaru secara aman.
          </p>
        </div>
      </div>
    );
  }

  // Explicit Database Error Screen (Never falls back silently to dummy data!)
  if (dbLoadError && !previewSampleMode) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: theme.pageTint }}
      >
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-3xl p-7 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
            <CloudOff className="w-6 h-6 text-rose-600" />
          </div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            Gagal Memuat Data Google Sheets
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">{dbLoadError}</p>
          <p className="text-xs text-slate-500 leading-relaxed">
            Demi keamanan data, sistem tidak menampilkan data contoh palsu sebagai pengganti database asli saat koneksi gagal.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void refreshFromServer(false)}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Coba Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              Kembali ke Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1. Standalone Public QR Portfolio Mode
  if (publicPortfolioMode) {
    return (
      <>
        <PortfolioHubView
          db={db}
          studentId={selectedStudentId}
          canEdit={false}
          isPublicStandalone
          templateConfig={tpl}
          onSavePortfolios={() => {}}
          onUploadMediaToDrive={async () => null}
          onExitPublicStandalone={() => {
            setPublicPortfolioMode(false);
            setPreviewSampleMode(false);
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
        <ConfirmDialog
          dialog={confirmDialog}
          onClose={() => setConfirmDialog((d) => ({ ...d, open: false }))}
        />
      </>
    );
  }

  // 2A. Printable Laporan Magang & Tracker Ibadah PDF Mode
  if (internReportStudentId) {
    return (
      <PrintableInternReportView
        db={db}
        studentId={lockedStudentId || internReportStudentId}
        templateConfig={tpl}
        onBack={() => setInternReportStudentId(null)}
      />
    );
  }

  // 2C. Printable Exam Cards (8 Cards / A4 Portrait) Mode
  if (examCardPrintMode && effectiveRole === 'admin') {
    return (
      <PrintableExamCardsView
        db={db}
        selectedYear={selectedYear}
        selectedSemester={selectedSemester}
        templateConfig={tpl}
        isBusy={isSyncing}
        onSaveExamCardConfig={handleSaveExamCardConfigDirect}
        onUpdateStudentPhotoDirect={handleUpdateStudentPhotoDirect}
        onBack={() => setExamCardPrintMode(false)}
      />
    );
  }

  // 2. Printable 5-Page A4 PDF Report Mode (Blocked for santri_ortu when lockRaporDuringExam is active)
  const isRaporLockedForStudent =
    effectiveRole === 'santri_ortu' && Boolean(tpl.lockRaporDuringExam);
  if (printMode && !isRaporLockedForStudent) {
    return (
      <PrintableReportView
        db={db}
        studentId={lockedStudentId || selectedStudentId}
        selectedYear={selectedYear}
        selectedSemester={selectedSemester}
        templateConfig={tpl}
        onBack={() => setPrintMode(false)}
      />
    );
  }

  // 2B. Isolated CBT Student Exam Mode (Rapor & Portfolio completely blocked!)
  if (backendUser?.portalMode === 'cbt' && !previewSampleMode) {
    return (
      <CbtStudentView
        studentFallback={db.students[0] || null}
        displayName={backendUser.name}
        templateConfig={tpl}
        onLogout={handleLogout}
      />
    );
  }

  // 3. Authentication Gate (3 Doors: Ruang Ujian CBT, Portal Rapor Wali, Admin & Guru)
  if (!backendUser && !previewSampleMode) {
    const isRaporLocked = Boolean(tpl.lockRaporDuringExam);
    return (
      <div
        className="min-h-screen flex flex-col justify-between p-4 sm:p-8 lg:p-10 max-w-full overflow-x-hidden"
        style={{ backgroundColor: theme.pageTint }}
      >
        {pwaUpdate.updateAvailable && (
          <div className="max-w-6xl w-full mx-auto mb-4 p-3.5 rounded-2xl bg-[#0E2228] text-white border border-emerald-400/40 flex flex-wrap items-center justify-between gap-3 text-sm shadow-md">
            <div className="flex items-center gap-2 font-semibold">
              <RefreshCw className="w-4 h-4 text-[#1DF27A] shrink-0" />
              <span>Pembaruan aplikasi tersedia — Muat ulang untuk menggunakan versi terbaru SIAKAD MDA.</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={pwaUpdate.applyUpdate}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1DF27A] text-slate-950 text-sm font-bold hover:bg-emerald-300"
              >
                Muat Ulang Sekarang
              </button>
              <button
                type="button"
                onClick={pwaUpdate.dismissUpdateBanner}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white"
                aria-label="Tutup pemberitahuan pembaruan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        <div className="max-w-6xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-5 sm:gap-6 lg:gap-8 items-stretch min-w-0">
          {/* Left MDA Branding Panel */}
          <div
            className="min-w-0 rounded-3xl p-6 sm:p-7 lg:p-9 text-white flex flex-col justify-between shadow-lg relative overflow-hidden"
            style={{ background: theme.bannerGradient }}
          >
            {tpl.coverPhotoUrl && (
              <img
                src={tpl.coverPhotoUrl}
                alt="Cover MDA"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity"
              />
            )}
            <div className="relative z-10">
              <div className="inline-flex items-center justify-center bg-white rounded-2xl px-4 py-2.5 shadow-sm">
                <MdaLogo size="md" customLogoUrl={tpl.customLogoUrl} />
              </div>
              <h1 className="font-display font-bold text-2xl sm:text-3xl lg:text-[32px] leading-tight mt-6 sm:mt-8 text-balance">
                {tpl.loginHeadline}
              </h1>
              <p className="mt-3 font-[Arial] text-sm sm:text-[15px] text-emerald-50/95 leading-relaxed">
                {tpl.loginDescription}
              </p>
            </div>

            <div className="relative z-10 mt-6 sm:mt-8 pt-5 border-t border-white/25 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-[13px] leading-relaxed">
              <div>
                <div className="font-[Arial] font-bold text-sm text-[#1DF27A]">Admin, Guru &amp; Ujian CBT</div>
                <div className="font-[Arial] text-white/90 mt-1">{tpl.loginAdminInfo}</div>
              </div>
              <div>
                <div className="font-[Arial] font-bold text-sm text-sky-200">
                  Portal Rapor Wali (Privat)
                </div>
                <div className="font-[Arial] text-white/90 mt-1">{tpl.loginParentInfo}</div>
              </div>
            </div>
          </div>

          {/* Right Sign-In Card */}
          <div className="min-w-0 bg-white border border-emerald-200 rounded-3xl p-5 sm:p-7 lg:p-9 flex flex-col justify-center space-y-5 shadow-xs">
            {/* 3 Entry Doors Switcher */}
            <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-slate-100 rounded-xl min-w-0">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('cbt');
                  setAuthError(null);
                }}
                className={`min-h-[44px] min-w-0 py-2.5 px-1.5 sm:px-3 rounded-lg font-[Arial] text-xs min-[420px]:text-sm font-semibold transition-colors leading-tight ${
                  loginTab === 'cbt'
                    ? 'bg-[#0E2228] text-[#1DF27A] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ruang Ujian CBT
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('parent');
                  setAuthError(null);
                }}
                className={`min-h-[44px] min-w-0 py-2.5 px-1.5 sm:px-3 rounded-lg font-[Arial] text-xs min-[420px]:text-sm font-semibold transition-colors leading-tight ${
                  loginTab === 'parent'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Portal Rapor
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('admin');
                  setAuthError(null);
                }}
                className={`min-h-[44px] min-w-0 py-2.5 px-1.5 sm:px-3 rounded-lg font-[Arial] text-xs min-[420px]:text-sm font-semibold transition-colors leading-tight ${
                  loginTab === 'admin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Admin &amp; Guru
              </button>
            </div>

            {authError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 leading-relaxed">
                {authError}
              </div>
            )}

            {loginTab === 'cbt' ? (
              <div className="space-y-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <ClipboardCheck className="w-4 h-4 shrink-0" />
                    <span className="font-[Arial]">RUANG UJIAN CBT SANTRI (MODE LOCKDOWN)</span>
                  </div>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-1.5">
                    Masuk Ruang Ujian CBT
                  </h2>
                  <p className="font-[Arial] text-sm sm:text-[15px] text-slate-500 mt-1.5 leading-relaxed">
                    Khusus santri peserta ujian. Jalur ini hanya membuka lembar Ujian CBT Pilihan Ganda — menu Rapor &amp; Portofolio tidak dapat diakses dari sini.
                  </p>
                </div>

                <form onSubmit={handleCbtStudentLogin} autoComplete="on" className="space-y-3.5">
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      ID Santri MDA / NIS / Nama Lengkap
                    </label>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      list="mda-saved-parent-names"
                      value={loginNisn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLoginNisn(val);
                        const savedPin = findSavedPinForInput(savedDeviceCreds, 'parent', val);
                        if (savedPin) {
                          setLoginPin(savedPin);
                        }
                      }}
                      placeholder="Contoh: MDA02.2526.791 atau Nama Lengkap Santri"
                      className="w-full min-h-[44px] h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      PIN Akses Santri
                    </label>
                    <div className="relative">
                      <input
                        type={showParentPin ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        value={loginPin}
                        onChange={(e) => setLoginPin(e.target.value)}
                        placeholder="Masukkan PIN kartu peserta ujian"
                        className="w-full min-h-[44px] h-11 pl-3.5 pr-11 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowParentPin((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                        title={showParentPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                      >
                        {showParentPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <ClipboardCheck className="w-4 h-4 text-[#1DF27A]" />
                    <span>{isLoggingIn ? 'Memverifikasi...' : 'Masuk Ruang Ujian CBT'}</span>
                  </button>
                </form>
              </div>
            ) : loginTab === 'admin' ? (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-[Arial] font-semibold text-emerald-700">
                    AKSES PENGELOLA LEMBAGA
                  </div>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-1.5">
                    Masuk Dashboard Admin / Guru
                  </h2>
                  <p className="font-[Arial] text-sm sm:text-[15px] text-slate-500 mt-1.5 leading-relaxed">
                    Masuk menggunakan ID/Nama/Email Admin atau Guru beserta PIN yang tersimpan di Google Sheets (atau gunakan akun Super Admin bawaan).
                  </p>
                </div>

                <form onSubmit={handleTeacherPinLogin} autoComplete="on" className="space-y-3.5">
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      Nama Lengkap / ID Guru / Email
                    </label>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      list="mda-saved-staff-names"
                      value={loginTeacherInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLoginTeacherInput(val);
                        const savedPin = findSavedPinForInput(savedDeviceCreds, 'admin', val);
                        if (savedPin) {
                          setLoginTeacherPin(savedPin);
                        }
                      }}
                      placeholder="Contoh: Nama Lengkap / ID Guru / Email"
                      className="w-full min-h-[44px] h-11 px-3.5 py-2.5 font-[Arial] text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <datalist id="mda-saved-staff-names">
                      {savedDeviceCreds
                        .filter((c) => c.roleGroup === 'admin')
                        .map((c) => (
                          <option key={c.identifier} value={c.displayName} />
                        ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      PIN / Password Akses Admin / Guru
                    </label>
                    <div className="relative">
                      <input
                        type={showTeacherPin ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        value={loginTeacherPin}
                        onChange={(e) => setLoginTeacherPin(e.target.value)}
                        placeholder="Terisi otomatis jika tersimpan di perangkat ini"
                        className="w-full min-h-[44px] h-11 pl-3.5 pr-11 py-2.5 font-[Arial] text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherPin((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                        title={showTeacherPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                      >
                        {showTeacherPin ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-600">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none min-w-0">
                      <input
                        type="checkbox"
                        checked={rememberLoginOnDevice}
                        onChange={(e) => setRememberLoginOnDevice(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                      />
                      <span>Isi otomatis PIN saat mengetik nama di perangkat ini</span>
                    </label>
                    {savedDeviceCreds.some((c) => c.roleGroup === 'admin') && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = savedDeviceCreds.filter((c) => c.roleGroup !== 'admin');
                          safeLocalStorage.setItem(SAVED_DEVICE_CREDS_KEY, JSON.stringify(next));
                          setSavedDeviceCreds(next);
                          setLoginTeacherPin('');
                        }}
                        className="text-rose-600 hover:underline font-medium shrink-0"
                      >
                        Hapus tersimpan
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4 text-[#1DF27A]" />
                    <span>{isLoggingIn ? 'Memverifikasi...' : 'Masuk Sebagai Admin / Guru'}</span>
                  </button>
                </form>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => enterAlwanHanifPreview('admin')}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-emerald-300 bg-[#E8FAF3] hover:bg-emerald-100 text-sm font-semibold text-emerald-900 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-700" />
                    <span>Pratinjau Data Contoh: Alwan Hanif</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-700">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span className="font-[Arial]">PORTAL SANTRI, MAGANG &amp; RAPOR (WALI/SANTRI)</span>
                  </div>
                  <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900 mt-1.5">
                    {isRaporLocked
                      ? 'Masuk Mengisi Magang & Tracker Ibadah'
                      : 'Masuk Portal Santri & Rapor'}
                  </h2>
                  <p className="text-sm sm:text-[15px] text-slate-500 mt-1.5 leading-relaxed">
                    Masukkan ID Santri MDA atau Nama Lengkap Santri beserta PIN Akses. Data dibaca langsung dari Google Sheets secara privat.
                  </p>
                </div>

                {isRaporLocked && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-sm text-amber-950 space-y-2.5">
                    <div className="font-bold flex items-center gap-2 text-amber-800">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Tab Rapor Dikunci Sementara · Magang &amp; Ibadah Tetap Buka</span>
                    </div>
                    <p className="leading-relaxed">
                      {tpl.lockRaporMessage ||
                        'Tab Rapor Akademik & Portofolio dikunci sementara selama pekan ujian CBT. Santri tetap dapat login di sini untuk mengisi Jurnal Magang Harian & Tracker Ibadah.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginTab('cbt');
                        setAuthError(null);
                      }}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0E2228] text-[#1DF27A] font-bold inline-flex items-center gap-2 text-xs sm:text-sm"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>Pindah ke Ruang Ujian CBT</span>
                    </button>
                  </div>
                )}

                <form onSubmit={handleParentPinLogin} autoComplete="on" className="space-y-3.5">
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      Nama Lengkap Santri atau ID Santri MDA
                    </label>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      list="mda-saved-parent-names"
                      value={loginNisn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLoginNisn(val);
                        const savedPin = findSavedPinForInput(savedDeviceCreds, 'parent', val);
                        if (savedPin) {
                          setLoginPin(savedPin);
                        }
                      }}
                      placeholder="Contoh: Nama Lengkap Santri atau MDA02.2526.791"
                      className="w-full min-h-[44px] h-11 px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <datalist id="mda-saved-parent-names">
                      {savedDeviceCreds
                        .filter((c) => c.roleGroup === 'parent')
                        .map((c) => (
                          <option key={c.identifier} value={c.displayName} />
                        ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-[Arial] text-sm font-semibold text-slate-700 mb-1.5">
                      PIN / Password Akses Privat
                    </label>
                    <div className="relative">
                      <input
                        type={showParentPin ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        value={loginPin}
                        onChange={(e) => setLoginPin(e.target.value)}
                        placeholder="Terisi otomatis jika tersimpan di perangkat ini"
                        className="w-full min-h-[44px] h-11 pl-3.5 pr-11 py-2.5 text-base sm:text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowParentPin((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                        title={showParentPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                      >
                        {showParentPin ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-600">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none min-w-0">
                      <input
                        type="checkbox"
                        checked={rememberLoginOnDevice}
                        onChange={(e) => setRememberLoginOnDevice(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                      />
                      <span>Isi otomatis PIN saat mengetik nama di HP/laptop ini</span>
                    </label>
                    {savedDeviceCreds.some((c) => c.roleGroup === 'parent') && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = savedDeviceCreds.filter((c) => c.roleGroup !== 'parent');
                          safeLocalStorage.setItem(SAVED_DEVICE_CREDS_KEY, JSON.stringify(next));
                          setSavedDeviceCreds(next);
                          setLoginPin('');
                        }}
                        className="text-rose-600 hover:underline font-medium shrink-0"
                      >
                        Hapus tersimpan
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {isLoggingIn
                        ? 'Memverifikasi...'
                        : isRaporLocked
                          ? 'Masuk Magang & Tracker Ibadah'
                          : 'Buka Portal Santri & Rapor'}
                    </span>
                  </button>
                </form>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs sm:text-[13px] text-slate-500 leading-relaxed min-w-0 break-words">
                {tpl.alamat} · {tpl.instagram}
              </span>
              {!pwa.isInstalled && (
                <button
                  type="button"
                  onClick={async () => {
                    if (pwa.canNativeInstall) {
                      const outcome = await pwa.triggerNativeInstall();
                      if (outcome === 'unavailable') setShowPwaModal(true);
                    } else {
                      setShowPwaModal(true);
                    }
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-200 bg-[#E8FAF3] hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold shrink-0 transition-colors"
                >
                  <Download className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Pasang Aplikasi</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cross-Platform PWA Install Guide Modal (Android, iOS, Windows) */}
        {showPwaModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
            onClick={() => setShowPwaModal(false)}
          >
            <div
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto my-auto bg-white border border-emerald-200 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                    Aplikasi Lintas Perangkat (PWA)
                  </div>
                  <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900 mt-0.5 break-words">
                    Pasang SIAKAD MDA di Perangkat Anda
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPwaModal(false)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed break-words">
                Buka SIAKAD MDA (Rapor, Magang &amp; Tracker Ibadah, Portofolio, dan Ujian CBT) lebih cepat langsung dari layar utama HP atau Desktop tanpa membuka tab browser berulang kali.
              </p>

              <div className="space-y-3 text-sm">
                <div
                  className={`p-3.5 rounded-2xl border space-y-1.5 ${
                    pwa.platform === 'android'
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Android (Google Chrome)</span>
                    {pwa.platform === 'android' && (
                      <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-xs font-semibold">
                        Perangkat Anda
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Ketuk menu titik tiga (<strong>⋮</strong>) di kanan atas Chrome, lalu pilih{' '}
                    <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                  </p>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border space-y-1.5 ${
                    pwa.platform === 'ios'
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <Share className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>iPhone / iPad (Safari iOS)</span>
                    {pwa.platform === 'ios' && (
                      <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-xs font-semibold">
                        Perangkat Anda
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Buka di browser <strong>Safari</strong>, ketuk ikon{' '}
                    <strong>Bagikan (Share)</strong> di bilah Safari, lalu gulir dan pilih{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <PlusSquare className="w-4 h-4 text-emerald-700" />
                      Tambah ke Layar Utama
                    </span>
                    .
                  </p>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border space-y-1.5 ${
                    pwa.platform === 'windows'
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                    <Monitor className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Microsoft Windows (Chrome / Edge)</span>
                    {pwa.platform === 'windows' && (
                      <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-xs font-semibold">
                        Perangkat Anda
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Klik ikon <strong>Install App</strong> di ujung kanan kolom alamat browser (address bar), atau buka menu browser lalu pilih <strong>Simpan &amp; Bagikan → Instal SIAKAD MDA</strong>.
                  </p>
                </div>
              </div>

              {pwa.canNativeInstall && (
                <button
                  type="button"
                  onClick={async () => {
                    await pwa.triggerNativeInstall();
                    setShowPwaModal(false);
                  }}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Pasang Aplikasi Sekarang</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPwaModal(false)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold"
              >
                Tutup Panduan
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 4. Authenticated Unauthorized Guard
  if (!previewSampleMode && !actualRole) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: theme.pageTint }}
      >
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-3xl p-7 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-rose-600" />
          </div>
          <h2 className="font-display font-bold text-xl text-slate-900">
            Akses Tidak Terdaftar di MDA
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sesi login belum terdaftar pada peran Admin, Guru, maupun Wali Santri.
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            Kembali ke Halaman Login
          </button>
        </div>
      </div>
    );
  }

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: UserRole[];
  }[] = [
    {
      id: 'overview',
      label: 'Ringkasan Akademik',
      icon: LayoutDashboard,
      roles: ['admin', 'guru'],
    },
    {
      id: 'master',
      label: 'Periode, Daftar Santri & Guru',
      icon: Users,
      roles: ['admin', 'guru'],
    },
    {
      id: 'cbt',
      label: 'Ujian CBT',
      icon: ClipboardCheck,
      roles: ['admin', 'guru'],
    },
    {
      id: 'grading',
      label: 'Input & Hitung Nilai',
      icon: PenSquare,
      roles: ['admin', 'guru'],
    },
    {
      id: 'portfolio',
      label: 'Portofolio Santri',
      icon: FolderGit2,
      roles: ['admin', 'guru', 'santri_ortu'],
    },
    {
      id: 'internship',
      label: 'Magang & Jurnal Harian',
      icon: Briefcase,
      roles: ['admin', 'guru', 'santri_ortu'],
    },
    {
      id: 'portal',
      label: 'Portal Santri & Orang Tua',
      icon: GraduationCap,
      roles: ['admin', 'guru', 'santri_ortu'],
    },
    {
      id: 'template',
      label: 'Tampilan & Template',
      icon: Palette,
      roles: ['admin'],
    },
    {
      id: 'sheets',
      label: 'Google Sheets & Akses',
      icon: Database,
      roles: ['admin'],
    },
  ];

  const santriNavOrder: NavSection[] = ['portal', 'portfolio', 'internship'];
  const visibleNavItems =
    effectiveRole === 'santri_ortu'
      ? santriNavOrder
          .map((id) => navItems.find((n) => n.id === id))
          .filter(
            (n): n is (typeof navItems)[number] => Boolean(n && n.roles.includes(effectiveRole))
          )
      : navItems.filter((n) => n.roles.includes(effectiveRole));
  const uniqueYears = Array.from(new Set(db.periods.map((p) => p.tahunAkademik)));

  return (
    <div
      className="min-h-screen flex flex-col lg:flex-row max-w-full overflow-x-hidden"
      style={{ backgroundColor: theme.pageTint }}
    >
      {/* Mobile & Tablet Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (Desktop + Mobile/Tablet Drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] h-dvh bg-white border-r border-emerald-200/80 flex flex-col justify-between transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div
          className="h-16 sm:h-[72px] px-4 border-b border-emerald-200/80 flex items-center justify-between lg:justify-center gap-2 text-white shrink-0"
          style={{ background: theme.bannerGradient }}
        >
          <div className="flex-1 lg:w-full inline-flex items-center justify-center bg-white/95 rounded-xl px-3 py-1.5 shadow-xs">
            <MdaLogo size="sm" customLogoUrl={tpl.customLogoUrl} />
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15"
            aria-label="Tutup Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pb-3">

          <nav className="p-3 space-y-1.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              const isItemLocked =
                isRaporLockedForStudent && (item.id === 'portal' || item.id === 'portfolio');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'text-white shadow-xs'
                      : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
                  }`}
                  style={active ? { background: theme.bannerGradient } : undefined}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {isItemLocked && <Lock className="w-4 h-4 shrink-0 opacity-75" />}
                </button>
              );
            })}
          </nav>

          {/* Google Sheets Sync Card (Admin & Guru only) */}
          {effectiveRole !== 'santri_ortu' && !previewSampleMode && (
            <div
              className="mx-3 mt-4 p-4 rounded-xl border border-emerald-200 space-y-2.5 text-sm"
              style={{ backgroundColor: theme.pageTint }}
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                <span className="inline-flex items-center gap-1.5 text-sm">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Google Sheets</span>
                </span>
                <span className="text-xs font-mono text-emerald-800 font-bold shrink-0">
                  {db.spreadsheetId ? 'Terhubung' : 'Belum Taut'}
                </span>
              </div>
              <div className="text-xs text-slate-600 truncate">
                {db.spreadsheetId
                  ? db.spreadsheetTitle || db.spreadsheetId
                  : 'Hubungkan Google Spreadsheet MDA'}
              </div>
              {db.spreadsheetId ? (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void refreshFromServer(false)}
                  className="w-full min-h-[40px] py-2 px-3 rounded-lg bg-white border border-emerald-200 text-slate-800 text-xs font-semibold hover:bg-emerald-50 inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menyinkronkan...' : 'Muat Ulang Sheets'}</span>
                </button>
              ) : actualRole === 'admin' ? (
                <button
                  type="button"
                  onClick={() => setActiveNav('sheets')}
                  className="w-full min-h-[40px] py-2 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  Buat / Pilih Spreadsheet
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* Account & Role Footer */}
        <div className="p-3.5 border-t border-slate-200 space-y-2.5 shrink-0 bg-white">
          {actualRole === 'admin' && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-semibold text-slate-500 mb-1.5">
                Pratinjau Peran Portal
              </div>
              <select
                value={previewRole}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setPreviewRole(nextRole);
                  if (nextRole === 'santri_ortu') {
                    setActiveNav(tpl.lockRaporDuringExam ? 'internship' : 'portal');
                  }
                }}
                className="w-full min-h-[42px] text-base sm:text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-2"
              >
                <option value="admin">Dashboard Admin</option>
                <option value="guru">Dashboard Guru / Wali</option>
                <option value="santri_ortu">Portal Santri &amp; Ortu</option>
              </select>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                {previewSampleMode
                  ? 'Pratinjau Alwan Hanif'
                  : backendUser?.name || 'Pengguna MDA'}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {previewSampleMode
                  ? 'Data Contoh MDA (Read-only Sheets)'
                  : `${
                      backendUser?.role === 'admin'
                        ? 'Admin'
                        : backendUser?.role === 'guru'
                          ? 'Guru'
                          : 'Wali Santri'
                    }${backendUser?.email ? ` · ${backendUser.email}` : ''}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                previewSampleMode ? exitPreviewSampleMode() : void handleLogout()
              }
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
              title="Keluar"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 max-w-full flex flex-col">
        {/* Top Header */}
        <header className="w-full min-w-0 min-h-[64px] sm:min-h-[72px] bg-white/95 backdrop-blur-xs border-b border-emerald-200/80 px-4 sm:px-6 flex items-center justify-between gap-2.5 sm:gap-3 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-700 hover:bg-emerald-50 shrink-0"
              aria-label="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm text-emerald-700 font-semibold truncate">
                {tpl.namaLembaga} · {tpl.namaPesantren}
              </div>
              <div className="font-display font-bold text-slate-900 text-base sm:text-xl truncate">
                {visibleNavItems.find((i) => i.id === activeNav)?.label || 'SIAKAD MDA'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Real Sync / Connection Indicator */}
            {!previewSampleMode && (
              <button
                type="button"
                onClick={() => void refreshFromServer(false)}
                disabled={isSyncing}
                title={
                  syncState === 'error' && lastSyncError
                    ? `Gagal Sinkron: ${lastSyncError} — Klik untuk memuat ulang data Google Sheets`
                    : 'Klik untuk memuat ulang data terbaru dari Google Sheets'
                }
                className={`hidden lg:inline-flex min-h-[42px] items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  !isOnline || syncState === 'offline'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : syncState === 'loading' || syncState === 'saving' || isSyncing
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : syncState === 'error'
                        ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                        : 'bg-[#E8FAF3] border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {!isOnline || syncState === 'offline' ? (
                  <>
                    <WifiOff className="w-4 h-4" />
                    <span>Offline</span>
                  </>
                ) : syncState === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengambil Data Sheets...</span>
                  </>
                ) : syncState === 'saving' || isSyncing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan ke Sheets...</span>
                  </>
                ) : syncState === 'error' ? (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    <span>Gagal Sinkron</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Tersinkron Sheets</span>
                  </>
                )}
              </button>
            )}

            {uniqueYears.length > 0 && (
              <div className="hidden sm:flex items-center gap-2">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="min-h-[42px] px-3 py-2 text-sm font-mono font-semibold bg-[#E8FAF3] border border-emerald-200 rounded-xl text-slate-800"
                  aria-label="Tahun Akademik"
                >
                  {uniqueYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedSemester}
                  onChange={(e) =>
                    setSelectedSemester(e.target.value as 'Gasal' | 'Genap')
                  }
                  className="min-h-[42px] px-3 py-2 text-sm font-semibold bg-[#E8FAF3] border border-emerald-200 rounded-xl text-slate-800"
                  aria-label="Semester"
                >
                  <option value="Gasal">Gasal</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            )}

            {activeNav === 'internship' ? (
              <button
                type="button"
                onClick={() => setInternReportStudentId(lockedStudentId || selectedStudentId)}
                disabled={db.students.length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-[#0E2228] text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                <Printer className="w-4 h-4 text-[#1DF27A]" />
                <span>PDF Magang</span>
              </button>
            ) : isRaporLockedForStudent ? (
              <button
                type="button"
                onClick={() => setActiveNav('internship')}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 shadow-xs"
              >
                <Briefcase className="w-4 h-4" />
                <span>Buka Magang &amp; Jurnal</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPrintMode(true)}
                disabled={db.students.length === 0 || db.reports.length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-[#0E2228] text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                <Printer className="w-4 h-4 text-[#1DF27A]" />
                <span>Cetak PDF</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Quick Period, Refresh & Tab Switcher */}
        <div className="sm:hidden bg-white border-b border-emerald-100 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {uniqueYears.length > 0 && (
              <>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="min-w-0 flex-1 min-h-[44px] px-2.5 py-2 text-base sm:text-sm font-mono font-semibold bg-[#E8FAF3] border border-emerald-200 rounded-xl"
                  aria-label="Tahun Akademik Mobile"
                >
                  {uniqueYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedSemester}
                  onChange={(e) =>
                    setSelectedSemester(e.target.value as 'Gasal' | 'Genap')
                  }
                  className="min-h-[44px] px-2.5 py-2 text-base sm:text-sm font-semibold bg-[#E8FAF3] border border-emerald-200 rounded-xl"
                  aria-label="Semester Mobile"
                >
                  <option value="Gasal">Gasal</option>
                  <option value="Genap">Genap</option>
                </select>
              </>
            )}
          </div>

          {effectiveRole === 'santri_ortu' && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveNav('portal')}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 ${
                  activeNav === 'portal'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isRaporLockedForStudent && <Lock className="w-3.5 h-3.5" />}
                <span>Rapor</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('portfolio')}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 ${
                  activeNav === 'portfolio'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isRaporLockedForStudent && <Lock className="w-3.5 h-3.5" />}
                <span>Karya</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('internship')}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold ${
                  activeNav === 'internship'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Magang
              </button>
            </div>
          )}

          {!previewSampleMode && (
            <button
              type="button"
              onClick={() => void refreshFromServer(false)}
              disabled={isSyncing}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-emerald-200 bg-[#E8FAF3] text-emerald-800 shrink-0"
              aria-label="Muat Ulang Google Sheets"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {/* Toast Notification */}
        {toast && (
          <div className="px-4 sm:px-6 pt-3">
            <div
              className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span className="inline-flex items-start gap-2.5 min-w-0 flex-1">
                {toast.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="min-w-0 break-words leading-relaxed">{toast.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 text-slate-500 hover:text-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Persistent Sync Error Detail Banner when Gagal Sinkron stays active */}
        {!previewSampleMode && syncState === 'error' && lastSyncError && !toast && (
          <div className="px-4 sm:px-6 pt-3">
            <div className="px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <div className="min-w-0 break-words leading-relaxed">
                  <span className="font-bold">Gagal Sinkron Google Sheets: </span>
                  <span>{lastSyncError}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void refreshFromServer(false)}
                  disabled={isSyncing}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  Muat Ulang Sheets
                </button>
                <button
                  type="button"
                  onClick={() => setLastSyncError(null)}
                  className="p-1 text-rose-500 hover:text-rose-800"
                  aria-label="Tutup keterangan gagal sinkron"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Viewport */}
        <main className="flex-1 min-w-0 max-w-[1400px] w-full mx-auto p-4 sm:p-6 lg:p-7 space-y-6">
          {/* Non-intrusive PWA Auto-Update Banner */}
          {pwaUpdate.updateAvailable && (
            <div className="p-3.5 rounded-2xl bg-[#0E2228] text-white border border-emerald-400/40 flex flex-wrap items-center justify-between gap-3 text-sm shadow-sm">
              <div className="flex items-center gap-2 font-semibold">
                <RefreshCw className="w-4 h-4 text-[#1DF27A] shrink-0" />
                <span>Pembaruan aplikasi tersedia — Muat ulang untuk menggunakan versi terbaru SIAKAD MDA.</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={pwaUpdate.applyUpdate}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1DF27A] text-slate-950 text-sm font-bold hover:bg-emerald-300"
                >
                  Muat Ulang Sekarang
                </button>
                <button
                  type="button"
                  onClick={pwaUpdate.dismissUpdateBanner}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white"
                  aria-label="Tutup pemberitahuan pembaruan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Explicit Alwan Hanif Preview Sample Mode Banner */}
          {previewSampleMode && (
            <div className="p-4 rounded-2xl bg-[#0E2228] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm shadow-xs">
              <div className="space-y-1">
                <div className="font-bold text-[#1DF27A] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>MODE PRATINJAU · DATA CONTOH SANTRI ALWAN HANIF</span>
                </div>
                <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
                  Anda sedang melihat pratinjau struktur dashboard dengan data contoh Alwan Hanif. Perubahan di mode ini tidak dikirim ke Google Sheets.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRole('admin');
                    setActiveNav('overview');
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold ${
                    previewRole === 'admin'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  Admin View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRole('santri_ortu');
                    setSelectedStudentId('std-alwan');
                    setActiveNav(tpl.lockRaporDuringExam ? 'internship' : 'portal');
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold ${
                    previewRole === 'santri_ortu'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  Wali Alwan Hanif
                </button>
                <button
                  type="button"
                  onClick={exitPreviewSampleMode}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white text-slate-950 text-xs sm:text-sm font-bold hover:bg-slate-100"
                >
                  Keluar &amp; Login Asli
                </button>
              </div>
            </div>
          )}

          {/* Legacy LocalStorage Migration Banner for Admin */}
          {!previewSampleMode &&
            actualRole === 'admin' &&
            legacySnapshot &&
            db.spreadsheetId &&
            activeNav !== 'sheets' && (
              <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-sky-950">
                <div className="leading-relaxed">
                  <strong>Data lokal browser lama terdeteksi:</strong> {legacySnapshot.students.length} santri,{' '}
                  {legacySnapshot.reports.length} rapor. Anda dapat memigrasikannya ke Google Sheets tanpa menimpa/duplikasi data.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleMigrateLocalToSheets}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-semibold"
                  >
                    Migrasikan Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      safeLocalStorage.removeItem(LEGACY_LOCAL_DB_KEY);
                      setLegacySnapshot(null);
                    }}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-sky-200 bg-white text-sky-800 text-xs sm:text-sm font-semibold"
                  >
                    Abaikan
                  </button>
                </div>
              </div>
            )}

          {activeNav === 'overview' && effectiveRole !== 'santri_ortu' && (
            <AdminDashboardView
              db={db}
              selectedYear={selectedYear}
              selectedSemester={selectedSemester}
              templateConfig={tpl}
              onOpenGradeEditor={(id) => {
                setSelectedStudentId(id);
                setActiveNav('grading');
              }}
              onOpenStudentPortal={(id) => {
                setSelectedStudentId(id);
                setActiveNav('portal');
              }}
              onOpenPrintReport={(id) => {
                setSelectedStudentId(id);
                setPrintMode(true);
              }}
              onOpenPortfolio={(id) => {
                setSelectedStudentId(id);
                setActiveNav('portfolio');
              }}
              onOpenNarrativeEditor={
                effectiveRole === 'admin' ? () => setActiveNav('template') : undefined
              }
            />
          )}

          {activeNav === 'master' && effectiveRole !== 'santri_ortu' && (
            <MasterManagementView
              db={db}
              canManageAll={effectiveRole === 'admin'}
              isBusy={isSyncing}
              onSaveStudents={handleSaveStudents}
              onBulkImportStudents={handleBulkImportStudents}
              onSaveTeachers={handleSaveTeachers}
              onSavePeriods={handleSavePeriods}
              onOpenExamCards={
                effectiveRole === 'admin' ? () => setExamCardPrintMode(true) : undefined
              }
              onUploadPhotoToDrive={async (file) => {
                const res = await handleUploadToDrive(file);
                return res ? res.url : null;
              }}
            />
          )}

          {activeNav === 'grading' && effectiveRole !== 'santri_ortu' && (
            <GradeEditorView
              db={db}
              selectedStudentId={selectedStudentId}
              selectedYear={selectedYear}
              selectedSemester={selectedSemester}
              isBusy={isSyncing}
              onSelectStudent={setSelectedStudentId}
              onSaveReport={handleSaveReport}
              onSaveBatchReports={handleSaveBatchReports}
              onRefreshLive={() => refreshFromServer(true)}
              onOpenPrint={(id) => {
                setSelectedStudentId(id);
                setPrintMode(true);
              }}
            />
          )}

          {activeNav === 'cbt' && effectiveRole !== 'santri_ortu' && (
            <CbtAdminView
              db={db}
              canManageRaporLock={effectiveRole === 'admin'}
              isBusy={isSyncing}
              onShowToast={showToast}
              onRefreshLive={() => refreshFromServer(true)}
              onToggleRaporLock={async (locked, message) => {
                if (previewSampleMode) {
                  setDb((prev) => ({
                    ...prev,
                    templateConfig: {
                      ...tpl,
                      lockRaporDuringExam: locked,
                      lockRaporMessage: message,
                    },
                  }));
                  showToast('ok', 'Mode Pekan Ujian diperbarui di mode pratinjau.');
                  return;
                }
                if (!ensureOnlineForWrite()) return;
                setIsSyncing(true);
                setSyncState('saving');
                try {
                  const res = await toggleRaporLockOnServer({
                    lockRaporDuringExam: locked,
                    lockRaporMessage: message,
                  });
                  applyServerDatabase(res.data);
                  if (res.data.templateConfig) setPublicTemplateConfig(res.data.templateConfig);
                  setSyncState('saved');
                  showToast(
                    'ok',
                    locked
                      ? 'Portal Rapor Wali dikunci sementara (Mode Pekan Ujian AKTIF).'
                      : 'Portal Rapor Wali dibuka kembali.'
                  );
                } catch (err: any) {
                  setSyncState('error');
                  showToast('err', err.message || 'Gagal mengubah kunci Portal Rapor.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              onSeedDefaultExams={async () => {
                if (previewSampleMode || !ensureOnlineForWrite()) return;
                setIsSyncing(true);
                setSyncState('saving');
                try {
                  const res = await seedDefaultCbtExamsOnServer();
                  applyServerDatabase(res.data);
                  setSyncState('saved');
                  showToast('ok', '7 Paket Mapel Ujian CBT Standar MDA berhasil dibuat.');
                } catch (err: any) {
                  setSyncState('error');
                  showToast('err', err.message || 'Gagal membuat 7 paket mapel.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              onSaveExam={async (exam: CbtExam) => {
                if (previewSampleMode || !ensureOnlineForWrite()) return;
                setIsSyncing(true);
                setSyncState('saving');
                try {
                  const res = await saveCbtExamOnServer(exam);
                  applyServerDatabase(res.data);
                  setSyncState('saved');
                  showToast('ok', `Pengaturan "${exam.title}" tersimpan ke Google Sheets.`);
                } catch (err: any) {
                  setSyncState('error');
                  showToast('err', err.message || 'Gagal menyimpan paket ujian.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              onDeleteExam={async (examId: string) => {
                if (previewSampleMode || !ensureOnlineForWrite()) return;
                setConfirmDialog({
                  open: true,
                  title: 'Hapus Paket Ujian CBT?',
                  message:
                    'Paket mapel ini beserta seluruh bank soal dan riwayat pengerjaan santri pada mapel ini akan dihapus permanen.',
                  confirmLabel: 'Hapus Paket Mapel',
                  variant: 'danger',
                  onConfirm: async () => {
                    setIsSyncing(true);
                    setSyncState('saving');
                    try {
                      const res = await deleteCbtExamOnServer(examId);
                      applyServerDatabase(res.data);
                      setSyncState('saved');
                      showToast('ok', 'Paket ujian CBT berhasil dihapus.');
                    } catch (err: any) {
                      setSyncState('error');
                      showToast('err', err.message || 'Gagal menghapus paket ujian.');
                    } finally {
                      setIsSyncing(false);
                    }
                  },
                });
              }}
              onSaveQuestions={async (examId: string, questions: CbtQuestion[]) => {
                if (previewSampleMode) {
                  setDb((prev) => ({
                    ...prev,
                    cbtQuestions: [
                      ...(prev.cbtQuestions || []).filter((q) => q.examId !== examId),
                      ...questions.map((q, idx) => ({ ...q, examId, orderNumber: idx + 1 })),
                    ],
                  }));
                  showToast('ok', `${questions.length} butir soal disimpan di mode pratinjau.`);
                  return;
                }
                if (!ensureOnlineForWrite()) return;
                setIsSyncing(true);
                setSyncState('saving');
                try {
                  const res = await saveCbtQuestionsOnServer({ examId, questions });
                  applyServerDatabase(res.data);
                  setSyncState('saved');
                  showToast(
                    'ok',
                    `${questions.length} butir soal tersimpan ke Google Sheets (action: saveSection).`
                  );
                } catch (err: any) {
                  setSyncState('error');
                  showToast('err', err.message || 'Gagal menyimpan bank soal.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              onProctorAction={async (params) => {
                if (previewSampleMode || !ensureOnlineForWrite()) return;
                const runAction = async () => {
                  setIsSyncing(true);
                  setSyncState('saving');
                  try {
                    const res = await proctorCbtActionOnServer(params);
                    applyServerDatabase(res.data);
                    setSyncState('saved');
                    if (params.action === 'unlock') {
                      showToast('ok', 'Kunci ujian santri berhasil dibuka kembali.');
                    } else if (params.action === 'reset') {
                      showToast('ok', 'Sesi pengerjaan santri di-reset.');
                    } else {
                      showToast(
                        'ok',
                        `Nilai berhasil disinkronkan ke Rapor (${res.syncedCount || 1} santri).`
                      );
                    }
                  } catch (err: any) {
                    setSyncState('error');
                    showToast('err', err.message || 'Gagal menjalankan aksi pengawas.');
                  } finally {
                    setIsSyncing(false);
                  }
                };
                if (params.action === 'reset') {
                  setConfirmDialog({
                    open: true,
                    title: 'Reset Ujian Santri Pada Mapel Ini?',
                    message:
                      'Jawaban santri pada mapel ini akan dihapus agar dapat mengulang dari awal. Mapel lain tidak terpengaruh.',
                    confirmLabel: 'Reset Ujian',
                    variant: 'danger',
                    onConfirm: runAction,
                  });
                } else {
                  await runAction();
                }
              }}
            />
          )}

          {activeNav === 'portal' &&
            (isRaporLockedForStudent ? (
              <div className="bg-white border border-amber-300 rounded-2xl p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4 shadow-xs">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6 text-amber-700" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    Mode Pekan Ujian CBT Aktif
                  </div>
                  <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                    Rapor Akademik Dikunci Sementara
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {tpl.lockRaporMessage ||
                      'Akses Rapor Akademik sedang dikunci sementara selama pekan ujian CBT berlangsung. Anda tetap dapat mengisi Laporan Jurnaling Magang & Tracker Ibadah Harian.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('internship')}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-[#1DF27A] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>Buka Magang &amp; Jurnal Harian</span>
                </button>
              </div>
            ) : (
              <StudentPortalView
                db={db}
                studentId={lockedStudentId || selectedStudentId}
                selectedYear={selectedYear}
                selectedSemester={selectedSemester}
                allowStudentSwitch={effectiveRole !== 'santri_ortu'}
                templateConfig={tpl}
                onSelectStudent={setSelectedStudentId}
                onUpdateStudentPhoto={
                  effectiveRole !== 'santri_ortu' ? handleUpdateStudentPhoto : undefined
                }
                onUploadPhotoToDrive={
                  serverHealth?.serviceAccountConfigured
                    ? async (file) => {
                        const res = await handleUploadToDrive(file);
                        return res ? res.url : null;
                      }
                    : undefined
                }
                onOpenPrint={(id) => {
                  setSelectedStudentId(id);
                  setPrintMode(true);
                }}
                onOpenPortfolio={(id) => {
                  setSelectedStudentId(id);
                  setActiveNav('portfolio');
                }}
              />
            ))}

          {activeNav === 'portfolio' &&
            (isRaporLockedForStudent ? (
              <div className="bg-white border border-amber-300 rounded-2xl p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4 shadow-xs">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6 text-amber-700" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    Mode Pekan Ujian CBT Aktif
                  </div>
                  <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                    Tab Portofolio &amp; Rapor Dikunci Sementara
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {tpl.lockRaporMessage ||
                      'Akses Student Portfolio & Rapor Akademik sedang dikunci sementara selama pekan ujian CBT. Silakan lanjutkan pengisian Jurnaling Magang & Tracker Ibadah.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('internship')}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-[#1DF27A] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>Buka Magang &amp; Jurnal Harian</span>
                </button>
              </div>
            ) : (
              <PortfolioHubView
                db={db}
                studentId={lockedStudentId || selectedStudentId}
                selectedYear={selectedYear}
                selectedSemester={selectedSemester}
                canEdit={effectiveRole === 'admin' || effectiveRole === 'guru'}
                templateConfig={tpl}
                onSelectStudent={
                  effectiveRole !== 'santri_ortu' ? setSelectedStudentId : undefined
                }
                onSavePortfolios={handleSavePortfolios}
                onSavePortfolioSummary={
                  effectiveRole === 'admin' || effectiveRole === 'guru'
                    ? handleSavePortfolioSummary
                    : undefined
                }
                onUpdatePortfolioLinks={
                  effectiveRole === 'admin' || effectiveRole === 'guru'
                    ? handleUpdateStudentPortfolioLinks
                    : undefined
                }
                onUploadMediaToDrive={handleUploadToDrive}
              />
            ))}

          {activeNav === 'internship' &&
            (effectiveRole === 'santri_ortu' ? (
              <StudentInternshipView
                db={db}
                studentId={lockedStudentId || selectedStudentId}
                templateConfig={tpl}
                isBusy={isSyncing}
                onSaveInternProfile={handleSaveInternProfile}
                onSaveDailyLog={handleSaveInternDailyLog}
                onSaveInternSignature={(ttdUrl) =>
                  handleSaveInternSignature({
                    kind: 'santri',
                    studentId: lockedStudentId || selectedStudentId,
                    ttdUrl,
                  })
                }
                onOpenPrintInternReport={(id) => setInternReportStudentId(id)}
              />
            ) : (
              <InternAdminView
                db={db}
                canManageTrackerItems={effectiveRole === 'admin'}
                canManagePlacements={effectiveRole === 'admin' || effectiveRole === 'guru'}
                templateConfig={tpl}
                isBusy={isSyncing}
                onSaveInternProfile={handleSaveInternProfile}
                onSaveDailyLog={handleSaveInternDailyLog}
                onSaveTrackerItems={handleSaveInternTrackerItems}
                onSaveProgramConfig={handleSaveInternProgramConfig}
                onSaveStudentPlacements={handleSaveInternPlacements}
                onSaveInternSignature={handleSaveInternSignature}
                onOpenPrintInternReport={(id) => setInternReportStudentId(id)}
              />
            ))}

          {activeNav === 'template' && effectiveRole === 'admin' && (
            <TemplateSettingsView
              config={tpl}
              periods={db.periods}
              teachers={db.teachers}
              defaultYear={selectedYear}
              defaultSemester={selectedSemester}
              syncError={syncState === 'error' ? lastSyncError : null}
              isGoogleConnected={
                Boolean(
                  serverHealth?.serviceAccountConfigured ||
                    serverHealth?.appsScriptConfigured
                )
              }
              isBusy={isSyncing}
              onSaveConfig={handleSaveTemplateConfig}
              onSaveSignatureSettings={handleSaveSignatureSettings}
              onUploadAssetToDrive={async (file) => {
                const res = await handleUploadToDrive(file);
                return res ? res.url : null;
              }}
            />
          )}

          {activeNav === 'sheets' && effectiveRole === 'admin' && (
            <SettingsSheetsView
              db={db}
              isSyncing={isSyncing}
              serverHealth={serverHealth}
              localSnapshotStats={
                legacySnapshot
                  ? {
                      hasData: true,
                      students: legacySnapshot.students.length,
                      reports: legacySnapshot.reports.length,
                      portfolios: legacySnapshot.portfolios.length,
                    }
                  : null
              }
              onConnectSpreadsheet={handleConnectSpreadsheet}
              onConnectAppsScript={handleConnectAppsScript}
              onSaveAllAppsScript={handleSaveAllAppsScript}
              onPushToSheets={handlePushToSheets}
              onPullFromSheets={() => void refreshFromServer(false)}
              onMigrateLocalToSheets={handleMigrateLocalToSheets}
              onRestoreBackupJson={handleRestoreBackup}
              onSaveUserAccess={handleSaveUserAccess}
            />
          )}
        </main>
      </div>

      {/* Optimistic Concurrency Conflict Resolution Dialog */}
      {conflictDialog && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setConflictDialog(null)}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white border border-amber-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-bold text-base text-slate-900 break-words leading-snug">
                  Konflik Pembaruan Bersamaan Terdeteksi
                </h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed break-words">
                  {conflictDialog.message}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() =>
                  void executeReportSave(
                    conflictDialog.report,
                    conflictDialog.serverUpdatedAt,
                    true
                  )
                }
                className="w-full sm:w-auto min-h-[44px] py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-semibold"
              >
                Timpa Paksa
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConflictDialog(null);
                  await refreshFromServer(false);
                }}
                className="w-full sm:flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Muat Data Terbaru dari Sheets
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Confirmation Modal for Google Sheets / Drive Mutations */}
      <ConfirmDialog
        dialog={confirmDialog}
        onClose={() => setConfirmDialog((d) => ({ ...d, open: false }))}
      />
    </div>
  );
}
