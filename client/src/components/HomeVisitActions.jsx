import { useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Navigation, Phone } from "lucide-react";
import { Dialog } from "./Dialog";
import { Button } from "./UI";
import { QueryState, useAction, useData } from "./MarketUI";
import { useLanguage } from "../i18n/LanguageContext";

function VisitDistance({ ticket }) {
  const { t } = useLanguage();
  const km = ticket.distanceKm;
  if (km == null)
    return (
      <Link className="text-link" to="/shopkeeper/settings#store-location">
        {t("Set your shop location to see the distance")}
      </Link>
    );
  const distance =
    km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  return (
    <span>
      {t("About {distance} from the shop in a straight line", { distance })}
    </span>
  );
}

function VisitLocation({ ticket, close }) {
  const { t } = useLanguage();
  const query = useData(
    ["visit-location", ticket._id],
    `/barber-bookings/${ticket._id}/location`,
    { gcTime: 0, retry: false },
  );
  const point = query.data?.location;
  return (
    <Dialog label={t("View location")} onClose={close}>
      <span className="eyebrow">
        {t("Home visit")} #{ticket.number}
      </span>
      <h2>{ticket.customerName}</h2>
      <QueryState query={query}>
        {point && (
          <>
            <div className="visit-details">
              <a className="text-link" href={`tel:${point.phone}`}>
                <Phone size={16} /> {point.phone}
              </a>
              <VisitDistance ticket={ticket} />
              <span>
                {point.lat.toFixed(6)}, {point.lng.toFixed(6)}
              </span>
              <span>
                {t("GPS accuracy within {metres} m", {
                  metres: Math.ceil(point.accuracy),
                })}
              </span>
            </div>
            <a
              className="button"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${point.lat},${point.lng}`)}`}
            >
              <Navigation size={16} />
              {t("Open in Google Maps")}
            </a>
          </>
        )}
      </QueryState>
      <Button className="secondary" onClick={close}>
        {t("Close")}
      </Button>
    </Dialog>
  );
}

export function HomeVisitActions({ ticket, canStart, inbox = false }) {
  const { t } = useLanguage();
  const [view, setView] = useState(false);
  const action = useAction();
  function update(status) {
    action.mutate({
      method: "patch",
      url: `/barber-bookings/${ticket._id}`,
      data: { status },
    });
  }
  return (
    <div className="visit-actions">
      <VisitDistance ticket={ticket} />
      <div className="row-actions">
        <Button className="secondary" onClick={() => setView(true)}>
          <MapPin size={16} />
          {t("View location")}
        </Button>
        {ticket.status === "REQUESTED" && (
          <>
            <Button busy={action.isPending} onClick={() => update("ACCEPTED")}>
              {t("Accept")}
            </Button>
            <Button
              className="secondary danger-text"
              disabled={action.isPending}
              onClick={() => update("REJECTED")}
            >
              {t("Reject")}
            </Button>
          </>
        )}
        {!inbox && ticket.status === "ACCEPTED" && (
          <Button
            busy={action.isPending}
            disabled={!canStart}
            onClick={() => update("ONGOING")}
          >
            {t("Start home visit")}
          </Button>
        )}
      </div>
      {view && <VisitLocation ticket={ticket} close={() => setView(false)} />}
    </div>
  );
}
