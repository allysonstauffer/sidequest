// @vitest-environment jsdom

import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render as renderWithTestingLibrary,
  screen,
  within
} from "@testing-library/react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import BrowsePage from "../../src/pages/BrowsePage";
import SharePage from "../../src/pages/SharePage";
import { HOBBIES } from "../../src/preferences/model";
import { DEFAULT_ACTIVITIES } from "../../src/preferences/recommendActivities";

vi.mock("../../src/components/DashboardLayout", () => ({
  default: ({ children }: { children: ReactNode }) => children
}));

vi.mock("../../src/components/SidequestEvents", () => ({
  default: () => null
}));

vi.mock("../../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({
    categories: [
      { id: "photography", name: "Photography" },
      { id: "gardening", name: "Gardening" },
      { id: "cooking", name: "Cooking" }
    ],
    status: "ready",
    reload: vi.fn()
  })
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: { auth: { getSession: vi.fn() } }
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

function render(ui: ReactNode) {
  return renderWithTestingLibrary(
    <AuthContext.Provider
      value={{
        session,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      {ui}
    </AuthContext.Provider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("Browse All shows the available activities and can prefill the share form", () => {
  expect(
    new Set(DEFAULT_ACTIVITIES.map(({ id }) => id)).size
  ).toBe(DEFAULT_ACTIVITIES.length);
  const activityHobbies = new Set(
    DEFAULT_ACTIVITIES.map(({ hobby }) => hobby)
  );
  expect(
    HOBBIES.every(({ id }) => activityHobbies.has(id))
  ).toBe(true);
  expect(
    DEFAULT_ACTIVITIES.some(({ id }) =>
      id.endsWith("-quick-start-guide")
    )
  ).toBe(false);
  const bloggingIdea = DEFAULT_ACTIVITIES.find(
    ({ hobby }) => hobby === "blogging"
  );
  expect(bloggingIdea?.title).toBe(
    "Write a three-post neighborhood cafe review series"
  );
  expect(bloggingIdea?.description).toContain(
    "Choose three local cafes"
  );

  render(
    <MemoryRouter initialEntries={["/browse"]}>
      <Routes>
        <Route path="/browse" element={<BrowsePage />} />
        <Route path="/share" element={<SharePage />} />
      </Routes>
    </MemoryRouter>
  );

  expect(
    screen.getByRole("list", { name: "Suggested activities" })
      .children
  ).toHaveLength(Math.min(DEFAULT_ACTIVITIES.length, 60));

  const activity = DEFAULT_ACTIVITIES[0];
  fireEvent.click(
    screen.getByRole("link", {
      name: `Create a SideQuest from ${activity.title}`
    })
  );

  expect(
    screen.getByLabelText<HTMLInputElement>("Title").value
  ).toBe(activity.title);
  expect(
    screen.getByLabelText<HTMLSelectElement>("Hobby").value
  ).toBe(activity.hobby);
  expect(
    screen.getByPlaceholderText<HTMLTextAreaElement>(
      "Share what you are making"
    ).value
  ).toBe(activity.description);
  expect(
    screen.getByLabelText<HTMLSelectElement>(
      "Experience required"
    ).value
  ).toBe(activity.difficulty);
});

test("filters ideas by hobby and experience and can randomly suggest a hobby", () => {
  render(
    <MemoryRouter initialEntries={["/browse"]}>
      <BrowsePage />
    </MemoryRouter>
  );

  const hobbyFilter = screen.getByRole<HTMLSelectElement>(
    "combobox",
    { name: "Filter by hobby" }
  );
  const experienceFilter = screen.getByRole<HTMLSelectElement>(
    "combobox",
    {
      name: "Filter by experience level"
    }
  );
  expect(hobbyFilter.options).toHaveLength(HOBBIES.length + 1);

  vi.spyOn(Math, "random").mockReturnValue(0);
  fireEvent.click(
    screen.getByRole("button", { name: "Surprise me" })
  );
  const activityCards = screen.getByRole("list", {
    name: "Suggested activities"
  });
  expect(hobbyFilter.value).toBe(HOBBIES[0].id);
  expect(activityCards.children).toHaveLength(
    DEFAULT_ACTIVITIES.filter(
      ({ hobby }) => hobby === HOBBIES[0].id
    ).length
  );

  fireEvent.change(hobbyFilter, {
    target: { value: "baking" }
  });
  expect(activityCards.children).toHaveLength(2);
  expect(
    within(activityCards).getByRole("heading", {
      name: "Decorate a batch of cookies"
    })
  ).toBeTruthy();

  fireEvent.change(experienceFilter, {
    target: { value: "Intermediate" }
  });
  expect(activityCards.children).toHaveLength(1);
  expect(
    within(activityCards).getByRole("heading", {
      name: "Try a recipe variation"
    })
  ).toBeTruthy();

  fireEvent.change(hobbyFilter, {
    target: { value: "" }
  });
  fireEvent.change(experienceFilter, {
    target: { value: "" }
  });
  expect(activityCards.children).toHaveLength(
    Math.min(DEFAULT_ACTIVITIES.length, 60)
  );
});

test("paginates suggestions 60 at a time and resets when filters change", () => {
  render(
    <MemoryRouter initialEntries={["/browse"]}>
      <BrowsePage />
    </MemoryRouter>
  );

  const activityCards = screen.getByRole("list", {
    name: "Suggested activities"
  });
  const pagination = screen.getByRole("navigation", {
    name: "Suggested activity pages"
  });
  const pageCount = Math.ceil(DEFAULT_ACTIVITIES.length / 60);
  const pageOne = within(pagination).getByRole("button", {
    name: "Page 1"
  });

  expect(activityCards.children).toHaveLength(60);
  expect(pageOne.getAttribute("aria-current")).toBe("page");

  fireEvent.click(
    within(pagination).getByRole("button", {
      name: "Next page"
    })
  );
  expect(activityCards.children).toHaveLength(60);
  expect(
    within(activityCards).getByRole("link", {
      name: `Create a SideQuest from ${DEFAULT_ACTIVITIES[60].title}`
    })
  ).toBeTruthy();
  expect(screen.getByText(/^Showing 61-120 of /)).toBeTruthy();

  fireEvent.click(
    within(pagination).getByRole("button", {
      name: `Page ${pageCount}`
    })
  );
  expect(activityCards.children).toHaveLength(
    DEFAULT_ACTIVITIES.length % 60 || 60
  );

  fireEvent.change(
    screen.getByRole("combobox", { name: "Filter by hobby" }),
    { target: { value: "baking" } }
  );
  expect(activityCards.children).toHaveLength(2);
  expect(
    screen.queryByRole("navigation", {
      name: "Suggested activity pages"
    })
  ).toBeNull();

  fireEvent.change(
    screen.getByRole("combobox", {
      name: "Filter by hobby"
    }),
    { target: { value: "" } }
  );
  fireEvent.change(
    screen.getByRole("combobox", {
      name: "Filter by experience level"
    }),
    { target: { value: "Beginner" } }
  );
  expect(activityCards.children).toHaveLength(60);
  expect(
    within(
      screen.getByRole("navigation", {
        name: "Suggested activity pages"
      })
    )
      .getByRole("button", { name: "Page 1" })
      .getAttribute("aria-current")
  ).toBe("page");
});

test("uses a specific beginner challenge instead of a generic hobby guide", () => {
  expect(
    DEFAULT_ACTIVITIES.find(
      ({ id }) =>
        id ===
        "3d-printing-challenge-print-a-tiny-desk-companion"
    )
  ).toMatchObject({
    title: "Print a tiny desk companion",
    difficulty: "Beginner"
  });
  expect(
    DEFAULT_ACTIVITIES.some(
      ({ id }) => id === "3d-printing-quick-start-guide"
    )
  ).toBe(false);
  expect(
    DEFAULT_ACTIVITIES.find(
      ({ id }) => id === "photography-lighting"
    )?.difficulty
  ).toBe("Advanced");
});
