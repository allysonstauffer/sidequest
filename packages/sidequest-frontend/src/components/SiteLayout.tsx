import { Outlet, useLocation } from "react-router-dom";
import SiteNavigation, { SiteFooter } from "./SiteNavigation";
import "./SiteLayout.css";

function SiteLayout() {
  const isLandingPage = useLocation().pathname === "/";

  return (
    <div className="site-shell">
      <SiteNavigation />
      {isLandingPage ? (
        <main className="site-content site-content--landing">
          <div className="landing-shell">
            <Outlet />
          </div>
        </main>
      ) : (
        <main className="site-content">
          <Outlet />
        </main>
      )}
      <SiteFooter />
    </div>
  );
}

export default SiteLayout;
