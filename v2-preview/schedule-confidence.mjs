import { matchesOperatorDate } from './timetable-validity.mjs';

const officialSource = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && [
      'www.srbvoz.rs', 'srbijavoz.rs', 'www.mavcsoport.hu',
      'www.zpcg.me', 'www.hzpp.hr', 'hzpp.hr', 'potniski.sz.si'
    ].includes(url.hostname);
  } catch {
    return false;
  }
};

function operatorDay(segment, dateValue) {
  const raw = /^(\d+):(\d\d)$/.exec(segment.departure ?? '');
  if (!raw || !Number.isFinite(segment.absoluteDepartureMinutes)) return dateValue;
  const relative = Number(raw[1]) * 60 + Number(raw[2]);
  const offset = Math.floor((segment.absoluteDepartureMinutes - relative) / 1440);
  if (!Number.isFinite(offset) || Math.abs(offset) > 30) return dateValue;
  const day = new Date(dateValue + 'T12:00:00Z');
  if (!Number.isFinite(day.valueOf())) return dateValue;
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export function legConfidence(segment, dateValue) {
  const service = segment.service ?? {};
  if (service.source === 'operator_timetable' && officialSource(service.source_details?.url)
      && matchesOperatorDate(service, operatorDay(segment, dateValue))) return 'operator';
  if (service.source === 'infrastructure_timetable' &&
      matchesOperatorDate(service, operatorDay(segment, dateValue))) return 'planned';
  // Spot-check only the exact section, date and times actually compared with Srbija Voz's PDF.
  if (dateValue === '2026-12-11' && operatorDay(segment, dateValue) === dateValue
      && service.train_number === 'Re 2121' && segment.from === 'Beograd centar' && segment.to === 'Valjevo'
      && segment.departure === '07:09' && segment.arrival === '08:36') return 'operator';
  return service.service_calendar_id ? 'stored' : 'unchecked';
}

export function journeyConfidence(segments, dateValue) {
  const qualities = segments.map(segment => legConfidence(segment, dateValue));
  if (qualities.includes('planned')) return 'planned';
  const checked = qualities.filter(quality => quality === 'operator').length;
  return !qualities.length ? 'unchecked'
    : checked === qualities.length ? 'operator' : checked > 0 ? 'mixed'
    : qualities.includes('unchecked') ? 'unchecked' : 'stored';
}
