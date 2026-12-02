// @vitest-environment jsdom

import type { Session } from "@supabase/supabase-js";
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi
} from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import NotificationSettings from "../../src/notifications/NotificationSettings";
import NotificationsProvider from "../../src/notifications/NotificationsProvider";
import {
  NotificationsContext,
  useNotifications
} from "../../src/notifications/useNotifications";
import {
  notificationLabels,
  notificationDestination,
  notificationDescription,
  type Notification,
  type NotificationType
} from "../../src/notifications/model";
import NotificationsPage from "../../src/pages/NotificationsPage";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  list: vi.fn(),
  count: vi.fn(),
  eq: vi.fn(),
  getSession: vi.fn(),
  on: vi.fn(),
  subscribe: vi.fn(),
  removeChannel: vi.fn()
}));
vi.mock("../../src/lib/supabase", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: mocks.from,
    auth: { getSession: mocks.getSession },
    channel: () => ({
      on: mocks.on,
      subscribe: mocks.subscribe
    }),
    removeChannel: mocks.removeChannel
  }
}));

const session: Session = {
  access_token: "test",
  refresh_token: "test",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "user-1",
    aud: "authenticated",
    created_at: "2026-01-01",
    app_metadata: {},
    user_metadata: {}
  }
};
const notification: Notification = {
  id: "notification-1",
  type: "project_comment",
  actor_id: "actor",
  actor_name: "Alex",
  project_id: "project",
  project_title: "Garden",
  sidequest_id: null,
  sidequest_title: "Meetup",
  sidequest_starts_at: "2099-12-02T12:00:00Z",
  sidequest_location: "Park",
  created_at: "2026-12-02T12:00:00Z",
  read_at: null
};
const preferences = () =>
  Object.keys(notificationLabels).map((type) => ({
    type,
    in_app: true,
    email: true
  }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({
    data: { session },
    error: null
  });
  mocks.rpc.mockImplementation((name: string) =>
    Promise.resolve({
      data:
        name === "get_notification_preferences"
          ? preferences()
          : true,
      error: null
    })
  );
  mocks.list.mockResolvedValue({
    data: [notification],
    error: null
  });
  mocks.count.mockResolvedValue({ count: 3, error: null });
  mocks.on.mockReturnThis();
  mocks.subscribe.mockReturnThis();
  mocks.from.mockImplementation(() => {
    let count = false;
    const response = Promise.resolve().then(() =>
      count ? mocks.count() : mocks.list()
    );
    return {
      select(_columns: string, options?: { head?: boolean }) {
        count = options?.head ?? false;
        return this;
      },
      eq(column: string, value: unknown) {
        mocks.eq(column, value);
        return this;
      },
      is() {
        return this;
      },
      order() {
        return this;
      },
      range() {
        return this;
      },
      then: response.then.bind(response)
    };
  });
});
afterEach(cleanup);

function renderSettings(currentSession = session) {
  return render(
    <AuthContext.Provider
      value={{
        session: currentSession,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <NotificationSettings />
    </AuthContext.Provider>
  );
}

test.each(
  Object.keys(notificationLabels) as NotificationType[]
)(
  "%s has specific inbox wording and an appropriate destination",
  (type) => {
    const item = {
      ...notification,
      type,
      sidequest_id:
        type.startsWith("sidequest_") ||
        type === "cohost_invite"
          ? "event"
          : null
    };
    const expected =
      type === "user_follow"
        ? "/profile/actor"
        : type.startsWith("collaboration_")
          ? "/collaborations"
          : item.sidequest_id
            ? "/sidequests/event"
            : "/projects/project";
    expect(notificationDestination(item)).toBe(expected);
    expect(notificationDescription(item)).toBeTruthy();
    expect(notificationDescription(item)).not.toContain(
      "undefined"
    );
  }
);

test("deleted sidequest alerts remain readable and open the inbox", () => {
  const item = {
    ...notification,
    type: "sidequest_cancelled" as const,
    sidequest_id: null,
    project_id: null
  };
  expect(notificationDescription(item)).toContain(
    "cancelled Meetup"
  );
  expect(notificationDestination(item)).toBe("/notifications");
});

test("preferences load all types and save separate inbox/email choices for the authenticated account", async () => {
  renderSettings();
  expect(screen.getByRole("status").textContent).toContain(
    "Loading notification preferences"
  );
  const email = await screen.findByRole("checkbox", {
    name: "Project likes: Email"
  });
  expect(screen.getAllByRole("checkbox")).toHaveLength(22);
  fireEvent.click(email);
  fireEvent.click(
    screen.getByRole("checkbox", {
      name: "Upcoming sidequest reminders: Inbox"
    })
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Save notification preferences"
    })
  );
  await screen.findByText("Notification preferences saved.");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "save_notification_preferences",
    {
      p_user_id: session.user.id,
      p_preferences: expect.arrayContaining([
        { type: "project_like", in_app: true, email: false },
        {
          type: "sidequest_reminder",
          in_app: false,
          email: true
        }
      ])
    }
  );
});

test("a failed save preserves choices for retry, and a changed account cannot save another user's draft", async () => {
  renderSettings();
  const checkbox = await screen.findByRole("checkbox", {
    name: "New followers: Email"
  });
  fireEvent.click(checkbox);
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: new Error("offline")
  });
  fireEvent.click(
    screen.getByRole("button", {
      name: "Save notification preferences"
    })
  );
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Could not save");
  expect(checkbox).toHaveProperty("checked", false);
  mocks.getSession.mockResolvedValueOnce({
    data: {
      session: {
        ...session,
        user: { ...session.user, id: "other" }
      }
    },
    error: null
  });
  fireEvent.click(
    screen.getByRole("button", {
      name: "Save notification preferences"
    })
  );
  await screen.findByText("Please sign in again.");
  expect(
    mocks.rpc.mock.calls.filter(
      ([name]) => name === "save_notification_preferences"
    )
  ).toHaveLength(1);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Save notification preferences"
    })
  );
  await screen.findByText("Notification preferences saved.");
});

