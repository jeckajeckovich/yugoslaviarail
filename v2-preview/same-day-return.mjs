const DAY = 1440;
const sameDay = (time) => Number.isFinite(time) && time >= 0 && time < DAY;

/** Build all board-to-alight rides on the selected civil day. Runs carry actual stops, not inferred transfer edges. */
export function buildSameDayRides(runs) {
  const forward = new Map();
  const reverse = new Map();
  const add = (map, from, ride) => {
    if (!map.has(from)) map.set(from, []);
    map.get(from).push(ride);
  };
  for (const run of runs) {
    const { stops, service } = run;
    for (let i = 0; i < stops.length - 1; ++i) {
      const board = stops[i];
      if (!board.canBoard || !sameDay(board.departureMinutes)) continue;
      for (let j = i + 1; j < stops.length; ++j) {
        const alight = stops[j];
        if (!alight.canLeave || !sameDay(alight.arrivalMinutes)
          || alight.arrivalMinutes < board.departureMinutes || alight.station === board.station) continue;
        const segment = {
          service, from: board.station, to: alight.station,
          departure: board.departure, arrival: alight.arrival,
          absoluteDepartureMinutes: board.departureMinutes,
          absoluteArrivalMinutes: alight.arrivalMinutes,
          stations: stops.slice(i, j + 1).map((stop) => stop.station)
        };
        add(forward, board.station, { to: alight.station, dep: board.departureMinutes, arr: alight.arrivalMinutes, segment });
        add(reverse, alight.station, { to: board.station, dep: DAY - alight.arrivalMinutes, arr: DAY - board.departureMinutes, segment });
      }
    }
  }
  return { forward, reverse };
}

function search(from, graph, maxTransfers, maxMinutes, transferBuffer) {
  let layer = new Map([[from, [{ arrival: 0, departure: null, segments: [] }]]]);
  const best = new Map();
  const better = (x, y) => x.arrival - y.arrival || x.segments.length - y.segments.length || y.departure - x.departure;
  for (let hops = 1; hops <= maxTransfers + 1 && layer.size; ++hops) {
    const next = new Map();
    for (const [station, labels] of layer) {
      const rides = graph.get(station) || [];
      const buffer = hops > 1 ? transferBuffer(station) : 0;
      for (const label of labels) for (const ride of rides) {
        if (ride.dep < label.arrival + buffer || ride.to === from) continue;
        const departure = label.departure ?? ride.dep;
        if (ride.arr - departure > maxMinutes) continue;
        const entries = next.get(ride.to) || [];
        // An earlier arrival with a later first departure leaves more time
        // for both the transfer and the maximum duration constraint.
        if (entries.some((x) => x.arrival <= ride.arr && x.departure >= departure)) continue;
        const candidate = { departure, arrival: ride.arr, segments: [...label.segments, ride.segment] };
        next.set(ride.to, [...entries.filter((x) => x.arrival < candidate.arrival || x.departure > candidate.departure), candidate]);
        if (!best.has(ride.to) || better(candidate, best.get(ride.to)) < 0) best.set(ride.to, candidate);
      }
    }
    layer = next;
  }
  return best;
}

const itinerary = (label, reversed) => {
  const segments = reversed ? [...label.segments].reverse() : label.segments;
  const firstDepartureMinutes = segments[0].absoluteDepartureMinutes;
  const arrivalMinutes = segments.at(-1).absoluteArrivalMinutes;
  const elapsedMinutes = arrivalMinutes - firstDepartureMinutes;
  return { segments, firstDepartureMinutes, arrivalMinutes, elapsedMinutes, totalMinutes: elapsedMinutes, transfers: segments.length - 1 };
};

/** Exact earliest arrival and latest leaving time per station, subject to both leg limits. */
export function sameDayFrom(graph, origin, { maxTransfers, maxMinutes, transferBuffer, minimumVisitMinutes = 30 }) {
  const outbound = search(origin, graph.forward, maxTransfers, maxMinutes, transferBuffer);
  const returns = search(origin, graph.reverse, maxTransfers, maxMinutes, transferBuffer);
  const pairs = new Map();
  for (const [station, first] of outbound) {
    const returnLabel = returns.get(station);
    if (!returnLabel) continue;
    const visitMinutes = DAY - returnLabel.arrival - first.arrival;
    if (visitMinutes < minimumVisitMinutes) continue;
    pairs.set(station, { outbound: itinerary(first, false), returnTrip: itinerary(returnLabel, true), visitMinutes });
  }
  return pairs;
}
