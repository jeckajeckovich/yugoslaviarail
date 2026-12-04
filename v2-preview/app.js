import { hasOperatorDates, matchesOperatorDate, operatorFallbackKey, transferBufferMinutes } from './timetable-validity.mjs';

const transferHubs = new Set(['Beograd Centar', 'Beograd', 'Novi Sad', 'Stara Pazova', 'Lapovo', 'Kraljevo', 'Požega', 'Sarajevo', 'Doboj', 'Tuzla']);

const mapWidth = 1200;
const mapHeight = 1050;
const mapBounds = { west: 14.9, east: 23.0, north: 47.85, south: 41.62 };
const stationCoordinates = Object.create(null);
const project = (longitude, latitude) => ({
  x: (longitude - mapBounds.west) / (mapBounds.east - mapBounds.west) * mapWidth,
  y: (mapBounds.north - latitude) / (mapBounds.north - mapBounds.south) * mapHeight
});
const insideMap = ({ x, y }) => x >= 0 && y >= 0 && x <= mapWidth && y <= mapHeight;
const schematicStations = {
  'Banja Luka': [17.207, 44.794], Doboj: [18.094, 44.734], Tuzla: [18.646, 44.529],
  Maglaj: [18.099, 44.546], Zenica: [17.916, 44.203], Sarajevo: [18.398, 43.860],
  Visoko: [18.171, 43.993], 'Donji Kakanj': [18.099, 44.121], 'Ćatići': [18.142, 44.109],
  'Podlugovi': [18.233, 43.982], Ilijaš: [18.262, 43.951], 'Vogošća': [18.344, 43.900],
  'Zavidovići': [18.150, 44.452], 'Žepče': [18.040, 44.430], 'Hadžići': [18.211, 43.825],
  'Pazarić': [18.160, 43.794], 'Tarčin': [18.089, 43.795], Konjic: [17.964, 43.656],
  Jablanica: [17.759, 43.658], 'Jablanica Grad': [17.762, 43.654],
  'Drežnica Stara': [17.713, 43.518], Mostar: [17.817, 43.351], 'Žitomislići': [17.781, 43.203],
  'Čapljina': [17.700, 43.113], 'Šurmanci': [17.714, 43.148], Gabela: [17.693, 43.067],
  'Metković': [17.644, 43.055], 'Ploče': [17.434, 43.047],
  'Beograd Centar': [20.454, 44.793], 'Novi Sad': [19.830, 45.264], 'Petrovaradin': [19.883, 45.240],
  Subotica: [19.672, 46.100], Niš: [21.878, 43.321], 'Užice': [19.849, 43.854],
  Kraljevo: [20.695, 43.729], Zaječar: [22.276, 43.902], Vršac: [21.303, 45.109],
  Szeged: [20.143, 46.240], Röszke: [20.029, 46.193], Podgorica: [19.270, 42.431],
  'Bijelo Polje': [19.746, 43.058], Kolašin: [19.543, 42.823], Mojkovac: [19.567, 42.960],
  Sutomore: [19.050, 42.140], Bar: [19.099, 42.084], Budapest: [19.083, 47.501], 'Budapest-Nyugati': [19.056, 47.51]
};

const frame = document.querySelector('.map-frame');
const readout = document.querySelector('.zoom-readout');
const serviceSearch = document.querySelector('#service-search');
const serviceList = document.querySelector('.service-list');
const stationList = document.querySelector('.station-list');
const serviceCount = document.querySelector('.service-count');
const serviceDetail = document.querySelector('.service-detail');
const atlasDashboard = document.querySelector('.atlas-dashboard');
const exploreResult = document.querySelector('.explore-result');
const servicePath = document.querySelector('.service-path');
const serviceStopMarkers = document.querySelector('.service-stop-markers');
const serviceTrainLabel = document.querySelector('.service-train-label');
const itineraryLabelLayer = document.querySelector('.itinerary-map-labels');
let itineraryMapPoints = [];
let itineraryLayoutFrame = null;
const routeElements = new Map([...document.querySelectorAll('[data-route-id]')].map((route) => [route.dataset.routeId, route]));
const svg = document.querySelector('.rail-map');
let services = [];
let calendarDates = [];
let calendarDateIndex = new Map();
let gtfsServicesByFallbackKey = new Map();
let gtfsCoverageEnd = null;
let selectedServiceIds = new Set();
let lastJourneySearchStats = null;
let isJourneySearchRunning = false;
let stationConnectivity = new Map();
let showServiceDirectory = false;

const manualServiceSources = [
  'data/manual/bosnia-fbih-manual-services.json',
  'data/manual/bosnia-fbih-visoko-sarajevo-corridor-summer-2026.json',
  'data/manual/bosnia-fbih-sarajevo-capljina-corridor-summer-2026.json',
  'data/manual/bosnia-fbih-sarajevo-pazaric-corridor-summer-2026.json',
  'data/manual/operator-international-2026-12.json'
];

const loadVisitedSet = (key) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
  } catch (error) {
    console.warn('Unable to load visited atlas data', { key, error });
    return new Set();
  }
};

const saveVisitedSet = (key, set) => {
  try {
    localStorage.setItem(key, JSON.stringify([...set].sort()));
  } catch (error) {
    console.warn('Unable to save visited atlas data', { key, error });
  }
};

let visitedStations = loadVisitedSet('jugorail.visitedStations');
let visitedRoutes = loadVisitedSet('jugorail.visitedRoutes');

const mapMarkup = (name, attrs, contents) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (contents) el.textContent = contents;
  return el;
};
const polyline = (points) => points.map(([lng, lat]) => {
  const { x, y } = project(lng, lat);
  return x.toFixed(2) + ',' + y.toFixed(2);
}).join(' ');
const drawMapBackdrop = () => {
  const group = svg.querySelector('.schematic-land');
  group.append(mapMarkup('polygon', { class: 'schematic-sea', points: polyline([
    [14.9, 44.95], [15.25, 44.25], [15.5, 43.9], [16.4, 43.48], [16.86, 43.4],
    [17.53, 43.02], [17.65, 42.88], [18.09, 42.64], [18.53, 42.43], [18.94, 42.25],
    [19.09, 42.08], [19.35, 41.83], [19.55, 41.62], [14.9, 41.62]
  ]) }));
  const boundaries = [
    [[15.75,45.25],[16.36,45.06],[16.9,45.25],[17.6,45.20],[18.46,45.08],[18.8,45.10],[19.0,44.93],[19.37,44.88]],
    [[15.75,45.25],[15.73,44.75],[16.1,44.48],[16.3,44.15],[16.7,43.79],[17.39,43.30],[17.60,43.13],[17.65,42.88],[18.43,42.56]],
    [[19.37,44.88],[19.14,44.47],[19.35,44.1],[19.29,43.91],[19.58,43.59],[19.21,43.54],[18.66,43.29],[18.43,42.56]],
    [[19.21,43.54],[19.48,43.30],[19.72,43.27],[20.35,42.93]],
    [[18.83,46.15],[19.17,46.05],[19.55,46.17],[20.23,46.13],[20.80,45.9],[21.22,45.35],[21.55,44.56],[22.69,44.62]]
  ];
  for (const points of boundaries) group.append(mapMarkup('polyline', { class: 'schematic-border', points: polyline(points) }));
  const places = [
    ['HUNGARY', 17.75, 47.05], ['CROATIA', 16.65, 45.56], ['BOSNIA AND', 17.18, 44.55],
    ['HERZEGOVINA', 17.18, 44.39], ['SERBIA', 21.17, 44.43], ['MONTENEGRO', 19.18, 42.55],
    ['Adriatic Sea', 15.98, 42.68], ['↑ N', 22.48, 46.38]
  ];
  for (const [label, lng, lat] of places) {
    const { x, y } = project(lng, lat);
    group.append(mapMarkup('text', { x, y, class: label === 'Adriatic Sea' ? 'schematic-water-label' : 'schematic-country-label' }, label));
  }
};

const renderNetworkMap = () => {
  const positions = new Map(Object.entries(schematicStations).map(([name, coords]) => [normalizeSearch(name), coords]));
  for (const service of services) for (const stop of service.stops) {
    if (Number.isFinite(stop.longitude) && Number.isFinite(stop.latitude)) {
      positions.set(normalizeSearch(stop.station), [stop.longitude, stop.latitude]);
    }
  }
  const stopNamesOnMap = new Set(Object.keys(schematicStations));
  const edges = new Map();
  for (const service of services) {
    let previous = null;
    for (const stop of service.stops) {
      const coords = positions.get(normalizeSearch(stop.station));
      if (!coords) { previous = null; continue; }
      const point = project(...coords);
      if (!insideMap(point)) { previous = null; continue; }
      stationCoordinates[stop.station] = point;
      stopNamesOnMap.add(stop.station);
      if (previous) {
        const key = [previous.name, stop.station].sort().join('|');
        edges.set(key, [previous.point, point]);
      }
      previous = { name: stop.station, point };
    }
  }
  for (const name of Object.keys(schematicStations)) {
    const coords = positions.get(normalizeSearch(name));
    const point = project(...coords);
    if (insideMap(point)) stationCoordinates[name] = point;
  }
  const lines = [...edges.values()].map(([a, b]) => 'M' + a.x.toFixed(2) + ',' + a.y.toFixed(2) + 'L' + b.x.toFixed(2) + ',' + b.y.toFixed(2));
  svg.querySelector('.routes').replaceChildren(mapMarkup('path', { class: 'network-line', d: lines.join('') }));
  const mainLabels = new Map([
    ['subotica', [10, -16]], ['novi sad', [-100, -12]], ['petrovaradin', [12, -10]],
    ['beograd centar', [14, 25]], ['banja luka', [-105, 0]], ['doboj', [13, -13]],
    ['sarajevo', [14, 15]], ['mostar', [-87, 1]], ['ploce', [-52, 31]], ['nis', [16, 5]],
    ['bar', [13, 20]], ['podgorica', [15, -15]], ['szeged', [9, -10]], ['budapest-nyugati', [12, 3]]
  ]);
  const actualNames = new Set(services.flatMap((service) => service.stops.map((stop) => stop.station)));
  const seen = new Set();
  const nodes = [];
  for (const name of stopNamesOnMap) {
    const point = stationCoordinates[name];
    const normalized = normalizeSearch(name);
    if (!point || !actualNames.has(name) || seen.has(normalized)) continue;
    const { x, y } = point;
    const offset = mainLabels.get(normalized);
    const node = mapMarkup('g', { class: 'network-station' + (offset ? ' main-station' : ' local-station'), 'data-network-station': name });
    if (offset) {
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', 'Open station ' + name);
    }
    node.append(mapMarkup('title', {}, name));
    node.append(mapMarkup('circle', { cx: x, cy: y, r: offset ? 7 : 3.2 }));
    node.append(mapMarkup('text', { x: x + (offset?.[0] ?? 7), y: y + (offset?.[1] ?? -7) }, name));
    nodes.push(node);
    seen.add(normalized);
  }
  svg.querySelector('.stations').replaceChildren(...nodes);
};

const scheduleItineraryLabels = () => {
  if (!itineraryMapPoints.length || itineraryLayoutFrame !== null) return;
  itineraryLayoutFrame = requestAnimationFrame(() => {
    itineraryLayoutFrame = null;
    renderItineraryLabels();
  });
};

