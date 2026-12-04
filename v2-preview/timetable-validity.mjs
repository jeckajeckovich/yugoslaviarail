/** Date rules for operator timetables that do not yet have a GTFS calendar. */
export const hasOperatorDates = (service) =>
  Boolean(service.operating_from && service.operating_until);

export const matchesOperatorDate = (service, isoDate) => {
  if (!hasOperatorDates(service)) return false;
  if (isoDate < service.operating_from || isoDate > service.operating_until) return false;
  const weekday = new Date(isoDate + 'T12:00:00Z').getUTCDay();
  return !service.operating_weekdays || service.operating_weekdays.includes(weekday);
};

const number = (service) => String(service.train_number || '').match(/\d+/)?.[0];
const station = (value) => String(value || '').toLocaleLowerCase('en');
export const operatorFallbackKey = (service) => {
  const id = number(service);
  if (!id) return null;
  return [id, station(service.origin), station(service.destination)].join('|');
};

export const transferBufferMinutes = (stationName) => {
  const name = station(stationName);
  return name === 'subotica' || name === 'szeged' || name === 'bijelo polje'
    ? 15
    : 10;
};
