import { useState } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";
import type { PromoStripConfig } from "@/data/departments";

/** Slim full-width promo bar: live text on the left, photo blended in on the right. */
export default function PromoStrip({ strip }: { strip: PromoStripConfig }) {
  const { t } = useLanguage();
  const [imgOk, setImgOk] = useState<boolean | null>(strip.image ? null : false);
  return (
    <section className="mt-5 px-3 sm:px-4">
      <Link
        to={strip.to}
        className={cn(
          "relative isolate flex min-h-[64px] items-center overflow-hidden rounded-xl bg-gradient-to-r px-4 py-3 text-white shadow-peza",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange focus-visible:ring-offset-2",
          strip.gradient,
        )}
      >
        {strip.image && imgOk !== false && (
          <img
            src={strip.image}
            alt=""
            loading="lazy"
            onLoad={() => setImgOk(true)}
            onError={() => setImgOk(false)}
            className={cn(
              "absolute inset-y-0 right-0 -z-10 h-full w-1/2 object-cover transition-opacity duration-500",
              "[mask-image:linear-gradient(to_right,transparent,black_60%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_60%)]",
              imgOk ? "opacity-100" : "opacity-0",
            )}
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-extrabold uppercase tracking-wide drop-shadow-sm sm:text-base">{t(strip.titleKey)}</p>
          <p className="truncate text-[11px] font-medium text-white/90 drop-shadow-sm sm:text-sm">{t(strip.subtitleKey)}</p>
        </div>
        <span aria-hidden className="ml-3 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/25 backdrop-blur"><ChevronRight className="h-5 w-5" /></span>
      </Link>
    </section>
  );
}
