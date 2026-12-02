import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType } from "react";
import type { Session } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

test("shared navigation and return paths work across layouts", async () => {
  const server = await createServer({
    configFile: false,
    envDir: false,
    plugins: [react()],
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://example.supabase.co"),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify("test-key")
    },
    server: { middlewareMode: true }
  });

  try {
    const { default: SiteLayout } = await server.ssrLoadModule(
      "/src/components/SiteLayout.tsx"
    );
    const { default: DashboardLayout } = await server.ssrLoadModule(
      "/src/components/DashboardLayout.tsx"
    );
    const { default: InfoPage } = await server.ssrLoadModule(
      "/src/pages/InfoPage.tsx"
    );
    const { default: ProfilePage } = await server.ssrLoadModule(
      "/src/pages/ProfilePage.tsx"
    );
    const { AuthContext } = await server.ssrLoadModule("/src/auth/useAuth.ts");
    const { getReturnPath } = await server.ssrLoadModule("/src/auth/returnPath.ts");

    function render(component: ComponentType, path: string, session: Partial<Session> | null = null) {
      return renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            AuthContext.Provider,
            { value: { session, loading: false, mfaStatus: "satisfied" } },
            createElement(component)
          )
        )
      );
    }

    function links(markup: string) {
      return [...markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(
        ([, attributes, content]) => ({
          href: attributes.match(/href="([^"]+)"/)?.[1],
          active: attributes.includes('aria-current="page"'),
          className: attributes.match(/class="([^"]*)"/)?.[1] ?? "",
          text: content.replace(/<[^>]*>/g, "").trim()
        })
      );
    }

    const guestLinks = ["/", "/info", "/login"];
    const signedInLinks = ["/feed", "/community", "/messages", "/profile", "/settings"];
    for (const session of [null, {}]) {
      for (const path of ["/", "/info", "/login", "/feed", "/community", "/messages", "/profile", "/settings"]) {
        const layouts = [SiteLayout, DashboardLayout].map((layout) => {
          const markup = render(layout, path, session);
          assert.equal((markup.match(/aria-label="Primary navigation"/g) ?? []).length, 1);
          assert.equal(/<footer[^>]*>[\s\S]*href="\/info"/.test(markup), Boolean(session));
          assert.equal(markup.includes(">Log out</button>"), Boolean(session));
          return links(markup).filter((link) =>
            link.className.includes("shared-nav-link")
          );
        });
        assert.deepEqual(layouts[0], layouts[1]);
        const nav = layouts[0];
        const expectedLinks = session ? signedInLinks : guestLinks;
        assert.deepEqual(nav.map((link) => link.href), expectedLinks);
        for (const href of expectedLinks) {
          const link = nav.find((item) => item.href === href);
          assert.ok(link, `${href} exists on ${path}`);
          assert.equal(link.active, href === path, `${href} active state on ${path}`);
        }
        assert.equal(nav.some((item) => item.href === "/profile"), Boolean(session));
      }
    }

    for (const [session, expectedHref] of [[null, "/login"], [{}, "/feed"]] as const) {
      const actions = links(render(InfoPage, "/info", session));
      assert.equal(actions.filter((link) => link.href === expectedHref).length, 2);
      assert.ok(actions.some((link) => link.href === "/"));
    }

    const profileLinks = links(render(ProfilePage, "/profile", {
      user: {
        id: "user-1",
        aud: "authenticated",
        created_at: "2020-01-01",
        app_metadata: {},
        user_metadata: {}
      },
      access_token: "test"
    }));
    for (const href of ["/collaborations", "/settings", "/share", "/notifications"]) {
      assert.ok(profileLinks.some((link) => link.href === href), `${href} is accessible from profile`);
    }

    assert.equal(getReturnPath({ from: "/projects/123?tab=comments#latest" }), "/projects/123?tab=comments#latest");
    for (const from of ["//example.com", "/\\example.com", "/login", "/LOGIN", "/a/../login", "/login?next=/feed", "https://example.com", "/feed\n"]) {
      assert.equal(getReturnPath({ from }), "/feed");
    }
    assert.equal(getReturnPath(null), "/feed");
  } finally {
    await server.close();
  }
});
