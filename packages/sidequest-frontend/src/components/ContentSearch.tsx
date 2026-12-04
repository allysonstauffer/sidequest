import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { HobbyCategory } from "../hobbies/useHobbyCategories";
import { supabase } from "../lib/supabase";
import "../pages/SearchPage.css";

type PostResult = {
  id: string;
  title: string;
  description: string;
  hobby: string | null;
  created_at: string;
};

type CommunityResult = {
  id: string;
  name: string;
  description: string;
  hobby: string | null;
  creator_id: string | null;
  created_at: string;
};

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function parsePost(value: unknown): PostResult | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.title !== "string" ||
      typeof row.created_at !== "string" ||
      (row.description !== null && typeof row.description !== "string") ||
      (row.hobby !== null && typeof row.hobby !== "string")) return null;
  return {
    id: row.id, title: row.title,
    description: (row.description as string | null) ?? "",
    hobby: row.hobby as string | null, created_at: row.created_at
  };
}

function parseCommunity(value: unknown): CommunityResult | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.name !== "string" ||
      typeof row.created_at !== "string" ||
      (row.description !== null && typeof row.description !== "string") ||
      (row.hobby !== null && typeof row.hobby !== "string") ||
      (row.creator_id !== null && typeof row.creator_id !== "string")) return null;
  return {
    id: row.id, name: row.name,
    description: (row.description as string | null) ?? "",
    hobby: row.hobby as string | null,
    creator_id: row.creator_id as string | null, created_at: row.created_at
  };
}

function mergeRows<T extends { id: string; created_at: string }>(
  groups: unknown[][],
  parse: (value: unknown) => T | null
): T[] {
  const unique = new Map<string, T>();
  for (const group of groups) {
    for (const value of group) {
      const row = parse(value);
      if (row) unique.set(row.id, row);
    }
  }
  return [...unique.values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 30);
}

export default function ContentSearch({ searchTerm, categories }: {
  searchTerm: string;
  categories: HobbyCategory[];
}) {
  const [posts, setPosts] = useState<PostResult[]>([]);
  const [communities, setCommunities] = useState<CommunityResult[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const categoryNames = useMemo(
    () => new Map(categories.map(({ id, name }) => [id, name])),
    [categories]
  );

  useEffect(() => {
    let active = true;
    async function search() {
      setStatus("loading");
      try {
        const term = searchTerm.trim();
        const hobbyTerm = term.replace(/^#/, "").toLocaleLowerCase();
        const hobbyIds = categories
          .filter(({ id, name, keywords }) =>
            [id, name, ...keywords].some((value) =>
              value.toLocaleLowerCase().includes(hobbyTerm)))
          .map(({ id }) => id);
        const pattern = `%${escapeLike(term)}%`;
        const postFields = "id,title,description,hobby,created_at";
        const communityFields = "id,name,description,hobby,creator_id:created_by,created_at";
        const postQueries = [
          supabase.from("projects").select(postFields).ilike("title", pattern)
            .order("created_at", { ascending: false }).limit(30),
          supabase.from("projects").select(postFields).ilike("description", pattern)
            .order("created_at", { ascending: false }).limit(30)
        ];
        const communityQueries = [
          supabase.from("communities").select(communityFields).ilike("name", pattern)
            .order("created_at", { ascending: false }).limit(30),
          supabase.from("communities").select(communityFields).ilike("description", pattern)
            .order("created_at", { ascending: false }).limit(30)
        ];
        if (hobbyIds.length) {
          postQueries.push(supabase.from("projects").select(postFields)
            .in("hobby", hobbyIds).order("created_at", { ascending: false }).limit(30));
          communityQueries.push(supabase.from("communities").select(communityFields)
            .in("hobby", hobbyIds).order("created_at", { ascending: false }).limit(30));
        }
        const [postResults, communityResults] = await Promise.all([
          Promise.all(postQueries), Promise.all(communityQueries)
        ]);
        if ([...postResults, ...communityResults].some(({ error }) => error)) {
          throw new Error("Search failed");
        }
        if (!active) return;
        setPosts(mergeRows(postResults.map(({ data }) => data ?? []), parsePost));
        setCommunities(mergeRows(communityResults.map(({ data }) => data ?? []), parseCommunity));
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    }
    void search();
    return () => { active = false; };
  }, [searchTerm, categories, attempt]);

  return (
    <div className="content-search-results">
      <section aria-labelledby="post-search-heading">
        <h2 id="post-search-heading">Posts</h2>
        {status === "loading" && <p role="status">Searching posts…</p>}
        {status === "error" && <div role="alert">
          <p>Could not search posts. Please try again.</p>
          <button type="button" className="secondary-button" onClick={() =>
            setAttempt((current) => current + 1)}>Try again</button>
        </div>}
        {status === "ready" && (posts.length ? (
          <ul className="content-search-list" aria-label="Post search results">
            {posts.map((post) => <li key={post.id}>
              <Link className="content-search-card" to={`/projects/${encodeURIComponent(post.id)}`}>
                {post.hobby && <span className="content-search-hobby">{categoryNames.get(post.hobby) ?? post.hobby}</span>}
                <strong>{post.title}</strong>
                {post.description && <span>{post.description}</span>}
              </Link>
            </li>)}
          </ul>
        ) : <p>No posts found.</p>)}
      </section>
      <section aria-labelledby="community-search-heading">
        <h2 id="community-search-heading">Community</h2>
        {status === "loading" && <p role="status">Searching communities…</p>}
        {status === "error" && <p role="alert">Could not search communities.</p>}
        {status === "ready" && (communities.length ? (
          <ul className="content-search-list" aria-label="Community search results">
            {communities.map((community) => <li className="content-search-card" key={community.id}>
              {community.hobby && <span className="content-search-hobby">{categoryNames.get(community.hobby) ?? community.hobby}</span>}
              <strong><Link to={`/community/${community.id}`}>{community.name}</Link></strong>
              {community.description && <span>{community.description}</span>}
              {community.creator_id && <Link to={`/profile/${community.creator_id}`}>View creator profile</Link>}
            </li>)}
          </ul>
        ) : <p>No communities found.</p>)}
      </section>
    </div>
  );
}
