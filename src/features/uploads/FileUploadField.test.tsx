import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, waitFor } from "../../test/render";
import type { FileFieldItem } from "../forms/shared/types";
import { callFunction } from "./callFunction";
import FileUploadField from "./FileUploadField";
import FormUploadsProvider from "./FormUploadsProvider";
import { putFile } from "./putFile";
import type { SavedUploads } from "./uploadStore";

vi.mock("./callFunction");
vi.mock("./putFile");

const resume: FileFieldItem = {
  id: "resume",
  key: "resume",
  order: 0,
  type: "file",
  label: "Your resume",
  required: true,
  excludeFromSavedProgress: false,
  config: {
    allowedMimeTypes: ["application/pdf", "image/png"],
    maxFileSizeBytes: 5 * 1024 * 1024,
    maxFiles: 1,
  },
};

const pdf = (name = "Resume.pdf", bytes = 10) =>
  new File(["x".repeat(bytes)], name, { type: "application/pdf" });

/** The requests to `create-upload-url`, in order. */
const linkRequests = () =>
  vi
    .mocked(callFunction)
    .mock.calls.filter(([name]) => name === "create-upload-url")
    .map(([, body]) => body);

/** Replies like the real functions: u1, u2, … in the session s1. */
function serverReplies(overrides: Record<string, unknown[]> = {}) {
  let uploads = 0;
  vi.mocked(callFunction).mockImplementation((name) => {
    const override = overrides[name]?.shift();
    if (override) return Promise.resolve(override as never);
    uploads += name === "create-upload-url" ? 1 : 0;
    return Promise.resolve({
      ok: true,
      uploadId: `u${uploads}`,
      uploadSessionId: "s1",
      uploadUrl: "https://storage.test/file",
      headers: {},
    } as never);
  });
}

function renderField(
  question: FileFieldItem = resume,
  saved: SavedUploads | null = null,
) {
  const onSave = vi.fn();
  const onAnswer = vi.fn();
  const view = renderWithProviders(
    <FormUploadsProvider
      formId="f1"
      formVersion={3}
      saved={saved}
      onSave={onSave}
      onAnswer={onAnswer}
    >
      <FileUploadField question={question} error={undefined} />
    </FormUploadsProvider>,
  );
  const input = view.container.querySelector("input")!;
  return { ...view, input, onSave, onAnswer };
}

