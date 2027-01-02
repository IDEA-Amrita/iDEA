/**
 * Runs the whole upload path against the local database and Edge Functions,
 * with scripts/local-storage.js in place of Backblaze. The checks on GitHub do
 * not start Edge Functions, so run this after changing any upload function:
 *
 *   npm run db:start
 *   node scripts/test-uploads.js
 *
 * It removes everything it creates.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { LOCAL_STORAGE_SETTINGS, startLocalStorage } from "./local-storage.js";

const ORIGIN = "http://localhost:5173";
const CLEANUP_SECRET = randomUUID();
const MB = 1024 * 1024;

const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = JSON.parse(
  execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);

let failures = 0;
function check(name, actual, expected) {
  const passed = isDeepStrictEqual(actual, expected);
  if (!passed) failures += 1;
  console.log(`${passed ? "  ok  " : "FAILED"} ${name}`);
  if (!passed) console.log("       got", actual, "\n       not", expected);
}

/** Runs SQL as the database owner and returns the first value. */
function sql(text) {
  return execFileSync(
    "docker",
    [
      ..."exec -i supabase_db_idea psql -U postgres -d postgres -qAt".split(
        " ",
      ),
      ..."-v ON_ERROR_STOP=1".split(" "),
    ],
    { input: text, encoding: "utf8" },
  ).trim();
}

async function post(url, body, headers) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, ...(await response.json()) };
}

function callFunction(name, body, { token, secret } = {}) {
  return post(`${API_URL}/functions/v1/${name}`, body, {
    apikey: PUBLISHABLE_KEY,
    Origin: ORIGIN,
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(secret && { "x-cleanup-secret": secret }),
  });
}

/** Links name the computer as Docker sees it. */
const toLocal = (url) => url.replace("host.docker.internal", "127.0.0.1");

async function startFunctions() {
  const folder = mkdtempSync(join(tmpdir(), "idea-uploads-"));
  const envFile = join(folder, "env");
  writeFileSync(
    envFile,
    Object.entries({ ...LOCAL_STORAGE_SETTINGS, CLEANUP_SECRET })
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
  const server = spawn(
    "npx",
    ["supabase", "functions", "serve", "--env-file", envFile],
    { stdio: ["ignore", "pipe", "pipe"], detached: true },
  );
  let output = "";
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (text) => (output += text));
  }

  const functions = {
    output: () => output,
    stop() {
      // npx starts other programs, so stop the whole group.
      process.kill(-server.pid, "SIGINT");
      rmSync(folder, { recursive: true });
    },
  };
  for (let second = 0; second < 90; second += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // An empty request is answered as soon as the function can run.
    const reply = await callFunction("verify-upload", {}).catch(() => null);
    if (reply?.error === "INVALID_REQUEST") return functions;
  }
  functions.stop();
  throw new Error(`The Edge Functions did not start:\n${output}`);
}

const formId = randomUUID();
const email = `uploads-${formId.slice(0, 8)}`;
const userIds = [];

/** Creates an account that exists only for this run, and signs it in. */
async function signIn(name, metadata) {
  const account = {
    email: `${email}-${name}@example.test`,
    password: randomUUID(),
  };
  const user = await post(
    `${API_URL}/auth/v1/admin/users`,
    { ...account, email_confirm: true, app_metadata: metadata },
    { apikey: SECRET_KEY },
  );
  userIds.push(user.id);
  const session = await post(
    `${API_URL}/auth/v1/token?grant_type=password`,
    account,
    { apikey: PUBLISHABLE_KEY },
  );
  return session.access_token;
}

const pdf = (bytes) => Buffer.alloc(bytes, "%PDF");

/** Asks for a link. */
function ask(changes = {}) {
  return callFunction("create-upload-url", {
    formId,
    formVersion: 1,
    fieldId: "resume",
    fileName: "Résumé (final).pdf",
    mimeType: "application/pdf",
    sizeBytes: 1000,
    uploadSessionId: null,
    replacesUploadId: null,
    turnstileToken: null,
    ...changes,
  });
}

