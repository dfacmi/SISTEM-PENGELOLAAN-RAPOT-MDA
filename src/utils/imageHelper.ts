export async function compressImageToDataUrl(
  file: File,
  maxSize = 480,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        const preserveAlpha =
          file.type === 'image/png' ||
          file.type === 'image/webp' ||
          file.type === 'image/svg+xml';
        if (!preserveAlpha) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        let out = preserveAlpha
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', quality);

        // Keep fallback data URLs safely below Google Sheets' 50k cell character limit
        if (out.length > 42000) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-over';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
          out = canvas.toDataURL('image/jpeg', Math.min(quality, 0.72));
        }
        resolve(out);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an existing data:image/... URL until it fits safely under Google Sheets' 50,000-char cell limit.
 */
export async function shrinkDataUrlForSheet(
  dataUrl: string,
  maxChars = 42000
): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length <= maxChars) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve('');
    img.onload = () => {
      const sizes = [320, 220, 150, 100];
      const qualities = [0.72, 0.55, 0.4];
      const isPng = dataUrl.startsWith('data:image/png');

      for (const maxDim of sizes) {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        if (isPng) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const pngOut = canvas.toDataURL('image/png');
          if (pngOut.length <= maxChars) {
            resolve(pngOut);
            return;
          }
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        for (const q of qualities) {
          const jpgOut = canvas.toDataURL('image/jpeg', q);
          if (jpgOut.length <= maxChars) {
            resolve(jpgOut);
            return;
          }
        }
      }

      resolve('');
    };
    img.src = dataUrl;
  });
}

/**
 * Processes an uploaded logo image:
 * - Preserves transparency (PNG) so dark text or icons never sit on a black JPEG box
 * - Auto-trims empty transparent padding around the logo so it sits centered & snug
 */