describe("FileUploadField", () => {
  beforeEach(() => {
    serverReplies();
    vi.mocked(putFile).mockResolvedValue(true);
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uploads a file, reports it as the answer and saves the session", async () => {
    const { user, input, container, onSave, onAnswer } = renderField();
    expect(screen.getByText("PDF or PNG, up to 5 MB.")).toBeInTheDocument();

    await user.upload(input, pdf());

    expect(await screen.findByText("Uploaded, 10 B")).toBeInTheDocument();
    expect(linkRequests()).toEqual([
      {
        formId: "f1",
        formVersion: 3,
        fieldId: "resume",
        fileName: "Resume.pdf",
        mimeType: "application/pdf",
        sizeBytes: 10,
        uploadSessionId: null,
        replacesUploadId: null,
        turnstileToken: null,
      },
    ]);
    expect(onAnswer.mock.calls).toEqual([["resume", ["u1"]]]);
    expect(onSave).toHaveBeenLastCalledWith({
      sessionId: "s1",
      files: [
        {
          questionId: "resume",
          uploadId: "u1",
          fileName: "Resume.pdf",
          sizeBytes: 10,
        },
      ],
      givenUp: [],
    });
    expect(container.innerHTML).not.toContain("s1");
    expect(screen.queryByRole("button", { name: /^Choose/ })).toBeNull();
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it("shows mistakes at once, without asking the server", async () => {
    const { input, user } = renderField();

    await user.upload(input, pdf("Empty.pdf", 0));
    expect(
      screen.getByText("This file is empty. Choose another one."),
    ).toBeInTheDocument();

    await user.upload(input, pdf("Big.pdf", 5 * 1024 * 1024 + 1));
    expect(
      screen.getByText("This file is larger than 5 MB. Choose a smaller one."),
    ).toBeInTheDocument();

    // A dropped or renamed file can get past the browser's own filter.
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "page.html", { type: "text/html" })],
      configurable: true,
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(
      await screen.findByText(
        "This type of file is not accepted. Choose a PDF or PNG file.",
      ),
    ).toBeInTheDocument();

    expect(linkRequests()).toEqual([]);
    expect(screen.queryByRole("button", { name: /^Try/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Choose another file" }),
    ).toBeEnabled();
  });

  it("retries an interrupted upload in place of the first one", async () => {
    vi.mocked(putFile).mockResolvedValueOnce(false);
    const { user, input, onAnswer } = renderField();

    await user.upload(input, pdf());
    expect(
      await screen.findByText("The upload was interrupted. Try again."),
    ).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Try Resume.pdf again" }),
    );
    expect(await screen.findByText("Uploaded, 10 B")).toBeInTheDocument();
    expect(linkRequests()[1]).toMatchObject({
      uploadSessionId: "s1",
      replacesUploadId: "u1",
    });
    expect(onAnswer.mock.calls).toEqual([["resume", ["u2"]]]);
  });

  it("removes a file, and lets the next one take its place", async () => {
    const { user, input, onAnswer, onSave } = renderField();
    await user.upload(input, pdf());
    await user.click(
      await screen.findByRole("button", { name: "Remove Resume.pdf" }),
    );

    expect(screen.queryByText("Resume.pdf")).toBeNull();
    expect(onAnswer).toHaveBeenLastCalledWith("resume", null);
    expect(onSave).toHaveBeenLastCalledWith({
      sessionId: "s1",
      files: [],
      givenUp: [{ questionId: "resume", uploadId: "u1" }],
    });

    await user.upload(input, pdf("Better.pdf"));
    await screen.findByText("Uploaded, 10 B");
    expect(linkRequests()[1]).toMatchObject({ replacesUploadId: "u1" });
  });

  it("keeps a checked file after a refresh", async () => {
    const saved: SavedUploads = {
      sessionId: "s1",
      files: [
        {
          questionId: "resume",
          uploadId: "u9",
          fileName: "Saved.pdf",
          sizeBytes: 2048,
        },
      ],
      givenUp: [],
    };
    const { user, onAnswer, onSave } = renderField(resume, saved);

    expect(screen.getByText("Saved.pdf")).toBeInTheDocument();
    expect(screen.getByText("Uploaded, 2 KB")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Remove Saved.pdf" }));
    expect(onAnswer.mock.calls).toEqual([["resume", null]]);
  });

  it("does not save a file when the question must not be saved", async () => {
    const { user, input, onSave } = renderField({
      ...resume,
      excludeFromSavedProgress: true,
    });
    await user.upload(input, pdf());
    await screen.findByText("Uploaded, 10 B");
    expect(onSave).toHaveBeenLastCalledWith({
      sessionId: "s1",
      files: [],
      givenUp: [{ questionId: "resume", uploadId: "u1" }],
    });
  });

  it("uses one session for files chosen together, and stops at the limit", async () => {
    const { user, input, onAnswer } = renderField({
      ...resume,
      config: { ...resume.config, maxFiles: 2 },
    });
    await user.upload(input, [pdf("1.pdf"), pdf("2.pdf"), pdf("3.pdf")]);

    expect(
      await screen.findByText("You can add only 2 files here."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(onAnswer).toHaveBeenLastCalledWith("resume", ["u1", "u2"]);
    });
    expect(linkRequests().map((body) => body.uploadSessionId)).toEqual([
      null,
      "s1",
    ]);
  });

  it("starts again when the session has ended", async () => {
    serverReplies({
      "create-upload-url": [{ ok: false, error: "UPLOAD_SESSION_ENDED" }],
    });
    const twoFiles = { ...resume, config: { ...resume.config, maxFiles: 2 } };
    const { user, input, onAnswer } = renderField(twoFiles, {
      sessionId: "old",
      files: [
        {
          questionId: "resume",
          uploadId: "u9",
          fileName: "Yesterday.pdf",
          sizeBytes: 10,
        },
      ],
      givenUp: [{ questionId: "resume", uploadId: "u8" }],
    });
    await user.upload(input, pdf());

    expect(await screen.findByText("Uploaded, 10 B")).toBeInTheDocument();
    expect(
      screen.getByText("This file is no longer stored. Add it again."),
    ).toBeInTheDocument();
    expect(linkRequests()).toMatchObject([
      { uploadSessionId: "old", replacesUploadId: "u8" },
      { uploadSessionId: null, replacesUploadId: null },
    ]);
    expect(onAnswer).toHaveBeenLastCalledWith("resume", ["u1"]);
  });

  it("explains full storage without losing the answers", async () => {
    serverReplies({
      "create-upload-url": [
        { ok: false, error: "STORAGE_FULL" },
        { ok: false, error: "STORAGE_FULL" },
      ],
    });
    const { user, input, unmount } = renderField();
    await user.upload(input, pdf());
    expect(
      await screen.findByText(/Your answers are still saved, so you can come/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Try/ })).toBeEnabled();
    unmount();

    const optional = renderField({ ...resume, required: false });
    await optional.user.upload(optional.input, pdf());
    expect(
      await screen.findByText(/or send the form without this file/),
    ).toBeInTheDocument();
  });
});
