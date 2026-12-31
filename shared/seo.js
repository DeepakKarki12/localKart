export const origin = "https://www.thehometownkart.in";
export const pages = new Map([
  [
    "/",
    [
      "Local shops, barber bookings and classes",
      "Shop from neighborhood stores, book a barber or explore local classes on TheHometownKart. Choose pickup or home delivery where available.",
    ],
  ],
  [
    "/shops",
    [
      "Neighborhood shops",
      "Browse local stores, explore their products and order for pickup or delivery where available.",
    ],
  ],
  [
    "/barbers",
    [
      "Local barbers and bookings",
      "Find neighborhood barbers, check booking options and request a home visit from participating shops.",
    ],
  ],
  [
    "/classes",
    [
      "Local classes and sessions",
      "Explore classes from local providers and browse available sessions before booking.",
    ],
  ],
  [
    "/about",
    [
      "About TheHometownKart",
      "Learn how TheHometownKart connects customers with neighborhood shops for local shopping and pickup.",
    ],
  ],
  [
    "/support",
    [
      "Order help and support",
      "Find help with order status, contacting a shopkeeper and getting support from TheHometownKart.",
    ],
  ],
  [
    "/privacy",
    [
      "Privacy information",
      "Read how TheHometownKart handles account, order and booking information.",
    ],
  ],
  [
    "/terms",
    [
      "Ordering terms",
      "Read about store confirmation, payments, collection and cancellation for local orders.",
    ],
  ],
]);

export function metadata(path, shop) {
  const location =
    shop && [shop.neighborhood, shop.city].filter(Boolean).join(", ");
  const entry = shop
    ? [
        [shop.name, location].filter(Boolean).join(" in "),
        shop.description ||
          `Explore ${shop.name}${location ? " in " + location : ""} on TheHometownKart.`,
      ]
    : pages.get(path);
  const [heading, description] = entry || [
    "TheHometownKart",
    "Your neighborhood stores online.",
  ];
  const title = heading.includes("TheHometownKart")
    ? heading
    : heading + " | TheHometownKart";
  const tags = {
    description,
    robots: entry ? "index,follow" : "noindex,follow",
    "og:title": title,
    "og:description": description,
    "og:type": "website",
    "og:site_name": "TheHometownKart",
    "og:image": origin + "/neighborhood.webp",
    "twitter:card": "summary_large_image",
  };
  const canonical = entry ? origin + path : "";
  if (canonical) tags["og:url"] = canonical;
  return { heading, title, description, tags, canonical };
}

export function structuredData(path, shop) {
  if (shop) {
    return {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: shop.name,
      url: origin + path,
      ...(shop.address && {
        address: {
          "@type": "PostalAddress",
          streetAddress: shop.address,
          addressLocality: shop.city,
          postalCode: shop.pinCode,
        },
      }),
    };
  }
  if (path === "/")
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "TheHometownKart",
      url: origin + "/",
    };
  return null;
}

export function escapeMarkup(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

export function renderPage(template, path, shop, body) {
  const { heading, title, description, tags, canonical } = metadata(path, shop);
  const head = Object.entries(tags)
    .map(
      ([key, value]) =>
        `<meta ${key.startsWith("og:") ? "property" : "name"}="${key}" content="${escapeMarkup(value)}">`,
    )
    .join("\n");
  const links = ["/shops", "/barbers", "/classes"]
    .map((url) => `<a href="${url}">${pages.get(url)[0]}</a>`)
    .join(" &middot; ");
  const schema = structuredData(path, shop);
  const markup =
    `<title>${escapeMarkup(title)}</title>\n${head}` +
    (canonical
      ? `\n<link rel="canonical" href="${escapeMarkup(canonical)}">`
      : "") +
    (schema
      ? `\n<script id="site-schema" type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>`
      : "");
  return template
    .replace("<!--seo-head-->", () => markup)
    .replace(
      "<!--seo-body-->",
      () =>
        body ??
        (canonical
          ? `<main class="initial-page container"><a class="brand" href="/"><img src="/icon.svg" width="40" height="40" alt=""><span>TheHometown<strong>Kart</strong></span></a><h1>${escapeMarkup(heading)}</h1><p>${escapeMarkup(description)}</p><nav>${links}</nav></main>`
          : ""),
    );
}
