import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface Database {
  public: {
    Tables: Record<
      string,
      {
        Row: Record<string, unknown>;
        Insert: Record<string, unknown>;
        Update: Record<string, unknown>;
        Relationships: [];
      }
    >;
    Views: Record<
      string,
      {
        Row: Record<string, unknown>;
        Relationships: [];
      }
    >;
    Functions: Record<
      string,
      {
        Args: Record<string, unknown>;
        Returns: unknown;
      }
    >;
  };
}

export type AppSupabaseClient = SupabaseClient<Database, "public">;

export interface SupabaseEnv {
  readonly VITE_SUPABASE_URL?: string | undefined;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string | undefined;
}

export interface SupabaseConfig {
  readonly url: string;
  readonly publishableKey: string;
}

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

function isLegacyServiceRoleJwt(key: string): boolean {
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  const payload = parts[1];
  if (!payload || typeof atob !== "function") return false;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );
    const parsed: unknown = JSON.parse(atob(padded));
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      "role" in parsed &&
      parsed.role === "service_role"
    );
  } catch {
    return false;
  }
}

function validateConfig(url: string, publishableKey: string): SupabaseConfig {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new SupabaseConfigError(
      "VITE_SUPABASE_URL must be a valid http(s) URL.",
    );
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new SupabaseConfigError(
      "VITE_SUPABASE_URL must use the http or https protocol.",
    );
  }

  if (
    publishableKey.startsWith("sb_secret_") ||
    isLegacyServiceRoleJwt(publishableKey)
  ) {
    throw new SupabaseConfigError(
      "VITE_SUPABASE_PUBLISHABLE_KEY must be a publishable key, never a secret or service_role key.",
    );
  }

  return {
    url: parsedUrl.href.replace(/\/+$/, ""),
    publishableKey,
  };
}

function readDefaultEnv(): SupabaseEnv {
  const env = import.meta.env as Record<string, unknown>;
  return {
    VITE_SUPABASE_URL:
      typeof env.VITE_SUPABASE_URL === "string"
        ? env.VITE_SUPABASE_URL
        : undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY:
      typeof env.VITE_SUPABASE_PUBLISHABLE_KEY === "string"
        ? env.VITE_SUPABASE_PUBLISHABLE_KEY
        : undefined,
  };
}

/**
 * Reads and validates Supabase client configuration from Vite environment
 * variables. Returns `null` when both variables are unset so static builds
 * and tests without `.env.local` do not fail on import.
 */
export function getSupabaseConfig(
  env: SupabaseEnv = readDefaultEnv(),
): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim() ?? "";
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

  if (!url && !publishableKey) {
    return null;
  }

  if (!url || !publishableKey) {
    throw new SupabaseConfigError(
      "Both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must be set.",
    );
  }

  return validateConfig(url, publishableKey);
}

export function isSupabaseConfigured(
  env: SupabaseEnv = readDefaultEnv(),
): boolean {
  try {
    return getSupabaseConfig(env) !== null;
  } catch {
    return false;
  }
}

export function createSupabaseClient(
  env: SupabaseEnv = readDefaultEnv(),
): AppSupabaseClient {
  const config = getSupabaseConfig(env);
  if (!config) {
    throw new SupabaseConfigError(
      "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    );
  }

  return createClient<Database, "public">(config.url, config.publishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
}

let cachedClient: AppSupabaseClient | null = null;

/**
 * Returns the lazily created browser Supabase client singleton.
 */
export function getSupabaseClient(): AppSupabaseClient {
  cachedClient ??= createSupabaseClient();
  return cachedClient;
}

/**
 * Clears the cached singleton client. Intended for unit tests.
 */
export function resetSupabaseClient(): void {
  cachedClient = null;
}