const renderItineraryLabels = () => {
  itineraryLabelLayer.replaceChildren();
  if (!itineraryMapPoints.length) return;
  const [viewX, viewY, viewW, viewH] = currentMapView();
  const scale = Math.min(svg.clientWidth / viewW, svg.clientHeight / viewH);
  if (!(scale > 0)) return;
  const units = (pixels) => pixels / scale;
  const edge = units(5), gap = units(9), boxGap = units(5);
  const visible = itineraryMapPoints.filter(({ point }) =>
    point.x >= viewX && point.x <= viewX + viewW && point.y >= viewY && point.y <= viewY + viewH);
  const occupied = visible.map(({ point }) => ({
    x: point.x - units(5), y: point.y - units(5), w: units(10), h: units(10)
  }));
  const score = (box) => occupied.reduce((sum, other) => sum +
    Math.max(0, Math.min(box.x + box.w + boxGap, other.x + other.w) - Math.max(box.x - boxGap, other.x)) *
    Math.max(0, Math.min(box.y + box.h + boxGap, other.y + other.h) - Math.max(box.y - boxGap, other.y)), 0);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  for (const { name, point, role } of visible) {
    const group = mapMarkup('g', { class: 'itinerary-label', 'data-label-role': role, 'data-station-label': name });
    const label = mapMarkup('text', { x: 0, y: 0, 'font-size': units(13) }, name);
    group.append(label);
    itineraryLabelLayer.append(group);
    let metrics = label.getBBox();
    if (metrics.width > viewW - edge * 2 - units(16)) {
      label.setAttribute('font-size', Math.max(units(9), units(13) * (viewW - edge * 2 - units(16)) / metrics.width));
      metrics = label.getBBox();
    }
    const w = metrics.width + units(12), h = metrics.height + units(6);
    const offsets = [
      [gap, -h - gap], [gap, gap], [-w - gap, -h - gap], [-w - gap, gap],
      [-w / 2, -h - gap], [-w / 2, gap], [gap, -h / 2], [-w - gap, -h / 2]
    ];
    for (const dy of [-2, 2, -3, 3, -4, 4]) {
      offsets.push([gap, dy * (h + boxGap)], [-w - gap, dy * (h + boxGap)], [-w / 2, dy * (h + boxGap)]);
    }
    const best = offsets.map(([dx, dy]) => {
      const x = clamp(point.x + dx, viewX + edge, viewX + viewW - w - edge);
      const y = clamp(point.y + dy, viewY + edge, viewY + viewH - h - edge);
      const distance = Math.hypot(x + w / 2 - point.x, y + h / 2 - point.y);
      return { x, y, w, h, score: score({ x, y, w, h }) * 100 + distance };
    }).reduce((best, box) => box.score < best.score ? box : best);
    occupied.push(best);
    const leader = mapMarkup('line', {
      x1: point.x, y1: point.y,
      x2: clamp(point.x, best.x, best.x + w), y2: clamp(point.y, best.y, best.y + h)
    });
    const rect = mapMarkup('rect', { x: best.x, y: best.y, width: w, height: h, rx: units(4) });
    label.setAttribute('x', best.x + units(6) - metrics.x);
    label.setAttribute('y', best.y + units(3) - metrics.y);
    group.prepend(leader, rect);
  }
};

const setItineraryMap = (points = []) => {
  itineraryMapPoints = points;
  frame.classList.toggle('itinerary-focused', points.length > 0);
  document.querySelector('[data-map-mode="network"]').hidden = !points.length;
  itineraryLabelLayer.replaceChildren();
  scheduleItineraryLabels();
};

const clipMapView = (x, y, w, h) => {
  x = Math.max(0, Math.min(mapWidth - w, x));
  y = Math.max(0, Math.min(mapHeight - h, y));
  svg.setAttribute('viewBox', [x, y, w, h].join(' '));
  const zoom = Math.round(mapWidth / w * 100);
  frame.dataset.zoom = String(zoom);
  readout.value = zoom + '%';
  scheduleItineraryLabels();
};
const currentMapView = () => svg.getAttribute('viewBox').split(/\s+/).map(Number);
const adjustMapView = (direction) => {
  if (direction === 'reset') {
    clipMapView(0, 0, mapWidth, mapHeight);
    return;
  }
  const [x, y, w, h] = currentMapView();
  if (direction === 'in' || direction === 'out') {
    const nextW = Math.max(mapWidth / 3.5, Math.min(mapWidth, w * (direction === 'in' ? .77 : 1.3)));
    const nextH = nextW * mapHeight / mapWidth;
    clipMapView(x + (w - nextW) / 2, y + (h - nextH) / 2, nextW, nextH);
  } else {
    const deltaX = direction === 'left' ? -.16 * w : direction === 'right' ? .16 * w : 0;
    const deltaY = direction === 'up' ? -.16 * h : direction === 'down' ? .16 * h : 0;
    clipMapView(x + deltaX, y + deltaY, w, h);
  }
};

export const getServiceStops = (service) => service.stops.map((stop) => ({
  ...stop,
  coordinates: stationCoordinates[stop.station] || null
}));

// Use service path points instead of SVG route lengths so partial services do not
// accidentally highlight an entire shared corridor.
export const getServicePath = (service) => (service.path_points || service.stops.map((stop) => stop.station))
  .map((station) => ({ station, coordinates: stationCoordinates[station] || null }))
  .filter((point) => point.coordinates);

const getPathD = (service) => getServicePath(service)
  .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.coordinates.x} ${point.coordinates.y}`)
  .join(' ');

const getSegmentPathD = (service, from, to) => {
  const path = getServicePath(service);
  const start = path.findIndex((point) => point.station === from);
  const end = path.findIndex((point) => point.station === to);
  if (start === -1 || end === -1) return getPathD(service);
  const segment = start <= end ? path.slice(start, end + 1) : path.slice(end, start + 1).reverse();
  return segment
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.coordinates.x} ${point.coordinates.y}`)
    .join(' ');
};

export const getServiceProgressPoint = (service, progress) => {
  const points = getServicePath(service).map((point) => point.coordinates);
  if (!points.length) return null;
  if (points.length === 1) return points[0];
  const segments = points.slice(1).map((point, index) => {
    const previous = points[index];
    return { previous, point, length: Math.hypot(point.x - previous.x, point.y - previous.y) };
  });
  const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0);
  let target = Math.max(0, Math.min(1, progress)) * totalLength;
  for (const segment of segments) {
    if (target <= segment.length) {
      const ratio = segment.length ? target / segment.length : 0;
      return {
        x: segment.previous.x + ((segment.point.x - segment.previous.x) * ratio),
        y: segment.previous.y + ((segment.point.y - segment.previous.y) * ratio)
      };
    }
    target -= segment.length;
  }
  return points.at(-1);
};

const zoomToPoints = (points) => {
  if (!points.length) return;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = Math.min(mapWidth, Math.max(420, maxX - minX + 160, (maxY - minY + 140) * mapWidth / mapHeight));
  const h = w * mapHeight / mapWidth;
  clipMapView((minX + maxX - w) / 2, (minY + maxY - h) / 2, w, h);
};

const zoomToService = (service) => zoomToPoints(getServicePath(service).map((point) => point.coordinates));


const aliasPhrases = [
  ['novi belgrade', 'novi beograd'],
  ['new belgrade', 'novi beograd'],
  ['belgrade', 'beograd'],
  ['belgrad', 'beograd'],
  ['nish', 'nis'],
  ['pozega', 'pozega'],
  ['uzice', 'uzice'],
  ['zajecar', 'zajecar'],
  ['subotica', 'subotica']
];

export const normalizeSearch = (text) => {
  let normalized = String(text ?? '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  for (const [alias, canonical] of aliasPhrases) {
    normalized = normalized.replace(new RegExp(`\\b${alias}\\b`, 'g'), canonical);
  }
  return normalized.replace(/\bbg\b/g, 'beograd').replace(/\s+/g, ' ');
};

