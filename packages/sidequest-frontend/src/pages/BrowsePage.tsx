import DashboardLayout from "../components/DashboardLayout";
import SuggestedActivityCards from "../components/SuggestedActivityCards";
import { DEFAULT_ACTIVITIES } from "../preferences/recommendActivities";

function BrowsePage() {
  return (
    <DashboardLayout>
      <div className="page-shell">
        <div className="page-header">
          <div>
            <p className="eyebrow">Explore</p>
            <h2>Suggested activities</h2>
          </div>
        </div>

        <SuggestedActivityCards activities={DEFAULT_ACTIVITIES} />
      </div>
    </DashboardLayout>
  );
}

export default BrowsePage;