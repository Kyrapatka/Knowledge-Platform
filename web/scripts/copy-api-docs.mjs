import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const assets = dirname(require.resolve("swagger-ui-dist/package.json"));
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
await mkdir(join(dist, "swagger"), { recursive: true });
await mkdir(join(dist, "assets"), { recursive: true });
for (const name of ["swagger-ui-bundle.js", "LICENSE"]) {
  await copyFile(join(assets, name), join(dist, "swagger", name));
}

// The pinned stylesheet embeds local icons. Serve their bytes as fingerprinted
// same-origin files so Swagger can use the site's image policy.
const imageExtensions = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/svg+xml": "svg",
};
const css = await readFile(join(assets, "swagger-ui.css"), "utf8");
const icons = new Map();
const stylesheet = css.replace(
  /url\(\s*(?:"(data:(?:[^"\\]|\\.)*)"|'(data:(?:[^'\\]|\\.)*)'|(data:[^)\s]+))\s*\)/g,
  (_, doubleQuoted, singleQuoted, bare) => {
    const url = (doubleQuoted ?? singleQuoted ?? bare).replace(
      /\\(["'\\])/g,
      "$1",
    );
    const separator = url.indexOf(",");
    const metadata = url.slice(5, separator);
    const [mime, encoding] = metadata.split(";");
    const extension = imageExtensions[mime];
    if (
      separator < 0 ||
      !extension ||
      !["base64", "charset=utf-8"].includes(encoding)
    ) {
      throw new Error("Unsupported embedded asset in Swagger CSS");
    }
    const payload = url.slice(separator + 1);
    const bytes =
      encoding === "base64"
        ? Buffer.from(payload, "base64")
        : Buffer.from(decodeURIComponent(payload), "utf8");
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 20);
    const name = `swagger-${hash}.${extension}`;
    icons.set(name, bytes);
    return `url("/assets/${name}")`;
  },
);
if (/url\(\s*["']?data:/i.test(stylesheet)) {
  throw new Error("Swagger CSS still contains an embedded URL");
}
await Promise.all(
  Array.from(icons, ([name, bytes]) =>
    writeFile(join(dist, "assets", name), bytes),
  ),
);
await writeFile(join(dist, "swagger", "swagger-ui.css"), stylesheet);
await copyFile(
  new URL("../../docs/openapi.yaml", import.meta.url),
  join(dist, "openapi.yaml"),
);
await writeFile(
  join(dist, "swagger", "index.html"),
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Knowledge Platform API</title><link rel="stylesheet" href="/swagger/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="/swagger/swagger-ui-bundle.js"></script><script src="/swagger/initializer.js"></script></body></html>
`,
);
await writeFile(
  join(dist, "swagger", "initializer.js"),
  `window.ui = SwaggerUIBundle({
  url: "/openapi.yaml", dom_id: "#swagger-ui", deepLinking: true,
  validatorUrl: null, persistAuthorization: false, withCredentials: true,
  presets: [SwaggerUIBundle.presets.apis], layout: "BaseLayout"
});\n`,
);
console.log("Bundled local Swagger UI and OpenAPI contract.");
