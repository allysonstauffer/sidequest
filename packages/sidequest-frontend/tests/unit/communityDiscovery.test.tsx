// @vitest-environment jsdom

import type { Session } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import CommunityPage from "../../src/pages/CommunityPage";

const mocks = vi.hoisted(() => ({ from: vi.fn(), ilike: vi.fn(), limit: vi.fn() }));
vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from, auth: { signOut: vi.fn() } }
}));
vi.mock("../../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: [{ id: "art", name: "Painting" }, { id: "garden", name: "Gardening" }],
    status: "ready",
    reload: vi.fn()
  })
}));

const session: Session = {
  access_token: "test",
  refresh_token: "test",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "user-1",
    app_metadata: {},
    user_metadata: { display_name: "User" },
    aud: "authenticated",
    created_at: "2020-01-01T00:00:00Z"
  }
};

const communities = [
  { id: "1", creator_id: null, name: "Zebra Art", description: "", hobby: "art", created_at: "2026-01-02" },
  { id: "2", creator_id: null, name: "Alpha Art", description: "", hobby: "art", created_at: "2026-01-01" },
  { id: "3", creator_id: null, name: "Garden Club", description: "", hobby: "garden", created_at: "2025-01-01" }
];

beforeEach(() => {
  mocks.ilike.mockReset();
  mocks.limit.mockReset().mockResolvedValue({
    data: [{ user_id: "creator", username: "paintingfan", bio: "", avatar_url: null }],
    error: null
  });
  mocks.from.mockImplementation((table: string) => {
    if (table === "communities") {
      return { select: () => ({ order: () => Promise.resolve({ data: communities, error: null }) }) };
    }
    if (table === "creator_profiles") {
      return { select: () => ({ ilike: (...args: unknown[]) => {
        mocks.ilike(...args);
        return { order: () => ({ limit: mocks.limit }) };
      } }) };
    }
    throw new Error(`Unexpected table: ${table}`);
  });
});

afterEach(cleanup);

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/community"]}>
      <AuthContext.Provider value={{ session, loading: false, mfaStatus: "satisfied" }}>
        <CommunityPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

test("one search finds hobby categories, their communities, and creators", async () => {
  renderPage();
  await screen.findByText("Garden Club");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "paint" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));

  expect(screen.getByRole("button", { name: "Painting" })).toBeTruthy();
  expect(screen.getByText("Zebra Art")).toBeTruthy();
  expect(screen.getByText("Alpha Art")).toBeTruthy();
  expect(screen.queryByText("Garden Club")).toBeNull();
  expect(await screen.findByText("@paintingfan")).toBeTruthy();
  expect(mocks.ilike).toHaveBeenCalledWith("username", "%paint%");

  fireEvent.click(screen.getByText("Advanced filters"));
  fireEvent.change(screen.getByRole("combobox", { name: "Hobby category" }), {
    target: { value: "garden" }
  });
  expect(screen.getByText("No communities match your search or filters.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
  expect(screen.getByText("Garden Club")).toBeTruthy();
  expect(screen.queryByText("@paintingfan")).toBeNull();
});

test("advanced filters narrow and sort communities, and creator errors can be retried", async () => {
  mocks.limit.mockResolvedValueOnce({ data: null, error: new Error("failed") });
  renderPage();
  await screen.findByText("Garden Club");
  fireEvent.click(screen.getByText("Advanced filters"));
  fireEvent.change(screen.getByRole("combobox", { name: "Hobby category" }), { target: { value: "art" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Sort communities" }), { target: { value: "name" } });
  const cards = screen.getByRole("heading", { name: "Communities" }).parentElement;
  if (!cards) throw new Error("Community results are missing");
  expect(within(cards).getAllByRole("heading", { level: 3 }).map((node) => node.textContent))
    .toEqual(["Alpha Art", "Zebra Art"]);
  expect(screen.queryByText("Garden Club")).toBeNull();

  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "paint" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not search users");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("@paintingfan")).toBeTruthy();
});
