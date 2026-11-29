import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import LogoutButton from "./LogoutButton";
import NotificationBell from "../components/NotificationBell";
import UnreadMessagesBadge from "../messages/UnreadMessagesBadge";

const imgActiveMarker =
  "https://www.figma.com/api/mcp/asset/bb150a0e-c82a-43ef-aba3-d0cf68c53b30.svg";
const navItems = [
  { label: "Feed", to: "/feed" },
  { label: "Community", to: "/community" },
  { label: "Search", to: "/search" },
  { label: "Messages", to: "/messages" },
  { label: "Collaborations", to: "/collaborations" },
  { label: "My Sidequests", to: "/profile#my-sidequests" },
  { label: "My Projects", to: "/profile#my-projects" },
  { label: "Settings", to: "/settings" }
];
function DashboardLayout({
  children
}: {
  children: ReactNode;
}) {
  const { hash } = useLocation();
  const isCurrent = (to: string, active: boolean) =>
    active &&
    (!to.includes("#") || to.split("#")[1] === hash.slice(1));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <Link
            className="brand-logo"
            to="/"
            aria-label="SideQuest home">
            <img
              src="/branding/sidequest-wordmark-dark.png"
              alt="SideQuest"
            />
          </Link>

          <nav
            className="nav-list"
            aria-label="Primary navigation">
            <NotificationBell />
            {navItems.map(({ label, to }) => (
              <NavLink
                key={label}
                to={to}
                aria-current={
                  to.includes("#")
                    ? hash === `#${to.split("#")[1]}`
                      ? "location"
                      : false
                    : undefined
                }
                className={({ isActive }) =>
                  `nav-item ${to === "/messages" ? "messages-link" : ""} ${isCurrent(to, isActive) ? "active" : ""}`
                }>
                {({ isActive }) => (
                  <>
                    <span>{label}</span>
                    {to === "/messages" && (
                      <UnreadMessagesBadge />
                    )}
                    {isCurrent(to, isActive) && (
                      <img
                        src={imgActiveMarker}
                        alt=""
                        className="active-marker"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <Link to="/share" className="cta-button">
            <span>Share a sidequest</span>
          </Link>

          <Link to="/profile" className="cta-button">
            <span>Profile</span>
          </Link>
          <LogoutButton />
        </div>
      </aside>

      <div className="content-stage">{children}</div>
    </div>
  );
}

export default DashboardLayout;
