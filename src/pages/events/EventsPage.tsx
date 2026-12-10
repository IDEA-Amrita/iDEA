import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import type { gsap as GSAP } from "gsap";
import type { ScrollTrigger as ScrollTriggerType } from "gsap/ScrollTrigger";
import type { SectionId } from "../../config/sections";
import {
  eventFilters,
  eventsData,
  filterEventsByStatus,
  formatEventDate,
  getEventBySlug,
  type ClubEvent,
  type EventFilter,
} from "../../data/eventsData";
import Footer from "../../components/Footer";
import { Button, ButtonLink } from "../../components/Button";
import ThemeToggle from "../../components/ThemeToggle";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import classNames from "../../utils/classNames";
import styles from "./EventsPage.module.css";

interface GsapModule {
  gsap: typeof GSAP;
}

interface ScrollTriggerModule {
  ScrollTrigger: typeof ScrollTriggerType;
}

export interface EventsPageProps {
  onBack?: (() => void) | undefined;
  onNavigateHome?: (() => void) | undefined;
  onNavigateSection?: ((section: SectionId) => void) | undefined;
  events?: readonly ClubEvent[] | undefined;
}

interface EventPosterProps {
  src: string;
  alt: string;
}

function getSafeUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  return /^(?:https?:\/\/|\/(?![/\\]))/i.test(trimmed) ? trimmed : undefined;
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function resolveHashSlug(events: readonly ClubEvent[]): string | null {
  if (typeof window === "undefined") return null;
  const rawHash = window.location.hash.slice(1).trim().toLowerCase();
  if (!rawHash || rawHash === "events") return null;
  const match = getEventBySlug(rawHash, events);
  return match ? match.slug : null;
}

function EventPoster({ src, alt }: EventPosterProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    }
  }, [src]);

  if (hasError) {
    return null;
  }

  return (
    <div className={styles.p} data-loaded={isLoaded ? "true" : undefined}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        data-loaded={isLoaded ? "true" : undefined}
        onLoad={() => {
          setIsLoaded(true);
        }}
        onError={() => {
          setHasError(true);
        }}
      />
    </div>
  );
}

