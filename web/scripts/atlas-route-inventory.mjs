import fs from "node:fs/promises";
import SwaggerParser from "@apidevtools/swagger-parser";

const log = await fs.readFile(
  "tmp/fidelity-go-integration-final-1.log",
  "utf8",
);
if (!/--- PASS: TestOpenAPICoversRegisteredRoutes\b/.test(log))
  throw Error("Real Gin/OpenAPI integration proof is required");
const spec = await SwaggerParser.validate("docs/openapi.yaml");
const methods = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
  "trace",
]);
const routes = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.keys(item)
    .filter((m) => methods.has(m))
    .map((m) => ({ method: m.toUpperCase(), path })),
);
const file = "docs/atlas-migration/http-routes.json";
const old = JSON.parse(await fs.readFile(file, "utf8"));
const historical =
  "docs/atlas-migration/fidelity/qa/http-routes-checkpoint.json";
try {
  await fs.access(historical);
} catch {
  await fs.writeFile(historical, JSON.stringify(old, null, 2) + "\n");
}
const normalize = (r) =>
  `${r.method} ${r.path.replace(/:([A-Za-z][A-Za-z0-9_]*)/g, "{$1}")}`;
const prior = new Set(old.routes.map(normalize)),
  next = new Set(routes.map(normalize));
const comparison = {
  addedToInventory: [...next].filter((r) => !prior.has(r)),
  removedFromInventory: [...prior].filter((r) => !next.has(r)),
};
await fs.writeFile(
  file,
  JSON.stringify(
    {
      source:
        "OpenAPI method/path pairs matched to actual Gin Routes() by the executed TestOpenAPICoversRegisteredRoutes in isolated Go/PostgreSQL integration; no API code changed.",
      pathSyntax:
        "OpenAPI parameter names; the executed Go test normalizes Gin parameters before two-way comparison.",
      proof: "tmp/fidelity-go-integration-final-1.log",
      routes,
      historical: "fidelity/qa/http-routes-checkpoint.json",
      comparison,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify({ routes: routes.length, ...comparison }));
