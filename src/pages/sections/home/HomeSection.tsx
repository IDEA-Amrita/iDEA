import { useCallback, useEffect, useState } from "react";
import BrainHeroBackground from "../../../components/BrainHeroBackground";
import HeroNavigation from "../../../components/HeroNavigation";
import { PageShell, SectionShell } from "../../../components/Layout";
import type { SectionNavigationProps } from "../../../types/navigation";
import styles from "./HomeSection.module.css";

const INTRO_STORAGE_KEY = "idea-intro-seen";

function shouldPlayIntro(): boolean {
  try {
    return (
      import.meta.env.MODE !== "test" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !sessionStorage.getItem(INTRO_STORAGE_KEY)
    );
  } catch {
    return false;
  }
}

export default function HomeSection({
  onNavigate,
  onNavigateEvents,
}: SectionNavigationProps) {
  const [firstVisit] = useState(shouldPlayIntro);
  const [stage, setStage] = useState<"blank" | "wordmark" | "all">(
    firstVisit ? "blank" : "all",
  );

  const done = useCallback(() => {
    setStage("all");
    try {
      sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (stage === "all") return;
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
    const safetyTimeout = isMobile ? 2200 : 3600;
    const safety = setTimeout(done, safetyTimeout);
    return () => {
      clearTimeout(safety);
    };
  }, [stage, done]);

  return (
    <PageShell id="home" aria-labelledby="hero-title" className={styles.page}>
      <SectionShell aria-labelledby="hero-title">
        <BrainHeroBackground
          isIntro={firstVisit}
          onSync={done}
          onComplete={done}
        />
        <HeroNavigation
          onNavigate={onNavigate}
          onNavigateEvents={onNavigateEvents}
          stage={stage}
          skipIntro={!firstVisit}
        />
      </SectionShell>
    </PageShell>
  );
}
