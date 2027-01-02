import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, within } from "../../test/render";
import { callFunction } from "../uploads/callFunction";
import FilesPage from "./FilesPage";
import type { FormFile, StorageSummary } from "./filesApi";

const rpc = vi.fn();
vi.mock("../../lib/supabase", () => ({ getSupabaseClient: () => ({ rpc }) }));
vi.mock("../uploads/callFunction");

const summary: StorageSummary = {
  limits: { warningBytes: 7e9, criticalBytes: 8e9, stopBytes: 9e9 },
  usedBytes: 1.5e9,
  fileCount: 2,
  failedCleanups: 0,
  forms: [
    { formId: "f1", title: "Recruitment", fileCount: 1, usedBytes: 1e9 },
    { formId: "f2", title: null, fileCount: 1, usedBytes: 5e8 },
  ],
};

const resume: FormFile = {
  id: "u1",
  formId: "f1",
  formTitle: "Recruitment",
  responseId: "1a2b3c4d-0000-4000-8000-000000000000",
  question: "Your resume",
  fileName: "Resume.pdf",
  mimeType: "application/pdf",
  sizeBytes: 2048,
  status: "attached",
  createdAt: "2027-01-01T20:00:00Z",
  expiresAt: "2027-04-02T18:00:00Z",
  deletedAt: null,
  cleanupError: null,
};
const deleted: FormFile = {
  ...resume,
  id: "u2",
  formTitle: null,
  fileName: "Old.pdf",
  status: "deleted",
  deletedAt: "2027-01-01T00:00:00Z",
};

/** Answers every database call. Tests replace single answers. */
function databaseReplies(replies: Record<string, unknown> = {}) {
  const all: Record<string, unknown> = {
    get_storage_summary: summary,
    list_form_uploads: { total: 2, files: [resume, deleted] },
    extend_upload_retention: 1,
    ...replies,
  };
  rpc.mockImplementation((name: string) =>
    Promise.resolve({ data: all[name], error: null }),
  );
}

/** The values of the last call of one database function. */
const lastCall = (name: string) =>
  rpc.mock.calls.filter(([called]) => called === name).at(-1)?.[1];

describe("FilesPage", () => {
  beforeEach(() => {
    databaseReplies();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows storage and files, and has no accessibility problems", async () => {
    const { container } = renderWithProviders(<FilesPage />);

    expect(await screen.findByText("1.50 GB")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    const row = screen.getByRole("row", { name: /Resume.pdf/ });
    // 8 pm on 1 January in London is already 2 January in India.
    expect(row).toHaveTextContent("2 Jan 2027");
    expect(row).toHaveTextContent("Stored");
    expect(row).toHaveTextContent("PDF, 2 KB");
    const old = screen.getByRole("row", { name: /Old.pdf/ });
    expect(old).toHaveTextContent("Deleted form");
    expect(within(old).getByRole("checkbox")).toBeDisabled();
    expect(within(old).queryByRole("button")).toBeNull();

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it.each([
    [7e9, /filling up/],
    [8e9, /almost full/],
    [9e9, /Uploads have stopped/],
  ])("warns at %d bytes", async (usedBytes, text) => {
    databaseReplies({ get_storage_summary: { ...summary, usedBytes } });
    renderWithProviders(<FilesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });

  it("sends the filters to the database", async () => {
    const { user } = renderWithProviders(<FilesPage />);
    await screen.findByText("Resume.pdf");

    await user.type(screen.getByRole("searchbox"), " ravi {enter}");
    await user.selectOptions(screen.getByLabelText("State"), "Stored");
    await user.type(screen.getByLabelText("From"), "2027-01-01");
    await user.type(screen.getByLabelText("To"), "2027-01-02");
    expect(lastCall("list_form_uploads")).toEqual({
      p_search: "ravi",
      p_form_id: null,
      p_status: "attached",
      p_mime_type: null,
      // Whole days in India, which starts 5½ hours before UTC.
      p_sent_from: "2026-12-31T18:30:00.000Z",
      p_sent_before: "2027-01-02T18:30:00.000Z",
      p_limit: 25,
      p_offset: 0,
    });

    await user.click(screen.getByRole("button", { name: "Recruitment" }));
    expect(lastCall("list_form_uploads")).toMatchObject({
      p_search: null,
      p_form_id: "f1",
      p_status: null,
    });
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("asks before deleting, and reports the result", async () => {
    vi.mocked(callFunction).mockResolvedValue({
      ok: true,
      deleted: 1,
      failed: 0,
    } as never);
    const { user } = renderWithProviders(<FilesPage />);
    await user.click(
      await screen.findByRole("checkbox", { name: "Select Resume.pdf" }),
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(callFunction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete 1 file?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("1 file deleted.")).toBeInTheDocument();
    expect(callFunction).toHaveBeenCalledExactlyOnceWith("delete-upload", {
      uploadIds: ["u1"],
    });
  });

  it("keeps files until the end of the chosen day", async () => {
    const { user } = renderWithProviders(<FilesPage />);
    await user.click(
      await screen.findByRole("checkbox", { name: /Select every file/ }),
    );
    await user.click(screen.getByRole("button", { name: "Keep longer" }));
    const day = screen.getByLabelText("Keep until the end of");
    await user.clear(day);
    await user.type(day, "2030-06-30");
    await user.click(screen.getByRole("button", { name: "Keep" }));

    expect(
      await screen.findByText("1 file kept until 30 Jun 2030."),
    ).toBeInTheDocument();
    expect(lastCall("extend_upload_retention")).toEqual({
      p_upload_ids: ["u1"],
      p_keep_until: "2030-06-30T18:30:00.000Z",
    });
  });

  it("explains an empty list and a failed one", async () => {
    databaseReplies({ list_form_uploads: { total: 0, files: [] } });
    const { user } = renderWithProviders(<FilesPage />);
    expect(
      await screen.findByText(/Files appear here when a respondent/),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("State"), "Deleted");
    expect(
      await screen.findByText("No files match these filters."),
    ).toBeInTheDocument();

    rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
    await user.selectOptions(screen.getByLabelText("State"), "Stored");
    expect(
      await screen.findByText("The files could not be loaded."),
    ).toBeInTheDocument();
    databaseReplies();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Resume.pdf")).toBeInTheDocument();
  });
});