const typeLabel = (type = 'scheduled') => String(type || 'scheduled').replace(/\b\w/g, (letter) => letter.toUpperCase());
const serviceType = (service) => service.service_type || service.route_short_name || service.route_long_name || service.source || 'scheduled';
const stopNames = (service) => service.stops.map((stop) => stop.station);
const uniqueStations = () => [...new Set(services.flatMap((service) => stopNames(service)))].sort((a, b) => a.localeCompare(b));
const reachabilityTransferPenaltyMinutes = 15;
const unusualTransferThreshold = 4;
const journeySearchModes = {
  fastest: { maxTransfers: 3, maxStates: 7500, maxQueueSize: 7500, timeoutMs: 1500, maxJourneyMinutes: 36 * 60, yieldEvery: 2500, allowOvernight: true, allowStationRevisits: false, rankBy: 'time' },
  all: { maxTransfers: 10, maxStates: 150000, maxQueueSize: 75000, timeoutMs: 5000, maxJourneyMinutes: Infinity, yieldEvery: 2500, allowOvernight: true, allowStationRevisits: true, rankBy: 'transfers' },
  exhaustive: { maxTransfers: Infinity, maxStates: Infinity, maxQueueSize: Infinity, timeoutMs: Infinity, maxJourneyMinutes: Infinity, yieldEvery: 1000, allowOvernight: true, allowStationRevisits: true, rankBy: 'transfers' }
};
const stopDeparture = (stop) => stop.departure ?? stop.time ?? null;
const stopArrival = (stop) => stop.arrival ?? stop.time ?? null;
const formatTime = (time) => time || 'time unknown';
const minutesFromMidnight = (time) => {
  if (!time) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return Number.isFinite(hours) && Number.isFinite(minutes) ? (hours * 60) + minutes : null;
};
const minutesBetween = (departure, arrival, { allowOvernight = false } = {}) => {
  const departureMinutes = minutesFromMidnight(departure);
  const arrivalMinutes = minutesFromMidnight(arrival);
  if (departureMinutes === null || arrivalMinutes === null) return null;
  const duration = arrivalMinutes >= departureMinutes || !allowOvernight
    ? arrivalMinutes - departureMinutes
    : (arrivalMinutes + 1440) - departureMinutes;
  return duration >= 0 ? duration : null;
};
const durationLabel = (minutes) => Number.isFinite(minutes) ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : 'time unknown';
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const yieldToBrowser = () => new Promise((resolve) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
  else setTimeout(resolve, 0);
});
const searchModeLabel = (mode) => ({ fastest: 'Fastest', all: 'All valid routes', exhaustive: 'Exhaustive search' })[mode] || 'Fastest';
const padDatePart = (value) => String(value).padStart(2, '0');
const localIsoDate = (date = new Date()) => `${date.getFullYear()}-${padDatePart(date.getMonth() + 1)}-${padDatePart(date.getDate())}`;
const parseLocalIsoDate = (dateValue) => {
  const [year, month, day] = dateValue.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const todayIsoDate = () => localIsoDate(new Date());
const gtfsDateKey = (dateValue) => dateValue.replaceAll('-', '');
const addDays = (dateValue, days) => {
  const date = parseLocalIsoDate(dateValue);
  date.setDate(date.getDate() + days);
  return localIsoDate(date);
};
const displayJourneyDate = (dateValue) => {
  const date = parseLocalIsoDate(dateValue);
  const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' }).format(date);
  return `${weekday}, ${dateValue}`;
};

const calendarIndexKey = (serviceId, dateKey) => `${serviceId}|${dateKey}`;
const indexCalendarDates = () => {
  calendarDateIndex = new Map();
  gtfsCoverageEnd = null;
  for (const entry of calendarDates) {
    const key = calendarIndexKey(entry.service_id, entry.date);
    if (!calendarDateIndex.has(key)) calendarDateIndex.set(key, []);
    calendarDateIndex.get(key).push(entry);
    if (String(entry.exception_type) === '1' && (!gtfsCoverageEnd || entry.date > gtfsCoverageEnd)) gtfsCoverageEnd = entry.date;
  }
};

const gtfsServiceOperatesOnDate = (service, dateValue) => {
  const entries = calendarDateIndex.get(calendarIndexKey(service.service_calendar_id, gtfsDateKey(dateValue))) || [];
  const isCancelled = entries.some((entry) => String(entry.exception_type) === '2');
  const isAdded = entries.some((entry) => String(entry.exception_type) === '1');
  return isAdded && !isCancelled;
};

const serviceOperatesOnDate = (service, dateValue) => {
  if (hasOperatorDates(service)) {
    if (!matchesOperatorDate(service, dateValue)) return false;
    const alternatives = service.fallback_to_gtfs
      ? gtfsServicesByFallbackKey.get(operatorFallbackKey(service)) || []
      : [];
    return !alternatives.some((other) => gtfsServiceOperatesOnDate(other, dateValue));
  }
  if (!service.service_calendar_id) return dateValue <= '2026-12-12';
  return gtfsServiceOperatesOnDate(service, dateValue);
};

const timetableCoverageNotice = (dateValue) => {
  if (!gtfsCoverageEnd) return '<p class="timetable-warning" role="status">The main timetable could not be loaded. Check with the operator.</p>';
  if (gtfsDateKey(dateValue) <= gtfsCoverageEnd) return '';
  return `<p class="timetable-warning" role="status">The main timetable only runs through <strong>${isoDateFromGtfsKey(gtfsCoverageEnd)}</strong>. Some operator schedules are separate. Missing results do not mean trains are cancelled.</p>`;
};

const calendarInfoForDate = (dateValue) => {
  const matches = calendarDates.filter((entry) => entry.date === gtfsDateKey(dateValue));
  const activeServiceIds = new Set(matches.filter((entry) => String(entry.exception_type) === '1').map((entry) => entry.service_id));
  for (const entry of matches) if (String(entry.exception_type) === '2') activeServiceIds.delete(entry.service_id);
  const previousDate = addDays(dateValue, -1);
  const activeServicesOnDate = services.filter((service) => serviceOperatesOnDate(service, dateValue) || (service.stops.some((stop) => (minutesFromMidnight(stopDeparture(stop)) ?? 0) >= 1440) && serviceOperatesOnDate(service, previousDate))).length;
  return {
    activeServiceIds,
    activeServicesOnDate,
    filteredServices: Math.max(0, services.length - activeServicesOnDate),
    calendarMatches: matches.length
  };
};

const nearestAvailableDates = (dateValue, limit = 2, { networkScope = defaultNetworkCoverage() } = {}) => {
  if (!calendarDates.length) return [];
  const requested = gtfsDateKey(dateValue);
  const serviceIdsForScope = new Set(services
    .filter((service) => serviceInNetworkScope(service, networkScope))
    .map((service) => service.service_calendar_id));
  const candidates = [...new Set(calendarDates
    .filter((entry) => String(entry.exception_type) === '1' && entry.date >= requested && serviceIdsForScope.has(entry.service_id))
    .map((entry) => `${entry.date.slice(0, 4)}-${entry.date.slice(4, 6)}-${entry.date.slice(6, 8)}`))]
    .sort()
    .slice(0, limit);
  console.log('nearest available dates resolved', { requested: dateValue, networkScope, limit, candidates });
  return candidates;
};

const routeDateSummary = (calendarInfo, dateValue) => `
  <div class="date-summary">
    <p><strong>Selected date:</strong> ${displayJourneyDate(dateValue)}</p>
    <p><strong>Trains checked:</strong> ${calendarInfo.activeServicesOnDate}</p>
  </div>
`;

const searchStatsSummary = () => lastJourneySearchStats ? `
  <details class="advanced-details">
    <summary>Search details</summary>
    <div class="search-stats">
      <p><strong>Stops checked:</strong> ${lastJourneySearchStats.statesExplored}</p>
      <p><strong>Possible next trains:</strong> ${lastJourneySearchStats.queueSize}</p>
      <p><strong>Stations in search:</strong> ${lastJourneySearchStats.graphNodes}</p>
      <p><strong>Search limited:</strong> ${lastJourneySearchStats.truncationReason || 'no'}</p>
      <p><strong>Time limit reached:</strong> ${lastJourneySearchStats.timedOut ? 'yes' : 'no'}</p>
    </div>
  </details>
` : '';

const serviceMatches = (service, query) => {
  const normalizedQuery = normalizeSearch(query);
  if (!normalizedQuery) return true;
  const haystack = normalizeSearch([service.train_number, service.origin, service.destination, service.name, ...stopNames(service)].join(' '));
  return haystack.includes(normalizedQuery);
};


const listItems = (items, emptyLabel = 'None shown') => items.length
  ? `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
  : `<p>${emptyLabel}</p>`;

const stationCountries = new Map([
  ['Sarajevo', 'Bosnia and Herzegovina'],
  ['Alipašin Most', 'Bosnia and Herzegovina'],
  ['Binježevo', 'Bosnia and Herzegovina'],
  ['Blažuj', 'Bosnia and Herzegovina'],
  ['Briješće', 'Bosnia and Herzegovina'],
  ['Buzići', 'Bosnia and Herzegovina'],
  ['Buča Potok', 'Bosnia and Herzegovina'],
  ['Dobrinje', 'Bosnia and Herzegovina'],
  ['Drivuša', 'Bosnia and Herzegovina'],
  ['Gora', 'Bosnia and Herzegovina'],
  ['Hadžići', 'Bosnia and Herzegovina'],
  ['Ilidža', 'Bosnia and Herzegovina'],
  ['Ilijaš Grad', 'Bosnia and Herzegovina'],
  ['Konjic', 'Bosnia and Herzegovina'],
  ['Jablanica Grad', 'Bosnia and Herzegovina'],
  ['Drežnica Stara', 'Bosnia and Herzegovina'],
  ['Janjići', 'Bosnia and Herzegovina'],
  ['Kakanj', 'Bosnia and Herzegovina'],
  ['Lašva', 'Bosnia and Herzegovina'],
  ['Lješevo', 'Bosnia and Herzegovina'],
  ['Modrinje', 'Bosnia and Herzegovina'],
  ['Mostar', 'Bosnia and Herzegovina'],
  ['Pazarić', 'Bosnia and Herzegovina'],
  ['Podlugovi', 'Bosnia and Herzegovina'],
  ['Porječani', 'Bosnia and Herzegovina'],
  ['Rajlovac', 'Bosnia and Herzegovina'],
  ['Reljevo', 'Bosnia and Herzegovina'],
  ['Roščevina', 'Bosnia and Herzegovina'],
  ['Semizovac', 'Bosnia and Herzegovina'],
  ['Stari Ilijaš', 'Bosnia and Herzegovina'],
  ['Visoko', 'Bosnia and Herzegovina'],
  ['Vogošća', 'Bosnia and Herzegovina'],
  ['Zavidovići', 'Bosnia and Herzegovina'],
  ['Žitomislići', 'Bosnia and Herzegovina'],
  ['Žepče', 'Bosnia and Herzegovina'],
  ['Čapljina', 'Bosnia and Herzegovina'],
  ['Ćatići', 'Bosnia and Herzegovina'],
  ['Metković', 'Croatia'],
  ['Ploče', 'Croatia'],
  ['Bar', 'Montenegro'],
  ['Podgorica', 'Montenegro'],
  ['Golubovci', 'Montenegro'],
  ['Sutomore', 'Montenegro'],
  ['Bijelo Polje', 'Montenegro'],
  ['Kolašin', 'Montenegro'],
  ['Mojkovac', 'Montenegro'],
  ['Röszke', 'Hungary'],
  ['Szeged', 'Hungary'],
  ['Budapest-Nyugati', 'Hungary'],
  ['Szentmihálytelek', 'Hungary'],
  ['Skopje', 'North Macedonia'],
  ['Zenica', 'Bosnia and Herzegovina'],
  ['Doboj', 'Bosnia and Herzegovina'],
  ['Banja Luka', 'Bosnia and Herzegovina'],
  ['Tuzla', 'Bosnia and Herzegovina'],
  ['Maglaj', 'Bosnia and Herzegovina']
]);

const stationCountry = (station) => stationCountries.get(station) || 'Serbia';

const serviceCountries = (service) => new Set(service.countries?.length ? service.countries : stopNames(service).map(stationCountry));
const defaultNetworkCoverage = () => ({
  countries: new Set(['Serbia', 'Bosnia and Herzegovina', 'Croatia', 'Hungary', 'Montenegro']),
  includeInternational: true
});
const selectedNetworkCoverage = () => ({
  countries: new Set([...document.querySelectorAll('.network-country:checked')].map((input) => input.value)),
  includeInternational: document.querySelector('#include-international-services')?.checked ?? true
});
const normalizeNetworkScope = (networkScope = defaultNetworkCoverage()) => {
  if (typeof networkScope !== 'string') return networkScope;
  if (networkScope === 'serbia') return { countries: new Set(['Serbia']), includeInternational: false };
  if (networkScope === 'bosnia') return { countries: new Set(['Bosnia and Herzegovina']), includeInternational: false };
  return defaultNetworkCoverage();
};
const serviceInNetworkScope = (service, networkScope = defaultNetworkCoverage()) => {
  const scope = normalizeNetworkScope(networkScope);
  const countries = serviceCountries(service);
  if (!scope.includeInternational && countries.size > 1) return false;
  return [...countries].every((country) => scope.countries.has(country));
};
const networkCoverageLabel = (networkScope = defaultNetworkCoverage()) => {
  const scope = normalizeNetworkScope(networkScope);
  const countries = [...scope.countries];
  return `${countries.length ? countries.join(', ') : 'No countries selected'}${scope.includeInternational ? ' · cross-border trains included' : ' · domestic trains only'}`;
};

const stationRole = (station, stationServices) => {
  if (transferHubs.has(station)) return 'Major railway hub';
  if (stationServices.length >= 12) return 'Key interchange station';
  if (stationServices.length >= 4) return 'Regional rail station';
  return 'Passenger railway station';
};

const stationTransferImportance = (station, serviceCount, directDestinationCount, corridorCount) => {
  if (transferHubs.has(station) || corridorCount >= 3 || directDestinationCount >= 12) return 'Major interchange';
  if (serviceCount >= 6 || directDestinationCount >= 6) return 'Regional transfer point';
  if (directDestinationCount >= 3) return 'Local connection point';
  return 'Terminal or local stop';
};

const stationServices = (station) => services.filter((service) => stopNames(service).includes(station));

const buildStationConnectivity = () => {
  stationConnectivity = new Map();
  for (const service of services) {
    const stops = stopNames(service);
    for (const station of stops) {
      if (!stationConnectivity.has(station)) stationConnectivity.set(station, new Set());
      for (const destination of stops) {
        if (destination !== station) stationConnectivity.get(station).add(destination);
      }
    }
  }
};

const stationDirectDestinations = (station) => [...(stationConnectivity.get(station) || new Set())]
  .sort((a, b) => a.localeCompare(b));

const atlasWelcomeState = () => `
  <article class="atlas-welcome-card">
    <p class="panel-eyebrow">Start exploring</p>
    <h3>Atlas mode</h3>
    <p>Select a station on the map to open its profile, or use search to find a station, route, corridor or train.</p>
    <ul>
      <li>Station profiles show country, routes, departures and connected destinations.</li>
      <li>Station cards highlight important places in the loaded timetable.</li>
      <li>Train services stay available as a secondary route layer.</li>
    </ul>
  </article>
`;


const routeIdentifiers = (service) => (service.route_ids || [service.route_id]).filter(Boolean);

const renderAtlasDashboard = () => {
  if (!atlasDashboard) return;
  const stations = uniqueStations();
  const countries = new Map();
  for (const station of stations) {
    const country = stationCountry(station);
    countries.set(country, (countries.get(country) || 0) + 1);
  }
  const routeCount = new Set(services.flatMap(routeIdentifiers)).size;
  const hubCount = stations.filter((station) => transferHubs.has(station)).length;
  const countryCards = [...countries.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([country, count]) => `<div><strong>${count}</strong><span>${country}</span></div>`)
    .join('');
  atlasDashboard.innerHTML = `
    <section class="atlas-dashboard-card">
      <div class="atlas-dashboard-header">
        <span>Atlas mode</span>
        <strong>${stations.length} stations · ${routeCount} corridors</strong>
      </div>
      <div class="atlas-tool-grid">
        <div><strong>Station search</strong><span>Find stations and open profile cards</span></div>
        <div><strong>Route search</strong><span>Search corridors or train numbers</span></div>
        <div><strong>Station information</strong><span>Departures, operators and direct destinations</span></div>
      </div>
      <div class="country-stat-grid">${countryCards}<div><strong>${hubCount}</strong><span>transfer hubs</span></div></div>
    </section>
  `;
};

const recordStationVisit = (station) => {
  if (!station) return;
  visitedStations.add(station);
  saveVisitedSet('jugorail.visitedStations', visitedStations);
  renderAtlasDashboard();
};

const recordRouteVisit = (service) => {
  routeIdentifiers(service).forEach((routeId) => visitedRoutes.add(routeId));
  saveVisitedSet('jugorail.visitedRoutes', visitedRoutes);
  renderAtlasDashboard();
};

const renderStationProfile = (station) => {
  recordStationVisit(station);
  const stationServiceList = stationServices(station);
  const directDestinations = stationDirectDestinations(station);
  const transferRoutes = stationServiceList
    .filter((service) => transferHubs.has(station) || stopNames(service).some((stop) => transferHubs.has(stop) && stop !== station))
    .map((service) => `${service.train_number} · ${service.origin} → ${service.destination}`)
    .slice(0, 12);
  const corridors = [...new Set(stationServiceList.flatMap((service) => service.route_ids || [service.route_id]).filter(Boolean))].sort();
  const transferImportance = stationTransferImportance(station, stationServiceList.length, directDestinations.length, corridors.length);
  const nextDepartures = stationServiceList
    .map((service) => {
      const stop = service.stops.find((item) => item.station === station);
      const departure = stopDeparture(stop);
      return departure ? { service, departure, departureMinutes: minutesFromMidnight(departure) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.departureMinutes - b.departureMinutes)
    .slice(0, 8);
  serviceDetail.innerHTML = `
    <article class="station-profile-card station-profile-upgraded">
      <div class="station-photo-placeholder" aria-label="Station photo placeholder"><span>Station photo</span></div>
      <div class="station-profile-title">
        <p class="panel-eyebrow">Station profile</p>
        <h3>${station}</h3>
        <p>${stationRole(station, stationServiceList)} · ${stationCountry(station)}</p>
      </div>
      <dl class="station-profile-meta station-profile-stats">
        <div><dt>Country</dt><dd>${stationCountry(station)}</dd></div>
        <div><dt>Role</dt><dd>${stationRole(station, stationServiceList)}</dd></div>
        <div><dt>Services</dt><dd>${stationServiceList.length}</dd></div>
        <div><dt>Direct destinations</dt><dd>${directDestinations.length}</dd></div>
        <div><dt>Connected corridors</dt><dd>${corridors.length}</dd></div>
        <div><dt>Transfer importance</dt><dd>${transferImportance}</dd></div>
      </dl>
      <div class="station-profile-actions" aria-label="Station exploration actions">
        <button type="button" data-station-action="direct" data-station-name="${station}">Show direct destinations</button>
        <button type="button" data-station-action="one-transfer" data-station-name="${station}">Show destinations with 1 transfer</button>
        <button type="button" data-station-action="two-transfer" data-station-name="${station}">Show destinations with 2 transfers</button>
        <button type="button" data-station-action="travel-time" data-station-name="${station}">Show reachability by time</button>
      </div>
      <section><h4>Next departures</h4>${listItems(nextDepartures.map(({ service, departure }) => `${departure} · ${service.train_number} · ${service.origin} → ${service.destination}`), 'No departures available right now.')}</section>
      <section><h4>Trains through this station</h4>${listItems(stationServiceList.map((service) => `${service.train_number} · ${service.origin} → ${service.destination}`).slice(0, 16), 'No trains available for this station.')}</section>
      <section><h4>Direct destinations</h4><p class="connectivity-count">${directDestinations.length} reachable without transfer</p>${listItems(directDestinations, 'No direct destinations available.')}</section>
      <section><h4>Transfer routes</h4>${listItems(transferRoutes, 'No transfer routes found.')}</section>
      <section><h4>Connected corridors</h4>${listItems(corridors, 'No corridors mapped for this station.')}</section>
    </article>
  `;
};

const renderDetail = (service) => {
  const hubs = stopNames(service).filter((station) => transferHubs.has(station));
  serviceDetail.innerHTML = `
    <h3>${service.train_number}</h3>
    <p class="detail-route">${service.origin} → ${service.destination}</p>
    <p><span class="badge">${typeLabel(serviceType(service))}</span> ${service.operator}</p>
    <p><strong>Transfers on route:</strong> ${hubs.length ? hubs.join(', ') : 'None shown on schematic'}</p>
    <ol class="stop-list">
      ${service.stops.map((stop) => `<li>${stop.station}<span>arr ${formatTime(stopArrival(stop))} · dep ${formatTime(stopDeparture(stop))}</span></li>`).join('')}
    </ol>
    ${service.service_notice ? `<p class="service-note">${service.service_notice}</p>` : ''}
    <p class="service-note">Use this stop list to understand where the train runs and where transfers may be possible.</p>
  `;
};


const renderStationCards = (visibleServices, query) => {
  const normalizedQuery = normalizeSearch(query);
  const stationCounts = new Map();
  for (const service of (normalizedQuery ? visibleServices : services)) {
    for (const station of stopNames(service)) {
      stationCounts.set(station, (stationCounts.get(station) || 0) + 1);
    }
  }
  const stations = [...stationCounts.entries()]
    .filter(([station]) => !normalizedQuery || normalizeSearch(station).includes(normalizedQuery))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8);
  stationList.innerHTML = stations.length ? stations.map(([station, count]) => `
    <button class="station-card" type="button" data-station-name="${station}">
      <strong>${station}</strong>
      <span>${stationDirectDestinations(station).length} direct destinations · ${count} services</span>
    </button>
  `).join('') : '<p class="no-results">No station cards match this search.</p>';
};

const renderServices = () => {
  renderAtlasDashboard();
  const query = serviceSearch.value.trim();
  const shouldShowDirectory = Boolean(query || selectedServiceIds.size || showServiceDirectory);
  if (!shouldShowDirectory) {
    serviceCount.textContent = 'Atlas mode · click the map or choose a station card.';
    renderStationCards(services, '');
    serviceList.innerHTML = `<li class="atlas-welcome-list">${atlasWelcomeState()}<p class="service-note">Train services stay secondary; use search or “Show train services” when you need timetable records.</p></li>`;
    serviceDetail.innerHTML = '<p class="service-note">Atlas mode: click a station on the map to open its railway profile.</p>';
    return;
  }
  const visible = services.filter((service) => serviceMatches(service, query));
  serviceCount.textContent = visible.length === 1 ? '1 matching corridor/service record' : `${visible.length} matching corridor/service records`;
  renderStationCards(visible, query);
  serviceList.innerHTML = visible.map((service) => `
    <li>
      <button class="service-card${selectedServiceIds.has(service.service_id) ? ' selected' : ''}" type="button" data-service-id="${service.service_id}">
        <span class="service-name">${service.origin} → ${service.destination}</span>
        <span class="service-number">${service.train_number}</span>
        <span class="service-meta"><span class="badge">${typeLabel(serviceType(service))}</span>${service.stops.length} stops</span>
      </button>
    </li>
  `).join('');
  if (visible.length === 1 && !selectedServiceIds.size) renderDetail(visible[0]);
  if (!visible.length) {
    serviceList.innerHTML = '<li class="no-results">No matching corridors or services found. Try Beograd, Novi Sad, Niš, Subotica, Re2101.</li>';
    serviceDetail.innerHTML = '<p>No matching stations, corridors or services found. Try Beograd, Novi Sad, Niš, Subotica, Re2101.</p>';
  }
};

const drawServices = (legs, { zoom = true, stationPath = null } = {}) => {
  legs.forEach((leg) => recordRouteVisit(leg.service));
  selectedServiceIds = new Set(legs.map((leg) => leg.service.service_id));
  document.body.classList.toggle('service-selected', selectedServiceIds.size > 0);
  routeElements.forEach((route) => route.classList.toggle('selected-route', legs.some((leg) => (leg.service.route_ids || [leg.service.route_id]).filter(Boolean).includes(route.dataset.routeId))));
  servicePath.setAttribute('d', legs.map((leg) => getSegmentPathD(leg.service, leg.from, leg.to)).join(' '));
  serviceTrainLabel.textContent = '';
  const terminalNames = [legs[0].from, legs.at(-1).to];
  const transferNames = legs.slice(0, -1).map((leg) => leg.to);
  const keyStations = [[terminalNames[0], 'start'], [terminalNames[1], 'end'], ...transferNames.map((name) => [name, 'transfer'])];
  const markerPoints = [];
  const seen = new Set();
  for (const [name, role] of keyStations) {
    const key = normalizeSearch(name);
    const point = stationCoordinates[name];
    if (!point || seen.has(key)) continue;
    seen.add(key);
    markerPoints.push({ name, point, role });
  }
  const markerNames = [...new Set([...(stationPath || []), ...terminalNames, ...transferNames, ...legs.flatMap((leg) => [leg.from, leg.to])])];
  serviceStopMarkers.replaceChildren(...markerPoints.map(({ name, point, role }) => {
    const marker = mapMarkup('circle', {
      class: 'itinerary-stop itinerary-stop-' + role, cx: point.x, cy: point.y, r: 7.5,
      'data-itinerary-stop': name
    });
    marker.append(mapMarkup('title', {}, name));
    return marker;
  }));
  setItineraryMap(markerPoints);
  if (zoom) zoomToPoints(markerNames.map((station) => stationCoordinates[station]).filter(Boolean));
  renderServices();
};

const drawSelectedService = (service) => {
  drawServices([{ service, from: service.stops[0].station, to: service.stops.at(-1).station }]);
  renderDetail(service);
};

const resetSelection = ({ showDirectory = false } = {}) => {
  serviceSearch.value = '';
  showServiceDirectory = showDirectory;
  selectedServiceIds = new Set();
  document.body.classList.remove('service-selected');
  routeElements.forEach((route) => route.classList.remove('selected-route'));
  servicePath.removeAttribute('d');
  serviceStopMarkers.innerHTML = '';
  serviceTrainLabel.textContent = '';
  setItineraryMap();
  adjustMapView('reset');
  serviceDetail.innerHTML = showDirectory ? '<p>Select a route or station to build your railway atlas profile.</p>' : atlasWelcomeState();
  renderServices();
};

const buildTimetableGraph = ({ serviceCalendarIds = null, allowOvernight = false, networkScope = defaultNetworkCoverage(), serviceFilter = null } = {}) => {
  const graph = new Map();
  const addEdge = (from, edge) => {
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from).push(edge);
  };
  for (const service of services) {
    if (serviceFilter && !serviceFilter(service)) continue;
    if (serviceCalendarIds !== null && service.service_calendar_id && !serviceCalendarIds.has(service.service_calendar_id)) continue;
    if (!serviceInNetworkScope(service, networkScope)) continue;
    for (let index = 0; index < service.stops.length - 1; index += 1) {
      const fromStop = service.stops[index];
      const toStop = service.stops[index + 1];
      const departure = stopDeparture(fromStop);
      const arrival = stopArrival(toStop);
      const travelMinutes = minutesBetween(departure, arrival, { allowOvernight });
      if (travelMinutes === null) continue;
      const edge = {
        from: fromStop.station,
        to: toStop.station,
        service,
        departure,
        arrival,
        departureMinutes: minutesFromMidnight(departure),
        arrivalMinutes: minutesFromMidnight(arrival),
        travelMinutes
      };
      addEdge(fromStop.station, edge);
    }
  }
  return graph;
};

const alignedDepartureMinutes = (departureMinutes, minimumAbsoluteMinutes, allowOvernight) => {
  if (departureMinutes === null || minimumAbsoluteMinutes === null) return null;
  let aligned = departureMinutes;
  while (allowOvernight && aligned < minimumAbsoluteMinutes) aligned += 1440;
  return aligned >= minimumAbsoluteMinutes ? aligned : null;
};

const visitKey = (station, serviceId, absoluteMinutes, allowStationRevisits) => allowStationRevisits
  ? `${station}|${serviceId || 'start'}|${Math.floor((absoluteMinutes || 0) / 1440)}`
  : station;

const transferIsAllowed = (previousEdge, nextEdge, { allowOvernight = false } = {}) => {
  if (!previousEdge) return true;
  const previousArrival = previousEdge.absoluteArrivalMinutes ?? minutesFromMidnight(previousEdge.arrival);
  if (previousArrival === null) return false;
  const requiredDeparture = previousEdge.service.service_id === nextEdge.service.service_id
    ? previousArrival
    : previousArrival + transferBufferMinutes(nextEdge.from);
  return alignedDepartureMinutes(nextEdge.departureMinutes, requiredDeparture, allowOvernight) !== null;
};

const groupEdgesIntoSegments = (edges) => {
  if (!edges.length) return [];
  const segments = [];
  for (const edge of edges) {
    const previous = segments.at(-1);
    if (previous && previous.service.service_id === edge.service.service_id && previous.to === edge.from) {
      previous.to = edge.to;
      previous.arrival = edge.arrival;
      previous.absoluteArrivalMinutes = edge.absoluteArrivalMinutes;
      previous.stations.push(edge.to);
    } else {
      segments.push({
        service: edge.service,
        from: edge.from,
        to: edge.to,
        departure: edge.departure,
        arrival: edge.arrival,
        absoluteDepartureMinutes: edge.absoluteDepartureMinutes,
        absoluteArrivalMinutes: edge.absoluteArrivalMinutes,
        stations: [edge.from, edge.to]
      });
    }
  }
  return segments;
};

const stationPathFromEdges = (edges) => edges.reduce((stations, edge, index) => {
  if (index === 0) stations.push(edge.from);
  stations.push(edge.to);
  return stations;
}, []);

const journeyTiming = (edges, { allowOvernight = false } = {}) => {
  const firstDeparture = edges[0]?.departure || null;
  const lastArrival = edges.at(-1)?.arrival || null;
  return {
    firstDeparture,
    lastArrival,
    totalMinutes: minutesBetween(firstDeparture, lastArrival, { allowOvernight })
  };
};

const journeySummary = (edges, segments, { totalMinutes = null, allowOvernight = false } = {}) => {
  const timing = journeyTiming(edges, { allowOvernight });
  return {
    ...timing,
    totalMinutes: totalMinutes ?? timing.totalMinutes,
    transferStations: segments.slice(0, -1).map((segment) => segment.to),
    trainNumbers: segments.map((segment) => segment.service.train_number),
    transfers: Math.max(0, segments.length - 1)
  };
};

const rankJourneyStates = (modeConfig) => (a, b) => modeConfig.rankBy === 'time'
  ? (a.elapsedMinutes - b.elapsedMinutes) || (a.transfers - b.transfers) || ((a.arrivalMinutes ?? Infinity) - (b.arrivalMinutes ?? Infinity)) || (a.stopCount - b.stopCount)
  : (a.transfers - b.transfers) || (a.elapsedMinutes - b.elapsedMinutes) || ((a.arrivalMinutes ?? Infinity) - (b.arrivalMinutes ?? Infinity)) || (a.stopCount - b.stopCount);


const daysBetweenDates = (fromDateValue, toDateValue) => Math.round((new Date(`${toDateValue}T00:00:00Z`) - new Date(`${fromDateValue}T00:00:00Z`)) / 86400000);
const isoDateFromGtfsKey = (dateKey) => `${dateKey.slice(0, 4)}-${dateKey.slice(4, 6)}-${dateKey.slice(6, 8)}`;

const operatingDeparture = (edge, minimumMinutes, dateValue, { firstLeg, sameRunDay, searchDays = 1 } = {}) => {
  if (edge.departureMinutes === null || minimumMinutes === null) return null;
  const firstDay = sameRunDay ?? Math.ceil((minimumMinutes - edge.departureMinutes) / 1440);
  const lastDay = sameRunDay ?? (firstLeg ? firstDay : firstDay + searchDays);
  for (let runDay = firstDay; runDay <= lastDay; runDay += 1) {
    const departure = runDay * 1440 + edge.departureMinutes;
    if (departure < minimumMinutes || (firstLeg && departure >= 1440)) break;
    if (serviceOperatesOnDate(edge.service, addDays(dateValue, runDay))) return { departure, runDay };
  }
  return null;
};

const findExhaustiveJourneyOptions = async (from, to, limit = 1, { calendarStats = {}, dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage(), onProgress = null } = {}) => {
  console.time('journey-search');
  const searchStartMs = nowMs();
  const graph = buildTimetableGraph({ allowOvernight: true, networkScope });
  const queue = [{ station: from, previousEdge: null, serviceId: null, transfers: 0, stopCount: 0, elapsedMinutes: 0, arrivalMinutes: null, firstDepartureMinutes: null, edges: [], visited: new Set([from]) }];
  const results = [];
  const bestArrival = new Map([[from, 0]]);
  let statesExplored = 0;
  let maxQueueSize = queue.length;
  let transfersUsed = 0;
  let discardedCalendarFiltering = 0;
  try {
    while (queue.length && results.length < limit) {
      queue.sort((a, b) => (a.arrivalMinutes ?? 0) - (b.arrivalMinutes ?? 0));
      maxQueueSize = Math.max(maxQueueSize, queue.length);
      const state = queue.shift();
      statesExplored += 1;
      if (statesExplored % journeySearchModes.exhaustive.yieldEvery === 0) {
        const progress = { statesExplored, routesFound: results.length, queueSize: queue.length, truncationReason: null };
        console.debug('journey-search progress', progress);
        onProgress?.(progress);
        await yieldToBrowser();
      }
      if (state.station === to && state.edges.length) {
        const segments = groupEdgesIntoSegments(state.edges);
        const summary = journeySummary(state.edges, segments, { totalMinutes: state.elapsedMinutes, allowOvernight: true });
        transfersUsed = Math.max(transfersUsed, summary.transfers);
        results.push({ ...state, ...summary, segments, stations: stationPathFromEdges(state.edges) });
        continue;
      }
      for (const edge of graph.get(state.station) || []) {
        const nextTransfers = state.serviceId && state.serviceId !== edge.service.service_id ? state.transfers + 1 : state.transfers;
        const requiredDeparture = state.previousEdge
          ? state.arrivalMinutes + (state.serviceId && state.serviceId !== edge.service.service_id ? transferBufferMinutes(edge.from) : 0)
          : 0;
        const scheduled = operatingDeparture(edge, requiredDeparture, dateValue, {
          firstLeg: !state.previousEdge,
          sameRunDay: state.serviceId === edge.service.service_id ? state.previousEdge?.runDay : undefined,
          searchDays: 7
        });
        if (!scheduled) {
          discardedCalendarFiltering += 1;
          continue;
        }
        const edgeDepartureMinutes = scheduled.departure;
        const edgeArrivalMinutes = edgeDepartureMinutes + edge.travelMinutes;
        if (edgeArrivalMinutes >= (bestArrival.get(edge.to) ?? Infinity)) continue;
        bestArrival.set(edge.to, edgeArrivalMinutes);
        const firstDepartureMinutes = state.firstDepartureMinutes ?? edgeDepartureMinutes;
        const absoluteEdge = { ...edge, runDay: scheduled.runDay, absoluteDepartureMinutes: edgeDepartureMinutes, absoluteArrivalMinutes: edgeArrivalMinutes };
        queue.push({
          station: edge.to,
          previousEdge: absoluteEdge,
          serviceId: edge.service.service_id,
          transfers: nextTransfers,
          stopCount: state.stopCount + 1,
          elapsedMinutes: edgeArrivalMinutes - firstDepartureMinutes,
          arrivalMinutes: edgeArrivalMinutes,
          firstDepartureMinutes,
          edges: [...state.edges, absoluteEdge],
          visited: new Set([...state.visited, edge.to])
        });
      }
    }
    return results;
  } finally {
    const searchTimeMs = Math.round((nowMs() - searchStartMs) * 10) / 10;
    lastJourneySearchStats = {
      graphNodes: graph.size,
      queueSize: queue.length,
      maxQueueSize,
      statesExplored,
      transfersUsed,
      resultCount: results.length,
      discardedTransferLimit: 0,
      discardedSearchLimit: 0,
      discardedOvernightAlignment: 0,
      discardedCalendarFiltering,
      activeServicesOnDate: calendarStats.activeServicesOnDate,
      filteredServices: calendarStats.filteredServices,
      calendarMatches: calendarStats.calendarMatches,
      searchTimeMs,
      truncated: false,
      timedOut: false,
      truncationReason: null
    };
    console.info('journey-search stats', lastJourneySearchStats);
    console.timeEnd('journey-search');
  }
};

const directJourneyOptions = (graph, from, to, dateValue) => {
  const options = [];
  for (const start of graph.get(from) || []) {
    const run = operatingDeparture(start, 0, dateValue, { firstLeg: true });
    if (!run) continue;
    const edges = [];
    let next = start;
    let previousArrival = run.departure;
    const visitedStops = new Set([from]);
    while (next && !visitedStops.has(next.to)) {
      const departure = run.runDay * 1440 + next.departureMinutes;
      if (departure < previousArrival) break;
      const arrival = departure + next.travelMinutes;
      edges.push({ ...next, runDay: run.runDay, absoluteDepartureMinutes: departure, absoluteArrivalMinutes: arrival });
      if (next.to === to) {
        const segments = groupEdgesIntoSegments(edges);
        options.push({
          ...journeySummary(edges, segments, { totalMinutes: arrival - run.departure, allowOvernight: true }),
          elapsedMinutes: arrival - run.departure, arrivalMinutes: arrival, firstDepartureMinutes: run.departure,
          stopCount: edges.length, segments, stations: stationPathFromEdges(edges)
        });
        break;
      }
      visitedStops.add(next.to);
      previousArrival = arrival;
      next = (graph.get(next.to) || []).find((edge) => edge.service === start.service);
    }
  }
  return options;
};

// A lower bound using rail running time only; it never counts a connection as valid.
const remainingTravelLowerBounds = (graph, destination) => {
  const backwards = new Map();
  for (const edges of graph.values()) for (const edge of edges) {
    if (!backwards.has(edge.to)) backwards.set(edge.to, []);
    backwards.get(edge.to).push(edge);
  }
  const minutes = new Map([[destination, 0]]);
  const queue = [destination];
  while (queue.length) {
    const next = queue.shift();
    for (const edge of backwards.get(next) || []) {
      const value = minutes.get(next) + edge.travelMinutes;
      if (value >= (minutes.get(edge.from) ?? Infinity)) continue;
      minutes.set(edge.from, value);
      queue.push(edge.from);
    }
  }
  return minutes;
};

const findJourneyOptions = async (from, to, limit = 3, { serviceCalendarIds = null, mode = 'fastest', calendarStats = {}, dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage(), onProgress = null } = {}) => {
  if (mode === 'exhaustive') return findExhaustiveJourneyOptions(from, to, 1, { calendarStats, dateValue, networkScope, onProgress });
  console.time('journey-search');
  const searchStartMs = nowMs();
  const modeConfig = journeySearchModes[mode] || journeySearchModes.fastest;
  const previousDate = addDays(dateValue, -1);
  const followingDate = addDays(dateValue, 1);
  const graph = buildTimetableGraph({
    allowOvernight: modeConfig.allowOvernight,
    networkScope,
    serviceFilter: (service) => serviceOperatesOnDate(service, dateValue)
      || (modeConfig.allowOvernight && serviceOperatesOnDate(service, followingDate))
      || (service.stops.some((stop) => (minutesFromMidnight(stopDeparture(stop)) ?? 0) >= 1440)
          && serviceOperatesOnDate(service, previousDate))
  });
  const queue = [{ station: from, previousEdge: null, serviceId: null, transfers: 0, stopCount: 0, elapsedMinutes: 0, arrivalMinutes: null, firstDepartureMinutes: null, edges: [], visited: new Set([visitKey(from, null, 0, modeConfig.allowStationRevisits)]) }];
  const results = directJourneyOptions(graph, from, to, dateValue).sort(rankJourneyStates(modeConfig)).slice(0, limit);
  const bounds = remainingTravelLowerBounds(graph, to);
  const signatures = new Set(results.map((option) => option.trainNumbers.join('|') + '|' + option.firstDepartureMinutes));
  let statesExplored = 0;
  let maxQueueSize = queue.length;
  let transfersUsed = 0;
  let discardedTransferLimit = 0;
  let discardedSearchLimit = 0;
  let discardedOvernightAlignment = 0;
  let discardedCalendarFiltering = 0;
  let truncated = false;
  let timedOut = false;
  let truncationReason = null;
  try {
    while (queue.length && results.length < limit && statesExplored < modeConfig.maxStates) {
      if (nowMs() - searchStartMs >= modeConfig.timeoutMs) {
        discardedSearchLimit += queue.length;
        truncated = true;
        timedOut = true;
        truncationReason = 'timeout';
        break;
      }
      queue.sort((a, b) => {
        const estimate = (state) => state.elapsedMinutes + (bounds.get(state.station) ?? Infinity);
        return estimate(a) - estimate(b) || rankJourneyStates(modeConfig)(a, b);
      });
      if (queue.length > modeConfig.maxQueueSize) {
        discardedSearchLimit += queue.length - modeConfig.maxQueueSize;
        queue.length = modeConfig.maxQueueSize;
        truncated = true;
        truncationReason ||= 'queue-size';
      }
      maxQueueSize = Math.max(maxQueueSize, queue.length);
      const state = queue.shift();
      statesExplored += 1;
      if (statesExplored % modeConfig.yieldEvery === 0) {
        const progress = {
          statesExplored,
          routesFound: results.length,
          queueSize: queue.length,
          truncationReason
        };
        console.debug('journey-search progress', progress);
        onProgress?.(progress);
        await yieldToBrowser();
      }
      if (state.station === to && state.edges.length) {
        const segments = groupEdgesIntoSegments(state.edges);
        const summary = journeySummary(state.edges, segments, { totalMinutes: state.elapsedMinutes, allowOvernight: modeConfig.allowOvernight });
        transfersUsed = Math.max(transfersUsed, summary.transfers);
        const signature = summary.trainNumbers.join('|') + '|' + state.firstDepartureMinutes;
        if (!signatures.has(signature)) {
          signatures.add(signature);
          results.push({ ...state, ...summary, segments, stations: stationPathFromEdges(state.edges) });
        }
        continue;
      }
      for (const edge of graph.get(state.station) || []) {
        if (!bounds.has(edge.to)) continue;
        if (nowMs() - searchStartMs >= modeConfig.timeoutMs) {
          discardedSearchLimit += queue.length;
          truncated = true;
          timedOut = true;
          truncationReason = 'timeout';
          break;
        }
        if (!transferIsAllowed(state.previousEdge, edge, { allowOvernight: modeConfig.allowOvernight })) {
          discardedOvernightAlignment += 1;
          continue;
        }
        const nextTransfers = state.serviceId && state.serviceId !== edge.service.service_id ? state.transfers + 1 : state.transfers;
        if (nextTransfers > modeConfig.maxTransfers) {
          discardedTransferLimit += 1;
          continue;
        }
        if (state.previousEdge && state.arrivalMinutes === null) continue;
        const requiredDeparture = state.previousEdge
          ? state.arrivalMinutes + (state.serviceId && state.serviceId !== edge.service.service_id ? transferBufferMinutes(edge.from) : 0)
          : 0;
        const scheduled = operatingDeparture(edge, requiredDeparture, dateValue, {
          firstLeg: !state.previousEdge,
          sameRunDay: state.serviceId === edge.service.service_id ? state.previousEdge?.runDay : undefined,
          searchDays: modeConfig.allowOvernight ? 1 : 0
        });
        if (!scheduled) {
          discardedCalendarFiltering += 1;
          continue;
        }
        const edgeDepartureMinutes = scheduled.departure;
        const edgeArrivalMinutes = edgeDepartureMinutes + edge.travelMinutes;
        const firstDepartureMinutes = state.firstDepartureMinutes ?? edgeDepartureMinutes;
        if (firstDepartureMinutes === null) continue;
        const elapsedMinutes = edgeArrivalMinutes - firstDepartureMinutes;
        if (elapsedMinutes < 0 || elapsedMinutes > modeConfig.maxJourneyMinutes) continue;
        const nextVisited = new Set(state.visited);
        const nextVisitKey = visitKey(edge.to, edge.service.service_id, edgeArrivalMinutes, modeConfig.allowStationRevisits);
        if (nextVisited.has(nextVisitKey)) continue;
        nextVisited.add(nextVisitKey);
        const absoluteEdge = { ...edge, runDay: scheduled.runDay, absoluteDepartureMinutes: edgeDepartureMinutes, absoluteArrivalMinutes: edgeArrivalMinutes };
        queue.push({
          station: edge.to,
          previousEdge: absoluteEdge,
          serviceId: edge.service.service_id,
          transfers: nextTransfers,
          stopCount: state.stopCount + 1,
          elapsedMinutes,
          arrivalMinutes: edgeArrivalMinutes,
          firstDepartureMinutes,
          edges: [...state.edges, absoluteEdge],
          visited: nextVisited
        });
      }
    }
    if (queue.length && statesExplored >= modeConfig.maxStates) {
      discardedSearchLimit += queue.length;
      truncated = true;
      truncationReason ||= 'state-limit';
    }
    return results
      .sort(rankJourneyStates(modeConfig))
      .slice(0, limit);
  } finally {
    const searchTimeMs = Math.round((nowMs() - searchStartMs) * 10) / 10;
    lastJourneySearchStats = {
      graphNodes: graph.size,
      queueSize: queue.length,
      maxQueueSize,
      statesExplored,
      transfersUsed,
      resultCount: results.length,
      discardedTransferLimit,
      discardedSearchLimit,
      discardedOvernightAlignment,
      discardedCalendarFiltering,
      activeServicesOnDate: calendarStats.activeServicesOnDate,
      filteredServices: calendarStats.filteredServices,
      calendarMatches: calendarStats.calendarMatches,
      searchTimeMs,
      truncated,
      timedOut,
      truncationReason
    };
    console.info('journey-search stats', lastJourneySearchStats);
    console.timeEnd('journey-search');
  }
};

let currentJourneyOptions = [];

const journeyOptionTitle = (index) => index === 0 ? 'Fastest route' : `Alternative route ${index + 1}`;

const transferDuration = (segment, nextSegment) => {
  if (!nextSegment) return null;
  if (Number.isFinite(segment.absoluteArrivalMinutes) && Number.isFinite(nextSegment.absoluteDepartureMinutes)) {
    return Math.max(0, nextSegment.absoluteDepartureMinutes - segment.absoluteArrivalMinutes);
  }
  return minutesBetween(segment.arrival, nextSegment.departure, { allowOvernight: true });
};

const renderJourneyTimeline = (option) => option.segments.map((segment, segmentIndex) => {
  const nextSegment = option.segments[segmentIndex + 1];
  const transferMinutes = transferDuration(segment, nextSegment);
  const transferLabel = !Number.isFinite(transferMinutes) ? 'Wait unknown'
    : transferMinutes < 60 ? transferMinutes + ' min wait' : durationLabel(transferMinutes) + ' wait';
  const tightConnection = Number.isFinite(transferMinutes) && transferMinutes < 15;
  const clock = (time, minutes) => {
    const parsed = /^([0-9]+):([0-9]{2})/.exec(time || '');
    const relativeMinutes = Number.isFinite(minutes) ? minutes
      : parsed ? Number(parsed[1]) * 60 + Number(parsed[2]) : null;
    if (!Number.isFinite(relativeMinutes)) return 'time unknown';
    const dayOffset = Math.floor(relativeMinutes / 1440);
    const hour = Math.floor(relativeMinutes / 60) % 24;
    const minute = relativeMinutes % 60;
    return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
      + (dayOffset > 0 ? ' <small>+' + dayOffset + (dayOffset === 1 ? ' day' : ' days') + '</small>' : '');
  };
  const train = segment.service.train_number || 'number not listed';
  return `
    <div class="timeline-leg">
      <div class="timeline-stop timeline-origin"><time>${clock(segment.departure, segment.absoluteDepartureMinutes)}</time><strong>${segment.from}</strong></div>
      <div class="timeline-train"><span aria-hidden="true">↓</span><strong>Train ${train}</strong></div>
      <div class="timeline-stop timeline-destination"><time>${clock(segment.arrival, segment.absoluteArrivalMinutes)}</time><strong>${segment.to}</strong></div>
      ${nextSegment ? `<div class="timeline-transfer${tightConnection ? ' connection-tight' : ''}">
        <strong>Change at ${segment.to} · ${transferLabel}</strong>
        <span>${clock(segment.arrival, segment.absoluteArrivalMinutes)} arrival → ${clock(nextSegment.departure, nextSegment.absoluteDepartureMinutes)} departure · Train ${nextSegment.service.train_number || 'number not listed'}</span>
        ${tightConnection ? '<small>Short connection. Check with the operator before travel.</small>' : ''}
      </div>` : ''}
    </div>
  `;
}).join('');

const renderJourneyOption = (option, index) => `
  <button class="journey-card itinerary-card${index === 0 ? ' selected' : ''}" type="button" data-option-index="${index}" aria-pressed="${index === 0}">
    <div class="itinerary-card-header">
      <h3>${journeyOptionTitle(index)}</h3>
      <span>${option.transfers === 0 ? 'Direct' : `${option.transfers} transfer${option.transfers === 1 ? '' : 's'}`}</span>
    </div>
    <div class="journey-timeline">
      ${renderJourneyTimeline(option)}
    </div>
    <dl class="itinerary-summary">
      <div><dt>Travel time</dt><dd>${durationLabel(option.totalMinutes)}</dd></div>
      <div><dt>Transfers</dt><dd>${option.transfers}</dd></div>
      <div><dt>Train numbers</dt><dd>${option.trainNumbers.join(' + ')}</dd></div>
    </dl>
  </button>
`;


const stationReachability = (origin, maxDepth) => {
  const layers = [new Set(), new Set(), new Set()];
  const visited = new Set([origin]);
  let frontier = new Set([origin]);
  for (let depth = 0; depth <= maxDepth; depth += 1) {
    const nextFrontier = new Set();
    for (const station of frontier) {
      for (const destination of stationDirectDestinations(station)) {
        if (visited.has(destination)) continue;
        layers[depth].add(destination);
        nextFrontier.add(destination);
        visited.add(destination);
      }
    }
    frontier = nextFrontier;
  }
  return layers;
};

const reachabilityClass = (depth) => ['reach-direct', 'reach-one-transfer', 'reach-two-transfer'][depth];
const reachabilityLabel = (depth) => ['Direct', '1 transfer', '2 transfers'][depth];

const renderExploreReachability = (origin, maxDepth) => {
  const layers = stationReachability(origin, maxDepth);
  const allStations = layers.slice(0, maxDepth + 1).flatMap((layer) => [...layer]);
  selectedServiceIds = new Set();
  document.body.classList.remove('service-selected');
  routeElements.forEach((route) => route.classList.remove('selected-route'));
  servicePath.removeAttribute('d');
  serviceTrainLabel.textContent = '';
  setItineraryMap();
  const originPoint = stationCoordinates[origin];
  const markers = [
    ...(originPoint ? [`<g><circle class="service-stop explore-origin" cx="${originPoint.x}" cy="${originPoint.y}" r="17"><title>${origin}</title></circle><text class="terminal-label" x="${originPoint.x + 16}" y="${originPoint.y - 16}">Start: ${origin}</text></g>`] : []),
    ...layers.slice(0, maxDepth + 1).flatMap((layer, depth) => [...layer]
      .filter((station) => stationCoordinates[station])
      .map((station) => {
        const point = stationCoordinates[station];
        return `<circle class="service-stop reachability-stop ${reachabilityClass(depth)}" cx="${point.x}" cy="${point.y}" r="11"><title>${reachabilityLabel(depth)}: ${station}</title></circle>`;
      }))
  ];
  serviceStopMarkers.innerHTML = markers.join('');
  zoomToPoints([stationCoordinates[origin], ...allStations.map((station) => stationCoordinates[station])].filter(Boolean));
  exploreResult.innerHTML = `
    <h3>${origin}</h3>
    <div class="reachability-legend"><span class="reach-direct">Direct</span><span class="reach-one-transfer">1 transfer</span><span class="reach-two-transfer">2 transfers</span></div>
    ${layers.slice(0, maxDepth + 1).map((layer, depth) => `<section><h4>${reachabilityLabel(depth)}</h4><p>${layer.size} reachable stations</p>${listItems([...layer].sort((a, b) => a.localeCompare(b)), 'No stations found at this level.')}</section>`).join('')}
  `;
  serviceDetail.innerHTML = '<p>Reachability highlighted stations on the map. Open a station card for a full station profile.</p>';
};


const travelTimeBucket = (minutes) => {
  if (minutes <= 120) return 'time-2h';
  if (minutes <= 240) return 'time-4h';
  if (minutes <= 480) return 'time-8h';
  return 'time-12h';
};

const stationTravelTimes = (origin, maxMinutes) => {
  const graph = buildTimetableGraph({ allowOvernight: true });
  const best = new Map([[origin, 0]]);
  const queue = [{ station: origin, minutes: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.minutes - b.minutes);
    const current = queue.shift();
    if (current.minutes > (best.get(current.station) ?? Infinity)) continue;
    for (const edge of graph.get(current.station) || []) {
      const nextMinutes = current.minutes + edge.travelMinutes;
      if (nextMinutes > maxMinutes || nextMinutes >= (best.get(edge.to) ?? Infinity)) continue;
      best.set(edge.to, nextMinutes);
      queue.push({ station: edge.to, minutes: nextMinutes });
    }
  }
  best.delete(origin);
  return [...best.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
};

const renderExploreTravelTime = (origin, maxMinutes) => {
  const reachable = stationTravelTimes(origin, maxMinutes);
  selectedServiceIds = new Set();
  document.body.classList.remove('service-selected');
  routeElements.forEach((route) => route.classList.remove('selected-route'));
  servicePath.removeAttribute('d');
  serviceTrainLabel.textContent = '';
  setItineraryMap();
  const originPoint = stationCoordinates[origin];
  const markers = [
    ...(originPoint ? [`<g><circle class="service-stop explore-origin" cx="${originPoint.x}" cy="${originPoint.y}" r="17"><title>${origin}</title></circle><text class="terminal-label" x="${originPoint.x + 16}" y="${originPoint.y - 16}">Start: ${origin}</text></g>`] : []),
    ...reachable
      .filter(([station]) => stationCoordinates[station])
      .map(([station, minutes]) => {
        const point = stationCoordinates[station];
        return `<circle class="service-stop reachability-stop ${travelTimeBucket(minutes)}" cx="${point.x}" cy="${point.y}" r="11"><title>${station}: ${durationLabel(minutes)}</title></circle>`;
      })
  ];
  serviceStopMarkers.innerHTML = markers.join('');
  zoomToPoints([stationCoordinates[origin], ...reachable.map(([station]) => stationCoordinates[station])].filter(Boolean));
  exploreResult.innerHTML = `
    <h3>${origin}</h3>
    <div class="reachability-legend"><span class="time-2h">≤2h</span><span class="time-4h">≤4h</span><span class="time-8h">≤8h</span><span class="time-12h">≤12h</span></div>
    <section><h4>Reachable within ${durationLabel(maxMinutes)}</h4><p>${reachable.length} reachable stations</p>${listItems(reachable.map(([station, minutes]) => `${station} · ${durationLabel(minutes)}`), 'No stations found within this travel time.')}</section>
  `;
  serviceDetail.innerHTML = '<p>Reachability highlighted stations within the selected travel-time range.</p>';
};

const transferClass = (transfers) => transfers === 0 ? 'reach-direct' : transfers === 1 ? 'reach-one-transfer' : transfers === 2 ? 'reach-two-transfer' : 'reach-unlimited';
const transferLimitLabel = (maxTransfers) => Number.isFinite(maxTransfers) ? (maxTransfers === 0 ? 'direct only' : `max ${maxTransfers} transfer${maxTransfers === 1 ? '' : 's'}`) : 'unlimited transfers';
const transferCountLabel = (transfers) => transfers === 0 ? 'direct' : `${transfers} transfer${transfers === 1 ? '' : 's'}`;

const reachabilityCost = (minutes, transfers) => minutes + (transfers * reachabilityTransferPenaltyMinutes);

const preferredReachabilityOption = (candidate, currentBest) => {
  if (!currentBest) return true;
  if (candidate.effectiveCost !== currentBest.effectiveCost) return candidate.effectiveCost < currentBest.effectiveCost;
  if (candidate.transfers !== currentBest.transfers) return candidate.transfers < currentBest.transfers;
  return candidate.minutes < currentBest.minutes;
};

const reachabilitySanityWarning = (transfers) => transfers > unusualTransferThreshold
  ? ' · Unusual routing. A simpler route may exist.'
  : '';

const stationCombinedReachability = (origin, maxTransfers, maxMinutes) => {
  const graph = buildTimetableGraph({ allowOvernight: true });
  const bestByState = new Map([[`${origin}|0`, 0]]);
  const bestByStation = new Map();
  const queue = [{ station: origin, minutes: 0, effectiveCost: 0, serviceId: null, transfers: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.effectiveCost - b.effectiveCost || a.transfers - b.transfers || a.minutes - b.minutes);
    const current = queue.shift();
    if (current.effectiveCost > (bestByState.get(`${current.station}|${current.transfers}`) ?? Infinity)) continue;
    for (const edge of graph.get(current.station) || []) {
      const nextTransfers = current.serviceId && current.serviceId !== edge.service.service_id ? current.transfers + 1 : current.transfers;
      if (Number.isFinite(maxTransfers) && nextTransfers > maxTransfers) continue;
      const nextMinutes = current.minutes + edge.travelMinutes;
      if (nextMinutes > maxMinutes) continue;
      const nextCost = reachabilityCost(nextMinutes, nextTransfers);
      const stateKey = `${edge.to}|${nextTransfers}`;
      if (nextCost >= (bestByState.get(stateKey) ?? Infinity)) continue;
      bestByState.set(stateKey, nextCost);
      const candidate = { station: edge.to, minutes: nextMinutes, transfers: nextTransfers, effectiveCost: nextCost };
      if (preferredReachabilityOption(candidate, bestByStation.get(edge.to))) bestByStation.set(edge.to, candidate);
      queue.push({ station: edge.to, minutes: nextMinutes, effectiveCost: nextCost, serviceId: edge.service.service_id, transfers: nextTransfers });
    }
  }
  bestByStation.delete(origin);
  return [...bestByStation.values()].sort((a, b) => a.effectiveCost - b.effectiveCost || a.transfers - b.transfers || a.minutes - b.minutes || a.station.localeCompare(b.station));
};

const renderUnifiedReachability = (origin, maxTransfers, maxMinutes) => {
  const reachable = stationCombinedReachability(origin, maxTransfers, maxMinutes);
  selectedServiceIds = new Set();
  document.body.classList.remove('service-selected');
  routeElements.forEach((route) => route.classList.remove('selected-route'));
  servicePath.removeAttribute('d');
  serviceTrainLabel.textContent = '';
  setItineraryMap();
  const originPoint = stationCoordinates[origin];
  const markers = [
    ...(originPoint ? [`<g><circle class="service-stop explore-origin" cx="${originPoint.x}" cy="${originPoint.y}" r="17"><title>${origin}</title></circle><text class="terminal-label" x="${originPoint.x + 16}" y="${originPoint.y - 16}">Start: ${origin}</text></g>`] : []),
    ...reachable
      .filter(({ station }) => stationCoordinates[station])
      .map(({ station, minutes, transfers }) => {
        const point = stationCoordinates[station];
        return `<circle class="service-stop reachability-stop ${transferClass(transfers)}" cx="${point.x}" cy="${point.y}" r="11"><title>${station}: ${durationLabel(minutes)}, ${transferCountLabel(transfers)}${reachabilitySanityWarning(transfers)}</title></circle>`;
      })
  ];
  serviceStopMarkers.innerHTML = markers.join('');
  zoomToPoints([stationCoordinates[origin], ...reachable.map(({ station }) => stationCoordinates[station])].filter(Boolean));
  exploreResult.innerHTML = `
    <h3>${origin}</h3>
    <p class="connectivity-count">${reachable.length} stations reachable within ${durationLabel(maxMinutes)} · ${transferLimitLabel(maxTransfers)}</p>
    <div class="reachability-legend"><span class="reach-direct">Direct</span><span class="reach-one-transfer">1 transfer</span><span class="reach-two-transfer">2 transfers</span><span class="reach-unlimited">3+ transfers</span></div>
    <section><h4>Combined reachability</h4><p class="service-note">Reachability ranks by travel time plus a ${reachabilityTransferPenaltyMinutes} minute penalty per transfer, so simpler routes are preferred when timings are similar.</p>${listItems(reachable.map(({ station, minutes, transfers }) => `${station} · ${durationLabel(minutes)} · ${transferCountLabel(transfers)}${reachabilitySanityWarning(transfers)}`), 'No stations match these combined filters.')}</section>
  `;
  serviceDetail.innerHTML = '<p>Reachability highlighted stations matching the transfer and travel-time filters.</p>';
};

const runUnifiedReachability = () => {
  const transferValue = document.querySelector('#explore-transfer-limit').value;
  const maxTransfers = transferValue === 'unlimited' ? Infinity : Number(transferValue);
  const maxMinutes = Number(document.querySelector('#explore-time-limit').value);
  renderUnifiedReachability(document.querySelector('#explore-station').value, maxTransfers, maxMinutes);
};


const renderJourneyResult = async (from, to, mode = 'fastest', dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage()) => {
  const resultPanel = document.querySelector('.journey-result');
  if (from === to) {
    resultPanel.innerHTML = '<p>Choose two different stations.</p>';
    return;
  }
  const calendarInfo = calendarInfoForDate(dateValue);
  if (calendarInfo.activeServicesOnDate === 0) {
    const nearestDates = nearestAvailableDates(dateValue, 2, { networkScope });
    resultPanel.innerHTML = `
      <p>No services are listed for this date in the loaded timetable.</p>
      ${typeof timetableCoverageNotice === 'function' ? timetableCoverageNotice(dateValue) : ''}
      ${routeDateSummary(calendarInfo, dateValue)}
      <p><strong>Nearest available service dates:</strong> ${nearestDates.length ? nearestDates.join(', ') : 'none found in the loaded calendar'}</p>
    `;
    resetSelection();
    return;
  }
  const resultLimit = mode === 'exhaustive' ? 1 : 3;
  currentJourneyOptions = await findJourneyOptions(from, to, resultLimit, {
    mode,
    serviceCalendarIds: calendarInfo.activeServiceIds,
    calendarStats: calendarInfo,
    dateValue,
    networkScope,
    onProgress: ({ statesExplored, routesFound, queueSize }) => {
      resultPanel.innerHTML = `
        <div class="journey-loading" role="status">
          <p>Searching routes...</p>
          <p>Checking timetable...</p>
          <p>Please wait...</p>
          <p>Stops checked: ${statesExplored}</p>
          <p>Routes found: ${routesFound}</p>
          <p>Possible next trains: ${queueSize}</p>
        </div>
      `;
    }
  });
  if (!currentJourneyOptions.length) {
    const limitMessage = lastJourneySearchStats?.truncated
      ? '<p>We could not find a route quickly enough.</p><p>Try another date, nearby stations, or a broader search.</p>'
      : '<p>No journey found for this date.</p><p>Try another date or nearby stations.</p>';
    resultPanel.innerHTML = `
      ${limitMessage}
      ${typeof timetableCoverageNotice === 'function' ? timetableCoverageNotice(dateValue) : ''}
      ${routeDateSummary(calendarInfo, dateValue)}
      ${searchStatsSummary()}
    `;
    resetSelection();
    return;
  }
  drawServices(currentJourneyOptions[0].segments, { stationPath: currentJourneyOptions[0].stations });
  resultPanel.innerHTML = `
    <h3>${from} → ${to}</h3>
    <p><strong>Journey found</strong></p>
    <p><strong>Countries:</strong> ${networkCoverageLabel(networkScope)}</p>
    ${lastJourneySearchStats?.truncated ? '<p>Showing the best journeys found so far.</p>' : ''}
    ${timetableCoverageNotice(dateValue)}
    ${routeDateSummary(calendarInfo, dateValue)}
    ${searchStatsSummary()}
    ${currentJourneyOptions.map(renderJourneyOption).join('')}
  `;
  serviceDetail.innerHTML = '<p>Journey highlighted. Select an option for alternate itineraries, or select an individual service card for its full stop list.</p>';
};

const populateJourneySelectors = () => {
  renderNetworkMap();
  const datedEntries = calendarDates.map((entry) => String(entry.date)).filter((date) => /^\d{8}$/.test(date)).sort();
  const coverage = document.querySelector('#timetable-coverage');
  const lastDatedService = datedEntries.at(-1);
  if (lastDatedService) {
    const date = lastDatedService.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    coverage.textContent = 'Main timetable through ' + displayJourneyDate(date) + '. Some routes use separate dates.';
    coverage.hidden = false;
  }
  const stations = uniqueStations();
  const escapeOption = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const stationOption = (station) => '<option value="' + escapeOption(station) + '">' + escapeOption(station) + '</option>';
  const groupedStations = new Map();
  for (const station of stations) {
    const country = stationCountry(station);
    if (!groupedStations.has(country)) groupedStations.set(country, []);
    groupedStations.get(country).push(station);
  }
  const groupedOptions = [...groupedStations.keys()].sort().map((country) => '<optgroup label="' + escapeOption(country) + '">' + groupedStations.get(country).map(stationOption).join('') + '</optgroup>').join('');
  const options = stations.map(stationOption).join('');
  document.querySelector('#from-station').innerHTML = groupedOptions;
  document.querySelector('#to-station').innerHTML = groupedOptions;
  document.querySelector('#from-station').value = stations.find((station) => normalizeSearch(station) === 'beograd centar') || stations[0];
  document.querySelector('#to-station').value = stations.includes('Subotica') ? 'Subotica' : stations.at(-1);
  document.querySelector('#journey-date').value ||= todayIsoDate();
  document.querySelector('#explore-station').innerHTML = options;
  document.querySelector('#explore-station').value = stations.includes('Novi Sad') ? 'Novi Sad' : stations[0];
  document.querySelector('#find-route-button').disabled = stations.length < 2;
};

const loadCalendar = async () => {
  try {
    const response = await fetch('data/generated/calendar.json');
    if (!response.ok) return;
    calendarDates = await response.json();
    indexCalendarDates();
    console.info('Loaded GTFS calendar dates', { count: calendarDates.length });
  } catch (error) {
    console.warn('Unable to load GTFS calendar dates', { error });
  }
};

const serviceMergeKey = (service) => {
  if (service.service_id) return `id:${service.service_id}`;
  const firstStop = service.stops?.[0] || {};
  const firstDeparture = stopDeparture(firstStop) || service.departure || '';
  return `signature:${service.train_number || service.name}|${firstDeparture}|${stopNames(service).join('>')}`;
};

const timedStop = (stop) => ({
  ...stop,
  time: stopDeparture(stop) || stopArrival(stop) || stop.time || null
});

const compatibleTrainSegment = (existingService, incomingService) => {
  if (hasOperatorDates(existingService) || hasOperatorDates(incomingService)) return false;
  if (!existingService.train_number || existingService.train_number !== incomingService.train_number) return false;
  const existingStops = (existingService.stops || []).map(timedStop);
  const incomingStops = (incomingService.stops || []).map(timedStop);
  const existingByStation = new Map(existingStops.map((stop, index) => [stop.station, { ...stop, index }]));
  const sharedStops = incomingStops
    .map((stop, index) => ({ incoming: { ...stop, index }, existing: existingByStation.get(stop.station) }))
    .filter(({ existing }) => existing);
  if (!sharedStops.length) return false;
  const hasMatchingTime = sharedStops.some(({ incoming, existing }) => incoming.time && existing.time && incoming.time === existing.time);
  if (!hasMatchingTime) return false;
  for (let index = 1; index < sharedStops.length; index += 1) {
    if (sharedStops[index].existing.index < sharedStops[index - 1].existing.index) return false;
  }
  return true;
};

const mergeCompatibleTrainSegment = (existingService, incomingService) => {
  const preferredService = incomingService.stops.length > existingService.stops.length ? incomingService : existingService;
  const secondaryService = preferredService === incomingService ? existingService : incomingService;
  const stopsByStation = new Map();
  for (const stop of secondaryService.stops.map(timedStop)) stopsByStation.set(stop.station, stop);
  for (const stop of preferredService.stops.map(timedStop)) stopsByStation.set(stop.station, stop);
  const mergedStops = [...stopsByStation.values()].sort((a, b) => (minutesFromMidnight(a.time) ?? 0) - (minutesFromMidnight(b.time) ?? 0));
  const firstStop = mergedStops[0];
  const lastStop = mergedStops.at(-1);
  existingService.service_id ||= incomingService.service_id;
  existingService.name = `${firstStop.station} – ${lastStop.station}`;
  existingService.origin = firstStop.station;
  existingService.destination = lastStop.station;
  existingService.departure = firstStop.departure || firstStop.time || existingService.departure || incomingService.departure;
  existingService.arrival = lastStop.arrival || lastStop.time || existingService.arrival || incomingService.arrival;
  existingService.duration = preferredService.duration || existingService.duration || incomingService.duration;
  existingService.stops = mergedStops;
  existingService.path_points = stopNames(existingService);
  existingService.route_geometry = {
    ...(existingService.route_geometry || {}),
    type: existingService.route_geometry?.type || incomingService.route_geometry?.type || 'manual_service_stop_sequence',
    path_points: existingService.path_points
  };
  existingService.merged_segment_service_ids = [
    ...new Set([
      ...(existingService.merged_segment_service_ids || [existingService.service_id].filter(Boolean)),
      incomingService.service_id
    ].filter(Boolean))
  ];
  existingService.source = existingService.source || incomingService.source;
  existingService.source_details = existingService.source_details || incomingService.source_details;
  return existingService;
};

const mergeServices = (baseServices, additionalServices) => {
  const merged = [...baseServices];
  const seen = new Set(baseServices.map(serviceMergeKey));
  for (const service of additionalServices) {
    const key = serviceMergeKey(service);
    if (seen.has(key)) continue;
    const compatibleService = merged.find((candidate) => compatibleTrainSegment(candidate, service));
    if (compatibleService) {
      mergeCompatibleTrainSegment(compatibleService, service);
      seen.add(key);
      continue;
    }
    seen.add(key);
    merged.push(service);
  }
  return merged;
};

const loadManualServiceSources = async () => {
  let importedCount = 0;
  for (const url of manualServiceSources) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const payload = await response.json();
      const manualServices = Array.isArray(payload) ? payload : payload.services || [];
      const beforeCount = services.length;
      services = mergeServices(services, manualServices);
      const addedCount = services.length - beforeCount;
      importedCount += addedCount;
      console.info('Loaded manual railway services', { source: url, addedCount, totalServices: services.length });
    } catch (error) {
      console.warn('Unable to load manual railway services', { source: url, error });
    }
  }
  console.info('Manual railway service merge complete', { importedCount, totalServices: services.length });
};

const loadServices = async () => {
  const sources = [
    { url: 'data/generated/services.json', label: 'GTFS generated services' },
    { url: 'data/services.json', label: 'Demo services fallback' }
  ];
  for (const source of sources) {
    try {
      const response = await fetch(source.url);
      if (!response.ok) continue;
      services = await response.json();
      console.info(`Loaded ${source.label}`, { source: source.url, count: services.length });
      break;
    } catch (error) {
      console.warn(`Unable to load ${source.label}`, { source: source.url, error });
    }
  }
  gtfsServicesByFallbackKey = new Map();
  for (const service of services) {
    if (!service.service_calendar_id) continue;
    const key = operatorFallbackKey(service);
    if (key) gtfsServicesByFallbackKey.set(key, [...(gtfsServicesByFallbackKey.get(key) || []), service]);
  }
  await loadManualServiceSources();
  await loadCalendar();
  buildStationConnectivity();
  populateJourneySelectors();
  renderServices();
};

const setSearchLoading = (isLoading) => {
  const findButton = document.querySelector('#find-route-button');
  const resultPanel = document.querySelector('.journey-result');
  findButton.disabled = isLoading;
  findButton.textContent = isLoading ? 'Searching…' : 'Find trains';
  findButton.setAttribute('aria-busy', String(isLoading));
  if (isLoading) {
    resultPanel.innerHTML = `
      <div class="journey-loading" role="status">
        <p>Searching routes...</p>
        <p>Checking timetable...</p>
        <p>Please wait...</p>
      </div>
    `;
  }
};

const runJourneySearch = async () => {
  if (isJourneySearchRunning) return;
  isJourneySearchRunning = true;
  setSearchLoading(true);
  await yieldToBrowser();
  try {
    await renderJourneyResult(
      document.querySelector('#from-station').value,
      document.querySelector('#to-station').value,
      document.querySelector('#journey-search-mode').value,
      document.querySelector('#journey-date').value || todayIsoDate(),
      selectedNetworkCoverage()
    );
  } finally {
    setSearchLoading(false);
    isJourneySearchRunning = false;
  }
};


const atlasSectionPanels = {
  atlas: 'services',
  planner: 'journey',
  explore: 'explore'
};

const setAtlasSection = (section = 'planner', { focus = true } = {}) => {
  document.body.dataset.activeSection = section;
  const panelName = atlasSectionPanels[section] || atlasSectionPanels.atlas;
  document.querySelectorAll('[data-section]').forEach((item) => {
    const isActive = item.dataset.section === section;
    item.classList.toggle('active', isActive);
    item.setAttribute('aria-pressed', String(isActive));
  });
  document.querySelectorAll('[data-panel]').forEach((panel) => {
    panel.classList.toggle('hidden', panel.dataset.panel !== panelName);
  });

  if (section === 'atlas') {
    serviceCount.textContent = 'Atlas mode · click the map to explore stations and corridors.';
  }
  if (section === 'planner' && focus) {
    document.querySelector('#from-station')?.focus();
  }
  if (section === 'explore') {
    document.querySelector('#explore-transfer-limit').value = '2';
    document.querySelector('#explore-time-limit').value = '240';
    exploreResult.innerHTML = '<p>Select an origin station, maximum travel time and maximum transfers to highlight reachable stations.</p>';
    document.querySelector('#explore-station')?.focus();
  }
};

const attachUiHandlers = () => {
  drawMapBackdrop();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(scheduleItineraryLabels).observe(svg);
  }
  document.querySelector('[data-map-mode="network"]').addEventListener('click', () => {
    resetSelection();
    document.querySelectorAll('[data-option-index]').forEach((item) => {
      item.classList.remove('selected');
      item.setAttribute('aria-pressed', 'false');
    });
    document.querySelector('[data-map-zoom="reset"]').focus();
  });
  document.querySelectorAll('[data-map-zoom]').forEach((button) => {
    button.addEventListener('click', () => adjustMapView(button.dataset.mapZoom));
  });
  svg.addEventListener('keydown', (event) => {
    const direction = ({ '+': 'in', '=': 'in', '-': 'out', Home: 'reset',
      ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' })[event.key];
    if (!direction) return;
    if (direction.length > 3 && currentMapView()[2] >= mapWidth && direction !== 'reset') return;
    event.preventDefault();
    adjustMapView(direction);
  });
  let pointerStart;
  let suppressMapClick = false;
  svg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('[data-network-station]') || currentMapView()[2] >= mapWidth) return;
    pointerStart = { x: event.clientX, y: event.clientY, view: currentMapView(), id: event.pointerId };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerStart?.id) return;
    const [x, y, w, h] = pointerStart.view;
    const scale = Math.min(svg.clientWidth / w, svg.clientHeight / h);
    const dx = event.clientX - pointerStart.x, dy = event.clientY - pointerStart.y;
    if (!scale || Math.abs(dx) + Math.abs(dy) < 4) return;
    suppressMapClick = true;
    clipMapView(x - dx / scale, y - dy / scale, w, h);
  });
  const finishPan = () => { pointerStart = null; setTimeout(() => { suppressMapClick = false; }, 0); };
  svg.addEventListener('pointerup', finishPan);
  svg.addEventListener('pointercancel', finishPan);
  serviceSearch.addEventListener('input', () => {
    showServiceDirectory = false;
    renderServices();
  });
  document.querySelector('.clear-search').addEventListener('click', () => {
    serviceSearch.value = '';
    showServiceDirectory = false;
    renderServices();
    serviceSearch.focus();
  });
  document.querySelector('.show-all-services').addEventListener('click', () => resetSelection({ showDirectory: true }));
  atlasDashboard?.addEventListener('click', (event) => {
    if (!event.target.closest('.clear-visited')) return;
    visitedStations = new Set();
    visitedRoutes = new Set();
    saveVisitedSet('jugorail.visitedStations', visitedStations);
    saveVisitedSet('jugorail.visitedRoutes', visitedRoutes);
    renderAtlasDashboard();
  });
  serviceList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-service-id]');
    if (!button) return;
    const service = services.find((item) => item.service_id === button.dataset.serviceId);
    if (service) drawSelectedService(service);
  });
  stationList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-station-name]');
    if (!button) return;
    serviceSearch.value = button.dataset.stationName;
    showServiceDirectory = false;
    renderServices();
    renderStationProfile(button.dataset.stationName);
    serviceSearch.focus();
  });
  document.querySelectorAll('[data-section]').forEach((control) => {
    control.addEventListener('click', () => setAtlasSection(control.dataset.section));
  });
  setAtlasSection('planner', { focus: false });
  document.querySelector('#run-reachability').addEventListener('click', runUnifiedReachability);
  document.querySelector('#explore-station').addEventListener('change', () => {
    exploreResult.innerHTML = '<p>Choose transfer and travel-time filters to highlight reachable destinations on the map.</p>';
  });
  document.querySelectorAll('[data-date-shortcut]').forEach((button) => button.addEventListener('click', () => {
    const dateInput = document.querySelector('#journey-date');
    const shortcut = button.dataset.dateShortcut;
    const localToday = todayIsoDate();
    const localTomorrow = addDays(localToday, 1);
    const networkScope = selectedNetworkCoverage();
    console.log('date shortcut clicked', { shortcut, previousDate: dateInput.value, localToday, localTomorrow, networkScope });
    if (shortcut === 'today') dateInput.value = localToday;
    if (shortcut === 'tomorrow') dateInput.value = localTomorrow;
    if (shortcut === 'next') dateInput.value = nearestAvailableDates(dateInput.value || localToday, 1, { networkScope })[0] || dateInput.value || localToday;
    console.log('date shortcut updated date', { shortcut, date: dateInput.value, todayEqualsTomorrow: localToday === localTomorrow, tomorrowDeltaCheck: addDays(localToday, 1) });
    runJourneySearch();
  }));
  document.querySelectorAll('.network-country, #include-international-services').forEach((input) => {
    input.addEventListener('change', () => {
      if (currentJourneyOptions.length) rerunJourneySearch();
    });
  });
  document.querySelector('#swap-stations').addEventListener('click', () => {
    const origin = document.querySelector('#from-station');
    const destination = document.querySelector('#to-station');
    [origin.value, destination.value] = [destination.value, origin.value];
  });
  document.querySelector('#find-route-button').addEventListener('click', runJourneySearch);
  const openNetworkStation = (target) => {
    if (suppressMapClick) return;
    const station = target.closest('[data-network-station]')?.dataset.networkStation;
    if (!station || !stationServices(station).length) return;
    setAtlasSection('atlas', { focus: false });
    serviceSearch.value = station;
    showServiceDirectory = false;
    renderServices();
    renderStationProfile(station);
    serviceDetail.scrollIntoView({ block: 'nearest' });
  };
  document.querySelector('.stations').addEventListener('click', (event) => openNetworkStation(event.target));
  document.querySelector('.stations').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!event.target.closest('[data-network-station]')) return;
    event.preventDefault();
    openNetworkStation(event.target);
  });
  serviceDetail.addEventListener('click', (event) => {
    const button = event.target.closest('[data-station-action]');
    if (!button) return;
    const station = button.dataset.stationName;
    document.querySelector('#explore-station').value = station;
    setAtlasSection('explore');
    if (button.dataset.stationAction === 'direct') { document.querySelector('#explore-transfer-limit').value = '0'; document.querySelector('#explore-time-limit').value = '720'; }
    if (button.dataset.stationAction === 'one-transfer') { document.querySelector('#explore-transfer-limit').value = '1'; document.querySelector('#explore-time-limit').value = '720'; }
    if (button.dataset.stationAction === 'two-transfer') { document.querySelector('#explore-transfer-limit').value = '2'; document.querySelector('#explore-time-limit').value = '720'; }
    if (button.dataset.stationAction === 'travel-time') { document.querySelector('#explore-transfer-limit').value = '2'; document.querySelector('#explore-time-limit').value = '240'; }
    runUnifiedReachability();
  });
  document.querySelector('.journey-result').addEventListener('click', (event) => {
    const button = event.target.closest('[data-option-index]');
    if (!button) return;
    const option = currentJourneyOptions[Number(button.dataset.optionIndex)];
    if (!option) return;
    document.querySelectorAll('[data-option-index]').forEach((item) => { item.classList.toggle('selected', item === button); item.setAttribute('aria-pressed', String(item === button)); });
    drawServices(option.segments, { stationPath: option.stations });
  });

  loadServices();
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', attachUiHandlers, { once: true });
} else {
  attachUiHandlers();
}
