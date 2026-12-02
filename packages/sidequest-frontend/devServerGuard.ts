import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Plugin, ViteDevServer, PreviewServer } from "vite";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));
const privateNames = new Set([
  ".env", ".git", ".npmrc", ".ssh", ".aws", ".codex",
  ".agents", ".supabase"
]);
const privateExtensions = /\.(?:key|pem|p12|pfx)$/i;

export function isPrivateDevPath(url: string): boolean {
  let pathname = url.split(/[?#]/, 1)[0].replaceAll("\\", "/");

  try {
    for (let i = 0; i < 5; i += 1) {
      const decoded = decodeURIComponent(pathname);
      if (decoded === pathname) break;
      pathname = decoded.replaceAll("\\", "/");
    }
  } catch {
    return true;
  }

  if (pathname.startsWith("/@fs")) {
    const requestedPath = pathname.slice(4);
    const relativePath = path.relative(workspaceRoot, requestedPath);
    if (
      !requestedPath.startsWith("/") ||
      relativePath === ".." ||
      relativePath.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativePath)
    ) return true;
  }

  return pathname.split("/").some((segment) =>
    privateNames.has(segment.toLowerCase()) ||
    segment.toLowerCase().startsWith(".env.") ||
    privateExtensions.test(segment)
  );
}

function addGuard(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, response, next) => {
    if (!isPrivateDevPath(request.url ?? "")) return next();
    response.statusCode = 404;
    response.end();
  });
}

export function concealDevPaths(): Plugin {
  return {
    name: "conceal-dev-paths",
    configureServer: addGuard,
    configurePreviewServer: addGuard
  };
}