export default function EventsPage({
  onBack,
  onNavigateHome,
  onNavigateSection,
  events = eventsData,
}: EventsPageProps = {}) {
  const [filter, setFilter] = useState<EventFilter>("all");
  const filterRef = useRef<EventFilter>(filter);
  const [settledFilter, setSettledFilter] = useState<EventFilter | null>(null);
  const [pendingScrollSlug, setPendingScrollSlug] = useState<string | null>(
    () => resolveHashSlug(events),
  );
  const pageRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const shouldAnimate =
    !reduceMotion &&
    typeof window !== "undefined" &&
    import.meta.env.MODE !== "test";

  const counts = useMemo<Record<EventFilter, number>>(() => {
    let upcoming = 0;
    let past = 0;
    for (const item of events) {
      if (item.status === "upcoming") upcoming += 1;
      else past += 1;
    }
    return {
      all: events.length,
      upcoming,
      past,
    };
  }, [events]);

  const filteredEvents = useMemo(
    () => filterEventsByStatus(events, filter),
    [events, filter],
  );

  const scrollToSlug = useCallback(
    (slug: string) => {
      if (typeof document === "undefined") return;
      const target = document.getElementById(slug);
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({
          block: "start",
          behavior: reduceMotion ? "instant" : "smooth",
        });
      }
    },
    [reduceMotion],
  );

  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleHashChange = () => {
      const slug = resolveHashSlug(events);
      if (!slug) return;
      const matched = getEventBySlug(slug, events);
      if (!matched) return;
      if (filterRef.current !== "all" && matched.status !== filterRef.current) {
        setSettledFilter(null);
        setFilter("all");
      }
      setPendingScrollSlug(slug);
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [events]);

  useEffect(() => {
    if (!pendingScrollSlug || typeof window === "undefined") return;
    if (shouldAnimate && settledFilter !== filter) return;
    const isInCurrentList = filteredEvents.some(
      (event) => event.slug === pendingScrollSlug,
    );
    if (!isInCurrentList) return;

    scrollToSlug(pendingScrollSlug);
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setPendingScrollSlug(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    pendingScrollSlug,
    filteredEvents,
    scrollToSlug,
    shouldAnimate,
    settledFilter,
    filter,
  ]);

  useEffect(() => {
    if (!shouldAnimate || !pageRef.current) {
      return;
    }

    let isDisposed = false;
    let ctx: { revert: () => void } | null = null;
    let rafId = 0;

    void Promise.all([
      import("gsap") as Promise<GsapModule>,
      import("gsap/ScrollTrigger") as Promise<ScrollTriggerModule>,
    ])
      .then(([gsapModule, scrollTriggerModule]) => {
        if (isDisposed || !pageRef.current) return;

        const gsap = gsapModule.gsap;
        const ScrollTrigger = scrollTriggerModule.ScrollTrigger;
        gsap.registerPlugin(ScrollTrigger);

        ctx = gsap.context(() => {
          const topBar = pageRef.current?.querySelector("header");
          const sections = pageRef.current?.querySelectorAll("section");
          const gridMeta = pageRef.current?.querySelector(
            styles.m ? `.${styles.m}` : "div",
          );

          const introElements = [
            topBar,
            ...(sections ? Array.from(sections).slice(0, 2) : []),
            gridMeta,
          ].filter((el): el is HTMLElement => Boolean(el));

          if (introElements.length) {
            gsap.fromTo(
              introElements,
              { opacity: 0, y: 18 },
              {
                opacity: 1,
                y: 0,
                duration: 0.55,
                stagger: 0.07,
                ease: "power2.out",
                clearProps: "transform,opacity",
                overwrite: "auto",
              },
            );
          }

          const cards = pageRef.current?.querySelectorAll("article");
          if (!cards || !cards.length) return;

          gsap.set(cards, { opacity: 0, y: 28, scale: 0.98 });

          ScrollTrigger.batch(cards, {
            start: "top 90%",
            interval: 0.08,
            once: true,
            onEnter: (batch) => {
              gsap.to(batch, {
                opacity: 1,
                y: 0,
                scale: 1,
                duration: 0.55,
                stagger: 0.07,
                ease: "power3.out",
                force3D: true,
                clearProps: "transform,opacity",
                overwrite: "auto",
              });
            },
          });

          ScrollTrigger.refresh();
        }, pageRef);

        rafId = window.requestAnimationFrame(() => {
          if (!isDisposed) {
            setSettledFilter(filter);
          }
        });
      })
      .catch(() => {
        if (!isDisposed) {
          setSettledFilter(filter);
        }
      });

    return () => {
      isDisposed = true;
      window.cancelAnimationFrame(rafId);
      if (ctx) {
        ctx.revert();
      }
    };
  }, [filter, shouldAnimate]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      window.location.href = "/#home";
    }
  };

  const handleHome = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (onNavigateHome) {
      onNavigateHome();
    } else if (onBack) {
      onBack();
    } else {
      window.location.href = "/#home";
    }
  };

  const handleNavigateSection = (section: SectionId) => {
    if (onNavigateSection) {
      onNavigateSection(section);
    } else {
      window.location.href = `/#${section}`;
    }
  };

  const activeFilterLabel =
    filter === "all"
      ? "ALL EVENTS"
      : filter === "upcoming"
        ? "UPCOMING EVENTS"
        : "PAST EVENTS";

  return (
    <>
      <main ref={pageRef} className={styles.a} id="events-content">
        <header className={styles.y}>
          <button
            type="button"
            className={styles.x}
            onClick={handleBack}
            aria-label="Back to Home"
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>Back to Home</span>
          </button>

          <a href="/#home" className={styles.l} onClick={handleHome}>
            iDEA
          </a>

          <ThemeToggle standalone />
        </header>

        <section className={styles.h} aria-labelledby="events-title">
          <h1 id="events-title">Events</h1>
          <p>
            Workshops, hackathons, tech talks, and community build sessions
            hosted by iDEA at Amrita Vishwa Vidyapeetham and online.
          </p>
        </section>

        <section className={styles.f} aria-label="Filter events">
          <p>View Events</p>
          <div role="tablist" aria-label="Event status filter">
            {eventFilters.map((option) => {
              const isSelected = filter === option.id;
              const optionCount = counts[option.id];
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={classNames(isSelected && styles.o)}
                  onClick={() => {
                    if (option.id !== filter) {
                      setSettledFilter(null);
                      setFilter(option.id);
                    }
                  }}
                >
                  {option.label} ({optionCount})
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.s} aria-label={activeFilterLabel}>
          <div className={styles.m}>
            <span>{activeFilterLabel}</span>
            <span>
              {filteredEvents.length}{" "}
              {filteredEvents.length === 1 ? "EVENT" : "EVENTS"}
            </span>
          </div>

          {filteredEvents.length === 0 ? (
            <div className={styles.e} role="status">
              <p>No events match this filter yet.</p>
              {filter !== "all" && (
                <Button
                  type="button"
                  onClick={() => {
                    setSettledFilter(null);
                    setFilter("all");
                  }}
                >
                  Show all events
                </Button>
              )}
            </div>
          ) : (
            <div className={styles.g}>
              {filteredEvents.map((event) => {
                const safePoster = getSafeUrl(event.poster);
                const safeRegistrationUrl = getSafeUrl(event.registrationUrl);
                const safeRecapUrl = getSafeUrl(event.recapUrl);
                const safeSlidesUrl = getSafeUrl(event.slidesUrl);
                const hasRegisterAction =
                  event.status === "upcoming" && Boolean(safeRegistrationUrl);
                const hasRecapAction =
                  event.status === "past" && Boolean(safeRecapUrl);
                const hasSlidesAction = Boolean(safeSlidesUrl);
                const hasActions =
                  hasRegisterAction || hasRecapAction || hasSlidesAction;

                return (
                  <article
                    key={event.id}
                    id={event.slug}
                    className={styles.c}
                    data-status={event.status}
                  >
                    {safePoster && (
                      <EventPoster
                        key={safePoster}
                        src={safePoster}
                        alt={`${event.title} poster`}
                      />
                    )}

                    <div className={styles.b}>
                      <div className={styles.r}>
                        <span className={styles.k}>{event.category}</span>
                        <span
                          className={classNames(styles.k, styles.u)}
                          data-status={event.status}
                        >
                          {event.status === "upcoming" ? "Upcoming" : "Past"}
                        </span>
                      </div>

                      <h2>{event.title}</h2>

                      <ul>
                        <li>
                          <svg
                            aria-hidden="true"
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <rect
                              x="3"
                              y="4"
                              width="18"
                              height="18"
                              rx="2"
                              ry="2"
                            />
                            <line x1="16" y1="2" x2="16" y2="6" />
                            <line x1="8" y1="2" x2="8" y2="6" />
                            <line x1="3" y1="10" x2="21" y2="10" />
                          </svg>
                          <time dateTime={event.date}>
                            {formatEventDate(event.date)}
                            {event.time ? ` · ${event.time}` : ""}
                          </time>
                        </li>

                        <li>
                          <svg
                            aria-hidden="true"
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                            <circle cx="12" cy="10" r="3" />
                          </svg>
                          <span>{event.venue}</span>
                        </li>
                      </ul>

                      <p>{event.description}</p>

                      {hasActions && (
                        <footer>
                          {hasRegisterAction && safeRegistrationUrl && (
                            <ButtonLink
                              href={safeRegistrationUrl}
                              variant="primary"
                              aria-label={`Register for ${event.title}`}
                              target={
                                isExternalUrl(safeRegistrationUrl)
                                  ? "_blank"
                                  : undefined
                              }
                              rel={
                                isExternalUrl(safeRegistrationUrl)
                                  ? "noopener noreferrer"
                                  : undefined
                              }
                            >
                              Register
                            </ButtonLink>
                          )}

                          {hasRecapAction && safeRecapUrl && (
                            <ButtonLink
                              href={safeRecapUrl}
                              variant="default"
                              aria-label={`View recap for ${event.title}`}
                              target={
                                isExternalUrl(safeRecapUrl)
                                  ? "_blank"
                                  : undefined
                              }
                              rel={
                                isExternalUrl(safeRecapUrl)
                                  ? "noopener noreferrer"
                                  : undefined
                              }
                            >
                              Recap
                            </ButtonLink>
                          )}

                          {hasSlidesAction && safeSlidesUrl && (
                            <ButtonLink
                              href={safeSlidesUrl}
                              variant="default"
                              aria-label={`View slides for ${event.title}`}
                              target={
                                isExternalUrl(safeSlidesUrl)
                                  ? "_blank"
                                  : undefined
                              }
                              rel={
                                isExternalUrl(safeSlidesUrl)
                                  ? "noopener noreferrer"
                                  : undefined
                              }
                            >
                              Slides
                            </ButtonLink>
                          )}
                        </footer>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
      <Footer onNavigate={handleNavigateSection} />
    </>
  );
}
