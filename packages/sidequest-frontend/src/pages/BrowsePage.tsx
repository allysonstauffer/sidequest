import { useAuth } from "../auth/useAuth";
import DashboardLayout from "../components/DashboardLayout";
import SidequestEvents from "../components/SidequestEvents";

function BrowsePage() {
  const { session } = useAuth();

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
            <p>Find upcoming sidequests and RSVP to join.</p>
          </div>
        </div>

        <SidequestEvents
          key={session.user.id}
          viewerId={session.user.id}
          title="Upcoming sidequests"
        />
      </main>
    </DashboardLayout>
  );
}
export default BrowsePage;
