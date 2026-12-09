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
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import BrowsePage from "../../src/pages/BrowsePage";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  loadEvents: vi.fn()
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from }
}));

vi.mock("../../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: [
      { id: "hiking", name: "Hiking" },
      { id: "gardening", name: "Gardening" }
    ],
    status: "ready"
  })
}));

const session: Session = {
  access_token: "test-token",
  refresh_token: "test-refresh-token",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "user-1",
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: { display_name: "TestMaker" }
  }
};

const hike = {
  id: "hike",
  host_id: "host-1",
  title: "Weekend hiking",
  description: "A group hiking trip.",
  starts_at: "2099-12-02T10:00:00Z",
  ends_at: "2099-12-02T12:00:00Z",
  location: "City Park",
  hobby: "hiking",
  skill_level: "Beginner"
};
const garden = {
  ...hike,
  id: "garden",
  title: "Morning gardening",
  description: "Plant a garden together.",
  starts_at: "2099-12-01T10:00:00Z",
  ends_at: "2099-12-01T12:00:00Z",
  hobby: "gardening"
};
const advancedHike = {
  ...hike,
  id: "advanced-hike",
  title: "Advanced hiking",
  skill_level: "Advanced"
};
const pastEvent = {
  ...hike,
  id: "past-event",
  title: "Last year's hike",
  starts_at: "2020-01-01T10:00:00Z",
  ends_at: "2020-01-01T12:00:00Z"
};
const events = [hike, garden, advancedHike, pastEvent];

