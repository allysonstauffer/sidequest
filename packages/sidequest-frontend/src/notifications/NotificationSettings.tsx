import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/useAuth";
import { supabase } from "../lib/supabase";
import {
  notificationLabels,
  type NotificationType
} from "./model";
import "./Notifications.css";

type Preference = {
  type: NotificationType;
  in_app: boolean;
  email: boolean;
};

function parsePreferences(data: unknown): Preference[] {
  if (
    !Array.isArray(data) ||
    data.length !== Object.keys(notificationLabels).length
  ) {
    throw new Error(
      "Notification preferences were incomplete. Please try again."
    );
  }
  const seen = new Set<string>();
  return data.map((row: unknown) => {
    if (
      !row ||
      typeof row !== "object" ||
      !("type" in row) ||
      typeof row.type !== "string" ||
      !Object.hasOwn(notificationLabels, row.type) ||
      !("in_app" in row) ||
      typeof row.in_app !== "boolean" ||
      !("email" in row) ||
      typeof row.email !== "boolean" ||
      seen.has(row.type)
    ) {
      throw new Error(
        "Notification preferences were invalid. Please try again."
      );
    }
    seen.add(row.type);
    return {
      type: row.type as NotificationType,
      in_app: row.in_app,
      email: row.email
    };
  });
}

export default function NotificationSettings() {
  const { session } = useAuth();
  return session ? (
    <Preferences
      key={session.user.id}
      userId={session.user.id}
    />
  ) : null;
}

function Preferences({ userId }: { userId: string }) {
  const [rows, setRows] = useState<Preference[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc(
          "get_notification_preferences"
        );
        if (error) throw error;
        const preferences = parsePreferences(data);
        if (active) setRows(preferences);
      } catch {
        if (active)
          setError(
            "Could not load notification preferences. Please try again."
          );
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  async function save() {
    if (!rows || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data: auth, error: authError } =
        await supabase.auth.getSession();
      if (authError || auth.session?.user.id !== userId)
        throw new Error("Please sign in again.");
      const { data, error } = await supabase.rpc(
        "save_notification_preferences",
        { p_preferences: rows, p_user_id: userId }
      );
      if (error || data !== true)
        throw new Error(
          "Could not save notification preferences. Please try again."
        );
      setNotice("Notification preferences saved.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not save notification preferences."
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      id="notifications"
      className="settings-card notification-settings"
      aria-labelledby="notification-settings-title">
      <h3 id="notification-settings-title">Notifications</h3>
      <p>
        Choose which new alerts appear in your inbox and which
        arrive by email.
      </p>
      {!rows && !error && (
        <p role="status">Loading notification preferences…</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!rows && error && (
        <button
          type="button"
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}>
          Try again
        </button>
      )}
      {rows && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}>
          <fieldset disabled={saving}>
            <legend>Delivery preferences</legend>
            <div className="notification-preference-table">
              {rows.map((row) => (
                <div
                  className="notification-preference"
                  key={row.type}>
                  <span>{notificationLabels[row.type]}</span>
                  {(["in_app", "email"] as const).map(
                    (channel) => (
                      <label key={channel}>
                        <input
                          type="checkbox"
                          checked={row[channel]}
                          aria-label={`${notificationLabels[row.type]}: ${channel === "in_app" ? "Inbox" : "Email"}`}
                          onChange={(event) => {
                            const checked =
                              event.target.checked;
                            setRows(
                              (current) =>
                                current?.map((item) =>
                                  item.type === row.type
                                    ? {
                                        ...item,
                                        [channel]: checked
                                      }
                                    : item
                                ) ?? null
                            );
                            setNotice("");
                          }}
                        />
                        {channel === "in_app"
                          ? "Inbox"
                          : "Email"}
                      </label>
                    )
                  )}
                </div>
              ))}
            </div>
            <button type="submit">
              {saving
                ? "Saving…"
                : "Save notification preferences"}
            </button>
          </fieldset>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
