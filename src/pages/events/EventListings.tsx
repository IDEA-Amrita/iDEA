import { ButtonLink } from "../../components/Button";
import {
  eventsData,
  type ClubEvent,
  type EventStatus,
} from "../../data/eventsData";
import styles from "./EventsPage.module.css";

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const upcomingEvents = eventsData
  .filter(({ status }) => status === "upcoming")
  .sort((a, b) => a.date.localeCompare(b.date));
const pastEvents = eventsData
  .filter(({ status }) => status === "past")
  .sort((a, b) => b.date.localeCompare(a.date));

function EventCard({ event, preview }: { event: ClubEvent; preview: boolean }) {
  const Heading = preview ? "h4" : "h3";
  const upcoming = event.status === "upcoming";
  const actions = upcoming
    ? [{ label: "Register", href: event.registrationLink }]
    : [
        { label: "Recap", href: event.recapLink },
        { label: "Slides", href: event.slidesLink },
      ];
  const availableActions = actions.filter(({ href }) => href);

  return (
    <article
      className={styles.card}
      id={preview ? `events-preview-${event.slug}` : event.slug}
    >
      {event.poster && (
        <img
          className={styles.poster}
          src={event.poster}
          alt={`Poster for ${event.title}`}
          loading="lazy"
          width={640}
          height={360}
        />
      )}
      <div className={styles.cardBody}>
        <div className={styles.cardLabels}>
          <span>{event.category}</span>
          <span className={styles.status} data-status={event.status}>
            {upcoming ? "Upcoming" : "Past"}
          </span>
        </div>
        <Heading className={styles.cardTitle}>{event.title}</Heading>
        <p className={styles.details}>
          <time dateTime={event.date}>
            {dateFormatter.format(new Date(event.date))}
          </time>
          <span>{event.venue}</span>
        </p>
        <p className={styles.description}>{event.description}</p>
        {availableActions.length > 0 && (
          <div className={styles.actions}>
            {availableActions.map(({ label, href }) => (
              <ButtonLink
                key={label}
                href={href}
                variant={upcoming ? "primary" : "default"}
                aria-label={`${label} · ${event.title}`}
              >
                {label}
              </ButtonLink>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

interface EventGroupProps {
  preview: boolean;
  status: EventStatus;
  title: string;
  events: readonly ClubEvent[];
  emptyMessage: string;
}

function EventGroup({
  preview,
  status,
  title,
  events,
  emptyMessage,
}: EventGroupProps) {
  const headingId = `${preview ? "events-preview" : "events"}-${status}-heading`;
  const Heading = preview ? "h3" : "h2";
  const visibleEvents = preview ? events.slice(0, 3) : events;

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <Heading className={styles.sectionTitle} id={headingId}>
        {title}
      </Heading>
      {visibleEvents.length > 0 ? (
        <div className={styles.grid}>
          {visibleEvents.map((event) => (
            <EventCard key={event.id} event={event} preview={preview} />
          ))}
        </div>
      ) : (
        <p className={styles.empty}>{emptyMessage}</p>
      )}
    </section>
  );
}

export default function EventListings({
  preview = false,
}: { preview?: boolean } = {}) {
  return (
    <>
      {preview && (
        <p className={styles.sampleNotice}>
          These sample listings illustrate the kinds of events iDEA hosts. Dates
          and venues shown are examples.
        </p>
      )}
      <EventGroup
        preview={preview}
        status="upcoming"
        title="Upcoming events"
        events={upcomingEvents}
        emptyMessage="No upcoming events announced. Check back soon for new opportunities."
      />
      <EventGroup
        preview={preview}
        status="past"
        title="Past events"
        events={pastEvents}
        emptyMessage="Past events and their resources will appear here."
      />
    </>
  );
}
