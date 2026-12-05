import type { CSSProperties } from "react";
import BrandStar from "./BrandStar";
import isModifiedClick from "../utils/isModifiedClick";
import texts from "../data/texts";
import { sections } from "../config/sections";
import type { SectionNavigationProps } from "../types/navigation";
import classNames from "../utils/classNames";
import { ButtonLink } from "./Button";
import styles from "./HeroNavigation.module.css";

interface Props extends Pick<
  SectionNavigationProps,
  "onNavigate" | "onNavigateEvents"
> {
  stage?: "blank" | "wordmark" | "all";
  skipIntro?: boolean;
}

const TITLE_LETTERS = texts.home.title.split("");

const [kickerLead, kickerLocation] = texts.home.kicker.split(" · ");

export default function HeroNavigation({
  onNavigate,
  onNavigateEvents,
  stage = "all",
  skipIntro = false,
}: Props) {
  const isBlank = stage === "blank";

  return (
    <div
      className={classNames(styles.heroContent, isBlank && styles.heroBlank)}
    >
      <p className={styles.kicker}>
        <span>{kickerLead}</span>
        {kickerLocation && (
          <>
            <span className={styles.kickerDivider} aria-hidden="true">
              {" "}
              ·{" "}
            </span>
            <span className={styles.kickerLocation}>{kickerLocation}</span>
          </>
        )}
      </p>
      <h1
        className={styles.wordmark}
        id="hero-title"
        aria-label={texts.home.title}
      >
        {skipIntro ? (
          texts.home.title
        ) : (
          <span className={styles.typewriter} aria-hidden="true">
            {TITLE_LETTERS.map((char, index) => (
              <span
                key={index}
                className={styles.char}
                style={{ "--char-i": index } as React.CSSProperties}
              >
                {char}
              </span>
            ))}
          </span>
        )}
      </h1>
      <div className={styles.supportingCopy}>
        <p className={styles.tagline}>{texts.home.tagline}</p>
        <p className={styles.description}>{texts.home.description}</p>
      </div>
      <nav className={styles.heroNav} aria-label="Primary navigation">
        <ul className={styles.destinations}>
          <li>
            <ButtonLink
              href="/events"
              onClick={(event) => {
                if (isModifiedClick(event) || !onNavigateEvents) return;
                event.preventDefault();
                onNavigateEvents();
              }}
            >
              View events
            </ButtonLink>
          </li>
          {sections
            .filter(({ id }) => id !== "home")
            .map((section, idx) => {
              const isContribute = section.id === "contribute";
              return (
                <li
                  key={section.id}
                  style={{ "--btn-i": idx + 1 } as CSSProperties}
                >
                  <ButtonLink
                    href={`#${section.id}`}
                    variant={isContribute ? "primary" : "default"}
                    onClick={(event) => {
                      if (isModifiedClick(event)) return;
                      event.preventDefault();
                      onNavigate(section.id);
                    }}
                  >
                    {isContribute && <BrandStar />} {section.label}
                  </ButtonLink>
                </li>
              );
            })}
        </ul>
      </nav>
    </div>
  );
}
