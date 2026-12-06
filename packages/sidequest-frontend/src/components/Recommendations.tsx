import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import type { PreferenceService } from "../preferences/model";
import {
  DEFAULT_ACTIVITIES,
  recommendActivities
} from "../preferences/recommendActivities";
import { supabasePreferenceService } from "../preferences/supabasePreferenceService";
import { usePreferences } from "../preferences/usePreferences";
import SuggestedActivityCards from "./SuggestedActivityCards";
import "./Recommendations.css";

interface Props {
  preferenceService?: PreferenceService;
  activities?: typeof DEFAULT_ACTIVITIES;
}

export default function Recommendations({
  preferenceService = supabasePreferenceService,
  activities = DEFAULT_ACTIVITIES
}: Props) {
  const { session, loading: authLoading } = useAuth();
  const { loading, data, error, reload } = usePreferences(
    session?.user.id ?? "",
    preferenceService
  );
  const recommendations = data
    ? recommendActivities(activities, data.preferences).slice(0, 3)
    : [];

  if (authLoading) {
    return <p role="status">Loading your account…</p>;
  }

  if (!session) {
    return <p>Log in to see activities for your interests.</p>;
  }

  if (loading) {
    return <p role="status">Finding activities for you…</p>;
  }

  if (error || !data) {
    return (
      <div className="recommendations-notice">
        <p role="alert">
          {error ?? "Unable to load your recommendations."}
        </p>
        <button
          type="button"
          className="link-button"
          onClick={reload}>
          Try again
        </button>
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="recommendations-notice">
        <p>
          No activity suggestions for your hobbies yet. Your
          interests are saved; you can still share projects and
          explore the latest posts.
        </p>
        <Link to="/onboarding?edit" className="link-button">
          Update your interests
        </Link>
      </div>
    );
  }

  return <SuggestedActivityCards activities={recommendations} />;
}
