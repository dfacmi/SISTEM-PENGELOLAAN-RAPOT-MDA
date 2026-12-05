import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Target,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_INTERN_PROGRAM_CONFIG } from '../data/seedData';
import type {
  InternDailyScheduleSlot,
  InternDivision,
  InternGroupConfig,
  InternProgramConfig,
  InternStudentPlacement,
  InternTargetStatus,
  Student,
  TeacherClass,
} from '../types/mda';
import { extractUniqueClasses, matchesClassFilter } from '../utils/grading';
import {
  buildGeneralFourStagesForDivision,
  cloneGroupConfigs,
  cloneInternProgramConfig,
  cloneStudentPlacements,
  getInternTargetKey,
  INTERN_STANDARD_GROUP_NAMES,
  normalizeInternGroupKey,
  normalizeInternGroupList,
  normalizeInternProgram,
  resolveStudentGroupConfig,
  sanitizeInternProgramConfig,
} from '../utils/internship';
import { resolveAdvisorSignatureUrl } from '../utils/officials';
import { DigitalSignatureField } from './DigitalSignatureField';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';

interface InternProgramEditorPanelProps {
  programConfig: InternProgramConfig;
  students: Student[];
  teachers?: TeacherClass[];
  canManage: boolean;
  canManagePlacements?: boolean;
  isBusy?: boolean;
  onSaveProgramConfig: (programConfig: InternProgramConfig) => Promise<boolean> | boolean;
  onSaveStudentPlacements?: (
    studentPlacements: Record<string, InternStudentPlacement>,
    groupConfigs?: Record<string, InternGroupConfig>
  ) => Promise<boolean> | boolean;
  onSaveAdvisorSignature?: (advisorName: string, ttdUrl: string) => Promise<boolean> | boolean;
}

type ProgramSubTab = 'placements' | 'divisions' | 'schedule';

