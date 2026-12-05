import { Dices } from "lucide-react";
import { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import SuggestedActivityCards from "../components/SuggestedActivityCards";
import {
  HOBBIES,
  SKILL_LEVELS,
  type SkillLevel
} from "../preferences/model";
import { DEFAULT_ACTIVITIES } from "../preferences/recommendActivities";
import "./BrowsePage.css";

function BrowsePage() {
  const [selectedHobby, setSelectedHobby] = useState("");
  const [selectedExperience, setSelectedExperience] = useState<
    SkillLevel | ""
  >("");
  const visibleActivities = DEFAULT_ACTIVITIES.filter(
    (activity) =>
      (!selectedHobby || activity.hobby === selectedHobby) &&
      (!selectedExperience ||
        activity.difficulty === selectedExperience)
  );
  const selectedHobbyLabel = HOBBIES.find(
    ({ id }) => id === selectedHobby
  )?.label;

  function suggestRandomHobby() {
    const hobby =
      HOBBIES[Math.floor(Math.random() * HOBBIES.length)];
    if (hobby) setSelectedHobby(hobby.id);
  }

  return (
    <DashboardLayout>
      <div className="page-shell">
        <div className="page-header">
          <div>
            <p className="eyebrow">Explore</p>
            <h2>Discover next ideas</h2>
          </div>
        </div>

        <div className="browse-hobby-filter">
          <label className="browse-filter-select">
            <span>Filter by hobby</span>
            <select
              aria-label="Filter by hobby"
              value={selectedHobby}
              onChange={(event) =>
                setSelectedHobby(event.currentTarget.value)
              }>
              <option value="">All hobbies</option>
              {HOBBIES.map((hobby) => (
                <option key={hobby.id} value={hobby.id}>
                  {hobby.label}
                </option>
              ))}
            </select>
          </label>
          <label className="browse-filter-select">
            <span>Filter by experience level</span>
            <select
              aria-label="Filter by experience level"
              value={selectedExperience}
              onChange={(event) => {
                const level = SKILL_LEVELS.find(
                  (option) =>
                    option === event.currentTarget.value
                );
                setSelectedExperience(level ?? "");
              }}>
              <option value="">All experience levels</option>
              {SKILL_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="browse-random-button"
            onClick={suggestRandomHobby}>
            <Dices aria-hidden="true" size={18} />
            Surprise me
          </button>
          <p className="browse-activity-count" role="status">
            {`Showing ${visibleActivities.length} ${
              visibleActivities.length === 1 ? "idea" : "ideas"
            }${
              selectedHobbyLabel
                ? ` for ${selectedHobbyLabel}`
                : ` across ${HOBBIES.length} hobbies`
            }${
              selectedExperience
                ? ` at ${selectedExperience} level`
                : ""
            }.`}
          </p>
        </div>

        {visibleActivities.length > 0 ? (
          <SuggestedActivityCards
            activities={visibleActivities}
          />
        ) : (
          <p className="empty-state" role="status">
            There are no activity ideas for this hobby yet.
          </p>
        )}
      </div>
    </DashboardLayout>
  );
}

export default BrowsePage;