export async function processLogoImageToDataUrl(
  file: File,
  maxSize = 360
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file logo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format logo tidak didukung.'));
      img.onload = () => {
        const srcW = Math.max(1, img.width);
        const srcH = Math.max(1, img.height);
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = srcW;
        srcCanvas.height = srcH;
        const srcCtx = srcCanvas.getContext('2d');
        if (!srcCtx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        srcCtx.drawImage(img, 0, 0, srcW, srcH);

        // Find tight bounding box around non-transparent pixels
        let minX = srcW;
        let minY = srcH;
        let maxX = 0;
        let maxY = 0;
        let hasOpaque = false;

        try {
          const pixels = srcCtx.getImageData(0, 0, srcW, srcH).data;
          for (let y = 0; y < srcH; y++) {
            for (let x = 0; x < srcW; x++) {
              const alpha = pixels[(y * srcW + x) * 4 + 3];
              if (alpha > 12) {
                hasOpaque = true;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
        } catch {
          hasOpaque = false;
        }

        const cropX = hasOpaque ? minX : 0;
        const cropY = hasOpaque ? minY : 0;
        const cropW = hasOpaque ? Math.max(1, maxX - minX + 1) : srcW;
        const cropH = hasOpaque ? Math.max(1, maxY - minY + 1) : srcH;

        const targetDims = [maxSize, 240, 180, 130];
        let finalOut = '';
        for (const dim of targetDims) {
          const scale = Math.min(1, dim / Math.max(cropW, cropH));
          const outW = Math.max(1, Math.round(cropW * scale));
          const outH = Math.max(1, Math.round(cropH * scale));

          const outCanvas = document.createElement('canvas');
          outCanvas.width = outW;
          outCanvas.height = outH;
          const outCtx = outCanvas.getContext('2d');
          if (!outCtx) continue;
          outCtx.drawImage(
            srcCanvas,
            cropX,
            cropY,
            cropW,
            cropH,
            0,
            0,
            outW,
            outH
          );
          finalOut = outCanvas.toDataURL('image/png');
          if (finalOut.length <= 42000) {
            break;
          }
        }
        resolve(finalOut);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!dataUrl.startsWith('data:')) return null;
  try {
    const comma = dataUrl.indexOf(',');
    const mime = dataUrl.slice(5, comma).split(';')[0] || 'image/png';
    const bin = atob(dataUrl.slice(comma + 1));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch {
    return null;
  }
}

function drawBoundedWorkingCanvas(
  img: HTMLImageElement,
  maxWorkingDim = 1100
): HTMLCanvasElement | null {
  const natW = Math.max(1, img.naturalWidth || img.width);
  const natH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, maxWorkingDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

const SIGNATURE_MAX_SHEET_CHARS = 12000;
const STAMP_MAX_SHEET_CHARS = 12000;

function encodeTransparentCanvasUnderLimit(
  srcCanvas: HTMLCanvasElement,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
  options: {
    widthSteps: number[];
    qualitySteps: number[];
    maxChars: number;
  }
): string {
  const supportsWebp = detectWebpEncoderSupport();
  const widthSteps = Array.from(
    new Set(options.widthSteps.map((w) => Math.max(80, Math.round(w))))
  ).sort((a, b) => b - a);
  const mimeOrder = supportsWebp ? (['image/webp', 'image/png'] as const) : (['image/png'] as const);

  let smallestOut = '';

  for (const mime of mimeOrder) {
    for (const dim of widthSteps) {
      const scale = Math.min(1, dim / Math.max(cropW, cropH));
      const outW = Math.max(1, Math.round(cropW * scale));
      const outH = Math.max(1, Math.round(cropH * scale));
      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) continue;
      outCtx.clearRect(0, 0, outW, outH);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

      if (mime === 'image/webp') {
        for (const q of options.qualitySteps) {
          const candidate = outCanvas.toDataURL('image/webp', q);
          if (!candidate.startsWith('data:image/webp')) continue;
          if (!smallestOut || candidate.length < smallestOut.length) {
            smallestOut = candidate;
          }
          if (candidate.length <= options.maxChars) {
            outCanvas.width = 0;
            outCanvas.height = 0;
            return candidate;
          }
        }
      } else {
        const pngCandidate = outCanvas.toDataURL('image/png');
        if (!smallestOut || pngCandidate.length < smallestOut.length) {
          smallestOut = pngCandidate;
        }
        if (pngCandidate.length <= options.maxChars) {
          outCanvas.width = 0;
          outCanvas.height = 0;
          return pngCandidate;
        }
      }

      outCanvas.width = 0;
      outCanvas.height = 0;
    }
  }

  return smallestOut;
}

function cropAndCleanSignatureImage(
  img: HTMLImageElement,
  maxWidth = 280,
  maxChars = SIGNATURE_MAX_SHEET_CHARS
): { dataUrl: string; blob: Blob | null } {
  const srcCanvas = drawBoundedWorkingCanvas(img, 960);
  if (!srcCanvas) return { dataUrl: '', blob: null };
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return { dataUrl: '', blob: null };

  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;
  let hasInk = false;

  try {
    const imgData = srcCtx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;
    const totalPixels = srcW * srcH;

    // Detect background paper brightness from border/neutral pixels
    let transparentPixels = 0;
    let neutralSum = 0;
    let neutralCount = 0;
    const step = Math.max(1, Math.floor(totalPixels / 6000));
    for (let p = 0; p < totalPixels; p += step) {
      const idx = p * 4;
      const a = data[idx + 3];
      if (a <= 20) {
        transparentPixels++;
        continue;
      }
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (chroma < 30 && luma > 165) {
        neutralSum += luma;
        neutralCount++;
      }
    }

    const hasTransparentBg = transparentPixels > Math.max(10, (totalPixels / step) * 0.12);
    const estimatedPaperLuma =
      !hasTransparentBg && neutralCount > 20
        ? Math.max(195, Math.min(248, neutralSum / neutralCount))
        : 234;

    const cutoffClear = estimatedPaperLuma - 10;
    const cutoffFeather = estimatedPaperLuma - 30;

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const idx = (y * srcW + x) * 4;
        const a = data[idx + 3];
        if (a <= 15) {
          data[idx + 3] = 0;
          continue;
        }

        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        // Clear light paper or shadow background smoothly
        if (chroma < 32 && luma >= cutoffFeather) {
          if (luma >= cutoffClear) {
            data[idx + 3] = 0;
            continue;
          }
          const edgeAlpha = (cutoffClear - luma) / Math.max(1, cutoffClear - cutoffFeather);
          const nextA = clampByte(a * Math.pow(edgeAlpha, 0.8));
          if (nextA <= 22) {
            data[idx + 3] = 0;
            continue;
          }
          data[idx] = 18;
          data[idx + 1] = 28;
          data[idx + 2] = 42;
          data[idx + 3] = nextA;
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          continue;
        }

        // Enhance ink stroke darkness & opacity contrast
        if (chroma < 42) {
          const darkness = Math.max(
            0,
            Math.min(1, (estimatedPaperLuma - luma) / Math.max(50, estimatedPaperLuma - 28))
          );
          const boosted = Math.pow(darkness, 0.58);
          const inkShade = Math.round(10 + (1 - boosted) * 28);
          data[idx] = inkShade;
          data[idx + 1] = inkShade + 4;
          data[idx + 2] = inkShade + 12;
          data[idx + 3] = clampByte((a / 255) * Math.min(1, boosted * 1.42) * 255);
        } else {
          // Preserve colored pen ink (e.g. blue ballpoint) while deepening stroke contrast
          data[idx] = clampByte(r * 0.78);
          data[idx + 1] = clampByte(g * 0.78);
          data[idx + 2] = clampByte(b * 0.85);
          data[idx + 3] = clampByte(a * 1.25);
        }

        if (data[idx + 3] > 28) {
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (hasInk) {
      srcCtx.putImageData(imgData, 0, 0);
    }
  } catch {
    hasInk = false;
  }

  const pad = hasInk ? Math.max(3, Math.round(Math.max(maxX - minX, maxY - minY) * 0.03)) : 0;
  const cropX = hasInk ? Math.max(0, minX - pad) : 0;
  const cropY = hasInk ? Math.max(0, minY - pad) : 0;
  const cropW = hasInk ? Math.min(srcW - cropX, maxX - minX + 1 + pad * 2) : srcW;
  const cropH = hasInk ? Math.min(srcH - cropY, maxY - minY + 1 + pad * 2) : srcH;

  const targetMaxW = Math.min(280, Math.max(120, maxWidth));
  const finalOut = encodeTransparentCanvasUnderLimit(srcCanvas, cropX, cropY, cropW, cropH, {
    widthSteps: [targetMaxW, 240, 200, 160, 130],
    qualitySteps: [0.82, 0.72, 0.62, 0.5, 0.42],
    maxChars,
  });

  srcCanvas.width = 0;
  srcCanvas.height = 0;

  return { dataUrl: finalOut, blob: dataUrlToBlob(finalOut) };
}

function cropAndCleanStampImage(
  img: HTMLImageElement,
  maxWidth = 240,
  maxChars = STAMP_MAX_SHEET_CHARS
): { dataUrl: string; blob: Blob | null } {
  const srcCanvas = drawBoundedWorkingCanvas(img, 900);
  if (!srcCanvas) return { dataUrl: '', blob: null };
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return { dataUrl: '', blob: null };

  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;
  let hasInk = false;

  try {
    const imgData = srcCtx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const idx = (y * srcW + x) * 4;
        const a = data[idx + 3];
        if (a <= 15) {
          data[idx + 3] = 0;
          continue;
        }
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        // Remove white/off-white/light-gray paper background completely while keeping colored stamp ink intact
        if (chroma < 40 && luma > 180) {
          if (luma >= 212) {
            data[idx + 3] = 0;
            continue;
          }
          const edgeAlpha = (212 - luma) / 32;
          const nextA = clampByte(a * Math.pow(edgeAlpha, 0.9));
          if (nextA <= 22) {
            data[idx + 3] = 0;
            continue;
          }
          data[idx + 3] = nextA;
        } else {
          // Slightly boost stamp ink saturation & contrast so stamp stays vivid over signatures
          const boost = 1.18;
          const dr = clampByte((luma + (r - luma) * boost) * 0.92);
          const dg = clampByte((luma + (g - luma) * boost) * 0.92);
          const db = clampByte((luma + (b - luma) * boost) * 0.92);
          data[idx] = dr;
          data[idx + 1] = dg;
          data[idx + 2] = db;
          data[idx + 3] = clampByte(a * 1.15);
        }

        if (data[idx + 3] > 24) {
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (hasInk) {
      srcCtx.putImageData(imgData, 0, 0);
    }
  } catch {
    hasInk = false;
  }

  const pad = hasInk ? Math.max(3, Math.round(Math.max(maxX - minX, maxY - minY) * 0.03)) : 0;
  const cropX = hasInk ? Math.max(0, minX - pad) : 0;
  const cropY = hasInk ? Math.max(0, minY - pad) : 0;
  const cropW = hasInk ? Math.min(srcW - cropX, maxX - minX + 1 + pad * 2) : srcW;
  const cropH = hasInk ? Math.min(srcH - cropY, maxY - minY + 1 + pad * 2) : srcH;

  const targetMaxW = Math.min(240, Math.max(120, maxWidth));
  const finalOut = encodeTransparentCanvasUnderLimit(srcCanvas, cropX, cropY, cropW, cropH, {
    widthSteps: [targetMaxW, 200, 170, 140, 120],
    qualitySteps: [0.82, 0.72, 0.6, 0.48, 0.4],
    maxChars,
  });

  srcCanvas.width = 0;
  srcCanvas.height = 0;

  return { dataUrl: finalOut, blob: dataUrlToBlob(finalOut) };
}

/**
 * Crops excess transparent/white-paper margins around a signature file, removes
 * light paper background, boosts ink stroke clarity, and encodes transparent WebP <= maxChars.
 */
export async function processSignatureImageToDataUrl(
  file: File,
  maxWidth = 280,
  maxChars = SIGNATURE_MAX_SHEET_CHARS
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file tanda tangan.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tanda tangan tidak didukung.'));
      img.onload = () => {
        const { dataUrl, blob } = cropAndCleanSignatureImage(
          img,
          maxWidth,
          maxChars
        );
        const ext = blob?.type === 'image/webp' ? 'webp' : 'png';
        const croppedFile =
          blob && dataUrl
            ? new File([blob], file.name.replace(/\.[^.]+$/, '') + `_ttd.${ext}`, {
                type: blob.type || 'image/webp',
              })
            : null;
        resolve({ dataUrl, croppedFile });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Crops tight bounding box around ink strokes drawn on a transparent canvas
 * and encodes as extra-light transparent WebP <= maxChars (default 8,000 chars) for Sheets.
 */
export function processSignatureCanvasToDataUrl(
  canvas: HTMLCanvasElement,
  maxWidth = 260,
  maxChars = 8000
): { dataUrl: string; hasInk: boolean } {
  const srcW = canvas.width;
  const srcH = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || srcW <= 0 || srcH <= 0) {
    return { dataUrl: '', hasInk: false };
  }

  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;
  let hasInk = false;

  try {
    const pixels = ctx.getImageData(0, 0, srcW, srcH).data;
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const alpha = pixels[(y * srcW + x) * 4 + 3];
        if (alpha > 10) {
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  } catch {
    return { dataUrl: '', hasInk: false };
  }

  if (!hasInk) {
    return { dataUrl: '', hasInk: false };
  }

  const pad = Math.max(4, Math.round(Math.max(maxX - minX, maxY - minY) * 0.04));
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(srcW - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(srcH - cropY, maxY - minY + 1 + pad * 2);

  const targetMaxW = Math.min(280, Math.max(120, maxWidth));
  const dataUrl = encodeTransparentCanvasUnderLimit(canvas, cropX, cropY, cropW, cropH, {
    widthSteps: [targetMaxW, 220, 185, 150, 120],
    qualitySteps: [0.84, 0.72, 0.62, 0.52, 0.42, 0.34],
    maxChars,
  });

  return { dataUrl, hasInk: true };
}

/**
 * Auto-trims transparent/paper borders on an institution stamp while preserving stamp ink colors,
 * encoded as extra-light transparent WebP <= 12k chars for safe Google Sheets storage.
 */
export async function processStampImageToDataUrl(
  file: File,
  maxWidth = 240
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file stempel.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar stempel tidak didukung.'));
      img.onload = () => {
        const { dataUrl, blob } = cropAndCleanStampImage(
          img,
          maxWidth,
          STAMP_MAX_SHEET_CHARS
        );
        const ext = blob?.type === 'image/webp' ? 'webp' : 'png';
        const croppedFile =
          blob && dataUrl
            ? new File([blob], file.name.replace(/\.[^.]+$/, '') + `_stempel.${ext}`, {
                type: blob.type || 'image/webp',
              })
            : null;
        resolve({ dataUrl, croppedFile });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

async function fetchImageAsDataUrl(cleanUrl: string): Promise<string> {
  if (!/^https?:\/\//i.test(cleanUrl)) return cleanUrl;
  let res: Response | null = null;
  try {
    res = await fetch(`/api/image-proxy?url=${encodeURIComponent(cleanUrl)}`);
    if (!res.ok) res = null;
  } catch {
    res = null;
  }
  if (!res) {
    res = await fetch(cleanUrl, { mode: 'cors' });
  }
  if (!res.ok) {
    throw new Error('Gagal memuat gambar.');
  }
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('Gagal membaca gambar.'));
    r.readAsDataURL(blob);
  });
}

/**
 * Re-compresses an existing oversized signature or stamp DataURL into transparent WebP <= 12,000 chars
 * before syncing to Google Sheets. Non-data URLs and already compact WebP assets are returned untouched.
 */
export async function compactSignatureAssetDataUrl(
  rawUrl: string | undefined | null,
  mode: 'signature' | 'stamp' = 'signature',
  maxChars = SIGNATURE_MAX_SHEET_CHARS
): Promise<string> {
  const clean = normalizeDisplayImageUrl(rawUrl);
  if (!clean || !clean.startsWith('data:image/')) return clean;
  if (clean.startsWith('data:image/webp') && clean.length <= maxChars) {
    return clean;
  }
  if (clean.length <= Math.min(maxChars, 9500)) {
    return clean;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(clean);
    img.onload = () => {
      const processed =
        mode === 'stamp'
          ? cropAndCleanStampImage(img, 240, maxChars)
          : cropAndCleanSignatureImage(img, 280, maxChars);
      if (processed.dataUrl && processed.dataUrl.length <= clean.length) {
        resolve(processed.dataUrl);
      } else if (processed.dataUrl && processed.dataUrl.length <= maxChars) {
        resolve(processed.dataUrl);
      } else {
        resolve(clean);
      }
    };
    img.src = clean;
  });
}

/**
 * Auto-trims white/transparent margins & sharpens ink on an already uploaded signature URL or DataURL.
 */
export async function trimSignatureSourceToDataUrl(
  rawUrl: string,
  maxWidth = 280
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  const cleanUrl = normalizeDisplayImageUrl(rawUrl);
  if (!cleanUrl) {
    throw new Error('URL tanda tangan masih kosong.');
  }
  const dataSrc = await fetchImageAsDataUrl(cleanUrl);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Gambar tanda tangan tidak dapat diproses.'));
    img.onload = () => {
      const { dataUrl, blob } = cropAndCleanSignatureImage(
        img,
        maxWidth,
        SIGNATURE_MAX_SHEET_CHARS
      );
      if (!dataUrl) {
        reject(new Error('Tidak dapat merapikan gambar tanda tangan.'));
        return;
      }
      const ext = blob?.type === 'image/webp' ? 'webp' : 'png';
      const croppedFile = blob
        ? new File([blob], `ttd_trimmed.${ext}`, { type: blob.type || 'image/webp' })
        : null;
      resolve({ dataUrl, croppedFile });
    };
    img.src = dataSrc;
  });
}

/**
 * Auto-trims margins & clears paper background on an already uploaded stamp URL or DataURL.
 */
export async function trimStampSourceToDataUrl(
  rawUrl: string,
  maxWidth = 240
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  const cleanUrl = normalizeDisplayImageUrl(rawUrl);
  if (!cleanUrl) {
    throw new Error('URL stempel masih kosong.');
  }
  const dataSrc = await fetchImageAsDataUrl(cleanUrl);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Gambar stempel tidak dapat diproses.'));
    img.onload = () => {
      const { dataUrl, blob } = cropAndCleanStampImage(
        img,
        maxWidth,
        STAMP_MAX_SHEET_CHARS
      );
      if (!dataUrl) {
        reject(new Error('Tidak dapat merapikan gambar stempel.'));
        return;
      }
      const ext = blob?.type === 'image/webp' ? 'webp' : 'png';
      const croppedFile = blob
        ? new File([blob], `stempel_trimmed.${ext}`, { type: blob.type || 'image/webp' })
        : null;
      resolve({ dataUrl, croppedFile });
    };
    img.src = dataSrc;
  });
}

const enhancedImageCache = new Map<string, Promise<string>>();

/**
 * Cached render-time enhancement fallback so legacy/external signature and stamp URLs
 * always render tightly cropped, background-cleaned, and contrast-sharpened in Web & PDF.
 */
export function enhanceAssetSourceCached(
  rawUrl: string | undefined | null,
  mode: 'signature' | 'stamp' = 'signature',
  maxWidth?: number
): Promise<string> {
  const cleanUrl = normalizeDisplayImageUrl(rawUrl);
  if (!cleanUrl) return Promise.resolve('');
  const effectiveMaxWidth = maxWidth ?? (mode === 'stamp' ? 240 : 280);
  const cacheKey = `${mode}:${effectiveMaxWidth}:${cleanUrl}`;
  const existing = enhancedImageCache.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res =
        mode === 'stamp'
          ? await trimStampSourceToDataUrl(cleanUrl, effectiveMaxWidth)
          : await trimSignatureSourceToDataUrl(cleanUrl, effectiveMaxWidth);
      return res.dataUrl || cleanUrl;
    } catch {
      return cleanUrl;
    }
  })();

  if (enhancedImageCache.size > 60) {
    const firstKey = enhancedImageCache.keys().next().value;
    if (firstKey) enhancedImageCache.delete(firstKey);
  }
  enhancedImageCache.set(cacheKey, task);
  return task;
}

function estimateDataUrlBinaryBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Compresses an arbitrary canvas into a white-backed JPEG DataURL strictly under both
 * binary byte limit and character limit (safe for Google Sheets 50k cell limit).
 */
export function compressCanvasToJpegUnderLimit(
  sourceCanvas: HTMLCanvasElement,
  options: {
    maxWidth?: number;
    quality?: number;
    maxBytes?: number;
    maxChars?: number;
  } = {}
): { dataUrl: string; byteLength: number; width: number; height: number } {
  const maxWidth = options.maxWidth ?? 480;
  const initialQuality = options.quality ?? 0.65;
  const maxBytes = options.maxBytes ?? 20 * 1024;
  const maxChars = options.maxChars ?? 28000;

  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);

  const widthCandidates = Array.from(
    new Set([
      Math.min(srcW, maxWidth),
      Math.min(srcW, Math.round(maxWidth * 0.8)),
      Math.min(srcW, Math.round(maxWidth * 0.62)),
      Math.min(srcW, 240),
      Math.min(srcW, 180),
    ])
  ).filter((w) => w >= 40);

  const qualitySteps = Array.from(
    new Set([
      initialQuality,
      Math.min(initialQuality, 0.56),
      0.46,
      0.38,
      0.3,
    ])
  );

  let bestResult = { dataUrl: '', byteLength: Number.MAX_SAFE_INTEGER, width: srcW, height: srcH };

  for (const targetW of widthCandidates) {
    const scale = targetW / srcW;
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(sourceCanvas, 0, 0, outW, outH);

    for (const q of qualitySteps) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const byteLength = estimateDataUrlBinaryBytes(dataUrl);
      if (byteLength < bestResult.byteLength) {
        bestResult = { dataUrl, byteLength, width: outW, height: outH };
      }
      if (byteLength <= maxBytes && dataUrl.length <= maxChars) {
        canvas.width = 0;
        canvas.height = 0;
        return { dataUrl, byteLength, width: outW, height: outH };
      }
    }
    canvas.width = 0;
    canvas.height = 0;
  }

  return bestResult;
}

