import type { SupabaseClient } from "@supabase/supabase-js";
import type { SkillLevel } from "../preferences/model.ts";
import {
  PROJECT_FEED_FIELDS,
  parseFeedProject,
  type FeedProject
} from "./projectFeed.ts";

export type ForYouFeedFilters = {
  beginnerOnly?: boolean;
  collaboratorsOnly?: boolean;
  skillLevel?: SkillLevel | "";
};

export async function loadForYouFeed(
  client: Pick<SupabaseClient, "from">,
  userId: string,
  filters: ForYouFeedFilters = {}
): Promise<FeedProject[]> {
  if (!userId)
    throw new Error("Sign in to load your For You feed.");

  const { data: interests, error: interestsError } =
    await client
      .from("user_hobbies")
      .select("hobby")
      .eq("user_id", userId);
  if (interestsError) throw new Error(interestsError.message);

  const hobbies = [
    ...new Set((interests ?? []).map((row) => row.hobby))
  ];
  if (
    hobbies.some((hobby) => typeof hobby !== "string" || !hobby)
  )
    throw new Error("Your saved interests could not be read.");
  if (!hobbies.length) return [];

  // A tagged post is relevant directly. Untagged posts in a community with a
  // matching hobby also qualify, including posts from before project tags.
  const { data: communities, error: communitiesError } =
    await client
      .from("communities")
      .select("id")
      .in("hobby", hobbies);
  if (communitiesError)
    throw new Error(communitiesError.message);
  const communityIds = (communities ?? []).map((row) => row.id);
  if (communityIds.some((id) => typeof id !== "string" || !id))
    throw new Error("Matching communities could not be read.");

  const projectQuery = () => {
    let query = client
      .from("projects")
      .select(
        `${PROJECT_FEED_FIELDS},community_id,community:communities!projects_community_id_fkey(id,name)`
      )
      .neq("author_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(40);
    if (filters.beginnerOnly)
      query = query.eq("beginner_friendly", true);
    if (filters.collaboratorsOnly)
      query = query.eq("looking_for_collaborators", true);
    if (filters.skillLevel)
      query = query.eq("skill_level", filters.skillLevel);
    return query;
  };

  const queries = [projectQuery().in("hobby", hobbies)];
  if (communityIds.length)
    queries.push(
      projectQuery()
        .in("community_id", communityIds)
        .is("hobby", null)
    );

  const results = await Promise.all(queries);
  const projects = new Map<string, FeedProject>();
  for (const result of results) {
    if (result.error) throw new Error(result.error.message);
    for (const row of result.data ?? []) {
      const project = parseFeedProject(row);
      if (!project)
        throw new Error("A For You feed post is malformed.");
      projects.set(project.id, project);
    }
  }

  return [...projects.values()]
    .sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) ||
        b.id.localeCompare(a.id)
    )
    .slice(0, 40);
}
