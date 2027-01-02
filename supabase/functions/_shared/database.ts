import { createClient } from "npm:@supabase/supabase-js@2.121.0";

function setting(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Supabase gives functions their keys as `{ "default": "sb_…" }`. */
function defaultKey(name: string): string {
  const keys = JSON.parse(setting(name)) as Record<string, string>;
  const key = keys.default;
  if (!key) throw new Error(`${name} has no default key`);
  return key;
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Full access, for the steps only the server may take. */
export function serverDatabase() {
  return createClient(
    setting("SUPABASE_URL"),
    defaultKey("SUPABASE_SECRET_KEYS"),
    options,
  );
}

/** The same access as whoever sent the request. */
export function callerDatabase(request: Request) {
  const authorization = request.headers.get("Authorization");
  return createClient(
    setting("SUPABASE_URL"),
    defaultKey("SUPABASE_PUBLISHABLE_KEYS"),
    {
      ...options,
      global: { headers: authorization ? { authorization } : {} },
    },
  );
}

interface Result<T> {
  data: T;
  error: { message: string } | null;
  status: number;
}

/** The data of a query, or an error that ends the request. */
export function unwrap<T>({ data, error }: Result<T>): NonNullable<T> {
  if (error) throw new Error(`Database: ${error.message}`);
  if (data === null || data === undefined) throw new Error("Database: no data");
  return data;
}

/** True when the caller is not signed in, or is not an admin. */
export function isRefused({ status }: { status: number }): boolean {
  return status === 401 || status === 403;
}
