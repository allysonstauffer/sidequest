// @vitest-environment jsdom

import type { Session } from "@supabase/supabase-js";
import type { ComponentProps } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { AuthContext } from "../../src/auth/useAuth";
import HobbyCategoryForm from "../../src/hobbies/HobbyCategoryForm";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn()
}));
vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from }
}));

const session: Session = {
  access_token: "test-token",
  refresh_token: "test-refresh",
  expires_in: 3600,
  token_type: "bearer",
  user: {
    id: "user-1",
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {}
  }
};
const categories = [
  { id: "hiking", name: "Hiking", keywords: [] },
  { id: "rock-climbing", name: "Rock Climbing", keywords: [] }
];

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderForm(
  options: Partial<
    ComponentProps<typeof HobbyCategoryForm>
  > = {},
  signedIn = true
) {
  mocks.from.mockReturnValue({ insert: mocks.insert });
  mocks.insert.mockResolvedValue({ error: null });
  const callbacks = {
    onCreated: vi.fn(),
    onUseExisting: vi.fn(),
    onReload: vi.fn()
  };
  render(
    <AuthContext.Provider
      value={{
        session: signedIn ? session : null,
        loading: false,
        mfaStatus: "satisfied"
      }}>
      <HobbyCategoryForm
        categories={categories}
        ready
        {...callbacks}
        {...options}
      />
    </AuthContext.Provider>
  );
  return callbacks;
}

function enterName(name: string) {
  fireEvent.change(
    screen.getByRole("textbox", {
      name: "New hobby category name"
    }),
    { target: { value: name } }
  );
}

function submit() {
  fireEvent.submit(
    screen.getByRole("form", {
      name: "Create a hobby category"
    })
  );
}

test.each(["hikinh", "hking", "hkiing", "hikking"])(
  "%s suggests Hiking and cannot be published as a new category",
  (name) => {
    const callbacks = renderForm();
    enterName(name);
    expect(
      screen.getByText("Did you mean Hiking?")
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Create hobby category"
      })
    ).toHaveProperty("disabled", true);
    submit();
    expect(mocks.insert).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Use Hiking" })
    );
    expect(callbacks.onUseExisting).toHaveBeenCalledWith(
      categories[0]
    );
    expect(callbacks.onCreated).not.toHaveBeenCalled();
  }
);

test.each([" HIKING! ", "Rockclimbing", "rock-climbing"])(
  "%s reuses the existing category instead of inserting a duplicate",
  (name) => {
    renderForm();
    enterName(name);
    expect(
      screen.getByText("This hobby already exists.")
    ).toBeTruthy();
    submit();
    expect(mocks.insert).not.toHaveBeenCalled();
  }
);

test("a distinct new hobby keeps the existing creation flow", async () => {
  const callbacks = renderForm();
  enterName("  Urban Sketching  ");
  submit();
  await waitFor(() =>
    expect(callbacks.onCreated).toHaveBeenCalledTimes(1)
  );
  expect(mocks.from).toHaveBeenCalledWith("hobby_categories");
  expect(mocks.insert).toHaveBeenCalledWith({
    id: "urban-sketching",
    name: "Urban Sketching",
    creator_id: "user-1"
  });
});

test.each(["   ", "!!!", "a".repeat(81)])(
  "invalid input %s is rejected before saving",
  (name) => {
    renderForm();
    enterName(name);
    submit();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(mocks.insert).not.toHaveBeenCalled();
  }
);

test.each(["loading", "signed out"])(
  "creation waits when %s",
  (state) => {
    renderForm(
      { ready: state !== "loading" },
      state !== "signed out"
    );
    enterName("Urban Sketching");
    submit();
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: "Create hobby category"
      })
    ).toHaveProperty("disabled", true);
  }
);

test("repeated submissions save once while the insert is pending", async () => {
  const callbacks = renderForm();
  let finish!: (result: { error: null }) => void;
  mocks.insert.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  enterName("Urban Sketching");
  submit();
  submit();
  expect(mocks.insert).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("textbox")).toHaveProperty(
    "disabled",
    true
  );
  await act(async () => {
    finish({ error: null });
  });
  expect(callbacks.onCreated).toHaveBeenCalledTimes(1);
});

test("a concurrent duplicate refreshes the catalogue without reporting creation", async () => {
  const callbacks = renderForm();
  mocks.insert.mockResolvedValueOnce({
    error: { code: "23505", message: "duplicate key" }
  });
  enterName("Urban Sketching");
  submit();
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("already exists");
  expect(callbacks.onReload).toHaveBeenCalledTimes(1);
  expect(callbacks.onCreated).not.toHaveBeenCalled();
});

test("a failed save preserves the name and allows retry", async () => {
  const callbacks = renderForm();
  mocks.insert.mockRejectedValueOnce(
    new Error("Connection failed. Please try again.")
  );
  enterName("Urban Sketching");
  submit();
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Connection failed");
  expect(screen.getByRole("textbox")).toHaveProperty(
    "value",
    "Urban Sketching"
  );
  expect(callbacks.onCreated).not.toHaveBeenCalled();
  submit();
  await waitFor(() =>
    expect(callbacks.onCreated).toHaveBeenCalledTimes(1)
  );
});
