import { useEffect } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { useData } from "./MarketUI";
import { metadata, origin, structuredData } from "../../../shared/seo.js";

export function PageMetadata() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, "") || "/";
  const slug = useMatch("/shop/:slug")?.params.slug;
  const { data, isPending } = useData(
    ["shop", slug],
    "/shops/" + encodeURIComponent(slug || ""),
    { enabled: !!slug },
  );
  useEffect(() => {
    const existing = document.querySelector('link[rel="canonical"]');
    if (slug && isPending && existing?.href === origin + path) return;
    const { title, tags, canonical } = metadata(path, slug && data?.shop);
    document.title = title;
    for (const [key, value] of Object.entries(tags)) {
      const attr = key.startsWith("og:") ? "property" : "name";
      const tag =
        document.querySelector(`meta[${attr}="${key}"]`) ||
        document.createElement("meta");
      tag.setAttribute(attr, key);
      tag.content = value;
      if (!tag.isConnected) document.head.append(tag);
    }
    if (canonical) {
      const link = existing || document.createElement("link");
      link.rel = "canonical";
      link.href = canonical;
      if (!link.isConnected) document.head.append(link);
    } else {
      existing?.remove();
      document.querySelector('meta[property="og:url"]')?.remove();
    }
    const schema = structuredData(path, slug && data?.shop);
    const previous = document.getElementById("site-schema");
    if (schema) {
      const script = previous || document.createElement("script");
      script.id = "site-schema";
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(schema).replaceAll("<", "\\u003c");
      if (!previous) document.head.append(script);
    } else previous?.remove();
  }, [path, slug, data, isPending]);
  return null;
}
