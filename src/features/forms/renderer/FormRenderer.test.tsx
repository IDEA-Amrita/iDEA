import axe from "axe-core";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../test/render";
import type { Action, LogicRule } from "../shared/logic";
import type { FormAnswers, FormItem } from "../shared/types";
import FormRenderer from "./FormRenderer";
import { initialAnswers } from "./initialAnswers";

/** A form item with the usual settings. */
const item = (settings: Partial<FormItem> & Pick<FormItem, "id" | "type">) =>
  ({
    key: settings.id,
    label: settings.id,
    order: 0,
    required: false,
    excludeFromSavedProgress: false,
    config: {},
    ...settings,
  }) as FormItem;

const options = (...labels: string[]) =>
  labels.map((label, order) => ({ id: label.toLowerCase(), label, order }));

const when = (field: string, value: string, action: Action): LogicRule => ({
  id: `${field}-${value}`,
  when: { match: "all", checks: [{ field, operator: "equals", value }] },
  action,
});

/** Shows a form on a page that keeps the answers, as the real page does. */
function renderForm(
  items: FormItem[],
  {
    rules = [],
    answers: saved,
    errors = {},
  }: {
    rules?: LogicRule[];
    answers?: FormAnswers;
    errors?: Record<string, string>;
  } = {},
) {
  const ordered = items.map((entry, index) => ({
    ...entry,
    order: entry.order || index,
  }));
  const page: { answers: FormAnswers } = { answers: {} };

  function Page() {
    const [answers, setAnswers] = useState(saved ?? initialAnswers(ordered));
    page.answers = answers;
    return (
      <FormRenderer
        form={{
          title: "Hackathon",
          description: "Register your team.",
          items: ordered,
          logicRules: rules,
        }}
        answers={answers}
        errors={errors}
        onAnswer={(id, value) => {
          setAnswers((current) => ({ ...current, [id]: value }));
        }}
      />
    );
  }

  return { page, ...renderWithProviders(<Page />) };
}

