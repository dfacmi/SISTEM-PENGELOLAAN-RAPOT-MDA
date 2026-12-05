import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Loader2,
  PenTool,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  processSignatureCanvasToDataUrl,
  processSignatureImageToDataUrl,
} from '../utils/imageHelper';
import { EnhancedSignatureImage } from './EnhancedSignatureImage';

interface DigitalSignatureFieldProps {
  title: string;
  subtitle?: string;
  value?: string | null;
  saving?: boolean;
  disabled?: boolean;
  maxChars?: number;
  compact?: boolean;
  onSaveSignature: (dataUrl: string) => Promise<boolean> | boolean;
}

export const DigitalSignatureField: React.FC<DigitalSignatureFieldProps> = ({
  title,
  subtitle,
  value,
  saving = false,
  disabled = false,
  maxChars = 8000,
  compact = false,
  onSaveSignature,
}) => {
  const cleanValue = String(value || '').trim();
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [isEditingPad, setIsEditingPad] = useState<boolean>(() => !cleanValue);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!cleanValue) {
      setIsEditingPad(true);
    }
  }, [cleanValue]);

  const initCanvasResolution = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.round(rect.width || 460));
    const cssH = compact ? 140 : 172;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.8;
      }
      setHasStrokes(false);
    }
  };

  useEffect(() => {
    if (isEditingPad && mode === 'draw') {
      const id = window.requestAnimationFrame(() => initCanvasResolution());
      return () => window.cancelAnimationFrame(id);
    }
  }, [isEditingPad, mode, compact]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || saving || processing) return;
    e.preventDefault();
    initCanvasResolution();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
    ctx.stroke();
    setHasStrokes(true);
    setErrorMsg(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;
    e.preventDefault();

    const pt = getCanvasPoint(e);
    const midX = (lastPointRef.current.x + pt.x) / 2;
    const midY = (lastPointRef.current.y + pt.y) / 2;
    ctx.quadraticCurveTo(lastPointRef.current.x, lastPointRef.current.y, midX, midY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    lastPointRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx && lastPointRef.current) {
      const pt = getCanvasPoint(e);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
    isDrawingRef.current = false;
    lastPointRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    setHasStrokes(false);
    setErrorMsg(null);
  };

  const handleSaveCanvasDrawing = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) {
      setErrorMsg('Silakan gambar tanda tangan di area kanvas terlebih dahulu.');
      return;
    }
    setProcessing(true);
    setErrorMsg(null);
    try {
      const { dataUrl, hasInk } = processSignatureCanvasToDataUrl(canvas, 260, maxChars);
      if (!hasInk || !dataUrl) {
        setErrorMsg('Tanda tangan masih kosong. Goreskan tanda tangan dengan jelas.');
        return;
      }
      const ok = await onSaveSignature(dataUrl);
      if (ok) {
        setIsEditingPad(false);
        setHasStrokes(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan goresan tanda tangan.');
    } finally {
      setProcessing(false);
    }
  };

  const handleUploadSignatureFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const { dataUrl } = await processSignatureImageToDataUrl(file, 260, maxChars);
      if (!dataUrl) {
        setErrorMsg('Gambar tanda tangan tidak valid atau gagal diproses.');
        return;
      }
      const ok = await onSaveSignature(dataUrl);
      if (ok) {
        setIsEditingPad(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses file gambar tanda tangan.');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteSignature = async () => {
    setProcessing(true);
    setErrorMsg(null);
    try {
      const ok = await onSaveSignature('');
      if (ok) {
        setIsEditingPad(true);
        setHasStrokes(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus tanda tangan.');
    } finally {
      setProcessing(false);
    }
  };

  const isWorking = saving || processing;

  return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold text-slate-900">{title}</div>
          {subtitle && (
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
          )}
        </div>
        {cleanValue && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled || isWorking}
              onClick={() => setIsEditingPad((prev) => !prev)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 text-xs font-bold text-slate-800 whitespace-nowrap disabled:opacity-50"
            >
              {isEditingPad ? 'Tutup Editor' : 'Ganti TTD'}
            </button>
            {!disabled && (
              <button
                type="button"
                disabled={isWorking}
                onClick={() => void handleDeleteSignature()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Preview Tersimpan */}
      {cleanValue && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="h-20 w-full sm:w-56 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-2 overflow-hidden">
            <EnhancedSignatureImage
              src={cleanValue}
              alt={title}
              mode="signature"
              maxWidth={260}
              className="max-h-16 max-w-full w-auto h-auto object-contain"
            />
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            <div className="font-bold text-emerald-800">
              Tanda tangan tersimpan di Google Sheets
            </div>
            <div className="tabular-nums text-slate-500">
              Ukuran terkompresi: {cleanValue.length.toLocaleString('id-ID')} /{' '}
              {maxChars.toLocaleString('id-ID')} karakter (WebP transparan)
            </div>
          </div>
        </div>
      )}

      {/* Editor Canvas / Upload */}
      {isEditingPad && !disabled && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl max-w-md">
            <button
              type="button"
              onClick={() => {
                setMode('draw');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'draw'
                  ? 'bg-[#0E2228] text-[#1DF27A]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 shrink-0" />
              <span>Gambar di Layar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'upload'
                  ? 'bg-[#0E2228] text-[#1DF27A]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Unggah Gambar</span>
            </button>
          </div>

          {mode === 'draw' ? (
            <div className="space-y-2.5">
              <div className="relative rounded-xl border-2 border-dashed border-emerald-300 bg-white overflow-hidden">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`w-full block cursor-crosshair select-none touch-none ${
                    compact ? 'h-[140px]' : 'h-[172px]'
                  }`}
                  style={{ touchAction: 'none' }}
                />
                {!hasStrokes && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 px-4 text-center">
                    Goreskan tanda tangan di sini menggunakan jari atau mouse
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isWorking}
                  onClick={handleClearCanvas}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Bersihkan Kanvas</span>
                </button>
                <button
                  type="button"
                  disabled={isWorking || !hasStrokes}
                  onClick={() => void handleSaveCanvasDrawing()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  {isWorking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyimpan TTD...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Simpan Tanda Tangan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUploadSignatureFile(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isWorking}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[112px] rounded-xl border-2 border-dashed border-emerald-300 bg-[#f4faf7] hover:bg-[#E8FAF3] p-4 flex flex-col items-center justify-center gap-1.5 text-center transition-colors disabled:opacity-50"
              >
                {isWorking ? (
                  <>
                    <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
                    <span className="text-xs font-bold text-emerald-900">
                      Memangkas margin &amp; menyimpan tanda tangan...
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-emerald-700" />
                    <span className="text-xs sm:text-sm font-bold text-emerald-950">
                      Pilih Foto / Scan Tanda Tangan (PNG / JPG)
                    </span>
                    <span className="text-xs text-slate-500">
                      Margin putih otomatis dipangkas &amp; latar kertas dibersihkan otomatis
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}
    </div>
  );
};
