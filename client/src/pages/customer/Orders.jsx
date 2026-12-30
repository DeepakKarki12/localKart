import { T } from "../../i18n/LanguageContext";
import { useLanguage } from "../../i18n/LanguageContext";
import { notificationText } from "../../i18n/notifications";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import {
  Check,
  CheckCheck,
  Clock3,
  Gift,
  Package,
  Store,
  Truck,
} from "lucide-react";
import {
  useData,
  useAction,
  QueryState,
  Pagination,
  Status,
  PageHeading,
  Form,
} from "../../components/MarketUI";
import { Button } from "../../components/UI";
import { Dialog } from "../../components/Dialog";
import { refreshOrders } from "../../hooks/useLiveOrders";
import { HomeVisitActions } from "../../components/HomeVisitActions";
import { NotificationSoundButton } from "../../components/NotificationSound";
import { useBarberQueue } from "../../hooks/useBarberQueue";
import { useCommerce } from "../../context/CommerceContext";
import { useAuth } from "../../context/AuthContext";
import { money, dateTime, label, orderLabel } from "../../utils/format";
import { api, errorMessage } from "../../services/api";
import { useQueryClient, useMutation } from "@tanstack/react-query";
function OrderBadge({ status }) {
  return (
    <Status value={status}>
      {status === "PREPARING" && <T>{orderLabel(status)}</T>}
    </Status>
  );
}
export function Orders() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const query = useData(["my-orders", page], `/orders/my?page=${page}`, {
    refetchInterval: 30000,
  });
  return (
    <section className="container market-page">
      <PageHeading
        eyebrow="Every basket has a story"
        title={t("Your orders")}
      />
      <QueryState query={query} empty={query.data?.items.length === 0}>
        <div className="order-list">
          {query.data?.items.map((order) => (
            <Link
              to={`/orders/${order._id}`}
              key={order._id}
              className="order-summary panel"
            >
              <div>
                <strong
                  className={
                    order.orderStatus === "PENDING"
                      ? "order-number-pending"
                      : undefined
                  }
                >
                  {order.orderNumber}
                </strong>
                <p>
                  {order.shopId?.name} · {dateTime(order.createdAt)}
                </p>
                <span>
                  {order.items.length} products ·{" "}
                  {t(label(order.fulfillmentMethod))}
                </span>
              </div>
              <div>
                <OrderBadge status={order.orderStatus} />
                <h3>{money(order.totalAmount)}</h3>
              </div>
            </Link>
          ))}
        </div>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </QueryState>
    </section>
  );
}
export function OrderDetail() {
  const { t } = useLanguage();
  const { id } = useParams();
  const query = useData(["order", id], `/orders/${id}`, {
    refetchInterval: import.meta.env.VITE_POLL_ONLY === "true" ? 5000 : 15000,
  });
  return (
    <section className="container market-page">
      <PageHeading
        eyebrow="Your order, step by step"
        title={t("Order details")}
      />
      <QueryState query={query}>
        {query.data && <OrderPanel order={query.data.order} />}
      </QueryState>
    </section>
  );
}
function OrderProgress({ order, celebrate }) {
  const { t } = useLanguage();
  const steps = [
    ["PENDING", Clock3],
    ["PREPARING", Package],
    order.fulfillmentMethod === "pickup"
      ? ["READY_FOR_PICKUP", Store]
      : ["OUT_FOR_DELIVERY", Truck],
    ["COMPLETED", CheckCheck],
  ];
  const currentStatus =
    order.orderStatus === "ACCEPTED" ? "PREPARING" : order.orderStatus;
  const current = steps.findIndex(([status]) => status === currentStatus);
  if (current === -1) return null;
  return (
    <div className="order-progress">
      <div
        className="order-track"
        role="progressbar"
        aria-label={t("Order progress")}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={current + 1}
        aria-valuetext={t(orderLabel(currentStatus))}
      >
        <div style={{ transform: `scaleX(${(current + 1) / steps.length})` }} />
      </div>
      <ol className="order-steps">
        {steps.map(([status, Icon], index) => (
          <li
            key={status}
            className={index <= current ? "done" : ""}
            aria-current={current === index ? "step" : undefined}
          >
            {celebrate && status === "COMPLETED" && current === index ? (
              <i className="completion-gift" aria-hidden="true">
                <Gift size={23} />
                {Array.from({ length: 10 }, (_, i) => (
                  <b key={i} style={{ "--angle": `${i * 36}deg` }} />
                ))}
              </i>
            ) : (
              <i aria-hidden="true">
                {index < current ? <Check size={17} /> : <Icon size={17} />}
              </i>
            )}
            <span>{t(orderLabel(status))}</span>
          </li>
        ))}
      </ol>
      <p className="order-progress-caption">
        {t("Step {step} of {total}", {
          step: current + 1,
          total: steps.length,
        })}
        {" · "}
        <strong>{t(orderLabel(currentStatus))}</strong>
      </p>
    </div>
  );
}
export function OrderPanel({ order, manage = false }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { cart, clear, add, notify } = useCommerce();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [reorderBusy, setReorderBusy] = useState(false);
  const [declineStatus, setDeclineStatus] = useState(null);
  const pending = order.orderStatus === "PENDING";
  const declineLabel = pending ? "Reject order" : "Cancel order";
  const dispatchStatus =
    order.fulfillmentMethod === "pickup"
      ? "READY_FOR_PICKUP"
      : "OUT_FOR_DELIVERY";
  const next = {
    PENDING: "PREPARING",
    ACCEPTED: dispatchStatus,
    PREPARING: dispatchStatus,
    OUT_FOR_DELIVERY: "COMPLETED",
  }[order.orderStatus];
  const nextLabel = pending ? "Accept & prepare" : `Mark ${label(next)}`;
  async function action(status, reason) {
    const { data } = await api.patch(`/orders/${order._id}/status`, {
      status,
      ...(reason ? { reason } : {}),
    });
    if (
      user.role === "shopkeeper" &&
      next === status &&
      status !== "COMPLETED"
    ) {
      cache.setQueriesData(
        { queryKey: ["shop-orders", order.shopId, "incoming"] },
        (page) =>
          page && {
            ...page,
            items: page.items.map((item) =>
              item._id === order._id ? data.order : item,
            ),
          },
      );
    }
    setDeclineStatus(null);
    refreshOrders(cache);
    notify("Order updated.");
  }
  const advance = useMutation({
    mutationFn: () => action(next),
    onError: (error) => notify(errorMessage(error)),
  });
  return (
    <div className="order-detail panel">
      <div className="section-title">
        <div>
          <h2
            className={
              order.orderStatus === "PENDING"
                ? "order-number-pending"
                : undefined
            }
          >
            {order.orderNumber}
          </h2>
          <p className="muted">
            {dateTime(order.createdAt)} · {t(label(order.fulfillmentMethod))}
          </p>
        </div>
        <OrderBadge status={order.orderStatus} />
      </div>
      <OrderProgress
        key={order._id}
        order={order}
        celebrate={!manage && user.role === "customer"}
      />
      <div className="cart-layout">
        <div>
          <h3>
            <T>{"Items"}</T>
          </h3>
          {order.items.map((item) => (
            <div className="total-row" key={item.productId}>
              <span>
                {item.quantity} × {item.name}
                <small> · {item.unit}</small>
              </span>
              <strong>{money(item.price * item.quantity)}</strong>
            </div>
          ))}
          <div className="total-row">
            <span>
              <T>{"Delivery fee"}</T>
            </span>
            <span>{money(order.deliveryFee)}</span>
          </div>
          <div className="total-row grand">
            <span>
              <T>{"Total"}</T>
            </span>
            <strong>{money(order.totalAmount)}</strong>
          </div>
          <p className="muted">
            {t(label(order.paymentMethod))} · {t(label(order.paymentStatus))}
          </p>
        </div>
        <div>
          <h3>
            <T>{"Customer & fulfillment"}</T>
          </h3>
          <p>
            {order.customerName} ·{" "}
            <a href={`tel:${order.phone}`}>{order.phone}</a>
          </p>
          {order.shopPhone && (
            <a className="text-link" href={`tel:${order.shopPhone}`}>
              {t("Call store")} · {order.shopPhone}
            </a>
          )}
          {order.deliveryAddress && (
            <p>
              {order.deliveryAddress.line}, {order.deliveryAddress.city} –{" "}
              {order.deliveryAddress.pinCode}
              <br />
              {order.deliveryWindow}
            </p>
          )}
          {order.notes && (
            <p>
              <T>{"Notes:"}</T> {order.notes}
            </p>
          )}
          {order.pickupCode && (
            <div className="pickup-code">
              <small>
                <T>{"Show this code only when collecting your order"}</T>
              </small>
              <strong>{order.pickupCode}</strong>
            </div>
          )}
          {order.rejectionReason && (
            <p className="notice">
              <T>{"Rejection:"}</T> {order.rejectionReason}
            </p>
          )}
          {order.cancellationReason && (
            <p className="notice">
              <T>{"Cancellation:"}</T> {order.cancellationReason}
            </p>
          )}
        </div>
      </div>
      <div className="order-actions">
        {manage && (
          <>
            {next && user.role === "shopkeeper" && (
              <Button busy={advance.isPending} onClick={() => advance.mutate()}>
                {t(nextLabel)}
              </Button>
            )}
            {next && user.role === "admin" && (
              <Form
                schema={z.object({ reason: z.string().max(1000).optional() })}
                defaults={{ reason: "" }}
                fields={[{ name: "reason", label: "Administrative reason" }]}
                submitLabel={t(nextLabel)}
                onSubmit={(values) => action(next, values.reason)}
              />
            )}{" "}
            {order.orderStatus === "READY_FOR_PICKUP" && (
              <Form
                schema={z.object({
                  code: z
                    .string()
                    .regex(/^\d{6}$/, "Enter the customer’s six-digit code."),
                  reason: z.string().max(1000).optional(),
                })}
                defaults={{ code: "", reason: "" }}
                fields={[
                  { name: "code", label: "Pickup verification code" },
                  ...(user.role === "admin"
                    ? [{ name: "reason", label: "Administrative reason" }]
                    : []),
                ]}
                submitLabel="Verify pickup & complete"
                onSubmit={async (values) => {
                  await api.post(`/orders/${order._id}/verify-pickup`, values);
                  refreshOrders(cache);
                  notify("Pickup verified and order completed.");
                }}
              />
            )}{" "}
            {(next || order.orderStatus === "READY_FOR_PICKUP") && (
              <Button
                className="secondary"
                disabled={advance.isPending}
                onClick={() => setDeclineStatus(order.orderStatus)}
              >
                {t(declineLabel)}
              </Button>
            )}
            {declineStatus && declineStatus === order.orderStatus && (
              <Dialog
                label={t(declineLabel)}
                onClose={() => setDeclineStatus(null)}
              >
                <h2>
                  {t(declineLabel)} · {order.orderNumber}
                </h2>
                <Form
                  schema={z.object({
                    reason: z.string().trim().min(3).max(1000),
                  })}
                  defaults={{ reason: "" }}
                  fields={[
                    {
                      name: "reason",
                      label:
                        order.orderStatus === "PENDING"
                          ? "Reason for rejection"
                          : "Cancellation reason",
                    },
                  ]}
                  submitLabel={declineLabel}
                  onSubmit={(values) =>
                    action(
                      order.orderStatus === "PENDING"
                        ? "REJECTED"
                        : "CANCELLED",
                      values.reason,
                    )
                  }
                />
                <Button
                  className="secondary"
                  onClick={() => setDeclineStatus(null)}
                >
                  {t("Go back")}
                </Button>
              </Dialog>
            )}
          </>
        )}
        {!manage &&
          user.role === "customer" &&
          order.orderStatus === "PENDING" && (
            <Form
              schema={z.object({ reason: z.string().trim().min(3).max(1000) })}
              defaults={{ reason: "" }}
              fields={[{ name: "reason", label: "Cancellation reason" }]}
              submitLabel="Cancel pending order"
              onSubmit={(values) => action("CANCELLED", values.reason)}
            />
          )}
      </div>
      {!manage && user.role === "customer" && (
        <Button
          className="secondary"
          busy={reorderBusy}
          onClick={async () => {
            setReorderBusy(true);
            try {
              if (cart.items.length) {
                notify(
                  "Clear your current basket before repeating this order.",
                );
                return;
              }
              const shopId =
                typeof order.shopId === "object"
                  ? order.shopId._id
                  : order.shopId;
              const ids = order.items.map((item) => item.productId).join(",");
              const [shopResponse, productResponse] = await Promise.all([
                api.get(`/shops/by-id/${shopId}`),
                api.get(`/shops/${shopId}/products`, {
                  params: { ids, limit: 100 },
                }),
              ]);
              const shop = shopResponse.data.shop;
              if (!shop) {
                notify("This store is unavailable.");
                return;
              }
              const products = new Map(
                productResponse.data.items.map((item) => [item._id, item]),
              );
              let count = 0;
              order.items.forEach((item) => {
                const product = products.get(item.productId);
                if (
                  product?.active &&
                  product.availabilityStatus !== "OUT_OF_STOCK" &&
                  (!product.inventoryTrackingEnabled ||
                    product.stockQuantity >= item.quantity)
                ) {
                  add(product, shop, item.quantity);
                  count++;
                }
              });
              notify(
                count
                  ? "Available products added at current prices. Review your basket."
                  : "These products are no longer available.",
              );
              if (count) navigate("/cart");
            } catch {
              notify("Could not repeat the order. Please visit the store.");
            } finally {
              setReorderBusy(false);
            }
          }}
        >
          <T>{"Repeat available items"}</T>
        </Button>
      )}
      <details className="hours">
        <summary>
          <T>{"Status history"}</T>
        </summary>
        {order.statusHistory.map((entry, index) => (
          <p key={index}>
            {dateTime(entry.at)} · {t(label(entry.status))}
            {entry.reason && ` · ${entry.reason}`}
          </p>
        ))}
      </details>
      {manage && user.role === "admin" && (
        <div className="panel">
          <h3>Record dispute resolution</h3>
          <Form
            schema={z.object({
              resolution: z.string().trim().min(5).max(2000),
            })}
            defaults={{ resolution: "" }}
            fields={[
              {
                name: "resolution",
                label: "Resolution notes",
                type: "textarea",
                wide: true,
              },
            ]}
            submitLabel="Record in audit trail"
            onSubmit={async (values) => {
              await api.post(`/admin/orders/${order._id}/dispute`, values);
              cache.invalidateQueries();
              notify("Dispute resolution recorded in the audit trail.");
            }}
          />
        </div>
      )}
    </div>
  );
}
export function Notifications({ dropdown = false }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const query = useData(["notifications", user.id], "/notifications?limit=50", {
    refetchInterval: 20000,
  });
  const markRead = useAction();
  const unread = useData(
    ["unread-notifications", user.id],
    "/notifications?read=false&limit=1",
  );
  const visitShop =
    user.role === "shopkeeper" &&
    query.data?.items.find((item) => item.type === "HOME_VISIT_REQUEST")
      ?.shopId;
  const visits = useBarberQueue(visitShop);
  const { notify } = useCommerce();
  const seen = useRef(new Set());
  const initialized = useRef(false);
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem("lc-browser-notifications") === "yes",
  );
  useEffect(() => {
    if (!query.data) return;
    for (const item of query.data.items) {
      if (
        initialized.current &&
        !seen.current.has(item._id) &&
        !item.read &&
        enabled &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification("TheHometownKart", {
            body: notificationText(item, t, user.role),
            tag: item._id,
            silent: true,
          });
        } catch {}
      }
      seen.current.add(item._id);
    }
    initialized.current = true;
  }, [query.data, enabled, t, user.role]);
  return (
    <section className={dropdown ? "inbox-content" : "container market-page"}>
      <PageHeading eyebrow="Stay in the loop" title={t("Notifications")}>
        <div className="row-actions notification-controls">
          <NotificationSoundButton />
          <Button
            disabled={!unread.data?.total || markRead.isPending}
            busy={
              markRead.isPending &&
              markRead.variables?.url === "/notifications/read-all"
            }
            onClick={() =>
              markRead.mutate({
                method: "patch",
                url: "/notifications/read-all",
              })
            }
          >
            <CheckCheck size={18} />
            {t("Mark all as read")}
          </Button>
          <Button
            className="secondary"
            onClick={async () => {
              if (!("Notification" in window)) {
                notify(
                  "This browser does not support notifications. Updates remain available here.",
                );
                return;
              }
              const permission = await Notification.requestPermission();
              const allow = permission === "granted";
              setEnabled(allow);
              localStorage.setItem(
                "lc-browser-notifications",
                allow ? "yes" : "no",
              );
              notify(
                allow
                  ? "Browser notifications enabled while this page is open. Delivery is not guaranteed."
                  : "Notifications remain available in your inbox.",
              );
            }}
          >
            <T>{"Enable browser notifications"}</T>
          </Button>
        </div>
      </PageHeading>
      {!dropdown && (
        <p className="muted">
          <T>
            {
              "Order updates and requested item availability are saved here and checked regularly, even when live updates are unavailable."
            }
          </T>
        </p>
      )}
      <QueryState query={query} empty={query.data?.items.length === 0}>
        {query.data?.items.map((item) => {
          const text = notificationText(item, t, user.role);
          const visit =
            item.type === "HOME_VISIT_REQUEST" &&
            visits.data?.items.find(
              (ticket) => ticket._id === item.barberTicketId,
            );
          return (
            <div
              className={`panel notification ${item.read && !visit ? "read" : ""}`}
              key={item._id}
            >
              <div>
                {user.role === "admin" &&
                !item.orderId &&
                item.type !== "SHOP_APPLICATION" ? (
                  <p>{text}</p>
                ) : item.type === "PRODUCT_AVAILABLE" &&
                  item.shopSlug &&
                  item.productId ? (
                  <Link
                    to={`/shop/${encodeURIComponent(item.shopSlug)}?product=${item.productId}`}
                  >
                    {text} <T>{"View item"}</T>
                  </Link>
                ) : item.type === "SHOP_APPLICATION" ? (
                  <Link to={`/admin/shops/${item.shopId}`}>
                    {text}{" "}
                    <span className="text-link">{t("Review store")}</span>
                  </Link>
                ) : item.type === "HOME_VISIT_REQUEST" ? (
                  <>
                    <Link to="/shopkeeper/bookings">
                      {text}{" "}
                      <span className="text-link">
                        {t("Live barber queue")}
                      </span>
                    </Link>
                    {visit && (
                      <>
                        <Status value={visit.status} />
                        <HomeVisitActions ticket={visit} inbox />
                      </>
                    )}
                  </>
                ) : item.type === "BOOKING_UPDATE" ||
                  item.type === "HOME_VISIT_UPDATE" ? (
                  <Link to="/bookings">{text}</Link>
                ) : item.orderId ? (
                  <Link to={`/orders/${item.orderId}`}>{text}</Link>
                ) : (
                  <p>{text}</p>
                )}
                <small>{dateTime(item.createdAt)}</small>
              </div>
              {!item.read && (
                <Button
                  className="secondary"
                  disabled={markRead.isPending}
                  onClick={() =>
                    markRead.mutate({
                      method: "patch",
                      url: `/notifications/${item._id}/read`,
                    })
                  }
                >
                  <T>{"Mark read"}</T>
                </Button>
              )}
            </div>
          );
        })}
      </QueryState>
    </section>
  );
}
