import { api } from "./api";

export function shopDirectoryQuery({
  businessType,
  preview,
  location,
  category,
  search,
  page = 1,
}) {
  const params = new URLSearchParams({
    businessType,
    view: preview ? "preview" : "cards",
    page,
    limit: preview ? 3 : 12,
    ...(location.pinCode
      ? { pinCode: location.pinCode }
      : location.city
        ? { city: location.city }
        : {}),
    ...(location.neighborhood ? { neighborhood: location.neighborhood } : {}),
    ...(search ? { search } : {}),
    ...(category ? { category } : {}),
  });
  return {
    queryKey: ["shops", params.toString()],
    queryFn: async ({ signal }) =>
      (await api.get(`/shops?${params}`, { signal })).data,
    retry: (failures, error) =>
      failures < 1 && (!error.response || error.response.status >= 500),
  };
}
