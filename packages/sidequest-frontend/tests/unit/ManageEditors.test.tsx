// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi
} from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import ManageEditors from "../../src/components/ManageEditors";
import type {
  Editor,
  EditAccessTarget
} from "../../src/lib/editAccessApi";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  ilike: vi.fn(),
  lookup: vi.fn(),
  list: vi.fn(),
  grant: vi.fn(),
  revoke: vi.fn()
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: { from: mocks.from }
}));
vi.mock("../../src/lib/editAccessApi", () => ({
  listEditors: mocks.list,
  grantEditAccess: mocks.grant,
  revokeEditAccess: mocks.revoke
}));

const editor: Editor = {
  user_id: "test-editor",
  username: "TestEditor"
};
const recipient: Editor = {
  user_id: "test-recipient",
  username: "NewEditor"
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ ilike: mocks.ilike });
  mocks.ilike.mockReturnValue({ limit: mocks.lookup });
  mocks.lookup.mockResolvedValue({
    data: [{ user_id: recipient.user_id }],
    error: null
  });
  mocks.list.mockResolvedValue([]);
  mocks.grant.mockResolvedValue(undefined);
  mocks.revoke.mockResolvedValue(undefined);
});

afterEach(cleanup);

function renderManager(target: EditAccessTarget = "project") {
  return render(
    <ManageEditors
      target={target}
      targetId="test-item"
      accessToken="test-token"
    />
  );
}

function enterUsername(value = "NewEditor") {
  fireEvent.change(
    screen.getByRole("textbox", { name: "Username" }),
    { target: { value } }
  );
}

function grantAccess() {
  fireEvent.click(
    screen.getByRole("button", { name: "Grant edit access" })
  );
}

test("loads editors for the selected item using the supplied user token", async () => {
  mocks.list.mockResolvedValue([editor]);
  renderManager();
  await screen.findByText(editor.username!);
  expect(mocks.list).toHaveBeenCalledWith(
    "project",
    "test-item",
    "test-token"
  );
});

test.each(["project", "sidequest"] as const)(
  "granting access to a %s looks up a literal username and refreshes the editor list",
  async (target) => {
    mocks.list
      .mockResolvedValueOnce([])
      .mockResolvedValue([recipient]);
    renderManager(target);
    enterUsername("  maker_%  ");
    grantAccess();

    await screen.findByText(recipient.username!);
    expect(mocks.from).toHaveBeenCalledWith("creator_profiles");
    expect(mocks.ilike).toHaveBeenCalledWith(
      "username",
      "maker\\_\\%"
    );
    expect(mocks.grant).toHaveBeenCalledWith(
      target,
      "test-item",
      recipient.user_id,
      "test-token"
    );
    expect(
      (
        screen.getByRole("textbox", {
          name: "Username"
        }) as HTMLInputElement
      ).value
    ).toBe("");
  }
);

test("blank usernames cannot submit a permission change", () => {
  renderManager();
  enterUsername("   ");
  const button = screen.getByRole("button", {
    name: "Grant edit access"
  });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(button.closest("form")!);
  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.grant).not.toHaveBeenCalled();
});

test("an unknown username cannot receive edit access", async () => {
  mocks.lookup.mockResolvedValue({ data: [], error: null });
  renderManager();
  enterUsername();
  grantAccess();
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("No user with that username");
  expect(mocks.grant).not.toHaveBeenCalled();
});

test("a failed username lookup cannot grant access", async () => {
  mocks.lookup.mockResolvedValue({
    data: null,
    error: { message: "Network unavailable" }
  });
  renderManager();
  enterUsername();
  grantAccess();
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Could not look up that username");
  expect(mocks.grant).not.toHaveBeenCalled();
});

