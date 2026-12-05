import { Dices } from "lucide-react";
import { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import SuggestedActivityCards from "../components/SuggestedActivityCards";
import { HOBBIES } from "../preferences/model";
import { DEFAULT_ACTIVITIES } from "../preferences/recommendActivities";
import "./BrowsePage.css";

function BrowsePage() {
  const [selectedHobby, setSelectedHobby] = useState("");
  const visibleActivities = selectedHobby
    ? DEFAULT_ACTIVITIES.filter(
        (activity) => activity.hobby === selectedHobby
      )
    : DEFAULT_ACTIVITIES;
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
          <label className="browse-hobby-select">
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
          <button
            type="button"
            className="browse-random-button"
            onClick={suggestRandomHobby}>
            <Dices aria-hidden="true" size={18} />
            Surprise me
          </button>
          <p className="browse-activity-count" role="status">
            {selectedHobbyLabel
              ? `Showing ${visibleActivities.length} ${
                  visibleActivities.length === 1
                    ? "idea"
                    : "ideas"
                } for ${selectedHobbyLabel}.`
              : `Showing all ${visibleActivities.length} ideas across ${HOBBIES.length} hobbies.`}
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
