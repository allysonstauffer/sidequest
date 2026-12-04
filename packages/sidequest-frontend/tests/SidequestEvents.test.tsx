// @vitest-environment jsdom

import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../src/auth/useAuth";
import SidequestEvents from "../src/components/SidequestEvents";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  insertRsvp: vi.fn(),
  deleteRsvp: vi.fn()
}));

vi.mock("../src/lib/supabase", () => ({
  supabase: { from: mocks.from }
}));

vi.mock("../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: [],
    status: "ready"
  })
}));

const event = {
  id: "event-1",
  host_id: "host-1",
  title: "Weekend hiking",
  description: "A group hike.",
  starts_at: "2099-12-01T10:00:00Z",
  ends_at: "2099-12-01T12:00:00Z",
  location: "City Park",
  hobby: "hiking",
  skill_level: "Beginner"
};

function queryResult(data: unknown[]) {
  const result = Promise.resolve({ data, error: null });
  return {
    select() {
      return this;
    },
    gt() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return this;
    },
    eq() {
      return this;
    },
    in() {
      return this;
    },
    then: result.then.bind(result)
  };
}

function renderEvents(rsvped = false) {
  mocks.insertRsvp.mockResolvedValue({ error: null });
  mocks.deleteRsvp.mockReturnValue(queryResult([]));
  mocks.from.mockImplementation((table: string) => {
    if (table === "sidequests") return queryResult([event]);
    if (table === "sidequest_rsvps") {
      return {
        ...queryResult(
          rsvped ? [{ sidequest_id: event.id }] : []
        ),
        insert: mocks.insertRsvp,
        delete: mocks.deleteRsvp
      };
    }
    if (
      [
        "creator_profiles",
        "sidequest_cohosts",
        "edit_access_grants"
      ].includes(table)
    )
      return queryResult([]);
    throw new Error(`Unexpected table: ${table}`);
  });
  render(
    <AuthContext.Provider
      value={{
        session: null,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <MemoryRouter>
        <SidequestEvents
          viewerId="user-1"
          title="Upcoming sidequests"
        />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("RSVP offers a calendar review link without requesting Calendar access", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  renderEvents();
  expect(
    screen.queryByRole("link", {
      name: /Review event in Google Calendar/
    })
  ).toBeNull();

  fireEvent.click(
    await screen.findByRole("button", { name: "RSVP" })
  );
  const link = await screen.findByRole("link", {
    name: /Review event in Google Calendar/
  });
  const url = new URL(link.getAttribute("href")!);
  expect(url.origin).toBe("https://calendar.google.com");
  expect(url.searchParams.get("action")).toBe("TEMPLATE");
  expect(url.searchParams.get("text")).toBe(event.title);
  expect(url.searchParams.get("dates")).toBe(
    "20991201T100000Z/20991201T120000Z"
  );
  expect(link.getAttribute("target")).toBe("_blank");
  const appleLink = screen.getByRole("link", {
    name: "Download event for Apple Calendar"
  });
  expect(appleLink.getAttribute("download")).toBe("sidequest-event-1.ics");
  expect(appleLink.getAttribute("href")).toMatch(/^data:text\/calendar;charset=utf-8,/);
  expect(mocks.insertRsvp).toHaveBeenCalledWith({
    sidequest_id: event.id,
    attendee_id: "user-1"
  });
  expect(fetch).not.toHaveBeenCalled();
});

test("a saved RSVP has a calendar link, and cancellation removes it", async () => {
  renderEvents(true);
  await screen.findByRole("link", {
    name: /Review event in Google Calendar/
  });
  await screen.findByRole("link", { name: "Download event for Apple Calendar" });
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel RSVP" })
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("link", {
        name: /Review event in Google Calendar/
      })
    ).toBeNull()
  );
  expect(screen.queryByRole("link", { name: "Download event for Apple Calendar" })).toBeNull();
  expect(mocks.deleteRsvp).toHaveBeenCalledTimes(1);
});

test("failed RSVP does not offer a calendar link", async () => {
  renderEvents();
  mocks.insertRsvp.mockResolvedValueOnce({
    error: { message: "RSVP could not be saved." }
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "RSVP" })
  );
  await screen.findByText("RSVP could not be saved.");
  expect(
    screen.queryByRole("link", {
      name: /Review event in Google Calendar/
    })
  ).toBeNull();
  expect(screen.queryByRole("link", { name: "Download event for Apple Calendar" })).toBeNull();
});
