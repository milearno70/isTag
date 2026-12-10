export function filterVenues(venues, filters, unavailableDatesByVenue = new Map()) {
  const { category, district, date, guests } = filters;
  return venues.filter(
    (venue) =>
      (!category || venue.category === category) &&
      (!district || venue.district.toLocaleLowerCase("az") === district.toLocaleLowerCase("az")) &&
      (!date || !unavailableDatesByVenue.get(venue.id)?.has(date)) &&
      (!guests || venue.maxCapacity >= Number(guests)),
  );
}
