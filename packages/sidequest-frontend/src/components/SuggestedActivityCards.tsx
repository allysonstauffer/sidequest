import { MoreHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { HOBBIES } from "../preferences/model";
import type { Activity } from "../preferences/recommendActivities";
import { useHobbyCategories } from "../hobbies/useHobbyCategories";
import { useCardPalette } from "./useCardPalette";

export default function SuggestedActivityCards({
  activities
}: {
  activities: readonly Activity[];
}) {
  const { categories } = useHobbyCategories();
  const paletteRef = useCardPalette(activities.map(({ id }) => id));

  return (
    <ul
      className="recommendations-list"
      ref={paletteRef}
      aria-label="Suggested activities">
      {activities.map((activity) => {
        const hobbyLabel =
          categories.find((hobby) => hobby.id === activity.hobby)
            ?.name ??
          HOBBIES.find((hobby) => hobby.id === activity.hobby)
            ?.label ??
          activity.hobby;

        return (
          <li
            key={activity.id}
            className="recommendation-card colorful-card">
            <div className="recommendation-card-heading">
              <p className="recommendation-details">
                {hobbyLabel} · {activity.difficulty}
              </p>
              <Link
                to="/share"
                state={{ suggestedActivity: activity }}
                className="recommendation-create-link"
                aria-label={`Create a SideQuest from ${activity.title}`}
                title="Create a SideQuest from this idea">
                <MoreHorizontal aria-hidden="true" size={20} />
              </Link>
            </div>
            <h2>{activity.title}</h2>
            <p>{activity.description}</p>
          </li>
        );
      })}
    </ul>
  );
}
