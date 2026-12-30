import { User } from "../models/User.js";
import { Notification, Shop, Order } from "../models/marketplace.js";
// Only pass event details suitable for the admin inbox, never private recipient data.
export async function notifyAdmins(event, session) {
  const admins = await User.find({ role: "admin", accountStatus: "active" })
    .select("_id")
    .session(session)
    .lean();
  if (admins.length)
    await Notification.insertMany(
      admins.map(({ _id }) => ({ ...event, recipientId: _id })),
      { session },
    );
}
export async function orderNotifications(
  order,
  ownerId,
  session,
  created = false,
) {
  const recipients = created ? [ownerId] : [order.customerId, ownerId];
  const status =
    order.orderStatus === "PREPARING"
      ? "accepted and preparing"
      : order.orderStatus.replaceAll("_", " ").toLowerCase();
  const event = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    type: created ? "NEW_ORDER" : "ORDER_STATUS",
    message: created
      ? `New order ${order.orderNumber} needs confirmation.`
      : `${order.orderNumber}: ${status}.`,
  };
  await notifyAdmins(event, session);
  await Notification.insertMany(
    recipients.map((recipientId) => ({ ...event, recipientId })),
    { session },
  );
}
export async function broadcastOrder(io, orderId) {
  if (!io) return;
  try {
    const order = await Order.findById(orderId);
    const shop = await Shop.findById(order.shopId);
    for (const userId of [order.customerId, shop.ownerId])
      io.to(String(userId)).emit("orders:changed", { orderId: order.id });
  } catch (error) {
    console.error("Socket notification failed:", error.name);
  } // Polling reads the durable notifications instead.
}
