import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { pages, renderPage } from "../shared/seo.js";

const dist = new URL("../client/dist/", import.meta.url);
const index = await readFile(new URL("index.html", dist), "utf8");
const assets = await readdir(new URL("assets/", dist));
const font = assets.find((name) =>
  name.startsWith("dm-sans-latin-wght-normal-"),
);
// Let the browser discover the render-blocking styles and primary font before JS.
const styles = index.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
const preload = font
  ? `<link rel="preload" as="font" type="font/woff2" href="/assets/${font}" crossorigin>`
  : "";
const template = index
  .replace(/<link rel="stylesheet"[^>]*>/g, "")
  .replace(
    "<!--seo-head-->",
    [...styles, preload, "<!--seo-head-->"].join("\n"),
  );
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