function send(link, body = pdf(1000), headers = link.headers) {
  return fetch(toLocal(link.uploadUrl), { method: "PUT", headers, body });
}

function verify({ uploadId, uploadSessionId }) {
  return callFunction("verify-upload", { uploadId, uploadSessionId });
}

/** Stands in for submit_form_response, which does not exist yet. */
function submit(link, fieldId = "resume") {
  return JSON.parse(
    sql(`select public.attach_form_uploads(gen_random_uuid(), '${formId}', 1, '${link.uploadSessionId}',
      '[{"fieldId": "${fieldId}", "uploadId": "${link.uploadId}"}]')`),
  );
}

const setForm = (changes) =>
  sql(`update public.forms set ${changes} where id = '${formId}'`);
const statusOf = ({ uploadId }) =>
  sql(`select status from public.form_uploads where id = '${uploadId}'`);
const versionsOf = (storage, { uploadId }) =>
  storage.files.get(`forms/${formId}/${uploadId}`)?.length ?? 0;
const brief = ({ status, error }) => `${status} ${error ?? "ok"}`;

async function testUploads(storage) {
  console.log("\nA good file");
  const good = await ask();
  check("a link is given", brief(good), "200 ok");
  check("the type goes with it", good.headers, {
    "Content-Type": "application/pdf",
  });
  check(
    "the session ID is not in the link",
    good.uploadUrl.includes(good.uploadSessionId),
    false,
  );
  check(
    "checking too early",
    brief(await verify(good)),
    "409 FILE_NOT_RECEIVED",
  );
  check("another size is refused", (await send(good, pdf(6 * MB))).status, 403);
  check(
    "another type is refused",
    (await send(good, pdf(1000), { "Content-Type": "text/html" })).status,
    403,
  );
  check("the file is accepted", (await send(good)).status, 200);
  const verified = {
    status: 200,
    ok: true,
    uploadId: good.uploadId,
    fileName: "Résumé (final).pdf",
    sizeBytes: 1000,
  };
  check("the file is checked", await verify(good), verified);
  check("checking twice gives the same reply", await verify(good), verified);
  check("the database has it", statusOf(good), "uploaded");

  console.log("\nBad requests");
  const stranger = { ...good, uploadSessionId: randomUUID() };
  check(
    "someone else's session",
    brief(await verify(stranger)),
    "404 UPLOAD_NOT_FOUND",
  );
  check(
    "a wrong type",
    brief(await ask({ mimeType: "text/html" })),
    "422 FILE_TYPE_NOT_ALLOWED",
  );
  check(
    "a file over 5 MB",
    brief(await ask({ sizeBytes: 5 * MB + 1 })),
    "422 FILE_TOO_LARGE",
  );
  check("an empty file", brief(await ask({ sizeBytes: 0 })), "422 FILE_EMPTY");
  check(
    "a second file",
    brief(await ask({ uploadSessionId: good.uploadSessionId })),
    "409 TOO_MANY_FILES",
  );
  check(
    "a text question",
    brief(await ask({ fieldId: "name" })),
    "400 INVALID_REQUEST",
  );
  check(
    "an unknown question",
    brief(await ask({ fieldId: "nope" })),
    "400 INVALID_REQUEST",
  );
  check(
    "an unknown form",
    brief(await ask({ formId: randomUUID() })),
    "404 FORM_NOT_FOUND",
  );
  check(
    "an unknown version",
    brief(await ask({ formVersion: 9 })),
    "409 VERSION_NOT_FOUND",
  );
  check(
    "a broken form ID",
    brief(await ask({ formId: "1 or 1=1" })),
    "400 INVALID_REQUEST",
  );
  check(
    "a name over 255 characters",
    brief(await ask({ fileName: "a".repeat(256) })),
    "400 INVALID_REQUEST",
  );
  check(
    "a huge request",
    brief(await ask({ extra: "a".repeat(20000) })),
    "413 REQUEST_TOO_LARGE",
  );

  console.log("\nA file that is not what was declared");
  const swapped = await ask();
  await send(swapped);
  // Changes the stored file, as only a fault in the link check could.
  storage.files.get(`forms/${formId}/${swapped.uploadId}`)[0].body = pdf(2000);
  check("it is refused", brief(await verify(swapped)), "422 FILE_MISMATCH");
  check("it is gone from storage", versionsOf(storage, swapped), 0);
  check("the database says so", statusOf(swapped), "failed");

  console.log("\nWhen the form is not open");
  setForm("closes_at = now() - interval '1 minute'");
  check("past its closing time", brief(await ask()), "409 FORM_CLOSED");
  setForm("closes_at = null, status = 'closed'");
  check("closed by hand", brief(await ask()), "409 FORM_CLOSED");
  check("checking a file still works", brief(await verify(good)), "200 ok");
  setForm("status = 'scheduled', opens_at = null");
  const waiting = await ask();
  check(
    "scheduled without a date",
    [brief(waiting), waiting.opensAt],
    ["409 FORM_NOT_OPEN", null],
  );
  setForm("opens_at = now() + interval '1 day'");
  check("opening tomorrow", brief(await ask()), "409 FORM_NOT_OPEN");
  setForm("status = 'draft'");
  check("a draft", brief(await ask()), "404 FORM_NOT_FOUND");
  setForm("status = 'published', opens_at = null");

  console.log("\nTwo people and the last of the space");
  sql(`insert into public.form_uploads (form_id, field_id, session_hash, object_key, original_filename, mime_type, size_bytes)
    select '${formId}', 'filler', 'filler', 'filler-${formId}', 'filler', 'x',
      (public.storage_limits() ->> 'stopBytes')::bigint - 1500 - coalesce(sum(used_bytes), 0)
    from public.form_upload_usage`);
  const race = await Promise.all([ask(), ask(), ask(), ask()]);
  check("only one gets it", race.map(brief).sort(), [
    "200 ok",
    "507 STORAGE_FULL",
    "507 STORAGE_FULL",
    "507 STORAGE_FULL",
  ]);
  sql(`delete from public.form_uploads where object_key = 'filler-${formId}'`);

  return good;
}

