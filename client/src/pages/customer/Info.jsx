import { T } from "../../i18n/LanguageContext";
import { Link } from "react-router-dom";
import { PageHeading, useData } from "../../components/MarketUI";
export function Info({ page }) {
  const settings = useData("public-settings", "/settings");
  const content = {
    about: {
      title: "Your neighborhood. Connected.",
      eyebrow: "Your Neighborhood. Your Stores. Online.",
      body: (
        <>
          <h2>
            <T>{"Local shops, a simpler way to shop."}</T>
          </h2>
          <p>
            <T>
              {
                "As more shopping moves online, small shops can lose regular customers. TheHometownKart lets you order from the same people you know and trust."
              }
            </T>
          </p>
          <p>
            <T>
              {
                "Your shopkeeper confirms what's in stock. Pick up your order or choose home delivery where available."
              }
            </T>
          </p>
          <Link className="button" to="/shops">
            <T>{"Explore nearby stores"}</T>
          </Link>
        </>
      ),
    },
    support: {
      title: "A helping hand, nearby.",
      eyebrow: "TheHometownKart support",
      body: (
        <>
          <h2>Need help with an order?</h2>
          <p>
            Visit the store’s page to call the shopkeeper about availability,
            preparation or collection. Your order history includes status
            changes and any rejection or cancellation reason.
          </p>
          {settings.data?.supportEmail ? (
            <p>
              For platform support:{" "}
              <a
                className="text-link"
                href={`mailto:${settings.data.supportEmail}`}
              >
                {settings.data.supportEmail}
              </a>
            </p>
          ) : (
            <p>
              The platform operator has not configured a support email yet. For
              an existing order, contact the shop directly.
            </p>
          )}
          <Link className="button secondary" to="/orders">
            View your orders
          </Link>
        </>
      ),
    },
    privacy: {
      title: "Your information at TheHometownKart.",
      eyebrow: "Privacy information",
      body: (
        <>
          <h2>What this application stores</h2>
          <p>
            Your account includes your name, email, mobile number, language
            preference, and any addresses you save. Orders store item and price
            snapshots, contact details, fulfillment information and status
            history. Shopkeepers receive details needed to fulfill orders for
            their own shops. Platform administrators can review records to
            manage the marketplace.
          </p>
          <p>
            Passwords are hashed. Session tokens use HTTP-only cookies. Optional
            location for browsing stays in your browser to calculate approximate
            distances. If you confirm a barber home visit, your name, phone
            number and precise location are shared with that barber. Your
            location is available only during the active request or visit. The
            app removes the pin when the visit is cancelled, rejected or
            completed. Unstarted visits expire at midnight in India.
          </p>
          <p>
            Product and store images are delivered by Cloudinary; image files
            are not stored in MongoDB. The browser stores your cart and selected
            neighborhood locally.
          </p>
          <p>
            Contact platform support for account or data questions. The
            operating business must add its identity, retention periods and
            applicable privacy terms before public launch.
          </p>
        </>
      ),
    },
    terms: {
      title: "Shopping local, clearly.",
      eyebrow: "Ordering information",
      body: (
        <>
          <h2>Orders need store confirmation</h2>
          <p>
            Submitting an order requests the listed items. The shopkeeper must
            accept the order and confirm availability. Preparation times and
            delivery windows are estimates. Payment is made at the shop for
            pickup or in cash on delivery. Online payments are not available.
          </p>
          <p>
            You may cancel a pending order in your account. For accepted orders,
            contact the shop or platform support. Pickup orders require your
            verification code at collection. Keep that code private until
            pickup.
          </p>
          <p>
            Participating shops supply the goods. The operating business must
            publish its full terms, returns and refund policy, legal identity
            and support details before public launch.
          </p>
        </>
      ),
    },
  }[page];
  return (
    <section className="container market-page info-page">
      <PageHeading eyebrow={content.eyebrow} title={content.title} />
      <div className="panel prose">{content.body}</div>
    </section>
  );
}
