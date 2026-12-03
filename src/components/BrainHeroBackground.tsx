import { memo, useEffect, useRef, useState } from "react";

const CIRCUIT_PALETTE = ["#8b80ff", "#059669", "#0284c7", "#e11d48"] as const;

let cachedSvgText: string | null = null;

interface Props {
  isIntro?: boolean | undefined;
  onSync?: (() => void) | undefined;
  onComplete?: (() => void) | undefined;
}

function BrainHeroBackgroundComponent({
  isIntro = false,
  onSync,
  onComplete,
}: Props) {
  const [svgMarkup, setSvgMarkup] = useState(() => ({
    __html: cachedSvgText ?? "",
  }));
  const [introFinished, setIntroFinished] = useState(false);
  const [isArtworkVisible, setIsArtworkVisible] = useState(false);
  const [circuitColor, setCircuitColor] = useState<string | null>(null);
  const introReady = !isIntro || Boolean(svgMarkup.__html);
  const artworkRef = useRef<HTMLDivElement>(null);
  const onSyncRef = useRef(onSync);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onSyncRef.current = onSync;
    onCompleteRef.current = onComplete;
  }, [onSync, onComplete]);

  useEffect(() => {
    let isMounted = true;
    if (!cachedSvgText) {
      fetch("/brain.svg")
        .then((res) => res.text())
        .then((text) => {
          cachedSvgText = text;
          if (isMounted) {
            setSvgMarkup({ __html: text });
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const svg = artworkRef.current?.querySelector("svg");
    if (!svg || typeof IntersectionObserver === "undefined") return;

    let inView = false;
    const updateVisibility = () => {
      setIsArtworkVisible(inView && !document.hidden);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = (entry?.intersectionRatio ?? 0) >= 0.15;
        updateVisibility();
      },
      { threshold: 0.15 },
    );
    observer.observe(svg);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, [svgMarkup]);

  useEffect(() => {
    const notifyCompletion = () => {
      onSyncRef.current?.();
      onCompleteRef.current?.();
    };
    if (!isIntro) {
      notifyCompletion();
      return;
    }
    if (!introReady) return;
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
    const introDuration = isMobile ? 700 : 1850;
    const cleanupDuration = isMobile ? 850 : 2000;

    const timer = setTimeout(notifyCompletion, introDuration);
    const cleanupIntroTimer = setTimeout(() => {
      setIntroFinished(true);
    }, cleanupDuration);

    return () => {
      clearTimeout(timer);
      clearTimeout(cleanupIntroTimer);
    };
  }, [isIntro, introReady]);

  const cycleCircuitColor = () => {
    setCircuitColor((current) => {
      const currentIndex = CIRCUIT_PALETTE.indexOf(
        current as (typeof CIRCUIT_PALETTE)[number],
      );
      const nextIndex = (currentIndex + 1) % CIRCUIT_PALETTE.length;
      return CIRCUIT_PALETTE[nextIndex] ?? CIRCUIT_PALETTE[0];
    });
  };

  return (
    <div
      ref={artworkRef}
      aria-hidden="true"
      className={isIntro && !introFinished ? "intro" : undefined}
      data-brain-idle={
        (!isIntro || introFinished) && isArtworkVisible ? "" : undefined
      }
      onClick={cycleCircuitColor}
      style={
        circuitColor
          ? ({
              "--bc": circuitColor,
              "--bn": circuitColor,
            } as React.CSSProperties)
          : undefined
      }
      dangerouslySetInnerHTML={svgMarkup}
    />
  );
}

const BrainHeroBackground = memo(BrainHeroBackgroundComponent);
export default BrainHeroBackground;
