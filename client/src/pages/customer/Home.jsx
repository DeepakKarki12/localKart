import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { Shops } from "./Shops";
import { useData } from "../../components/MarketUI";
import { useLanguage } from "../../i18n/LanguageContext";

const categories = [
  "Groceries",
  "Dairy",
  "Vegetables",
  "Stationery",
  "Household",
  "Toys",
];

export function Home() {
  const { t } = useLanguage();
  const settings = useData("public-settings", "/settings");
  const navigate = useNavigate();

  function searchProducts(event) {
    event.preventDefault();
    const query = event.currentTarget.elements.query.value.trim();
    navigate(
      query ? "/search?" + new URLSearchParams({ q: query }) : "/search",
    );
  }

  return (
    <>
      {settings.data?.notice && (
        <div className="platform-notice">{settings.data.notice}</div>
      )}
      <div className="container home">
        <section className="hero">
          <div className="hero-copy">
            <h1>
              {t("Your favorite stores,")} <em>{t("just a tap away.")}</em>
            </h1>
            <p>
              {t(
                "Shop nearby for everyday essentials. Pick up in store or get delivery where available.",
              )}
            </p>
            <form
              className="hero-search"
              role="search"
              onSubmit={searchProducts}
            >
              <Search size={22} />
              <input
                name="query"
                type="search"
                placeholder={t("Search milk, rice, stationery…")}
                aria-label={t("Search products across stores")}
                maxLength={100}
              />
              <button type="submit" className="button" aria-label={t("Search")}>
                <span>{t("Search")}</span>
                <ArrowRight size={18} />
              </button>
            </form>
          </div>
          <img
            className="market-illustration"
            src="/neighborhood.webp"
            width="1152"
            height="768"
            alt=""
            fetchPriority="high"
          />
        </section>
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
