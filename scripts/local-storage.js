/**
 * A stand-in for the Backblaze bucket, for development without an account.
 * It keeps files in memory and checks every signature itself, so a wrong link
 * fails here as it would on Backblaze.
 *
 *   node scripts/local-storage.js
 *
 * It prints the lines to put in supabase/functions/.env.
 */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const PORT = 9100;
/** How the Edge Functions, which run in Docker, reach this computer. */
const HOST = `host.docker.internal:${PORT}`;
const REGION = "us-east-1";

export const LOCAL_STORAGE_SETTINGS = {
  B2_ENDPOINT: `http://${HOST}`,
  B2_BUCKET: "local-form-uploads",
  B2_KEY_ID: "local-key",
  B2_APPLICATION_KEY: "local-secret",
};

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const hmac = (key, text) => createHmac("sha256", key).update(text).digest();
const encode = (text) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** AWS Signature Version 4, written from its documentation. */
export function signature({
  method,
  path,
  query,
  headers,
  payloadHash,
  date,
  region,
  secret,
}) {
  const day = date.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const names = Object.keys(headers).sort();
  const request = [
    method,
    path,
    query
      .map(([name, value]) => `${encode(name)}=${encode(value)}`)
      .sort()
      .join("&"),
    ...names.map((name) => `${name}:${headers[name].trim()}`),
    "",
    names.join(";"),
    payloadHash,
  ].join("\n");
  const key = [day, region, "s3", "aws4_request"].reduce(hmac, `AWS4${secret}`);
  return hmac(
    key,
    ["AWS4-HMAC-SHA256", date, scope, sha256(request)].join("\n"),
  ).toString("hex");
}

/** Why a request is refused, or null if its signature is right. */
function checkSignature(request, url) {
  const signedLink = url.searchParams.has("X-Amz-Signature");
  const authorization = request.headers.authorization ?? "";
  const given = signedLink
    ? {
        credential: url.searchParams.get("X-Amz-Credential"),
        names: url.searchParams.get("X-Amz-SignedHeaders"),
        signature: url.searchParams.get("X-Amz-Signature"),
        date: url.searchParams.get("X-Amz-Date"),
      }
    : {
        credential: /Credential=([^,]+)/.exec(authorization)?.[1],
        names: /SignedHeaders=([^,]+)/.exec(authorization)?.[1],
        signature: /Signature=([0-9a-f]+)/.exec(authorization)?.[1],
        date: request.headers["x-amz-date"],
      };
  if (!given.credential || !given.names || !given.date) return "AccessDenied";

  const [keyId, , region] = given.credential.split("/");
  if (keyId !== LOCAL_STORAGE_SETTINGS.B2_KEY_ID || region !== REGION) {
    return "InvalidAccessKeyId";
  }

  const start = Date.parse(
    given.date.replace(
      /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,
      "$1-$2-$3T$4:$5:$6Z",
    ),
  );
  const life = signedLink ? Number(url.searchParams.get("X-Amz-Expires")) : 900;
  if (!(Date.now() < start + life * 1000)) return "ExpiredToken";

  const expected = signature({
    method: request.method,
    path: url.pathname,
    query: [...url.searchParams].filter(([name]) => name !== "X-Amz-Signature"),
    headers: Object.fromEntries(
      given.names
        .split(";")
        .map((name) => [
          name,
          name === "host" ? HOST : (request.headers[name] ?? ""),
        ]),
    ),
    payloadHash: signedLink
      ? "UNSIGNED-PAYLOAD"
      : request.headers["x-amz-content-sha256"],
    date: given.date,
    region,
    secret: LOCAL_STORAGE_SETTINGS.B2_APPLICATION_KEY,
  });
  return expected === given.signature ? null : "SignatureDoesNotMatch";
}

/** Starts the stand-in. `files` maps each path to its versions, newest first. */
export async function startLocalStorage() {
  const files = new Map();
  const storage = { files, refuseDeletes: false };

  function respond(request, body, url) {
    const error = checkSignature(request, url);
    if (error)
      return { status: 403, body: `<Error><Code>${error}</Code></Error>` };

    const prefix = `/${LOCAL_STORAGE_SETTINGS.B2_BUCKET}`;
    if (!url.pathname.startsWith(prefix)) return { status: 404 };
    const key = decodeURIComponent(url.pathname.slice(prefix.length + 1));
    const versions = files.get(key) ?? [];
    const versionId = url.searchParams.get("versionId");

    if (request.method === "GET" && url.searchParams.has("versions")) {
      const wanted = url.searchParams.get("prefix") ?? "";
      const entries = [...files]
        .filter(([name]) => name.startsWith(wanted))
        .flatMap(([name, list]) =>
          list.map(({ id, hidden }) => {
            const tag = hidden ? "DeleteMarker" : "Version";
            return `<${tag}><Key>${name}</Key><VersionId>${id}</VersionId></${tag}>`;
          }),
        );
      return {
        status: 200,
        body: `<ListVersionsResult><IsTruncated>false</IsTruncated>${entries.join("")}</ListVersionsResult>`,
      };
    }

    if (request.method === "PUT") {
      const id = randomUUID();
      const type = request.headers["content-type"] ?? "";
      files.set(key, [{ id, type, body }, ...versions]);
      return { status: 200, headers: { "x-amz-version-id": id } };
    }

    if (request.method === "DELETE") {
      if (storage.refuseDeletes) return { status: 503 };
      // Without a version, Backblaze only hides the file.
      const left = versionId
        ? versions.filter(({ id }) => id !== versionId)
        : [{ id: randomUUID(), hidden: true }, ...versions];
      if (left.length > 0) files.set(key, left);
      else files.delete(key);
      return { status: 204 };
    }

    const file = versionId
      ? versions.find(({ id }) => id === versionId)
      : versions[0];
    if (!file || file.hidden) return { status: 404 };
    return {
      status: 200,
      body: file.body,
      headers: {
        "x-amz-version-id": file.id,
        "content-type": file.type,
        "content-length": String(file.body.length),
      },
    };
  }

  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);

    // The CORS rule from docs/storage.md.
    if (request.headers.origin === "http://localhost:5173") {
      response.setHeader("Access-Control-Allow-Origin", request.headers.origin);
      response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, PUT");
      response.setHeader("Access-Control-Allow-Headers", "content-type");
    }
    if (request.method === "OPTIONS") return response.writeHead(204).end();

    const url = new URL(request.url, `http://${HOST}`);
    const reply = respond(request, Buffer.concat(chunks), url);
    response.writeHead(reply.status, reply.headers);
    response.end(request.method === "HEAD" ? undefined : reply.body);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  return Object.assign(storage, { stop: () => server.close() });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await startLocalStorage();
  console.log(
    `Local storage is running on port ${PORT}. Stop it with Ctrl+C.\n`,
  );
  console.log("Put these lines in supabase/functions/.env:\n");
  for (const [name, value] of Object.entries(LOCAL_STORAGE_SETTINGS)) {
    console.log(`${name}=${value}`);
  }
}
