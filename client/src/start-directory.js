import { readLocation } from "./services/location";
import { queryClient } from "./services/queryClient";
import { shopDirectoryQuery } from "./services/shopDirectory";

const path = window.location.pathname.replace(/\/+$/, "") || "/";
const params = new URLSearchParams(window.location.search);
const preview = path === "/";
const service = preview ? params.get("service") : path.slice(1);
if (
  service !== "classes" &&
  (preview || path === "/shops" || path === "/barbers")
) {
  queryClient.prefetchQuery(
    shopDirectoryQuery({
      preview,
      businessType: service === "barbers" ? "BARBER" : "RETAIL",
      category: params.get("category"),
      location: readLocation(),
    }),
  );
}
