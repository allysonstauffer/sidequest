import { Bell } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useNotifications } from "../notifications/useNotifications";
import "../notifications/Notifications.css";

export default function NotificationBell({
  onNavigate
}: {
  onNavigate?: () => void;
}) {
  const { unreadCount, error } = useNotifications();
  return (
    <NavLink
      to="/notifications"
      className={({ isActive }) =>
        `notification-bell${isActive ? " active" : ""}`
      }
      onClick={onNavigate}
      aria-label={`Notifications${error ? ", unavailable" : unreadCount ? `, ${unreadCount} unread` : ""}`}>
      <Bell size={23} aria-hidden="true" />
      <span>Notifications</span>
      {unreadCount > 0 && (
        <span className="notification-count" aria-hidden="true">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
      {error && <span aria-hidden="true">!</span>}
    </NavLink>
  );
}
