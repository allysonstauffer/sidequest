import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { storedImageUrl } from "../lib/storedImageUrl";

type Connection = {
  id: string;
  username: string | null;
  avatar: string | null;
};

const pageSize = 50;

export default function FollowConnections({
  userId,
  kind,
  onClose
}: {
  userId: string;
  kind: "followers" | "following";
  onClose: () => void;
}) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setStatus("loading");
      try {
        const { data: rows, error } = await supabase.rpc("get_profile_follow_connections", {
          p_user_id: userId,
          p_kind: kind,
          p_offset: page * pageSize
        });
        if (error) throw error;
        if (!Array.isArray(rows)) throw new Error("Invalid follow records.");
        const ids = rows.slice(0, pageSize).map((row: unknown) => {
          if (!row || typeof row !== "object" || !("connection_id" in row) || typeof row.connection_id !== "string") {
            throw new Error("Invalid follow record.");
          }
          return row.connection_id;
        });
        const profiles = new Map<string, Connection>();
        if (ids.length) {
          const { data, error: profileError } = await supabase
            .from("creator_profiles")
            .select("user_id,username,avatar_url")
            .in("user_id", ids);
          if (profileError) throw profileError;
          if (!Array.isArray(data)) throw new Error("Invalid profiles.");
          for (const profile of data) {
            if (
              !profile || typeof profile.user_id !== "string" ||
              (profile.username !== null && typeof profile.username !== "string") ||
              (profile.avatar_url !== null && typeof profile.avatar_url !== "string")
            ) throw new Error("Invalid profile.");
            profiles.set(profile.user_id, {
              id: profile.user_id,
              username: profile.username,
              avatar: storedImageUrl(profile.avatar_url, "creator-avatars", profile.user_id)
            });
          }
        }
        if (!active) return;
        const next = ids.map((id) => profiles.get(id) ?? { id, username: null, avatar: null });
        setConnections((current) => page === 0 ? next : [...current, ...next]);
        setHasMore(rows.length > pageSize);
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    }
    void load();
    return () => { active = false; };
  }, [userId, kind, page, attempt]);

  return (
    <dialog
      ref={dialogRef}
      className="creator-connections"
      id="creator-connections"
      aria-labelledby="creator-connections-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          dialogRef.current?.close();
        }
      }}
      onClose={onClose}>
      <div className="creator-connections-header">
        <h2 id="creator-connections-title">{kind === "followers" ? "Followers" : "Following"}</h2>
        <button type="button" className="site-button" autoFocus onClick={() => dialogRef.current?.close()}>Close</button>
      </div>
      {connections.length > 0 && (
        <ul>
          {connections.map(({ id, username, avatar }) => (
            <li key={id}>
              <Link to={`/profile/${id}`} onClick={onClose}>
                {avatar ? <img src={avatar} alt="" /> : (
                  <span className="creator-connection-avatar" aria-hidden="true">
                    {(username || "S").slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>{username ? `@${username}` : "SideQuest member"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {status === "loading" && <p role="status">Loading connections…</p>}
      {status === "error" && (
        <div role="alert">
          <p>Could not load connections. Please try again.</p>
          <button type="button" className="site-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
        </div>
      )}
      {status === "ready" && connections.length === 0 && (
        <p>{kind === "followers" ? "No followers yet." : "Not following anyone yet."}</p>
      )}
      {status === "ready" && hasMore && (
        <button type="button" className="site-button" onClick={() => setPage((value) => value + 1)}>Load more</button>
      )}
    </dialog>
  );
}
