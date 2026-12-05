import { useEffect, type MouseEvent } from "react";
import { ButtonLink } from "../../components/Button";
import Footer, { type FooterProps } from "../../components/Footer";
import ThemeToggle from "../../components/ThemeToggle";
import { eventsData, type ClubEvent } from "../../data/eventsData";
import isModifiedClick from "../../utils/isModifiedClick";
import frame from "../StandalonePage.module.css";
import styles from "./EventsPage.module.css";

const monthYear = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function EventCard({ event }: { event: ClubEvent }) {
  const date = new Date(event.date);
  return (
    <article
      id={event.slug}
      aria-labelledby={`${event.slug}-title`}
      tabIndex={-1}
      className={styles.card}
    >
      <div className={styles.dateline}>
        <time dateTime={event.date}>
          <strong>{date.getUTCDate()}</strong> {monthYear.format(date)}
        </time>
        {event.isSample && <span className={styles.sample}>Sample event</span>}
      </div>
      {event.poster && (
        <img
          className={styles.poster}
          src={event.poster}
          alt=""
          loading="lazy"
        />
      )}
      <div className={styles.details}>
        <p className={styles.category}>{event.category}</p>
        <h3 className={styles.eventTitle} id={`${event.slug}-title`}>
          <a href={`/events#${event.slug}`}>{event.title}</a>
        </h3>
        <p className={styles.venue}>{event.venue}</p>
        <p className={styles.description}>{event.description}</p>
        <div className={styles.actions}>
          {event.status === "upcoming" && event.registrationUrl && (
            <ButtonLink
              href={event.registrationUrl}
              variant="primary"
              aria-label={`Register for ${event.title}`}
            >
              Register
            </ButtonLink>
          )}
          {event.status === "past" && event.recapUrl && (
            <ButtonLink
              href={event.recapUrl}
              aria-label={`Read recap for ${event.title}`}
            >
              Read recap
            </ButtonLink>
          )}
          {event.status === "past" && event.slidesUrl && (
            <ButtonLink
              href={event.slidesUrl}
              aria-label={`View slides for ${event.title}`}
            >
              View slides
            </ButtonLink>
          )}
        </div>
      </div>
    </article>
  );
}

function EventSection({
  status,
  events,
}: {
  status: ClubEvent["status"];
  events: readonly ClubEvent[];
}) {
  const upcoming = status === "upcoming";
  const headingId = `${status}-events`;
  return (
    <section
      className={styles.section}
      aria-labelledby={headingId}
      data-status={status}
    >
      <h2 id={headingId} tabIndex={-1}>
        {upcoming ? "Upcoming events" : "Past events"}
      </h2>
      {events.length > 0 ? (
        <ul className={styles.grid}>
          {events.map((event) => (
            <li key={event.id}>
              <EventCard event={event} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>
          {upcoming
            ? "No upcoming events are scheduled."
            : "No past events have been added yet."}
        </p>
      )}
    </section>
  );
}

interface EventsPageProps {
  events?: readonly ClubEvent[];
  onNavigate?: FooterProps["onNavigate"];
}

export default function EventsPage({
  events = eventsData,
  onNavigate,
}: EventsPageProps) {
  const upcoming = events
    .filter((event) => event.status === "upcoming")
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = events
    .filter((event) => event.status === "past")
    .sort((a, b) => b.date.localeCompare(a.date));

  useEffect(() => {
    // The browser may look for the fragment before this lazy page has mounted.
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, []);

  function handleHome(event: MouseEvent<HTMLAnchorElement>) {
    if (!onNavigate || isModifiedClick(event)) return;
    event.preventDefault();
    onNavigate("home");
  }

  return (
    <>
      <main className={frame.page}>
        <header className={frame.topBar}>
          <a className={frame.backButton} href="/#home" onClick={handleHome}>
            <span aria-hidden="true">←</span> Back to home
          </a>
          <a className={frame.brandLink} href="/#home" onClick={handleHome}>
            iDEA
          </a>
          <ThemeToggle standalone />
        </header>
        <div className={styles.content}>
          <div className={styles.heading}>
            <h1>Events</h1>
            {past.length > 0 && (
              <a href="/events#past-events" className={styles.jump}>
                Past events <span aria-hidden="true">↓</span>
              </a>
            )}
          </div>
          <EventSection status="upcoming" events={upcoming} />
          <EventSection status="past" events={past} />
        </div>
      </main>
      <Footer onNavigate={onNavigate} />
    </>
  );
}
