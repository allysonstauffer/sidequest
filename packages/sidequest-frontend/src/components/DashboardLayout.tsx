import type { ReactNode } from "react";
import SiteNavigation, { SiteFooter } from "./SiteNavigation";
import "./SiteLayout.css";

function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="site-shell">
      <SiteNavigation />
      <div className="app-shell">
        <div className="content-stage">{children}</div>
      </div>
      <SiteFooter />
    </div>
  );
}

export default DashboardLayout;
