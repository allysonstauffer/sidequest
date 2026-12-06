// @vitest-environment jsdom

import type { Session } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi
} from "vitest";
import { AuthContext } from "../../src/auth/useAuth";
import DM from "../../src/pages/DM";
import CommunitySpacePage from "../../src/pages/CommunitySpacePage";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  page: vi.fn(),
  channels: [] as Array<(payload: unknown) => void>,
  channel: { on: vi.fn(), subscribe: vi.fn() },
  markRead: vi.fn()
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
    rpc: vi.fn(async () => ({
      data: [{ id: "user-2", username: "Friend" }],
      error: null
    })),
    channel: () => mocks.channel,
    removeChannel: vi.fn()
  }
}));
vi.mock(
  "../../src/messages/messageHistory",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../src/messages/messageHistory")
    >()),
    loadMessagePage: (
      _client: unknown,
      options: { table: string; conversationId: string },
      before: unknown
    ) => mocks.page(options, before)
  })
);
vi.mock("../../src/components/DashboardLayout", () => ({
  default: ({ children }: { children: ReactNode }) => children
}));
vi.mock("../../src/messages/ChatMessageBubble", () => ({
  default: ({
    message
  }: {
    message: { id: string; text: string };
  }) => <div data-message-id={message.id}>{message.text}</div>
}));
vi.mock("../../src/messages/useUnreadMessages", () => ({
  useUnreadMessages: () => ({
    roomCounts: {},
    revision: 0,
    error: "",
    refresh: () => {},
    markRoomRead: mocks.markRead
  })
}));

const session: Session = {
  access_token: "test",
  refresh_token: "test",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "user-1",
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {}
  }
};
const message = (id: number) => ({
  id: String(id),
  room_id: "1",
  sender_id: "user-2",
  author_id: "user-2",
  text: `Message ${id}`,
  body: `Message ${id}`,
  image_path: null,
  unsent_at: null,
  created_at: new Date(
    Date.UTC(2026, 11, 1, 10, 0, id)
  ).toISOString()
});
const page = (
  first: number,
  last: number,
  hasOlder: boolean
) => ({
  messages: Array.from(
    { length: last - first + 1 },
    (_, index) => message(first + index)
  ),
  hasOlder
});

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  mocks.channel.on.mockImplementation(
    (_event, _filter, handler) => {
      mocks.channels.push(handler);
      return mocks.channel;
    }
  );
  mocks.channel.subscribe.mockReturnValue(mocks.channel);
  mocks.markRead.mockResolvedValue(undefined);
  mocks.page.mockImplementation((_options, before) =>
    Promise.resolve(
      before ? page(1, 100, false) : page(101, 200, true)
    )
  );
  mocks.from.mockImplementation((table: string) => {
    const rows =
      table === "rooms"
        ? [
            {
              id: "1",
              name: "Test chat",
              created_at: "2026-01-01"
            }
          ]
        : table === "room_participants"
          ? [{ room_id: "1", user_id: "user-1" }]
          : table === "community_memberships"
            ? [{ user_id: "user-1" }]
            : table === "communities"
              ? [
                  {
                    id: "community-1",
                    name: "Test community",
                    description: "",
                    hobby: "hiking",
                    created_by: "user-1"
                  }
                ]
              : table === "creator_profiles"
                ? [{ user_id: "user-2", username: "Friend" }]
                : [];
    const result = { data: rows, error: null };
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      order: () => query,
      limit: async () => result,
      maybeSingle: async () => ({
        data: rows[0] ?? null,
        error: null
      }),
      then: Promise.resolve(result).then.bind(
        Promise.resolve(result)
      )
    };
    return query;
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  mocks.channels.length = 0;
});

async function renderPage(kind: "DM" | "community") {
  render(
    <AuthContext.Provider
      value={{
        session,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <MemoryRouter
        initialEntries={[
          kind === "DM" ? "/messages" : "/community/community-1"
        ]}>
        <Routes>
          <Route path="/messages" element={<DM />} />
          <Route
            path="/community/:communityId"
            element={<CommunitySpacePage />}
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
  if (kind === "community") {
    await screen.findByRole("heading", {
      name: "Test community"
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Chat" })
    );
  }
  await screen.findByText("Message 200");
}

test.each(["DM", "community"] as const)(
  "%s loads older history and retains it when new messages refresh",
  async (kind) => {
    await renderPage(kind);
    expect(screen.queryByText("Message 1")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Load older messages"
      })
    );
    await screen.findByText("Message 1");
    expect(screen.getByText("Message 200")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "Load older messages"
      })
    ).toBeNull();
    expect(
      mocks.page.mock.calls.some(
        (call) => call[1]?.id === "101"
      )
    ).toBe(true);
    mocks.page.mockResolvedValue(page(102, 201, true));
    await act(async () => {
      if (kind === "DM")
        document.dispatchEvent(new Event("visibilitychange"));
      else for (const handler of mocks.channels) handler({});
    });
    await screen.findByText("Message 201");
    expect(screen.getByText("Message 1")).toBeTruthy();
    expect(screen.getByText("Message 101")).toBeTruthy();
  }
);

test.each(["DM", "community"] as const)(
  "%s can retry a failed older-history load",
  async (kind) => {
    await renderPage(kind);
    mocks.page.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Load older messages"
      })
    );
    await screen.findByText(
      "Could not load older messages. Please try again."
    );
    expect(screen.getByText("Message 200")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Load older messages"
      })
    );
    await screen.findByText("Message 1");
    await waitFor(() =>
      expect(
        screen.queryByText(
          "Could not load older messages. Please try again."
        )
      ).toBeNull()
    );
  }
);
