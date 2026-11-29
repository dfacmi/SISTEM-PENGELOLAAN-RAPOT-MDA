import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
} from 'lucide-react';
import { DEFAULT_INTERN_PROGRAM_CONFIG } from '../data/seedData';
import type {
  InternDailyScheduleSlot,
  InternDivision,
  InternProgramConfig,
} from '../types/mda';
import {
  cloneInternProgramConfig,
  sanitizeInternProgramConfig,
} from '../utils/internship';

interface InternProgramEditorPanelProps {
  programConfig: InternProgramConfig;
  canManage: boolean;
  isBusy?: boolean;
  onSaveProgramConfig: (programConfig: InternProgramConfig) => Promise<boolean> | boolean;
}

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
  canManage,
  isBusy = false,
  onSaveProgramConfig,
}) => {
  const [draft, setDraft] = useState<InternProgramConfig>(() =>
    cloneInternProgramConfig(programConfig)
  );
  const [expandedDivId, setExpandedDivId] = useState<string>(
    () => programConfig.divisions[0]?.id || ''
  );
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // New daily schedule slot inputs
  const [newSlotWaktu, setNewSlotWaktu] = useState('');
  const [newSlotKegiatan, setNewSlotKegiatan] = useState('');
  const [newSlotCheckable, setNewSlotCheckable] = useState(true);

  // Per-division quick-add inputs keyed by division id
  const [newSubbabDraft, setNewSubbabDraft] = useState<
    Record<string, { nama: string; tugasUtama: string }>
  >({});
  const [newJadwalDraft, setNewJadwalDraft] = useState<
    Record<string, { periode: string; materi: string }>
  >({});
  const [newTargetDraft, setNewTargetDraft] = useState<Record<string, string>>({});

  // New division form
  const [newDivName, setNewDivName] = useState('');
  const [newDivDays, setNewDivDays] = useState('14');
  const [newDivPeriod, setNewDivPeriod] = useState('');

  const configSignature = useMemo(() => JSON.stringify(programConfig), [programConfig]);

  useEffect(() => {
    const cloned = cloneInternProgramConfig(programConfig);
    setDraft(cloned);
    setExpandedDivId((prev) =>
      cloned.divisions.some((d) => d.id === prev) ? prev : cloned.divisions[0]?.id || ''
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configSignature]);

  const totalSubbabs = useMemo(
    () => draft.divisions.reduce((sum, d) => sum + d.subbabs.length, 0),
    [draft.divisions]
  );

  const handleResetStandard = () => {
    if (!canManage) return;
    const resetCfg = cloneInternProgramConfig(DEFAULT_INTERN_PROGRAM_CONFIG);
    setDraft(resetCfg);
    setExpandedDivId(resetCfg.divisions[0]?.id || '');
    setStatusNotice(
      'Template dikembalikan ke Standar PKL 60 Hari (9 jadwal harian, 3 divisi, 31 subbab). Klik "Simpan Program & Jadwal PKL" untuk menyimpan ke Google Sheets.'
    );
  };

  const handleSave = async () => {
    if (!canManage) return;
    setSaving(true);
    setStatusNotice(null);
    try {
      const sanitized = sanitizeInternProgramConfig(draft);
      setDraft(sanitized);
      const ok = await onSaveProgramConfig(sanitized);
      if (ok) {
        setStatusNotice('Program, jadwal kerja harian, divisi & subbab PKL berhasil disimpan.');
      }
    } finally {
      setSaving(false);
    }
  };

  const updateSlot = (idx: number, patch: Partial<InternDailyScheduleSlot>) => {
    setDraft((prev) => ({
      ...prev,
      dailySchedule: prev.dailySchedule.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || (!newSlotWaktu.trim() && !newSlotKegiatan.trim())) return;
    const id = `slot_${Date.now().toString(36)}`;
    setDraft((prev) => ({
      ...prev,
      dailySchedule: [
        ...prev.dailySchedule,
        {
          id,
          waktu: newSlotWaktu.trim(),
          kegiatan: newSlotKegiatan.trim(),
          checkable: newSlotCheckable,
        },
      ],
    }));
    setNewSlotWaktu('');
    setNewSlotKegiatan('');
    setNewSlotCheckable(true);
  };

  const updateDivision = (divId: string, updater: (div: InternDivision) => InternDivision) => {
    setDraft((prev) => ({
      ...prev,
      divisions: prev.divisions.map((d) => (d.id === divId ? updater(d) : d)),
    }));
  };

  const handleAddDivision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !newDivName.trim()) return;
    const durasiNum = Math.max(1, Math.min(365, Math.round(Number(newDivDays) || 14)));
    const newId = `div_${Date.now().toString(36)}`;
    const created: InternDivision = {
      id: newId,
      nama: newDivName.trim(),
      durasiHari: durasiNum,
      periodeLabel: newDivPeriod.trim() || `${durasiNum} Hari`,
      pembagianTim: '',
      catatanSop: '',
      subbabs: [],
      jadwalMateri: [],
      targetHasil: [],
    };
    setDraft((prev) => ({
      ...prev,
      divisions: [...prev.divisions, created],
    }));
    setExpandedDivId(newId);
    setNewDivName('');
    setNewDivDays('14');
    setNewDivPeriod('');
  };

  return (
    <div className="space-y-5">
      {/* Header & Top Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Kurikulum &amp; Standar Operasional PKL 60 Hari
            </div>
            <h2 className="font-display font-bold text-base sm:text-xl text-slate-900 mt-0.5">
              Program, Jadwal Harian, Divisi &amp; Subbab PKL
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
              Atur jadwal kerja harian, daftar divisi, subbab bagian tugas, jadwal materi mingguan/harian, dan target hasil PKL. Tersinkron otomatis ke akun santri &amp; Laporan PDF LPJ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={handleResetStandard}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset ke Standar PKL 60 Hari</span>
                </button>
                <button
                  type="button"
                  disabled={saving || isBusy}
                  onClick={() => void handleSave()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0E2228] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-[#1DF27A]" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Program & Jadwal PKL'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Summary Badges */}
        <div className="grid grid-cols-3 gap-2.5 text-center sm:text-left">
          <div className="p-3 rounded-xl bg-[#E8FAF3] border border-emerald-200">
            <div className="text-xs font-semibold text-emerald-800">Jadwal Harian</div>
            <div className="text-lg sm:text-xl font-extrabold text-emerald-950 tabular-nums mt-0.5">
              {draft.dailySchedule.length} Sesi
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-semibold text-slate-600">Total Divisi PKL</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {draft.divisions.length} Divisi
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-semibold text-slate-600">Total Subbab Tugas</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {totalSubbabs} Subbab
            </div>
          </div>
        </div>

        {!canManage && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Hanya Admin MDA yang dapat mengubah kurikulum program, jadwal harian, dan divisi PKL.
            </span>
          </div>
        )}

        {statusNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs sm:text-sm font-semibold text-emerald-900 leading-relaxed">
            {statusNotice}
          </div>
        )}
      </div>

      {/* SECTION 1: Jadwal Kerja Harian Santri */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8FAF3] border border-emerald-200 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900">
                1. Jadwal Kerja Harian Santri ({draft.dailySchedule.length} Slot)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Slot dengan tanda &ldquo;Ceklis Harian&rdquo; dapat dicentang santri di halaman Isi Hari Ini sebagai bukti kepatuhan jadwal kerja.
              </p>
            </div>
          </div>
        </div>

        {canManage && (
          <form
            onSubmit={handleAddSlot}
            className="p-3.5 rounded-xl bg-[#E8FAF3]/60 border border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Waktu</label>
              <input
                type="text"
                value={newSlotWaktu}
                onChange={(e) => setNewSlotWaktu(e.target.value)}
                placeholder="08.00–08.15"
                className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-slate-700 mb-1">Kegiatan Harian</label>
              <input
                type="text"
                value={newSlotKegiatan}
                onChange={(e) => setNewSlotKegiatan(e.target.value)}
                placeholder="Contoh: Apel dan briefing pagi"
                className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2 flex items-center h-11">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newSlotCheckable}
                  onChange={(e) => setNewSlotCheckable(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded"
                />
                <span>Ceklis Harian</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {draft.dailySchedule.map((slot, idx) => (
            <div
              key={slot.id}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
            >
              <div className="md:col-span-3">
                <input
                  type="text"
                  disabled={!canManage}
                  value={slot.waktu}
                  onChange={(e) => updateSlot(idx, { waktu: e.target.value })}
                  className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono font-bold bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                />
              </div>
              <div className="md:col-span-5">
                <input
                  type="text"
                  disabled={!canManage}
                  value={slot.kegiatan}
                  onChange={(e) => updateSlot(idx, { kegiatan: e.target.value })}
                  className="w-full h-11 px-3 py-2 text-base sm:text-sm font-semibold bg-white border border-slate-200 rounded-xl disabled:bg-slate-100"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => updateSlot(idx, { checkable: slot.checkable === false })}
                  className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 ${
                    slot.checkable !== false
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>{slot.checkable !== false ? 'Ceklis Aktif' : 'Info Saja'}</span>
                </button>
              </div>
              <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                {canManage && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          dailySchedule: moveArrayItem(prev.dailySchedule, idx, -1),
                        }))
                      }
                      className="min-w-[38px] min-h-[38px] p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                      title="Naikkan"
                    >
                      <ArrowUp className="w-4 h-4" />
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
                      className="min-w-[38px] min-h-[38px] p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                      title="Turunkan"
                    >
                      <ArrowDown className="w-4 h-4" />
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
                      className="min-w-[38px] min-h-[38px] p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-35 inline-flex items-center justify-center"
                      title="Hapus Slot"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: Divisi PKL, Subbab Tugas, Jadwal Pembelajaran & Target Hasil */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8FAF3] border border-emerald-200 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900">
                2. Divisi PKL, Subbab Bagian Tugas, Jadwal Pembelajaran &amp; Target Hasil
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Ketuk kartu divisi untuk membuka &amp; mengedit subbab tugas, jadwal mingguan/harian, pembagian tim, SOP, dan target hasil PKL.
              </p>
            </div>
          </div>
        </div>

        {canManage && (
          <form
            onSubmit={handleAddDivision}
            className="p-3.5 rounded-xl bg-[#E8FAF3]/60 border border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tambah Divisi Baru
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
              <label className="block text-xs font-bold text-slate-700 mb-1">Durasi (Hari)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={newDivDays}
                onChange={(e) => setNewDivDays(e.target.value)}
                className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1">Label Periode</label>
              <input
                type="text"
                value={newDivPeriod}
                onChange={(e) => setNewDivPeriod(e.target.value)}
                placeholder="Contoh: Bulan 2 Minggu 3–4"
                className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Divisi</span>
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {draft.divisions.map((div, dIdx) => {
            const isExpanded = expandedDivId === div.id;
            const subDraft = newSubbabDraft[div.id] || { nama: '', tugasUtama: '' };
            const jdlDraft = newJadwalDraft[div.id] || { periode: '', materi: '' };
            const tgtDraft = newTargetDraft[div.id] || '';

            return (
              <div
                key={div.id}
                className="border border-slate-200 rounded-2xl overflow-hidden bg-white"
              >
                {/* Division Accordion Header */}
                <div className="p-3.5 sm:p-4 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedDivId(isExpanded ? '' : div.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span className="px-2.5 py-1 rounded-lg bg-[#0E2228] text-[#1DF27A] text-xs font-bold shrink-0 tabular-nums">
                      Divisi {dIdx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm sm:text-base text-slate-900 truncate">
                        {div.nama || 'Divisi Tanpa Nama'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2">
                        <span>{div.durasiHari} Hari</span>
                        {div.periodeLabel && <span>· {div.periodeLabel}</span>}
                        <span>· {div.subbabs.length} Subbab</span>
                        <span>· {div.targetHasil.length} Target</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          disabled={dIdx === 0}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              divisions: moveArrayItem(prev.divisions, dIdx, -1),
                            }))
                          }
                          className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                          title="Naikkan Divisi"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={dIdx === draft.divisions.length - 1}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              divisions: moveArrayItem(prev.divisions, dIdx, 1),
                            }))
                          }
                          className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                          title="Turunkan Divisi"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={draft.divisions.length <= 1}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              divisions: prev.divisions.filter((d) => d.id !== div.id),
                            }))
                          }
                          className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-35 inline-flex items-center justify-center"
                          title="Hapus Divisi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedDivId(isExpanded ? '' : div.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>Tutup</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>Edit Detail</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-4 sm:p-5 space-y-5">
                    {/* Metadata Divisi */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nama Divisi
                        </label>
                        <input
                          type="text"
                          disabled={!canManage}
                          value={div.nama}
                          onChange={(e) =>
                            updateDivision(div.id, (d) => ({ ...d, nama: e.target.value }))
                          }
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm font-bold bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-75"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Durasi (Hari)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          disabled={!canManage}
                          value={div.durasiHari}
                          onChange={(e) =>
                            updateDivision(div.id, (d) => ({
                              ...d,
                              durasiHari: Math.max(1, Math.min(365, Number(e.target.value) || 14)),
                            }))
                          }
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-75"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Label Periode
                        </label>
                        <input
                          type="text"
                          disabled={!canManage}
                          value={div.periodeLabel}
                          onChange={(e) =>
                            updateDivision(div.id, (d) => ({
                              ...d,
                              periodeLabel: e.target.value,
                            }))
                          }
                          placeholder="Bulan 1 / Bulan 2 Minggu 1–2"
                          className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-75"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Pembagian Tim (Opsional)
                        </label>
                        <textarea
                          rows={2}
                          disabled={!canManage}
                          value={div.pembagianTim || ''}
                          onChange={(e) =>
                            updateDivision(div.id, (d) => ({
                              ...d,
                              pembagianTim: e.target.value,
                            }))
                          }
                          placeholder="Contoh: Tim A (Riset & Copywriting), Tim B (Talent & Foto)..."
                          className="w-full px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl leading-relaxed disabled:opacity-75"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Catatan SOP / K3 (Opsional)
                        </label>
                        <textarea
                          rows={2}
                          disabled={!canManage}
                          value={div.catatanSop || ''}
                          onChange={(e) =>
                            updateDivision(div.id, (d) => ({
                              ...d,
                              catatanSop: e.target.value,
                            }))
                          }
                          placeholder="Contoh: Penekanan kedisiplinan alat, SOP keamanan kerja..."
                          className="w-full px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl leading-relaxed disabled:opacity-75"
                        />
                      </div>
                    </div>

                    {/* A. Subbab / Bagian Tugas */}
                    <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200 bg-[#E8FAF3]/40 space-y-3">
                      <div className="text-xs sm:text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                        <BookOpenCheck className="w-4 h-4 text-emerald-700" />
                        <span>Subbab / Bagian Tugas ({div.subbabs.length} Subbab)</span>
                      </div>

                      {canManage && (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              value={subDraft.nama}
                              onChange={(e) =>
                                setNewSubbabDraft((prev) => ({
                                  ...prev,
                                  [div.id]: { ...subDraft, nama: e.target.value },
                                }))
                              }
                              placeholder="Nama Subbab (misal: Copywriting)"
                              className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div className="sm:col-span-6">
                            <input
                              type="text"
                              value={subDraft.tugasUtama}
                              onChange={(e) =>
                                setNewSubbabDraft((prev) => ({
                                  ...prev,
                                  [div.id]: { ...subDraft, tugasUtama: e.target.value },
                                }))
                              }
                              placeholder="Tugas utama subbab..."
                              className="w-full h-11 px-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-xl"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!subDraft.nama.trim()) return;
                                const sid = `sub_${Date.now().toString(36)}_${div.subbabs.length + 1}`;
                                updateDivision(div.id, (d) => ({
                                  ...d,
                                  subbabs: [
                                    ...d.subbabs,
                                    {
                                      id: sid,
                                      nama: subDraft.nama.trim(),
                                      tugasUtama: subDraft.tugasUtama.trim(),
                                    },
                                  ],
                                }));
                                setNewSubbabDraft((prev) => ({
                                  ...prev,
                                  [div.id]: { nama: '', tugasUtama: '' },
                                }));
                              }}
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Subbab</span>
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        {div.subbabs.map((sb, sIdx) => (
                          <div
                            key={sb.id}
                            className="p-2.5 rounded-xl bg-white border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                          >
                            <div className="md:col-span-4 flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-400 w-5 text-center tabular-nums shrink-0">
                                {sIdx + 1}.
                              </span>
                              <input
                                type="text"
                                disabled={!canManage}
                                value={sb.nama}
                                onChange={(e) =>
                                  updateDivision(div.id, (d) => ({
                                    ...d,
                                    subbabs: d.subbabs.map((item, i) =>
                                      i === sIdx ? { ...item, nama: e.target.value } : item
                                    ),
                                  }))
                                }
                                className="w-full h-10 px-3 py-1.5 text-base sm:text-sm font-semibold bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-75"
                              />
                            </div>
                            <div className="md:col-span-6">
                              <input
                                type="text"
                                disabled={!canManage}
                                value={sb.tugasUtama}
                                onChange={(e) =>
                                  updateDivision(div.id, (d) => ({
                                    ...d,
                                    subbabs: d.subbabs.map((item, i) =>
                                      i === sIdx ? { ...item, tugasUtama: e.target.value } : item
                                    ),
                                  }))
                                }
                                placeholder="Tugas utama..."
                                className="w-full h-10 px-3 py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-75"
                              />
                            </div>
                            <div className="md:col-span-2 flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    disabled={sIdx === 0}
                                    onClick={() =>
                                      updateDivision(div.id, (d) => ({
                                        ...d,
                                        subbabs: moveArrayItem(d.subbabs, sIdx, -1),
                                      }))
                                    }
                                    className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={sIdx === div.subbabs.length - 1}
                                    onClick={() =>
                                      updateDivision(div.id, (d) => ({
                                        ...d,
                                        subbabs: moveArrayItem(d.subbabs, sIdx, 1),
                                      }))
                                    }
                                    className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDivision(div.id, (d) => ({
                                        ...d,
                                        subbabs: d.subbabs.filter((_, i) => i !== sIdx),
                                      }))
                                    }
                                    className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 inline-flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* B. Jadwal Pembelajaran / Materi & C. Target Hasil */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Jadwal Pembelajaran */}
                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-emerald-700" />
                          <span>Jadwal Pembelajaran / Materi ({div.jadwalMateri.length})</span>
                        </div>

                        {canManage && (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                value={jdlDraft.periode}
                                onChange={(e) =>
                                  setNewJadwalDraft((prev) => ({
                                    ...prev,
                                    [div.id]: { ...jdlDraft, periode: e.target.value },
                                  }))
                                }
                                placeholder="Minggu 1 / Hari 1-3"
                                className="w-full h-10 px-2.5 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div className="sm:col-span-6">
                              <input
                                type="text"
                                value={jdlDraft.materi}
                                onChange={(e) =>
                                  setNewJadwalDraft((prev) => ({
                                    ...prev,
                                    [div.id]: { ...jdlDraft, materi: e.target.value },
                                  }))
                                }
                                placeholder="Materi pembelajaran..."
                                className="w-full h-10 px-2.5 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!jdlDraft.periode.trim() && !jdlDraft.materi.trim()) return;
                                  updateDivision(div.id, (d) => ({
                                    ...d,
                                    jadwalMateri: [
                                      ...d.jadwalMateri,
                                      {
                                        id: `jdl_${Date.now().toString(36)}`,
                                        periode: jdlDraft.periode.trim(),
                                        materi: jdlDraft.materi.trim(),
                                      },
                                    ],
                                  }));
                                  setNewJadwalDraft((prev) => ({
                                    ...prev,
                                    [div.id]: { periode: '', materi: '' },
                                  }));
                                }}
                                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          {div.jadwalMateri.map((jm, jIdx) => (
                            <div
                              key={jm.id}
                              className="p-2 rounded-lg bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center"
                            >
                              <div className="sm:col-span-4">
                                <input
                                  type="text"
                                  disabled={!canManage}
                                  value={jm.periode}
                                  onChange={(e) =>
                                    updateDivision(div.id, (d) => ({
                                      ...d,
                                      jadwalMateri: d.jadwalMateri.map((item, i) =>
                                        i === jIdx ? { ...item, periode: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  className="w-full h-9 px-2.5 text-base sm:text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg"
                                />
                              </div>
                              <div className="sm:col-span-6">
                                <input
                                  type="text"
                                  disabled={!canManage}
                                  value={jm.materi}
                                  onChange={(e) =>
                                    updateDivision(div.id, (d) => ({
                                      ...d,
                                      jadwalMateri: d.jadwalMateri.map((item, i) =>
                                        i === jIdx ? { ...item, materi: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  className="w-full h-9 px-2.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg"
                                />
                              </div>
                              <div className="sm:col-span-2 flex justify-end gap-1">
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDivision(div.id, (d) => ({
                                        ...d,
                                        jadwalMateri: d.jadwalMateri.filter((_, i) => i !== jIdx),
                                      }))
                                    }
                                    className="min-w-[32px] min-h-[32px] p-1 rounded border border-rose-200 bg-rose-50 text-rose-700 inline-flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Target Hasil */}
                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Target className="w-4 h-4 text-emerald-700" />
                          <span>Target Hasil PKL ({div.targetHasil.length})</span>
                        </div>

                        {canManage && (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={tgtDraft}
                              onChange={(e) =>
                                setNewTargetDraft((prev) => ({
                                  ...prev,
                                  [div.id]: e.target.value,
                                }))
                              }
                              placeholder="Contoh: Minimal 20-30 video pendek..."
                              className="flex-1 min-w-0 h-10 px-3 py-1.5 text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!tgtDraft.trim()) return;
                                updateDivision(div.id, (d) => ({
                                  ...d,
                                  targetHasil: [...d.targetHasil, tgtDraft.trim()],
                                }));
                                setNewTargetDraft((prev) => ({ ...prev, [div.id]: '' }));
                              }}
                              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Tambah</span>
                            </button>
                          </div>
                        )}

                        <div className="space-y-2">
                          {div.targetHasil.map((targetText, tIdx) => (
                            <div
                              key={`${div.id}-tgt-${tIdx}`}
                              className="p-2 rounded-lg bg-white border border-slate-200 flex items-center gap-2"
                            >
                              <span className="text-xs font-bold text-emerald-700 tabular-nums shrink-0">
                                {tIdx + 1}.
                              </span>
                              <input
                                type="text"
                                disabled={!canManage}
                                value={targetText}
                                onChange={(e) =>
                                  updateDivision(div.id, (d) => ({
                                    ...d,
                                    targetHasil: d.targetHasil.map((item, i) =>
                                      i === tIdx ? e.target.value : item
                                    ),
                                  }))
                                }
                                className="flex-1 min-w-0 h-9 px-2.5 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-lg"
                              />
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDivision(div.id, (d) => ({
                                      ...d,
                                      targetHasil: d.targetHasil.filter((_, i) => i !== tIdx),
                                    }))
                                  }
                                  className="min-w-[32px] min-h-[32px] p-1 rounded border border-rose-200 bg-rose-50 text-rose-700 inline-flex items-center justify-center shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
