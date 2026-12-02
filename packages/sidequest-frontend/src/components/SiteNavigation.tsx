import { useRef, useState, type KeyboardEvent } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  CircleHelp,
  Handshake,
  House,
  LayoutDashboard,
  LogIn,
  Menu,
  MessageCircle,
  PlusCircle,
  Search,
  Settings,
  UserRound,
  UsersRound,
  X
} from "lucide-react";
import { useAuth } from "../auth/useAuth";
import UnreadMessagesBadge from "../messages/UnreadMessagesBadge";
import LogoutButton from "./LogoutButton";
import NotificationBell from "./NotificationBell";
import "./SiteNavigation.css";

const navigation = [
  { to: "/", label: "Home", icon: House },
  { to: "/feed", label: "Feed", icon: LayoutDashboard },
  { to: "/community", label: "Community", icon: UsersRound },
  { to: "/search", label: "Search", icon: Search },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/info", label: "About", icon: CircleHelp }
];

const accountNavigation = [
  { to: "/profile", label: "Profile", icon: UserRound },
  { to: "/collaborations", label: "Collaborations", icon: Handshake },
  { to: "/share", label: "Share", icon: PlusCircle }
];

export default function SiteNavigation() {
  const location = useLocation();
  return <NavigationHeader key={location.key} />;
}

function NavigationHeader() {
  const { session, loading } = useAuth();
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
        {[
          ...navigation.filter(({ to }) => session || to === "/" || to === "/info"),
          ...(session ? accountNavigation : [])
        ].map(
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
            </NavLink>
          )
        )}
        {session && <NotificationBell onNavigate={() => setOpen(false)} />}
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
  return <footer className="site-footer">SideQuest</footer>;
}
