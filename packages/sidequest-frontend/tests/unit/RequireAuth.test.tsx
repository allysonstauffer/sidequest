// @vitest-environment jsdom

import type { ContextType } from "react";
import type { Session } from "@supabase/supabase-js";
import { afterEach, expect, test } from "vitest";
import {
  cleanup,
  render,
  screen
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../src/auth/useAuth";
import RequireAuth from "../../src/components/RequireAuth";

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
    user_metadata: {}
  }
};
const signedIn: AuthState = {
  session,
  loading: false,
  mfaStatus: "satisfied"
};

function GuardedApp({ auth }: { auth: AuthState }) {
  return (
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/private"]}>
        <Routes>
          <Route path="/login" element={<h1>Log in</h1>} />
          <Route element={<RequireAuth />}>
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

test("account loading never renders protected content or redirects prematurely", () => {
  render(
    <GuardedApp
      auth={{
        session: null,
        loading: true,
        mfaStatus: "checking"
      }}
    />
  );
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(screen.queryByRole("heading")).toBeNull();
});

test("MFA checking blocks access until the check succeeds", () => {
  const view = render(
    <GuardedApp auth={{ ...signedIn, mfaStatus: "checking" }} />
  );
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();

  view.rerender(<GuardedApp auth={signedIn} />);
  expect(
    screen.getByRole("heading", { name: "Private content" })
  ).toBeTruthy();
});

test("signed-out visitors are redirected to login", () => {
  render(<GuardedApp auth={{ ...signedIn, session: null }} />);
  expect(
    screen.getByRole("heading", { name: "Log in" })
  ).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();
});

test.each(["required", "error"] as const)(
  "MFA status %s denies protected access",
  (mfaStatus) => {
    render(<GuardedApp auth={{ ...signedIn, mfaStatus }} />);
    expect(
      screen.getByRole("heading", { name: "Log in" })
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Private content" })
    ).toBeNull();
  }
);

test("a signed-in visitor with satisfied MFA can access the protected route", () => {
  render(<GuardedApp auth={signedIn} />);
  expect(
    screen.getByRole("heading", { name: "Private content" })
  ).toBeTruthy();
});

test("signing out removes already-visible protected content", () => {
  const view = render(<GuardedApp auth={signedIn} />);
  expect(
    screen.getByRole("heading", { name: "Private content" })
  ).toBeTruthy();

  view.rerender(
    <GuardedApp auth={{ ...signedIn, session: null }} />
  );
  expect(
    screen.getByRole("heading", { name: "Log in" })
  ).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();
});

test("an MFA failure after access was granted removes protected content", () => {
  const view = render(<GuardedApp auth={signedIn} />);
  view.rerender(
    <GuardedApp auth={{ ...signedIn, mfaStatus: "error" }} />
  );
  expect(
    screen.getByRole("heading", { name: "Log in" })
  ).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "Private content" })
  ).toBeNull();
});
