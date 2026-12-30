/** Product image with a graceful fallback - renders an icon tile instead of an external placeholder call when there's no image yet. */
import { ImageOff } from "lucide-react";

export function ProductImage({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  const cls = ["product-image", className].filter(Boolean).join(" ");
  if (src) return <img src={src} alt={alt} className={cls} />;
  return (
    <div className={`${cls} product-image-placeholder`} role="img" aria-label={alt}>
      <ImageOff size={28} strokeWidth={1.5} />
    </div>
  );
}
