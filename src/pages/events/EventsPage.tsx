import { useEffect, type MouseEvent } from "react";
import { ButtonLink } from "../../components/Button";
import Footer, { type FooterProps } from "../../components/Footer";
import ThemeToggle from "../../components/ThemeToggle";
import { eventsData, type ClubEvent } from "../../data/eventsData";
import isModifiedClick from "../../utils/isModifiedClick";
import frame from "../StandalonePage.module.css";
import styles from "./EventsPage.module.css";

const eventDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "long",
  timeZone: "UTC",
});

function EventActions({ event }: { event: ClubEvent }) {
  return (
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
  );
}

function EventDateline({ event }: { event: ClubEvent }) {
  return (
    <div className={styles.dateline}>
      <time dateTime={event.date}>
        {eventDate.format(new Date(event.date))}
      </time>
      {event.isSample && <span className={styles.sample}>Sample event</span>}
    </div>
  );
}

function EventTags({ event }: { event: ClubEvent }) {
  return (
    <p className={styles.category}>
      <span>{event.category}</span>
      <span aria-hidden="true">·</span>
      <span>
        {event.status === "upcoming" ? "Upcoming event" : "Past event"}
      </span>
    </p>
  );
}

function EventCard({ event }: { event: ClubEvent }) {
  return (
    <article
      id={event.slug}
      aria-labelledby={`${event.slug}-title`}
      tabIndex={-1}
      className={styles.card}
    >
      <EventDateline event={event} />
      {event.poster && (
        <img
          className={styles.poster}
          src={event.poster}
          alt=""
          loading="lazy"
        />
      )}
      <div className={styles.details}>
        <EventTags event={event} />
        <h3 className={styles.eventTitle} id={`${event.slug}-title`}>
          <a href={`/events/${event.slug}`}>{event.title}</a>
        </h3>
        <p className={styles.venue}>{event.venue}</p>
        <p className={styles.description}>{event.description}</p>
        <EventActions event={event} />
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

function EventStory({ event }: { event: ClubEvent }) {
  return (
    <article className={styles.story}>
      <EventDateline event={event} />
      <EventTags event={event} />
      <h1>{event.title}</h1>
      <p className={styles.venue}>{event.venue}</p>
      <p>{event.description}</p>
      {event.illustration && (
        <figure>
          <img
            src={event.illustration.src}
            alt={event.illustration.alt}
            width={1120}
            height={520}
          />
          <figcaption>{event.illustration.caption}</figcaption>
        </figure>
      )}
      {event.overview && <p>{event.overview}</p>}
      <EventActions event={event} />
    </article>
  );
}

interface EventsPageProps {
  slug?: string | undefined;
  events?: readonly ClubEvent[];
  onNavigate?: FooterProps["onNavigate"];
}

export default function EventsPage({
  slug,
  events = eventsData,
  onNavigate,
}: EventsPageProps) {
  const selected = events.find((event) => event.slug === slug);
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

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${selected?.title ?? (slug ? "Event not found" : "Events")} | iDEA`;
    return () => {
      document.title = previousTitle;
    };
  }, [selected, slug]);

  function handleHome(event: MouseEvent<HTMLAnchorElement>) {
    if (!onNavigate || isModifiedClick(event)) return;
    event.preventDefault();
    onNavigate("home");
  }

  return (
    <>
      <main className={frame.page}>
        <header className={frame.topBar}>
          <a
            className={frame.backButton}
            href={
              slug
                ? selected
                  ? `/events#${selected.slug}`
                  : "/events"
                : "/#home"
            }
            onClick={slug ? undefined : handleHome}
          >
            <span aria-hidden="true">←</span>{" "}
            {slug ? "Back to events" : "Back to home"}
          </a>
          <a className={frame.brandLink} href="/#home" onClick={handleHome}>
            iDEA
          </a>
          <ThemeToggle standalone />
        </header>
        <div className={styles.content}>
          {slug ? (
            selected ? (
              <EventStory event={selected} />
            ) : (
              <h1>Event not found</h1>
            )
          ) : (
            <>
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
            </>
          )}
        </div>
      </main>
      <Footer onNavigate={onNavigate} />
    </>
  );
}
