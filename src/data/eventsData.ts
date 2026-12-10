export type EventStatus = "upcoming" | "past";

export type EventFilter = "all" | EventStatus;

export type EventCategory =
  "Workshop" | "Hackathon" | "Talk" | "Meetup" | "Showcase" | (string & {});

export interface ClubEvent {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  /** ISO 8601 calendar date `YYYY-MM-DD` (e.g. "2026-09-18") for deterministic formatting & sorting. */
  readonly date: string;
  /** Optional display time or window (e.g. "2:00 PM - 5:00 PM IST"). */
  readonly time?: string | undefined;
  readonly venue: string;
  readonly status: EventStatus;
  readonly category: EventCategory;
  /** Registration link (primarily for upcoming events). */
  readonly registrationUrl?: string | undefined;
  /** Recap, summary post, or recording link (primarily for past events). */
  readonly recapUrl?: string | undefined;
  /** Optional slides / deck link (primarily for past events). */
  readonly slidesUrl?: string | undefined;
  /** Optional poster image path under `/public` (e.g. "/events/poster.webp") or external URL. */
  readonly poster?: string | undefined;
}

export const eventsData: readonly ClubEvent[] = [
  {
    id: "evt-spring-build-sprint-2027",
    slug: "spring-build-sprint-2027",
    title: "iDEA Spring Build Sprint",
    description:
      "A 24-hour student product hackathon where cross-disciplinary teams take raw problem statements from prototype to live demo with mentor office hours.",
    date: "2027-02-14",
    time: "9:00 AM IST onwards",
    venue: "AB3 Innovation Lab, Amrita Vishwa Vidyapeetham, Coimbatore",
    status: "upcoming",
    category: "Hackathon",
    registrationUrl: "https://github.com/IDEA-Amrita",
  },
  {
    id: "evt-fullstack-ts-workshop-2027",
    slug: "fullstack-typescript-systems-workshop",
    title: "Type-Safe Web Architecture Workshop",
    description:
      "Hands-on technical session covering strict TypeScript patterns, accessible UI primitives, and shipping fast React applications without bloat.",
    date: "2027-01-24",
    time: "2:00 PM - 5:00 PM IST",
    venue: "Online (Discord & YouTube Live)",
    status: "upcoming",
    category: "Workshop",
    registrationUrl: "https://github.com/IDEA-Amrita/iDEA",
  },
  {
    id: "evt-open-source-showcase-2026",
    slug: "amrita-open-source-showcase-2026",
    title: "Campus Open Source & Project Showcase",
    description:
      "Student builders presented semester-long open-source tools, campus utilities, and developer workflows built across iDEA project squads.",
    date: "2026-10-18",
    time: "3:30 PM - 6:00 PM IST",
    venue: "Sudhamani Hall, Amrita Vishwa Vidyapeetham, Coimbatore",
    status: "past",
    category: "Showcase",
    recapUrl: "https://github.com/IDEA-Amrita",
    slidesUrl: "https://github.com/IDEA-Amrita/iDEA",
  },
  {
    id: "evt-systems-design-talk-2026",
    slug: "alumni-systems-engineering-talk",
    title: "From Campus Projects to Production Systems",
    description:
      "Interactive fireside talk with iDEA alumni engineers on architecture trade-offs, debugging under load, and building strong open-source portfolios.",
    date: "2026-09-12",
    time: "6:00 PM - 7:30 PM IST",
    venue: "Online (Google Meet)",
    status: "past",
    category: "Talk",
    recapUrl: "https://github.com/IDEA-Amrita",
    slidesUrl: "https://github.com/IDEA-Amrita",
  },
  {
    id: "evt-freshers-build-meetup-2026",
    slug: "idea-kickoff-community-meetup-2026",
    title: "iDEA Kickoff & Idea Pitch Meetup",
    description:
      "Welcome meetup for incoming builders to pitch project ideas, form peer study groups, and pick their first starter issues on club repositories.",
    date: "2026-08-22",
    time: "4:00 PM - 5:45 PM IST",
    venue: "AB1 Seminar Hall 2, Amrita Vishwa Vidyapeetham, Coimbatore",
    status: "past",
    category: "Meetup",
    recapUrl: "https://github.com/IDEA-Amrita/iDEA",
  },
];

export const eventFilters: readonly {
  readonly id: EventFilter;
  readonly label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
];

export function sortEvents(events: readonly ClubEvent[]): readonly ClubEvent[] {
  return [...events].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "upcoming" ? -1 : 1;
    }
    if (a.status === "upcoming") {
      return a.date.localeCompare(b.date);
    }
    return b.date.localeCompare(a.date);
  });
}

export function filterEventsByStatus(
  events: readonly ClubEvent[],
  filter: EventFilter,
): readonly ClubEvent[] {
  if (filter === "all") {
    return sortEvents(events);
  }
  return sortEvents(events.filter((event) => event.status === filter));
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatEventDate(isoDate: string): string {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    return isoDate;
  }

  const yearStr = match[1];
  const monthStr = match[2];
  const dayStr = match[3];
  if (!yearStr || !monthStr || !dayStr) {
    return isoDate;
  }

  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return isoDate;
  }

  const monthName = MONTH_NAMES[month - 1];
  if (!monthName) {
    return isoDate;
  }

  return `${monthName} ${String(day)}, ${yearStr}`;
}

export function getEventBySlug(
  slug: string,
  events: readonly ClubEvent[] = eventsData,
): ClubEvent | undefined {
  return events.find((event) => event.slug === slug);
}
