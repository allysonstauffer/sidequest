import { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import SuggestedActivityCards from "../components/SuggestedActivityCards";
import { HOBBIES } from "../preferences/model";
import { DEFAULT_ACTIVITIES } from "../preferences/recommendActivities";
import "./BrowsePage.css";

const HOBBIES_PER_PAGE = 30;

function BrowsePage() {
  const [selectedHobbies, setSelectedHobbies] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [hobbyPage, setHobbyPage] = useState(0);
  const pageCount = Math.ceil(
    HOBBIES.length / HOBBIES_PER_PAGE
  );
  const visibleHobbies = HOBBIES.slice(
    hobbyPage * HOBBIES_PER_PAGE,
    (hobbyPage + 1) * HOBBIES_PER_PAGE
  );
  const visibleActivities =
    selectedHobbies.size === 0
      ? DEFAULT_ACTIVITIES
      : DEFAULT_ACTIVITIES.filter((activity) =>
          selectedHobbies.has(activity.hobby)
        );

  function toggleHobby(hobbyId: string) {
    setSelectedHobbies((current) => {
      const next = new Set(current);
      if (next.has(hobbyId)) {
        next.delete(hobbyId);
      } else {
        next.add(hobbyId);
      }
      return next;
    });
  }

  function clearHobbies() {
    setSelectedHobbies(new Set());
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

        <section
          className="browse-hobby-filter"
          aria-labelledby="browse-hobby-heading">
          <div className="browse-hobby-filter-heading">
            <div>
              <h3 id="browse-hobby-heading">Filter by hobby</h3>
              <p>
                Select one or more hobbies to find matching
                ideas.
              </p>
            </div>
            <button
              type="button"
              className="browse-hobby-clear"
              aria-pressed={selectedHobbies.size === 0}
              onClick={clearHobbies}>
              All hobbies
            </button>
          </div>

          <div
            className="browse-hobby-list"
            role="group"
            aria-label="Hobby filters">
            {visibleHobbies.map((hobby) => (
              <button
                key={hobby.id}
                type="button"
                className="browse-hobby-button"
                aria-pressed={selectedHobbies.has(hobby.id)}
                onClick={() => toggleHobby(hobby.id)}>
                {hobby.label}
              </button>
            ))}
          </div>

          <nav
            className="browse-hobby-pagination"
            aria-label="Hobby filter pages">
            <button
              type="button"
              className="browse-page-button"
              aria-label="Previous hobby page"
              disabled={hobbyPage === 0}
              onClick={() => setHobbyPage((page) => page - 1)}>
              Previous
            </button>
            {Array.from({ length: pageCount }, (_, index) => (
              <button
                key={index}
                type="button"
                className="browse-page-button"
                aria-label={`Page ${index + 1}`}
                aria-current={
                  hobbyPage === index ? "page" : undefined
                }
                onClick={() => setHobbyPage(index)}>
                {index + 1}
              </button>
            ))}
            <button
              type="button"
              className="browse-page-button"
              aria-label="Next hobby page"
              disabled={hobbyPage >= pageCount - 1}
              onClick={() => setHobbyPage((page) => page + 1)}>
              Next
            </button>
          </nav>

          <p className="browse-hobby-count" role="status">
            Showing {hobbyPage * HOBBIES_PER_PAGE + 1}–
            {Math.min(
              (hobbyPage + 1) * HOBBIES_PER_PAGE,
              HOBBIES.length
            )}{" "}
            of {HOBBIES.length} hobbies
            {selectedHobbies.size > 0
              ? ` · ${selectedHobbies.size} selected`
              : ""}
          </p>
        </section>

        {visibleActivities.length > 0 ? (
          <SuggestedActivityCards
            activities={visibleActivities}
          />
        ) : (
          <p className="empty-state" role="status">
            No activity ideas are available for the selected
            hobbies yet. Choose another hobby or select All
            hobbies to see more ideas.
          </p>
        )}
      </div>
    </DashboardLayout>
  );
}

export default BrowsePage;
