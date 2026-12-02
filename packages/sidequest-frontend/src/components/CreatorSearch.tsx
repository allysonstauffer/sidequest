import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { storedImageUrl } from "../lib/storedImageUrl";
import "../pages/SearchPage.css";

type UserResult = {
  user_id: string;
  username: string;
  bio: string;
  avatar_url: string | null;
};

function parseUser(value: unknown): UserResult | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.user_id !== "string" ||
    typeof row.username !== "string" ||
    typeof row.bio !== "string" ||
    (row.avatar_url !== null && typeof row.avatar_url !== "string")
  ) return null;
  return {
    user_id: row.user_id,
    username: row.username,
    bio: row.bio,
    avatar_url: storedImageUrl(row.avatar_url, "creator-avatars", row.user_id)
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function CreatorSearch({ searchTerm }: { searchTerm: string }) {
  const [results, setResults] = useState<UserResult[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    searchTerm ? "loading" : "idle"
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!searchTerm) return;
    let active = true;
    async function search() {
      try {
        const { data, error } = await supabase
          .from("creator_profiles")
          .select("user_id,username,bio,avatar_url")
          .ilike("username", `%${escapeLike(searchTerm)}%`)
          .order("username", { ascending: true })
          .limit(30);
        if (error) throw error;
        if (!active) return;
        setResults(
          (data ?? [])
            .map(parseUser)
            .filter((user): user is UserResult => user !== null)
        );
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    }
    void search();
    return () => { active = false; };
  }, [searchTerm, attempt]);

  return (
      <section className="creator-search" aria-labelledby="creator-search-heading">
        <h2 id="creator-search-heading">Creators</h2>
        {status === "idle" && <p className="user-search-message">Search by username to find a creator.</p>}
        {status === "loading" && <p className="user-search-message" role="status">Searching users…</p>}
        {status === "error" && (
          <div className="user-search-message" role="alert">
            <p>Could not search users. Please try again.</p>
            <button type="button" className="secondary-button" onClick={() => {
              setStatus("loading");
              setAttempt((current) => current + 1);
            }}>Try again</button>
          </div>
        )}
        {status === "ready" && (
          <div aria-label="User search results">
            {results.length === 0 ? (
              <p className="user-search-message">No users found.</p>
            ) : (
              <ul className="user-search-results">
                {results.map((user) => (
                  <li key={user.user_id}>
                    <Link to={`/profile/${user.user_id}`} className="user-search-card">
                      {user.avatar_url ? (
                        <img src={user.avatar_url} alt="" loading="lazy" />
                      ) : (
                        <span className="user-search-avatar" aria-hidden="true">
                          {user.username.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="user-search-copy">
                        <strong>@{user.username}</strong>
                        <span>{user.bio || "View creator profile"}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
  );
}

export default CreatorSearch;
