"use client";

import { useState, type ImgHTMLAttributes, type ReactNode } from "react";

interface ImageWithFallbackProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> {
  src?: string | null;
  /** Shown when there is no source or the image fails to load. */
  fallback: ReactNode;
}

/**
 * An <img> that never shows the browser's broken-image icon: when the source is
 * empty or fails to load (blocked host, deleted file, bad URL) the fallback is
 * rendered instead. The failure is remembered per source, so a new source is
 * tried again.
 */
export function ImageWithFallback({
  src,
  fallback,
  alt,
  ...rest
}: ImageWithFallbackProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) return <>{fallback}</>;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...rest} src={src} alt={alt ?? ""} onError={() => setFailedSrc(src)} />
  );
}
