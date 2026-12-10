import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  renderWithProviders,
  screen,
  within,
} from "../../test/render";
import {
  eventsData,
  filterEventsByStatus,
  formatEventDate,
  type ClubEvent,
} from "../../data/eventsData";
import EventsPage from "./EventsPage";

describe("EventsPage", () => {
  beforeEach(() => {
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
  });

  it("renders the Events heading and invokes onBack when Back to Home is clicked", async () => {
    const handleBack = vi.fn();
    const { user } = renderWithProviders(<EventsPage onBack={handleBack} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Events" }),
    ).toBeInTheDocument();

    const backButton = screen.getByRole("button", { name: "Back to Home" });
    await user.click(backButton);
    expect(handleBack).toHaveBeenCalledTimes(1);
  });

  it("renders all upcoming and past events under the default All filter", () => {
    renderWithProviders(<EventsPage />);

    const allTab = screen.getByRole("tab", { name: /All/i });
    const upcomingTab = screen.getByRole("tab", { name: /Upcoming/i });
    const pastTab = screen.getByRole("tab", { name: /Past/i });

    expect(allTab).toHaveAttribute("aria-selected", "true");
    expect(upcomingTab).toHaveAttribute("aria-selected", "false");
    expect(pastTab).toHaveAttribute("aria-selected", "false");

    const upcomingEvents = filterEventsByStatus(eventsData, "upcoming");
    const pastEvents = filterEventsByStatus(eventsData, "past");

    expect(allTab.textContent).toContain(String(eventsData.length));
    expect(upcomingTab.textContent).toContain(String(upcomingEvents.length));
    expect(pastTab.textContent).toContain(String(pastEvents.length));

    for (const event of eventsData) {
      const card = document.getElementById(event.slug);
      expect(card).toBeInTheDocument();
      expect(
        within(card!).getByRole("heading", { name: event.title }),
      ).toBeInTheDocument();
    }
  });

  it("switches displayed events and aria-selected state across All, Upcoming, and Past tabs", async () => {
    const { user } = renderWithProviders(<EventsPage />);

    const allTab = screen.getByRole("tab", { name: /All/i });
    const upcomingTab = screen.getByRole("tab", { name: /Upcoming/i });
    const pastTab = screen.getByRole("tab", { name: /Past/i });

    const upcomingEvents = filterEventsByStatus(eventsData, "upcoming");
    const pastEvents = filterEventsByStatus(eventsData, "past");

    await user.click(upcomingTab);
    expect(upcomingTab).toHaveAttribute("aria-selected", "true");
    expect(allTab).toHaveAttribute("aria-selected", "false");
    expect(pastTab).toHaveAttribute("aria-selected", "false");

    for (const event of upcomingEvents) {
      expect(document.getElementById(event.slug)).toBeInTheDocument();
    }
    for (const event of pastEvents) {
      expect(document.getElementById(event.slug)).not.toBeInTheDocument();
    }

    await user.click(pastTab);
    expect(pastTab).toHaveAttribute("aria-selected", "true");
    expect(upcomingTab).toHaveAttribute("aria-selected", "false");

    for (const event of pastEvents) {
      expect(document.getElementById(event.slug)).toBeInTheDocument();
    }
    for (const event of upcomingEvents) {
      expect(document.getElementById(event.slug)).not.toBeInTheDocument();
    }

    await user.click(allTab);
    expect(allTab).toHaveAttribute("aria-selected", "true");
    for (const event of eventsData) {
      expect(document.getElementById(event.slug)).toBeInTheDocument();
    }
  });

  it("renders card details, semantic time element, slug anchor, and safe action links", () => {
    renderWithProviders(<EventsPage />);

    for (const event of eventsData) {
      const card = document.getElementById(event.slug);
      expect(card).not.toBeNull();
      const cardScope = within(card!);

      expect(
        cardScope.getByRole("heading", { name: event.title }),
      ).toBeInTheDocument();

      const timeEl = card!.querySelector("time");
      expect(timeEl).not.toBeNull();
      expect(timeEl).toHaveAttribute("dateTime", event.date);
      expect(timeEl?.textContent).toContain(formatEventDate(event.date));

      expect(cardScope.getByText(event.venue)).toBeInTheDocument();
      expect(cardScope.getByText(event.category)).toBeInTheDocument();
      expect(cardScope.getByText(event.description)).toBeInTheDocument();

      if (event.status === "upcoming" && event.registrationUrl) {
        const registerLink = cardScope.getByRole("link", {
          name: new RegExp(`Register.*${event.title}|^Register$`, "i"),
        });
        expect(registerLink).toHaveAttribute("href", event.registrationUrl);
        if (event.registrationUrl.startsWith("http")) {
          expect(registerLink).toHaveAttribute("target", "_blank");
          expect(registerLink).toHaveAttribute("rel", "noopener noreferrer");
        }
      }

      if (event.status === "past" && event.recapUrl) {
        const recapLink = cardScope.getByRole("link", {
          name: new RegExp(`recap.*${event.title}|^Recap$`, "i"),
        });
        expect(recapLink).toHaveAttribute("href", event.recapUrl);
        if (event.recapUrl.startsWith("http")) {
          expect(recapLink).toHaveAttribute("target", "_blank");
          expect(recapLink).toHaveAttribute("rel", "noopener noreferrer");
        }
      }

      if (event.slidesUrl) {
        const slidesLink = cardScope.getByRole("link", {
          name: new RegExp(`slides.*${event.title}|^Slides$`, "i"),
        });
        expect(slidesLink).toHaveAttribute("href", event.slidesUrl);
        if (event.slidesUrl.startsWith("http")) {
          expect(slidesLink).toHaveAttribute("target", "_blank");
          expect(slidesLink).toHaveAttribute("rel", "noopener noreferrer");
        }
      }
    }
  });

  it("resets active filter to All and scrolls to the target card when a #<slug> hash matches a hidden event", async () => {
    const pastEvent = filterEventsByStatus(eventsData, "past")[0]!;
    const { user } = renderWithProviders(<EventsPage />);

    await user.click(screen.getByRole("tab", { name: /Upcoming/i }));
    expect(document.getElementById(pastEvent.slug)).not.toBeInTheDocument();

    window.history.replaceState(null, "", `/events#${pastEvent.slug}`);
    act(() => {
      window.dispatchEvent(new Event("hashchange"));
    });

    expect(screen.getByRole("tab", { name: /All/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const targetCard = document.getElementById(pastEvent.slug);
    expect(targetCard).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("passes axe-core automated accessibility checks with zero violations", async () => {
    const { container } = renderWithProviders(<EventsPage />);
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});

describe("EventsPage edge cases", () => {
  afterEach(() => {
    vi.doUnmock("../../data/eventsData");
    vi.resetModules();
  });

  async function renderWithCustomEvents(customEvents: readonly ClubEvent[]) {
    vi.resetModules();
    vi.doMock("../../data/eventsData", async (importOriginal) => {
      const actual =
        await importOriginal<typeof import("../../data/eventsData")>();
      return {
        ...actual,
        eventsData: customEvents,
        getEventBySlug: (
          slug: string,
          events: readonly ClubEvent[] = customEvents,
        ) => actual.getEventBySlug(slug, events),
      };
    });

    const [{ default: MockedEventsPage }, { renderWithProviders: renderFn }] =
      await Promise.all([import("./EventsPage"), import("../../test/render")]);

    return renderFn(<MockedEventsPage />);
  }

  it("renders optional poster image, handles error fallback without broken img, and omits poster cleanly when absent", async () => {
    const customEvents: readonly ClubEvent[] = [
      {
        id: "with-poster",
        slug: "with-poster-event",
        title: "Poster Workshop",
        description: "Has an optional poster image.",
        date: "2026-10-10",
        venue: "Lab 1",
        status: "upcoming",
        category: "Workshop",
        registrationUrl: "https://example.com/register",
        poster: "/events/poster-workshop.webp",
      },
      {
        id: "without-poster",
        slug: "without-poster-event",
        title: "No Poster Talk",
        description: "Omits optional poster image.",
        date: "2025-11-12",
        venue: "Main Hall",
        status: "past",
        category: "Talk",
        recapUrl: "https://example.com/recap",
        slidesUrl: "https://example.com/slides",
      },
    ];

    await renderWithCustomEvents(customEvents);

    const posterCard = document.getElementById("with-poster-event")!;
    const posterImg = within(posterCard).getByRole("img", {
      name: /Poster Workshop/i,
    });
    expect(posterImg).toHaveAttribute("src", "/events/poster-workshop.webp");

    fireEvent.error(posterImg);
    expect(
      within(posterCard).queryByRole("img", { name: /Poster Workshop/i }),
    ).not.toBeInTheDocument();

    const noPosterCard = document.getElementById("without-poster-event")!;
    expect(noPosterCard.querySelector("img")).toBeNull();
    const slidesLink = within(noPosterCard).getByRole("link", {
      name: /Slides/i,
    });
    expect(slidesLink).toHaveAttribute("href", "https://example.com/slides");
    expect(slidesLink).toHaveAttribute("target", "_blank");
    expect(slidesLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("ignores unsafe javascript: URLs and renders an accessible empty filter state", async () => {
    const customEvents: readonly ClubEvent[] = [
      {
        id: "past-only",
        slug: "past-only-event",
        title: "Past Only Session",
        description: "Only past event in dataset.",
        date: "2025-09-01",
        venue: "Online",
        status: "past",
        category: "Meetup",
        recapUrl: "javascript:alert(1)",
        slidesUrl: "javascript:void(0)",
        poster: "javascript:alert(2)",
      },
    ];

    const { user } = await renderWithCustomEvents(customEvents);

    const pastCard = document.getElementById("past-only-event")!;
    expect(within(pastCard).queryByRole("link")).not.toBeInTheDocument();
    expect(pastCard.querySelector("img")).toBeNull();

    await user.click(screen.getByRole("tab", { name: /Upcoming/i }));
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("rejects backslash protocol-relative URLs such as /\\evil.com", async () => {
    const customEvents: readonly ClubEvent[] = [
      {
        id: "backslash-url",
        slug: "backslash-url-event",
        title: "Backslash Protocol Relative Test",
        description: "Verifies /\\evil.com is rejected.",
        date: "2027-03-10",
        venue: "Online",
        status: "upcoming",
        category: "Workshop",
        registrationUrl: "/\\evil.com",
        slidesUrl: "/\\evil.com/slides",
        poster: "/\\evil.com/poster.png",
      },
      {
        id: "backslash-past-url",
        slug: "backslash-past-url-event",
        title: "Backslash Past Recap Test",
        description: "Verifies /\\evil.com recapUrl is rejected.",
        date: "2026-03-10",
        venue: "Online",
        status: "past",
        category: "Talk",
        recapUrl: "/\\evil.com/recap",
      },
    ];

    await renderWithCustomEvents(customEvents);

    const upcomingCard = document.getElementById("backslash-url-event")!;
    expect(within(upcomingCard).queryAllByRole("link")).toEqual([]);
    expect(upcomingCard.querySelector("img")).toBeNull();

    const pastCard = document.getElementById("backslash-past-url-event")!;
    expect(within(pastCard).queryAllByRole("link")).toEqual([]);
  });
});
