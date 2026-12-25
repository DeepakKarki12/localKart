import { useData } from "../components/MarketUI";

export function useBarberQueue(shopId, refetchInterval = 5000) {
  return useData(
    ["manage-barber-queue", shopId],
    `/manage/shops/${shopId}/barber-queue`,
    { enabled: !!shopId, refetchInterval },
  );
}
