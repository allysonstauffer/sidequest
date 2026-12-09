// @vitest-environment jsdom

import type { ContextType } from "react";
import type { Session } from "@supabase/supabase-js";
import { afterEach, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import RequireOnboarding from "../../src/components/RequireOnboarding";
import type {
  PreferenceService,
  PreferencesSnapshot
} from "../../src/preferences/model";

vi.mock("../../src/lib/supabase", () => ({ supabase: {} }));

type AuthState = NonNullable<ContextType<typeof AuthContext>>;
const session: Session = {
  access_token: "test-token",
  refresh_token: "test-refresh-token",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "test-user",
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: { display_name: "TestMaker" }
  }
};
const signedIn: AuthState = {
  session,
  loading: false,
  mfaStatus: "satisfied"
};
const complete: PreferencesSnapshot = {
  complete: true,
  preferences: [
    { hobby: "gardening", experience_level: "Beginner" }
  ]
};

function createService() {
  return {
    load: vi
      .fn<PreferenceService["load"]>()
      .mockResolvedValue(complete),
    save: vi.fn<PreferenceService["save"]>()
  };
}

function GuardedApp({
  auth = signedIn,
  service
}: {
  auth?: AuthState;
  service: PreferenceService;
}) {
  return (
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/private"]}>
        <Routes>
          <Route path="/login" element={<h1>Log in</h1>} />
          <Route
            path="/onboarding"
            element={<h1>Finish onboarding</h1>}
          />
          <Route
            element={
              <RequireOnboarding preferenceService={service} />
            }>
            <Route
              path="/private"
              element={<h1>Private content</h1>}
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

afterEach(cleanup);

test("account loading blocks protected content before onboarding is checked", () => {
  render(
    <GuardedApp
      auth={{
        session: null,
        loading: true,
        mfaStatus: "checking"
      }}
      service={createService()}
    />
  );
  expect(screen.getByRole("status").textContent).toContain(
    "Loading your account"
  );
  expect(screen.queryByRole("heading")).toBeNull();
});

test("signed-out visitors go to login without requesting preferences", () => {
  const service = createService();
  render(
    <GuardedApp
      auth={{ ...signedIn, session: null }}
      service={service}
    />
  );
  expect(
    screen.getByRole("heading", { name: "Log in" })
  ).toBeTruthy();
  expect(service.load).not.toHaveBeenCalled();
});

test.each([undefined, "   "])(
  "a missing or blank username (%s) requires onboarding",
  (display_name) => {
    const withoutUsername = {
      ...session,
      user: { ...session.user, user_metadata: { display_name } }
    };
    render(
      <GuardedApp
        auth={{ ...signedIn, session: withoutUsername }}
        service={createService()}
      />
    );
    expect(
      screen.getByRole("heading", { name: "Finish onboarding" })
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Private content" })
    ).toBeNull();
  }
);

test("preferences must finish loading before protected content is shown", async () => {
  const service = createService();
  let finish!: (snapshot: PreferencesSnapshot) => void;
  service.load.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  render(<GuardedApp service={service} />);
  expect(screen.getByRole("status").textContent).toContain(
    "Checking your profile"
  );
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();

  await act(async () => finish(complete));
  expect(
    screen.getByRole("heading", { name: "Private content" })
  ).toBeTruthy();
  expect(service.load).toHaveBeenCalledWith(session.user.id);
});

test("an incomplete profile is redirected to onboarding", async () => {
  const service = createService();
  service.load.mockResolvedValue({
    complete: false,
    preferences: []
  });
  render(<GuardedApp service={service} />);
  await screen.findByRole("heading", {
    name: "Finish onboarding"
  });
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();
});

test("a failed profile check denies access and Try again can recover", async () => {
  const service = createService();
  service.load.mockRejectedValueOnce(
    new Error("Profile service unavailable")
  );
  render(<GuardedApp service={service} />);
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Profile service unavailable");
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: "Try again" })
  );
  await screen.findByRole("heading", {
    name: "Private content"
  });
  expect(service.load).toHaveBeenCalledTimes(2);
});

test("a username and completed preferences allow access", async () => {
  render(<GuardedApp service={createService()} />);
  await screen.findByRole("heading", {
    name: "Private content"
  });
});

test("switching accounts cannot reuse the previous account's completed profile", async () => {
  const service = createService();
  let finishOldAccount!: (
    snapshot: PreferencesSnapshot
  ) => void;
  let finishNewAccount!: (
    snapshot: PreferencesSnapshot
  ) => void;
  service.load.mockReturnValueOnce(
    new Promise((resolve) => {
      finishOldAccount = resolve;
    })
  );
  service.load.mockReturnValueOnce(
    new Promise((resolve) => {
      finishNewAccount = resolve;
    })
  );
  const view = render(<GuardedApp service={service} />);
  const nextSession = {
    ...session,
    user: { ...session.user, id: "other-test-user" }
  };

  view.rerender(
    <GuardedApp
      service={service}
      auth={{ ...signedIn, session: nextSession }}
    />
  );
  await act(async () => finishOldAccount(complete));
  expect(screen.getByRole("status").textContent).toContain(
    "Checking your profile"
  );
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();

  await act(async () =>
    finishNewAccount({ complete: false, preferences: [] })
  );
  await screen.findByRole("heading", {
    name: "Finish onboarding"
  });
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();
  expect(service.load).toHaveBeenLastCalledWith(
    "other-test-user"
  );
});
