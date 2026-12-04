// @vitest-environment jsdom

import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import BrowsePage from "../../src/pages/BrowsePage";
import SharePage from "../../src/pages/SharePage";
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

test("Browse All shows 15 suggested activities and each can prefill the share form", () => {
  expect(DEFAULT_ACTIVITIES).toHaveLength(15);

  render(
    <AuthContext.Provider
      value={{ session: null, loading: false, mfaStatus: "satisfied" }}>
      <MemoryRouter initialEntries={["/browse"]}>
        <Routes>
          <Route path="/browse" element={<BrowsePage />} />
          <Route path="/share" element={<SharePage />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );

  expect(screen.getByRole("list", { name: "Suggested activities" }).children)
    .toHaveLength(15);

  const activity = DEFAULT_ACTIVITIES[0];
  fireEvent.click(
    screen.getByRole("link", {
      name: `Create a SideQuest from ${activity.title}`
    })
  );

  expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe(
    activity.title
  );
  expect(screen.getByLabelText<HTMLSelectElement>("Hobby").value).toBe(
    activity.hobby
  );
  expect(
    screen.getByPlaceholderText<HTMLTextAreaElement>(
      "Share what you are making"
    ).value
  ).toBe(activity.description);
  expect(
    screen.getByLabelText<HTMLSelectElement>("Experience required").value
  ).toBe(activity.difficulty);
});
