import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema/*.ts",
  out: "./supabase/migrations",
  // Timestamped file names, the format the Supabase CLI expects.
  migrations: { prefix: "supabase" },
  // Supabase already creates anon, authenticated and service_role.
  entities: { roles: { provider: "supabase" } },
  strict: true,
});