async function testAdminSide(storage, good) {
  const admin = await signIn("admin", { role: "admin" });
  const member = await signIn("member", {});
  const download = (uploadIds, options) =>
    callFunction("create-download-urls", { uploadIds }, options);

  console.log("\nDownloads");
  const early = await download([good.uploadId], { token: admin });
  check("a file that was not submitted", early.skipped, [
    { uploadId: good.uploadId, reason: "NOT_SUBMITTED" },
  ]);
  check("submitting attaches it", submit(good), { ok: true });
  check(
    "the public",
    brief(await download([good.uploadId])),
    "403 NOT_ALLOWED",
  );
  check(
    "a normal user",
    brief(await download([good.uploadId], { token: member })),
    "403 NOT_ALLOWED",
  );
  check(
    "a made-up login",
    brief(await download([good.uploadId], { token: "abc" })),
    "403 NOT_ALLOWED",
  );

  const missing = randomUUID();
  const given = await download([good.uploadId, missing], { token: admin });
  check(
    "an admin gets the name",
    given.files?.[0]?.fileName,
    "Résumé (final).pdf",
  );
  check("missing files are named", given.skipped, [
    { uploadId: missing, reason: "NOT_FOUND" },
  ]);
  const link = toLocal(given.files[0].url);
  const file = Buffer.from(await (await fetch(link)).arrayBuffer());
  check("the link gives the same file", file.equals(pdf(1000)), true);
  check(
    "a changed link fails",
    (await fetch(link.replace(good.uploadId, missing))).status,
    403,
  );

  // The link from before submitting still works for a few minutes.
  await send(good, Buffer.alloc(1000, "evil"));
  const again = Buffer.from(await (await fetch(link)).arrayBuffer());
  check("a later upload cannot swap it", again.equals(pdf(1000)), true);

  console.log("\nClean-up");
  const clean = (secret) => callFunction("cleanup-uploads", {}, { secret });
  check("the public cannot start it", brief(await clean()), "403 NOT_ALLOWED");
  check(
    "nor can an admin",
    brief(await callFunction("cleanup-uploads", {}, { token: admin })),
    "403 NOT_ALLOWED",
  );

  const kept = await ask({ fieldId: "portfolio" });
  await send(kept);
  await verify(kept);
  sql(
    `update public.form_uploads set expires_at = now() - interval '1 day' where id = '${good.uploadId}'`,
  );
  const expired = await download([good.uploadId], { token: admin });
  check("no link for an expired file", expired.skipped, [
    { uploadId: good.uploadId, reason: "EXPIRED" },
  ]);
  const cleaned = (deleted, failed) => ({
    status: 200,
    ok: true,
    deleted,
    failed,
  });
  check(
    "nothing is deleted while its link may still work",
    await clean(CLEANUP_SECRET),
    cleaned(0, 0),
  );
  sql(
    `update public.form_uploads set created_at = created_at - interval '2 hours' where form_id = '${formId}'`,
  );
  check("both versions are still stored", versionsOf(storage, good), 2);

  // The refused file from before is already gone, so only this one can fail.
  storage.refuseDeletes = true;
  check("when Backblaze fails", await clean(CLEANUP_SECRET), cleaned(1, 1));
  check("the file is not called deleted", statusOf(good), "expired");
  storage.refuseDeletes = false;

  check("the next run works", await clean(CLEANUP_SECRET), cleaned(1, 0));
  check("every version is gone", versionsOf(storage, good), 0);
  check("the record stays", statusOf(good), "deleted");
  check(
    "other files stay",
    [versionsOf(storage, kept), statusOf(kept)],
    [1, "uploaded"],
  );
  check("another run does nothing", await clean(CLEANUP_SECRET), cleaned(0, 0));

  console.log("\nDeleting by hand");
  const remove = (options) =>
    callFunction("delete-upload", { uploadIds: [kept.uploadId] }, options);
  check("the public", brief(await remove()), "403 NOT_ALLOWED");
  check(
    "a normal user",
    brief(await remove({ token: member })),
    "403 NOT_ALLOWED",
  );
  check("the file is untouched", versionsOf(storage, kept), 1);
  const removed = await remove({ token: admin });
  check("an admin", [brief(removed), removed.deleted], ["200 ok", 1]);
  check(
    "the file is gone",
    [versionsOf(storage, kept), statusOf(kept)],
    [0, "deleted"],
  );
  check(
    "it is in the audit log",
    sql(
      `select actor_email from public.audit_logs where action = 'upload.deleted' and entity_id = '${kept.uploadId}'`,
    ),
    `${email}-admin@example.test`,
  );
}

