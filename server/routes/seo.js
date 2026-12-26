import { readFile } from "node:fs/promises";
import { Shop } from "../models/marketplace.js";
import { liveShopFilter } from "./shops.js";
import { escapeMarkup, origin, pages, renderPage } from "../../shared/seo.js";

export function registerSeoRoutes(app) {
  app.get("/sitemap.xml", async (_req, res) => {
    const shops = await Shop.find(liveShopFilter)
      .select("slug -_id")
      .sort({ slug: 1 })
      .lean();
    const paths = [
      ...pages.keys(),
      ...shops.map((shop) => "/shop/" + encodeURIComponent(shop.slug)),
    ];
    const urls = paths.map(
      (path) => `<url><loc>${escapeMarkup(origin + path)}</loc></url>`,
    );
    res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("\n")}</urlset>`);
  });
  app.get("/shop/:slug", async (req, res) => {
    const shop = await Shop.findOne({
      ...liveShopFilter,
      slug: req.params.slug,
    })
      .select("slug name city neighborhood description address pinCode")
      .lean();
    const template = await readFile(
      new URL("../seo-template.html", import.meta.url),
      "utf8",
    );
    res
      .status(shop ? 200 : 404)
      .type("html")
      .send(
        renderPage(
          template,
          shop ? "/shop/" + encodeURIComponent(shop.slug) : "",
          shop,
        ),
      );
  });
}
