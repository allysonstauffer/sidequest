// @vitest-environment jsdom

import { StrictMode } from "react";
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
import MfaSettings from "../../src/components/MfaSettings";

const mfa = vi.hoisted(() => ({
  listFactors: vi.fn(),
  unenroll: vi.fn(),
  enroll: vi.fn(),
  challenge: vi.fn(),
  verify: vi.fn()
}));

vi.mock("../../src/lib/supabase", () => ({
  supabase: { auth: { mfa } }
}));

const primary = {
  id: "factor-primary",
  friendly_name: "Primary",
  status: "verified"
};
const backup = {
  id: "factor-backup",
  friendly_name: "Backup",
  status: "verified"
};
const factorResult = (totp: (typeof primary)[] = []) => ({
  data: { totp },
  error: null
});

beforeEach(() => {
  vi.resetAllMocks();
  mfa.listFactors.mockResolvedValue(factorResult());
  mfa.unenroll.mockResolvedValue({ error: null });
  mfa.enroll.mockResolvedValue({
    data: {
      id: "factor-new",
      totp: { qr_code: "data:image/svg+xml,test" }
    },
    error: null
  });
  mfa.challenge.mockResolvedValue({
    data: { id: "challenge-test" },
    error: null
  });
  mfa.verify.mockResolvedValue({ error: null });
});

afterEach(cleanup);

test("disabling an enabled authenticator removes its factor and offers setup again", async () => {
  mfa.listFactors.mockResolvedValueOnce(
    factorResult([primary])
  );
  render(<MfaSettings />);

  fireEvent.click(
    await screen.findByRole("button", { name: "Disable 2FA" })
  );

  await screen.findByRole("button", { name: "Show 2FA code" });
  expect(mfa.unenroll).toHaveBeenCalledWith({
    factorId: primary.id
  });
  expect(
    screen.getByText("Two-factor authentication disabled.")
  ).toBeTruthy();
  expect(mfa.enroll).not.toHaveBeenCalled();
});

test("removing one of several authenticators preserves the others", async () => {
  mfa.listFactors.mockResolvedValueOnce(
    factorResult([primary, backup])
  );
  mfa.listFactors.mockResolvedValue(factorResult([backup]));
  render(<MfaSettings />);

  fireEvent.click(
    await screen.findByRole("button", {
      name: "Remove Primary"
    })
  );

  await screen.findByRole("button", { name: "Disable 2FA" });
  expect(screen.getByText("Backup")).toBeTruthy();
  expect(
    screen.getByText(
      "Authenticator removed. Two-factor authentication is still enabled."
    )
  ).toBeTruthy();
  expect(mfa.unenroll).toHaveBeenCalledTimes(1);
  expect(mfa.unenroll).toHaveBeenCalledWith({
    factorId: primary.id
  });
});

test("a failed removal keeps the authenticator available for retry", async () => {
  mfa.listFactors.mockResolvedValue(factorResult([primary]));
  mfa.unenroll.mockResolvedValueOnce({
    error: new Error(
      "Please sign in again to remove this factor."
    )
  });
  render(<MfaSettings />);

  fireEvent.click(
    await screen.findByRole("button", { name: "Disable 2FA" })
  );

  expect(
    (await screen.findByRole("alert")).textContent
  ).toContain("Please sign in again");
  expect(screen.getByText("Primary")).toBeTruthy();
  expect(
    screen.queryByText("Two-factor authentication disabled.")
  ).toBeNull();
  mfa.listFactors.mockResolvedValue(factorResult());
  fireEvent.click(
    screen.getByRole("button", { name: "Disable 2FA" })
  );
  await screen.findByRole("button", { name: "Show 2FA code" });
});

test("a network failure while listing factors can be retried without starting enrollment", async () => {
  mfa.listFactors.mockRejectedValueOnce(
    new Error("Network unavailable")
  );
  render(<MfaSettings />);

  await screen.findByRole("alert");
  expect(
    screen.queryByRole("button", { name: "Show 2FA code" })
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", {
      name: "Refresh authenticators"
    })
  );
  await screen.findByRole("button", { name: "Show 2FA code" });
  expect(mfa.enroll).not.toHaveBeenCalled();
});

test("removal blocks repeated clicks while the request is pending", async () => {
  mfa.listFactors.mockResolvedValueOnce(
    factorResult([primary])
  );
  let finish!: (value: { error: null }) => void;
  mfa.unenroll.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  render(<MfaSettings />);

  const button = await screen.findByRole("button", {
    name: "Disable 2FA"
  });
  fireEvent.click(button);
  fireEvent.click(button);
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(mfa.unenroll).toHaveBeenCalledTimes(1);
  finish({ error: null });
  await screen.findByRole("button", { name: "Show 2FA code" });
});

test("setup creates one factor in StrictMode and cancelling removes only that unverified factor", async () => {
  render(
    <StrictMode>
      <MfaSettings />
    </StrictMode>
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Show 2FA code" })
  );
  await screen.findByAltText(
    "QR code for setting up two-factor authentication"
  );
  expect(mfa.enroll).toHaveBeenCalledTimes(1);

  fireEvent.click(
    screen.getByRole("button", { name: "Cancel" })
  );
  await screen.findByRole("button", { name: "Show 2FA code" });
  expect(mfa.unenroll).toHaveBeenCalledWith({
    factorId: "factor-new"
  });
});

test("a setup error can be dismissed with Cancel", async () => {
  mfa.enroll.mockRejectedValueOnce(
    new Error("Setup unavailable")
  );
  render(<MfaSettings />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Show 2FA code" })
  );
  await screen.findByText("Setup unavailable");
  fireEvent.click(
    screen.getByRole("button", { name: "Cancel" })
  );
  await screen.findByRole("button", { name: "Show 2FA code" });
  expect(mfa.unenroll).not.toHaveBeenCalled();
});

test("verifying setup reloads factors and exposes Disable 2FA", async () => {
  render(<MfaSettings />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Show 2FA code" })
  );
  const code = await screen.findByLabelText(
    "Verification code"
  );
  fireEvent.change(code, { target: { value: "123456" } });
  mfa.listFactors.mockResolvedValue(factorResult([primary]));
  fireEvent.click(
    screen.getByRole("button", { name: "Enable 2FA" })
  );

  await screen.findByRole("button", { name: "Disable 2FA" });
  await waitFor(() =>
    expect(mfa.verify).toHaveBeenCalledWith({
      factorId: "factor-new",
      challengeId: "challenge-test",
      code: "123456"
    })
  );
});
