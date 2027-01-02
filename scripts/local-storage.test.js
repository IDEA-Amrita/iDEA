import { describe, expect, it } from "vitest";
import { signature } from "./local-storage.js";

describe("local storage", () => {
  // "Authenticating Requests: Using Query Parameters" in the Amazon S3 API
  // documentation. The keys are Amazon's published example.
  it("gives the signature from the Amazon S3 documentation", () => {
    expect(
      signature({
        method: "GET",
        path: "/test.txt",
        query: [
          ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
          [
            "X-Amz-Credential",
            "AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request",
          ],
          ["X-Amz-Date", "20130524T000000Z"],
          ["X-Amz-Expires", "86400"],
          ["X-Amz-SignedHeaders", "host"],
        ],
        headers: { host: "examplebucket.s3.amazonaws.com" },
        payloadHash: "UNSIGNED-PAYLOAD",
        date: "20130524T000000Z",
        region: "us-east-1",
        secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      }),
    ).toBe("aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });
});
