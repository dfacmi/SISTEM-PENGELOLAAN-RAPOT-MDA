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

function cropAndCleanSignatureImage(
  img: HTMLImageElement,
  maxWidth = 440
): { dataUrl: string; blob: Blob | null } {
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return { dataUrl: '', blob: null };

  srcCtx.drawImage(img, 0, 0, srcW, srcH);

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
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a <= 20) continue;

        const isNearWhite = r > 228 && g > 228 && b > 228;
        if (!isNearWhite) {
          hasInk = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        } else {
          // Make near-white paper background transparent for clean blending
          data[idx + 3] = 0;
        }
      }
    }

    if (hasInk) {
      srcCtx.putImageData(imgData, 0, 0);
    }
  } catch {
    hasInk = false;
  }

  const pad = hasInk ? Math.max(4, Math.round(Math.max(maxX - minX, maxY - minY) * 0.04)) : 0;
  const cropX = hasInk ? Math.max(0, minX - pad) : 0;
  const cropY = hasInk ? Math.max(0, minY - pad) : 0;
  const cropW = hasInk ? Math.min(srcW - cropX, maxX - minX + 1 + pad * 2) : srcW;
  const cropH = hasInk ? Math.min(srcH - cropY, maxY - minY + 1 + pad * 2) : srcH;

  const targetDims = [maxWidth, 340, 260, 200];
  let finalOut = '';
  let finalCanvas: HTMLCanvasElement | null = null;

  for (const dim of targetDims) {
    const scale = Math.min(1, dim / Math.max(cropW, cropH));
    const outW = Math.max(1, Math.round(cropW * scale));
    const outH = Math.max(1, Math.round(cropH * scale));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) continue;
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    finalOut = outCanvas.toDataURL('image/png');
    finalCanvas = outCanvas;
    if (finalOut.length <= 42000) {
      break;
    }
  }

  let blob: Blob | null = null;
  if (finalOut.startsWith('data:')) {
    try {
      const comma = finalOut.indexOf(',');
      const mime = finalOut.slice(5, comma).split(';')[0] || 'image/png';
      const bin = atob(finalOut.slice(comma + 1));
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      blob = new Blob([arr], { type: mime });
    } catch {
      blob = null;
    }
  }

  if (finalCanvas) {
    finalCanvas.width = 0;
    finalCanvas.height = 0;
  }
  srcCanvas.width = 0;
  srcCanvas.height = 0;

  return { dataUrl: finalOut, blob };
}

/**
 * Crops excess transparent/white-paper margins around a signature file and removes
 * light paper background so the signature fills its column cleanly.
 */
export async function processSignatureImageToDataUrl(
  file: File,
  maxWidth = 440
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file tanda tangan.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tanda tangan tidak didukung.'));
      img.onload = () => {
        const { dataUrl, blob } = cropAndCleanSignatureImage(img, maxWidth);
        const croppedFile =
          blob && dataUrl
            ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '_ttd.png', {
                type: 'image/png',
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
 * Auto-trims white/transparent margins on an already uploaded signature URL or DataURL.
 */
export async function trimSignatureSourceToDataUrl(
  rawUrl: string,
  maxWidth = 440
): Promise<{ dataUrl: string; croppedFile: File | null }> {
  const cleanUrl = normalizeDisplayImageUrl(rawUrl);
  if (!cleanUrl) {
    throw new Error('URL tanda tangan masih kosong.');
  }

  let dataSrc = cleanUrl;
  if (/^https?:\/\//i.test(cleanUrl)) {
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
      throw new Error('Gagal memuat gambar tanda tangan untuk dirapikan.');
    }
    const blob = await res.blob();
    dataSrc = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('Gagal membaca gambar tanda tangan.'));
      r.readAsDataURL(blob);
    });
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Gambar tanda tangan tidak dapat diproses.'));
    img.onload = () => {
      const { dataUrl, blob } = cropAndCleanSignatureImage(img, maxWidth);
      if (!dataUrl) {
        reject(new Error('Tidak dapat merapikan gambar tanda tangan.'));
        return;
      }
      const croppedFile = blob ? new File([blob], 'ttd_trimmed.png', { type: 'image/png' }) : null;
      resolve({ dataUrl, croppedFile });
    };
    img.src = dataSrc;
  });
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


