import { useParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import DashboardLayout from "../components/DashboardLayout";
import SidequestEvents from "../components/SidequestEvents";

export default function SidequestDetailsPage() {
  const { sidequestId } = useParams();
  const { session } = useAuth();
  if (!session || !sidequestId) return null;
  return (
    <DashboardLayout>
      <main className="page-shell">
        <h1>Sidequest details</h1>
        <SidequestEvents
          key={`${session.user.id}:${sidequestId}`}
          viewerId={session.user.id}
          sidequestId={sidequestId}
          title="Sidequest"
        />
      </main>
    </DashboardLayout>
  );
}
