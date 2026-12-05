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
  // Spot-check only sections, dates and times actually compared with Srbija Voz's PDFs.
  // December 6: bg_ml_lp_st_ni.pdf, pages 1–2 (both trains are unmarked in its service calendar).
  const exactOperatorChecks = [
    ['2026-12-06', 'Re 2903', 'Beograd centar', 'Niš', '07:30', '14:08'],
    ['2026-12-06', 'Re 2905', 'Beograd centar', 'Niš', '13:39', '20:06'],
    ['2026-12-06', 'B 691', 'Beograd centar', 'Niš', '15:40', '21:11'],
    ['2026-12-11', 'Re 2121', 'Beograd centar', 'Valjevo', '07:09', '08:36']
  ];
  if (operatorDay(segment, dateValue) === dateValue &&
      exactOperatorChecks.some(([date, number, from, to, departure, arrival]) =>
        dateValue === date && service.train_number === number && segment.from === from && segment.to === to
        && segment.departure === departure && segment.arrival === arrival)) return 'operator';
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
