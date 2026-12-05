import { enhanceStationSelects, focusStationCombobox, prepareStationComboboxSubmission, syncStationComboboxes } from './station-search.mjs?v=ux1';
import { nearestBoxPoint, placeMapLabels } from './map-labels.mjs?v=ux1';
import { journeyConfidence, legConfidence } from './schedule-confidence.mjs?v=feb1';
import { hasOperatorDates, matchesOperatorDate, operatorFallbackKey, transferBufferMinutes } from './timetable-validity.mjs';

const transferHubs = new Set(['Beograd Centar', 'Beograd', 'Novi Sad', 'Stara Pazova', 'Lapovo', 'Kraljevo', 'Požega', 'Sarajevo', 'Doboj', 'Tuzla']);

const mapWidth = 1200;
const mapHeight = 1050;
const mapBounds = { west: 14.0, east: 23.0, north: 47.85, south: 41.62 };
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
let mapLabelMode = 'network';
let itineraryLayoutFrame = null;
const routeElements = new Map([...document.querySelectorAll('[data-route-id]')].map((route) => [route.dataset.routeId, route]));
const svg = document.querySelector('.rail-map');
let services = [];
let calendarDates = [];
let calendarDateIndex = new Map();
let operatorServiceReplacements = new Map();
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
  'data/manual/operator-international-2026-12.json?v=beta3',
  'data/manual/serbia-infrastructure-2027.json?v=feb1'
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

