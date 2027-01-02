/** The private Backblaze bucket, through its S3 API. See docs/storage.md. */

import { AwsClient, AwsV4Signer } from "npm:aws4fetch@1.0.20";

const UPLOAD_URL_SECONDS = 10 * 60;
const DOWNLOAD_URL_SECONDS = 5 * 60;

interface StoredFile {
  versionId: string;
  sizeBytes: number;
  mimeType: string;
}

function setting(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function expiresIn(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

/** Throws if a setting is missing, so call it before changing anything. */
export function connectStorage() {
  const endpoint = setting("B2_ENDPOINT").replace(/\/+$/, "");
  const bucketUrl = `${/^https?:\/\//.test(endpoint) ? endpoint : `https://${endpoint}`}/${setting("B2_BUCKET")}`;
  const keys = {
    accessKeyId: setting("B2_KEY_ID"),
    secretAccessKey: setting("B2_APPLICATION_KEY"),
    service: "s3",
  };
  const client = new AwsClient({ ...keys, retries: 2 });

  async function request(method: string, path: string): Promise<Response> {
    const response = await client.fetch(`${bucketUrl}${path}`, { method });
    if (!response.ok && response.status !== 404) {
      await response.body?.cancel();
      throw new Error(`Backblaze ${method}: HTTP ${response.status}`);
    }
    return response;
  }

  async function signedUrl(
    method: string,
    path: string,
    seconds: number,
    headers: Record<string, string> = {},
  ): Promise<string> {
    const url = new URL(`${bucketUrl}${path}`);
    url.searchParams.set("X-Amz-Expires", String(seconds));
    const signer = new AwsV4Signer({
      ...keys,
      method,
      url: url.href,
      headers,
      allHeaders: true,
      signQuery: true,
    });
    return (await signer.sign()).url.href;
  }

  return {
    /** The type and size are part of the signature, so no other file fits. */
    async uploadUrl(objectKey: string, mimeType: string, sizeBytes: number) {
      return {
        expiresAt: expiresIn(UPLOAD_URL_SECONDS),
        uploadUrl: await signedUrl("PUT", `/${objectKey}`, UPLOAD_URL_SECONDS, {
          "Content-Type": mimeType,
          "Content-Length": String(sizeBytes),
        }),
      };
    },

    async downloadUrl(objectKey: string, versionId: string) {
      return {
        expiresAt: expiresIn(DOWNLOAD_URL_SECONDS),
        url: await signedUrl(
          "GET",
          `/${objectKey}?versionId=${encodeURIComponent(versionId)}`,
          DOWNLOAD_URL_SECONDS,
        ),
      };
    },

    /** The newest version of a file, or null if it never arrived. */
    async find(objectKey: string): Promise<StoredFile | null> {
      const response = await request("HEAD", `/${objectKey}`);
      if (response.status === 404) return null;
      const versionId = response.headers.get("x-amz-version-id");
      if (!versionId) throw new Error("Backblaze sent no version ID");
      return {
        versionId,
        sizeBytes: Number(response.headers.get("Content-Length")),
        mimeType: response.headers.get("Content-Type") ?? "",
      };
    },

    /**
     * Deletes every version. Deleting without a version ID would only hide the
     * file, and it would still use space. Safe to repeat.
     */
    async deleteFile(objectKey: string): Promise<void> {
      let truncated = true;
      while (truncated) {
        const response = await request(
          "GET",
          `?versions&prefix=${encodeURIComponent(objectKey)}`,
        );
        const list = await response.text();
        if (!list.includes("<ListVersionsResult")) {
          throw new Error("Backblaze sent no list of versions");
        }
        truncated = list.includes("<IsTruncated>true</IsTruncated>");
        const versions = list.matchAll(
          /<(Version|DeleteMarker)>[\s\S]*?<\/\1>/g,
        );
        for (const [version] of versions) {
          const key = /<Key>([^<]*)<\/Key>/.exec(version)?.[1];
          const id = /<VersionId>([^<]*)<\/VersionId>/.exec(version)?.[1];
          if (key !== objectKey || !id) continue;
          const deleted = await request(
            "DELETE",
            `/${objectKey}?versionId=${encodeURIComponent(id)}`,
          );
          await deleted.body?.cancel();
        }
      }
    },
  };
}

export type FormStorage = ReturnType<typeof connectStorage>;
