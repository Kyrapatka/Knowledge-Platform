import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
const dir = path.resolve("web/dist");
const html = await fs.readFile(path.join(dir, "index.html"), "utf8");
const hash = (b) => createHash("sha256").update(b).digest("hex");
const records = [];
const origin = new URL(process.argv[2] || "http://127.0.0.1:8088").origin;
const urls = new Set([
  ...[...html.matchAll(/(?:src|href)="(\/assets\/[^"?]+\.(?:js|css))"/g)].map(
    (match) => match[1],
  ),
  ...(await fs.readdir(path.join(dir, "assets")))
    .filter((name) => /\.(?:js|css)$/.test(name))
    .map((name) => `/assets/${name}`),
]);
for (const url of urls) {
  const response = await fetch(origin + url, {
    headers: { "Cache-Control": "no-cache" },
  });
  const served = hash(Buffer.from(await response.arrayBuffer()));
  const built = hash(await fs.readFile(path.join(dir, url)));
  records.push({
    url,
    status: response.status,
    built,
    served,
    match: response.ok && built === served,
  });
}
if (!records.length || records.some((r) => !r.match))
  throw Error("Go-served asset verification failed");
await fs.writeFile(
  "docs/atlas-migration/fidelity/served-assets.json",
  JSON.stringify({ origin, records }, null, 2),
);
console.log(
  `PASS: ${records.length} Go-served JS/CSS hashes equal current build`,
);
