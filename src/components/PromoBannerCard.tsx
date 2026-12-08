import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";
import type { PromoBanner } from "@/data/departments";

interface PromoBannerCardProps {
  banner: PromoBanner;
  /** `lead` = tall 4:5 hero card; `department` = square 1:1 grid card. */
  variant?: "lead" | "department";
  /** Load the image eagerly (use for the first visible lead card only). */
  priority?: boolean;
  className?: string;
}

/**
 * Layered, live-code promo banner:
 *   1. gradient base + icon fallback art (always rendered, so a missing image is never a broken box)
 *   2. optional visual (fades in only after it loads)
 *   3. directional scrim for text contrast
 *   4. live HTML badge, headline, subcopy and a 44px CTA
 */
export default function PromoBannerCard({ banner, variant = "department", priority = false, className }: PromoBannerCardProps) {
  const { t } = useLanguage();
  const [imageState, setImageState] = useState<"loading" | "loaded" | "failed">(banner.image ? "loading" : "failed");
  const Icon = banner.icon;
  const isLead = variant === "lead";
  const showImage = Boolean(banner.image) && imageState !== "failed";
  const title = t(banner.titleKey);
  // Department cards with a product cut-out: picture in the top half, short copy below (no overlap on phones).
  const cutoutTile = !isLead && banner.fit === "contain" && showImage;

  return (
    <Link
      to={banner.to}
      aria-label={`${title}: ${t(banner.ctaKey)}`}
      className={cn(
        "group relative isolate block overflow-hidden rounded-2xl bg-gradient-to-br text-white shadow-peza",
        "transition-transform duration-200 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange focus-visible:ring-offset-2",
        isLead ? "aspect-[4/5] md:aspect-[5/6] lg:aspect-[4/5]" : "aspect-square",
        banner.gradient,
        className,
      )}
    >
      {/* Layer 1: fallback art. Sits under the image and shows whenever there is none. */}
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="absolute -right-10 -top-10 h-2/3 w-2/3 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-12 -left-8 h-1/2 w-1/2 rounded-full bg-black/20 blur-2xl" />
        <div className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:14px_14px]" />
        {!showImage || imageState !== "loaded" ? (
          <Icon
            strokeWidth={1.25}
            className={cn(
              "absolute text-white/25 transition-transform duration-500 group-hover:scale-105",
              isLead ? "right-[-8%] top-[8%] h-[62%] w-[62%]" : "right-[-10%] top-[-4%] h-[64%] w-[64%]",
            )}
          />
        ) : null}
      </div>

      {/* Layer 2: visual */}
      {showImage && (
        <img
          src={banner.image}
          alt=""
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setImageState("loaded")}
          onError={() => setImageState("failed")}
          className={cn(
            "absolute inset-0 -z-10 h-full w-full transition-[opacity,transform] duration-500 group-hover:scale-[1.03]",
            cutoutTile
              ? "!inset-auto right-0 top-0 h-[54%] w-full object-contain object-right-bottom px-3 pt-3 drop-shadow-[0_8px_14px_rgba(0,0,0,0.35)]"
              : banner.fit === "contain" ? "object-contain p-4 pb-[38%]" : "object-cover",
            cutoutTile ? null : banner.focal ?? "object-center",
            imageState === "loaded" ? "opacity-100" : "opacity-0",
          )}
        />
      )}

      {/* Layer 3: directional scrim so text stays readable over any photo. */}
      <div
        aria-hidden
        className={cn(
          "absolute inset-0 -z-10 bg-gradient-to-t",
          isLead ? "from-black/85 via-black/35 to-black/0" : "from-black/80 via-black/30 to-transparent",
        )}
      />

      {/* Layer 4: live copy */}
      <div className={cn("flex h-full flex-col justify-end", isLead ? "p-5 sm:p-6" : "p-3 sm:p-4")}>
        {banner.badgeKey && (
          <span
            className={cn(
              "mb-auto inline-flex w-fit max-w-full items-center rounded-full bg-white/95 font-bold text-peza-brown shadow-sm",
              isLead ? "px-3 py-1 text-[11px]" : "px-2 py-0.5 text-[10px] leading-4",
            )}
          >
            <span className="truncate">{t(banner.badgeKey)}</span>
          </span>
        )}
        <h3
          className={cn(
            "font-extrabold leading-[1.1] tracking-tight text-balance drop-shadow-sm",
            isLead ? "text-[26px] sm:text-3xl" : "text-[15px] sm:text-lg",
          )}
        >
          {title}
        </h3>
        <p
          className={cn(
            "mt-1 text-white/85",
            isLead ? "line-clamp-2 max-w-[28ch] text-sm sm:text-[15px]" : "line-clamp-2 text-[11px] leading-snug sm:text-xs",
            cutoutTile && "sr-only",
          )}
        >
          {t(banner.subtitleKey)}
        </p>
        <span
          className={cn(
            "mt-3 inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl font-bold shadow-lg transition-colors",
            isLead ? "bg-white px-5 text-sm text-peza-brown group-hover:bg-peza-gold" : "bg-white/15 px-3 text-xs text-white ring-1 ring-white/30 backdrop-blur group-hover:bg-white group-hover:text-peza-brown",
          )}
        >
          {t(banner.ctaKey)} <ArrowRight className="h-4 w-4" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
