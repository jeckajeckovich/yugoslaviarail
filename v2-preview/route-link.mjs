const safeStation = (value) => typeof value === 'string' && value.trim() === value &&
  value.length > 0 && value.length <= 120 && !/[\u0000-\u001f\u007f]/u.test(value);

const safeDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

const valid = ({ from, to, date }) => safeStation(from) && safeStation(to) && from !== to && safeDate(date);

export function parseRouteLink(value) {
  try {
    const params = new URL(value).searchParams;
    if (['from', 'to', 'date', 'intl'].some((key) => params.getAll(key).length > 1)) return null;
    const intl = params.get('intl');
    if (intl !== null && intl !== '1') return null;
    const route = { from: params.get('from'), to: params.get('to'), date: params.get('date'), international: intl === '1' };
    return valid(route) ? route : null;
  } catch {
    return null;
  }
}

export function makeRouteLink(origin, route) {
  if (!valid(route)) return null;
  const url = new URL('/', origin);
  url.searchParams.set('from', route.from);
  url.searchParams.set('to', route.to);
  url.searchParams.set('date', route.date);
  if (route.international) url.searchParams.set('intl', '1');
  return url.href;
}
