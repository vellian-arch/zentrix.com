import { useState } from "react";
import { Layers } from "lucide-react";

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  priority?: boolean;
}

export default function SafeImage({
  src,
  alt,
  className = "",
  fallbackTitle,
  priority = false,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1C2459] to-[#6757C8] p-6 text-white ${className}`}
      >
        <Layers className="h-8 w-8 text-[#D8F04A]" aria-hidden="true" />
        {fallbackTitle && (
          <p className="mt-3 text-center text-sm font-medium text-white/90">
            {fallbackTitle}
          </p>
        )}
      </div>
    );
  }

  const webpSrc =
    src.startsWith("/src/assets/images/") && src.endsWith(".jpg")
      ? `${src.slice(0, -4)}.webp`
      : null;

  const imgEl = (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      fetchPriority={priority ? "high" : "auto"}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );

  if (webpSrc) {
    return (
      <picture className="contents">
        <source srcSet={webpSrc} type="image/webp" />
        {imgEl}
      </picture>
    );
  }

  return imgEl;
}
