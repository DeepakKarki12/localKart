import { useEffect } from "react";
import { io } from "socket.io-client";
import { useQueryClient } from "@tanstack/react-query";
import { getAccessToken, api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useCommerce } from "../context/CommerceContext";
const orderQueries = new Set([
  "order",
  "my-orders",
  "shop-orders",
  "admin-orders",
  "shop-analytics",
  "admin-dashboard",
  "sidebar-pending-orders",
  "notifications",
  "unread-notifications",
  "cart-stock",
  "storefront",
  "products",
  "product-search",
  "product-detail",
  "manage-products",
  "admin-products",
  "audit",
]);

export function refreshOrders(cache) {
  return cache.invalidateQueries({
    predicate: ({ queryKey }) => orderQueries.has(queryKey[0]),
  });
}

export function useLiveOrders() {
  const { user, passwordChanges } = useAuth();
  const cache = useQueryClient();
  const { notify } = useCommerce();
  useEffect(() => {
    if (!user || import.meta.env.VITE_POLL_ONLY === "true") return;
    const base = new URL(api.defaults.baseURL, window.location.origin);
    const socket = io(base.origin, {
      path: "/socket.io",
      auth: (cb) => cb({ token: getAccessToken() }),
      reconnectionAttempts: 5,
    });
    socket.on("orders:changed", () => {
      refreshOrders(cache);
      notify("An order has been updated.");
    });
    socket.on("bookings:changed", () => cache.invalidateQueries());
    socket.on("approvals:changed", () => cache.invalidateQueries());
    return () => socket.disconnect();
  }, [user?.id, passwordChanges, cache, notify]);
}
