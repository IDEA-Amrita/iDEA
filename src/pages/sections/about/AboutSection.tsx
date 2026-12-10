import { useLayoutEffect, useRef, useState } from "react";
import { ButtonLink } from "../../../components/Button";
import { PageShell, SectionShell } from "../../../components/Layout";
import SectionTitle from "../../../components/SectionTitle";
import texts from "../../../data/texts";
import type { SectionNavigationProps } from "../../../types/navigation";
import isModifiedClick from "../../../utils/isModifiedClick";
import styles from "./AboutSection.module.css";

export default function AboutSection({
  onNavigateEvents,
}: Partial<SectionNavigationProps> = {}) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const highlightsRef = useRef<HTMLUListElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const [connectorPath, setConnectorPath] = useState<string>();

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const highlights = highlightsRef.current;
    const line = lineRef.current;
    if (!section || !highlights || !line) return;
    const desktop = window.matchMedia("(width > 56rem)");

    const updateConnector = () => {
      if (!desktop.matches) {
        setConnectorPath(undefined);
        return;
      }
      const bounds = section.getBoundingClientRect();
      const list = highlights.getBoundingClientRect();
      const pedestal = line.getBoundingClientRect();
      const startX = list.right - bounds.left;
      const startY = list.bottom - bounds.top - 1.5;
      const endX = pedestal.left - bounds.left;
      const endY = pedestal.top - bounds.top + pedestal.height / 2;
      if (endX <= startX || !list.width || !pedestal.width) {
        setConnectorPath(undefined);
        return;
      }

      // Horizontal control points keep the curve tangent to both straight runs.
      const handle = (endX - startX) * 0.48;
      setConnectorPath(
        `M ${String(list.left - bounds.left + 1.5)} ${String(startY)} H ${String(startX)} ` +
          `C ${String(startX + handle)} ${String(startY)}, ${String(endX - handle)} ${String(endY)}, ${String(endX)} ${String(endY)} ` +
          `H ${String(pedestal.right - bounds.left - 1.5)}`,
      );
    };

    updateConnector();
    const observer = new ResizeObserver(updateConnector);
    observer.observe(section);
    for (const column of section.children) observer.observe(column);
    observer.observe(highlights);
    desktop.addEventListener("change", updateConnector);

    return () => {
      desktop.removeEventListener("change", updateConnector);
      observer.disconnect();
    };
  }, []);

  return (
    <PageShell id="about" aria-labelledby="about-title">
      <SectionShell
        ref={sectionRef}
        className={styles.section}
        data-connected={connectorPath ? "" : undefined}
        aria-labelledby="about-title"
      >
        <div className={styles.content}>
          <SectionTitle sectionId="about" id="about-title">
            {texts.about.title}
          </SectionTitle>
          <p className={styles.copy} data-animate="about-copy">
            {texts.about.content}
          </p>
          <ul
            ref={highlightsRef}
            className={styles.highlights}
            aria-label="What defines iDEA"
            data-animate="about-highlights"
          >
            {texts.about.highlights.map((highlight, index) => (
              <li key={highlight}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                {highlight}
              </li>
            ))}
          </ul>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "0.625rem 1rem",
              marginTop: "var(--space-5)",
              maxWidth: "32rem",
            }}
          >
            <ButtonLink
              href="/events"
              variant="primary"
              onClick={(e) => {
                if (!onNavigateEvents || isModifiedClick(e)) return;
                e.preventDefault();
                onNavigateEvents();
              }}
            >
              <span>Explore Events</span>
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
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </ButtonLink>
            <p
              style={{
                flex: "1 1 14rem",
                margin: 0,
                color: "var(--color-text-muted)",
                fontSize: "var(--text-sm)",
                lineHeight: "var(--leading-body)",
              }}
            >
              See upcoming workshops, hackathons,
              <br />
              and past community sessions.
            </p>
          </div>
        </div>
        <div className={styles.imageWrapper} data-animate="about-image">
          <div className={styles.visualStage}>
            <div className={styles.logoFrame}>
              <img
                src="/logo_clear.webp?v=2"
                alt="iDEA - Integrated Development Environment of Amrita"
                className={styles.image}
                loading="eager"
                decoding="async"
              />
            </div>
            <div className={styles.pedestal} aria-hidden="true">
              <span ref={lineRef} className={styles.pedestalLine} />
              <div className={styles.pedestalMeta}>
                <span className={styles.pedestalTag}>@Amrita CBE</span>
              </div>
            </div>
          </div>
        </div>

        {connectorPath && (
          <svg
            className={styles.dynamicConnector}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d={connectorPath}
              stroke="var(--color-border)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        )}
      </SectionShell>
    </PageShell>
  );
}
