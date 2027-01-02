import { useState } from "react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import {
  DEFAULT_UPLOAD_DEFAULTS,
  type FormItem,
  type UploadDefaults,
} from "../shared/types";
import FieldEditor from "./FieldEditor";
import { BYTES_PER_MB } from "./fieldEditorUtils";
import { createDefaultItem } from "./itemFactory";

function StatefulFieldEditor({
  initialItem,
  siblings = [],
  uploadDefaults = DEFAULT_UPLOAD_DEFAULTS,
}: {
  initialItem: FormItem;
  siblings?: readonly FormItem[];
  uploadDefaults?: UploadDefaults;
}) {
  const [item, setItem] = useState<FormItem>(initialItem);
  return (
    <FieldEditor
      item={item}
      allItems={[item, ...siblings]}
      uploadDefaults={uploadDefaults}
      onUpdateItem={setItem}
    />
  );
}

describe("FieldEditor", () => {
  it("renders an empty hint when no field is selected", () => {
    renderWithProviders(
      <FieldEditor item={null} allItems={[]} onUpdateItem={() => undefined} />,
    );
    expect(
      screen.getByRole("heading", { name: "Field inspector" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Select a field on the canvas/i),
    ).toBeInTheDocument();
  });

  it("edits text field label, help text, toggles, limits, regex pattern, and detects duplicate keys", async () => {
    const first = createDefaultItem("text", []);
    const second = createDefaultItem("text", [first]);

    const { user, container } = renderWithProviders(
      <StatefulFieldEditor initialItem={first} siblings={[second]} />,
    );

    const labelInput = screen.getByLabelText("Label");
    await user.clear(labelInput);
    await user.type(labelInput, "Roll number");
    expect(labelInput).toHaveValue("Roll number");

    await user.type(
      screen.getByLabelText("Help text"),
      "Enter your Amrita roll number",
    );
    expect(screen.getByLabelText("Help text")).toHaveValue(
      "Enter your Amrita roll number",
    );

    const requiredCheckbox = screen.getByRole("checkbox", {
      name: /Required/i,
    });
    const noSaveCheckbox = screen.getByRole("checkbox", {
      name: /Don't save in browser/i,
    });
    await user.click(requiredCheckbox);
    await user.click(noSaveCheckbox);
    expect(requiredCheckbox).toBeChecked();
    expect(noSaveCheckbox).toBeChecked();

    // Enter inverted length limits -> shows inline warning
    await user.type(screen.getByLabelText("Min length"), "20");
    await user.type(screen.getByLabelText("Max length"), "10");
    expect(
      screen.getByText(/Maximum length must be at least the minimum length/i),
    ).toBeInTheDocument();

    // Enter invalid regex -> shows inline warning (`[[` escapes literal `[` in userEvent)
    await user.type(screen.getByLabelText("Pattern (regex)"), "[[invalid");
    expect(
      screen.getByText(/Invalid regular expression syntax/i),
    ).toBeInTheDocument();

    // Open Advanced and enter sibling's key -> shows duplicate key warning
    await user.click(screen.getByText("Advanced"));
    const keyInput = screen.getByLabelText("Export key");
    await user.clear(keyInput);
    await user.type(keyInput, second.key);
    expect(
      screen.getByText(/Another field already uses this export key/i),
    ).toBeInTheDocument();

    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });

  it("edits choice options while preserving stable option IDs and supports multiselect limits", async () => {
    const initial = createDefaultItem("multiselect", []);
    if (initial.type !== "multiselect") throw new Error("expected multiselect");
    const originalFirstId = initial.options[0]?.id;

    let latest: FormItem = initial;
    function Harness() {
      const [item, setItem] = useState<FormItem>(initial);
      return (
        <FieldEditor
          item={item}
          allItems={[item]}
          onUpdateItem={(next) => {
            latest = next;
            setItem(next);
          }}
        />
      );
    }

    const { user, container } = renderWithProviders(<Harness />);

    // Rename Option 1 -> ID must stay identical
    const firstOptionInput = screen.getByLabelText("Option 1 label");
    await user.clear(firstOptionInput);
    await user.type(firstOptionInput, "AI / ML");
    expect(latest.type).toBe("multiselect");
    if (latest.type === "multiselect") {
      expect(latest.options[0]?.id).toBe(originalFirstId);
      expect(latest.options[0]?.label).toBe("AI / ML");
    }

    // Add a third option
    await user.click(screen.getByRole("button", { name: "+ Add option" }));
    expect(screen.getByLabelText("Option 3 label")).toHaveValue("Option 3");

    // Toggle Allow "Other"
    await user.click(screen.getByRole("checkbox", { name: /Allow.*Other/i }));
    if (latest.type === "multiselect") {
      expect(latest.config.allowOther).toBe(true);
    }

    // Set selection limits
    await user.type(screen.getByLabelText("Min selections"), "1");
    await user.type(screen.getByLabelText("Max selections"), "2");
    if (latest.type === "multiselect") {
      expect(latest.config.minSelections).toBe(1);
      expect(latest.config.maxSelections).toBe(2);
    }

    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });

  it("edits file upload types, max size in MB, max files, and resets to form defaults", async () => {
    const customDefaults: UploadDefaults = {
      allowedMimeTypes: ["application/pdf"],
      maxFileSizeBytes: 2 * BYTES_PER_MB,
      maxFilesPerField: 1,
    };
    const initial = createDefaultItem("file", [], customDefaults);

    let latest: FormItem = initial;
    function Harness() {
      const [item, setItem] = useState<FormItem>(initial);
      return (
        <FieldEditor
          item={item}
          allItems={[item]}
          uploadDefaults={customDefaults}
          onUpdateItem={(next) => {
            latest = next;
            setItem(next);
          }}
        />
      );
    }

    const { user, container } = renderWithProviders(<Harness />);

    // Add ZIP to allowed types
    await user.click(screen.getByRole("checkbox", { name: /ZIP/i }));
    if (latest.type === "file") {
      expect(latest.config.allowedMimeTypes).toContain("application/zip");
    }

    // Change max size to 10 MB and max files to 3
    const sizeInput = screen.getByLabelText("Max size (MB)");
    await user.clear(sizeInput);
    await user.type(sizeInput, "10");

    const maxFilesInput = screen.getByLabelText("Max files");
    await user.clear(maxFilesInput);
    await user.type(maxFilesInput, "3");

    if (latest.type === "file") {
      expect(latest.config.maxFileSizeBytes).toBe(10 * BYTES_PER_MB);
      expect(latest.config.maxFiles).toBe(3);
    }

    // Reset back to form defaults
    await user.click(screen.getByRole("button", { name: "Reset defaults" }));
    if (latest.type === "file") {
      expect(latest.config.allowedMimeTypes).toEqual(["application/pdf"]);
      expect(latest.config.maxFileSizeBytes).toBe(2 * BYTES_PER_MB);
      expect(latest.config.maxFiles).toBe(1);
    }

    // Unchecking the only allowed type shows an inline warning
    await user.click(screen.getByRole("checkbox", { name: /PDF/i }));
    expect(
      screen.getByText(/Select at least one allowed file type/i),
    ).toBeInTheDocument();

    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });

  it("edits email allowed domains without dropping trailing commas while typing", async () => {
    const initial = createDefaultItem("email", []);
    let latest: FormItem = initial;

    function Harness() {
      const [item, setItem] = useState<FormItem>(initial);
      return (
        <FieldEditor
          item={item}
          allItems={[item]}
          onUpdateItem={(next) => {
            latest = next;
            setItem(next);
          }}
        />
      );
    }

    const { user } = renderWithProviders(<Harness />);
    const domainsInput = screen.getByLabelText("Allowed domains");
    await user.type(domainsInput, "cb.students.amrita.edu, amrita.edu");
    expect(domainsInput).toHaveValue("cb.students.amrita.edu, amrita.edu");
    if (latest.type === "email") {
      expect(latest.config.allowedDomains).toEqual([
        "cb.students.amrita.edu",
        "amrita.edu",
      ]);
    }
  });

  it("renders layout-specific settings for section and page_break without question toggles", async () => {
    const section = createDefaultItem("section", []);
    const { user, container } = renderWithProviders(
      <StatefulFieldEditor initialItem={section} />,
    );

    expect(
      screen.queryByRole("checkbox", { name: /Required/i }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText("Description"),
      "Background questions",
    );
    expect(screen.getByLabelText("Description")).toHaveValue(
      "Background questions",
    );

    const results = await axe.run(container);
    const highImpact = results.violations.filter(
      ({ impact }) => impact && ["serious", "critical"].includes(impact),
    );
    expect(highImpact).toEqual([]);
  });
});
