import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, within } from "../../../test/render";
import { DEFAULT_FORM_SETTINGS, type FormDefinition } from "../shared/types";
import FormBuilder from "./FormBuilder";

function makeEmptyForm(): FormDefinition {
  return {
    id: "form-1",
    title: "Recruitment 2027",
    description: "Tell us what you want to build.",
    revision: 1,
    publishedVersion: null,
    hasUnpublishedChanges: false,
    settings: {
      ...DEFAULT_FORM_SETTINGS,
      slug: "recruitment-2027",
    },
    items: [],
    logicRules: [],
    responseStatuses: [],
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-01T00:00:00Z",
  };
}

describe("FormBuilder", () => {
  it("renders empty state, adds fields from palette, duplicates, reorders, and deletes cleanly", async () => {
    const onChange = vi.fn();
    const { user, container } = renderWithProviders(
      <FormBuilder initialDefinition={makeEmptyForm()} onChange={onChange} />,
    );

    expect(
      screen.getByRole("heading", { name: "Recruitment 2027" }),
    ).toBeInTheDocument();
    expect(screen.getByText("This form has no fields yet")).toBeInTheDocument();

    // Add a Short text field from the palette
    const palette = screen.getByRole("complementary", {
      name: "Field palette",
    });
    await user.click(
      within(palette).getByRole("button", { name: /Short text/i }),
    );

    expect(
      screen.queryByText("This form has no fields yet"),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/1 question/)).toBeInTheDocument();

    // Add a Dropdown field right after the selected Short text field
    await user.click(
      within(palette).getByRole("button", { name: /Dropdown/i }),
    );
    expect(screen.getByText(/2 questions/)).toBeInTheDocument();

    // Verify order: Short answer first, Select an option second
    const canvas = screen.getByRole("region", { name: "Form canvas" });
    const getCardLabels = () =>
      within(canvas)
        .getAllByRole("article")
        .map(
          (card) =>
            card.querySelector("button[aria-pressed]")?.textContent ?? "",
        );

    expect(getCardLabels()[0]).toContain("Short answer");
    expect(getCardLabels()[1]).toContain("Select an option");

    // Move Dropdown up -> becomes first
    await user.click(
      screen.getByRole("button", { name: "Move Select an option up" }),
    );
    expect(getCardLabels()[0]).toContain("Select an option");
    expect(getCardLabels()[1]).toContain("Short answer");

    // First item's Move up is disabled; last item's Move down is disabled
    expect(
      screen.getByRole("button", { name: "Move Select an option up" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Move Short answer down" }),
    ).toBeDisabled();

    // Duplicate Short answer
    await user.click(
      screen.getByRole("button", { name: "Duplicate Short answer" }),
    );
    expect(screen.getByText(/3 questions/)).toBeInTheDocument();
    expect(getCardLabels()[2]).toContain("Short answer (copy)");

    // Inspector reflects the newly duplicated (selected) item
    const inspector = screen.getByRole("complementary", {
      name: "Field inspector",
    });
    expect(within(inspector).getByLabelText("Label")).toHaveValue(
      "Short answer (copy)",
    );

    // Delete all 3 cards and return to empty state
    await user.click(
      screen.getByRole("button", { name: "Delete Short answer (copy)" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Delete Short answer" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Delete Select an option" }),
    );
    expect(screen.getByText("This form has no fields yet")).toBeInTheDocument();

    // Accessibility check (axe-core)
    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });

  it("supports adding layout items (section & page break) without counting them as questions", async () => {
    const { user, container } = renderWithProviders(
      <FormBuilder initialDefinition={makeEmptyForm()} />,
    );

    const palette = screen.getByRole("complementary", {
      name: "Field palette",
    });
    await user.click(within(palette).getByRole("button", { name: /Section/i }));
    await user.click(
      within(palette).getByRole("button", { name: /Page break/i }),
    );

    const canvas = screen.getByRole("region", { name: "Form canvas" });
    expect(screen.getByText(/0 questions/)).toBeInTheDocument();
    expect(within(canvas).getByText("Untitled section")).toBeInTheDocument();
    expect(within(canvas).getByText("Next page")).toBeInTheDocument();

    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });

  it("live-updates the selected field on the canvas when edited in FieldEditor", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(
      <FormBuilder initialDefinition={makeEmptyForm()} onChange={onChange} />,
    );

    const palette = screen.getByRole("complementary", {
      name: "Field palette",
    });
    await user.click(
      within(palette).getByRole("button", { name: /Short text/i }),
    );

    const inspector = screen.getByRole("complementary", {
      name: "Field inspector",
    });
    const canvas = screen.getByRole("region", { name: "Form canvas" });

    const labelInput = within(inspector).getByLabelText("Label");
    await user.clear(labelInput);
    await user.type(labelInput, "Full name");
    await user.click(
      within(inspector).getByRole("checkbox", { name: /Required/i }),
    );
    await user.click(
      within(inspector).getByRole("checkbox", {
        name: /Don't save in browser/i,
      }),
    );

    expect(within(canvas).getByText("Full name")).toBeInTheDocument();
    expect(within(canvas).getByText("Required")).toBeInTheDocument();
    expect(
      within(canvas).getByText("Not saved in browser"),
    ).toBeInTheDocument();
    expect(onChange).toHaveBeenCalled();
  });
});
