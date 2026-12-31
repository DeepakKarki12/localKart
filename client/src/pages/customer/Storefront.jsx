import { useLanguage } from "../../i18n/LanguageContext";
import { T } from "../../i18n/LanguageContext";
import { lazy, useState, useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  MapPin,
  Phone,
  Share2,
  Plus,
  ShoppingBasket,
  X,
} from "lucide-react";
import {
  useData,
  useCatalogSearch,
  useStorefront,
  Image,
  QueryState,
  Pagination,
  Status,
} from "../../components/MarketUI";
import { Button, Notice } from "../../components/UI";
import { useCommerce } from "../../context/CommerceContext";
import { useAuth } from "../../context/AuthContext";
import { money, shopOpen } from "../../utils/format";
import { Form } from "../../components/MarketUI";
import { z } from "zod";
import { api } from "../../services/api";
import { Dialog } from "../../components/Dialog";
import { quantityLimit } from "../../utils/stock";
const ServiceStore = lazy(() =>
  import("./Bookings").then(({ ServiceStore }) => ({ default: ServiceStore })),
);
export function Storefront() {
  const { slug } = useParams();
  const query = useStorefront(slug);
  return (
    <section className="container market-page">
      <QueryState query={query}>
        {query.data &&
          (query.data.shop.businessType === "CLASSES" ||
          query.data.shop.businessType === "BARBER" ? (
            <ServiceStore key={query.data.shop._id} shop={query.data.shop} />
          ) : (
            <Store key={query.data.shop._id} storefront={query} />
          ))}
      </QueryState>
    </section>
  );
}
function Store({ storefront }) {
  const { shop, categories, products: firstPage } = storefront.data;
  const { t } = useLanguage();
  const { cart, add, quantity: changeQuantity, notify } = useCommerce();
  const { user } = useAuth();
  const [input, setInput] = useState("");
  const { search, page, setPage } = useCatalogSearch(input);
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [params, setParams] = useSearchParams();
  const productId = params.get("product");
  const linked = firstPage.items.find((item) => item._id === productId);
  const directProduct = useData(
    ["product-detail", productId],
    `/products/${productId}`,
    { enabled: !!productId && !linked, retry: false },
  );
  const showFirstPage = !search && !category && page === 1;
  const filtered = useData(
    ["products", shop._id, search, category, page],
    `/shops/${shop._id}/products?${new URLSearchParams({ search, page, ...(category ? { categoryId: category } : {}) })}`,
    { enabled: !showFirstPage },
  );
  const products = showFirstPage ? firstPage : filtered.data;
  useEffect(() => {
    const product = linked || directProduct.data?.product;
    if (product && String(product.shopId) === shop._id) setSelected(product);
  }, [linked, directProduct.data, shop._id]);
  const status = shopOpen(shop);
  const remaining = selected
    ? Math.max(
        0,
        quantityLimit(selected) -
          (cart.items.find((item) => item.productId === selected._id)
            ?.quantity || 0),
      )
    : 0;
  const blockedReason = (product) =>
    !status.open
      ? "Store closed"
      : product.availabilityStatus === "OUT_OF_STOCK" ||
          (product.inventoryTrackingEnabled && product.stockQuantity <= 0)
        ? "Out of stock"
        : null;
  async function share(product) {
    const url = `${window.location.origin}/shop/${shop.slug}${product ? `?product=${product._id}` : ""}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: product?.name || shop.name, url });
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(url);
        notify("Link copied. Share it on WhatsApp or Instagram.");
      } catch {
        notify(url);
      }
    }
  }
  return (
    <>
      <details className="store-info">
        <summary>
          <h1>{shop.name}</h1>
          <span>
            {t("Store details")} <ChevronDown size={17} />
          </span>
        </summary>
        <div className="store-info-body">
          <p>{shop.description}</p>
          <p>
            <MapPin size={15} />
            {shop.address}, {shop.neighborhood}, {shop.city} – {shop.pinCode}
          </p>
          {shop.phone ? (
            <a className="text-link" href={`tel:${shop.phone}`}>
              <Phone size={15} />
              {shop.phone}
            </a>
          ) : (
            shop.phoneVisibility === "AFTER_ORDER" && (
              <p>
                {t(
                  "Find the store number in your order details after checkout.",
                )}
              </p>
            )
          )}
          <div className="store-tags">
            <span>
              <T>{status.text}</T>
            </span>
            {shop.pickupEnabled && (
              <span>
                <T>{"Pickup · estimated prep"}</T> {shop.preparationMinutes}{" "}
                <T>{"min"}</T>
              </span>
            )}
            <span>
              {shop.deliveryEnabled
                ? `Delivery from ${money(shop.deliverySettings.deliveryFee)}`
                : "Pickup only"}
            </span>
          </div>
          <button
            className="text-link inline-flex gap-2"
            onClick={() => share()}
          >
            <Share2 size={16} />
            <T>{"Share store"}</T>
          </button>
          {shop.openingHours.length > 0 && (
            <details className="hours">
              <summary>
                <T>{"Opening hours (India time)"}</T>
              </summary>
              <div>
                {shop.openingHours.map((h) => (
                  <p key={h.day}>
                    {
                      [
                        "Sunday",
                        "Monday",
                        "Tuesday",
                        "Wednesday",
                        "Thursday",
                        "Friday",
                        "Saturday",
                      ][h.day]
                    }
                    : {h.closed ? "Closed" : `${h.open} – ${h.close}`}
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>
      </details>
      {!status.open && <Notice>{t(status.text)}</Notice>}
      <div className="store-toolbar">
        <input
          className="search-input"
          aria-label={t("Search this store")}
          placeholder={t("Search in this store…")}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <select
          aria-label={t("Filter category")}
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">
            <T>{"All categories"}</T>
          </option>
          {categories.map((c) => (
            <option value={c._id} key={c._id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <QueryState
        query={showFirstPage ? storefront : filtered}
        empty={products?.items.length === 0}
      >
        <div className="product-grid">
          {products?.items.map((product) => {
            const count =
              cart.items.find((item) => item.productId === product._id)
                ?.quantity || 0;
            const blocked = blockedReason(product);
            return (
              <article className="product-card" key={product._id}>
                <button
                  className="product-photo"
                  onClick={() => {
                    setSelected(product);
                    setQuantity(1);
                  }}
                  aria-label={`View ${product.name}`}
                >
                  <Image
                    image={product.image || product.catalogId?.image}
                    alt={product.name}
                  />
                </button>
                <small>{product.unit}</small>
                <button
                  className="product-title"
                  onClick={() => {
                    setSelected(product);
                    setQuantity(1);
                  }}
                >
                  {product.name}
                </button>
                <span
                  className={`availability ${product.availabilityStatus === "OUT_OF_STOCK" ? "unavailable" : ""}`}
                >
                  {product.inventoryTrackingEnabled && !product.stockQuantity
                    ? "Out of stock"
                    : product.availabilityStatus === "CONFIRM_AVAILABILITY"
                      ? "Shop will confirm availability"
                      : product.availabilityStatus === "OUT_OF_STOCK"
                        ? "Out of stock"
                        : "Available"}
                </span>
                <div className="product-price">
                  <strong>{money(product.price)}</strong>
                  {product.mrp > product.price && (
                    <del>{money(product.mrp)}</del>
                  )}
                  {count > 0 && (!user || user.role === "customer") ? (
                    <div className="quantity">
                      <button
                        aria-label={t("Decrease {name}", {
                          name: product.name,
                        })}
                        onClick={() => changeQuantity(product._id, count - 1)}
                      >
                        −
                      </button>
                      <span aria-live="polite">{count}</span>
                      <button
                        aria-label={t("Increase {name}", {
                          name: product.name,
                        })}
                        disabled={!!blocked || count >= quantityLimit(product)}
                        onClick={() => add(product, shop)}
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <Button
                      disabled={!!user && !!blocked}
                      className="secondary"
                      onClick={() => add(product, shop)}
                    >
                      {user && blocked ? (
                        blocked
                      ) : (
                        <>
                          <Plus size={15} />
                          <T>{"Add"}</T>
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <Pagination data={products} page={page} setPage={setPage} />
      </QueryState>
      <div className="request-box">
        <h2>
          <T>{"Can’t find what you need?"}</T>
        </h2>
        {user?.role === "customer" ? (
          <Form
            schema={z.object({ message: z.string().trim().min(3).max(500) })}
            defaults={{ message: "" }}
            fields={[
              {
                name: "message",
                label: "Request a product",
                placeholder: "Tell the shopkeeper what you’re looking for",
                wide: true,
              },
            ]}
            submitLabel="Send request"
            onSubmit={async (values, reset) => {
              await api.post("/requests", { shopId: shop._id, ...values });
              notify("Your request was sent to the shopkeeper.");
              reset();
            }}
          />
        ) : (
          <Link className="text-link" to="/login">
            <T>{"Sign in to send a product request"}</T>
          </Link>
        )}
      </div>
      {cart.items.length > 0 && (
        <Link className="sticky-cart" to="/cart">
          <ShoppingBasket size={20} />
          {cart.items.reduce((n, i) => n + i.quantity, 0)} ·{" "}
          {money(
            cart.items.reduce(
              (sum, item) => sum + item.quantity * item.price,
              0,
            ),
          )}
          <span>
            <T>{"View basket →"}</T>
          </span>
        </Link>
      )}
      {selected && (
        <Dialog
          label={selected.name}
          onClose={() => {
            setSelected(null);
            setParams({});
          }}
        >
          <button
            className="modal-close"
            aria-label={t("Close product")}
            onClick={() => {
              setSelected(null);
              setParams({});
            }}
          >
            <X />
          </button>
          <Image
            detail
            image={selected.image || selected.catalogId?.image}
            alt={selected.name}
          />
          <h2>{selected.name}</h2>
          <p>
            {selected.description ||
              "Ask the shopkeeper for more product information."}
          </p>
          <p>
            {categories.find((c) => c._id === selected.categoryId)?.name} ·{" "}
            {selected.unit}
          </p>
          <Status value={selected.availabilityStatus} />
          <h3>{money(selected.price)}</h3>
          <label>
            <T>{"Quantity"}</T>{" "}
            <input
              type="number"
              aria-label={t("Product quantity")}
              min="1"
              max={remaining}
              disabled={!remaining}
              value={remaining ? Math.min(quantity, remaining) : 0}
              onChange={(e) =>
                setQuantity(
                  Math.max(
                    1,
                    Math.min(
                      remaining,
                      Math.trunc(Number(e.target.value)) || 1,
                    ),
                  ),
                )
              }
            />
          </label>
          <p>
            {remaining
              ? `You can add up to ${remaining} more to your basket.`
              : "No more of this product can be added to your basket."}
          </p>
          <Button
            disabled={!!user && (!!blockedReason(selected) || !remaining)}
            onClick={() => add(selected, shop, Math.min(quantity, remaining))}
          >
            {user && blockedReason(selected)
              ? blockedReason(selected)
              : user && !remaining
                ? "Maximum quantity in basket"
                : "Add to basket"}
          </Button>
          <Button className="secondary" onClick={() => share(selected)}>
            <Share2 size={16} />
            <T>{"Share product"}</T>
          </Button>
        </Dialog>
      )}
    </>
  );
}