test("a denied grant preserves the list and username, and a retry can succeed", async () => {
  mocks.list.mockResolvedValue([editor]);
  mocks.grant.mockRejectedValueOnce(
    new Error("Only the owner can manage edit access.")
  );
  renderManager();
  await screen.findByText(editor.username!);
  enterUsername();
  grantAccess();

  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Only the owner");
  expect(screen.getByText(editor.username!)).toBeTruthy();
  expect(screen.queryByText(recipient.username!)).toBeNull();
  expect(
    (
      screen.getByRole("textbox", {
        name: "Username"
      }) as HTMLInputElement
    ).value
  ).toBe("NewEditor");
  expect(mocks.list).toHaveBeenCalledTimes(1);

  mocks.list.mockResolvedValue([editor, recipient]);
  grantAccess();
  await screen.findByText(recipient.username!);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("revoking access removes the editor after the server confirms the change", async () => {
  mocks.list
    .mockResolvedValueOnce([editor])
    .mockResolvedValue([]);
  let finish!: () => void;
  mocks.revoke.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    })
  );
  renderManager("sidequest");
  fireEvent.click(
    await screen.findByRole("button", { name: "Revoke" })
  );

  expect(screen.getByText(editor.username!)).toBeTruthy();
  expect(
    (
      screen.getByRole("button", {
        name: "Revoke"
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  await act(async () => finish());
  await screen.findByText("No one else can edit this yet.");
  expect(mocks.revoke).toHaveBeenCalledWith(
    "sidequest",
    "test-item",
    editor.user_id,
    "test-token"
  );
  expect(screen.queryByText(editor.username!)).toBeNull();
});

test("a denied revoke keeps the editor visible and surfaces the error", async () => {
  mocks.list.mockResolvedValue([editor]);
  mocks.revoke.mockRejectedValue(
    new Error("Permission denied")
  );
  renderManager();
  fireEvent.click(
    await screen.findByRole("button", { name: "Revoke" })
  );

  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Permission denied");
  expect(screen.getByText(editor.username!)).toBeTruthy();
  expect(mocks.list).toHaveBeenCalledTimes(1);
  expect(
    (
      screen.getByRole("button", {
        name: "Revoke"
      }) as HTMLButtonElement
    ).disabled
  ).toBe(false);
});

test("a pending grant blocks repeated submissions and concurrent revokes", async () => {
  mocks.list.mockResolvedValue([editor]);
  let finish!: () => void;
  mocks.grant.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    })
  );
  renderManager();
  await screen.findByText(editor.username!);
  enterUsername();
  grantAccess();
  await waitFor(() =>
    expect(mocks.grant).toHaveBeenCalledTimes(1)
  );

  const button = screen.getByRole("button", {
    name: "Grant edit access"
  });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(button.closest("form")!);
  fireEvent.click(
    screen.getByRole("button", { name: "Revoke" })
  );
  expect(mocks.grant).toHaveBeenCalledTimes(1);
  expect(mocks.revoke).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(
    (
      screen.getByRole("button", {
        name: "Revoke"
      }) as HTMLButtonElement
    ).disabled
  ).toBe(false);
});

test("a late response for an old item cannot replace the current item's editors", async () => {
  let finishOldItem!: (editors: Editor[]) => void;
  mocks.list.mockReturnValueOnce(
    new Promise<Editor[]>((resolve) => {
      finishOldItem = resolve;
    })
  );
  mocks.list.mockResolvedValue([recipient]);
  const view = renderManager();
  view.rerender(
    <ManageEditors
      target="project"
      targetId="other-item"
      accessToken="test-token"
    />
  );
  await screen.findByText(recipient.username!);

  await act(async () => finishOldItem([editor]));
  expect(screen.queryByText(editor.username!)).toBeNull();
  expect(screen.getByText(recipient.username!)).toBeTruthy();
  expect(mocks.list).toHaveBeenLastCalledWith(
    "project",
    "other-item",
    "test-token"
  );
});

test("an editor-list failure is displayed without writing permissions", async () => {
  mocks.list.mockRejectedValue(
    new Error("Could not load editors")
  );
  renderManager();
  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Could not load editors");
  expect(mocks.grant).not.toHaveBeenCalled();
  expect(mocks.revoke).not.toHaveBeenCalled();
});
