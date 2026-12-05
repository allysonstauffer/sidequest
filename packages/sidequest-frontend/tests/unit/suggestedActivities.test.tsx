// @vitest-environment jsdom

import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from "@testing-library/react";
import type { ReactNode } from "react";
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

afterEach(cleanup);

test("Browse All shows the available activities and can prefill the share form", () => {
  expect(
    new Set(DEFAULT_ACTIVITIES.map(({ id }) => id)).size
  ).toBe(DEFAULT_ACTIVITIES.length);
  expect(
    DEFAULT_ACTIVITIES.every(({ hobby }) =>
      HOBBIES.some(
        (catalogueHobby) => catalogueHobby.id === hobby
      )
    )
  ).toBe(true);

  render(
    <AuthContext.Provider
      value={{
        session: null,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <MemoryRouter initialEntries={["/browse"]}>
        <Routes>
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/share" element={<SharePage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );

  expect(
    screen.getByRole("list", { name: "Suggested activities" })
      .children
  ).toHaveLength(DEFAULT_ACTIVITIES.length);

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

test("paginates 30 hobby filters at a time and filters suggestions", () => {
  render(
    <MemoryRouter initialEntries={["/browse"]}>
      <BrowsePage />
    </MemoryRouter>
  );

  const hobbyFilters = () =>
    screen.getByRole("group", { name: "Hobby filters" });
  expect(
    within(hobbyFilters()).getAllByRole("button")
  ).toHaveLength(30);
  expect(screen.getByRole("status").textContent).toContain(
    `Showing 1–30 of ${HOBBIES.length} hobbies`
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Page 2" })
  );
  expect(
    within(hobbyFilters()).getAllByRole("button")
  ).toHaveLength(30);
  expect(screen.getByRole("status").textContent).toContain(
    `Showing 31–60 of ${HOBBIES.length} hobbies`
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Page 1" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Baking" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Board/tabletop games" })
  );
  const activityCards = screen.getByRole("list", {
    name: "Suggested activities"
  });
  expect(activityCards.children).toHaveLength(4);

  fireEvent.click(
    screen.getByRole("button", { name: "Board/tabletop games" })
  );
  expect(activityCards.children).toHaveLength(2);
  expect(
    within(activityCards).getByRole("heading", {
      name: "Decorate a batch of cookies"
    })
  ).toBeTruthy();

  fireEvent.click(
    screen.getByRole("button", { name: "All hobbies" })
  );
  expect(activityCards.children).toHaveLength(
    DEFAULT_ACTIVITIES.length
  );
});