/**
 * Compresses an uploaded image file directly to a JPEG DataURL under strict KB/char bounds.
 */
export async function compressImageToJpegUnderLimit(
  file: File,
  options: {
    maxWidth?: number;
    quality?: number;
    maxBytes?: number;
    maxChars?: number;
  } = {}
): Promise<{ dataUrl: string; byteLength: number; width: number; height: number }> {
  const maxWidth = options.maxWidth ?? 640;
  const quality = options.quality ?? 0.68;
  const maxBytes = options.maxBytes ?? 22 * 1024;
  const maxChars = options.maxChars ?? 30000;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const srcW = Math.max(1, img.width);
        const srcH = Math.max(1, img.height);
        const scale = Math.min(1, maxWidth / srcW);
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const result = compressCanvasToJpegUnderLimit(canvas, {
          maxWidth,
          quality,
          maxBytes,
          maxChars,
        });
        canvas.width = 0;
        canvas.height = 0;
        resolve(result);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * High-clarity compression for Sidang Karya uploads:
 * Starts at maxWidth 960px and JPEG quality 0.85, stepping down gently only if the
 * resulting Base64 DataURL exceeds 42,000 characters (Google Sheets cell safety margin).
 */
export async function compressImageSharpForSheet(
  file: File,
  options: {
    maxWidth?: number;
    initialQuality?: number;
    maxChars?: number;
  } = {}
): Promise<{ dataUrl: string; byteLength: number; width: number; height: number }> {
  const maxWidth = options.maxWidth ?? 960;
  const initialQuality = options.initialQuality ?? 0.85;
  const maxChars = options.maxChars ?? 42000;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const srcW = Math.max(1, img.width);
        const srcH = Math.max(1, img.height);

        const widthSteps = Array.from(
          new Set([
            Math.min(srcW, maxWidth),
            Math.min(srcW, 840),
            Math.min(srcW, 720),
            Math.min(srcW, 600),
          ])
        );
        const qualitySteps = [initialQuality, 0.78, 0.72, 0.65, 0.58, 0.5];

        let fallbackResult = {
          dataUrl: '',
          byteLength: Number.MAX_SAFE_INTEGER,
          width: srcW,
          height: srcH,
        };

        for (const targetW of widthSteps) {
          const scale = targetW / srcW;
          const outW = Math.max(1, Math.round(srcW * scale));
          const outH = Math.max(1, Math.round(srcH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, outW, outH);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, outW, outH);

          for (const q of qualitySteps) {
            const dataUrl = canvas.toDataURL('image/jpeg', q);
            const byteLength = estimateDataUrlBinaryBytes(dataUrl);
            if (dataUrl.length < fallbackResult.dataUrl.length || !fallbackResult.dataUrl) {
              fallbackResult = { dataUrl, byteLength, width: outW, height: outH };
            }
            if (dataUrl.length <= maxChars) {
              canvas.width = 0;
              canvas.height = 0;
              resolve({ dataUrl, byteLength, width: outW, height: outH });
              return;
            }
          }
          canvas.width = 0;
          canvas.height = 0;
        }

        resolve(fallbackResult);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Converts Google Drive share URLs (file/d/ID/view, open?id=ID, uc?id=ID) into direct
 * image URLs compatible with <img> rendering and PDF export.
 */
export function normalizeDisplayImageUrl(rawUrl?: string | null): string {
  const clean = (rawUrl || '').replace(/[\r\n\t]+/g, '').trim();
  if (!clean) return '';
  if (clean.startsWith('data:')) return clean;

  if (/drive\.google\.com/i.test(clean)) {
    const fileMatch =
      clean.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
      clean.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
      clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (fileMatch && fileMatch[1]) {
      return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
    }
  }

  if (/^www\./i.test(clean)) {
    return `https://${clean}`;
  }
  return clean;
}

function detectWebpEncoderSupport(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 2;
    testCanvas.height = 2;
    return testCanvas.toDataURL('image/webp', 0.85).startsWith('data:image/webp');
  } catch {
    return false;
  }
}

function encodeImageWithSteps(
  img: HTMLImageElement,
  maxChars: number,
  maxWidth = 720
): { dataUrl: string; byteLength: number; width: number; height: number; mimeType: string } {
  const srcW = Math.max(1, img.width);
  const srcH = Math.max(1, img.height);
  const supportsWebp = detectWebpEncoderSupport();
  const mimeCandidates = supportsWebp ? ['image/webp', 'image/jpeg'] : ['image/jpeg'];
  const clampedMaxW = Math.max(40, Math.min(srcW, maxWidth));
  const widthSteps = Array.from(
    new Set([
      clampedMaxW,
      Math.min(clampedMaxW, 620),
      Math.min(clampedMaxW, 520),
      Math.min(clampedMaxW, 440),
    ])
  ).filter((w) => w >= 40);
  const qualitySteps = [0.85, 0.76, 0.66, 0.56];

  let smallestFallback = {
    dataUrl: '',
    byteLength: Number.MAX_SAFE_INTEGER,
    width: srcW,
    height: srcH,
    mimeType: mimeCandidates[0],
  };

  // Prefer WebP first; step down width (720 -> 620 -> 520 -> 440) & quality (0.85 -> 0.56)
  for (const mime of mimeCandidates) {
    for (const targetW of widthSteps) {
      const scale = targetW / srcW;
      const outW = Math.max(1, Math.round(srcW * scale));
      const outH = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);

      for (const q of qualitySteps) {
        const dataUrl = canvas.toDataURL(mime, q);
        const byteLength = estimateDataUrlBinaryBytes(dataUrl);
        if (!smallestFallback.dataUrl || dataUrl.length < smallestFallback.dataUrl.length) {
          smallestFallback = { dataUrl, byteLength, width: outW, height: outH, mimeType: mime };
        }
        if (dataUrl.length <= maxChars) {
          canvas.width = 0;
          canvas.height = 0;
          return { dataUrl, byteLength, width: outW, height: outH, mimeType: mime };
        }
      }
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // Emergency micro-step only if 440px @ 0.56 still exceeded maxChars on an ultra-complex image
  for (const emergencyW of [360, 280]) {
    const scale = Math.min(1, emergencyW / srcW);
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);
    for (const q of [0.55, 0.45]) {
      const dataUrl = canvas.toDataURL(mimeCandidates[0], q);
      const byteLength = estimateDataUrlBinaryBytes(dataUrl);
      if (dataUrl.length < smallestFallback.dataUrl.length) {
        smallestFallback = {
          dataUrl,
          byteLength,
          width: outW,
          height: outH,
          mimeType: mimeCandidates[0],
        };
      }
      if (dataUrl.length <= maxChars) {
        canvas.width = 0;
        canvas.height = 0;
        return smallestFallback;
      }
    }
    canvas.width = 0;
    canvas.height = 0;
  }

  return smallestFallback;
}

/**
 * Compresses any uploaded photo/PNG (regardless of raw file size) 100% in browser to WebP
 * (fallback JPEG) under the requested Data URL char budget (default 30,000 chars @ maxWidth 720px).
 */
export async function compressSidangImageWebp(
  file: File,
  options: { maxChars?: number; maxWidth?: number } = {}
): Promise<{ dataUrl: string; byteLength: number; width: number; height: number; mimeType: string }> {
  const maxChars = options.maxChars ?? 30000;
  const maxWidth = options.maxWidth ?? 720;
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // Fallback to FileReader if objectURL fails on some mobile browsers
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img2 = new Image();
        img2.onerror = () => reject(new Error('Format gambar tidak didukung.'));
        img2.onload = () => resolve(encodeImageWithSteps(img2, maxChars, maxWidth));
        img2.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    };
    img.onload = () => {
      try {
        resolve(encodeImageWithSteps(img, maxChars, maxWidth));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
}

/**
 * Re-compresses an existing data:image/... URL to fit a character budget safely under Google Sheets' limits.
 */
export async function shrinkImageDataUrlWebp(
  dataUrl: string,
  maxChars = 30000,
  maxWidth = 720
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length <= maxChars) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      const encoded = encodeImageWithSteps(img, maxChars, maxWidth);
      resolve(encoded.dataUrl || dataUrl);
    };
    img.src = dataUrl;
  });
}


