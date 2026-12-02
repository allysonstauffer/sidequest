// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CreatorProfile from "../../src/components/CreatorProfile";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  range: vi.fn(),
  profiles: vi.fn()
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc }
}));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  mocks.range.mockReset();
  mocks.profiles.mockReset();
  mocks.rpc.mockImplementation((name: string, args: { p_user_id: string; p_kind: string; p_offset: number }) =>
    name === "get_creator_follow_counts"
      ? Promise.resolve({ data: [{ follower_count: 2, following_count: 1 }], error: null })
      : mocks.range(args.p_user_id, args.p_kind, args.p_offset)
  );
  mocks.profiles.mockImplementation((ids: string[]) => Promise.resolve({
    data: ids.filter((id) => id !== "missing").map((id) => ({
      user_id: id, username: id, avatar_url: null
    })),
    error: null
  }));
  mocks.from.mockImplementation((table: string) => {
    if (table === "creator_profiles") {
      return {
        select: () => ({
          eq: (_column: string, id: string) => ({
            maybeSingle: () => Promise.resolve({
              data: { user_id: id, username: id, bio: "", avatar_url: null, links: [] }, error: null
            })
          }),
          in: (_column: string, ids: string[]) => mocks.profiles(ids)
        })
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  });
});

afterEach(cleanup);

test.each([true, false])("profile shows followers and following (editable: %s)", async (editable) => {
  mocks.range.mockImplementation((_id: string, kind: string) => Promise.resolve({
    data: kind === "followers"
      ? [{ connection_id: "alice" }, { connection_id: "missing" }]
      : [{ connection_id: "bob" }],
    error: null
  }));
  render(<MemoryRouter><CreatorProfile userId="owner" editable={editable} /></MemoryRouter>);
  const followers = await screen.findByRole("button", { name: "Followers" });
  fireEvent.click(followers);
  const panel = await screen.findByRole("dialog", { name: "Followers" });
  expect((await within(panel).findByRole("link", { name: "@alice" })).getAttribute("href")).toBe("/profile/alice");
  expect(within(panel).getByRole("link", { name: "SideQuest member" }).getAttribute("href")).toBe("/profile/missing");
  expect(mocks.range).toHaveBeenCalledWith("owner", "followers", 0);

  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Following" }));
  expect((await screen.findByRole("link", { name: "@bob" })).getAttribute("href")).toBe("/profile/bob");
  expect(mocks.range).toHaveBeenCalledWith("owner", "following", 0);
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Following" }), { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Following" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Following" }));
});

test("connection lists handle errors, retries, empty lists and pagination", async () => {
  const rows = Array.from({ length: 51 }, (_, index) => ({ connection_id: `user-${index}` }));
  mocks.range.mockResolvedValueOnce({ data: null, error: new Error("failed") });
  mocks.range.mockResolvedValueOnce({ data: rows, error: null });
  mocks.range.mockResolvedValueOnce({ data: rows.slice(50), error: null });
  mocks.range.mockResolvedValueOnce({ data: [], error: null });

  render(<MemoryRouter><CreatorProfile userId="owner" /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Followers" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("link", { name: "@user-0" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByRole("link", { name: "@user-50" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  expect(mocks.range).toHaveBeenLastCalledWith("owner", "followers", 50);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Following" }));
  expect(await screen.findByText("Not following anyone yet.")).toBeTruthy();
});

test("follow lists remain usable when counts cannot be loaded", async () => {
  mocks.rpc.mockImplementation((name: string) => name === "get_creator_follow_counts"
    ? Promise.resolve({ data: null, error: new Error("counts unavailable") })
    : Promise.resolve({ data: [], error: null }));
  render(<MemoryRouter><CreatorProfile userId="owner" /></MemoryRouter>);
  expect(await screen.findByText("Follow counts are unavailable.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Followers" }));
  expect(await screen.findByText("No followers yet.")).toBeTruthy();
});

test("choosing a member closes the popup", async () => {
  mocks.range.mockResolvedValue({ data: [{ connection_id: "alice" }], error: null });
  render(<MemoryRouter><CreatorProfile userId="owner" /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Followers" }));
  fireEvent.click(await screen.findByRole("link", { name: "@alice" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