function moveArrayItem<T>(arr: T[], index: number, delta: -1 | 1): T[] {
  const next = index + delta;
  if (next < 0 || next >= arr.length) return arr;
  const copy = [...arr];
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

export const InternProgramEditorPanel: React.FC<InternProgramEditorPanelProps> = ({
  programConfig,
  students,
  teachers = [],
  canManage,
  canManagePlacements = canManage,
  isBusy = false,
  onSaveProgramConfig,
  onSaveStudentPlacements,
  onSaveAdvisorSignature,
}) => {
  const [savingAdvisorTtd, setSavingAdvisorTtd] = useState(false);
  const [showExternalAdvisorPad, setShowExternalAdvisorPad] = useState(false);
  const safeInitialProgram = useMemo(
    () => normalizeInternProgram(programConfig, DEFAULT_INTERN_PROGRAM_CONFIG),
    [programConfig]
  );

  const [subTab, setSubTab] = useState<ProgramSubTab>('placements');
  const [draft, setDraft] = useState<InternProgramConfig>(() =>
    cloneInternProgramConfig(safeInitialProgram)
  );
  const [placementsDraft, setPlacementsDraft] = useState<Record<string, InternStudentPlacement>>(
    () => cloneStudentPlacements(safeInitialProgram.studentPlacements)
  );
  const [groupConfigsDraft, setGroupConfigsDraft] = useState<Record<string, InternGroupConfig>>(
    () => cloneGroupConfigs(safeInitialProgram.groupConfigs)
  );
  const [selectedGroupName, setSelectedGroupName] = useState<string>(
    () => INTERN_STANDARD_GROUP_NAMES[0]
  );

  // Active division pill in Tab 2
  const [activeDivId, setActiveDivId] = useState<string>(
    () => safeInitialProgram.divisions[0]?.id || ''
  );

  // Clean read-only vs edit toggles (only edit when clicked!)
  const [editingDivMeta, setEditingDivMeta] = useState(false);
  const [editingSubbabId, setEditingSubbabId] = useState<string | null>(null);
  const [editingJadwalId, setEditingJadwalId] = useState<string | null>(null);
  const [editingTargetIdx, setEditingTargetIdx] = useState<number | null>(null);
  const [editingScheduleSlotId, setEditingScheduleSlotId] = useState<string | null>(null);

  const [showAddDivForm, setShowAddDivForm] = useState(false);
  const [newDivName, setNewDivName] = useState('');
  const [newDivDays, setNewDivDays] = useState('');
  const [newDivPeriod, setNewDivPeriod] = useState('');
  const [newDivGroups, setNewDivGroups] = useState<string[]>([]);

  const [showAddSubbab, setShowAddSubbab] = useState(false);
  const [newSubbabNama, setNewSubbabNama] = useState('');
  const [newSubbabTugas, setNewSubbabTugas] = useState('');

  const [showAddJadwal, setShowAddJadwal] = useState(false);
  const [newJadwalPeriode, setNewJadwalPeriode] = useState('');
  const [newJadwalMateri, setNewJadwalMateri] = useState('');

  const [showAddTarget, setShowAddTarget] = useState(false);
  const [newTargetText, setNewTargetText] = useState('');

  // Tab 3: + Tambah Jam row
  const [newSlotWaktu, setNewSlotWaktu] = useState('');
  const [newSlotKegiatan, setNewSlotKegiatan] = useState('');
  const [newSlotCheckable, setNewSlotCheckable] = useState(true);
  const [newSlotGroups, setNewSlotGroups] = useState<string[]>([]);

  // Tab 1: Placement filters & LPJ Target Realization modal
  const [placementSearch, setPlacementSearch] = useState('');
  const [placementClassFilter, setPlacementClassFilter] = useState('ALL');
  const [targetModalStudentId, setTargetModalStudentId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const configSignature = useMemo(() => JSON.stringify(safeInitialProgram), [safeInitialProgram]);

  useEffect(() => {
    const cloned = cloneInternProgramConfig(safeInitialProgram);
    setDraft(cloned);
    setPlacementsDraft(cloneStudentPlacements(cloned.studentPlacements));
    setGroupConfigsDraft(cloneGroupConfigs(cloned.groupConfigs));
    setActiveDivId((prev) =>
      cloned.divisions.some((d) => d.id === prev) ? prev : cloned.divisions[0]?.id || ''
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configSignature]);

  const dynamicClasses = useMemo(
    () => extractUniqueClasses(students, teachers),
    [students, teachers]
  );

  const availableGroupNames = useMemo(() => {
    const list: string[] = [...INTERN_STANDARD_GROUP_NAMES];
    const seen = new Set(list.map((g) => normalizeInternGroupKey(g).toLowerCase()));
    for (const cls of dynamicClasses) {
      const normalized = normalizeInternGroupKey(cls.name);
      if (normalized && !seen.has(normalized.toLowerCase())) {
        seen.add(normalized.toLowerCase());
        list.push(normalized);
      }
    }
    for (const key of Object.keys(groupConfigsDraft || {})) {
      const normalized = normalizeInternGroupKey(key);
      if (normalized && !seen.has(normalized.toLowerCase())) {
        seen.add(normalized.toLowerCase());
        list.push(normalized);
      }
    }
    return list;
  }, [dynamicClasses, groupConfigsDraft]);

  const filteredPlacementStudents = useMemo(() => {
    const q = placementSearch.trim().toLowerCase();
    return students.filter((st) => {
      if (!matchesClassFilter(st.kelas, placementClassFilter)) return false;
      if (!q) return true;
      return (
        st.nama.toLowerCase().includes(q) ||
        st.nisnMda.toLowerCase().includes(q) ||
        st.kelas.toLowerCase().includes(q)
      );
    });
  }, [students, placementClassFilter, placementSearch]);

  const activeDivision = useMemo(
    () => draft.divisions.find((d) => d.id === activeDivId) || draft.divisions[0] || null,
    [draft.divisions, activeDivId]
  );

  const placedStudentsCount = useMemo(
    () =>
      students.filter((st) => {
        const indCount = placementsDraft[st.id]?.divisionIds?.length || 0;
        if (indCount > 0) return true;
        const grp = resolveStudentGroupConfig(
          { ...draft, groupConfigs: groupConfigsDraft },
          st.kelas
        );
        return (grp?.divisionIds?.length || 0) > 0;
      }).length,
    [students, placementsDraft, draft, groupConfigsDraft]
  );

  const updateDivision = (divId: string, updater: (div: InternDivision) => InternDivision) => {
    setDraft((prev) => ({
      ...prev,
      divisions: prev.divisions.map((d) => (d.id === divId ? updater(d) : d)),
    }));
  };

  const getDraftPlacement = (studentId: string): InternStudentPlacement => {
    return (
      placementsDraft[studentId] || {
        studentId,
        divisionIds: [],
        teamName: '',
        customTarget: '',
        completedJadwalIds: [],
        divisionNotes: {},
        targetRealizations: {},
      }
    );
  };

  const updateDraftPlacement = (
    studentId: string,
    updater: (cur: InternStudentPlacement) => InternStudentPlacement
  ) => {
    setPlacementsDraft((prev) => {
      const current = prev[studentId] || {
        studentId,
        divisionIds: [],
        teamName: '',
        customTarget: '',
        completedJadwalIds: [],
        divisionNotes: {},
        targetRealizations: {},
      };
      return {
        ...prev,
        [studentId]: updater(current),
      };
    });
  };

  const getGroupDraft = (groupName: string): InternGroupConfig => {
    const key = normalizeInternGroupKey(groupName) || INTERN_STANDARD_GROUP_NAMES[0];
    return (
      groupConfigsDraft[key] || {
        groupName: key,
        divisionIds: [],
        defaultTeamName: '',
        defaultPembimbing: '',
        defaultTarget: '',
        defaultScheduleLabel: '',
      }
    );
  };

  const updateGroupDraft = (
    groupName: string,
    updater: (cur: InternGroupConfig) => InternGroupConfig
  ) => {
    const key = normalizeInternGroupKey(groupName);
    if (!key) return;
    setGroupConfigsDraft((prev) => {
      const current = prev[key] || {
        groupName: key,
        divisionIds: [],
        defaultTeamName: '',
        defaultPembimbing: '',
        defaultTarget: '',
        defaultScheduleLabel: '',
      };
      return {
        ...prev,
        [key]: {
          ...updater(current),
          groupName: key,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  };

  const handleToggleGroupDivision = (groupName: string, divisionId: string) => {
    if (!canManagePlacements) return;
    updateGroupDraft(groupName, (cur) => {
      const exists = cur.divisionIds.includes(divisionId);
      const nextDivIds = exists
        ? cur.divisionIds.filter((id) => id !== divisionId)
        : [...cur.divisionIds, divisionId];
      return { ...cur, divisionIds: nextDivIds };
    });
  };

  const handleApplyGroupToStudents = (groupName: string) => {
    if (!canManagePlacements) return;
    const grp = getGroupDraft(groupName);
    const grpKey = normalizeInternGroupKey(groupName).toLowerCase();
    const matchingStudents = students.filter(
      (st) => normalizeInternGroupKey(st.kelas).toLowerCase() === grpKey
    );
    if (matchingStudents.length === 0) {
      setStatusNotice({
        type: 'err',
        text: `Belum ada santri di kelas ${groupName}. Pengaturan kelompok tetap dapat disimpan.`,
      });
      return;
    }

    setPlacementsDraft((prev) => {
      const next = { ...prev };
      for (const st of matchingStudents) {
        const cur = next[st.id] || {
          studentId: st.id,
          divisionIds: [],
          teamName: '',
          customTarget: '',
          completedJadwalIds: [],
          divisionNotes: {},
          targetRealizations: {},
        };
        next[st.id] = {
          ...cur,
          divisionIds: [...grp.divisionIds],
          teamName: grp.defaultTeamName ? grp.defaultTeamName : cur.teamName || '',
          customTarget: grp.defaultTarget ? grp.defaultTarget : cur.customTarget || '',
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });

    setStatusNotice({
      type: 'ok',
      text: `Divisi, tim & target kelompok ${groupName} diterapkan ke ${matchingStudents.length} santri. Klik "Simpan Penempatan & Target Santri" untuk menyimpan permanen ke Google Sheets.`,
    });
  };

  const handleToggleStudentDivision = (studentId: string, divisionId: string) => {
    if (!canManagePlacements) return;
    updateDraftPlacement(studentId, (cur) => {
      const exists = cur.divisionIds.includes(divisionId);
      const nextDivIds = exists
        ? cur.divisionIds.filter((id) => id !== divisionId)
        : [...cur.divisionIds, divisionId];
      return { ...cur, divisionIds: nextDivIds };
    });
  };

  const handleSavePlacementsOnly = async () => {
    if (!canManagePlacements) return;
    setSaving(true);
    setStatusNotice(null);
    try {
      if (onSaveStudentPlacements) {
        const ok = await onSaveStudentPlacements(placementsDraft, groupConfigsDraft);
        if (ok) {
          setStatusNotice({
            type: 'ok',
            text: 'Penempatan divisi, pengaturan kelompok (Putri/Senior/Junior) & target LPJ santri berhasil tersimpan ke Google Sheets.',
          });
        } else {
          setStatusNotice({
            type: 'err',
            text: 'Gagal menyinkronkan penempatan ke Google Sheets. Periksa koneksi atau lihat pesan error di atas.',
          });
        }
      } else if (canManage) {
        const sanitized = sanitizeInternProgramConfig({
          ...draft,
          groupConfigs: groupConfigsDraft,
          studentPlacements: placementsDraft,
        });
        const ok = await onSaveProgramConfig(sanitized);
        if (ok) {
          setStatusNotice({
            type: 'ok',
            text: 'Penempatan divisi, kelompok & target per santri berhasil disimpan ke Google Sheets.',
          });
        } else {
          setStatusNotice({
            type: 'err',
            text: 'Gagal menyinkronkan penempatan ke Google Sheets.',
          });
        }
      }
    } catch (err: any) {
      setStatusNotice({
        type: 'err',
        text: err?.message || 'Gagal menyinkronkan penempatan ke Google Sheets.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMasterProgram = async () => {
    if (!canManage) return;
    setSaving(true);
    setStatusNotice(null);
    try {
      const sanitized = sanitizeInternProgramConfig({
        ...draft,
        groupConfigs: groupConfigsDraft,
        studentPlacements: placementsDraft,
      });
      setDraft(sanitized);
      const ok = await onSaveProgramConfig(sanitized);
      if (ok) {
        setEditingDivMeta(false);
        setEditingSubbabId(null);
        setEditingJadwalId(null);
        setEditingTargetIdx(null);
        setEditingScheduleSlotId(null);
        setStatusNotice({
          type: 'ok',
          text: 'Pengaturan master divisi, jadwal kerja harian & penempatan kelompok PKL berhasil disimpan ke Google Sheets.',
        });
      } else {
        setStatusNotice({
          type: 'err',
          text: 'Gagal menyimpan pengaturan master PKL ke Google Sheets. Coba beberapa saat lagi.',
        });
      }
    } catch (err: any) {
      setStatusNotice({
        type: 'err',
        text: err?.message || 'Gagal menyimpan pengaturan master PKL.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetStandard = () => {
    if (!canManage) return;
    const resetCfg = cloneInternProgramConfig(DEFAULT_INTERN_PROGRAM_CONFIG);
    setDraft({
      ...resetCfg,
      groupConfigs: groupConfigsDraft,
      studentPlacements: placementsDraft,
    });
    setActiveDivId(resetCfg.divisions[0]?.id || '');
    setEditingDivMeta(false);
    setEditingSubbabId(null);
    setEditingJadwalId(null);
    setEditingTargetIdx(null);
    setEditingScheduleSlotId(null);
    setStatusNotice({
      type: 'ok',
      text: 'Panduan master dikembalikan ke Pengaturan Awal PKL (penempatan santri & kelompok tetap aman). Klik "Simpan Perubahan" untuk menerapkan ke Google Sheets.',
    });
  };

  const handleAddDivision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !newDivName.trim()) return;
    const parsedDays = Number(newDivDays);
    const durasiNum =
      Number.isFinite(parsedDays) && parsedDays > 0
        ? Math.min(365, Math.round(parsedDays))
        : 0;
    const newId = `div_${Date.now().toString(36)}`;
    const cleanGroups = normalizeInternGroupList(newDivGroups);
    const created: InternDivision = {
      id: newId,
      nama: newDivName.trim(),
      durasiHari: durasiNum,
      periodeLabel: newDivPeriod.trim(),
      pembagianTim: '',
      catatanSop: '',
      ...(cleanGroups.length > 0 ? { targetGroups: cleanGroups } : {}),
      subbabs: [],
      jadwalMateri: [],
      targetHasil: [],
    };
    setDraft((prev) => ({
      ...prev,
      divisions: [...prev.divisions, created],
    }));
    setActiveDivId(newId);
    setShowAddDivForm(false);
    setNewDivName('');
    setNewDivDays('');
    setNewDivPeriod('');
    setNewDivGroups([]);
  };

  const handleAddScheduleSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || (!newSlotWaktu.trim() && !newSlotKegiatan.trim())) return;
    const cleanGroups = normalizeInternGroupList(newSlotGroups);
    setDraft((prev) => ({
      ...prev,
      dailySchedule: [
        ...prev.dailySchedule,
        {
          id: `slot_${Date.now().toString(36)}`,
          waktu: newSlotWaktu.trim(),
          kegiatan: newSlotKegiatan.trim(),
          checkable: newSlotCheckable,
          ...(cleanGroups.length > 0 ? { targetGroups: cleanGroups } : {}),
        },
      ],
    }));
    setNewSlotWaktu('');
    setNewSlotKegiatan('');
    setNewSlotCheckable(true);
    setNewSlotGroups([]);
  };

  const targetModalStudent = useMemo(
    () => students.find((s) => s.id === targetModalStudentId) || null,
    [students, targetModalStudentId]
  );

  const targetModalPlacement = targetModalStudent
    ? getDraftPlacement(targetModalStudent.id)
    : null;

  const targetModalGroupConfig = targetModalStudent
    ? resolveStudentGroupConfig({ ...draft, groupConfigs: groupConfigsDraft }, targetModalStudent.kelas)
    : null;

  const targetModalDivisions = useMemo(() => {
    if (!targetModalPlacement) return [];
    if (targetModalPlacement.divisionIds.length > 0) {
      return draft.divisions.filter((d) => targetModalPlacement.divisionIds.includes(d.id));
    }
    if (targetModalGroupConfig && targetModalGroupConfig.divisionIds.length > 0) {
      const grpSet = new Set(targetModalGroupConfig.divisionIds);
      const grpDivs = draft.divisions.filter((d) => grpSet.has(d.id));
      if (grpDivs.length > 0) return grpDivs;
    }
    return draft.divisions;
  }, [draft.divisions, targetModalPlacement, targetModalGroupConfig]);

  return (
    <div className="space-y-4">
      {/* Compact Intro & 3 Sub-Tabs Header */}
      <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Pengaturan Program PKL &amp; Magang
            </div>
            <h2 className="font-display font-bold text-base sm:text-xl text-slate-900 mt-0.5">
              Penempatan Santri, Divisi &amp; Jadwal Kerja PKL
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Panduan umum divisi, tugas, target, dan jadwal kerja PKL sudah terisi dan bersifat fleksibel. Edit sesuai periode PKL berjalan atau langsung atur penempatan tiap santri.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {subTab === 'placements' ? (
              canManagePlacements && (
                <button
                  type="button"
                  disabled={saving || isBusy}
                  onClick={() => void handleSavePlacementsOnly()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-[#1DF27A]" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Penempatan & Target Santri'}</span>
                </button>
              )
            ) : (
              canManage && (
                <>
                  <button
                    type="button"
                    onClick={handleResetStandard}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset Panduan Awal</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || isBusy}
                    onClick={() => void handleSaveMasterProgram()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4 text-[#1DF27A]" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                  </button>
                </>
              )
            )}
          </div>
        </div>

        {/* 3 Sub-Tabs Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1.5 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('placements')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              subTab === 'placements'
                ? 'bg-[#0E2228] text-[#1DF27A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">1. Penempatan Per Santri ({placedStudentsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('divisions')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              subTab === 'divisions'
                ? 'bg-[#0E2228] text-[#1DF27A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span className="truncate">2. Divisi, Tugas &amp; Target ({draft.divisions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('schedule')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              subTab === 'schedule'
                ? 'bg-[#0E2228] text-[#1DF27A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="truncate">3. Jadwal Kerja Harian ({draft.dailySchedule.length})</span>
          </button>
        </div>

        {statusNotice && (
          <div
            className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold leading-relaxed flex items-start gap-2 ${
              statusNotice.type === 'err'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                statusNotice.type === 'err' ? 'text-rose-700' : 'text-emerald-700'
              }`}
            />
            <span>{statusNotice.text}</span>
          </div>
        )}
      </div>

      {/* ================= SUB-TAB 1: PENEMPATAN PER SANTRI (DEFAULT) ================= */}
      {subTab === 'placements' && (
        <div className="space-y-4">
          {/* Pengaturan Penempatan & Program Per Kelompok Kelas (MDA Putri · MDA Senior · MDA Junior) */}
          <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  Penempatan &amp; Program Per Kelompok Kelas
                </div>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Atur divisi, pembimbing, tim, jadwal, dan target baku untuk{' '}
                  <strong className="text-slate-800">MDA Putri</strong>,{' '}
                  <strong className="text-slate-800">MDA Senior</strong>, dan{' '}
                  <strong className="text-slate-800">MDA Junior</strong>. Santri yang belum diatur khusus otomatis mengikuti pengaturan kelompoknya.
                </p>
              </div>
            </div>

            {/* Pills Kelompok */}
            <div className="flex flex-wrap gap-1.5">
              {availableGroupNames.map((gName) => {
                const isSelected =
                  normalizeInternGroupKey(selectedGroupName).toLowerCase() ===
                  normalizeInternGroupKey(gName).toLowerCase();
                const gCfg = getGroupDraft(gName);
                const memberCount = students.filter(
                  (st) =>
                    normalizeInternGroupKey(st.kelas).toLowerCase() ===
                    normalizeInternGroupKey(gName).toLowerCase()
                ).length;
                return (
                  <button
                    key={`grp-pill-${gName}`}
                    type="button"
                    onClick={() => setSelectedGroupName(gName)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors ${
                      isSelected
                        ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A] shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50'
                    }`}
                  >
                    <span>{gName}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                        isSelected ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {gCfg.divisionIds.length} div · {memberCount} santri
                    </span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const activeGroupCfg = getGroupDraft(selectedGroupName);
              const matchingCount = students.filter(
                (st) =>
                  normalizeInternGroupKey(st.kelas).toLowerCase() ===
                  normalizeInternGroupKey(selectedGroupName).toLowerCase()
              ).length;

              return (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-3.5">
                  <div>
                    <div className="text-xs font-bold text-slate-700 mb-1.5">
                      Divisi PKL Aktif untuk Kelompok {selectedGroupName}:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {draft.divisions.map((div) => {
                        const active = activeGroupCfg.divisionIds.includes(div.id);
                        return (
                          <button
                            key={`grp-${selectedGroupName}-div-${div.id}`}
                            type="button"
                            disabled={!canManagePlacements}
                            onClick={() => handleToggleGroupDivision(selectedGroupName, div.id)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-65 ${
                              active
                                ? 'bg-emerald-600 border-emerald-700 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            <span>{div.nama}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Tim Default ({selectedGroupName})
                      </label>
                      <input
                        type="text"
                        disabled={!canManagePlacements}
                        value={activeGroupCfg.defaultTeamName || ''}
                        onChange={(e) =>
                          updateGroupDraft(selectedGroupName, (cur) => ({
                            ...cur,
                            defaultTeamName: e.target.value,
                          }))
                        }
                        placeholder="Misal: Tim Putri A"
                        className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Pembimbing Default
                      </label>
                      <input
                        type="text"
                        disabled={!canManagePlacements}
                        value={activeGroupCfg.defaultPembimbing || ''}
                        onChange={(e) =>
                          updateGroupDraft(selectedGroupName, (cur) => ({
                            ...cur,
                            defaultPembimbing: e.target.value,
                          }))
                        }
                        placeholder="Nama Pembimbing / Ustadz"
                        className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Jadwal / Periode Default
                      </label>
                      <input
                        type="text"
                        disabled={!canManagePlacements}
                        value={activeGroupCfg.defaultScheduleLabel || ''}
                        onChange={(e) =>
                          updateGroupDraft(selectedGroupName, (cur) => ({
                            ...cur,
                            defaultScheduleLabel: e.target.value,
                          }))
                        }
                        placeholder="Misal: 1 Des – 9 Jan"
                        className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Target Khusus Kelompok
                      </label>
                      <input
                        type="text"
                        disabled={!canManagePlacements}
                        value={activeGroupCfg.defaultTarget || ''}
                        onChange={(e) =>
                          updateGroupDraft(selectedGroupName, (cur) => ({
                            ...cur,
                            defaultTarget: e.target.value,
                          }))
                        }
                        placeholder="Opsional target kelompok..."
                        className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                      />
                    </div>
                  </div>

                      {activeGroupCfg.defaultPembimbing?.trim() && (() => {
                        const resolvedAdvisor = resolveAdvisorSignatureUrl({
                          pembimbingName: activeGroupCfg.defaultPembimbing,
                          teachers,
                          externalAdvisorSignatures: programConfig.externalAdvisorSignatures,
                        });
                        const isFromMaster =
                          resolvedAdvisor.matchedSource === 'teacher' ||
                          resolvedAdvisor.matchedSource === 'kepala_unit' ||
                          resolvedAdvisor.matchedSource === 'mudir';

                        return (
                          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {resolvedAdvisor.ttdUrl && (
                                  <div className="h-10 w-24 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center p-1 shrink-0">
                                    <EnhancedSignatureImage
                                      src={resolvedAdvisor.ttdUrl}
                                      alt={`TTD ${activeGroupCfg.defaultPembimbing}`}
                                      mode="signature"
                                      maxWidth={180}
                                      className="max-h-8 max-w-full w-auto h-auto object-contain"
                                    />
                                  </div>
                                )}
                                <div className="min-w-0 text-xs">
                                  {isFromMaster ? (
                                    <div className="font-bold text-emerald-800">
                                      ✓ TTD terhubung otomatis dari Data Master Guru ({activeGroupCfg.defaultPembimbing})
                                    </div>
                                  ) : resolvedAdvisor.ttdUrl ? (
                                    <div className="font-bold text-emerald-800">
                                      ✓ TTD Pembimbing PKL Eksternal tersimpan ({activeGroupCfg.defaultPembimbing})
                                    </div>
                                  ) : (
                                    <div className="text-amber-800 font-semibold">
                                      TTD &ldquo;{activeGroupCfg.defaultPembimbing}&rdquo; belum ditemukan di Data Master Guru.
                                    </div>
                                  )}
                                  <div className="text-slate-500">
                                    Tanda tangan ini otomatis tampil pada kolom Pembimbing PKL di LPJ santri kelompok {selectedGroupName}.
                                  </div>
                                </div>
                              </div>

                              {canManagePlacements && onSaveAdvisorSignature && !isFromMaster && (
                                <button
                                  type="button"
                                  onClick={() => setShowExternalAdvisorPad((prev) => !prev)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-emerald-300 bg-[#E8FAF3] hover:bg-emerald-100 text-emerald-950 text-xs font-bold shrink-0 whitespace-nowrap"
                                >
                                  {showExternalAdvisorPad
                                    ? 'Tutup Panel TTD'
                                    : resolvedAdvisor.ttdUrl
                                      ? 'Ubah TTD Eksternal'
                                      : 'Unggah / Gambar TTD Pembimbing'}
                                </button>
                              )}
                            </div>

                            {canManagePlacements &&
                              onSaveAdvisorSignature &&
                              !isFromMaster &&
                              showExternalAdvisorPad && (
                                <DigitalSignatureField
                                  compact
                                  title={`TTD Pembimbing Eksternal: ${activeGroupCfg.defaultPembimbing}`}
                                  subtitle="Tanda tangan pembimbing luar pesantren / mentor mitra akan disimpan aman di Google Sheets."
                                  value={
                                    resolvedAdvisor.matchedSource === 'external'
                                      ? resolvedAdvisor.ttdUrl
                                      : ''
                                  }
                                  saving={savingAdvisorTtd || isBusy}
                                  maxChars={8000}
                                  onSaveSignature={async (dataUrl) => {
                                    setSavingAdvisorTtd(true);
                                    try {
                                      return await onSaveAdvisorSignature(
                                        activeGroupCfg.defaultPembimbing || '',
                                        dataUrl
                                      );
                                    } finally {
                                      setSavingAdvisorTtd(false);
                                    }
                                  }}
                                />
                              )}
                          </div>
                        );
                      })()}

                  {canManagePlacements && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                      <span className="text-xs text-slate-500">
                        Terapkan ke {matchingCount} santri di kelas {selectedGroupName} atau simpan langsung sebagai default kelompok.
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleApplyGroupToStudents(selectedGroupName)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E8FAF3] hover:bg-emerald-100 border border-emerald-300 text-emerald-950 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Users className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Terapkan ke Semua Santri {selectedGroupName}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Cari Santri
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={placementSearch}
                    onChange={(e) => setPlacementSearch(e.target.value)}
                    placeholder="Nama, ID, atau kelas..."
                    className="w-full h-11 pl-10 pr-3.5 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Filter Kelas
                </label>
                <select
                  value={placementClassFilter}
                  onChange={(e) => setPlacementClassFilter(e.target.value)}
                  className="w-full h-11 px-3 py-2 text-base sm:text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="ALL">Semua Kelas ({students.length} Santri)</option>
                  {dynamicClasses.map((cls) => (
                    <option key={cls.key} value={cls.name}>
                      {cls.name} ({cls.count})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3 text-xs text-slate-500 sm:text-right pb-2">
                <span className="font-bold text-emerald-800 tabular-nums">
                  {placedStudentsCount} / {students.length}
                </span>{' '}
                santri terhubung divisi
              </div>
            </div>

            {!canManagePlacements && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Mode baca saja. Hubungi Admin atau Pembimbing untuk mengubah penempatan.</span>
              </div>
            )}

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                    <th className="py-3 px-4 w-[20%]">Santri</th>
                    <th className="py-3 px-3 w-[34%]">Divisi Aktif Santri (Bisa Multi-Pilih)</th>
                    <th className="py-3 px-3 w-[14%]">Tim (Opsional)</th>
                    <th className="py-3 px-3 w-[18%]">Target Khusus Santri</th>
                    <th className="py-3 px-4 w-[14%] text-right">Target LPJ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPlacementStudents.map((st) => {
                    const pl = getDraftPlacement(st.id);
                    const grpCfg = resolveStudentGroupConfig(
                      { ...draft, groupConfigs: groupConfigsDraft },
                      st.kelas
                    );
                    const inheritsGroup =
                      pl.divisionIds.length === 0 && (grpCfg?.divisionIds?.length || 0) > 0;
                    const achievedCount = Object.values(pl.targetRealizations || {}).filter(
                      (r) => r.status === 'tercapai'
                    ).length;

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{st.nama}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono">{st.nisnMda}</span> · {st.kelas}
                          </div>
                          {inheritsGroup && (
                            <div className="mt-1 inline-block px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                              Ikut Kelompok {st.kelas}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {draft.divisions.map((div) => {
                              const directActive = pl.divisionIds.includes(div.id);
                              const inheritedActive =
                                inheritsGroup && (grpCfg?.divisionIds || []).includes(div.id);
                              return (
                                <button
                                  key={div.id}
                                  type="button"
                                  disabled={!canManagePlacements}
                                  onClick={() => handleToggleStudentDivision(st.id, div.id)}
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-65 ${
                                    directActive
                                      ? 'bg-emerald-600 border-emerald-700 text-white'
                                      : inheritedActive
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-emerald-50'
                                  }`}
                                >
                                  {(directActive || inheritedActive) && (
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>{div.nama.replace(/^Divisi\s+/i, '')}</span>
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            disabled={!canManagePlacements}
                            value={pl.teamName || ''}
                            onChange={(e) =>
                              updateDraftPlacement(st.id, (cur) => ({
                                ...cur,
                                teamName: e.target.value,
                              }))
                            }
                            placeholder={grpCfg?.defaultTeamName || 'Misal: Tim A'}
                            className="w-full h-10 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            disabled={!canManagePlacements}
                            value={pl.customTarget || ''}
                            onChange={(e) =>
                              updateDraftPlacement(st.id, (cur) => ({
                                ...cur,
                                customTarget: e.target.value,
                              }))
                            }
                            placeholder={grpCfg?.defaultTarget || 'Opsional...'}
                            className="w-full h-10 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setTargetModalStudentId(st.id)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#E8FAF3] hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <ClipboardCheck className="w-4 h-4 text-emerald-700" />
                            <span>
                              Realisasi
                              {achievedCount > 0 ? ` (${achievedCount}✓)` : ''}
                            </span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="lg:hidden space-y-3">
              {filteredPlacementStudents.map((st) => {
                const pl = getDraftPlacement(st.id);
                const grpCfg = resolveStudentGroupConfig(
                  { ...draft, groupConfigs: groupConfigsDraft },
                  st.kelas
                );
                const inheritsGroup =
                  pl.divisionIds.length === 0 && (grpCfg?.divisionIds?.length || 0) > 0;
                const achievedCount = Object.values(pl.targetRealizations || {}).filter(
                  (r) => r.status === 'tercapai'
                ).length;

                return (
                  <div
                    key={st.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm sm:text-base text-slate-900 truncate">
                          {st.nama}
                        </div>
                        <div className="text-xs text-slate-500">
                          {st.nisnMda} · {st.kelas}
                        </div>
                        {inheritsGroup && (
                          <div className="mt-1 inline-block px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                            Ikut Kelompok {st.kelas}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTargetModalStudentId(st.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Realisasi LPJ{achievedCount > 0 ? ` (${achievedCount}✓)` : ''}</span>
                      </button>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-600 mb-1.5">
                        Divisi Aktif Santri:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {draft.divisions.map((div) => {
                          const directActive = pl.divisionIds.includes(div.id);
                          const inheritedActive =
                            inheritsGroup && (grpCfg?.divisionIds || []).includes(div.id);
                          return (
                            <button
                              key={div.id}
                              type="button"
                              disabled={!canManagePlacements}
                              onClick={() => handleToggleStudentDivision(st.id, div.id)}
                              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 ${
                                directActive
                                  ? 'bg-emerald-600 border-emerald-700 text-white'
                                  : inheritedActive
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    : 'bg-white border-slate-200 text-slate-700'
                              }`}
                            >
                              {(directActive || inheritedActive) && <Check className="w-3.5 h-3.5" />}
                              <span>{div.nama.replace(/^Divisi\s+/i, '')}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Tim (Opsional)
                        </label>
                        <input
                          type="text"
                          disabled={!canManagePlacements}
                          value={pl.teamName || ''}
                          onChange={(e) =>
                            updateDraftPlacement(st.id, (cur) => ({
                              ...cur,
                              teamName: e.target.value,
                            }))
                          }
                          placeholder={grpCfg?.defaultTeamName || 'Misal: Tim A'}
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Target Khusus Santri (Opsional)
                        </label>
                        <input
                          type="text"
                          disabled={!canManagePlacements}
                          value={pl.customTarget || ''}
                          onChange={(e) =>
                            updateDraftPlacement(st.id, (cur) => ({
                              ...cur,
                              customTarget: e.target.value,
                            }))
                          }
                          placeholder={grpCfg?.defaultTarget || 'Opsional...'}
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB-TAB 2: DIVISI, TUGAS & TARGET (1 DIVISI PER WAKTU, MODE BACA) ================= */}
      {subTab === 'divisions' && (
        <div className="space-y-4">
          {!canManage && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Hanya Admin MDA yang dapat mengubah master divisi, subbab, dan target hasil PKL.</span>
            </div>
          )}

          {/* Division Pill Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {draft.divisions.map((div) => {
                const isActive = activeDivision?.id === div.id;
                return (
                  <button
                    key={div.id}
                    type="button"
                    onClick={() => {
                      setActiveDivId(div.id);
                      setEditingDivMeta(false);
                      setEditingSubbabId(null);
                      setEditingJadwalId(null);
                      setEditingTargetIdx(null);
                    }}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors ${
                      isActive
                        ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A] shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50'
                    }`}
                  >
                    <span>{div.nama}</span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded-md tabular-nums ${
                        isActive ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {div.periodeLabel
                        ? div.periodeLabel
                        : div.durasiHari > 0
                          ? `${div.durasiHari} Hr`
                          : `${div.subbabs.length} Subbab`}
                    </span>
                  </button>
                );
              })}

              {canManage && (
                <button
                  type="button"
                  onClick={() => setShowAddDivForm((v) => !v)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-dashed border-emerald-400 bg-[#E8FAF3]/60 hover:bg-[#E8FAF3] text-emerald-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Divisi</span>
                </button>
              )}
            </div>

            {showAddDivForm && canManage && (
              <form
                onSubmit={handleAddDivision}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Divisi Baru
                    </label>
                    <input
                      type="text"
                      value={newDivName}
                      onChange={(e) => setNewDivName(e.target.value)}
                      placeholder="Contoh: Divisi Desain & Percetakan"
                      className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target Hari (Opsional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={newDivDays}
                      onChange={(e) => setNewDivDays(e.target.value)}
                      placeholder="Fleksibel"
                      className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Periode (Opsional)
                    </label>
                    <input
                      type="text"
                      value={newDivPeriod}
                      onChange={(e) => setNewDivPeriod(e.target.value)}
                      placeholder="Contoh: 1 Des – 9 Jan"
                      className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2 flex gap-1.5">
                    <button
                      type="submit"
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      Tambah
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddDivForm(false)}
                      className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold"
                    >
                      Batal
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80">
                  <span className="text-xs font-semibold text-slate-600 mr-1">Kelompok Tujuan:</span>
                  <button
                    type="button"
                    onClick={() => setNewDivGroups([])}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                      newDivGroups.length === 0
                        ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    Semua Kelompok
                  </button>
                  {availableGroupNames.map((gName) => {
                    const active = newDivGroups.includes(gName);
                    return (
                      <button
                        key={`new-div-grp-${gName}`}
                        type="button"
                        onClick={() =>
                          setNewDivGroups((prev) =>
                            prev.includes(gName)
                              ? prev.filter((x) => x !== gName)
                              : [...prev, gName]
                          )
                        }
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                          active
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {gName}
                      </button>
                    );
                  })}
                </div>
              </form>
            )}
          </div>

          {/* Active Division Clean Read-Only Guide + On-Demand Edit */}
          {activeDivision && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
              {/* Division Info Header (Read-only by default, Edit when clicked) */}
              <div className="border-b border-slate-100 pb-4">
                {!editingDivMeta ? (
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display font-bold text-base sm:text-lg text-slate-900">
                          {activeDivision.nama}
                        </h3>
                        {activeDivision.durasiHari > 0 && (
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#E8FAF3] border border-emerald-200 text-emerald-900 text-xs font-bold tabular-nums">
                            {activeDivision.durasiHari} Hari
                          </span>
                        )}
                        {activeDivision.periodeLabel && (
                          <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                            {activeDivision.periodeLabel}
                          </span>
                        )}
                        {activeDivision.durasiHari <= 0 && !activeDivision.periodeLabel && (
                          <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                            Periode Fleksibel (Sesuai Jadwal Santri)
                          </span>
                        )}
                        {activeDivision.targetGroups && activeDivision.targetGroups.length > 0 && (
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
                            Kelompok: {activeDivision.targetGroups.join(', ')}
                          </span>
                        )}
                      </div>
                      {activeDivision.pembagianTim && (
                        <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                          <span className="font-bold text-slate-900">Pembagian Tim: </span>
                          {activeDivision.pembagianTim}
                        </div>
                      )}
                      {activeDivision.catatanSop && (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 leading-relaxed">
                          <span className="font-bold text-amber-900">SOP / K3: </span>
                          {activeDivision.catatanSop}
                        </div>
                      )}
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingDivMeta(true)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Edit Info Divisi</span>
                        </button>
                        {draft.divisions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const remaining = draft.divisions.filter(
                                (d) => d.id !== activeDivision.id
                              );
                              setDraft((prev) => ({ ...prev, divisions: remaining }));
                              setActiveDivId(remaining[0]?.id || '');
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
                            title="Hapus Divisi Ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 border border-emerald-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nama Divisi
                        </label>
                        <input
                          type="text"
                          value={activeDivision.nama}
                          onChange={(e) =>
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              nama: e.target.value,
                            }))
                          }
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm font-bold bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Target Hari (Opsional)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={activeDivision.durasiHari > 0 ? activeDivision.durasiHari : ''}
                          placeholder="Fleksibel"
                          onChange={(e) => {
                            const rawVal = e.target.value.trim();
                            const num = Number(rawVal);
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              durasiHari:
                                rawVal === '' || !Number.isFinite(num) || num <= 0
                                  ? 0
                                  : Math.min(365, Math.round(num)),
                            }));
                          }}
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Label Periode / Jadwal (Opsional)
                        </label>
                        <input
                          type="text"
                          value={activeDivision.periodeLabel}
                          placeholder="Contoh: 1 Des – 9 Jan (kosongkan jika umum)"
                          onChange={(e) =>
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              periodeLabel: e.target.value,
                            }))
                          }
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Pembagian Tim (Opsional)
                        </label>
                        <textarea
                          rows={2}
                          value={activeDivision.pembagianTim || ''}
                          onChange={(e) =>
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              pembagianTim: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Catatan SOP / K3 (Opsional)
                        </label>
                        <textarea
                          rows={2}
                          value={activeDivision.catatanSop || ''}
                          onChange={(e) =>
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              catatanSop: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-12">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Cakupan Kelompok Kelas (Opsional — Default Semua Kelompok)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateDivision(activeDivision.id, (d) => ({
                                ...d,
                                targetGroups: undefined,
                              }))
                            }
                            className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold ${
                              !activeDivision.targetGroups || activeDivision.targetGroups.length === 0
                                ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            Semua Kelompok
                          </button>
                          {availableGroupNames.map((gName) => {
                            const curGroups = activeDivision.targetGroups || [];
                            const active = curGroups.includes(gName);
                            return (
                              <button
                                key={`edit-div-grp-${gName}`}
                                type="button"
                                onClick={() =>
                                  updateDivision(activeDivision.id, (d) => {
                                    const prevG = d.targetGroups || [];
                                    const nextG = prevG.includes(gName)
                                      ? prevG.filter((x) => x !== gName)
                                      : [...prevG, gName];
                                    return {
                                      ...d,
                                      targetGroups: nextG.length > 0 ? nextG : undefined,
                                    };
                                  })
                                }
                                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold ${
                                  active
                                    ? 'bg-emerald-600 border-emerald-700 text-white'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-emerald-50'
                                }`}
                              >
                                {active ? '✓ ' : ''}
                                {gName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingDivMeta(false)}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold"
                      >
                        Selesai Edit Info
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* A. Subbab Tugas (Clean Read-Only Table + Per-Row Edit Toggle) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <BookOpenCheck className="w-4 h-4 text-emerald-700" />
                    <span>Subbab &amp; Bagian Tugas ({activeDivision.subbabs.length})</span>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setShowAddSubbab((v) => !v)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E8FAF3] border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Subbab</span>
                    </button>
                  )}
                </div>

                {showAddSubbab && canManage && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={newSubbabNama}
                        onChange={(e) => setNewSubbabNama(e.target.value)}
                        placeholder="Nama Subbab (misal: Copywriting)"
                        className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <textarea
                        rows={2}
                        value={newSubbabTugas}
                        onChange={(e) => setNewSubbabTugas(e.target.value)}
                        placeholder="Tugas utama subbab..."
                        className="w-full px-3 py-2 text-base sm:text-sm leading-relaxed bg-white border border-slate-200 rounded-xl resize-y"
                      />
                    </div>
                    <div className="sm:col-span-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSubbabNama.trim()) return;
                          updateDivision(activeDivision.id, (d) => ({
                            ...d,
                            subbabs: [
                              ...d.subbabs,
                              {
                                id: `sub_${Date.now().toString(36)}`,
                                nama: newSubbabNama.trim(),
                                tugasUtama: newSubbabTugas.trim(),
                              },
                            ],
                          }));
                          setNewSubbabNama('');
                          setNewSubbabTugas('');
                          setShowAddSubbab(false);
                        }}
                        className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        Simpan
                      </button>
                    </div>
                  </div>
                )}

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                        <th className="py-2.5 px-3 w-10 text-center">No</th>
                        <th className="py-2.5 px-3 w-[32%]">Subbab / Bagian</th>
                        <th className="py-2.5 px-3">Tugas Utama</th>
                        {canManage && <th className="py-2.5 px-3 w-28 text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeDivision.subbabs.map((sb, idx) => {
                        const isEditing = editingSubbabId === sb.id;
                        return (
                          <tr key={sb.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 text-center font-bold text-slate-500 tabular-nums align-top">
                              {idx + 1}
                            </td>
                            {isEditing ? (
                              <>
                                <td className="py-2 px-3 align-top">
                                  <input
                                    type="text"
                                    value={sb.nama}
                                    onChange={(e) =>
                                      updateDivision(activeDivision.id, (d) => ({
                                        ...d,
                                        subbabs: d.subbabs.map((item) =>
                                          item.id === sb.id
                                            ? { ...item, nama: e.target.value }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="w-full h-10 px-2.5 py-1 text-base sm:text-sm font-semibold bg-white border border-emerald-300 rounded-lg"
                                  />
                                </td>
                                <td className="py-2 px-3 align-top">
                                  <textarea
                                    rows={2}
                                    value={sb.tugasUtama}
                                    onChange={(e) =>
                                      updateDivision(activeDivision.id, (d) => ({
                                        ...d,
                                        subbabs: d.subbabs.map((item) =>
                                          item.id === sb.id
                                            ? { ...item, tugasUtama: e.target.value }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="w-full px-2.5 py-2 text-base sm:text-sm leading-relaxed bg-white border border-emerald-300 rounded-lg resize-y"
                                  />
                                </td>
                                <td className="py-2 px-3 text-right align-top">
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubbabId(null)}
                                    className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                                  >
                                    Selesai
                                  </button>
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="py-2.5 px-3 font-bold text-slate-900 align-top break-words">
                                  {sb.nama}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 leading-relaxed align-top break-words">
                                  {sb.tugasUtama || '—'}
                                </td>
                                {canManage && (
                                  <td className="py-2 px-3 text-right align-top">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setEditingSubbabId(sb.id)}
                                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-xs font-bold text-slate-700"
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateDivision(activeDivision.id, (d) => ({
                                            ...d,
                                            subbabs: d.subbabs.filter((item) => item.id !== sb.id),
                                          }))
                                        }
                                        className="min-h-[32px] p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 inline-flex items-center justify-center"
                                        title="Hapus"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* B. Jadwal Pembelajaran & C. Target Hasil (Side by Side Clean Cards) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Jadwal Pembelajaran */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-emerald-700" />
                      <span>Jadwal Pembelajaran ({activeDivision.jadwalMateri.length})</span>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        {(activeDivision.jadwalMateri.length > 5 ||
                          activeDivision.jadwalMateri.some((j) =>
                            /^(Hari|Minggu)\s+\d+/i.test(j.periode.trim())
                          )) && (
                          <button
                            type="button"
                            onClick={() => {
                              updateDivision(activeDivision.id, (d) => ({
                                ...d,
                                jadwalMateri: buildGeneralFourStagesForDivision(d.id, d.nama),
                              }));
                              setStatusNotice({
                                type: 'ok',
                                text: `Jadwal ${activeDivision.nama} diringkas menjadi 4 Tahap Umum. Klik "Simpan Perubahan" untuk menyimpan.`,
                              });
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold hover:bg-emerald-100"
                          >
                            4 Tahap Umum
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowAddJadwal((v) => !v)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {showAddJadwal && canManage && (
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200 space-y-2">
                      <input
                        type="text"
                        value={newJadwalPeriode}
                        onChange={(e) => setNewJadwalPeriode(e.target.value)}
                        placeholder="Tahap (misal: Tahap 1 — Pengenalan & Dasar)"
                        className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <textarea
                        rows={2}
                        value={newJadwalMateri}
                        onChange={(e) => setNewJadwalMateri(e.target.value)}
                        placeholder="Materi pembelajaran lengkap (otomatis membungkus ke baris baru)..."
                        className="w-full px-3 py-2 text-base sm:text-sm leading-relaxed bg-slate-50 border border-slate-200 rounded-lg resize-y"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowAddJadwal(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newJadwalPeriode.trim() && !newJadwalMateri.trim()) return;
                            updateDivision(activeDivision.id, (d) => ({
                              ...d,
                              jadwalMateri: [
                                ...d.jadwalMateri,
                                {
                                  id: `jdl_${Date.now().toString(36)}`,
                                  periode: newJadwalPeriode.trim(),
                                  materi: newJadwalMateri.trim(),
                                },
                              ],
                            }));
                            setNewJadwalPeriode('');
                            setNewJadwalMateri('');
                            setShowAddJadwal(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {activeDivision.jadwalMateri.map((jm) => {
                      const isEditing = editingJadwalId === jm.id;
                      return (
                        <div
                          key={jm.id}
                          className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm"
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={jm.periode}
                                onChange={(e) =>
                                  updateDivision(activeDivision.id, (d) => ({
                                    ...d,
                                    jadwalMateri: d.jadwalMateri.map((item) =>
                                      item.id === jm.id
                                        ? { ...item, periode: e.target.value }
                                        : item
                                    ),
                                  }))
                                }
                                className="w-full h-9 px-2.5 text-base sm:text-xs font-bold bg-slate-50 border border-emerald-300 rounded-lg"
                              />
                              <textarea
                                rows={2}
                                value={jm.materi}
                                onChange={(e) =>
                                  updateDivision(activeDivision.id, (d) => ({
                                    ...d,
                                    jadwalMateri: d.jadwalMateri.map((item) =>
                                      item.id === jm.id
                                        ? { ...item, materi: e.target.value }
                                        : item
                                    ),
                                  }))
                                }
                                placeholder="Materi pembelajaran..."
                                className="w-full px-2.5 py-2 text-base sm:text-sm leading-relaxed bg-slate-50 border border-emerald-300 rounded-lg resize-y"
                              />
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setEditingJadwalId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                                >
                                  Selesai
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 leading-relaxed break-words">
                                <span className="font-bold text-emerald-800">{jm.periode}: </span>
                                <span className="text-slate-700">{jm.materi}</span>
                              </div>
                              {canManage && (
                                <div className="inline-flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setEditingJadwalId(jm.id)}
                                    className="px-2 py-0.5 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-emerald-50"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDivision(activeDivision.id, (d) => ({
                                        ...d,
                                        jadwalMateri: d.jadwalMateri.filter((x) => x.id !== jm.id),
                                      }))
                                    }
                                    className="p-1 rounded border border-rose-200 bg-rose-50 text-rose-700"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Target Hasil Divisi */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-emerald-700" />
                      <span>Target Hasil PKL ({activeDivision.targetHasil.length})</span>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setShowAddTarget((v) => !v)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-900 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah</span>
                      </button>
                    )}
                  </div>

                  {showAddTarget && canManage && (
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200 flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                      <textarea
                        rows={2}
                        value={newTargetText}
                        onChange={(e) => setNewTargetText(e.target.value)}
                        placeholder="Target hasil baru (otomatis membungkus baris)..."
                        className="flex-1 min-w-0 px-3 py-2 text-base sm:text-sm leading-relaxed bg-slate-50 border border-slate-200 rounded-lg resize-y"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newTargetText.trim()) return;
                          updateDivision(activeDivision.id, (d) => ({
                            ...d,
                            targetHasil: [...d.targetHasil, newTargetText.trim()],
                          }));
                          setNewTargetText('');
                          setShowAddTarget(false);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0"
                      >
                        Simpan
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {activeDivision.targetHasil.map((tgt, tIdx) => {
                      const isEditing = editingTargetIdx === tIdx;
                      return (
                        <div
                          key={`${activeDivision.id}-tgt-${tIdx}`}
                          className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm"
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={tgt}
                                onChange={(e) =>
                                  updateDivision(activeDivision.id, (d) => ({
                                    ...d,
                                    targetHasil: d.targetHasil.map((item, i) =>
                                      i === tIdx ? e.target.value : item
                                    ),
                                  }))
                                }
                                className="w-full px-2.5 py-2 text-base sm:text-sm leading-relaxed bg-slate-50 border border-emerald-300 rounded-lg resize-y"
                              />
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setEditingTargetIdx(null)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0"
                                >
                                  Selesai
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 leading-relaxed break-words">
                                <span className="font-bold text-emerald-700 mr-1.5 tabular-nums">
                                  {tIdx + 1}.
                                </span>
                                <span className="text-slate-800">{tgt}</span>
                              </div>
                              {canManage && (
                                <div className="inline-flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setEditingTargetIdx(tIdx)}
                                    className="px-2 py-0.5 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-emerald-50"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDivision(activeDivision.id, (d) => ({
                                        ...d,
                                        targetHasil: d.targetHasil.filter((_, i) => i !== tIdx),
                                      }))
                                    }
                                    className="p-1 rounded border border-rose-200 bg-rose-50 text-rose-700"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-TAB 3: JADWAL KERJA HARIAN (TABEL RINGKAS 2 KOLOM) ================= */}
      {subTab === 'schedule' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          {!canManage && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Hanya Admin MDA yang dapat mengubah jadwal kerja harian PKL.</span>
            </div>
          )}

          <div className="border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                  <th className="py-3 px-4 w-[28%] sm:w-[22%]">Waktu</th>
                  <th className="py-3 px-3">Kegiatan</th>
                  {canManage && <th className="py-3 px-4 w-36 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draft.dailySchedule.map((slot, idx) => {
                  const isEditing = editingScheduleSlotId === slot.id;
                  const updateSlot = (patch: Partial<InternDailyScheduleSlot>) => {
                    setDraft((prev) => ({
                      ...prev,
                      dailySchedule: prev.dailySchedule.map((s, i) =>
                        i === idx ? { ...s, ...patch } : s
                      ),
                    }));
                  };

                  return (
                    <tr key={slot.id} className="hover:bg-slate-50/60">
                      {isEditing ? (
                        <>
                          <td className="py-2 px-4 align-top">
                            <input
                              type="text"
                              value={slot.waktu}
                              onChange={(e) => updateSlot({ waktu: e.target.value })}
                              className="w-full h-10 px-2.5 py-1 text-base sm:text-sm font-mono font-bold bg-white border border-emerald-300 rounded-lg"
                            />
                          </td>
                          <td className="py-2 px-3 align-top space-y-1.5">
                            <input
                              type="text"
                              value={slot.kegiatan}
                              onChange={(e) => updateSlot({ kegiatan: e.target.value })}
                              className="w-full h-10 px-2.5 py-1 text-base sm:text-sm bg-white border border-emerald-300 rounded-lg"
                            />
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={slot.checkable !== false}
                                onChange={(e) => updateSlot({ checkable: e.target.checked })}
                                className="w-4 h-4 accent-emerald-600 rounded"
                              />
                              <span>Tampilkan di ceklis harian santri</span>
                            </label>
                            <div className="flex flex-wrap items-center gap-1 pt-1">
                              <button
                                type="button"
                                onClick={() => updateSlot({ targetGroups: undefined })}
                                className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                  !slot.targetGroups || slot.targetGroups.length === 0
                                    ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                Semua Kelompok
                              </button>
                              {availableGroupNames.map((gName) => {
                                const active = (slot.targetGroups || []).includes(gName);
                                return (
                                  <button
                                    key={`slot-edit-grp-${slot.id}-${gName}`}
                                    type="button"
                                    onClick={() => {
                                      const prevG = slot.targetGroups || [];
                                      const nextG = prevG.includes(gName)
                                        ? prevG.filter((x) => x !== gName)
                                        : [...prevG, gName];
                                      updateSlot({
                                        targetGroups: nextG.length > 0 ? nextG : undefined,
                                      });
                                    }}
                                    className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                      active
                                        ? 'bg-emerald-600 border-emerald-700 text-white'
                                        : 'bg-white border-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {active ? '✓ ' : ''}
                                    {gName}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-2 px-4 text-right align-top">
                            <button
                              type="button"
                              onClick={() => setEditingScheduleSlotId(null)}
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                            >
                              Selesai
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-3 px-4 font-mono font-bold text-emerald-900 tabular-nums align-middle">
                            {slot.waktu}
                          </td>
                          <td className="py-3 px-3 text-slate-800 font-semibold align-middle">
                            <span>{slot.kegiatan}</span>
                            {slot.checkable === false && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-[11px] font-semibold text-slate-500">
                                Info saja
                              </span>
                            )}
                            {slot.targetGroups && slot.targetGroups.length > 0 && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                                {slot.targetGroups.join(', ')}
                              </span>
                            )}
                          </td>
                          {canManage && (
                            <td className="py-2.5 px-4 text-right align-middle">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      dailySchedule: moveArrayItem(prev.dailySchedule, idx, -1),
                                    }))
                                  }
                                  className="min-h-[32px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 disabled:opacity-30"
                                  title="Naikkan"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === draft.dailySchedule.length - 1}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      dailySchedule: moveArrayItem(prev.dailySchedule, idx, 1),
                                    }))
                                  }
                                  className="min-h-[32px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 disabled:opacity-30"
                                  title="Turunkan"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingScheduleSlotId(slot.id)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-xs font-bold text-slate-700"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={draft.dailySchedule.length <= 1}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      dailySchedule: prev.dailySchedule.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="min-h-[32px] p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 disabled:opacity-30"
                                  title="Hapus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 1 Baris "+ Tambah Jam" di bawah */}
          {canManage && (
            <form
              onSubmit={handleAddScheduleSlot}
              className="p-3.5 rounded-xl bg-[#E8FAF3]/60 border border-emerald-200 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    + Tambah Jam (Waktu)
                  </label>
                  <input
                    type="text"
                    value={newSlotWaktu}
                    onChange={(e) => setNewSlotWaktu(e.target.value)}
                    placeholder="15.30–16.00"
                    className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kegiatan</label>
                  <input
                    type="text"
                    value={newSlotKegiatan}
                    onChange={(e) => setNewSlotKegiatan(e.target.value)}
                    placeholder="Contoh: Kebersihan area kerja"
                    className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center h-11">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSlotCheckable}
                      onChange={(e) => setNewSlotCheckable(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded"
                    />
                    <span>Ceklis</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Jam</span>
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70">
                <span className="text-xs font-semibold text-slate-600 mr-1">Kelompok Tujuan:</span>
                <button
                  type="button"
                  onClick={() => setNewSlotGroups([])}
                  className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border text-xs font-bold ${
                    newSlotGroups.length === 0
                      ? 'bg-[#0E2228] border-[#0E2228] text-[#1DF27A]'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Semua Kelompok
                </button>
                {availableGroupNames.map((gName) => {
                  const active = newSlotGroups.includes(gName);
                  return (
                    <button
                      key={`new-slot-grp-${gName}`}
                      type="button"
                      onClick={() =>
                        setNewSlotGroups((prev) =>
                          prev.includes(gName)
                            ? prev.filter((x) => x !== gName)
                            : [...prev, gName]
                        )
                      }
                      className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border text-xs font-bold ${
                        active
                          ? 'bg-emerald-600 border-emerald-700 text-white'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {active ? '✓ ' : ''}
                      {gName}
                    </button>
                  );
                })}
              </div>
            </form>
          )}
        </div>
      )}

      {/* ================= MODAL: REALISASI TARGET HASIL LPJ PER SANTRI ================= */}
      {targetModalStudent && targetModalPlacement && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setTargetModalStudentId(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto bg-white border border-emerald-200 rounded-3xl p-4 sm:p-6 space-y-4 shadow-2xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-700 uppercase">
                  Realisasi Target Hasil Divisi (LPJ)
                </div>
                <h3 className="font-display font-bold text-base sm:text-xl text-slate-900 mt-0.5 truncate">
                  {targetModalStudent.nama}
                </h3>
                <div className="text-xs text-slate-500">
                  {targetModalStudent.nisnMda} · {targetModalStudent.kelas}
                  {targetModalPlacement.teamName ? ` · ${targetModalPlacement.teamName}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTargetModalStudentId(null)}
                className="min-w-[40px] min-h-[40px] p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {targetModalPlacement.divisionIds.length === 0 &&
              (targetModalGroupConfig?.divisionIds?.length || 0) > 0 && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  Menampilkan divisi sesuai penempatan kelompok{' '}
                  <strong>{targetModalStudent.kelas}</strong>.
                </div>
              )}

            {targetModalPlacement.divisionIds.length === 0 &&
              (!targetModalGroupConfig || targetModalGroupConfig.divisionIds.length === 0) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Santri maupun kelompoknya belum dipilih divisinya, sehingga seluruh divisi PKL ditampilkan. Pilih divisi santri atau kelompok di menu penempatan agar target LPJ lebih terfokus.
                </div>
              )}

            <div className="space-y-4">
              {targetModalDivisions.map((div) => (
                <div
                  key={`modal-tgt-div-${div.id}`}
                  className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="font-bold text-sm text-slate-900 flex items-center justify-between gap-2">
                    <span>{div.nama}</span>
                    <span className="text-xs font-semibold text-emerald-800">
                      {div.targetHasil.length} Target Hasil
                    </span>
                  </div>

                  {div.jadwalMateri.length > 0 && (
                    <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="text-xs font-bold text-slate-700 flex items-center justify-between gap-2">
                        <span>Progres Jadwal Pembelajaran / Materi (Opsional — LPJ)</span>
                        <span className="text-[11px] font-semibold text-emerald-700">
                          {(targetModalPlacement.completedJadwalIds || []).filter((id) =>
                            div.jadwalMateri.some((jm) => jm.id === id)
                          ).length}{' '}
                          / {div.jadwalMateri.length} tahap diceklis
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {div.jadwalMateri.map((jm) => {
                          const checked = (targetModalPlacement.completedJadwalIds || []).includes(
                            jm.id
                          );
                          return (
                            <label
                              key={`modal-jm-${jm.id}`}
                              className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#E8FAF3] border-emerald-300 text-emerald-950'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canManagePlacements}
                                checked={checked}
                                onChange={(e) => {
                                  const isChecked = e.target.checked;
                                  updateDraftPlacement(targetModalStudent.id, (cur) => {
                                    const prevIds = Array.isArray(cur.completedJadwalIds)
                                      ? cur.completedJadwalIds
                                      : [];
                                    const nextIds = isChecked
                                      ? Array.from(new Set([...prevIds, jm.id]))
                                      : prevIds.filter((id) => id !== jm.id);
                                    return {
                                      ...cur,
                                      completedJadwalIds: nextIds,
                                    };
                                  });
                                }}
                                className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0"
                              />
                              <span className="min-w-0 leading-snug break-words">
                                <strong className="text-emerald-900">{jm.periode}: </strong>
                                {jm.materi}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Catatan / Kesimpulan Pembimbing atau Pengawas (Divisi Ini — Cetak PDF LPJ)
                    </label>
                    <textarea
                      rows={2}
                      disabled={!canManagePlacements}
                      value={targetModalPlacement.divisionNotes?.[div.id] || ''}
                      onChange={(e) =>
                        updateDraftPlacement(targetModalStudent.id, (cur) => ({
                          ...cur,
                          divisionNotes: {
                            ...(cur.divisionNotes || {}),
                            [div.id]: e.target.value,
                          },
                        }))
                      }
                      placeholder="Tulis catatan evaluasi, capaian, atau kesimpulan pembimbing untuk divisi ini..."
                      className="w-full px-3 py-2 text-base sm:text-sm leading-relaxed bg-slate-50 border border-slate-200 rounded-lg resize-y"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {div.targetHasil.map((targetLabel, tIdx) => {
                      const tKey = getInternTargetKey(div.id, tIdx);
                      const curReal = targetModalPlacement.targetRealizations?.[tKey] || {
                        status: 'belum' as InternTargetStatus,
                        realisasi: '',
                        catatanPembimbing: '',
                      };

                      return (
                        <div
                          key={tKey}
                          className="p-3 rounded-xl bg-white border border-slate-200 space-y-2"
                        >
                          <div className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                            {tIdx + 1}. {targetLabel}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-3">
                              <select
                                disabled={!canManagePlacements}
                                value={curReal.status}
                                onChange={(e) => {
                                  const nextStatus = e.target.value as InternTargetStatus;
                                  updateDraftPlacement(targetModalStudent.id, (cur) => ({
                                    ...cur,
                                    targetRealizations: {
                                      ...(cur.targetRealizations || {}),
                                      [tKey]: { ...curReal, status: nextStatus },
                                    },
                                  }));
                                }}
                                className="w-full h-10 px-2.5 py-1.5 text-base sm:text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg"
                              >
                                <option value="belum">Belum Tercapai</option>
                                <option value="proses">Dalam Proses</option>
                                <option value="tercapai">✓ Tercapai</option>
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                disabled={!canManagePlacements}
                                value={curReal.realisasi || ''}
                                onChange={(e) =>
                                  updateDraftPlacement(targetModalStudent.id, (cur) => ({
                                    ...cur,
                                    targetRealizations: {
                                      ...(cur.targetRealizations || {}),
                                      [tKey]: { ...curReal, realisasi: e.target.value },
                                    },
                                  }))
                                }
                                placeholder="Realisasi (mis: 24 video)"
                                className="w-full h-10 px-2.5 py-1.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div className="sm:col-span-5">
                              <input
                                type="text"
                                disabled={!canManagePlacements}
                                value={curReal.catatanPembimbing || ''}
                                onChange={(e) =>
                                  updateDraftPlacement(targetModalStudent.id, (cur) => ({
                                    ...cur,
                                    targetRealizations: {
                                      ...(cur.targetRealizations || {}),
                                      [tKey]: { ...curReal, catatanPembimbing: e.target.value },
                                    },
                                  }))
                                }
                                placeholder="Catatan pembimbing..."
                                className="w-full h-10 px-2.5 py-1.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTargetModalStudentId(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold"
              >
                Tutup
              </button>
              {canManagePlacements && (
                <button
                  type="button"
                  disabled={saving || isBusy}
                  onClick={async () => {
                    await handleSavePlacementsOnly();
                    setTargetModalStudentId(null);
                  }}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0E2228] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-[#1DF27A]" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Realisasi Target LPJ'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
