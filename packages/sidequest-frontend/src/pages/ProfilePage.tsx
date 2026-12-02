import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import type { PreferenceService } from "../preferences/model";
import { supabasePreferenceService } from "../preferences/supabasePreferenceService";
import { usePreferences } from "../preferences/usePreferences";
import { useHobbyCategories } from "../hobbies/useHobbyCategories";
import ProjectFeed from "../components/ProjectFeed";
import SidequestEvents from "../components/SidequestEvents";
import CreatorProfile from "../components/CreatorProfile";
import NotificationBell from "../components/NotificationBell";
interface Props {
  preferenceService?: PreferenceService;
}

function ProfilePage({
  preferenceService = supabasePreferenceService
}: Props) {
  const { session, loading: authLoading } = useAuth();
  const { categories } = useHobbyCategories();
  const { loading, data, error, reload } = usePreferences(
    session?.user.id ?? "",
    preferenceService
  );

  const { hash } = useLocation();
  useEffect(() => {
    if (
      !session ||
      loading ||
      !["#my-sidequests", "#my-projects"].includes(hash)
    )
      return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1));
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, session, loading]);

  if (authLoading) {
    return <p role="status">Loading your account…</p>;
  }

  if (!session) {
    return <p>Log in to view your profile.</p>;
  }

  return (
    <section className="site-page">
      <CreatorProfile userId={session.user.id} editable />

      <nav className="profile-quick-links" aria-label="Profile tools">
        <Link to="/settings">Account settings</Link>
        <Link to="/collaborations">Collaborations</Link>
        <Link to="/share">Share a project</Link>
        <NotificationBell />
      </nav>

      <section aria-labelledby="profile-interests-heading">
        <h2 id="profile-interests-heading">Your interests</h2>
        {loading ? (
          <p role="status">Loading your interests…</p>
        ) : error || !data ? (
          <div>
            <p role="alert">
              {error ?? "Unable to load your interests."}
            </p>
            <button
              type="button"
              className="site-button"
              onClick={reload}>
              Try again
            </button>
          </div>
        ) : (
          <>
            {data.preferences.length > 0 ? (
              <ul aria-label="Your interests and skill levels">
                {data.preferences.map((preference) => {
                  const label =
                    categories.find(
                      (hobby) => hobby.id === preference.hobby
                    )?.name ?? preference.hobby;

                  return (
                    <li key={preference.hobby}>
                      {label}: {preference.experience_level}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>You haven’t selected any interests yet.</p>
            )}

            <Link to="/onboarding?edit" className="site-text-link">
              Edit hobbies and skill levels
            </Link>
          </>
        )}
      </section>

      <section
        id="my-sidequests"
        tabIndex={-1}
        aria-label="My Sidequests">
        <p>
          Open a sidequest’s actions menu (⋯) to manage co-hosts
          and editors.
        </p>
        <SidequestEvents
          viewerId={session.user.id}
          hostId={session.user.id}
          title="My Upcoming Sidequests"
        />
      </section>

      <section
        id="my-projects"
        tabIndex={-1}
        aria-labelledby="project-feed-title">
        <p>
          Open a project’s actions menu (⋯) to manage editors.
        </p>
        <ProjectFeed
          authorId={session.user.id}
          accessToken={session.access_token}
          title="My Projects"
        />
      </section>
    </section>
  );
}

export default ProfilePage;
