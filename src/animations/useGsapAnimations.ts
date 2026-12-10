import { useEffect, type RefObject } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

const REVEAL_EASE = "power3.out";
const SECTION_START = "top 82%";
const CLEAR_PROPS = "transform,opacity,clipPath,transition";

export function useGsapAnimations(mainRef: RefObject<HTMLElement | null>) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const main = mainRef.current;
    if (!main || reduceMotion || import.meta.env.MODE === "test") return;

    let disposed = false;
    let cleanup: (() => void) | undefined;

    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ gsap }, { ScrollTrigger }]) => {
        if (disposed) return;
        gsap.registerPlugin(ScrollTrigger);

        const createSectionTimeline = (
          trigger: Element,
          start = SECTION_START,
        ) =>
          gsap.timeline({
            defaults: {
              ease: REVEAL_EASE,
              force3D: true,
              clearProps: CLEAR_PROPS,
            },
            scrollTrigger: {
              trigger,
              start,
              once: true,
            },
          });

        const fromReveal = (
          tl: gsap.core.Timeline,
          targets: gsap.TweenTarget,
          vars: gsap.TweenVars,
          position?: gsap.Position,
        ) => {
          gsap.set(targets, { transition: "none" });
          tl.from(targets, vars, position);
        };

        const addHeaderReveal = (
          tl: gsap.core.Timeline,
          section: Element,
          position: gsap.Position = 0,
        ) => {
          const titleParts = section.querySelectorAll(
            '[data-animate="title"] > *',
          );
          if (titleParts.length > 0) {
            fromReveal(
              tl,
              titleParts,
              {
                y: 36,
                opacity: 0,
                duration: 0.7,
                stagger: 0.08,
              },
              position,
            );
          }

          const subtitle = section.querySelector(
            '[data-animate="section-subtitle"]',
          );
          if (subtitle) {
            fromReveal(
              tl,
              subtitle,
              {
                y: 24,
                opacity: 0,
                duration: 0.65,
              },
              "-=0.45",
            );
          }
        };

        const context = gsap.context(() => {
          // 0. Background grid parallax
          const rootStyle = document.documentElement.style;
          const gridSizePx =
            parseFloat(getComputedStyle(document.documentElement).fontSize) *
              4 || 64;
          const parallaxSpeed = 0.3;

          ScrollTrigger.create({
            trigger: main,
            start: "top top",
            end: "bottom bottom",
            onUpdate: (self) => {
              const offset = -((self.scroll() * parallaxSpeed) % gridSizePx);
              rootStyle.setProperty(
                "--grid-parallax-y",
                `${offset.toFixed(2)}px`,
              );
            },
          });

          // 1. About section
          const about = main.querySelector("#about");
          if (about) {
            const tl = createSectionTimeline(about);
            addHeaderReveal(tl, about);

            const copy = about.querySelector('[data-animate="about-copy"]');
            if (copy) {
              fromReveal(
                tl,
                copy,
                { y: 28, opacity: 0, duration: 0.65 },
                "-=0.45",
              );
            }

            const highlights = about.querySelectorAll(
              '[data-animate="about-highlights"] li',
            );
            if (highlights.length > 0) {
              fromReveal(
                tl,
                highlights,
                { x: -28, opacity: 0, duration: 0.6, stagger: 0.1 },
                "-=0.4",
              );
            }

            const artwork = about.querySelector('[data-animate="about-image"]');
            const logo = artwork?.querySelector("img");
            if (artwork) {
              fromReveal(
                tl,
                artwork,
                { y: 36, scale: 0.96, opacity: 0, duration: 0.75 },
                0.15,
              );
            }
            if (logo) {
              fromReveal(
                tl,
                logo,
                {
                  clipPath: "inset(0 0 100% 0)",
                  scale: 1.06,
                  duration: 0.8,
                },
                0.2,
              );
            }
          }

          // 2. Team section (overview + directory)
          const team = main.querySelector("#team");
          if (team) {
            const tl = createSectionTimeline(team);
            addHeaderReveal(tl, team);

            const introItems = team.querySelectorAll(
              '[data-animate="team-desc"], [data-animate="team-alumni"]',
            );
            if (introItems.length > 0) {
              fromReveal(
                tl,
                introItems,
                { y: 28, opacity: 0, duration: 0.65, stagger: 0.12 },
                "-=0.45",
              );
            }

            const facultyCards = team.querySelectorAll(
              '[data-animate="member-card"]',
            );
            if (facultyCards.length > 0) {
              fromReveal(
                tl,
                facultyCards,
                {
                  y: 38,
                  scale: 0.95,
                  opacity: 0,
                  duration: 0.7,
                  stagger: 0.12,
                },
                "-=0.45",
              );
            }

            const directory = team.querySelector(
              '[data-animate="team-directory"]',
            );
            const teamGroups = team.querySelectorAll(
              '[data-animate="team-group"]',
            );
            if (directory && teamGroups.length > 0) {
              const dirTl = createSectionTimeline(directory, "top 86%");
              fromReveal(dirTl, teamGroups, {
                y: 26,
                opacity: 0,
                duration: 0.6,
                stagger: 0.08,
              });
            }
          }

          // 3. Projects section
          const projects = main.querySelector("#projects");
          if (projects) {
            const tl = createSectionTimeline(projects);

            const period = projects.querySelector(
              '[data-animate="projects-period"]',
            );
            if (period) {
              fromReveal(tl, period, { x: -24, opacity: 0, duration: 0.6 }, 0);
            }

            addHeaderReveal(tl, projects, 0.05);

            const projectItems = projects.querySelectorAll(
              '[data-animate="project-item"]',
            );
            if (projectItems.length > 0) {
              fromReveal(
                tl,
                projectItems,
                { y: 30, opacity: 0, duration: 0.65, stagger: 0.09 },
                "-=0.4",
              );
            }
          }

          const events = main.querySelector("#events-preview");
          if (events) {
            addHeaderReveal(createSectionTimeline(events), events);
          }

          // 4. Contribute section
          const contribute = main.querySelector("#contribute");
          if (contribute) {
            const tl = createSectionTimeline(contribute);
            addHeaderReveal(tl, contribute);

            const cards = contribute.querySelectorAll(
              '[data-animate="contribute-card"]',
            );
            if (cards.length > 0) {
              fromReveal(
                tl,
                cards,
                {
                  y: 44,
                  scale: 0.94,
                  opacity: 0,
                  duration: 0.75,
                  stagger: 0.12,
                },
                "-=0.4",
              );
            }
          }

          // 5. FAQ section
          const faq = main.querySelector("#faq");
          if (faq) {
            const tl = createSectionTimeline(faq);
            addHeaderReveal(tl, faq);

            const faqItems = faq.querySelectorAll('[data-animate="faq-item"]');
            if (faqItems.length > 0) {
              fromReveal(
                tl,
                faqItems,
                { y: 28, opacity: 0, duration: 0.6, stagger: 0.08 },
                "-=0.4",
              );
            }
          }
        }, main);

        // Accordion and image layout can shift later scenes. Refresh after the change settles.
        let refreshTimer: ReturnType<typeof setTimeout>;
        const observer = new ResizeObserver(() => {
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            ScrollTrigger.refresh();
          }, 160);
        });
        observer.observe(main);

        cleanup = () => {
          observer.disconnect();
          clearTimeout(refreshTimer);
          context.revert();
          document.documentElement.style.removeProperty("--grid-parallax-y");
        };
      },
      () => {
        /* The original page remains visible if motion cannot load. */
      },
    );

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [mainRef, reduceMotion]);
}
