import { Dices } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../auth/useAuth";
import SidequestEvents from "../components/SidequestEvents";
import DashboardLayout from "../components/DashboardLayout";
import SuggestedActivityCards from "../components/SuggestedActivityCards";
import {
  HOBBIES,
  SKILL_LEVELS,
  type SkillLevel
} from "../preferences/model";
import { DEFAULT_ACTIVITIES } from "../preferences/recommendActivities";
import "./BrowsePage.css";

const ACTIVITIES_PER_PAGE = 60;

function BrowsePage() {
  const { session } = useAuth();
  const [selectedHobby, setSelectedHobby] = useState("");
  const [selectedExperience, setSelectedExperience] = useState<
    SkillLevel | ""
  >("");
  const [currentPage, setCurrentPage] = useState(1);
  const filteredActivities = DEFAULT_ACTIVITIES.filter(
    (activity) =>
      (!selectedHobby || activity.hobby === selectedHobby) &&
      (!selectedExperience ||
        activity.difficulty === selectedExperience)
  );
  const pageCount = Math.ceil(
    filteredActivities.length / ACTIVITIES_PER_PAGE
  );
  const firstActivityIndex =
    (currentPage - 1) * ACTIVITIES_PER_PAGE;
  const pageActivities = filteredActivities.slice(
    firstActivityIndex,
    firstActivityIndex + ACTIVITIES_PER_PAGE
  );
  const firstVisibleNumber =
    filteredActivities.length === 0
      ? 0
      : firstActivityIndex + 1;
  const lastVisibleNumber = Math.min(
    firstActivityIndex + ACTIVITIES_PER_PAGE,
    filteredActivities.length
  );
  const selectedHobbyLabel = HOBBIES.find(
    ({ id }) => id === selectedHobby
  )?.label;

  function suggestRandomHobby() {
    const hobby =
      HOBBIES[Math.floor(Math.random() * HOBBIES.length)];
    if (hobby) {
      setCurrentPage(1);
      setSelectedHobby(hobby.id);
    }
  }

  if (!session) {
    return <p role="status">Loading activities…</p>;
  }

  return (
    <DashboardLayout>
      <main className="page-shell">
        <div className="page-header">
          <div>
            <p className="eyebrow">Explore</p>
            <h1>Browse activities</h1>
            <p>
              Find upcoming sidequests and discover ideas for
              your next one.
            </p>
          </div>
        </div>

        <SidequestEvents
          key={session.user.id}
          viewerId={session.user.id}
          title="Upcoming sidequests"
        />

        <h2>Discover next ideas</h2>
        <div className="browse-hobby-filter">
          <label className="browse-filter-select">
            <span>Filter by hobby</span>
            <select
              aria-label="Filter by hobby"
              value={selectedHobby}
              onChange={(event) => {
                setCurrentPage(1);
                setSelectedHobby(event.currentTarget.value);
              }}>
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
                setCurrentPage(1);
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
            {`Showing ${
              filteredActivities.length === 0
                ? "0 ideas"
                : `${firstVisibleNumber}-${lastVisibleNumber} of ${filteredActivities.length} ${
                    filteredActivities.length === 1
                      ? "idea"
                      : "ideas"
                  }`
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

        {filteredActivities.length > 0 ? (
          <>
            <SuggestedActivityCards
              activities={pageActivities}
            />
            {pageCount > 1 && (
              <nav
                className="browse-pagination"
                aria-label="Suggested activity pages">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage === 1}
                  onClick={() =>
                    setCurrentPage(currentPage - 1)
                  }>
                  Previous
                </button>
                {Array.from(
                  { length: pageCount },
                  (_, index) => {
                    const page = index + 1;
                    return (
                      <button
                        key={page}
                        type="button"
                        aria-label={`Page ${page}`}
                        aria-current={
                          currentPage === page
                            ? "page"
                            : undefined
                        }
                        onClick={() => setCurrentPage(page)}>
                        {page}
                      </button>
                    );
                  }
                )}
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage === pageCount}
                  onClick={() =>
                    setCurrentPage(currentPage + 1)
                  }>
                  Next
                </button>
              </nav>
            )}
          </>
        ) : (
          <p className="empty-state" role="status">
            There are no activity ideas for this hobby yet.
          </p>
        )}
      </main>
    </DashboardLayout>
  );
}

export default BrowsePage;
