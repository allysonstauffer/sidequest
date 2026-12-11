# SideQuest

**Live app:** [Visit SideQuest](https://www.gosidequesting.org/)

SideQuest is a full-stack social platform for hobbies and
personal projects. Users can share projects and progress,
discover communities, connect through shared interests, and
collaborate with other creators. Hobby and skill preferences
help users find relevant activities, while messaging, community
discussions, and events help them stay connected.

Not every meaningful social connection starts with work or a
polished achievement. SideQuest is for the things people do
because they are curious, creative, or having fun.

## UI prototype (TE3)

- [SideQuest UI Prototypes on Figma](https://www.figma.com/design/yuKoPVLcXWwL6dUIVs1t8P/SideQuest-UI-Prototypes?node-id=0-1&t=rR4caS2kokTTwqOg-1)
- **Last edited: December 11, 2026.** The update on that date
  was a rename of the Figma file.
- This is the project's existing UI prototype, retained to
  document the original design work. The implemented app has
  continued to evolve.

## Who it is for

The intended audience is hobbyists at every experience level:

- People just getting started who want ideas or encouragement.
- Makers and creatives who want to share projects and works in
  progress.
- People who want to connect or collaborate around a shared
  interest.
- Community members who want to discover others with similar
  interests.

This describes the product's intended users, not the size or
activity of a production user base.

## Product direction and current state

The product vision is to bring project sharing, interest
discovery, and community connection into one welcoming social
space. The current `main` branch implements the features below.
Database-backed features depend on the matching Supabase schema,
permissions, Storage configuration, and enabled Auth providers.

| Area                       | Current state in `main`                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Accounts                   | Email/password and Google sign-in, signup confirmation, password recovery, hobby/skill onboarding, and MFA settings.            |
| Projects and activities    | Project sharing and editing, hobby-based and following feeds, likes, comments, collaboration requests, and editor access.       |
| Profiles                   | Creator profiles, project lists, and follower/following connections.                                                            |
| Community and discovery    | Community search, creator search, membership, posts, images, and community chat. Existing `/search` URLs redirect to Community. |
| Messages                   | Direct messages, image attachments, unread counts, recent-message unsending, and loading older messages.                        |
| Events                     | Sidequest event details, RSVPs, and calendar links.                                                                             |
| Settings and notifications | Profile/account controls, notification preferences, inbox alerts, and optional email delivery.                                  |

The presence of an implemented screen does not verify the
configuration of a particular hosted Supabase project. Use the
setup and verification steps below when onboarding a developer.

## Why SideQuest matters

Hobbies are a way to learn, make things, and connect outside of
work or school. SideQuest aims to make those interests easier to
share and discover: someone can show a project, find
inspiration, and eventually meet others around an activity they
already enjoy. Its focus is shared interest and participation
rather than professional networking.

## Technology

| Area                    | Technologies                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| Frontend                | React 19, TypeScript, Vite 8, React Router                        |
| UI and assets           | CSS, Lucide React, browser-image-compression                      |
| Backend API             | Python, FastAPI, Uvicorn                                          |
| Image processing        | Pillow, python-multipart                                          |
| Data and authentication | Supabase Auth, PostgreSQL, Supabase JavaScript and Python clients |
| Developer tooling       | npm workspaces, TypeScript, ESLint, Prettier                      |

## Architecture

For inbox/email alerts, notification preferences, and scheduled
reminders, see the
[notification setup guide](packages/sidequest-backend/NOTIFICATIONS.md).

This repository is an npm-workspace monorepo with a React
single-page app and a small FastAPI service:

1. The frontend uses Supabase for authentication and reads
   project records from the Supabase database.
2. The FastAPI service handles image uploads, project
   updates/deletion, collaboration requests, editor access,
   account deletion, and notification jobs. During local
   development, Vite proxies `/api` requests to
   `http://127.0.0.1:8000`.
3. Supabase provides hosted authentication, PostgreSQL, and
   object storage. The database schema, access policies, and
   storage configuration must be set up in the Supabase project.

The upload API accepts JPEG, PNG, or WebP images, limits source
files to 10 MB and 25 megapixels, corrects image orientation,
and stores a resized JPEG in Supabase Storage. The default
bucket is `project-media`.

## Repository map

| Path                           | Contents                                                              |
| ------------------------------ | --------------------------------------------------------------------- |
| `packages/sidequest-frontend/` | React app, routes, UI, authentication integration, and frontend tests |
| `packages/sidequest-backend/`  | FastAPI API, image processing, and notification delivery              |
| `supabase/migrations/`         | Incremental database changes; not a complete initial schema           |
| `CONTRIBUTING.md`              | Branch, style, and commit conventions                                 |
| `project-context.md`           | Product context and contributor constraints                           |
| `SRD - SideQuest.docx`         | Product requirements document                                         |

## Get started locally

### Prerequisites

- [Git](https://git-scm.com/install/) and access to this GitHub
  repository.
- [Node.js](https://nodejs.org/en/download) **24.x, version
  24.15.0 or newer**, with npm. This range satisfies the
  frontend and test tools in the current lockfile; an arbitrary
  older Node installation may not.
- [Python](https://www.python.org/downloads/) **3.12** with
  `pip` and `venv`, matching the backend version selected in CI.
- A terminal: Terminal/bash/zsh on macOS/Linux, or PowerShell on
  Windows.
- Access to the team's configured **development Supabase
  project**, including its URL, frontend publishable/anon key,
  and a backend secret key supplied privately by a project
  maintainer. Request a Supabase project invitation from a
  maintainer if dashboard access is needed.

Install the tools above, reopen your terminal, and check:

```sh
git --version
node --version
npm --version
```

Check Python with `python3.12 --version` on macOS/Linux or
`py -3.12 --version` on Windows. If a tool is not found, finish
its installation and make sure its executable is on your `PATH`.

The local frontend and backend connect to hosted Supabase. A
local PostgreSQL server, Docker, and the Supabase CLI are not
required for this onboarding path.

### 1. Clone the repository

```sh
git clone https://github.com/allysonstauffer/sidequest.git
cd sidequest
```

All commands below start from this repository root unless noted.
Create a feature branch before making changes:

```sh
git switch -c docs/development-setup
```

Choose a different branch name for your own task.

### 2. Install dependencies

Run these commands from the repository root:

```sh
npm ci
```

Activate the virtual environment and install the backend
packages using the commands for your operating system:

```powershell
# Windows PowerShell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r packages/sidequest-backend/requirements.txt
```

```sh
# macOS / Linux
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r packages/sidequest-backend/requirements.txt
```

`npm ci` installs all npm workspaces from the committed
lockfile. You do not need to install frontend packages
separately. Activate `.venv` again whenever you open a new
terminal for backend commands.

If PowerShell prevents activation, run backend commands with
`.\.venv\Scripts\python.exe` instead of `python`; the Windows
launcher below also finds that interpreter without requiring
activation.

### 3. Configure Supabase and environment files

Copy the example files, then replace the placeholder URLs and
keys using the values supplied for the development Supabase
project:

```sh
# macOS / Linux
cp packages/sidequest-frontend/.env.example packages/sidequest-frontend/.env
cp packages/sidequest-backend/.env.example packages/sidequest-backend/.env
```

```powershell
# Windows PowerShell
Copy-Item packages/sidequest-frontend/.env.example packages/sidequest-frontend/.env
Copy-Item packages/sidequest-backend/.env.example packages/sidequest-backend/.env
```

On an existing checkout, edit the current `.env` files instead
of copying over them. The required frontend values are:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
```

The required backend values are:

```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SECRET_KEY=your-server-side-secret-key
SUPABASE_STORAGE_BUCKET=project-media
NOTIFICATION_EMAIL_ENABLED=false
SIDEQUEST_APP_URL=http://localhost:5173
```

Use the **same Supabase project** in both files. The frontend
key must be a publishable or legacy anon key. Keep the backend
secret key private: never put it in a `VITE_` variable, commit
it, or expose it to browser code. `.env` files are ignored by
Git.

Leave notification email delivery disabled for initial local
setup. Inbox alerts and email delivery have separate
configuration; see the
[notification guide](packages/sidequest-backend/NOTIFICATIONS.md)
when working on email or scheduled reminders. Restart the dev
servers after editing environment variables.

A Supabase project maintainer should confirm that email/password
authentication and email confirmation are enabled, and allow
these local redirect URLs:

- `http://localhost:5173/login`
- `http://localhost:5173/reset-password`
- `http://localhost:5173/onboarding`

For a project dedicated to local development, the Site URL can
be `http://localhost:5173`. If the project also serves the
deployed app, keep its deployed Site URL and existing production
allowlist entries; ask a maintainer to add missing local
redirects. Google sign-in additionally needs its Supabase
provider configured; see
[authentication setup](packages/sidequest-frontend/README.md#sidequest-authentication).

Confirm that the configured Storage bucket and its policies
already exist in the selected project (the default bucket name
is `project-media`). A maintainer must configure Auth email
delivery for signup/recovery and Storage permissions for the
project's environment.

### 4. Confirm database and Storage access

For a new workstation, use the team's already configured
development project. Confirm its project URL with a maintainer
before running the app. Connecting a fresh checkout does not
require rerunning migrations against an existing shared
database.

Ask the maintainer to confirm that the selected project
includes:

- Supabase Auth and the required signup/profile provisioning.
- Profiles, hobbies, skill preferences, and the
  preference-saving RPC.
- Projects, communities/memberships, events/RSVPs, follows,
  comments, collaboration/editor access, chat, and notification
  tables/functions.
- Row Level Security policies and grants for the frontend's
  users.
- The configured `project-media` bucket and applicable image
  upload, read, and deletion policies. Project images are
  displayed using public URLs, so those images need public read
  access.
- Realtime publication/configuration for the features that
  subscribe to database changes, such as messages and
  notifications.

**Fresh Supabase project limitation:** the repository contains
incremental SQL migrations under `supabase/migrations/`, but
does not include a complete initial schema. Some feature notes
also reference files absent from this checkout, including
`202612020001_project_hobbies.sql`,
`202610280009_unique_auth_usernames.sql`,
`202612040001_community_spaces.sql`, and
`202612040002_community_post_images.sql`. An empty project
cannot be fully provisioned by applying only the SQL files
currently in this repository. Obtain the maintained initial
schema, missing changes, and application order from a project
maintainer before setting up an independent database. Keep
existing shared data and policies intact; frontend route guards
do not replace database authorization.

### 5. Start the app

Use the cross-platform launcher to start both servers in one
terminal. It prompts you to choose local-only or network access;
you can also provide the mode directly:

```sh
# macOS / Linux
sh scripts/run_all.sh local
sh scripts/run_all.sh network
```

```powershell
# Windows PowerShell
.\scripts\run_all.ps1 local
.\scripts\run_all.ps1 network
```

Omit the mode argument to choose from the interactive menu. In
network mode, open `http://<computer-LAN-IP>:5173` from another
device on the same network. The backend listens on port 8000,
and Vite forwards `/api` requests to it. The launcher checks
`.venv`, creates it if needed, and installs the backend
requirements when imports are missing. Stop both servers with
Ctrl+C. Network mode exposes the development servers to your
local network; use it only on a trusted network. Supabase-backed
features also require the database setup above.

### 6. Verify your setup

1. Open `http://localhost:5173` and confirm the landing page
   loads.
2. Open `http://127.0.0.1:8000/docs` and confirm FastAPI's API
   documentation loads. Viewing this page does not require
   creating data.
3. Sign in with a development account, or create one and follow
   the confirmation email. Complete hobby/skill onboarding if
   prompted.
4. Confirm that the feed and Community page load without
   database or permission errors. Use development data when
   checking upload/chat.
5. With `.venv` activated, run the static build and isolated
   checks:

   ```sh
   npm run build --workspace=sidequest-frontend
   npm run test:unit --workspace=sidequest-frontend
   npm run test:events --workspace=sidequest-frontend
   npm run test:backend
   npm run test:database
   ```

The frontend build checks TypeScript and produces
`packages/sidequest-frontend/dist/`. These tests use mocks or
isolated databases; they do not establish that a hosted
project's schema or Auth/email configuration is correct.

### Setup troubleshooting

| Symptom                                                  | What to check                                                                                                                                                                             |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm reports an unsupported engine                        | Check `node --version` against the prerequisite above, then rerun `npm ci`.                                                                                                               |
| `py` is not found on macOS/Linux                         | Use the macOS/Linux Python commands above.                                                                                                                                                |
| Missing Supabase URL/key or a blank startup page         | Check the frontend `.env` path, replace placeholders, and restart Vite.                                                                                                                   |
| Missing relation, RPC, or permission errors              | Confirm the selected development Supabase project and ask the maintainer to verify schema, grants, and RLS. An empty database is insufficient.                                            |
| Confirmation or Google sign-in returns to the wrong site | Check the project's Auth URL configuration and provider setup; preserve the deployed Site URL and production allowlist entries on a shared project.                                       |
| Port 5173 or 8000 is already in use                      | Stop the old development server before restarting the launcher. The launcher requires frontend port 5173.                                                                                 |
| `npm test` reports no `CommunitySpacePage.test.tsx`      | The aggregate script references a missing file in this checkout. Use the individual verification commands above; restoring that test or correcting its script remains a repository issue. |

## Useful commands

Run these from the repository root:

```sh
npm run dev --workspace=sidequest-frontend   # Start Vite
npm run dev                                  # Start FastAPI (activate .venv first)
npm run lint --workspace=sidequest-frontend  # Lint frontend
npm run build --workspace=sidequest-frontend # Type-check and build frontend
npm test                                     # Aggregate suite; see missing-test caveat above
npm run test:frontend                        # Frontend aggregate; same missing-test caveat
npm run test:backend                         # Run backend Python tests only
npm run test:database                        # Run Supabase migration/database tests only
npm run format                               # Format supported repository files
```

## Automated testing

The TE 7 testing tools and TDD record are documented in
[packages/sidequest-frontend/tests/TESTING.md](./packages/sidequest-frontend/tests/TESTING.md).
The suite uses Vitest and React Testing Library for
frontend/unit/UI tests, FastAPI `TestClient` and `unittest` for
backend system tests, and Node's test runner with PGlite for
database tests.

Install dependencies with `npm ci` and
`python -m pip install -r packages/sidequest-backend/requirements.txt`,
then use the individual verification commands above. `npm test`
and `npm run test:frontend` currently reference the missing
`packages/sidequest-frontend/tests/CommunitySpacePage.test.tsx`
through the `test:community` script. Frontend tests use mocked
Supabase and Google services; no live external accounts are
needed. Backend tests use mocked HTTP/Supabase responses, and
database tests create isolated PGlite databases.

## Current limitations

- Independent database setup needs an initial schema and missing
  migrations from a maintainer; the tracked SQL files are
  incremental.
- The aggregate frontend test command references a missing test
  file, as described above.
- Optional Google sign-in, email delivery, scheduled reminders,
  and Realtime features require their corresponding hosted
  configuration.
- Verify environment configuration, database access rules, and
  email/storage setup before deploying.

## Contributing

Use a branch for changes and do not push to `main` unless the
change is stable and production-ready. Follow the naming and
formatting conventions in [CONTRIBUTING.md](./CONTRIBUTING.md),
and consult [project-context.md](./project-context.md) before
making product or privacy assumptions. Keep personal information
and credentials out of commits, prompts, and test fixtures.
