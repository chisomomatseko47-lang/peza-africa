import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";
import type { HeroSlide } from "@/data/departments";

function SlideImage({ slide, eager }: { slide: HeroSlide; eager: boolean }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(slide.image ? "loading" : "failed");
  if (!slide.image || state === "failed") return null;
  return (
    <img
      src={slide.image}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onLoad={() => setState("loaded")}
      onError={() => setState("failed")}
      className={cn(
        "absolute inset-y-0 right-0 h-full transition-opacity duration-500",
        slide.fit === "contain"
          ? "w-[46%] object-contain object-right p-3 drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] sm:w-[40%]"
          : "w-[62%] object-cover [mask-image:linear-gradient(to_right,transparent,black_45%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_45%)]",
        slide.fit === "contain" ? null : slide.focal ?? "object-center",
        state === "loaded" ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

/** Wide, swipeable hero. Live HTML text over a gradient, photo blended in on the right. */
export default function HeroCarousel({ slides, interval = 5000 }: { slides: readonly HeroSlide[]; interval?: number }) {
  const { t } = useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  // Track which slide is in view (works for swipe, dots and auto-advance alike).
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => setActive(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
    // Keep the current slide aligned when the width changes (rotation, resizing, side panels).
    const onResize = () => track.scrollTo({ left: Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) * track.clientWidth });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    ro?.observe(track);
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => { track.removeEventListener("scroll", onScroll); ro?.disconnect(); };
  }, []);

  const goTo = (i: number) => {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
  };

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => goTo((active + 1) % slides.length), interval);
    return () => window.clearInterval(id);
  }, [active, paused, slides.length, interval]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured departments"
      className="relative mx-3 mt-4 overflow-hidden rounded-2xl shadow-peza sm:mx-4"
      onPointerDown={() => setPaused(true)}
      onPointerUp={() => setPaused(false)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div ref={trackRef} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {slides.map((slide, i) => (
          <Link
            key={slide.id}
            to={slide.to}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}: ${t(slide.titleKey)}`}
            className={cn(
              "relative isolate block w-full shrink-0 snap-start overflow-hidden bg-gradient-to-br text-white",
              "aspect-[15/8] min-h-[196px] sm:aspect-[5/2] lg:aspect-[3/1] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white",
              slide.gradient,
            )}
          >
            <div aria-hidden className="absolute -right-10 -top-16 -z-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
            <div className="absolute inset-0 -z-10"><SlideImage slide={slide} eager={i === 0} /></div>
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/25 via-black/5 to-transparent" />

            <div className="flex h-full max-w-[64%] flex-col justify-center p-4 pb-7 sm:max-w-[55%] sm:p-7">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/90 sm:text-xs">
                <span className="truncate">{t(slide.eyebrowKey)}</span>
                <Zap className="h-3 w-3 shrink-0 fill-amber-300 text-amber-300" aria-hidden />
              </p>
              <h2 className="mt-1.5 line-clamp-2 text-[21px] font-extrabold leading-[1.1] tracking-tight text-balance sm:text-4xl">{t(slide.titleKey)}</h2>
              <p className="mt-1 line-clamp-1 text-[11px] text-white/85 sm:text-sm">{t(slide.subtitleKey)}</p>
              <span className="mt-3 inline-flex min-h-[40px] w-fit items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-bold text-slate-900 shadow-lg sm:min-h-[44px] sm:text-sm">
                {t(slide.ctaKey)} <ArrowRight className="h-4 w-4" aria-hidden />
              </span>
            </div>
          </Link>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 gap-1.5">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Show slide ${i + 1}`}
              aria-current={i === active}
              className="grid h-6 place-items-center px-0.5"
            >
              <span className={cn("block h-1.5 rounded-full transition-all", i === active ? "w-5 bg-peza-orange" : "w-1.5 bg-white/85")} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
