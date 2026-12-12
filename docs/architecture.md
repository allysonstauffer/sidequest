# SideQuest Architecture

Last updated: December 11, 2026.

## Overview

SideQuest is a hobby-focused social application built with a
React and TypeScript frontend, a Python FastAPI backend, and
Supabase. It uses a layered client-server design: the interface
presents information, feature modules handle application
behavior, and services handle persistence and external
integrations.

The implementation has two main request paths. The browser uses
the Supabase client directly for authentication, database
queries, database functions, and Realtime subscriptions.
Operations such as image processing and project uploads go
through FastAPI. Business rules are therefore distributed across
frontend modules, backend handlers, and PostgreSQL functions and
policies.

## Monorepo structure

The frontend and backend live in one repository. This lets the
team review related interface, API, and database changes
together.

```text
sidequest/
├── packages/
│   ├── sidequest-frontend/  # React app and frontend tests
│   └── sidequest-backend/   # FastAPI and backend tests
├── supabase/
│   ├── migrations/         # Database changes and policies
│   ├── tasks/              # Scheduled job configuration
│   └── tests/              # Database tests
├── scripts/                # Development launchers and tools
├── docs/                   # Project documentation
├── package.json            # npm workspaces and commands
└── vercel.json             # Deployment and request routing
```

The root `package.json` defines npm workspaces under
`packages/*` and commands for running the app and tests. The
React frontend is an npm workspace. The Python backend uses
`requirements.txt` and its own virtual environment.

## Architecture layers and modules

### Presentation layer

The presentation code lives in
`packages/sidequest-frontend/src/`:

- **`App.tsx`:** defines the application routes.
- **`pages/`:** contains full screens, such as the feed,
  profiles, messages, and communities.
- **`components/`:** contains reusable interface elements such
  as navigation, project cards, comments, and interest
  selection.
- **`main.tsx`:** wraps the app in authentication, notification,
  and unread-message providers so screens can share that state.

`RequireAuth` and `RequireOnboarding` control access to
protected routes and the onboarding flow.

### Application and business logic

Related behavior is grouped into folders under the frontend's
`src/` directory:

- **`auth/`:** manages sessions, sign-in/sign-up forms, username
  checks, and the Supabase implementation of `AuthService`.
- **`preferences/`:** validates hobby and skill choices,
  generates activity recommendations, and loads/saves
  preferences.
- **`hobbies/`:** loads hobby categories, handles category
  creation, and suggests corrections for typos.
- **`messages/`:** manages chat rooms, messages, unread counts,
  older-message loading, and shared chat components.
- **`notifications/`:** manages inbox alerts, live updates,
  unread counts, and notification settings.
- **`lib/`:** provides the Supabase client, HTTP API helpers,
  feed queries, and calendar integration.
- **`utils/`:** contains shared helpers for tasks such as
  discovery filtering and community validation.

For example, `preferences/model.ts` validates preferences, while
`preferences/supabasePreferenceService.ts` loads and saves them.
Authentication also separates its service interface from its
Supabase implementation. These boundaries let tests substitute
clients or services without using a live database.

### Backend API

[`post_handling.py`](../packages/sidequest-backend/post_handling.py)
creates the FastAPI application and implements endpoints for
project uploads/updates/deletion, likes, collaboration requests,
editor access, avatar and chat/community image uploads, account
deletion, and scheduled notification jobs.

The API validates request data and checks access tokens for
user-facing protected operations. Its authenticated Supabase
client carries the user's JWT so database permissions can
enforce access. Image handlers validate and process image files
before storing them in Supabase Storage.

[`notification_emails.py`](../packages/sidequest-backend/notification_emails.py)
handles notification email settings, message creation, delivery,
and queue processing. On Vercel, notification work uses the
scheduled HTTP endpoint rather than a continuously running email
thread. The details are documented in the
[notification guide](../packages/sidequest-backend/NOTIFICATIONS.md).

### Data and managed services

Supabase provides four supporting services:

- **Auth:** user identities, credentials, sessions, and tokens.
- **PostgreSQL:** profiles, preferences, projects, communities,
  messages, events, social interactions, and notification data.
  Database functions and triggers also implement shared rules.
- **Storage:** uploaded image files referenced by application
  data.
- **Realtime:** database change subscriptions for features such
  as chat and notifications.

The browser uses a publishable/anon key and the signed-in user's
session. Backend secret/service-role keys stay on the server.
Database grants, Row Level Security policies, and function
checks enforce data access; frontend route guards handle
navigation. Privileged server operations must perform their own
authorization checks before using elevated access.

## Communication between modules

**Sign-in and onboarding:** the login UI calls the
authentication service, which uses Supabase Auth. `AuthProvider`
observes the session. The onboarding UI validates hobby/skill
choices, then the preference service saves them through the
`save_my_preferences` database function.

**Publishing a project:** the share page calls
[`projectApi.ts`](../packages/sidequest-frontend/src/lib/projectApi.ts)
with the form data and access token. FastAPI validates the user
and upload, processes the image, and stores the image and
project record through Supabase. The frontend reads project
records to display the feed.

**Chat and inbox updates:** the frontend queries Supabase and
subscribes to relevant database changes. Messaging hooks manage
loaded history and pagination; notification and unread-message
providers refresh shared counts. Subscription cleanup and
refresh logic help reconcile changes after reconnecting or
changing users.

**Email and reminders:** database triggers create notification
records and email queue entries. The configured Supabase Cron
job calls FastAPI's protected `/api/cron/notifications`
endpoint, which generates due reminders and processes queued
email delivery. See the
[scheduler SQL](../supabase/tasks/schedule_notifications.sql).

## Local development and deployment

During local development, Vite serves the frontend and proxies
`/api` requests to FastAPI at `http://127.0.0.1:8000`, as
defined in
[`vite.config.ts`](../packages/sidequest-frontend/vite.config.ts).
Both services connect to the configured Supabase project.

The root [`vercel.json`](../vercel.json) declares separate Vite
and FastAPI services. Requests under `/api/` go to the backend;
other requests go to the frontend. Frontend routes fall back to
`index.html` so React Router can resolve direct page visits.
Supabase remains a separately hosted dependency.

## Why this design fits SideQuest

The React component and hook structure supports interactive
feeds, forms, and chat while allowing shared behavior to be
reused. FastAPI provides a server boundary for image processing
and operations that need server credentials. Supabase supplies
the shared database, authentication, storage, and live updates
used by the social features. Keeping these parts in one
repository makes changes across the interface, API, and database
easier to coordinate.

Separation is strongest where the code defines explicit service
interfaces or independent validation functions. Some screens
still query Supabase directly, and `post_handling.py` combines
routes, validation, and persistence calls. Extracting more
feature services and backend route modules would make those
areas easier to maintain.

## Original UML class diagram

Diagram last updated: **September 30, 2026**. 

(diagrams/sidequest-class-diagram.png)

The diagram groups users/profiles/interests, communities,
posts/interactions, and messaging. These concepts appear in the
current frontend modules and Supabase records. The
implementation uses React functions, TypeScript interfaces, API
handlers, and database relations, so diagram methods are not
necessarily literal methods on matching classes.

Two differences to keep in mind when comparing the original plan
with the code:

- Credential management is implemented through Supabase Auth;
  the application does not maintain its own `User.passwordHash`.
- The diagram's general `Post` concept is represented by
  separate project, community-post, and sidequest/event features
  in the app. Other planned concepts, including location sharing
  and share counters, should not be treated as implemented
  solely because they appear in the original diagram.

