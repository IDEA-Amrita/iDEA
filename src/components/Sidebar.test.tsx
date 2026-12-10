import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, within } from "../test/render";
import Sidebar from "./Sidebar";

describe("Section navigation", () => {
  it("places Events between Projects and Contribute and counts seven sections", async () => {
    const onNavigate = vi.fn();
    const { user } = renderWithProviders(
      <Sidebar activeSection="team" onNavigate={onNavigate} />,
    );
    const nav = screen.getByRole("navigation", { name: "Section navigation" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Home",
      "About",
      "Team",
      "Projects",
      "Events",
      "Contribute",
      "FAQ",
    ]);
    const events = within(nav).getByRole("link", { name: "Events" });
    expect(events).toHaveAttribute("href", "#events-preview");
    expect(events).not.toHaveAttribute("aria-current");
    expect(within(nav).getByText("3 of 7")).toBeInTheDocument();
    const team = within(nav).getByRole("link", { name: "Team" });
    expect(team).toHaveAttribute("aria-current", "location");
    team.focus();
    await user.keyboard("{Enter}");
    expect(onNavigate).toHaveBeenLastCalledWith("team");

    for (const [name, id] of [
      ["Home", "home"],
      ["About", "about"],
      ["Team", "team"],
      ["Projects", "projects"],
      ["Events", "events-preview"],
      ["Contribute", "contribute"],
      ["FAQ", "faq"],
    ] as const) {
      const section = within(nav).getByRole("link", { name });
      expect(section).toHaveAttribute("href", `#${id}`);
      await user.click(section);
      expect(onNavigate).toHaveBeenLastCalledWith(id);
    }
  });

  it("positions the orb on Events, Contribute, and FAQ using their own dots", () => {
    const onNavigate = vi.fn();
    const { rerender } = renderWithProviders(
      <Sidebar activeSection="projects" onNavigate={onNavigate} />,
    );
    const list = screen.getByRole("list");
    const listRect = vi
      .spyOn(list, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(10, 20));
    const dots = within(list)
      .getAllByRole("link")
      .map((link, index) =>
        vi
          .spyOn(link.querySelector("span")!, "getBoundingClientRect")
          .mockReturnValue(new DOMRect(12, 20 + index * 30, 6, 8)),
      );

    for (const [id, name, progress, orbY] of [
      ["events-preview", "Events", "5 of 7", "124px"],
      ["contribute", "Contribute", "6 of 7", "154px"],
      ["faq", "FAQ", "7 of 7", "184px"],
    ] as const) {
      rerender(<Sidebar activeSection={id} onNavigate={onNavigate} />);
      expect(list.querySelector('[aria-current="location"]')).toBe(
        within(list).getByRole("link", { name }),
      );
      expect(screen.getByText(progress)).toBeInTheDocument();
      expect(list.style.getPropertyValue("--orb-y")).toBe(orbY);
    }

    dots.forEach((dot) => dot.mockRestore());
    listRect.mockRestore();
  });
});
