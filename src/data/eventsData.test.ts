import { describe, expect, it } from "vitest";
import {
  eventFilters,
  eventsData,
  filterEventsByStatus,
  formatEventDate,
  getEventBySlug,
  sortEvents,
  type ClubEvent,
} from "./eventsData";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const SAFE_URL_PATTERN = /^(https?:\/\/|\/)/i;

function isValidCalendarDate(isoDate: string): boolean {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

const sampleFixture: readonly ClubEvent[] = [
  {
    id: "past-older",
    slug: "past-older-event",
    title: "Past Older Event",
    description: "An older past event.",
    date: "2025-02-10",
    venue: "Seminar Hall",
    status: "past",
    category: "Talk",
    recapUrl: "https://example.com/recap-older",
  },
  {
    id: "upcoming-later",
    slug: "upcoming-later-event",
    title: "Upcoming Later Event",
    description: "A later upcoming event.",
    date: "2027-05-20",
    venue: "Innovation Lab",
    status: "upcoming",
    category: "Hackathon",
    registrationUrl: "https://example.com/register-later",
  },
  {
    id: "past-recent",
    slug: "past-recent-event",
    title: "Past Recent Event",
    description: "A more recent past event.",
    date: "2026-01-15",
    venue: "Online",
    status: "past",
    category: "Workshop",
    slidesUrl: "https://example.com/slides-recent",
  },
  {
    id: "upcoming-soonest",
    slug: "upcoming-soonest-event",
    title: "Upcoming Soonest Event",
    description: "The soonest upcoming event.",
    date: "2027-01-08",
    venue: "Auditorium",
    status: "upcoming",
    category: "Showcase",
    registrationUrl: "https://example.com/register-soonest",
  },
];

describe("eventsData", () => {
  it("provides at least four events with at least two upcoming and two past", () => {
    expect(eventsData.length).toBeGreaterThanOrEqual(4);
    const upcoming = eventsData.filter((event) => event.status === "upcoming");
    const past = eventsData.filter((event) => event.status === "past");
    expect(upcoming.length).toBeGreaterThanOrEqual(2);
    expect(past.length).toBeGreaterThanOrEqual(2);
  });

  it("enforces unique IDs, unique URL-friendly slugs, and required fields", () => {
    const ids = new Set<string>();
    const slugs = new Set<string>();

    for (const event of eventsData) {
      expect(event.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(event.id)).toBe(false);
      ids.add(event.id);

      expect(event.slug.trim().length).toBeGreaterThan(0);
      expect(event.slug).toMatch(SLUG_PATTERN);
      expect(slugs.has(event.slug)).toBe(false);
      slugs.add(event.slug);

      expect(event.title.trim().length).toBeGreaterThan(0);
      expect(event.description.trim().length).toBeGreaterThan(0);
      expect(event.venue.trim().length).toBeGreaterThan(0);
      expect(event.category.trim().length).toBeGreaterThan(0);
      expect(isValidCalendarDate(event.date)).toBe(true);
    }
  });

  it("uses safe URLs for all optional link and poster fields", () => {
    for (const event of eventsData) {
      for (const url of [
        event.registrationUrl,
        event.recapUrl,
        event.slidesUrl,
        event.poster,
      ]) {
        if (url !== undefined) {
          expect(url.trim().length).toBeGreaterThan(0);
          expect(url).toMatch(SAFE_URL_PATTERN);
        }
      }
    }

    const upcomingWithRegister = eventsData.filter(
      (event) => event.status === "upcoming" && Boolean(event.registrationUrl),
    );
    const pastWithRecapOrSlides = eventsData.filter(
      (event) =>
        event.status === "past" && Boolean(event.recapUrl || event.slidesUrl),
    );
    expect(upcomingWithRegister.length).toBeGreaterThan(0);
    expect(pastWithRecapOrSlides.length).toBeGreaterThan(0);
  });

  it("exports ordered eventFilters for All, Upcoming, and Past", () => {
    expect(eventFilters).toEqual([
      { id: "all", label: "All" },
      { id: "upcoming", label: "Upcoming" },
      { id: "past", label: "Past" },
    ]);
  });

  describe("sortEvents", () => {
    it("places upcoming before past (upcoming ascending, past descending) without mutating input", () => {
      const originalOrder = sampleFixture.map((event) => event.id);
      const sorted = sortEvents(sampleFixture);

      expect(sampleFixture.map((event) => event.id)).toEqual(originalOrder);
      expect(sorted).not.toBe(sampleFixture);
      expect(sorted.map((event) => event.id)).toEqual([
        "upcoming-soonest",
        "upcoming-later",
        "past-recent",
        "past-older",
      ]);
    });
  });

  describe("filterEventsByStatus", () => {
    it("returns sorted events for all, upcoming, and past without mutating input", () => {
      const originalOrder = sampleFixture.map((event) => event.id);

      expect(
        filterEventsByStatus(sampleFixture, "all").map((event) => event.id),
      ).toEqual([
        "upcoming-soonest",
        "upcoming-later",
        "past-recent",
        "past-older",
      ]);

      expect(
        filterEventsByStatus(sampleFixture, "upcoming").map(
          (event) => event.id,
        ),
      ).toEqual(["upcoming-soonest", "upcoming-later"]);

      expect(
        filterEventsByStatus(sampleFixture, "past").map((event) => event.id),
      ).toEqual(["past-recent", "past-older"]);

      expect(sampleFixture.map((event) => event.id)).toEqual(originalOrder);
    });
  });

  describe("formatEventDate", () => {
    it("deterministically formats YYYY-MM-DD dates without timezone shift", () => {
      expect(formatEventDate("2026-09-18")).toBe("Sep 18, 2026");
      expect(formatEventDate("2026-01-01")).toBe("Jan 1, 2026");
      expect(formatEventDate("2025-12-31")).toBe("Dec 31, 2025");
    });

    it("returns non-ISO strings unchanged", () => {
      expect(formatEventDate("TBD")).toBe("TBD");
    });
  });

  describe("getEventBySlug", () => {
    it("finds matching events by slug and returns undefined when absent", () => {
      const first = eventsData[0]!;
      expect(getEventBySlug(first.slug)).toEqual(first);
      expect(getEventBySlug("upcoming-later-event", sampleFixture)).toEqual(
        sampleFixture[1],
      );
      expect(getEventBySlug("non-existent-event-slug")).toBeUndefined();
    });
  });
});