const storage = await startLocalStorage();
let functions;
try {
  // Clean-up works on the whole table, so a run must not touch real test data.
  const others = Number(
    sql("select count(*) from public.form_uploads where status <> 'deleted'"),
  );
  if (others > 0) {
    throw new Error(
      `${others} other uploads are in the local database. Run npm run db:reset first.`,
    );
  }
  functions = await startFunctions();
  const file = (id) => ({ id, type: "file", config: {} });
  const snapshot = {
    items: [{ id: "name", type: "text" }, file("resume"), file("portfolio")],
  };
  sql(`insert into public.forms (id, slug, title, status, published_version)
    values ('${formId}', 'uploads-${formId}', 'Upload test', 'published', 1);
    insert into public.form_versions (form_id, version, snapshot)
    values ('${formId}', 1, '${JSON.stringify(snapshot)}')`);

  const good = await testUploads(storage);
  await testAdminSide(storage, good);

  console.log("\nLogs");
  check(
    "no session ID was logged",
    functions.output().includes(good.uploadSessionId),
    false,
  );
  check(
    "no link was logged",
    functions.output().includes("X-Amz-Signature"),
    false,
  );
} finally {
  functions?.stop();
  storage.stop();
  sql(`delete from public.forms where id = '${formId}';
    delete from public.form_uploads where form_id = '${formId}';
    delete from auth.users where id = any ('{${userIds.join(",")}}');
    delete from public.audit_logs where actor_email like '${email}%';`);
}
console.log(failures === 0 ? "\nEverything passed." : `\n${failures} failed.`);
process.exitCode = failures === 0 ? 0 : 1;
