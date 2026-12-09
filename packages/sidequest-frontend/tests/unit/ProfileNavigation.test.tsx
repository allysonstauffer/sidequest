// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi
} from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DashboardLayout from "../../src/components/DashboardLayout";
import ProfilePage from "../../src/pages/ProfilePage";

vi.mock("../../src/auth/useAuth", () => ({
  useAuth: () => ({
    session: {
      user: { id: "test-user" },
      access_token: "test-token"
    },
    loading: false
  })
}));
vi.mock("../../src/lib/supabase", () => ({ supabase: {} }));
vi.mock("../../src/preferences/usePreferences", () => ({
  usePreferences: () => ({
    loading: false,
    data: { preferences: [] }
  })
}));
vi.mock("../../src/hobbies/useHobbyCategories", () => ({
  useHobbyCategories: () => ({ categories: [] })
}));
vi.mock("../../src/components/NotificationBell", () => ({
  default: () => null
}));
vi.mock("../../src/messages/UnreadMessagesBadge", () => ({
  default: () => null
}));
vi.mock("../../src/components/LogoutButton", () => ({
  default: () => null
}));
vi.mock("../../src/components/CreatorProfile", () => ({
  default: () => null
}));
vi.mock("../../src/components/ProjectFeed", () => ({
  default: () => <h2 id="project-feed-title">My Projects</h2>
}));
vi.mock("../../src/components/SidequestEvents", () => ({
  default: () => <h2>My Upcoming Sidequests</h2>
}));

const scrollIntoView = vi.fn();
const originalScroll = Element.prototype.scrollIntoView;

beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: (time: number) => void) => {
      callback(0);
      return 1;
    }
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = originalScroll;
  vi.unstubAllGlobals();
});

function renderProfileNavigation(initialEntry = "/feed") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/feed"
          element={
            <DashboardLayout>
              <h1>Feed</h1>
            </DashboardLayout>
          }
        />
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>
    </MemoryRouter>
  );
}

test("the shared Profile link opens the profile with projects and sidequests", async () => {
  renderProfileNavigation();
  fireEvent.click(
    screen.getByRole("link", { name: "Profile" })
  );

  expect(
    await screen.findByRole("region", { name: "My Sidequests" })
  ).toBeTruthy();
  expect(
    screen.getByRole("region", { name: "My Projects" })
  ).toBeTruthy();
  expect(scrollIntoView).not.toHaveBeenCalled();
});

test.each([
  ["my-sidequests", "My Sidequests"],
  ["my-projects", "My Projects"]
])(
  "a direct link to %s focuses and scrolls to the corresponding profile section",
  async (hash, section) => {
    renderProfileNavigation(`/profile#${hash}`);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("region", { name: section })
      )
    );
    expect(scrollIntoView).toHaveBeenCalledWith({
      block: "start"
    });
  }
);
