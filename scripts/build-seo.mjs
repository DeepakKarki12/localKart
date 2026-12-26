import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pages, renderPage } from "../shared/seo.js";

const dist = new URL("../client/dist/", import.meta.url);
const template = await readFile(new URL("index.html", dist), "utf8");
await mkdir(new URL("seo/", dist), { recursive: true });
await writeFile(new URL("app.html", dist), renderPage(template, ""));
for (const path of pages.keys()) {
  const file = path === "/" ? "index.html" : "seo" + path + ".html";
  await writeFile(new URL(file, dist), renderPage(template, path));
}
// The server uses the same versioned asset URLs as the static pages.
await writeFile(
  new URL("../server/seo-template.html", import.meta.url),
  template,
);
