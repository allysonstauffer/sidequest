import { useRef, useState, type KeyboardEvent } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  CircleHelp,
  House,
  LayoutDashboard,
  LogIn,
  Menu,
  MessageCircle,
  Settings,
  UserRound,
  UsersRound,
  X
} from "lucide-react";
import { useAuth } from "../auth/useAuth";
import UnreadMessagesBadge from "../messages/UnreadMessagesBadge";
import { useNotifications } from "../notifications/useNotifications";
import LogoutButton from "./LogoutButton";
import "./SiteNavigation.css";

const guestNavigation = [
  { to: "/", label: "Home", icon: House },
  { to: "/info", label: "About", icon: CircleHelp }
];

const accountNavigation = [
  { to: "/feed", label: "Feed", icon: LayoutDashboard },
  { to: "/community", label: "Community", icon: UsersRound },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/profile", label: "Profile", icon: UserRound },
  { to: "/settings", label: "Settings", icon: Settings }
];

export default function SiteNavigation() {
  const location = useLocation();
  return <NavigationHeader key={location.key} />;
}

function NavigationHeader() {
  const { session, loading } = useAuth();
  const { unreadCount, error: notificationError } = useNotifications();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && open) {
      setOpen(false);
      toggleRef.current?.focus();
    }
  }

  return (
    <header className="shared-header" onKeyDown={closeOnEscape}>
      <Link to="/" className="shared-brand" aria-label="SideQuest home">
        <img src="/branding/sidequest-wordmark-dark-alt.png" alt="SideQuest" />
      </Link>
      <button
        ref={toggleRef}
        className="shared-menu-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="shared-navigation"
        onClick={() => setOpen((current) => !current)}>
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        <span>{open ? "Close" : "Menu"}</span>
      </button>
      <nav
        id="shared-navigation"
        className="shared-navigation"
        data-open={open}
        aria-label="Primary navigation">
        {(session ? accountNavigation : guestNavigation).map(
          ({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/" || to === "/profile"}
              className={({ isActive }) =>
                `shared-nav-link${to === "/messages" ? " messages-link" : ""}${isActive ? " active" : ""}`
              }
              onClick={() => setOpen(false)}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
              {to === "/messages" && session && <UnreadMessagesBadge />}
              {to === "/profile" && notificationError && (
                <span className="shared-notification-count" aria-label="Notifications unavailable">!</span>
              )}
              {to === "/profile" && !notificationError && unreadCount > 0 && (
                <span className="shared-notification-count" aria-label={`${unreadCount} unread notifications`}>
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </NavLink>
          )
        )}
        {!loading && (
          session ? (
            <LogoutButton />
          ) : (
            <NavLink
              to="/login"
              className={({ isActive }) =>
                `shared-nav-link shared-login${isActive ? " active" : ""}`
              }
              onClick={() => setOpen(false)}>
              <LogIn aria-hidden="true" />
              <span>Log in</span>
            </NavLink>
          )
        )}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const { session } = useAuth();
  return (
    <footer className="site-footer">
      <Link to="/">SideQuest</Link>
      {session && <Link to="/info">About</Link>}
    </footer>
  );
}
