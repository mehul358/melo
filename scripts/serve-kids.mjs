// Node 22+: node --env-file-if-exists=.env scripts/serve-kids.mjs
// Serve the same allowlisted output as production, never the repository root.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import santa from "../netlify/kids-functions/santa.mjs";
import status from "../netlify/kids-functions/santa-status.mjs";
import lock from "../netlify/kids-functions/santa-lock.mjs";
import session from "../netlify/kids-functions/santa-session.mjs";
import { buildKids, KIDS_PUBLIC } from "./build-kids.mjs";

export function publicPath(pathname, root = KIDS_PUBLIC) {
  const decoded = decodeURIComponent(pathname);
  if (decoded.split("/").some(part => part.startsWith(".") || part.includes("\\"))) return null;
  const path = resolve(root, "." + decoded + (decoded.endsWith("/") ? "index.html" : ""));
  return path.startsWith(root + sep) ? path : null;
}
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".mp4": "video/mp4" };
export function kidsServer() {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost:8888");
      if (["/api/santa", "/api/santa-session", "/api/santa-status", "/api/santa-lock"].includes(url.pathname)) {
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 8000) { res.writeHead(413).end(); return; }
          chunks.push(chunk);
        }
        const controller = new AbortController();
        res.on("close", () => controller.abort());
        const handler = ({ "/api/santa": santa, "/api/santa-session": session, "/api/santa-status": status, "/api/santa-lock": lock })[url.pathname];
        const response = await handler(new Request(url, {
          method: req.method, headers: req.headers, signal: controller.signal,
          ...(["GET", "HEAD"].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
        }), { ip: req.socket.remoteAddress, localDevelopment: true });
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
        return;
      }
      const path = publicPath(url.pathname);
      if (!path) { res.writeHead(404).end(); return; }
      const file = await readFile(path);
      res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(file);
    } catch { res.writeHead(404).end("Not found"); }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await buildKids();
    kidsServer().on("error", () => { console.error("Local server could not start."); process.exitCode = 1; })
      .listen(8888, "127.0.0.1", () => console.log("Melo Kids: http://localhost:8888/santa/"));
  } catch { console.error("Public asset validation failed; local server was not started."); process.exitCode = 1; }
}
