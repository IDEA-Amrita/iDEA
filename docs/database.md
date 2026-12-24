# Database Guide

How to run the database on your laptop and make changes to it.

---

## 1. How It Works

1. Define the table and its access rules in TypeScript, in `db/schema/`.
2. Drizzle Kit generates a SQL migration in `supabase/migrations/`.
3. The Supabase CLI applies the migrations to your local database.

Everything runs on your laptop in Docker. No Supabase account is needed.

| Path                    | Contents                                        |
| ----------------------- | ----------------------------------------------- |
| `db/schema/*.ts`        | Tables and access rules, one file per module    |
| `supabase/migrations/`  | SQL migrations, applied in order of their names |
| `supabase/tests/`       | Database tests                                  |
| `supabase/config.jsonc` | Local Supabase settings                         |
| `drizzle.config.ts`     | Drizzle Kit settings                            |

---

## 2. First-Time Setup

1. Install and open Docker Desktop.
2. Install the project packages. This includes the correct Supabase CLI version, so do not install it separately.

   ```sh
   npm ci
   ```

3. Start Supabase. The first run downloads several gigabytes and can take a while.

   ```sh
   npm run db:start
   ```

4. Open `http://localhost:54323` to browse the database.

If macOS asks for your keychain password for "Supabase CLI", choose **Deny**. Local work does not need it.

---

## 3. Commands

| Command                                | Purpose                                                        |
| -------------------------------------- | -------------------------------------------------------------- |
| `npm run db:start`                     | Start Supabase                                                 |
| `npm run db:stop`                      | Stop Supabase and keep your data                               |
| `npm run db:generate -- --name <name>` | Generate a migration from the schema                           |
| `npm run db:reset`                     | Delete local data and rebuild the database from all migrations |
| `npm run db:test`                      | Run the database tests                                         |
| `npm run db:check`                     | Check migrations, database functions, security and performance |

---

## 4. Adding or Changing a Table

**1. Edit the schema.** Every table needs at least one access rule (policy). Adding a policy turns on row level security.

```ts
import { sql } from "drizzle-orm";
import { boolean, pgPolicy, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { anonRole } from "drizzle-orm/supabase";

export const example = pgTable(
  "example",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    isVisible: boolean("is_visible").notNull().default(false),
  },
  (table) => [
    pgPolicy("anyone can read visible rows", {
      for: "select",
      to: anonRole,
      using: sql`${table.isVisible}`,
    }),
  ],
);
```

**2. Generate the migration** and read the SQL before continuing.

```sh
npm run db:generate -- --name create_example
```

**3. Grant access.** New tables are closed to the website until access is granted. Grants, functions and schedules go in a custom migration.

```sh
npm run db:generate -- --custom --name example_grants
```

Write the SQL in the new file:

```sql
grant select on public.example to anon;
```

Edge Functions that use the secret key also need a grant, to `service_role`.

A grant allows an action on the table. The policy then decides which rows it applies to. Both are required.

**4. Rebuild, test and check.**

```sh
npm run db:reset
npm run db:test
npm run db:check
```

**5. Commit** the schema, the migrations and the `supabase/migrations/meta` folder together.

---

## 5. Migration Conflicts

Two branches that both add migrations will conflict in `supabase/migrations/meta`. Do not edit those files by hand. While merging `origin/platform` into your branch:

1. If you have custom migrations on your branch, copy their SQL somewhere safe.
2. Delete the migrations your branch added, and the whole `supabase/migrations/meta` folder.
3. Take the versions from `platform`.

   ```sh
   git checkout origin/platform -- supabase/migrations
   ```

4. Generate your migration again, and recreate any custom ones.
5. Run `npm run db:reset`, `npm run db:test` and `npm run db:check`, then commit the merge.

---

## 6. Rules

- Never edit or delete a migration that is already in `platform`. Add a new one.
- Do not change tables in Supabase Studio. Those changes are lost and never reach the team.
- Do not use `drizzle-kit push` or `drizzle-kit migrate`. Only the Supabase CLI applies migrations.
- Do not change the versions of `drizzle-orm`, `drizzle-kit` or `supabase` on your own.

---

## 7. Common Problems

| Problem                       | Fix                                                     |
| ----------------------------- | ------------------------------------------------------- |
| Cannot connect to Docker      | Open Docker Desktop and wait until it is running        |
| Port already in use           | Stop the other local Supabase project, then start again |
| `permission denied for table` | The grant is missing (section 4, step 3)                |
| Query returns no rows         | No policy allows those rows for that user               |
| `No schema files found`       | `db/schema/` has no tables yet                          |
