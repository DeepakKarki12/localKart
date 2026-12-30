import { useLanguage } from "../../i18n/LanguageContext";
import { T } from "../../i18n/LanguageContext";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Store, ArrowRight, MapPin, X } from "lucide-react";
import { useCommerce } from "../../context/CommerceContext";
import {
  useData,
  useCatalogSearch,
  Image,
  Pagination,
  QueryState,
  PageHeading,
} from "../../components/MarketUI";
import { shopOpen, distanceKm, money } from "../../utils/format";
export function ShopCard({ shop, coordinates }) {
  const status = shopOpen(shop);
  const distance = distanceKm(coordinates, shop.coordinates);
  return (
    <Link
      className="store-card"
      to={`/shop/${shop.slug}`}
      onPointerEnter={() => import("./Storefront").catch(() => {})}
      onFocus={() => import("./Storefront").catch(() => {})}
    >
      <div className="store-cover" data-business={shop.businessType}>
        <Image
          image={shop.image}
          alt={shop.name}
          businessType={shop.businessType || "RETAIL"}
        />
        {(shop.openingHours?.length > 0 || !status.open) && (
          <span className={`store-open ${status.open ? "" : "closed"}`}>
            <T>{status.text}</T>
          </span>
        )}
      </div>
      <div className="store-copy">
        <small>{shop.category}</small>
        <h2>{shop.name}</h2>
        <p>
          <MapPin size={13} />
          {shop.neighborhood}, {shop.city}
          {distance != null && ` · approx. ${distance.toFixed(1)} km`}
        </p>
        <div className="store-tags">
          {(!shop.businessType || shop.businessType === "RETAIL") &&
            shop.pickupEnabled && (
              <span>
                <T>{"Pickup"}</T>
              </span>
            )}
          {(!shop.businessType || shop.businessType === "RETAIL") &&
            shop.deliveryEnabled && (
              <span>
                <T>{"Delivery"}</T>
              </span>
            )}
          <span>
            {shop.businessType === "CLASSES" ? (
              <T>{"Online classes"}</T>
            ) : shop.businessType === "BARBER" ? (
              <T>{"Barber appointments"}</T>
            ) : (
              <>
                {shop.preparationMinutes} <T>{"min"}</T>
              </>
            )}
          </span>
        </div>
        <div className="store-bottom">
          <T>
            {shop.businessType === "CLASSES"
              ? "Explore classes"
              : shop.businessType === "BARBER"
                ? "View queue"
                : "View store"}
          </T>{" "}
          <ArrowRight size={17} />
        </div>
      </div>
    </Link>
  );
}
export function Shops({ preview = false, businessType = "RETAIL" }) {
  const { t } = useLanguage();
  const barbers = businessType === "BARBER";
  const { location } = useCommerce();
  const [input, setInput] = useState("");
  const { search, page, setPage } = useCatalogSearch(input);
  const [routeParams] = useSearchParams();
  const params = new URLSearchParams({
    businessType,
    view: "cards",
    page,
    limit: preview ? 3 : 12,
    ...(location.pinCode
      ? { pinCode: location.pinCode }
      : location.city
        ? { city: location.city }
        : {}),
    ...(location.neighborhood ? { neighborhood: location.neighborhood } : {}),
    ...(search ? { search } : {}),
    ...(routeParams.get("category")
      ? { category: routeParams.get("category") }
      : {}),
  });
  const query = useData(["shops", params.toString()], `/shops?${params}`);
  return (
    <section
      className={preview ? "container home-stores" : "container market-page"}
    >
      {preview ? (
        <div className="section-title">
          <h2>{t(barbers ? "Barbers near you" : "Stores near you")}</h2>
          <Link className="text-link" to={barbers ? "/barbers" : "/shops"}>
            {t("View all")} <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <>
          <PageHeading
            eyebrow={
              businessType === "BARBER"
                ? "Barber appointments"
                : "Independent shops. Everyday essentials."
            }
            title={t(
              businessType === "BARBER"
                ? "Find a barber"
                : "Good things, nearby.",
            )}
          >
            <img
              className="heading-art"
              src={businessType === "BARBER" ? "/barber.webp" : "/retail.webp"}
              alt=""
            />
          </PageHeading>
          {routeParams.get("category") && (
            <Link className="category-filter" to="/shops">
              {t(routeParams.get("category"))}
              <X size={15} />
            </Link>
          )}
          <div className="search-bar">
            <Store size={20} />
            <input
              aria-label={t("Search stores")}
              placeholder={t("Search stores")}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            {businessType === "RETAIL" && (
              <Link to="/search">
                <T>{"Search products instead →"}</T>
              </Link>
            )}
          </div>
          <p className="muted">
            <T>
              {businessType === "BARBER"
                ? "Join from home. Track your turn live."
                : "Only approved participating stores are listed. Preparation times are store estimates, subject to confirmation."}
            </T>
          </p>
        </>
      )}
      <QueryState query={query}>
        {query.data?.items?.length ? (
          <div className="store-grid">
            {query.data.items.map((shop) => (
              <ShopCard
                key={shop._id}
                shop={shop}
                coordinates={location.coordinates}
              />
            ))}
          </div>
        ) : preview || barbers ? (
          <p className="service-empty">
            {t(barbers ? "No barbers available nearby" : "No participating stores here yet")}
          </p>
        ) : (
          <div className="empty">
            <h3>{t("No participating stores here yet")}</h3>
            <p>{t("Try another city or PIN code, or change your search.")}</p>
            {routeParams.get("category") && (
              <Link className="button secondary" to="/shops">
                {t("Explore all stores")}
              </Link>
            )}
          </div>
        )}
      </QueryState>
      {!preview && (
        <Pagination data={query.data} page={page} setPage={setPage} />
      )}
    </section>
  );
}
export function SearchProducts() {
  const { t } = useLanguage();
  const { location } = useCommerce();
  const [routeParams, setRouteParams] = useSearchParams();
  const input = routeParams.get("q") || "";
  const { search, page, setPage } = useCatalogSearch(input);
  const params = new URLSearchParams({
    page,
    search,
    ...(location.pinCode
      ? { pinCode: location.pinCode }
      : location.city
        ? { city: location.city }
        : {}),
  });
  const query = useData(
    ["product-search", params.toString()],
    `/products/search?${params}`,
    { enabled: search.trim().length >= 2 },
  );
  return (
    <section className="container market-page">
      <PageHeading
        eyebrow="Find it around the corner"
        title={t("Search products across stores")}
      />
      <input
        className="search-input"
        value={input}
        placeholder={t("Search milk, rice, stationery…")}
        aria-label={t("Search products across stores")}
        onChange={(event) => {
          setRouteParams({ q: event.target.value }, { replace: true });
        }}
      />
      {input.trim().length < 2 ? (
        <div className="empty">
          <T>
            {
              "Enter at least two characters to search nearby participating shops."
            }
          </T>
        </div>
      ) : (
        <QueryState query={query} empty={query.data?.items.length === 0}>
          <div className="product-grid">
            {query.data?.items.map((product) => (
              <Link
                className="product-card"
                key={product._id}
                to={`/shop/${product.shopId.slug}?product=${product._id}`}
              >
                <Image
                  image={product.image || product.catalogId?.image}
                  alt={product.name}
                />
                <small>{product.shopId.name}</small>
                <h3>{product.name}</h3>
                <p>{product.unit}</p>
                <strong>{money(product.price)}</strong>
              </Link>
            ))}
          </div>
          <Pagination data={query.data} page={page} setPage={setPage} />
        </QueryState>
      )}
    </section>
  );
}
