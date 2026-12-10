import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import LandingPage from "./pages/landing/LandingPage";
import ThemeProvider from "./providers/ThemeProvider";
import AppErrorBoundary from "./components/AppErrorBoundary";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { ReactLenis, useLenis } from "lenis/react";

const AlumniPage = lazy(() => import("./pages/alumni/AlumniPage"));
const EventsPage = lazy(() => import("./pages/events/EventsPage"));

type AppRoute = "landing" | "alumni" | "events";

function getRoute(): AppRoute {
  if (typeof window === "undefined") return "landing";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path === "/alumni" || path.startsWith("/alumni/") || hash === "#alumni") {
    return "alumni";
  }
  if (path === "/events" || path.startsWith("/events/") || hash === "#events") {
    return "events";
  }
  return "landing";
}

function LenisScrollTriggerSync({ enabled }: { enabled: boolean }) {
  const lenis = useLenis();
  useEffect(() => {
    if (!lenis || !enabled) return;
    if (import.meta.env.MODE === "test") return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    // Give Lenis a clock immediately, then hand it to GSAP once loaded.
    const tick = () => {
      lenis.raf(performance.now());
    };
    const fallback = () => {
      tick();
      frame = window.requestAnimationFrame(fallback);
    };
    let frame = window.requestAnimationFrame(fallback);
    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([{ gsap }, { ScrollTrigger }]) => {
        if (disposed) return;
        window.cancelAnimationFrame(frame);
        gsap.registerPlugin(ScrollTrigger);
        const unsubscribe = lenis.on("scroll", () => {
          ScrollTrigger.update();
        });
        gsap.ticker.add(tick, false, true);
        cleanup = () => {
          unsubscribe();
          gsap.ticker.remove(tick);
        };
      },
      () => {
        /* Keep the native frame loop if the animation bundle fails. */
      },
    );
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [lenis, enabled]);
  return null;
}

export default function App() {
  const reduceMotion = useReducedMotion();
  const [route, setRoute] = useState<AppRoute>(getRoute);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.location.hash.toLowerCase() === "#events"
    ) {
      window.history.replaceState({}, "", "/events");
    }

    const handleLocationChange = () => {
      const nextRoute = getRoute();
      if (
        nextRoute === "events" &&
        window.location.hash.toLowerCase() === "#events"
      ) {
        window.history.replaceState({}, "", "/events");
      }
      if (nextRoute === "landing" && window.location.hash === "") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      setRoute(nextRoute);
    };
    window.addEventListener("popstate", handleLocationChange);
    window.addEventListener("hashchange", handleLocationChange);
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.removeEventListener("hashchange", handleLocationChange);
    };
  }, []);

  const navigateToAlumni = useCallback(() => {
    window.history.pushState({}, "", "/alumni");
    setRoute("alumni");
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const navigateToEvents = useCallback(() => {
    window.history.pushState({}, "", "/events");
    setRoute("events");
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const navigateToLanding = useCallback((section = "team") => {
    window.history.pushState({}, "", `/#${section}`);
    setRoute("landing");
    if (section === "home") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, []);

  return (
    <ThemeProvider>
      <AppErrorBoundary>
        <ReactLenis
          root
          options={{
            autoRaf: false,
            smoothWheel: !reduceMotion,
            syncTouch: false,
            lerp: 0.23,
          }}
        >
          <LenisScrollTriggerSync enabled={!reduceMotion} />
          {route === "alumni" ? (
            <Suspense fallback={null}>
              <AlumniPage
                onBack={() => {
                  navigateToLanding("team");
                }}
                onNavigateHome={() => {
                  navigateToLanding("home");
                }}
              />
            </Suspense>
          ) : route === "events" ? (
            <Suspense fallback={null}>
              <EventsPage
                onBack={() => {
                  navigateToLanding("home");
                }}
                onNavigateHome={() => {
                  navigateToLanding("home");
                }}
                onNavigateSection={(section) => {
                  navigateToLanding(section);
                }}
              />
            </Suspense>
          ) : (
            <LandingPage
              onNavigateAlumni={navigateToAlumni}
              onNavigateEvents={navigateToEvents}
            />
          )}
        </ReactLenis>
      </AppErrorBoundary>
    </ThemeProvider>
  );
}
