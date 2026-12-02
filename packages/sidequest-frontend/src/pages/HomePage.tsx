import { Link } from "react-router-dom";
import { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import Recommendations from "../components/Recommendations";
import ProjectFeed from "../components/ProjectFeed";
import SidequestEvents from "../components/SidequestEvents";
import { useAuth } from "../auth/useAuth";
import UnreadMessagesBadge from "../messages/UnreadMessagesBadge";
const imgIcon3 = "/img/plus.png";
const imgIcon4 = "/img/messages.png";
function getTimeOfDay(
  date: Date = new Date()
): "Morning" | "Afternoon" | "Evening" | "Night" {
  const hours = date.getHours();

  if (hours >= 5 && hours < 12) {
    return "Morning";
  } else if (hours >= 12 && hours < 17) {
    return "Afternoon";
  } else if (hours >= 17 && hours < 21) {
    return "Evening";
  } else {
    return "Night";
  }
}
function HomePage() {
  const { session } = useAuth();
  const [feedTab, setFeedTab] = useState<"for-you" | "following">("for-you");
  if (!session) {
    return <p role="status">Loading your feed…</p>;
  }
  return (
    <DashboardLayout>
      <main className="feed">
        <header className="feed-header">
          <div className="greeting-wrap">
            <h1>
              Good {getTimeOfDay()},{" "}
              {session.user.user_metadata.display_name != null ? (
                <span className="greeting-name">
                  {session.user.user_metadata.display_name}
                </span>
              ) : (
                "there"
              )}
              !
            </h1>

            <p>See what your community is making.</p>
          </div>

          <div
            className="header-actions"
            aria-label="Header actions">
            <Link
              to="/share"
              className="icon-button small-button"
              aria-label="Add">
              <img src={imgIcon3} alt="" />
            </Link>
            <Link
              to="/messages"
              className="icon-button small-button messages-link">
              <img src={imgIcon4} alt="Messages" />
              <UnreadMessagesBadge />
            </Link>
          </div>
        </header>

        {session ? (
          <SidequestEvents
            viewerId={session.user.id}
            title="Explore your next sidequest"
          />
        ) : null}

        <section className="discover-block">
          <div className="section-heading">
            <span>Suggested activities for you</span>
            <Link to="/browse" className="link-button">
              Browse all
            </Link>
          </div>

          <Recommendations />
        </section>

        <div className="feed-tabs" role="tablist" aria-label="Project feed">
          <button
            id="feed-tab-for-you"
            type="button"
            role="tab"
            aria-selected={feedTab === "for-you"}
            aria-controls="feed-tab-panel"
            tabIndex={feedTab === "for-you" ? 0 : -1}
            onClick={() => setFeedTab("for-you")}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                setFeedTab("following");
                document.getElementById("feed-tab-following")?.focus();
              }
            }}>
            For You
          </button>
          <button
            id="feed-tab-following"
            type="button"
            role="tab"
            aria-selected={feedTab === "following"}
            aria-controls="feed-tab-panel"
            tabIndex={feedTab === "following" ? 0 : -1}
            onClick={() => setFeedTab("following")}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                setFeedTab("for-you");
                document.getElementById("feed-tab-for-you")?.focus();
              }
            }}>
            Following
          </button>
        </div>
        <div
          id="feed-tab-panel"
          role="tabpanel"
          aria-labelledby={`feed-tab-${feedTab}`}>
          <ProjectFeed
            key={feedTab}
            forYouId={feedTab === "for-you" ? session.user.id : undefined}
            followedById={feedTab === "following" ? session.user.id : undefined}
            title={feedTab === "for-you" ? "For You" : "Following feed"}
          />
        </div>
      </main>
    </DashboardLayout>
  );
}
export default HomePage;
