// @vitest-environment jsdom

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import RequireAuth from "../../src/components/RequireAuth";
import RequireOnboarding from "../../src/components/RequireOnboarding";
import SiteNavigation from "../../src/components/SiteNavigation";
import LoginPage from "../../src/pages/LoginPage";
import { NotificationsContext } from "../../src/notifications/useNotifications";

vi.mock("../../src/lib/supabase", () => ({
  supabase: { auth: { signOut: vi.fn() } }
}));

afterEach(cleanup);

const session: Session = {
  access_token: "test-token",
  refresh_token: "test-refresh-token",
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

function LocationState() {
  const location = useLocation();
  return <output>{JSON.stringify({ path: location.pathname, state: location.state })}</output>;
}

test("menu closes on Escape and when navigating", () => {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AuthContext.Provider value={{ session: null, loading: false, mfaStatus: "satisfied" }}>
        <SiteNavigation />
        <LocationState />
      </AuthContext.Provider>
    </MemoryRouter>
  );

  const toggle = screen.getByRole("button", { name: "Menu" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(toggle, { key: "Escape" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(toggle);

  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("link", { name: "About" }));
  expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByText('{"path":"/info","state":null}')).toBeTruthy();
});

test("profile keeps unread notification visibility without another navigation item", () => {
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ session, loading: false, mfaStatus: "satisfied" }}>
        <NotificationsContext.Provider value={{
          unreadCount: 3, revision: 0, connected: true, error: "",
          refresh: () => {}, markRead: async () => {}
        }}>
          <SiteNavigation />
        </NotificationsContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
  const nav = screen.getByRole("navigation", { name: "Primary navigation" });
  expect(within(nav).getAllByRole("link")).toHaveLength(5);
  expect(within(nav).getByRole("link", { name: /profile.*3 unread notifications/i })).toBeTruthy();
  expect(within(nav).getByRole("button", { name: "Log out" })).toBeTruthy();
});

test("login and onboarding retain a protected destination including query and hash", async () => {
  const preferenceService = {
    load: vi.fn().mockResolvedValue({ complete: false, preferences: [] }),
    save: vi.fn()
  };

  function App() {
    const [signedIn, setSignedIn] = useState(false);
    return (
      <AuthContext.Provider value={{ session: signedIn ? session : null, loading: false, mfaStatus: "satisfied" }}>
        <button onClick={() => setSignedIn(true)}>Simulate sign in</button>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/onboarding" element={<LocationState />} />
          <Route element={<RequireAuth />}>
            <Route element={<RequireOnboarding preferenceService={preferenceService} />}>
              <Route path="/projects/:projectId" element={<p>Project</p>} />
            </Route>
          </Route>
        </Routes>
      </AuthContext.Provider>
    );
  }

  render(<MemoryRouter initialEntries={["/projects/123?tab=comments#latest"]}><App /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: /log in/i })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Simulate sign in" }));
  expect(await screen.findByText('{"path":"/onboarding","state":{"from":"/projects/123?tab=comments#latest"}}')).toBeTruthy();
});
