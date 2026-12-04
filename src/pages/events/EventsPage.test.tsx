import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, within } from "../../test/render";
import { eventsData, type ClubEvent } from "../../data/eventsData";
import EventsPage from "./EventsPage";

const archivedEvent: ClubEvent = {
  id: "archive-1",
  slug: "build-session",
  title: "Build session",
  description: "A hands-on session.",
  category: "Workshop",
  venue: "Online",
  date: "2026-12-12",
  status: "past",
};

describe("EventsPage", () => {
  it("renders the event data in the correct sections with unique shareable links", () => {
    renderWithProviders(<EventsPage events={[...eventsData].reverse()} />);
    expect(new Set(eventsData.map((event) => event.id)).size).toBe(
      eventsData.length,
    );
    expect(new Set(eventsData.map((event) => event.slug)).size).toBe(
      eventsData.length,
    );
    for (const event of eventsData) {
      const section = screen.getByRole("region", {
        name: event.status === "upcoming" ? "Upcoming events" : "Past events",
      });
      const card = within(section).getByRole("article", { name: event.title });
      const listing = within(card);
      expect(event.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(new Date(event.date).toISOString().slice(0, 10)).toBe(event.date);
      expect(card).toHaveAttribute("id", event.slug);
      expect(listing.getByRole("link", { name: event.title })).toHaveAttribute(
        "href",
        `/events#${event.slug}`,
      );
      expect(listing.getByText(event.description)).toBeVisible();
      expect(listing.getByText(event.category)).toBeVisible();
      expect(listing.getByText(event.venue)).toBeVisible();
      expect(listing.getByRole("time")).toHaveAttribute("datetime", event.date);
      if (event.isSample)
        expect(listing.getByText("Sample event")).toBeVisible();
    }
    const dates = (sectionName: string) =>
      within(screen.getByRole("region", { name: sectionName }))
        .queryAllByRole("time")
        .map((time) => time.getAttribute("datetime"));
    const upcoming = dates("Upcoming events");
    const past = dates("Past events");
    expect(upcoming).toEqual([...upcoming].sort());
    expect(past).toEqual([...past].sort().reverse());
  });

  it("renders supplied registration and archive resources on their own cards", () => {
    const events: ClubEvent[] = [
      {
        ...archivedEvent,
        id: "next-1",
        slug: "next-build",
        status: "upcoming",
        registrationUrl: "https://example.org/register",
      },
      {
        ...archivedEvent,
        recapUrl: "https://example.org/recap",
        slidesUrl: "https://example.org/slides",
      },
    ];
    renderWithProviders(<EventsPage events={events} />);
    const next = within(
      screen.getByRole("region", { name: "Upcoming events" }),
    );
    const past = within(screen.getByRole("region", { name: "Past events" }));
    expect(
      next.getByRole("link", { name: /Register for Build session/ }),
    ).toHaveAttribute("href", "https://example.org/register");
    expect(
      past.getByRole("link", { name: /Read recap for Build session/ }),
    ).toHaveAttribute("href", "https://example.org/recap");
    expect(
      past.getByRole("link", { name: /View slides for Build session/ }),
    ).toHaveAttribute("href", "https://example.org/slides");
    expect(screen.queryByText("Sample event")).not.toBeInTheDocument();
  });

  it("leaves the archive accessible when nothing is scheduled", () => {
    const { rerender } = renderWithProviders(
      <EventsPage events={[archivedEvent]} />,
    );
    expect(screen.getByText("No upcoming events are scheduled.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Past events" })).toHaveAttribute(
      "href",
      "/events#past-events",
    );
    expect(
      within(screen.getByRole("region", { name: "Past events" })).getByRole(
        "article",
        { name: archivedEvent.title },
      ),
    ).toBeVisible();
    rerender(<EventsPage events={[]} />);
    expect(
      screen.getByText("No past events have been added yet."),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Past events" }),
    ).not.toBeInTheDocument();
  });

  it("focuses a shared event when the lazy-loaded page mounts", () => {
    window.history.replaceState(null, "", `/events#${archivedEvent.slug}`);
    renderWithProviders(<EventsPage events={[archivedEvent]} />);
    expect(
      screen.getByRole("article", { name: archivedEvent.title }),
    ).toHaveFocus();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/#home",
    );
  });
});
