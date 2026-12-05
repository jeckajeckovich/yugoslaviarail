const stationKey = (name) => (name ?? '').normalize('NFC').toLocaleLowerCase('sr-Latn');

function vitkovacStation(stop) {
  if (stationKey(stop.station) !== 'vitkovac') return stop.station;
  const id = String(stop.gtfs_stop_id ?? stop.stop_id ?? '');
  if (id === '7200690' || (!id && Number(stop.longitude) > 21.2)) return 'Vitkovac (Niš)';
  if (id === '7200431' || (!id && Number(stop.longitude) > 20 && Number(stop.longitude) < 21.2)) return 'Vitkovac (Kraljevo)';
  // Future source records without a verifiable ID or coordinates must not
  // connect either station. Keep them on their own unassigned stop name.
  return stop.station;
}

export function normalizeStationIdentity(service) {
  let changed = false;
  const aliases = new Map();
  const stops = service.stops.map((stop) => {
    const station = vitkovacStation(stop);
    if (station === stop.station) return stop;
    changed = true;
    aliases.set(stop.station, station);
    return { ...stop, station };
  });
  if (!changed) return service;
  const origin = aliases.get(service.origin) ?? service.origin;
  const destination = aliases.get(service.destination) ?? service.destination;
  return {
    ...service, origin, destination, stops,
    name: origin !== service.origin || destination !== service.destination ? `${origin} – ${destination}` : service.name,
    ...(Array.isArray(service.path_points) ? { path_points: service.path_points.map((name) => aliases.get(name) ?? name) } : {})
  };
}

async function getJson(path, fetcher) {
  const response = await fetcher(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const serviceArray = (payload) => {
  const value = Array.isArray(payload) ? payload : payload?.services;
  if (!Array.isArray(value)) throw new TypeError('Invalid timetable data');
  if (value.some((service) => !Array.isArray(service?.stops))) throw new TypeError('Invalid timetable stops');
  return value.map(normalizeStationIdentity);
};

export async function loadTimetable(manualPaths, fetcher = fetch) {
  const requests = [
    getJson('data/generated/services.json', fetcher).then(serviceArray),
    getJson('data/generated/calendar.json', fetcher).then((value) => {
      if (!Array.isArray(value)) throw new TypeError('Invalid timetable calendar');
      return value;
    }),
    ...manualPaths.map((path) => getJson(path, fetcher).then(serviceArray))
  ];
  const parts = await Promise.allSettled(requests);
  const value = (i) => parts[i].status === 'fulfilled' ? parts[i].value : [];
  return {
    base: value(0), calendar: value(1), manual: manualPaths.map((_, i) => value(i + 2)),
    incomplete: parts.some((result) => result.status === 'rejected')
  };
}