describe("FormRenderer", () => {
  describe("show/hide rules", () => {
    const team = [
      item({
        id: "has_team",
        type: "radio",
        label: "Do you have a team?",
        options: options("Yes", "No"),
      }),
      item({ id: "team_name", type: "text", label: "Team name" }),
    ];
    const showTeamName = when("has_team", "yes", {
      type: "show",
      target: "team_name",
    });

    it("shows a question only while its rule is true", async () => {
      const { user } = renderForm(team, { rules: [showTeamName] });
      expect(screen.queryByLabelText("Team name")).not.toBeInTheDocument();

      await user.click(screen.getByLabelText("Yes"));
      expect(screen.getByLabelText("Team name")).toBeInTheDocument();

      await user.click(screen.getByLabelText("No"));
      expect(screen.queryByLabelText("Team name")).not.toBeInTheDocument();
    });

    it("brings back what was typed when a question returns", async () => {
      const { user } = renderForm(team, { rules: [showTeamName] });
      await user.click(screen.getByLabelText("Yes"));
      await user.type(screen.getByLabelText("Team name"), "Rockets");
      await user.click(screen.getByLabelText("No"));
      await user.click(screen.getByLabelText("Yes"));
      expect(screen.getByLabelText("Team name")).toHaveValue("Rockets");
    });

    it("ignores the answer of a hidden question in later rules", () => {
      renderForm(
        [
          ...team,
          item({
            id: "need_lab",
            type: "select",
            label: "Need a lab?",
            options: options("Yes", "No"),
          }),
          item({ id: "lab_day", type: "date", label: "Which day?" }),
        ],
        {
          rules: [
            when("has_team", "yes", { type: "show", target: "need_lab" }),
            when("need_lab", "yes", { type: "show", target: "lab_day" }),
          ],
          answers: { has_team: "no", need_lab: "yes" },
        },
      );
      expect(screen.queryByLabelText("Need a lab?")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Which day?")).not.toBeInTheDocument();
    });

    it("leaves out the questions of a skipped section", () => {
      renderForm(
        [
          item({ id: "basics", type: "section" }),
          ...team,
          item({ id: "details", type: "section" }),
          item({ id: "members", type: "text", label: "Members" }),
          item({ id: "idea", type: "section" }),
          item({ id: "plan", type: "text", label: "Your plan" }),
        ],
        {
          rules: [
            when("has_team", "no", {
              type: "jump",
              after: "basics",
              to: "idea",
            }),
          ],
          answers: { has_team: "no" },
        },
      );
      expect(screen.queryByLabelText("Members")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Your plan")).toBeInTheDocument();
    });
  });

  it("shows questions and options in the order set by the admin", () => {
    renderForm([
      item({ id: "second", type: "text", order: 2 }),
      item({
        id: "first",
        type: "radio",
        order: 1,
        options: [
          { id: "b", label: "B", order: 2 },
          { id: "a", label: "A", order: 1 },
        ],
      }),
    ]);
    const radios = screen.getAllByRole("radio");
    expect(radios[0]).toBe(screen.getByLabelText("A"));
    expect(
      radios[1]?.compareDocumentPosition(screen.getByLabelText("second")),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  describe("answers", () => {
    it.each([
      ["text", "Ravi", "Ravi"],
      ["email", "ravi@example.com", "ravi@example.com"],
      ["phone", "+91 98765 43210", "+91 98765 43210"],
      ["textarea", "Line one", "Line one"],
      ["number", "7.50", 7.5],
      ["number", "0", 0],
      // Kept as typed, so that it can be reported as an error.
      ["number", "3x", "3x"],
      ["number", "12345678901234567890", "12345678901234567890"],
    ] as const)("stores %s %j as %j", async (type, typed, stored) => {
      const { user, page } = renderForm([item({ id: "q", type })]);
      await user.type(screen.getByLabelText("q"), typed);
      expect(page.answers.q).toBe(stored);
      expect(screen.getByLabelText("q")).toHaveValue(typed);
    });

    it("stores an emptied number as no answer", async () => {
      const { user, page } = renderForm([item({ id: "q", type: "number" })]);
      await user.type(screen.getByLabelText("q"), "5");
      await user.clear(screen.getByLabelText("q"));
      expect(page.answers.q).toBeNull();
    });

    it.each([
      ["date", "2027-01-16"],
      ["time", "14:30"],
    ] as const)("stores a %s as %s", (type, value) => {
      const { page } = renderForm([item({ id: "q", type })]);
      const input = screen.getByLabelText("q");
      fireEvent.change(input, { target: { value } });
      expect(page.answers.q).toBe(value);
      fireEvent.change(input, { target: { value: "" } });
      expect(page.answers.q).toBeNull();
    });

    it("stores several choices in the order of the options", async () => {
      const { user, page } = renderForm([
        item({
          id: "q",
          type: "multiselect",
          options: options("Design", "Web", "Hardware"),
        }),
      ]);
      await user.click(screen.getByLabelText("Hardware"));
      await user.click(screen.getByLabelText("Design"));
      expect(page.answers.q).toEqual(["design", "hardware"]);
      await user.click(screen.getByLabelText("Design"));
      expect(page.answers.q).toEqual(["hardware"]);
    });

    it("stores a rating of 0 as an answer and lets it be cleared", async () => {
      const { user, page } = renderForm([
        item({
          id: "q",
          type: "rating",
          config: { min: 0, max: 5, minLabel: "Poor", maxLabel: "Great" },
        }),
      ]);
      expect(screen.getAllByRole("radio")).toHaveLength(6);
      await user.click(screen.getByLabelText("0, Poor"));
      expect(page.answers.q).toBe(0);
      await user.click(screen.getByRole("button", { name: "Clear answer" }));
      expect(page.answers.q).toBeNull();
    });

    it("counts a box that starts ticked from the beginning", async () => {
      const { user, page } = renderForm([
        item({
          id: "news",
          type: "checkbox",
          config: { defaultChecked: true },
        }),
        item({ id: "rules", type: "checkbox" }),
      ]);
      expect(page.answers).toEqual({ news: true });
      expect(screen.getByLabelText("news")).toBeChecked();
      await user.click(screen.getByLabelText("news"));
      expect(page.answers.news).toBe(false);
    });
  });

  describe('"Other" answers', () => {
    const choice = (type: "select" | "radio" | "multiselect") =>
      item({
        id: "q",
        type,
        options: options("Design", "Web"),
        config: { allowOther: true },
      });

    it("stores the typed text for a dropdown", async () => {
      const { user, page } = renderForm([choice("select")]);
      await user.selectOptions(screen.getByLabelText("q"), "Other");
      await user.type(screen.getByLabelText("Other answer"), "Robotics");
      expect(page.answers.q).toBe("other:Robotics");
      await user.selectOptions(screen.getByLabelText("q"), "Web");
      expect(page.answers.q).toBe("web");
      expect(screen.queryByLabelText("Other answer")).not.toBeInTheDocument();
    });

    it("stores the typed text for a single choice", async () => {
      const { user, page } = renderForm([choice("radio")]);
      await user.click(screen.getByLabelText("Other"));
      expect(page.answers.q).toBe("other:");
      await user.type(screen.getByLabelText("Other answer"), "Poster");
      expect(page.answers.q).toBe("other:Poster");
    });

    it("keeps it last among several choices", async () => {
      const { user, page } = renderForm([choice("multiselect")]);
      await user.click(screen.getByLabelText("Other"));
      await user.type(screen.getByLabelText("Other answer"), "Video");
      await user.click(screen.getByLabelText("Web"));
      expect(page.answers.q).toEqual(["web", "other:Video"]);
      await user.click(screen.getByLabelText("Other"));
      expect(page.answers.q).toEqual(["web"]);
    });
  });

  it("offers to clear only an optional single choice", async () => {
    const { user, page } = renderForm([
      item({
        id: "must",
        type: "radio",
        required: true,
        options: options("A"),
      }),
      item({ id: "may", type: "radio", options: options("B") }),
    ]);
    await user.click(screen.getByLabelText("A"));
    expect(screen.queryByText("Clear answer")).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("B"));
    await user.click(screen.getByText("Clear answer"));
    expect(page.answers).toEqual({ must: "a", may: null });
  });

  it("connects help text and errors to their input", () => {
    renderForm(
      [
        item({
          id: "email",
          type: "email",
          required: true,
          helpText: "Use your college email.",
        }),
        item({
          id: "dept",
          type: "radio",
          required: true,
          options: options("CSE"),
        }),
      ],
      { errors: { email: "Enter a valid email.", dept: "Choose an option." } },
    );
    const email = screen.getByRole("textbox");
    expect(email).toBeRequired();
    expect(email).toBeInvalid();
    expect(email).toHaveAccessibleDescription(
      "Use your college email. Enter a valid email.",
    );
    expect(screen.getByRole("group")).toHaveAccessibleDescription(
      "Choose an option.",
    );
  });

  it("has no accessibility problems with any question type", async () => {
    vi.spyOn(console, "error");
    const { container } = renderForm([
      item({ id: "text", type: "text", required: true, helpText: "Help" }),
      item({ id: "number", type: "number" }),
      item({ id: "textarea", type: "textarea" }),
      item({ id: "select", type: "select", options: options("S1") }),
      item({ id: "radio", type: "radio", options: options("R1", "R2") }),
      item({ id: "multi", type: "multiselect", options: options("M1") }),
      item({
        id: "consent",
        type: "checkbox",
        required: true,
        config: { checkboxLabel: "I agree" },
      }),
      item({ id: "date", type: "date" }),
      item({ id: "time", type: "time" }),
      item({ id: "rating", type: "rating", config: { min: 1, max: 5 } }),
    ]);
    const { violations } = await axe.run(container, {
      // Colours need a real browser.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });
});
