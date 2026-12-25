export const maxVisitAccuracyMetres = 100;

export function distanceKm(location, coordinates) {
  if (
    ![location?.lat, location?.lng, coordinates?.lat, coordinates?.lng].every(
      Number.isFinite,
    )
  )
    return null;
  const radians = (n) => (n * Math.PI) / 180;
  const dLat = radians(coordinates.lat - location.lat),
    dLon = radians(coordinates.lng - location.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(location.lat)) *
      Math.cos(radians(coordinates.lat)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}
