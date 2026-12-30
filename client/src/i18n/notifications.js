export function notificationText(item, t, role) {
  if (role === "admin" && item.type === "NEW_ORDER" && item.orderNumber)
    return t("New order {number} received.", { number: item.orderNumber });
  if (role === "admin" && item.type === "PRODUCT_AVAILABLE")
    return t("{shop} marked {product} as available.", {
      shop: item.shopName,
      product: item.productName,
    });
  if (item.type === "SHOP_APPLICATION")
    return t("{shop} submitted a store application.", { shop: item.shopName });
  if (item.type === "PRODUCT_REQUEST")
    return t("New product request for {shop}.", { shop: item.shopName });
  if (item.type === "HOME_VISIT_REQUEST" && item.shopName)
    return t("New home visit request for {shop}.", { shop: item.shopName });
  if (item.type === "HOME_VISIT_REQUEST")
    return t("Home visit request from {name}.", { name: item.bookingTitle });
  if (item.type === "HOME_VISIT_UPDATE")
    return t("Home visit with {shop} · {status}", {
      shop: item.bookingTitle,
      status: t(item.bookingStatus),
    });
  if (item.type === "BOOKING_UPDATE" && item.bookingTitle && item.bookingStatus)
    return t("Booking update: {title} · {status}.", {
      title: item.bookingTitle,
      status: t(item.bookingStatus),
    });
  if (item.type === "PRODUCT_AVAILABLE" && item.productName && item.shopName) {
    return t("Your requested item, {product}, is now available at {shop}.", {
      product: item.productName,
      shop: item.shopName,
    });
  }
  if (item.orderNumber && item.type === "NEW_ORDER") {
    return t("New order {number} needs confirmation.", {
      number: item.orderNumber,
    });
  }
  if (item.orderNumber && item.orderStatus && item.type === "ORDER_STATUS") {
    if (item.orderStatus === "PREPARING")
      return t("Order {number} accepted and being prepared.", {
        number: item.orderNumber,
      });
    return t("{number}: {status}.", {
      number: item.orderNumber,
      status: t(item.orderStatus.replaceAll("_", " ").toLowerCase()),
    });
  }
  return item.message;
}
