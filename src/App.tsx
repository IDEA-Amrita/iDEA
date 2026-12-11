import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import LandingPage from "./pages/landing/LandingPage";
import ThemeProvider from "./providers/ThemeProvider";
import AppErrorBoundary from "./components/AppErrorBoundary";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { ReactLenis, useLenis } from "lenis/react";

const AlumniPage = lazy(() => import("./pages/alumni/AlumniPage"));
const EventsPage = lazy(() => import("./pages/events/EventsPage"));

type Route = "landing" | "alumni" | "events" | `/events/${string}`;

function getRoute(): Route {
  if (typeof window === "undefined") return "landing";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (
    path === "/events" ||
    path === "/events/" ||
    (path === "/" && hash === "#events")
  ) {
    return "events";
  }
  if (path.startsWith("/events/"))
    return `/events/${path.slice(8).replace(/\/$/, "")}`;
  if (path === "/alumni" || path.startsWith("/alumni/") || hash === "#alumni") {
    return "alumni";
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
  const [route, setRoute] = useState(getRoute);

  useEffect(() => {
    const handleLocationChange = () => {
      setRoute(getRoute());
    };
    window.addEventListener("popstate", handleLocationChange);
    window.addEventListener("hashchange", handleLocationChange);
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.removeEventListener("hashchange", handleLocationChange);
    };
  }, []);

  const navigateToPage = useCallback((page: "alumni" | "events") => {
    window.history.pushState({}, "", `/${page}`);
    setRoute(page);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const navigateToLanding = useCallback((section = "team") => {
    window.history.pushState({}, "", `/#${section}`);
    setRoute("landing");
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
          {route === "landing" ? (
            <LandingPage
              onNavigateAlumni={() => {
                navigateToPage("alumni");
              }}
              onNavigateEvents={() => {
                navigateToPage("events");
              }}
            />
          ) : (
            <Suspense fallback={null}>
              {route !== "alumni" ? (
                <EventsPage
                  slug={route === "events" ? undefined : route.slice(8)}
                  onNavigate={navigateToLanding}
                />
              ) : (
                <AlumniPage
                  onBack={() => {
                    navigateToLanding("team");
                  }}
                  onNavigateHome={() => {
                    navigateToLanding("home");
                  }}
                />
              )}
            </Suspense>
          )}
        </ReactLenis>
      </AppErrorBoundary>
    </ThemeProvider>
  );
}
