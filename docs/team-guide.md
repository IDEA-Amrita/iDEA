# iDEA Platform — Team Guide

> How the team works in the repository, from setup to a merged change.

|                   |                                                         |
| ----------------- | ------------------------------------------------------- |
| **Audience**      | All developers on the project                           |
| **Repository**    | [IDEA-Amrita/iDEA](https://github.com/IDEA-Amrita/iDEA) |
| **Live site**     | [idea-club.pages.dev](https://idea-club.pages.dev)      |
| **Delivery plan** | [plan.md](./plan.md)                                    |
| **Architecture**  | [architecture.md](./architecture.md)                    |
| **Specification** | [specification.md](./specification.md)                  |

---

## 1. Essential Rules

1. **Never push directly to `main` or `platform`.** Every change goes through a pull request.
2. **Open pull requests into `platform`.** GitHub selects `main` by default, so change it each time.
3. **Never commit passwords, keys or real personal data.** The repository is public.
4. **Ask the owner before changing their files.** Ownership is listed in [plan.md](./plan.md).

---

## 2. Your Work

| Member             | Area                                 | Week 1 result                           |
| ------------------ | ------------------------------------ | --------------------------------------- |
| **Nithin**         | Form builder, projects, short links  | Form tables, save and publish functions |
| **Shivaditya**     | Public forms, events, database setup | Database setup and form logic engine    |
| **Navikesh**       | File storage, responses              | Verified file upload                    |
| **Hariharasudhan** | Platform, resources, achievements    | Login, routing and admin layout         |
| **Meera**          | Announcements, team, analytics       | Announcements table and banner          |

Daily tasks and the files for each task: [Week 1](./weeks/week1.md) · [Week 2](./weeks/week2.md) · [Week 3](./weeks/week3.md) · [Week 4](./weeks/week4.md)

---

## 3. Branches

| Branch                   | Purpose                         | Changed by                                  |
| ------------------------ | ------------------------------- | ------------------------------------------- |
| `main`                   | Live website                    | One pull request from `platform`, at launch |
| `platform`               | Combined work of the whole team | Pull requests from the team                 |
| `feat/<module>-<change>` | One piece of work by one member | Its author                                  |
| `dev`                    | Earlier work, out of date       | Not used in this project                    |

```mermaid
flowchart LR
  F1["feat/forms-builder"] -->|pull request| PLATFORM["platform"]
  F2["feat/events-page"] -->|pull request| PLATFORM
  F3["feat/uploads-verify"] -->|pull request| PLATFORM
  PLATFORM -->|launch only| MAIN["main (live site)"]
```

Use `fix/<module>-<change>` for bug fixes.

---

## 4. First-Time Setup

**Requirements:** Git, Node.js 22 (22.22.2 or later), npm 10 or later, and Docker. `npm ci` installs the correct Supabase CLI version. Database setup is in [database.md](./database.md).

`platform` is created from `main` before Week 1. Wait for confirmation that it is ready, then make a fresh clone. Do not reuse an older clone or a fork.

```sh
git clone https://github.com/IDEA-Amrita/iDEA.git
cd iDEA
git switch platform
npm ci
npm run dev
```

The site opens at `http://localhost:5173`.

---

## 5. Making a Change

**1. Create a branch from the latest `platform`.**

```sh
git switch platform
git pull
git switch -c feat/forms-builder
```

**2. Commit in small steps.** Start each message with its type: `feat`, `fix`, `test`, `docs`, `style`, `perf` or `chore`.

```sh
git add <files>
git commit -m "feat: add field settings panel"
```

**3. Bring in the latest `platform`** at least once a day, and again before opening the pull request.

```sh
git fetch origin
git merge origin/platform
```

**4. Run all checks.** This covers formatting, linting, types, tests and the production build.

```sh
npm run check
```

**5. Push the branch.**

```sh
git push -u origin feat/forms-builder
```

**6. Open a pull request** on GitHub and set the base branch to `platform`.

**7. Merge it yourself** once all checks pass, then delete the branch.

---

## 6. Pull Requests

Keep each pull request to one change. Smaller pull requests are easier to test and cause fewer conflicts.

**Description**

- What changed and why
- How to test it
- Screenshots for any visible change

**Before merging**

- [ ] Base branch is `platform`
- [ ] `npm run check` passes
- [ ] New behaviour has tests
- [ ] No keys, passwords or real personal data
- [ ] Owners have agreed to any changes in their files
- [ ] New tables include their access rules and tests

---

## 7. Database and Secrets

- Develop against the local or development database, never production.
- Never edit a migration after it is merged. Add a new one instead.
- Use made-up names, emails and files for testing.
- Keep local settings in `.env.local`, which Git ignores.
- Never put a secret in a variable starting with `VITE_`. Those values are visible to every visitor.

**If a secret is pushed,** tell Shivaditya immediately so the key can be replaced. Deleting the commit is not enough, because the key may already have been copied.

---

## 8. Common Problems

| Problem                                                   | Solution                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Pull request opened into `main`                           | Select **Edit** beside the title and change the base branch to `platform`                 |
| Commit or push rejected by a check                        | Read the first error, fix it and try again. Do not skip the check with `--no-verify`      |
| Formatting errors                                         | Run `npm run format`, then commit the result                                              |
| Merge conflict in your own files                          | Resolve it on your branch and run `npm run check` again                                   |
| Merge conflict in another member's files                  | Resolve it together with that member                                                      |
| Work committed to local `platform` by mistake, not pushed | Run `git switch -c feat/<module>-<change>`, then `git branch -f platform origin/platform` |
| Blocked by another member's work                          | Message that member and Shivaditya the same day                                           |

---

## 9. Weekly Routine

| When                  | Action                                                          |
| --------------------- | --------------------------------------------------------------- |
| **Start of the week** | Read your tasks and handoffs in the weekly plan                 |
| **During the week**   | Open pull requests as each task is finished, not all at the end |
| **End of the week**   | Take part in the team demo, then fix the issues found           |
