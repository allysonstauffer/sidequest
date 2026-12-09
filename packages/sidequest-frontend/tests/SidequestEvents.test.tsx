// @vitest-environment jsdom

import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../src/auth/useAuth";
import SidequestEvents from "../src/components/SidequestEvents";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  insertRsvp: vi.fn(),
  deleteRsvp: vi.fn()
}));

vi.mock("../src/lib/supabase", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc }
}));

vi.mock("../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: [{ id: "hiking", name: "Hiking" }],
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
    is() {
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

function renderEvents(
  rsvped = false,
  options: {
    row?: typeof event & { cancelled_at?: string | null };
    sidequestId?: string;
    viewerId?: string;
  } = {}
) {
  const row = options.row ?? event;
  mocks.insertRsvp.mockResolvedValue({ error: null });
  mocks.deleteRsvp.mockReturnValue(queryResult([]));
  mocks.from.mockImplementation((table: string) => {
    if (table === "sidequests") return queryResult([row]);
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
          viewerId={options.viewerId ?? "user-1"}
          title="Upcoming sidequests"
          sidequestId={options.sidequestId}
        />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value() {
      this.setAttribute("open", "");
    }
  });
});

afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("a cancelled sidequest detail stays visible without RSVP, calendar, or editing actions", async () => {
  renderEvents(true, {
    row: { ...event, cancelled_at: "2026-12-02T12:00:00Z" },
    sidequestId: event.id
  });
  await screen.findByText("This sidequest has been cancelled.");
  expect(
    screen.getByRole("heading", { name: event.title })
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", {
      name: /RSVP|Add to calendar|Actions for/
    })
  ).toBeNull();
  expect(
    screen.queryByRole("link", {
      name: /Google Calendar|Apple Calendar/
    })
  ).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
});

test("the primary host confirms cancellation once and the details reflect the saved state", async () => {
  const row = {
    ...event,
    host_id: "user-1",
    cancelled_at: null as string | null
  };
  renderEvents(false, { row, sidequestId: event.id });
  let finish!: (value: unknown) => void;
  mocks.rpc.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: `Actions for ${event.title}`
    })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel sidequest" })
  );
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  const confirm = screen.getByRole("button", {
    name: "Confirm cancellation"
  });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith("cancel_sidequest", {
    p_sidequest_id: event.id
  });
  await act(async () => {
    row.cancelled_at = "2026-12-02T12:00:00Z";
    finish({ data: row, error: null });
  });
  await screen.findByText("This sidequest has been cancelled.");
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("failed cancellation keeps the sidequest available and allows retry", async () => {
  renderEvents(false, {
    row: { ...event, host_id: "user-1" },
    sidequestId: event.id
  });
  mocks.rpc.mockResolvedValue({
    data: null,
    error: new Error("Denied")
  });
  fireEvent.click(
    await screen.findByRole("button", {
      name: `Actions for ${event.title}`
    })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel sidequest" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Confirm cancellation" })
  );
  await screen.findByText(
    "Could not cancel this sidequest. Please try again."
  );
  expect(
    screen.queryByText("This sidequest has been cancelled.")
  ).toBeNull();
  expect(
    screen
      .getByRole("button", { name: "Confirm cancellation" })
      .hasAttribute("disabled")
  ).toBe(false);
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
  expect(appleLink.getAttribute("download")).toBe(
    "sidequest-event-1.ics"
  );
  expect(appleLink.getAttribute("href")).toMatch(
    /^data:text\/calendar;charset=utf-8,/
  );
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
  await screen.findByRole("link", {
    name: "Download event for Apple Calendar"
  });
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
  expect(
    screen.queryByRole("link", {
      name: "Download event for Apple Calendar"
    })
  ).toBeNull();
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
  expect(
    screen.queryByRole("link", {
      name: "Download event for Apple Calendar"
    })
  ).toBeNull();
});

test("editing opens a modal with existing details and cancel restores the card", async () => {
    renderEvents(false, { viewerId: "host-1" });
    const trigger = await screen.findByRole("button", { name: "Actions for Weekend hiking" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Edit sidequest" }));

    const dialog = screen.getByRole("dialog", { name: "Edit sidequest" });
    expect(dialog.hasAttribute("open")).toBe(true);
    expect((within(dialog).getByLabelText("Title") as HTMLInputElement).value).toBe(event.title);
    expect((within(dialog).getByLabelText("Location or meeting link") as HTMLInputElement).value).toBe(event.location);
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "Changed title" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: event.title })).toBeTruthy();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Edit sidequest" }));
    fireEvent(screen.getByRole("dialog", { name: "Edit sidequest" }), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
});

test("edit errors stay in the modal and saving submits the changed details", async () => {
    renderEvents(false, { viewerId: "host-1" });
    mocks.rpc
      .mockResolvedValueOnce({ data: null, error: { message: "Save failed." } })
      .mockResolvedValueOnce({ data: true, error: null });
    fireEvent.click(await screen.findByRole("button", { name: "Actions for Weekend hiking" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit sidequest" }));
    const dialog = screen.getByRole("dialog", { name: "Edit sidequest" });
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "Updated hike" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Save failed.");
    expect((within(dialog).getByLabelText("Title") as HTMLInputElement).value).toBe("Updated hike");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.rpc).toHaveBeenLastCalledWith("update_sidequest_details", {
      p_sidequest_id: event.id,
      p_changes: expect.objectContaining({ title: "Updated hike", hobby: "hiking" })
    });
});
