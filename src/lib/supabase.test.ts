import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SupabaseConfigError,
  createSupabaseClient,
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
  resetSupabaseClient,
} from "./supabase";

const TEST_URL = "http://127.0.0.1:54321";
const TEST_PUBLISHABLE_KEY = "sb_publishable_local_test_key";

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.signature`;
}

describe("supabase client configuration", () => {
  afterEach(() => {
    resetSupabaseClient();
    vi.unstubAllEnvs();
  });

  it("returns null when neither environment variable is set", () => {
    expect(getSupabaseConfig({})).toBeNull();
    expect(isSupabaseConfigured({})).toBe(false);
  });

  it("reads and normalizes a valid configuration", () => {
    const config = getSupabaseConfig({
      VITE_SUPABASE_URL: "  http://127.0.0.1:54321/  ",
      VITE_SUPABASE_PUBLISHABLE_KEY: `  ${TEST_PUBLISHABLE_KEY}  `,
    });

    expect(config).toEqual({
      url: TEST_URL,
      publishableKey: TEST_PUBLISHABLE_KEY,
    });
    expect(
      isSupabaseConfigured({
        VITE_SUPABASE_URL: TEST_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLISHABLE_KEY,
      }),
    ).toBe(true);
  });

  it("rejects partial configuration", () => {
    expect(() =>
      getSupabaseConfig({ VITE_SUPABASE_URL: TEST_URL }),
    ).toThrowError(SupabaseConfigError);
    expect(() =>
      getSupabaseConfig({
        VITE_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLISHABLE_KEY,
      }),
    ).toThrowError(SupabaseConfigError);
  });

  it("rejects invalid or non-http(s) URLs", () => {
    expect(() =>
      getSupabaseConfig({
        VITE_SUPABASE_URL: "not-a-url",
        VITE_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLISHABLE_KEY,
      }),
    ).toThrowError(SupabaseConfigError);

    expect(() =>
      getSupabaseConfig({
        VITE_SUPABASE_URL: "javascript:alert(1)",
        VITE_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLISHABLE_KEY,
      }),
    ).toThrowError(SupabaseConfigError);
  });

  it("rejects Supabase secret keys and legacy service_role JWTs", () => {
    expect(() =>
      getSupabaseConfig({
        VITE_SUPABASE_URL: TEST_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_should_never_be_in_browser",
      }),
    ).toThrowError(SupabaseConfigError);

    expect(() =>
      getSupabaseConfig({
        VITE_SUPABASE_URL: TEST_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: makeJwt({ role: "service_role" }),
      }),
    ).toThrowError(SupabaseConfigError);
  });

  it("throws when creating a client without configuration", () => {
    expect(() => createSupabaseClient({})).toThrowError(SupabaseConfigError);
  });

  it("creates a Supabase client from valid configuration", () => {
    const client = createSupabaseClient({
      VITE_SUPABASE_URL: TEST_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: TEST_PUBLISHABLE_KEY,
    });

    expect(client).toBeDefined();
    expect(typeof client.from).toBe("function");
    expect(typeof client.auth.getSession).toBe("function");
  });

  it("caches the singleton client from getSupabaseClient", () => {
    vi.stubEnv("VITE_SUPABASE_URL", TEST_URL);
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", TEST_PUBLISHABLE_KEY);

    const first = getSupabaseClient();
    const second = getSupabaseClient();

    expect(first).toBe(second);

    resetSupabaseClient();
    const third = getSupabaseClient();
    expect(third).not.toBe(first);
  });
});
