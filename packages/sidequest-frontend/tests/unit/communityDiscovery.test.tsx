// @vitest-environment jsdom

import type { Session } from "@supabase/supabase-js";
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import CommunityPage from "../../src/pages/CommunityPage";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  categories: [
    { id: "art", name: "Painting", keywords: ["brush"] },
    { id: "garden", name: "Gardening", keywords: ["plants"] }
  ]
}));
vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from, auth: { signOut: vi.fn() } }
}));
vi.mock("../../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: mocks.categories,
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
  {
    id: "1",
    creator_id: null,
    name: "Zebra Art",
    description: "",
    hobby: "art",
    created_at: "2026-01-02"
  },
  {
    id: "2",
    creator_id: null,
    name: "Alpha Art",
    description: "",
    hobby: "art",
    created_at: "2026-01-01"
  },
  {
    id: "3",
    creator_id: null,
    name: "Garden Club",
    description: "",
    hobby: "garden",
    created_at: "2025-01-01"
  }
];
const posts = [
  {
    id: "post-1",
    title: "My first canvas",
    description: "A #painting project",
    hobby: "art",
    created_at: "2026-01-03"
  },
  {
    id: "post-2",
    title: "Flowers",
    description: "Spring blooms",
    hobby: "garden",
    created_at: "2026-01-01"
  }
];

function query(
  table: string,
  field?: string,
  value?: string | string[]
) {
  const source = table === "projects" ? posts : communities;
  const rows =
    field === "hobby" && Array.isArray(value)
      ? source.filter((row) => value.includes(row.hobby))
      : field && typeof value === "string"
        ? source.filter((row) =>
            String(row[field as keyof typeof row] ?? "")
              .toLowerCase()
              .includes(value.replaceAll("%", "").toLowerCase())
          )
        : source;
  return {
    order: () =>
      Object.assign(
        Promise.resolve({ data: rows, error: null }),
        {
          limit: () =>
            Promise.resolve({ data: rows, error: null })
        }
      ),
    ilike: (name: string, pattern: string) =>
      query(table, name, pattern),
    in: (name: string, values: string[]) =>
      query(table, name, values)
  };
}

afterEach(() => {
  cleanup();
  mocks.from.mockReset();
});

function renderPage() {
  mocks.from.mockImplementation((table: string) => {
    if (table === "creator_profiles") {
      return {
        select: () => ({
          ilike: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: [
                    {
                      user_id: "creator",
                      username: "paintingfan",
                      bio: "",
                      avatar_url: null
                    }
                  ],
                  error: null
                })
            })
          })
        })
      };
    }
    if (table === "communities" || table === "projects") {
      return { select: () => query(table) };
    }
    throw new Error(`Unexpected table: ${table}`);
  });
  render(
    <MemoryRouter initialEntries={["/community"]}>
      <AuthContext.Provider
        value={{
          session,
          loading: false,
          mfaStatus: "satisfied"
        }}>
        <CommunityPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

test("search groups users, posts, and related hobby communities", async () => {
  renderPage();
  await screen.findByText("Garden Club");
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "#painting" }
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Search" })
  );

  expect(
    await screen.findByText("My first canvas")
  ).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: /My first canvas/ })
      .getAttribute("href")
  ).toBe("/projects/post-1");
  expect(screen.getByText("Zebra Art")).toBeTruthy();
  expect(screen.getByText("Alpha Art")).toBeTruthy();
  expect(screen.queryByText("Garden Club")).toBeNull();
  expect(await screen.findByText("@paintingfan")).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Users" })
  ).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Posts" })
  ).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Community" })
  ).toBeTruthy();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Clear search and filters"
    })
  );
  expect(await screen.findByText("Garden Club")).toBeTruthy();
  expect(screen.queryByText("@paintingfan")).toBeNull();
});

test("advanced filters still narrow and sort the community browser", async () => {
  renderPage();
  await screen.findByText("Garden Club");
  fireEvent.click(screen.getByText("Advanced filters"));
  fireEvent.change(
    screen.getByRole("combobox", { name: "Hobby category" }),
    {
      target: { value: "art" }
    }
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Sort communities" }),
    {
      target: { value: "name" }
    }
  );
  const cards = screen.getByRole("heading", {
    name: "Communities"
  }).parentElement;
  if (!cards) throw new Error("Community results are missing");
  expect(
    within(cards)
      .getAllByRole("heading", { level: 3 })
      .map((node) => node.textContent)
  ).toEqual(["Alpha Art", "Zebra Art"]);
});

test("a spelling suggestion selects an existing hobby for browsing and community creation", async () => {
  renderPage();
  await screen.findByText("Garden Club");
  fireEvent.click(
    screen.getByRole("button", {
      name: "Create a hobby category"
    })
  );
  fireEvent.change(
    screen.getByRole("textbox", {
      name: "New hobby category name"
    }),
    {
      target: { value: "Paintign" }
    }
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Use Painting" })
  );
  expect(screen.queryByText("Garden Club")).toBeNull();
  expect(screen.getByText("Zebra Art")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Create a community" })
  );
  expect(
    screen.getByRole("combobox", {
      name: "Hobby category (optional)"
    })
  ).toHaveProperty("value", "art");
  expect(mocks.from).not.toHaveBeenCalledWith(
    "hobby_categories"
  );
});