const renderNetworkMap = (networkServices = services) => {
  const networkServiceSet = new Set(networkServices);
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
      if (networkServiceSet.has(service)) stopNamesOnMap.add(stop.station);
      if (previous && networkServiceSet.has(service)) {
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
  const actualNames = new Set(networkServices.flatMap((service) => service.stops.map((stop) => stop.station)));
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
  nodes.sort((a, b) => Number(a.classList.contains('main-station')) - Number(b.classList.contains('main-station')));
  svg.querySelector('.stations').replaceChildren(...nodes);
  scheduleItineraryLabels();
};

const scheduleItineraryLabels = () => {
  if (itineraryLayoutFrame !== null) return;
  itineraryLayoutFrame = requestAnimationFrame(() => {
    itineraryLayoutFrame = null;
    renderItineraryLabels();
  });
};

const mapLabelProjection = () => {
  const [viewX, viewY, viewW, viewH] = currentMapView();
  const scale = Math.abs(svg.getScreenCTM()?.a ?? 0);
  if (!scale) return null;
  return {
    viewport: { width: viewW * scale, height: viewH * scale },
    pixels: (point) => ({ x: (point.x - viewX) * scale, y: (point.y - viewY) * scale }),
    world: (point) => ({ x: point.x / scale + viewX, y: point.y / scale + viewY }),
    units: (pixels) => pixels / scale
  };
};

const browseLabelPriorities = ['beograd centar', 'subotica', 'novi sad', 'nis', 'sarajevo', 'bar',
  'budapest-nyugati', 'ljubljana', 'zagreb glavni kolodvor', 'szeged', 'mostar', 'podgorica', 'ploce',
  'banja luka', 'doboj', 'petrovaradin'];
const renderBrowseLabels = ({ viewport, pixels, world, units }) => {
  const items = [...svg.querySelectorAll('.stations .main-station')].flatMap((node) => {
    const name = node.dataset.networkStation;
    const label = node.querySelector('text');
    const point = stationCoordinates[name];
    if (!point || !label) return [];
    label.classList.add('map-positioned');
    label.style.visibility = 'hidden';
    label.style.setProperty('--map-label-size', units(viewport.width < 425 ? 9 : 11) + 'px');
    label.setAttribute('x', 0);
    label.setAttribute('y', 0);
    const metrics = label.getBBox();
    return [{ name, label, metrics, anchor: pixels(point), width: metrics.width / units(1), height: metrics.height / units(1) }];
  });
  const priority = (name) => {
    const n = browseLabelPriorities.indexOf(normalizeSearch(name));
    return n === -1 ? browseLabelPriorities.length : n;
  };
  items.sort((a, b) => priority(a.name) - priority(b.name));
  for (const { item, box } of placeMapLabels(items, viewport, { markerRadius: 2, maxLeader: 13, omitCrowded: true })) {
    const position = world(box);
    item.label.setAttribute('x', position.x - item.metrics.x);
    item.label.setAttribute('y', position.y - item.metrics.y);
    item.label.style.visibility = 'visible';
  }
};

const renderItineraryLabels = () => {
  itineraryLabelLayer.replaceChildren();
  const projection = mapLabelProjection();
  if (!projection) return;
  if (mapLabelMode === 'network') {
    renderBrowseLabels(projection);
    return;
  }
  const { viewport, pixels, world, units } = projection;
  const items = itineraryMapPoints.map(({ name, point, role, number }) => {
    const group = mapMarkup('g', { class: 'itinerary-label', 'data-label-role': role, 'data-station-label': name });
    const label = mapMarkup('text', { x: 0, y: 0, 'font-size': units(12) }, name);
    group.append(label);
    itineraryLabelLayer.append(group);
    let metrics = label.getBBox();
    const scale = 1 / units(1);
    if (metrics.width * scale > viewport.width - 40) {
      label.setAttribute('font-size', units(Math.max(9, 12 * (viewport.width - 40) / (metrics.width * scale))));
      metrics = label.getBBox();
    }
    return { name, point, role, number, group, label, metrics, anchor: pixels(point),
      width: metrics.width * scale + 10, height: metrics.height * scale + 4 };
  });
  itineraryLabelLayer.replaceChildren();
  const markerRadius = mapLabelMode === 'journey' ? 7 : 5;
  const placed = placeMapLabels(items, viewport, { markerRadius, omitCrowded: mapLabelMode === 'explore' });
  for (const { item, box } of placed) {
    if (box) {
      const { group, label, metrics, point, anchor } = item;
      const where = world(box);
      const end = world(nearestBoxPoint(anchor, box));
      const leader = mapMarkup('line', { x1: point.x, y1: point.y, x2: end.x, y2: end.y });
      const rect = mapMarkup('rect', { x: where.x, y: where.y, width: units(box.width),
        height: units(box.height), rx: units(4) });
      label.setAttribute('x', where.x + units(5) - metrics.x);
      label.setAttribute('y', where.y + units(2) - metrics.y);
      group.prepend(leader, rect);
      itineraryLabelLayer.append(group);
    }
  }
  if (mapLabelMode === 'journey') {
    for (const { point, anchor, number, role } of items) {
      if (anchor.x < 0 || anchor.y < 0 || anchor.x > viewport.width || anchor.y > viewport.height) continue;
      const pin = mapMarkup('g', {
        class: 'itinerary-pin itinerary-pin-' + role, 'data-pin-number': number
      });
      pin.append(mapMarkup('circle', { cx: point.x, cy: point.y, r: units(markerRadius) }));
      pin.append(mapMarkup('text', { x: point.x, y: point.y, 'font-size': units(8),
        'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(number)));
      itineraryLabelLayer.append(pin);
    }
  }
};

const setItineraryMap = (points = [], mode = 'journey') => {
  itineraryMapPoints = points;
  mapLabelMode = points.length ? mode : 'network';
  frame.classList.toggle('itinerary-focused', mapLabelMode === 'journey');
  frame.classList.toggle('explore-focused', mapLabelMode === 'explore');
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
  const replaces = operatorServiceReplacements.get(service.service_id) || [];
  if (replaces.some(({ other, serviceDaysOnly }) => serviceDaysOnly
    ? matchesOperatorDate(other, dateValue)
    : dateValue >= other.operating_from && dateValue <= other.operating_until)) return false;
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

const hasSerbiaPlanningData = (dateValue) => services.some(service =>
  service.source === 'infrastructure_timetable' && matchesOperatorDate(service, dateValue));

const timetableCoverageNotice = (dateValue) => {
  if (hasSerbiaPlanningData(dateValue)) {
    return '<p class="timetable-warning" role="status">Selected Serbian routes only. The new times come from the railway infrastructure timetable and are not yet confirmed by <a href="https://srbijavoz.rs/" target="_blank" rel="noopener">Srbija Voz</a>.</p>';
  }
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
  const requested = gtfsDateKey(dateValue);
  const scopedServices = services.filter((service) => serviceInNetworkScope(service, networkScope));
  const serviceIdsForScope = new Set(scopedServices.map((service) => service.service_calendar_id).filter(Boolean));
  const dates = new Set(calendarDates
    .filter((entry) => String(entry.exception_type) === '1' && entry.date >= requested && serviceIdsForScope.has(entry.service_id))
    .map((entry) => isoDateFromGtfsKey(entry.date)));
  for (const service of scopedServices.filter(hasOperatorDates)) {
    let matches = 0;
    for (let day = dateValue > service.operating_from ? dateValue : service.operating_from;
        day <= service.operating_until && matches < limit; day = addDays(day, 1)) {
      if (serviceOperatesOnDate(service, day)) {
        dates.add(day);
        matches++;
      }
    }
  }
  const candidates = [...dates].sort().slice(0, limit);
  console.log('nearest available dates resolved', { requested: dateValue, networkScope, limit, candidates });
  return candidates;
};

const routeDateSummary = (calendarInfo, dateValue) => `
  <div class="date-summary">
    <p><strong>Selected date:</strong> ${displayJourneyDate(dateValue)}</p>
    <p><strong>Trains in loaded timetable:</strong> ${calendarInfo.activeServicesOnDate}</p>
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
  ['Ljubljana', 'Slovenia'],
  ['Zagreb GK', 'Croatia'],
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
const selectedNetworkCoverage = () => {
  if (!document.querySelector('#include-international-services').checked) {
    return { countries: new Set(['Serbia']), includeInternational: false };
  }
  const scope = defaultNetworkCoverage();
  scope.countries.add('Slovenia');
  return scope;
};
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
  // Atlas roster intentionally hidden; avoid allocating its off-screen cards.
  if (serviceSearch.closest('section')?.hidden) return;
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
  const keyStations = [[terminalNames[0], 'start'], ...transferNames.map((name) => [name, 'transfer']), [terminalNames[1], 'end']];
  const markerPoints = [];
  const seen = new Set();
  for (const [name, role] of keyStations) {
    const key = normalizeSearch(name);
    const point = stationCoordinates[name];
    if (!point || seen.has(key)) continue;
    seen.add(key);
    markerPoints.push({ name, point, role, number: markerPoints.length + 1 });
  }
  const markerNames = [...new Set([...(stationPath || []), ...terminalNames, ...transferNames, ...legs.flatMap((leg) => [leg.from, leg.to])])];
  serviceStopMarkers.replaceChildren();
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
        fromStop,
        toStop,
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

const visitKey = (station, serviceId, absoluteMinutes, allowStationRevisits) => allowStationRevisits
  ? `${station}|${serviceId || 'start'}|${Math.floor((absoluteMinutes || 0) / 1440)}`
  : station;

// Planned station closures supplement older feeds without changing their stop times.
const noviBeogradClosureSource = 'https://srbijavoz.rs/zatvaranje-stanice-novi-beograd-za-ulazak-i-izlazak-putnika-od-9-septembra-2026-godine/';
const passengerStationClosed = (name, date) => normalizeSearch(name) === 'novi beograd'
  && date >= '2026-09-09' && date <= '2026-12-31';
const passengerStopAllowed = (stop, field, date) => {
  if (!stop || passengerStationClosed(stop.station, date)) return false;
  const permission = stop[field];
  // GTFS 1 = unavailable; conditional (2/3) stops are not automatic
  // connections either. Missing/empty is regular passenger service.
  return permission == null || permission === '' || String(permission) === '0';
};
const localDateOfMinute = (date, minute) => addDays(date, Math.floor(minute / 1440));
const canBoardEdge = (edge, date, minute) => passengerStopAllowed(edge.fromStop, 'pickup_type', localDateOfMinute(date, minute));
const canLeaveEdge = (edge, date, minute) => passengerStopAllowed(edge.toStop, 'drop_off_type', localDateOfMinute(date, minute));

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

const operatingDeparture = (edge, minimumMinutes, dateValue, { firstLeg, sameRunDay, searchDays = 1, runsOn = null } = {}) => {
  if (edge.departureMinutes === null || minimumMinutes === null) return null;
  const firstDay = sameRunDay ?? Math.ceil((minimumMinutes - edge.departureMinutes) / 1440);
  const lastDay = sameRunDay ?? (firstLeg ? firstDay : firstDay + searchDays);
  for (let runDay = firstDay; runDay <= lastDay; runDay += 1) {
    const departure = runDay * 1440 + edge.departureMinutes;
    if (departure < minimumMinutes || (firstLeg && departure >= 1440)) break;
    if (runsOn ? runsOn(edge.service, runDay) : serviceOperatesOnDate(edge.service, addDays(dateValue, runDay))) return { departure, runDay };
  }
  return null;
};

const findExhaustiveJourneyOptions = async (from, to, limit = 1, { calendarStats = {}, dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage(), onProgress = null } = {}) => {
  console.time('journey-search');
  const searchStartMs = nowMs();
  const graph = buildTimetableGraph({ allowOvernight: true, networkScope });
  const queue = [{ station: from, previousEdge: null, serviceId: null, transfers: 0, stopCount: 0, elapsedMinutes: 0, arrivalMinutes: null, firstDepartureMinutes: null, edges: [], visited: new Set([from]) }];
  const results = [];
  // An earlier arrival on a different train is not necessarily better:
  // a through passenger can remain on board without a transfer buffer.
  const bestArrival = new Map();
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
      if (state.station === to && state.edges.length && canLeaveEdge(state.previousEdge, dateValue, state.arrivalMinutes)) {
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
        const changing = state.serviceId !== edge.service.service_id;
        if (changing && (!canBoardEdge(edge, dateValue, edgeDepartureMinutes)
          || (state.previousEdge && !canLeaveEdge(state.previousEdge, dateValue, state.arrivalMinutes)))) continue;
        const arrivalKey = JSON.stringify([edge.to, edge.service.service_id, scheduled.runDay, edge.toStop.stop_sequence ?? edge.arrivalMinutes]);
        if (edgeArrivalMinutes >= (bestArrival.get(arrivalKey) ?? Infinity)) continue;
        bestArrival.set(arrivalKey, edgeArrivalMinutes);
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

const directJourneyOptions = (graph, from, to, dateValue, maxMinutes) => {
  const options = [];
  for (const start of graph.get(from) || []) {
    const run = operatingDeparture(start, 0, dateValue, { firstLeg: true });
    if (!run || !canBoardEdge(start, dateValue, run.departure)) continue;
    const edges = [];
    let next = start;
    let previousArrival = run.departure;
    const visitedStops = new Set([from]);
    while (next && !visitedStops.has(next.to)) {
      const departure = run.runDay * 1440 + next.departureMinutes;
      if (departure < previousArrival) break;
      const arrival = departure + next.travelMinutes;
      edges.push({ ...next, runDay: run.runDay, absoluteDepartureMinutes: departure, absoluteArrivalMinutes: arrival });
      if (arrival - run.departure > maxMinutes) break;
      if (next.to === to && canLeaveEdge(next, dateValue, arrival)) {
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

// Reverse scan over concrete train departures. This is an optimistic bound:
// it allows all stops and zero-minute connections, so it cannot discard an
// itinerary that meets the real boarding limits and transfer buffers.
const remainingTimetableLowerBound = (graph, destination, runsOn, horizon) => {
  const events = [];
  for (const edges of graph.values()) for (const edge of edges) {
    const firstDay = Math.ceil(-edge.departureMinutes / 1440);
    const lastDay = Math.floor((horizon - edge.departureMinutes - edge.travelMinutes) / 1440);
    for (let day = firstDay; day <= lastDay; day += 1) {
      if (!runsOn(edge.service, day)) continue;
      const departure = edge.departureMinutes + day * 1440;
      events.push({ from: edge.from, to: edge.to, departure, arrival: departure + edge.travelMinutes });
    }
  }
  events.sort((a, b) => b.departure - a.departure);
  const records = new Map();
  const earliest = (station, minute) => {
    if (station === destination) return minute;
    const list = records.get(station);
    if (!list?.length) return Infinity;
    let start = 0, end = list.length;
    while (start < end) {
      const mid = (start + end) >> 1;
      if (list[mid].departure >= minute) start = mid + 1;
      else end = mid;
    }
    return start ? list[start - 1].arrival : Infinity;
  };
  const relax = (event) => {
    const arrival = earliest(event.to, event.arrival);
    const list = records.get(event.from);
    if (!Number.isFinite(arrival) || (list && list.at(-1).arrival <= arrival)) return false;
    if (!list) records.set(event.from, [{ departure: event.departure, arrival }]);
    else if (list.at(-1).departure === event.departure) list.at(-1).arrival = arrival;
    else list.push({ departure: event.departure, arrival });
    return true;
  };
  for (let i = 0; i < events.length;) {
    let j = i + 1;
    while (j < events.length && events[i].departure === events[j].departure) j += 1;
    let hasZeroMinuteEdge = false;
    for (let k = i; k < j; k += 1) {
      relax(events[k]);
      if (events[k].departure === events[k].arrival) hasZeroMinuteEdge = true;
    }
    // A timetable may give adjacent stops the same rounded minute.
    if (hasZeroMinuteEdge) {
      let changed;
      do {
        changed = false;
        for (let k = i; k < j; k += 1) if (events[k].departure === events[k].arrival && relax(events[k])) changed = true;
      } while (changed);
    }
    i = j;
  }
  return earliest;
};

// Min-heap avoids sorting the entire frontier on each mobile rendering tick.
const journeyQueue = (compare) => {
  const heap = [];
  return {
    get size() { return heap.length; },
    peek: () => heap[0],
    push: (state) => {
      heap.push(state);
      let i = heap.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (compare(heap[parent], state) <= 0) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = state;
    },
    pop: () => {
      const first = heap[0];
      const last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && compare(heap[child + 1], heap[child]) < 0) child += 1;
          if (compare(last, heap[child]) <= 0) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      return first;
    }
  };
};

const findJourneyOptions = async (from, to, limit = 3, { serviceCalendarIds = null, mode = 'fastest', calendarStats = {}, dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage(), onProgress = null, maxTransfers = Infinity, maxJourneyMinutes = Infinity, collectStats = true } = {}) => {
  if (mode === 'exhaustive') return findExhaustiveJourneyOptions(from, to, 1, { calendarStats, dateValue, networkScope, onProgress });
  const timerName = 'journey-search';
  if (collectStats) console.time(timerName);
  const searchStartMs = nowMs();
  const baseConfig = journeySearchModes[mode] || journeySearchModes.fastest;
  const modeConfig = {
    ...baseConfig,
    maxTransfers: Math.min(baseConfig.maxTransfers, maxTransfers),
    maxJourneyMinutes: Math.min(baseConfig.maxJourneyMinutes, maxJourneyMinutes)
  };
  const dates = new Map([[0, dateValue]]);
  const dateAt = (n) => {
    if (!dates.has(n)) dates.set(n, addDays(dateValue, n));
    return dates.get(n);
  };
  const operatingDays = new WeakMap();
  const runsOn = (service, day) => {
    if (!operatingDays.has(service)) operatingDays.set(service, new Map());
    const cached = operatingDays.get(service);
    if (!cached.has(day)) cached.set(day, serviceOperatesOnDate(service, dateAt(day)));
    return cached.get(day);
  };
  const canLeave = (edge, arrival) => passengerStopAllowed(edge.toStop, 'drop_off_type', dateAt(Math.floor(arrival / 1440)));
  const canBoard = (edge, departure) => passengerStopAllowed(edge.fromStop, 'pickup_type', dateAt(Math.floor(departure / 1440)));
  const graph = buildTimetableGraph({
    allowOvernight: modeConfig.allowOvernight,
    networkScope,
    serviceFilter: (service) => runsOn(service, 0)
      || (modeConfig.allowOvernight && (runsOn(service, 1) ||
        (modeConfig.maxJourneyMinutes > 1440 && runsOn(service, 2))))
      || (runsOn(service, -1) &&
        service.stops.some((stop) => (minutesFromMidnight(stopDeparture(stop)) ?? 0) >= 1440))
  });
  const rank = rankJourneyStates(modeConfig);
  const bounds = remainingTravelLowerBounds(graph, to);
  const earliestArrival = Number.isFinite(modeConfig.maxJourneyMinutes)
    ? remainingTimetableLowerBound(graph, to, runsOn, 1440 + modeConfig.maxJourneyMinutes)
    : null;
  const remainingEstimate = (station, arrival, firstDeparture) => earliestArrival
    ? earliestArrival(station, arrival) - firstDeparture
    : arrival - firstDeparture + (bounds.get(station) ?? Infinity);
  const estimate = (state) => state.previousEdge
    ? remainingEstimate(state.station, state.arrivalMinutes, state.firstDepartureMinutes)
    : bounds.get(state.station) ?? Infinity;
  const queue = journeyQueue((a, b) => {
    const transfersFirst = modeConfig.rankBy === 'transfers' ? a.transfers - b.transfers : 0;
    return transfersFirst || estimate(a) - estimate(b) || rank(a, b);
  });
  if (bounds.has(from) && (!earliestArrival || Number.isFinite(earliestArrival(from, 0)))) queue.push({ station: from, previousEdge: null, serviceId: null, transfers: 0, stopCount: 0, elapsedMinutes: 0, arrivalMinutes: null, firstDepartureMinutes: null, edges: [], trainPrefix: '' });
  const results = directJourneyOptions(graph, from, to, dateValue, modeConfig.maxJourneyMinutes).sort(rank).slice(0, limit);
  const signatures = new Set(results.map((option) => option.trainNumbers.join('|') + '|' + option.firstDepartureMinutes));
  // At a concrete stop on the same train run, possible onward edges are identical.
  // Keep the shortest copy of each equal prefix and enough distinct, non-dominated
  // prefixes to preserve the requested number of alternative itineraries.
  const frontier = new WeakMap();
  const dominates = (a, b) => a.transfers <= b.transfers &&
    a.firstDepartureMinutes >= b.firstDepartureMinutes &&
    (a.transfers < b.transfers || a.firstDepartureMinutes > b.firstDepartureMinutes || a.stopCount <= b.stopCount);
  const remember = (edge, runDay, candidate) => {
    if (!frontier.has(edge)) frontier.set(edge, new Map());
    const run = frontier.get(edge);
    const prior = run.get(runDay) || [];
    const betterPrefixes = new Set();
    for (const seen of prior) {
      if (!dominates(seen, candidate)) continue;
      if (seen.trainPrefix === candidate.trainPrefix && seen.firstDepartureMinutes === candidate.firstDepartureMinutes) return false;
      betterPrefixes.add(seen.trainPrefix + '|' + seen.firstDepartureMinutes);
      if (betterPrefixes.size >= limit) return false;
    }
    const retained = prior.filter((seen) => {
      if (seen.trainPrefix !== candidate.trainPrefix || seen.firstDepartureMinutes !== candidate.firstDepartureMinutes || !dominates(candidate, seen)) return true;
      seen.superseded = true;
      return false;
    });
    retained.push(candidate);
    run.set(runDay, retained);
    return true;
  };

  let statesExplored = 0;
  let maxQueueSize = queue.size;
  let transfersUsed = 0;
  let discardedTransferLimit = 0;
  let discardedSearchLimit = 0;
  let discardedCalendarFiltering = 0;
  let truncated = false;
  let timedOut = false;
  let truncationReason = null;
  try {
    while (queue.size && statesExplored < modeConfig.maxStates) {
      const worst = results.length === limit ? results.at(-1) : null;
      const candidate = queue.peek();
      if (worst) {
        const moreTransfers = modeConfig.rankBy === 'transfers' && candidate.transfers > worst.transfers;
        const sameTransferRank = modeConfig.rankBy !== 'transfers' || candidate.transfers === worst.transfers;
        if (moreTransfers || (sameTransferRank && estimate(candidate) > worst.elapsedMinutes)) break;
      }
      if (nowMs() - searchStartMs >= modeConfig.timeoutMs) {
        discardedSearchLimit += queue.size;
        truncated = true;
        timedOut = true;
        truncationReason = 'timeout';
        break;
      }
      maxQueueSize = Math.max(maxQueueSize, queue.size);
      const state = queue.pop();
      if (state.superseded) continue;
      statesExplored += 1;
      if (statesExplored % modeConfig.yieldEvery === 0) {
        const progress = {
          statesExplored,
          routesFound: results.length,
          queueSize: queue.size,
          truncationReason
        };
        console.debug('journey-search progress', progress);
        onProgress?.(progress);
        await yieldToBrowser();
      }
      const mayAlight = !state.previousEdge || canLeave(state.previousEdge, state.arrivalMinutes);
      if (state.station === to && state.edges.length && mayAlight) {
        const segments = groupEdgesIntoSegments(state.edges);
        const summary = journeySummary(state.edges, segments, { totalMinutes: state.elapsedMinutes, allowOvernight: modeConfig.allowOvernight });
        transfersUsed = Math.max(transfersUsed, summary.transfers);
        const signature = summary.trainNumbers.join('|') + '|' + state.firstDepartureMinutes;
        if (!signatures.has(signature)) {
          signatures.add(signature);
          results.push({ ...state, ...summary, segments, stations: stationPathFromEdges(state.edges) });
          results.sort(rank);
          if (results.length > limit) results.pop();
        }
        continue;
      }
      const transferBuffer = state.previousEdge ? transferBufferMinutes(state.station) : 0;
      for (const edge of graph.get(state.station) || []) {
        if (!bounds.has(edge.to)) continue;
        const sameTrain = state.previousEdge?.service === edge.service;
        if (sameTrain && state.previousEdge.toStop !== edge.fromStop) continue;
        if (!sameTrain && !mayAlight) continue;
        const nextTransfers = state.previousEdge && !sameTrain ? state.transfers + 1 : state.transfers;
        if (nextTransfers > modeConfig.maxTransfers) {
          discardedTransferLimit += 1;
          continue;
        }
        if (state.previousEdge && state.arrivalMinutes === null) continue;
        const requiredDeparture = state.previousEdge
          ? state.arrivalMinutes + (sameTrain ? 0 : transferBuffer)
          : 0;
        const scheduled = operatingDeparture(edge, requiredDeparture, dateValue, {
          firstLeg: !state.previousEdge,
          sameRunDay: sameTrain ? state.previousEdge.runDay : undefined,
          searchDays: modeConfig.allowOvernight ? 1 : 0,
          runsOn
        });
        if (!scheduled) {
          discardedCalendarFiltering += 1;
          continue;
        }
        const edgeDepartureMinutes = scheduled.departure;
        const edgeArrivalMinutes = edgeDepartureMinutes + edge.travelMinutes;
        if (!sameTrain && !canBoard(edge, edgeDepartureMinutes)) continue;
        const firstDepartureMinutes = state.firstDepartureMinutes ?? edgeDepartureMinutes;
        if (firstDepartureMinutes === null) continue;
        const elapsedMinutes = edgeArrivalMinutes - firstDepartureMinutes;
        const estimatedElapsed = remainingEstimate(edge.to, edgeArrivalMinutes, firstDepartureMinutes);
        if (elapsedMinutes < 0 || estimatedElapsed > modeConfig.maxJourneyMinutes) continue;
        if (results.length === limit && modeConfig.rankBy === 'time' && estimatedElapsed > results.at(-1).elapsedMinutes) continue;
        if (queue.size >= modeConfig.maxQueueSize) {
          discardedSearchLimit += 1;
          truncated = true;
          truncationReason ||= 'queue-size';
          continue;
        }
        const absoluteEdge = { ...edge, runDay: scheduled.runDay, absoluteDepartureMinutes: edgeDepartureMinutes, absoluteArrivalMinutes: edgeArrivalMinutes };
        const next = {
          station: edge.to,
          previousEdge: absoluteEdge,
          serviceId: edge.service.service_id,
          transfers: nextTransfers,
          stopCount: state.stopCount + 1,
          elapsedMinutes,
          arrivalMinutes: edgeArrivalMinutes,
          firstDepartureMinutes,
          edges: [...state.edges, absoluteEdge],
          trainPrefix: sameTrain ? state.trainPrefix : state.trainPrefix + '|' + (edge.service.train_number || '')
        };
        if (remember(edge, scheduled.runDay, next)) queue.push(next);
      }
    }
    if (queue.size && statesExplored >= modeConfig.maxStates) {
      discardedSearchLimit += queue.size;
      truncated = true;
      truncationReason ||= 'state-limit';
    }
    return results
      .sort(rankJourneyStates(modeConfig))
      .slice(0, limit);
  } finally {
    const searchTimeMs = Math.round((nowMs() - searchStartMs) * 10) / 10;
    if (collectStats) lastJourneySearchStats = {
      graphNodes: graph.size,
      queueSize: queue.size,
      maxQueueSize,
      statesExplored,
      transfersUsed,
      resultCount: results.length,
      discardedTransferLimit,
      discardedSearchLimit,
      discardedOvernightAlignment: 0,
      discardedCalendarFiltering,
      activeServicesOnDate: calendarStats.activeServicesOnDate,
      filteredServices: calendarStats.filteredServices,
      calendarMatches: calendarStats.calendarMatches,
      searchTimeMs,
      truncated,
      timedOut,
      truncationReason
    };
    if (collectStats) {
      console.info('journey-search stats', lastJourneySearchStats);
      console.timeEnd(timerName);
    }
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

const confidenceLabels = {
  operator: 'Operator timetable checked',
  mixed: 'Partly checked',
  planned: 'Planned · not operator-confirmed',
  stored: 'Saved data · not checked',
  unchecked: 'Not verified'
};
const confidenceBadge = (kind) => `<span class="source-badge source-${kind}">${confidenceLabels[kind]}</span>`;
const sourceGuide = `<details class="timetable-source-guide">
  <summary>How to read these labels</summary>
  <dl>
    <div><dt>Operator timetable checked</dt><dd>Compared with a published operator schedule for the relevant date.</dd></div>
    <div><dt>Planned · not operator-confirmed</dt><dd>At least one train comes from the <a href="https://arhiva.infrazs.rs/pristup-infrastrukturi/red_voznje-2/" target="_blank" rel="noopener">railway infrastructure timetable</a>. Check the times and operating days with Srbija Voz before travelling.</dd></div>
    <div><dt>Partly checked</dt><dd>Some legs were checked; use the label next to each train.</dd></div>
    <div><dt>Saved data · not checked</dt><dd>From the imported timetable, not rechecked against the operator.</dd></div>
    <div><dt>Not verified</dt><dd>The source or operating dates have not been verified for this trip.</dd></div>
  </dl>
  <p>Timetable files are not automatically published. No live delay or cancellation data. Check with the operator before you travel.</p>
</details>`;
const missingCoverageNote = '<p class="timetable-unconfirmed">No matching timetable data for this route and date. That does not mean trains are cancelled.</p>';

const renderJourneyTimeline = (option, dateValue) => option.segments.map((segment, segmentIndex) => {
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
      ${option.segments.length > 1 ? `<div class="timeline-source">${confidenceBadge(legConfidence(segment, dateValue))}</div>` : ''}
      <div class="timeline-stop timeline-destination"><time>${clock(segment.arrival, segment.absoluteArrivalMinutes)}</time><strong>${segment.to}</strong></div>
      ${nextSegment ? `<div class="timeline-transfer${tightConnection ? ' connection-tight' : ''}">
        <strong>Change at ${segment.to} · ${transferLabel}</strong>
        <span>${clock(segment.arrival, segment.absoluteArrivalMinutes)} arrival → ${clock(nextSegment.departure, nextSegment.absoluteDepartureMinutes)} departure · Train ${nextSegment.service.train_number || 'number not listed'}</span>
        ${tightConnection ? '<small>Short connection. Check with the operator before travel.</small>' : ''}
      </div>` : ''}
    </div>
  `;
}).join('');

const renderJourneyOption = (option, index, dateValue) => `
  <button class="journey-card itinerary-card${index === 0 ? ' selected' : ''}" type="button" data-option-index="${index}" aria-pressed="${index === 0}">
    <div class="itinerary-card-header">
      <h3>${journeyOptionTitle(index)}</h3>
      <span>${option.transfers === 0 ? 'Direct' : `${option.transfers} transfer${option.transfers === 1 ? '' : 's'}`}</span>
    </div>
    <div class="itinerary-source">${confidenceBadge(journeyConfidence(option.segments, dateValue))}</div>
    <div class="journey-timeline">
      ${renderJourneyTimeline(option, dateValue)}
    </div>
    <dl class="itinerary-summary">
      <div><dt>Travel time</dt><dd>${durationLabel(option.totalMinutes)}</dd></div>
      <div><dt>Transfers</dt><dd>${option.transfers}</dd></div>
      <div><dt>Train numbers</dt><dd>${option.trainNumbers.join(' + ')}</dd></div>
    </dl>
  </button>
`;


// Keep the curated places here; the planner and its graph still retain every station.
const exploreCities = [
  { name: 'Beograd', hub: true, stops: ['Beograd centar'], reason: 'Kalemegdan fortress and the Sava–Danube confluence.' },
  { name: 'Novi Sad', hub: true, stops: ['Petrovaradin', 'TPS Novi Sad', 'Novi Sad TPS'], reason: 'Petrovaradin Fortress, the Danube and the old town.' },
  { name: 'Niš', hub: true, stops: ['Niš'], reason: 'Niš Fortress and the Mediana archaeological site.' },
  { name: 'Subotica', hub: true, stops: ['Subotica'], reason: 'Art Nouveau architecture and the historic City Hall.' },
  { name: 'Sremski Karlovci', stops: ['Sremski Karlovci'], reason: 'A walkable historic centre, wineries and Danube views.' },
  { name: 'Valjevo', stops: ['Valjevo'], reason: 'The old Tešnjar bazaar and the Gradac river valley.' },
  { name: 'Užice', stops: ['Užice'], reason: 'The Old Town fortress above the Đetinja Gorge.' },
  { name: 'Vršac', stops: ['Vršac'], reason: 'Vršac Tower and views over Banat.' }
];
let exploreScanVersion = 0;
let exploreJourneys = [];
const exploreNetworkScope = { countries: new Set(['Serbia']), includeInternational: false };
const exploreIntro = '<p>Choose a city and date to see a short list of places worth visiting.</p>';
const exploreEscape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const exploreMatchingStops = (city, stations) => city.stops.map((candidate) =>
  stations.find((station) => normalizeSearch(station) === normalizeSearch(candidate))
).filter(Boolean);
const populateExploreSelector = (stations) => {
  const field = document.querySelector('#explore-station');
  const previous = field.value;
  const available = exploreCities.filter((city) => city.hub && exploreMatchingStops(city, stations).length);
  field.replaceChildren(...available.map((city) => new Option(city.name, city.name)));
  if (available.some((city) => city.name === previous)) field.value = previous;
  document.querySelector('#explore-date').value ||= todayIsoDate();
  document.querySelector('#run-reachability').disabled = available.length === 0;
};

const exploreClock = (minutes) => {
  if (!Number.isFinite(minutes) || minutes < 0) return '–';
  const time = padDatePart(Math.floor(minutes / 60) % 24) + ':' + padDatePart(minutes % 60);
  return time + (minutes >= 1440 ? ' +' + Math.floor(minutes / 1440) + 'd' : '');
};
const exploreTransfers = (count) => count ? count + (count === 1 ? ' transfer' : ' transfers') : 'Direct';
const exploreTransferClass = (count) => count === 0 ? 'reach-direct' : count === 1 ? 'reach-one-transfer' : 'reach-two-transfer';
const exploreSort = (a, b) => a.route.elapsedMinutes - b.route.elapsedMinutes || a.route.transfers - b.route.transfers || a.route.firstDepartureMinutes - b.route.firstDepartureMinutes;

const renderExploreMap = (originStation, journeys) => {
  selectedServiceIds = new Set();
  document.body.classList.remove('service-selected');
  routeElements.forEach((item) => item.classList.remove('selected-route'));
  servicePath.removeAttribute('d');
  serviceTrainLabel.textContent = '';
  const originPoint = stationCoordinates[originStation];
  const markers = [];
  if (originPoint) markers.push(`<circle class="service-stop explore-origin" cx="${originPoint.x}" cy="${originPoint.y}" r="14"><title>${exploreEscape(originStation)}</title></circle>`);
  const points = [originPoint];
  const signposts = originPoint ? [{ name: originStation, point: originPoint, role: 'start' }] : [];
  for (const { city, to, route } of journeys) {
    const point = stationCoordinates[to];
    if (!point) continue;
    points.push(point);
    signposts.push({ name: city.name, point, role: 'destination' });
    markers.push(`<circle class="service-stop reachability-stop ${exploreTransferClass(route.transfers)}" cx="${point.x}" cy="${point.y}" r="10"><title>${exploreEscape(city.name)} · ${durationLabel(route.elapsedMinutes)} · ${exploreTransfers(route.transfers)}</title></circle>`);
  }
  serviceStopMarkers.innerHTML = markers.join('');
  setItineraryMap(signposts, 'explore');
  if (points.filter(Boolean).length > 1) zoomToPoints(points.filter(Boolean));
};

const clearExploreResult = () => {
  exploreScanVersion += 1;
  exploreJourneys = [];
  exploreResult.innerHTML = exploreIntro;
  exploreResult.removeAttribute('aria-busy');
  if (document.body.dataset.activeSection === 'explore') {
    renderExploreMap(null, []);
    adjustMapView('reset');
  }
  const submit = document.querySelector('#run-reachability');
  submit.textContent = 'Find places to visit';
  submit.disabled = !document.querySelector('#explore-station').value;
};

const runUnifiedReachability = async () => {
  if (!prepareStationComboboxSubmission('explore-station')) return;
  const request = ++exploreScanVersion;
  const submit = document.querySelector('#run-reachability');
  const cityName = document.querySelector('#explore-station').value;
  const origin = exploreCities.find((city) => city.name === cityName && city.hub);
  const dateValue = document.querySelector('#explore-date').value;
  const maxTransfers = Number(document.querySelector('#explore-transfer-limit').value);
  const maxMinutes = Number(document.querySelector('#explore-time-limit').value);
  if (!origin || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    exploreResult.innerHTML = '<p>Choose a city and a valid date.</p>';
    return;
  }
  exploreJourneys = [];
  const stillCurrent = () => request === exploreScanVersion && document.body.dataset.activeSection === 'explore';
  const coverage = timetableCoverageNotice(dateValue, exploreNetworkScope);
  const stations = uniqueStations();
  const originStops = exploreMatchingStops(origin, stations);
  const found = [];
  submit.disabled = true;
  submit.textContent = 'Checking timetables…';
  exploreResult.innerHTML = '<p>Checking connections to selected cities…</p>';
  exploreResult.setAttribute('aria-busy', 'true');
  try {
    await yieldToBrowser();
    if (!stillCurrent()) return;
    for (const city of exploreCities.filter((entry) => entry !== origin)) {
      let best;
      const destinationStops = exploreMatchingStops(city, stations);
      for (const from of originStops) for (const to of destinationStops) {
        const journeys = await findJourneyOptions(from, to, 4, { dateValue, networkScope: exploreNetworkScope, maxTransfers, maxJourneyMinutes: maxMinutes, collectStats: false });
        if (!stillCurrent()) return;
        for (const route of journeys) {
          if (!route.segments?.length || !Number.isFinite(route.elapsedMinutes) || route.elapsedMinutes > maxMinutes || route.transfers > maxTransfers) continue;
          const match = { city, from, to, route, dateValue };
          if (!best || exploreSort(match, best) < 0) best = match;
        }
      }
      if (best) found.push(best);
      await yieldToBrowser();
      if (!stillCurrent()) return;
    }
    exploreJourneys = found.sort(exploreSort);
    renderExploreMap(exploreJourneys[0]?.from || originStops[0], exploreJourneys);
    const cityHeading = exploreEscape(cityName);
    const dateHeading = displayJourneyDate(dateValue);
    const shown = exploreJourneys.length;
    const resultCount = shown
      ? `${shown} ${shown === 1 ? 'place' : 'places'} found within ${durationLabel(maxMinutes)}`
      : coverage ? 'No available timetable results' : 'No places in this shortlist matched';
    exploreResult.innerHTML = `
      <h3>From ${cityHeading}</h3>
      <p class="explore-summary">${dateHeading} · ${resultCount}</p>
      ${coverage}
      ${shown ? '<p class="explore-note">One-way scheduled journeys. Transfer waits are included; time to and from stations is not.</p>' : coverage ? '' : '<p>Try a different date, a longer journey, or more transfers.</p>'}
      ${shown ? sourceGuide : ''}
      ${coverage ? '' : '<p class="explore-note">A missing result can also mean incomplete timetable coverage.</p>'}
      <ul class="explore-destinations">${exploreJourneys.map(({ city, from, to, route }, i) => `
        <li class="explore-destination">
          <div class="explore-card-heading"><h4>${exploreEscape(city.name)}</h4><span>${durationLabel(route.elapsedMinutes)} · ${exploreTransfers(route.transfers)}</span></div>
          <p>${exploreEscape(city.reason)}</p>
          ${confidenceBadge(journeyConfidence(route.segments, dateValue))}
          <p class="explore-rail"><strong>${exploreClock(route.firstDepartureMinutes)} → ${exploreClock(route.arrivalMinutes)}</strong><span>${exploreEscape(from)} → ${exploreEscape(to)}</span></p>
          <button class="explore-route-button" type="button" data-explore-journey="${i}">See trains</button>
        </li>`).join('')}</ul>`;
    serviceDetail.innerHTML = '<p>Map markers show the railway stations for the selected city trips.</p>';
  } catch (error) {
    if (!stillCurrent()) return;
    console.warn('City discovery could not complete', error);
    exploreResult.innerHTML = '<p>Timetable search could not finish. Try again.</p>';
  } finally {
    if (request === exploreScanVersion) {
      if (!stillCurrent()) exploreResult.innerHTML = exploreIntro;
      submit.disabled = false;
      submit.textContent = 'Find places to visit';
      exploreResult.removeAttribute('aria-busy');
    }
  }
};

const renderJourneyResult = async (from, to, mode = 'fastest', dateValue = todayIsoDate(), networkScope = defaultNetworkCoverage()) => {
  const resultPanel = document.querySelector('.journey-result');
  if (from === to) {
    resultPanel.innerHTML = '<p>Choose two different stations.</p>';
    return;
  }
  if (passengerStationClosed(from, dateValue) || passengerStationClosed(to, dateValue)) {
    resultPanel.innerHTML = '<p>Novi Beograd is closed to passengers from 9 September through 31 December 2026. Select an available station such as Beograd centar or check Tošin bunar with the operator.</p><p><a href="' + noviBeogradClosureSource + '">Srbija Voz notice</a></p>';
    resetSelection();
    return;
  }
  const calendarInfo = calendarInfoForDate(dateValue);
  if (calendarInfo.activeServicesOnDate === 0) {
    const nearestDates = nearestAvailableDates(dateValue, 2, { networkScope });
    resultPanel.innerHTML = `
      ${missingCoverageNote}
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
  // Do not show an option that leaves earlier, arrives no sooner and changes more trains.
  currentJourneyOptions = currentJourneyOptions.filter((option, _, alternatives) => !alternatives.some((better) =>
    better.firstDepartureMinutes >= option.firstDepartureMinutes
    && better.arrivalMinutes <= option.arrivalMinutes
    && better.transfers <= option.transfers
    && (better.firstDepartureMinutes > option.firstDepartureMinutes
      || better.arrivalMinutes < option.arrivalMinutes
      || better.transfers < option.transfers)
  ));
  if (!currentJourneyOptions.length) {
    const limitMessage = lastJourneySearchStats?.truncated
      ? '<p>We could not find a route quickly enough.</p><p>Try another date, nearby stations, or a broader search.</p>'
      : missingCoverageNote + '<p>Try another date or nearby stations.</p>';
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
    <p class="timetable-live-note">Scheduled times only; no live updates.</p>
    ${sourceGuide}
    ${currentJourneyOptions.map((option, index) => renderJourneyOption(option, index, dateValue)).join('')}
  `;
  serviceDetail.innerHTML = '<p>Journey highlighted. Select an option for alternate itineraries, or select an individual service card for its full stop list.</p>';
};

const plannerStationServices = () => services.filter((service) => serviceInNetworkScope(service, selectedNetworkCoverage()));
const populatePlannerStations = () => {
  const stations = [...new Set(plannerStationServices().flatMap(stopNames))].sort((a, b) => a.localeCompare(b));
  const origin = document.querySelector('#from-station');
  const destination = document.querySelector('#to-station');
  const previousOrigin = origin.value, previousDestination = destination.value;
  const grouped = new Map();
  for (const station of stations) {
    const country = stationCountry(station);
    if (!grouped.has(country)) grouped.set(country, []);
    grouped.get(country).push(station);
  }
  const makeOptions = () => [...grouped.keys()].sort().map((country) => {
    const group = document.createElement('optgroup');
    group.label = country;
    group.append(...grouped.get(country).map((station) => new Option(station, station)));
    return group;
  });
  origin.replaceChildren(...makeOptions());
  destination.replaceChildren(...makeOptions());
  origin.value = (stations.includes(previousOrigin) && previousOrigin) || stations.find((station) => normalizeSearch(station) === 'beograd centar') || stations[0] || '';
  destination.value = (stations.includes(previousDestination) && previousDestination !== origin.value && previousDestination) ||
    stations.find((station) => station === 'Subotica' && station !== origin.value) || stations.find((station) => station !== origin.value) || '';
  document.querySelector('#find-route-button').disabled = stations.length < 2;
};
const displayPlannerMode = () => {
  const international = selectedNetworkCoverage().includeInternational;
  document.querySelector('#planner-mode-description').textContent = international
    ? 'On · Serbia and selected international corridors'
    : 'Off · Search within Serbia';
  document.querySelector('#international-coverage').hidden = !international;
  const mapServices = document.body.dataset.activeSection === 'explore' ? services.filter((service) => serviceInNetworkScope(service, exploreNetworkScope)) : plannerStationServices();
  renderNetworkMap(mapServices);
};

const populateJourneySelectors = () => {
  displayPlannerMode();
  populatePlannerStations();
  document.querySelector('#include-international-services').disabled = !services.length;
  const datedEntries = calendarDates.map((entry) => String(entry.date)).filter((date) => /^\d{8}$/.test(date)).sort();
  const coverage = document.querySelector('#timetable-coverage');
  const lastDatedService = datedEntries.at(-1);
  if (lastDatedService) {
    const date = lastDatedService.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const plannedEnd = services.filter(service => service.source === 'infrastructure_timetable').map(service => service.operating_until).sort().at(-1);
    coverage.textContent = 'Base timetable through ' + displayJourneyDate(date) + (plannedEnd
      ? '. Selected Serbian routes have provisional times through ' + plannedEnd + '.'
      : '. Some routes use separate dates.');
    coverage.hidden = false;
  }
  const stations = uniqueStations();
  document.querySelector('#journey-date').value ||= todayIsoDate();
  populateExploreSelector(stations);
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
  operatorServiceReplacements = new Map();
  for (const service of services) {
    if (!hasOperatorDates(service)) continue;
    for (const [ids, serviceDaysOnly] of [[service.supersedes_service_ids, false], [service.supersedes_on_service_days_ids, true]]) {
      for (const oldId of ids || []) {
        operatorServiceReplacements.set(oldId, [...(operatorServiceReplacements.get(oldId) || []), { other: service, serviceDaysOnly }]);
      }
    }
  }
  await loadCalendar();
  buildStationConnectivity();
  populateJourneySelectors();
  renderServices();
};

const setSearchLoading = (isLoading) => {
  const findButton = document.querySelector('#find-route-button');
  const resultPanel = document.querySelector('.journey-result');
  findButton.disabled = isLoading || document.querySelector('#from-station').options.length < 2;
  document.querySelector('#include-international-services').disabled = isLoading || !services.length;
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
  if (!prepareStationComboboxSubmission('from-station', 'to-station')) return;
  if (isJourneySearchRunning || document.querySelector('#from-station').options.length < 2) return;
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
  planner: 'journey',
  explore: 'explore'
};

const setAtlasSection = (section = 'planner', { focus = true } = {}) => {
  document.body.dataset.activeSection = section;
  const panelName = atlasSectionPanels[section] || atlasSectionPanels.planner;
  document.querySelectorAll('[data-section]').forEach((item) => {
    const isActive = item.dataset.section === section;
    item.classList.toggle('active', isActive);
    item.setAttribute('aria-pressed', String(isActive));
  });
  document.querySelectorAll('[data-panel]').forEach((panel) => {
    panel.classList.toggle('hidden', panel.dataset.panel !== panelName);
  });

  if (services.length) displayPlannerMode();
  if (section === 'planner' && focus) {
    focusStationCombobox('from-station');
  }
  if (section === 'explore') {
    if (focus) focusStationCombobox('explore-station');
  }
};

const attachUiHandlers = () => {
  enhanceStationSelects('from-station', 'to-station', 'explore-station');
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
  document.querySelectorAll('#explore-station, #explore-date, #explore-transfer-limit, #explore-time-limit').forEach((control) =>
    control.addEventListener('change', clearExploreResult));
  exploreResult.addEventListener('click', (event) => {
    const button = event.target.closest('[data-explore-journey]');
    const journey = button && exploreJourneys[Number(button.dataset.exploreJourney)];
    if (!journey) return;
    setAtlasSection('planner', { focus: false });
    const from = document.querySelector('#from-station');
    const to = document.querySelector('#to-station');
    if (![...from.options].some((item) => item.value === journey.from) || ![...to.options].some((item) => item.value === journey.to)) return;
    from.value = journey.from;
    to.value = journey.to;
    syncStationComboboxes('from-station', 'to-station');
    document.querySelector('#journey-date').value = journey.dateValue;
    runJourneySearch();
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
  document.querySelector('#include-international-services').addEventListener('change', () => {
    populatePlannerStations();
    closeMapStation();
    displayPlannerMode();
    currentJourneyOptions = [];
    resetSelection();
    document.querySelector('.journey-result').innerHTML = '<p>Choose two stations and select Find trains.</p>';
  });
  document.querySelector('#swap-stations').addEventListener('click', () => {
    const origin = document.querySelector('#from-station');
    const destination = document.querySelector('#to-station');
    [origin.value, destination.value] = [destination.value, origin.value];
    syncStationComboboxes('from-station', 'to-station');
  });
  document.querySelector('#find-route-button').addEventListener('click', runJourneySearch);
  const stationCard = document.querySelector('.map-station-card');
  const stationName = document.querySelector('#map-station-name');
  let stationTrigger = null;
  const closeMapStation = ({ restoreFocus = false } = {}) => {
    stationCard.hidden = true;
    if (restoreFocus && stationTrigger?.isConnected) stationTrigger.focus();
    stationTrigger = null;
  };
  stationCard.querySelector('.map-station-close').addEventListener('click', () => closeMapStation({ restoreFocus: true }));
  stationCard.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMapStation({ restoreFocus: true });
  });
  stationCard.querySelectorAll('[data-plan-station]').forEach((button) => button.addEventListener('click', () => {
    const input = document.querySelector('#' + button.dataset.planStation + '-station');
    if (![...input.options].some((option) => option.value === stationName.textContent)) return;
    input.value = stationName.textContent;
    syncStationComboboxes(input.id);
    closeMapStation();
    setAtlasSection('planner', { focus: false });
    focusStationCombobox(input.id);
  }));
  const openNetworkStation = (target) => {
    if (suppressMapClick) return;
    const trigger = target.closest('[data-network-station]');
    const station = trigger?.dataset.networkStation;
    if (!station || !stationServices(station).length) return;
    stationTrigger = trigger;
    stationName.textContent = station;
    document.querySelector('#map-station-country').textContent = stationCountry(station);
    const inPlanner = [...document.querySelector('#from-station').options].some((option) => option.value === station);
    const note = stationCard.querySelector('.map-station-note');
    note.textContent = inPlanner ? '' : 'Not in the current Journey Planner coverage.';
    note.hidden = inPlanner;
    stationCard.querySelector('.map-station-actions').hidden = !inPlanner;
    stationCard.hidden = false;
    stationName.focus({ preventScroll: true });
    stationCard.scrollIntoView({ block: 'nearest' });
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
    syncStationComboboxes('explore-station');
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
