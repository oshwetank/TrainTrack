/* The second live source. It is asked only when the first is down, blocked or out of questions. Its answers are turned
   into the first one's shape here, so the app never needs to know which of the two spoke.
   Off until its key is set:  npx wrangler secret put RAILCORE_API_KEY */
const BASE = 'https://ir.railcore.tech/v1';
const clock = v => /T(\d\d:\d\d)/.exec(v || '')?.[1] ?? null;
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
const num = (...v) => v.find(Number.isFinite) ?? null;

const board = d => ({ station: { code: d.station_code }, trains: (d.trains || []).map(t => {
  const S = t.status, told = t.timing_basis === 'live', type = S === 'CANCELLED' ? 'cancelled' : S === 'DEPARTED' || (t.departed_current_station && t.current_station_code === d.station_code) ? 'departed' : S === 'AT_STATION' || S === 'ARRIVED' ? 'at-station' : 'upcoming';
  return { train: { number: String(t.train_number), name: t.extended_train_name || t.train_name, source: t.source_station_code, destination: t.destination_station_code },
    stop: drop({ arrival: clock(t.scheduled_arrival), departure: clock(t.scheduled_departure), platform: t.platform_number }),
    /* A time taken only from the timetable is not a report: no lateness is claimed. */
    live: drop({ type, startDate: t.start_date, expectedArrivalTime: t.estimated_arrival, expectedDepartureTime: t.estimated_departure, delayMinutes: told ? num(t.departure_delay_minutes, t.arrival_delay_minutes) : null }) };
}).filter(t => t.live.startDate) });

function train(d) {
  const S = d.stations || [], here = S.find(s => s.station_code === d.current_station_code);
  const status = d.cancellation?.fully_cancelled || d.status === 'CANCELLED' ? 'cancelled' : ['RUNNING', 'AT_STATION', 'DIVERTED'].includes(d.status) ? 'running' : d.status === 'COMPLETED' ? 'completed' : String(d.status || '').toLowerCase();
  return drop({ trainNumber: String(d.train_number), trainName: d.train_name, startDate: d.journey_date || d.start_date, lastUpdatedAt: d.last_reported_at, status, isLive: status === 'running' && !!d.last_reported_at, delayMinutes: num(d.delay_minutes),
    currentLocation: drop({ stationCode: d.current_station_code, stationName: d.current_station_name, distanceFromOriginKm: num(d.distance_covered_km, here?.distance_km), delayMinutes: num(d.delay_minutes) }),
    route: S.map(s => drop({ sequence: s.sequence, stationCode: s.station_code, stationName: s.station_name, isHalt: s.is_stopping !== false && s.stop_type !== 'PASSING', status: s.has_departed ? 'departed' : 'upcoming', scheduledArrival: s.scheduled_arrival, scheduledDeparture: s.scheduled_departure, actualArrival: s.actual_arrival, actualDeparture: s.actual_departure, provenance: s.actual_arrival || s.actual_departure ? 'observed' : null, platform: s.platform_number, distance: num(s.distance_km) })) });
}

function ticket(d) {
  const at = s => s && { code: s.station_code, name: s.station_name };
  return { train: { number: String(d.train_number), name: d.train_name, source: at(d.train_source_station), destination: at(d.train_destination_station), boardingPoint: at(d.boarding_station || d.from_station), reservationUpto: at(d.reservation_upto || d.to_station) },
    journey: { date: d.boarding_date || d.journey_date, class: d.class_code }, charting: { isPrepared: d.chart_prepared === true },
    passengers: (d.passengers || []).map(p => { const now = p.current_status || p.ticket_status || '', off = d.train_cancelled === true || /^can/i.test(p.state || now); return drop({ currentStatus: now, bookingStatus: p.booking_status, coach: p.current_coach || p.coach, berthNumber: p.current_berth_number ?? p.berth_number, berthCode: p.current_berth_type || p.berth_type, isConfirmed: !off && /^(cnf|confirm)/i.test(p.state || now), isCancelled: off }); }) };
}

/* The same question for the second source, by the path the app asked. */
const ASK = [
  [/^\/stations\/(\w+)\/live$/, m => `/stations/${m[1]}/live?window_hours=4`, board],
  [/^\/trains\/(\d{5})\/live$/, m => `/trains/${m[1]}/live`, train],
  [/^\/pnr\/(\d{10})$/, m => `/pnr/${m[1]}`, ticket],
];
/** Ask the second source. Resolves to { status, body?, retryAfter? }, like the first. */
export async function askBackup(fetchImpl, apiKey, key) {
  const [re, path, turn] = ASK.find(([r]) => r.test(key)) || []; if (!re) return { status: 404 };
  try {
    const r = await fetchImpl(BASE + path(key.match(re)), { headers: { 'X-RailCore-Key': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { status: r.status, retryAfter: Number(r.headers.get('Retry-After')) || 0 };
    const j = await r.json(); if (!j?.data) return { status: 502 }; return { status: 200, body: JSON.stringify({ success: true, data: turn(j.data) }) };
  } catch (e) { return { status: e?.name === 'TimeoutError' ? 504 : 502 }; }
}
