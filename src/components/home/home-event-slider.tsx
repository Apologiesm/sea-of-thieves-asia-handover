"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { HomeCountdown } from "@/components/home/home-countdown";

export type HomeEventSlide = {
  key: string;
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  meta: string;
  endsLabel: string | null;
  startsAt: string | null;
  countdownTarget: string | null;
  countdownLabel: "STARTS IN" | "ENDS IN" | null;
  href: string;
  external: boolean;
  isLive: boolean;
  pinned?: boolean;
};

const AUTOPLAY_MS = 8000;

function Artwork({
  src,
  alt,
  priority,
}: {
  src: string;
  alt: string;
  priority: boolean;
}) {
  if (src.startsWith("/")) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(min-width: 1024px) 38vw, 100vw"
        priority={priority}
        className="sot-art"
      />
    );
  }
  // Official artwork and member uploads live outside the Next image allow-list.
  // Carousel slides sit on top of one another, so preload every remote sheet
  // rather than letting a blank paper panel flash in mid-transition.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="eager" decoding="async" className="sot-art" />;
}

function EventLink({
  href,
  external,
  children,
}: {
  href: string;
  external: boolean;
  children: ReactNode;
}) {
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener" className="home-card__link home-card__link--paper">
        {children} <span aria-hidden="true">→</span>
      </a>
    );
  }
  return (
    <Link href={href} className="home-card__link home-card__link--paper">
      {children} <span aria-hidden="true">→</span>
    </Link>
  );
}

function ArrowIcon({ direction }: { direction: "prev" | "next" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <path
        d={direction === "prev" ? "m14.5 5-7 7 7 7" : "m9.5 5 7 7-7 7"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PauseIcon({ paused }: { paused: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
      {paused ? (
        <path d="m9 6 8 6-8 6V6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      ) : (
        <path d="M9 6v12M15 6v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function HomeEventSlider({ slides }: { slides: HomeEventSlide[] }) {
  const [active, setActive] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const safeActive = Math.min(active, Math.max(slides.length - 1, 0));
  const current = slides[safeActive] ?? slides[0];
  const hold = hovered || focused || manuallyPaused || reduceMotion;
  const hasMany = slides.length > 1;

  const goTo = useCallback(
    (target: number) => {
      if (!hasMany || target === safeActive) return;
      setDirection(target > safeActive ? 1 : -1);
      setPrevious(safeActive);
      setActive(target);
    },
    [hasMany, safeActive],
  );

  const step = useCallback(
    (delta: 1 | -1) => {
      if (!hasMany) return;
      const target = (safeActive + delta + slides.length) % slides.length;
      setDirection(delta);
      setPrevious(safeActive);
      setActive(target);
    },
    [hasMany, safeActive, slides.length],
  );

  useEffect(() => {
    if (!hasMany || hold) return;
    const timer = window.setTimeout(() => step(1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasMany, hold, step, safeActive]);

  if (!current) return null;

  return (
    <section
      className="home-event-slider"
      aria-roledescription="carousel"
      aria-label="Featured events"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div className="home-event-slider__stage">
        {slides.map((slide, index) => {
          const isActive = index === safeActive;
          const isExit = index === previous && !isActive;
          return (
            <article
              key={slide.key}
              className="paper-panel paper-panel--event event-card home-event-slider__slide"
              data-active={isActive}
              data-exit={isExit}
              style={{ "--slide-dir": String(direction) } as CSSProperties}
              aria-hidden={!isActive}
              inert={!isActive}
              aria-roledescription="slide"
              aria-label={String(index + 1) + " of " + String(slides.length)}
            >
              {isActive ? <span className="home-event-slider__veil" aria-hidden="true" /> : null}
              <div className="event-card__art">
                <Artwork src={slide.image} alt={slide.alt} priority={index === 0} />
              </div>
              <div className="event-card__body">
                <p className="paper-eyebrow">{slide.eyebrow}</p>
                <h3 className="event-card__title">{slide.title}</h3>
                <p className="event-card__description">{slide.description}</p>
                <p className="event-card__meta">
                  <span>{slide.meta}</span>
                  <span>{slide.endsLabel ?? "End time not published"}</span>
                </p>
                <div className="event-card__footer">
                  {slide.countdownTarget ? (
                    <div className="event-card__countdown">
                      <span className="event-card__countdown-label">
                        {slide.countdownLabel ?? "STARTS IN"}
                      </span>
                      <HomeCountdown
                        targetIso={slide.countdownTarget}
                        label={
                          slide.title +
                          (slide.countdownLabel === "ENDS IN" ? " ends in" : " starts in")
                        }
                      />
                    </div>
                  ) : null}
                  <div className="event-card__action">
                    <EventLink href={slide.href} external={slide.external}>
                      {slide.isLive
                        ? "JOIN LIVE EVENT"
                        : slide.external
                          ? "OFFICIAL EVENT DETAILS"
                          : "EVENT DETAILS"}
                    </EventLink>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {hasMany ? (
        <>
          <div className="home-event-slider__rail">
            <div className="home-event-slider__dots" role="group" aria-label="Choose a featured event">
              {slides.map((slide, index) => (
                <button
                  key={slide.key}
                  type="button"
                  className="home-event-slider__dot"
                  aria-label={"Show " + slide.title}
                  aria-current={index === safeActive ? "true" : undefined}
                  onClick={() => goTo(index)}
                />
              ))}
            </div>
            <div className="home-event-slider__nav">
              <span className="home-event-slider__count" aria-live="polite">
                {String(safeActive + 1).padStart(2, "0")}
                <span aria-hidden="true"> / </span>
                {String(slides.length).padStart(2, "0")}
              </span>
              <button
                type="button"
                className="home-event-slider__control"
                aria-label="Previous featured event"
                onClick={() => step(-1)}
              >
                <ArrowIcon direction="prev" />
              </button>
              <button
                type="button"
                className="home-event-slider__control"
                aria-label={manuallyPaused ? "Resume featured event rotation" : "Pause featured event rotation"}
                onClick={() => setManuallyPaused((value) => !value)}
                disabled={reduceMotion}
              >
                <PauseIcon paused={manuallyPaused} />
              </button>
              <button
                type="button"
                className="home-event-slider__control"
                aria-label="Next featured event"
                onClick={() => step(1)}
              >
                <ArrowIcon direction="next" />
              </button>
            </div>
          </div>
          {!reduceMotion ? (
            <div className="home-event-slider__progress" aria-hidden="true">
              <span
                key={String(safeActive) + (hold ? "-hold" : "-run")}
                style={{ animationPlayState: hold ? "paused" : "running" }}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
