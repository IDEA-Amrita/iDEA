import { describe, expect, it } from "vitest";
import {
  acceptedFiles,
  checkFile,
  fileLimits,
  fileTypeNames,
  formatBytes,
  mimeTypeOf,
} from "./fileRules";

describe("file rules", () => {
  it("uses the site's defaults for missing limits", () => {
    expect(fileLimits({ maxFiles: 3 })).toEqual({
      allowedMimeTypes: [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
      ],
      maxFileSizeBytes: 5 * 1024 * 1024,
      maxFiles: 3,
    });
  });

  it("accepts a file of exactly the maximum size", () => {
    const limits = fileLimits({});
    const check = (sizeBytes: number, mimeType = "application/pdf") =>
      checkFile({ mimeType, sizeBytes }, limits);
    expect(check(limits.maxFileSizeBytes)).toBeNull();
    expect(check(limits.maxFileSizeBytes + 1)).toBe("FILE_TOO_LARGE");
    expect(check(0)).toBe("FILE_EMPTY");
    expect(check(1, "text/html")).toBe("FILE_TYPE_NOT_ALLOWED");
  });

  it("finds the type when the computer gives none or its own", () => {
    expect(mimeTypeOf({ name: "Notes.DOCX", type: "" })).toContain("wordproc");
    expect(
      mimeTypeOf({ name: "a.zip", type: "application/x-zip-compressed" }),
    ).toBe("application/zip");
    expect(mimeTypeOf({ name: "noext", type: "image/png" })).toBe("image/png");
  });

  it("describes types and sizes for people", () => {
    expect(fileTypeNames(["application/pdf"])).toBe("PDF");
    expect(fileTypeNames(["image/jpeg", "image/png", "text/csv"])).toBe(
      "JPG, PNG or text/csv",
    );
    expect(acceptedFiles(["image/jpeg"])).toBe("image/jpeg,.jpg,.jpeg");
    expect(
      [512, 2048, 284113, 1048575, 5242880, 1610612736].map(formatBytes),
    ).toEqual(["512 B", "2 KB", "277 KB", "1 MB", "5 MB", "1.5 GB"]);
  });
});
