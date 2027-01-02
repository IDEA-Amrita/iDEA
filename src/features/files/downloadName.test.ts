import { describe, expect, it } from "vitest";
import { downloadName } from "./downloadName";

const pdf = (fileName: string) => ({ fileName, mimeType: "application/pdf" });

describe("downloadName", () => {
  it("puts the labels before the original name", () => {
    expect(
      downloadName(["Recruitment 2027", "1a2b3c4d"], pdf("Resume.pdf")),
    ).toBe("Recruitment 2027 - 1a2b3c4d - Resume.pdf");
    expect(downloadName(["", "Ravi"], pdf("Resume.PDF"))).toBe(
      "Ravi - Resume.pdf",
    );
    expect(
      downloadName([], { fileName: "me.jpeg", mimeType: "image/jpeg" }),
    ).toBe("me.jpeg");
  });

  it("keeps names in other languages", () => {
    expect(downloadName([], pdf("சுயவிவரம்.pdf"))).toBe("சுயவிவரம்.pdf");
  });

  it("never saves a file as something that can run", () => {
    expect(downloadName([], pdf("Resume.pdf.exe"))).toBe("Resume.pdf.pdf");
    expect(downloadName([], pdf("Resume"))).toBe("Resume.pdf");
    // A hidden character that shows "Resumefdp.exe" as "Resumeexe.pdf".
    expect(downloadName([], pdf("Resume\u202Efdp.exe"))).toBe("Resume fdp.pdf");
  });

  it("removes paths and characters a computer refuses", () => {
    expect(downloadName([], pdf("../../etc/passwd.pdf"))).toBe(
      "etc passwd.pdf",
    );
    expect(downloadName(["A/B: C?"], pdf('a"b|c*.pdf'))).toBe(
      "A B C - a b c.pdf",
    );
    expect(downloadName([], pdf(".."))).toBe("file.pdf");
    expect(downloadName([], pdf("a".repeat(255)))).toHaveLength(154);
  });
});
