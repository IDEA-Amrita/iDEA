import { useEffect, type MouseEvent } from "react";
import { BsArrowLeft } from "react-icons/bs";
import Footer from "../../components/Footer";
import ThemeToggle from "../../components/ThemeToggle";
import { eventsData } from "../../data/eventsData";
import isModifiedClick from "../../utils/isModifiedClick";
import EventListings from "./EventListings";
import styles from "./EventsPage.module.css";

export default function EventsPage({
  onNavigateHome,
}: { onNavigateHome?: () => void } = {}) {
  useEffect(() => {
    function scrollToEvent() {
      const slug = window.location.hash.slice(1);
      const event = eventsData.find((entry) => entry.slug === slug);
      const card = event && document.getElementById(event.slug);

      // A direct visit can arrive before React has mounted the lazy-loaded cards.
      if (card) card.scrollIntoView({ block: "start", behavior: "instant" });
      else window.scrollTo({ top: 0, behavior: "instant" });
    }

    scrollToEvent();
    window.addEventListener("hashchange", scrollToEvent);
    return () => {
      window.removeEventListener("hashchange", scrollToEvent);
    };
  }, []);

  function handleHome(event: MouseEvent<HTMLAnchorElement>) {
    if (!onNavigateHome || isModifiedClick(event)) return;
    event.preventDefault();
    onNavigateHome();
  }

  return (
    <>
      <header className={styles.topBar}>
        <a href="/#home" className={styles.backLink} onClick={handleHome}>
          <BsArrowLeft aria-hidden="true" />
          Back to Home
        </a>
        <a href="/#home" className={styles.wordmark} onClick={handleHome}>
          iDEA
        </a>
        <ThemeToggle standalone />
      </header>
      <main className={styles.page}>
        <div className={styles.intro}>
          <p className={styles.kicker}>Workshops · Hackathons · Talks</p>
          <h1 className={styles.title}>Events</h1>
          <p className={styles.summary}>
            Discover the workshops, hackathons and conversations that bring our
            innovation community together.
          </p>
          <p className={styles.sampleNotice}>
            These sample listings illustrate the kinds of events iDEA hosts.
            Dates and venues shown are examples.
          </p>
        </div>
        <EventListings />
      </main>
      <Footer standalone />
    </>
  );
}
