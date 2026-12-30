import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Search,
  ChevronLeft,
  ChevronRight,
  Store,
} from "lucide-react";
import { MarketScene } from "../../components/Snowfall";
import { Shops } from "./Shops";
import { useCatalogSearch, useData } from "../../components/MarketUI";
import { useAuth } from "../../context/AuthContext";
import { useCommerce } from "../../context/CommerceContext";
import { money } from "../../utils/format";
import { useLanguage } from "../../i18n/LanguageContext";

const categories = [
  "Groceries",
  "Dairy",
  "Vegetables",
  "Stationery",
  "Household",
  "Toys",
];

export function ProductSearch() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const { location } = useCommerce();
  const { search } = useCatalogSearch(input.trim());
  const params = new URLSearchParams({
    search,
    limit: 5,
    ...(location.pinCode
      ? { pinCode: location.pinCode }
      : location.city
        ? { city: location.city }
        : {}),
  });
  const visible = focused && search.length >= 2 && search === input.trim();
  const { data } = useData(
    ["product-search", params.toString()],
    `/products/search?${params}`,
    {
      enabled: visible,
    },
  );

  function searchProducts(event) {
    event.preventDefault();
    const query = event.currentTarget.elements.query.value.trim();
    navigate(
      query ? "/search?" + new URLSearchParams({ q: query }) : "/search",
    );
  }
  return (
    <form
      className="hero-search"
      role="search"
      onSubmit={searchProducts}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setFocused(false);
      }}
    >
      <Search size={20} />
      <input
        name="query"
        type="search"
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setFocused(true);
        }}
        placeholder={t("Search milk, rice, stationery…")}
        aria-label={t("Search products across stores")}
        maxLength={100}
      />
      <button type="submit" aria-label={t("Search")}>
        <ArrowRight size={19} />
      </button>
      {visible && data?.items.length > 0 && (
        <div className="search-matches">
          {data.items.map((product) => (
            <Link
              key={product._id}
              to={`/shop/${product.shopId.slug}?product=${product._id}`}
            >
              <span>
                {product.name}
                <small>{product.shopId.name}</small>
              </span>
              <strong>{money(product.price)}</strong>
            </Link>
          ))}
        </div>
      )}
    </form>
  );
}

const slides = [
  {
    title: "Your favorite stores,",
    subtitle: "just a tap away.",
    action: "Shop now",
    path: "/shops",
  },
  {
    title: "Find a barber",
    subtitle: "Join the queue",
    action: "View barbers",
    path: "/barbers",
    image: "/barber.webp",
  },
  {
    title: "Online classes",
    subtitle: "Learn from home",
    action: "Explore classes",
    path: "/classes",
    image: "/classes.webp",
  },
];

function Highlights() {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const touchX = useRef(0);
  const slide = slides[index];
  const move = (delta) =>
    setIndex((index + delta + slides.length) % slides.length);
  return (
    <section
      className="hero"
      data-slide={index}
      onTouchStart={(event) => {
        touchX.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        const delta = event.changedTouches[0].clientX - touchX.current;
        if (Math.abs(delta) > 55) move(delta < 0 ? 1 : -1);
      }}
    >
      <div className="hero-copy" aria-live="polite">
        <h1>
          {t(slide.title)} <em>{t(slide.subtitle)}</em>
        </h1>
        <Link to={slide.path}>
          {t(slide.action)} <ArrowRight size={16} />
        </Link>
      </div>
      {slide.image ? (
        <img className="service-art" src={slide.image} alt="" />
      ) : (
        <MarketScene hero />
      )}
      <div className="slide-controls">
        <button onClick={() => move(-1)} aria-label={t("Previous")}>
          <ChevronLeft size={17} />
        </button>
        {slides.map((item, i) => (
          <button
            key={item.path}
            aria-label={t(item.action)}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            <span />
          </button>
        ))}
        <button onClick={() => move(1)} aria-label={t("Next")}>
          <ChevronRight size={17} />
        </button>
      </div>
    </section>
  );
}

export function Home() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const settings = useData("public-settings", "/settings");
  return (
    <>
      {settings.data?.notice && (
        <div className="platform-notice">{settings.data.notice}</div>
      )}
      <div className="container home">
        {user?.role === "shopkeeper" && (
          <Link to="/shopkeeper" className="manage-store">
            <Store size={19} /> {t("Manage store")} <ArrowRight size={18} />
          </Link>
        )}
        <Highlights />
        <section className="browse-categories">
          <div className="section-title">
            <h2>{t("Shop by category")}</h2>
            <Link to="/shops" className="text-link">
              {t("Explore all stores")}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="category-grid">
            {categories.map((category) => (
              <Link
                key={category}
                to={"/shops?category=" + encodeURIComponent(category)}
              >
                <span aria-hidden="true" />
                {t(category)}
              </Link>
            ))}
          </div>
        </section>
      </div>
      <Shops preview />
    </>
  );
}
