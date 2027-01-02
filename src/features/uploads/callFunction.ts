import { getSupabaseClient } from "../../lib/supabase";

const TIMEOUT_MS = 30_000;

interface FunctionFailure {
  readonly ok: false;
  readonly error: string;
}

function isReply(value: unknown): value is { ok: boolean } {
  return typeof value === "object" && value !== null && "ok" in value;
}

export type FunctionReply<T> =
  (T & { readonly ok: true; readonly error?: undefined }) | FunctionFailure;

/**
 * Calls an Edge Function and returns its reply, including a refusal. Anything
 * else, such as a lost connection, becomes `SERVER_ERROR`.
 */
export async function callFunction<T extends object>(
  name: string,
  body: Record<string, unknown>,
): Promise<FunctionReply<T>> {
  try {
    const { data, error } = (await getSupabaseClient().functions.invoke(name, {
      body,
      timeout: TIMEOUT_MS,
    })) as { data: unknown; error: { context?: unknown } | null };
    const reply: unknown =
      error?.context instanceof Response ? await error.context.json() : data;
    if (isReply(reply)) return reply as FunctionReply<T>;
  } catch {
    // Handled below, like every other reply that is not ours.
  }
  return { ok: false, error: "SERVER_ERROR" };
}
