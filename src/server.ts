import { join } from "node:path";

const pagesDir = join(import.meta.dir, "..", "dist", "pages");
const port = Number(process.env.PORT ?? 4173);
const spaRoutes = new Set(["/", "/docs", "/pricing", "/privacy", "/security"]);

function contentType(path: string): string {
  if (path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  if (path.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function fileResponse(path: string): Promise<Response | null> {
  const file = Bun.file(path);
  if (!(await file.exists())) return null;
  return new Response(file, { headers: { "content-type": contentType(path) } });
}

const server = Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const direct = await fileResponse(join(pagesDir, pathname));
    if (direct) return direct;
    if (spaRoutes.has(url.pathname) || url.pathname.endsWith("/")) {
      const index = await fileResponse(join(pagesDir, "index.html"));
      if (index) return index;
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(`am-prayer Pages preview listening on ${server.url}`);
