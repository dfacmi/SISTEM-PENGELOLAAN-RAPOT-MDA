import React, { useEffect, useState } from 'react';
import {
  enhanceAssetSourceCached,
  normalizeDisplayImageUrl,
} from '../utils/imageHelper';

interface EnhancedSignatureImageProps {
  src?: string | null;
  alt: string;
  mode?: 'signature' | 'stamp';
  maxWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Renders a signature or institution stamp with automatic client-side margin trimming,
 * paper-background clearing, and stroke-contrast enhancement (cached per URL).
 */
export const EnhancedSignatureImage: React.FC<EnhancedSignatureImageProps> = ({
  src,
  alt,
  mode = 'signature',
  maxWidth,
  className = '',
  style,
}) => {
  const effectiveMaxWidth = maxWidth ?? (mode === 'stamp' ? 240 : 280);
  const normalized = normalizeDisplayImageUrl(src);
  const [resolvedSrc, setResolvedSrc] = useState<string>(normalized);
  const [enhancing, setEnhancing] = useState<boolean>(Boolean(normalized));

  useEffect(() => {
    let cancelled = false;
    const base = normalizeDisplayImageUrl(src);
    setResolvedSrc(base);
    if (!base) {
      setEnhancing(false);
      return;
    }

    setEnhancing(true);
    enhanceAssetSourceCached(base, mode, effectiveMaxWidth)
      .then((enhanced) => {
        if (!cancelled && enhanced) {
          setResolvedSrc(enhanced);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setEnhancing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src, mode, maxWidth]);

  if (!resolvedSrc) return null;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="sync"
      data-enhancing={enhancing ? 'true' : 'false'}
      className={className}
      style={style}
    />
  );
};