test("incomplete or duplicate preference responses show retry instead of overwriting defaults", async () => {
  mocks.rpc.mockResolvedValueOnce({
    data: preferences().slice(1),
    error: null
  });
  renderSettings();
  await screen.findByRole("alert");
  expect(screen.queryByRole("checkbox")).toBeNull();
  mocks.rpc.mockResolvedValueOnce({
    data: preferences().map((row) => ({
      ...row,
      type: "project_like"
    })),
    error: null
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Try again" })
  );
  await screen.findByRole("alert");
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Try again" })
  );
  await screen.findByRole("checkbox", {
    name: "Project likes: Inbox"
  });
});

test("a pending preference save cannot be submitted twice", async () => {
  let finish!: (value: unknown) => void;
  renderSettings();
  await screen.findByRole("checkbox", {
    name: "Project likes: Inbox"
  });
  mocks.rpc.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  const button = screen.getByRole("button", {
    name: "Save notification preferences"
  });
  fireEvent.click(button);
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith(
      "save_notification_preferences",
      expect.anything()
    )
  );
  fireEvent.click(button);
  expect(
    mocks.rpc.mock.calls.filter(
      ([name]) => name === "save_notification_preferences"
    )
  ).toHaveLength(1);
  await act(async () => {
    finish({ data: true, error: null });
  });
  await screen.findByText("Notification preferences saved.");
});

function renderInbox(
  markRead = vi.fn().mockResolvedValue(undefined)
) {
  return {
    markRead,
    ...render(
      <AuthContext.Provider
        value={{
          session,
          loading: false,
          mfaStatus: "satisfied"
        }}>
        <NotificationsContext.Provider
          value={{
            unreadCount: 1,
            revision: 0,
            connected: true,
            error: "",
            refresh: vi.fn(),
            markRead
          }}>
          <MemoryRouter initialEntries={["/notifications"]}>
            <Routes>
              <Route
                path="/notifications"
                element={<NotificationsPage />}
              />
              <Route
                path="/sidequests/:id"
                element={<h1>Event destination</h1>}
              />
            </Routes>
          </MemoryRouter>
        </NotificationsContext.Provider>
      </AuthContext.Provider>
    )
  };
}

test("the inbox filters to in-app alerts and opening an event marks it read before navigating", async () => {
  mocks.list.mockResolvedValue({
    data: [
      {
        ...notification,
        type: "sidequest_updated",
        sidequest_id: "event",
        project_id: null
      }
    ],
    error: null
  });
  const { markRead } = renderInbox();
  fireEvent.click(
    await screen.findByRole("button", {
      name: /Alex updated Meetup/
    })
  );
  await screen.findByRole("heading", {
    name: "Event destination"
  });
  expect(markRead).toHaveBeenCalledWith(notification.id);
  expect(mocks.eq).toHaveBeenCalledWith(
    "recipient_id",
    session.user.id
  );
  expect(mocks.eq).toHaveBeenCalledWith("deliver_in_app", true);
});

test("a failed read stays on the inbox and mark all uses the bulk-read action", async () => {
  const mark = vi
    .fn()
    .mockRejectedValueOnce(new Error("Read failed"))
    .mockResolvedValue(undefined);
  renderInbox(mark);
  fireEvent.click(
    await screen.findByRole("button", {
      name: /Alex commented/
    })
  );
  await screen.findByText("Read failed");
  expect(
    screen.getByRole("heading", { name: "Notifications" })
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Mark all as read" })
  );
  await waitFor(() =>
    expect(mark).toHaveBeenLastCalledWith(null)
  );
});

function CountConsumer() {
  const { unreadCount, connected, markRead } =
    useNotifications();
  return (
    <>
      <output>
        {unreadCount} unread;{" "}
        {connected ? "connected" : "offline"}
      </output>
      <button onClick={() => void markRead(null)}>
        Read all
      </button>
    </>
  );
}

test("live alerts refresh the unread badge and marking read refreshes it without exposing email-only alerts", async () => {
  render(
    <AuthContext.Provider
      value={{
        session,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <NotificationsProvider>
        <CountConsumer />
      </NotificationsProvider>
    </AuthContext.Provider>
  );
  await screen.findByText("3 unread; offline");
  const inserted = mocks.on.mock.calls.find(
    ([, config]) => config.event === "INSERT"
  );
  expect(inserted?.[1].filter).toBe(
    `recipient_id=eq.${session.user.id}`
  );
  mocks.count.mockResolvedValue({ count: 4, error: null });
  await act(async () => {
    inserted?.[2]();
    mocks.subscribe.mock.calls[0][0]("SUBSCRIBED");
  });
  await screen.findByText("4 unread; connected");
  mocks.count.mockResolvedValue({ count: 0, error: null });
  mocks.rpc.mockResolvedValue({ data: 4, error: null });
  fireEvent.click(
    screen.getByRole("button", { name: "Read all" })
  );
  await screen.findByText("0 unread; connected");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "mark_notifications_read",
    { p_notification_id: null }
  );
  expect(mocks.eq).toHaveBeenCalledWith("deliver_in_app", true);
});
