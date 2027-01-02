/** Replies, error codes and CORS, as in docs/contracts/submission.md. */

const MAX_BODY_BYTES = 16 * 1024;

/** The live site, its previews and local development. */
const ALLOWED_ORIGINS = [
  /^https:\/\/([a-z0-9-]+\.)?idea-club\.pages\.dev$/,
  /^http:\/\/(localhost|127\.0\.0\.1):5173$/,
];

const ERROR_STATUS = {
  INVALID_REQUEST: 400,
  NOT_ALLOWED: 403,
  FORM_NOT_FOUND: 404,
  UPLOAD_NOT_FOUND: 404,
  VERSION_NOT_FOUND: 409,
  FORM_NOT_OPEN: 409,
  FORM_CLOSED: 409,
  FILE_NOT_RECEIVED: 409,
  TOO_MANY_FILES: 409,
  UPLOAD_EXPIRED: 409,
  UPLOAD_SESSION_ENDED: 409,
  REQUEST_TOO_LARGE: 413,
  FILE_EMPTY: 422,
  FILE_TOO_LARGE: 422,
  FILE_TYPE_NOT_ALLOWED: 422,
  FILE_MISMATCH: 422,
  SERVER_ERROR: 500,
  STORAGE_FULL: 507,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;
export type Failure = { ok: false; error: ErrorCode } & Record<string, unknown>;
export type Reply = ({ ok: true } & Record<string, unknown>) | Failure;
export type JsonObject = Record<string, unknown>;

export function fail(error: ErrorCode, details: JsonObject = {}): Failure {
  return { ok: false, error, ...details };
}

export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
  );
}

/** Up to 100 upload IDs, as sent by the admin pages. */
export function readUploadIds(body: JsonObject): string[] | null {
  const { uploadIds } = body;
  return Array.isArray(uploadIds) &&
    uploadIds.length > 0 &&
    uploadIds.length <= 100 &&
    uploadIds.every(isUuid)
    ? uploadIds
    : null;
}

async function run(
  request: Request,
  handler: (body: JsonObject, request: Request) => Promise<Reply>,
): Promise<Reply> {
  if (request.method !== "POST") return fail("INVALID_REQUEST");
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
    return fail("REQUEST_TOO_LARGE");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return fail("REQUEST_TOO_LARGE");

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("INVALID_REQUEST");
  }
  return isObject(body) ? handler(body, request) : fail("INVALID_REQUEST");
}

/** Serves one function: JSON in, `{ ok, … }` out. */
export function serveJson(
  handler: (body: JsonObject, request: Request) => Promise<Reply>,
) {
  Deno.serve(async (request) => {
    const headers = new Headers({ Vary: "Origin" });
    const origin = request.headers.get("Origin") ?? "";
    if (ALLOWED_ORIGINS.some((allowed) => allowed.test(origin))) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set(
        "Access-Control-Allow-Headers",
        "apikey, authorization, content-type, x-client-info",
      );
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    let reply: Reply;
    try {
      reply = await run(request, handler);
    } catch (error) {
      // Messages only. Requests hold session IDs, which are never logged.
      console.error(error instanceof Error ? error.message : "Unknown error");
      reply = fail("SERVER_ERROR");
    }
    return Response.json(reply, {
      status: reply.ok ? 200 : ERROR_STATUS[reply.error],
      headers,
    });
  });
}
