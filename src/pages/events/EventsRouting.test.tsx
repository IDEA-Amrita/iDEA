import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../App";
import { eventsData, filterEventsByStatus } from "../../data/eventsData";

describe("Events routing and navigation", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lazy-loads and renders EventsPage when navigating directly to /events", async () => {
    window.history.replaceState(null, "", "/events");
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Events" }),
    ).toBeInTheDocument();
  });

  it("renders EventsPage when navigating directly to /#events", async () => {
    window.history.replaceState(null, "", "/#events");
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Events" }),
    ).toBeInTheDocument();
  });

  it("renders EventsPage and target event card for /events#<slug> deep links", async () => {
    const targetEvent = filterEventsByStatus(eventsData, "past")[0]!;
    window.history.replaceState(null, "", `/events#${targetEvent.slug}`);
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Events" }),
    ).toBeInTheDocument();
    expect(document.getElementById(targetEvent.slug)).toBeInTheDocument();
  });

  it("navigates from LandingPage Footer Events link to /events and renders EventsPage", async () => {
    window.history.replaceState(null, "", "/");
    const user = userEvent.setup();
    render(<App />);

    const footerNav = screen.getByRole("navigation", {
      name: "Footer navigation",
    });
    const eventsLink = within(footerNav).getByRole("link", { name: "Events" });
    await user.click(eventsLink);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Events" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/events");
  });

  it("returns from EventsPage Back to Home button to /#home landing page", async () => {
    window.history.replaceState(null, "", "/events");
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Events" });
    await user.click(screen.getByRole("button", { name: "Back to Home" }));

    expect(
      await screen.findByRole("heading", { name: "iDEA" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#home");
  });

  it("navigates from EventsPage Footer section link back to the landing page section", async () => {
    window.history.replaceState(null, "", "/events");
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole("heading", { level: 1, name: "Events" });
    const footerNav = screen.getByRole("navigation", {
      name: "Footer navigation",
    });
    await user.click(within(footerNav).getByRole("link", { name: "About" }));

    expect(
      await screen.findByRole("heading", { name: "iDEA" }),
    ).toBeInTheDocument();
    expect(document.getElementById("about")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#about");
  });
});
