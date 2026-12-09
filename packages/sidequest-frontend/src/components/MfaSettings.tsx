import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const enrollAuthenticator = () =>
  supabase.auth.mfa.enroll({ factorType: "totp" });

function EnrollMFA({
  onEnrolled,
  onCancelled
}: {
  onEnrolled: () => void;
  onCancelled: () => void;
}) {
  const [factorId, setFactorId] = useState("");
  const [qr, setQR] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const enrollmentRequest = useRef<ReturnType<
    typeof enrollAuthenticator
  > | null>(null);

  useEffect(() => {
    let active = true;
    async function enroll() {
      try {
        // Reuse the request when StrictMode runs the effect again.
        enrollmentRequest.current ??= enrollAuthenticator();
        const { data, error: enrollError } =
          await enrollmentRequest.current;
        if (enrollError) throw enrollError;
        if (active) {
          setFactorId(data.id);
          setQR(data.totp.qr_code);
        }
      } catch (cause) {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to set up two-factor authentication."
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void enroll();
    return () => {
      active = false;
    };
  }, []);

  async function enableMFA() {
    if (!factorId || !verifyCode || verifying || cancelling)
      return;
    setVerifying(true);
    setError("");
    try {
      const challenge = await supabase.auth.mfa.challenge({
        factorId
      });
      if (challenge.error) throw challenge.error;
      const verify = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.data.id,
        code: verifyCode
      });
      if (verify.error) throw verify.error;
      onEnrolled();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to enable two-factor authentication."
      );
    } finally {
      setVerifying(false);
    }
  }

  async function cancelMFA() {
    if (verifying || cancelling) return;
    if (!factorId) {
      onCancelled();
      return;
    }
    setCancelling(true);
    setError("");
    try {
      const { error: unenrollError } =
        await supabase.auth.mfa.unenroll({ factorId });
      if (unenrollError) throw unenrollError;
      onCancelled();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not cancel authenticator setup."
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="settings-mfa-enrollment">
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Generating your 2FA code…</p>
      ) : qr ? (
        <>
          <img
            src={qr}
            alt="QR code for setting up two-factor authentication"
          />
          <label htmlFor="settings-mfa-code">
            Verification code
          </label>
          <input
            id="settings-mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={verifyCode}
            onChange={(event) =>
              setVerifyCode(
                event.target.value
                  .replace(/\D/g, "")
                  .slice(0, 6)
              )
            }
          />
          <div className="settings-actions">
            <button
              type="button"
              disabled={
                verifying ||
                cancelling ||
                verifyCode.length !== 6
              }
              onClick={() => void enableMFA()}>
              {verifying ? "Enabling…" : "Enable 2FA"}
            </button>
          </div>
        </>
      ) : null}
      <button
        type="button"
        className="settings-cancel-button"
        disabled={loading || verifying || cancelling}
        onClick={() => void cancelMFA()}>
        {cancelling ? "Cancelling…" : "Cancel"}
      </button>
    </div>
  );
}

type Authenticator = { id: string; friendly_name?: string };

export default function MfaSettings() {
  const [factors, setFactors] = useState<Authenticator[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);
  const removing = useRef(false);

  useEffect(() => {
    let active = true;
    async function loadFactors() {
      setLoading(true);
      setError("");
      try {
        const { data, error } =
          await supabase.auth.mfa.listFactors();
        if (error) throw error;
        if (active)
          setFactors(
            data.totp.filter(
              (factor) => factor.status === "verified"
            )
          );
      } catch (cause) {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load your authenticators."
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadFactors();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  async function removeFactor(factorId: string) {
    if (removing.current) return;
    removing.current = true;
    setRemovingId(factorId);
    setError("");
    setNotice("");
    try {
      const { error } = await supabase.auth.mfa.unenroll({
        factorId
      });
      if (error) throw error;
      const remaining = factors.filter(
        (factor) => factor.id !== factorId
      );
      setFactors(remaining);
      setNotice(
        remaining.length
          ? "Authenticator removed. Two-factor authentication is still enabled."
          : "Two-factor authentication disabled."
      );
      setReloadKey((value) => value + 1);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not remove this authenticator. Please try again."
      );
    } finally {
      removing.current = false;
      setRemovingId(null);
    }
  }

  return (
    <section
      className="settings-card"
      aria-labelledby="2fa-heading">
      <h3 id="2fa-heading">Two-factor authentication</h3>
      {loading ? (
        <p role="status">Loading authenticators…</p>
      ) : factors.length > 0 ? (
        <>
          <p>
            Two-factor authentication is enabled. Removing the
            last authenticator disables it for your account.
          </p>
          <ul className="settings-authenticators">
            {factors.map((factor, index) => (
              <li key={factor.id}>
                <span>
                  {factor.friendly_name ||
                    `Authenticator ${index + 1}`}
                </span>
                <button
                  type="button"
                  disabled={removingId !== null}
                  aria-label={
                    factors.length > 1
                      ? `Remove ${factor.friendly_name || `authenticator ${index + 1}`}`
                      : undefined
                  }
                  onClick={() => void removeFactor(factor.id)}>
                  {removingId === factor.id
                    ? "Removing…"
                    : factors.length === 1
                      ? "Disable 2FA"
                      : "Remove authenticator"}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : !error && !enrolling ? (
        <>
          <p>Secure your account with an authenticator app.</p>
          <button
            type="button"
            onClick={() => {
              setNotice("");
              setEnrolling(true);
            }}>
            Show 2FA code
          </button>
        </>
      ) : null}
      {enrolling && (
        <EnrollMFA
          onEnrolled={() => {
            setEnrolling(false);
            setNotice("Two-factor authentication enabled.");
            setReloadKey((value) => value + 1);
          }}
          onCancelled={() => setEnrolling(false)}
        />
      )}
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button
            type="button"
            disabled={loading || removingId !== null}
            onClick={() => setReloadKey((value) => value + 1)}>
            Refresh authenticators
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