type QueryResult = {
  data: unknown[] | null;
  error: { message: string } | null;
};
type EventFilters = {
  equals: Record<string, string>;
  startsAfter?: string;
  search?: { column: string; pattern: string };
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

// Defer reading the response until the fluent query has collected its filters.
function eventQuery() {
  const filters: EventFilters = { equals: {} };
  const response: Promise<QueryResult> = Promise.resolve().then(
    () => mocks.loadEvents(filters)
  );
  return {
    select() {
      return this;
    },
    gt(column: string, value: string) {
      expect(column).toBe("starts_at");
      filters.startsAfter = value;
      return this;
    },
    order() {
      return this;
    },
    is() {
      return this;
    },
    limit() {
      return this;
    },
    eq(column: string, value: string) {
      filters.equals[column] = value;
      return this;
    },
    ilike(column: string, pattern: string) {
      filters.search = { column, pattern };
      return this;
    },
    then: response.then.bind(response)
  };
}

function emptyQuery() {
  const response = Promise.resolve({ data: [], error: null });
  return {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    in() {
      return this;
    },
    then: response.then.bind(response)
  };
}

function matchingEvents(filters: EventFilters): QueryResult {
  return {
    data: events.filter((event) => {
      if (
        filters.startsAfter &&
        event.starts_at <= filters.startsAfter
      )
        return false;
      for (const [column, value] of Object.entries(
        filters.equals
      )) {
        if (event[column as keyof typeof event] !== value)
          return false;
      }
      if (filters.search) {
        const { column, pattern } = filters.search;
        const value = event[column as keyof typeof event];
        if (
          !value
            .toLowerCase()
            .includes(pattern.slice(1, -1).toLowerCase())
        )
          return false;
      }
      return true;
    }),
    error: null
  };
}

beforeEach(() => {
  mocks.loadEvents
    .mockReset()
    .mockImplementation(matchingEvents);
  mocks.from.mockReset().mockImplementation((table: string) => {
    if (table === "sidequests") return eventQuery();
    if (
      [
        "sidequest_rsvps",
        "sidequest_cohosts",
        "creator_profiles",
        "edit_access_grants"
      ].includes(table)
    ) {
      return emptyQuery();
    }
    throw new Error(`Unexpected table: ${table}`);
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/browse"]}>
      <AuthContext.Provider
        value={{
          session,
          loading: false,
          mfaStatus: "satisfied"
        }}>
        <BrowsePage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

function eventTitles() {
  return screen
    .getAllByRole("article")
    .map(
      (card) =>
        within(card).getByRole("heading", { level: 3 })
          .textContent
    );
}

async function searchFor(value: string) {
  fireEvent.change(
    screen.getByRole("searchbox", {
      name: "Search sidequests"
    }),
    {
      target: { value }
    }
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
}

test("shows loading until the activity request finishes, then displays future events in start order", async () => {
  const pending = deferred<QueryResult>();
  mocks.loadEvents.mockReturnValueOnce(pending.promise);
  renderPage();

  expect(screen.getByText("Loading sidequests…")).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();

  await act(async () => {
    pending.resolve(
      matchingEvents({
        equals: {},
        startsAfter: new Date().toISOString()
      })
    );
  });
  expect(eventTitles()).toEqual([
    garden.title,
    hike.title,
    advancedHike.title
  ]);
  expect(screen.queryByText(pastEvent.title)).toBeNull();
  expect(screen.queryByText("Loading sidequests…")).toBeNull();
  expect(mocks.loadEvents.mock.calls[0][0].startsAfter).toEqual(
    expect.any(String)
  );
});

test("an empty response shows an empty state without activity cards", async () => {
  mocks.loadEvents.mockResolvedValueOnce({
    data: [],
    error: null
  });
  renderPage();

  expect(
    await screen.findByText("No upcoming sidequests yet.")
  ).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test.each(["database", "network"])(
  "a %s failure shows an error and Try again recovers",
  async (failure) => {
    if (failure === "database") {
      mocks.loadEvents.mockResolvedValueOnce({
        data: null,
        error: { message: "Unavailable" }
      });
    } else {
      mocks.loadEvents.mockRejectedValueOnce(
        new TypeError("Failed to fetch")
      );
    }
    renderPage();

    expect(
      (await screen.findByRole("alert")).textContent
    ).toContain("Could not load sidequests.");
    expect(
      screen.queryByText("No upcoming sidequests yet.")
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Try again" })
    );

    await screen.findByText(garden.title);
    expect(eventTitles()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.loadEvents).toHaveBeenCalledTimes(2);
  }
);

test("hobby and skill filters narrow activities together and Clear filters restores them", async () => {
  renderPage();
  await screen.findByText(garden.title);

  fireEvent.change(
    screen.getByRole("combobox", { name: "Hobby community" }),
    { target: { value: "hiking" } }
  );
  await screen.findByText(hike.title);
  expect(eventTitles()).toEqual([
    hike.title,
    advancedHike.title
  ]);

  fireEvent.change(
    screen.getByRole("combobox", { name: "Skill level" }),
    { target: { value: "Advanced" } }
  );
  await screen.findByText(advancedHike.title);
  expect(eventTitles()).toEqual([advancedHike.title]);

  fireEvent.click(
    screen.getByRole("button", { name: "Clear filters" })
  );
  await screen.findByText(garden.title);
  expect(eventTitles()).toHaveLength(3);
  expect(
    screen.getByRole("combobox", { name: "Hobby community" })
  ).toHaveProperty("value", "");
  expect(
    screen.getByRole("combobox", { name: "Skill level" })
  ).toHaveProperty("value", "");
});

test("search waits for typing to pause and deduplicates title and description matches", async () => {
  vi.useFakeTimers();
  await act(async () => {
    renderPage();
  });
  expect(eventTitles()).toHaveLength(3);

  fireEvent.change(
    screen.getByRole("searchbox", {
      name: "Search sidequests"
    }),
    { target: { value: "hiking" } }
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(249);
  });
  expect(mocks.loadEvents).toHaveBeenCalledTimes(1);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(eventTitles()).toEqual([
    hike.title,
    advancedHike.title
  ]);
  expect(mocks.loadEvents).toHaveBeenCalledTimes(3);
  expect(mocks.loadEvents).toHaveBeenCalledWith(
    expect.objectContaining({
      search: { column: "title", pattern: "%hiking%" }
    })
  );
  expect(mocks.loadEvents).toHaveBeenCalledWith(
    expect.objectContaining({
      search: { column: "description", pattern: "%hiking%" }
    })
  );

  await searchFor("plant");
  expect(eventTitles()).toEqual([garden.title]);

  await searchFor("astronomy");
  expect(
    screen.getByText(
      "No upcoming sidequests match these filters."
    )
  ).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: "Clear filters" })
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  expect(eventTitles()).toHaveLength(3);
  expect(screen.getByRole("searchbox")).toHaveProperty(
    "value",
    ""
  );
});

test.each(["success", "failure"])(
  "a late search %s cannot replace newer results",
  async (outcome) => {
    vi.useFakeTimers();
    const pending = deferred<QueryResult>();
    mocks.loadEvents.mockImplementation(
      (filters: EventFilters) =>
        filters.search?.pattern === "%hiking%"
          ? pending.promise
          : matchingEvents(filters)
    );
    await act(async () => {
      renderPage();
    });
    await searchFor("hiking");
    expect(
      screen.getByText("Loading sidequests…")
    ).toBeTruthy();

    await searchFor("garden");
    expect(eventTitles()).toEqual([garden.title]);

    await act(async () => {
      pending.resolve(
        outcome === "success"
          ? { data: [hike], error: null }
          : {
              data: null,
              error: { message: "Old request failed" }
            }
      );
    });

    expect(eventTitles()).toEqual([garden.title]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByText("Loading sidequests…")
    ).toBeNull();
  }
);
