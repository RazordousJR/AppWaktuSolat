export const zoneTime = 'Asia/Kuala_Lumpur';
export const dayMs = 86_400_000;
const malaysiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: zoneTime, year: 'numeric', month: '2-digit', day: '2-digit',
});
export const isoDay = (date) => malaysiaDate.format(date);
export const normalize = (angle) => ((angle % 360) + 360) % 360;
export const turnBy = (bearing, heading) => normalize(bearing - heading + 180) - 180;

export const prayers = [
  ['fajr', 'Subuh', 'sunrise'], ['syuruk', 'Syuruk', 'sun'],
  ['dhuhr', 'Zohor', 'sun'], ['asr', 'Asar', 'cloud-sun'],
  ['maghrib', 'Maghrib', 'sunset'], ['isha', 'Isyak', 'moon'],
];
export const obligatory = prayers.filter(([key]) => key !== 'syuruk');
const clockPattern = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
const malayMonths = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'];
const englishMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function readSchedule(payload, zone) {
  if (payload.zone !== zone || !Array.isArray(payload.prayerTime)) throw new Error('Respons e-Solat tidak sah');
  return Object.fromEntries(payload.prayerTime.flatMap((row) => {
    const [day, month, year] = row.date?.split('-') ?? [];
    const index = malayMonths.includes(month) ? malayMonths.indexOf(month) : englishMonths.indexOf(month);
    if (index < 0 || !/^\d{4}$/.test(year) || !/^(?:0[1-9]|[12]\d|3[01])$/.test(day)
      || !prayers.every(([key]) => clockPattern.test(row[key]))) return [];
    return [[year + '-' + String(index + 1).padStart(2, '0') + '-' + day, row]];
  }));
}

export function upcoming(schedule, now) {
  for (const date of [isoDay(now), isoDay(new Date(+now + dayMs))]) {
    const row = schedule[date];
    if (!row) continue;
    for (const [key, label] of obligatory) {
      const timestamp = Date.parse(date + 'T' + row[key] + '+08:00');
      if (timestamp > +now) return { key, label, timestamp, time: row[key] };
    }
  }
  return null;
}

export const ramadan = {
  start: '2027-02-08', eid: '2027-03-10', hijri: '1448H',
  source: 'https://www.e-solat.gov.my/portalassets/files/Tarikh%20Penting%20Islam2027.pdf',
};
export function daysToRamadan(today) {
  if (today >= ramadan.eid) return null;
  return Math.round((Date.parse(ramadan.start) - Date.parse(today)) / dayMs);
}

export function qibla(latitude, longitude) {
  const radians = Math.PI / 180;
  const phi = latitude * radians;
  const target = 21.422487 * radians;
  const delta = (39.826206 - longitude) * radians;
  return normalize(Math.atan2(Math.sin(delta),
    Math.cos(phi) * Math.tan(target) - Math.sin(phi) * Math.cos(delta)) / radians);
}

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function findZone(map, latitude, longitude) {
  return map.features.find(({ bounds, polygons }) => {
    const [west, south, east, north] = bounds;
    return longitude >= west && longitude <= east && latitude >= south && latitude <= north
      && polygons.some(([outer, ...holes]) => inRing(longitude, latitude, outer)
        && !holes.some((hole) => inRing(longitude, latitude, hole)));
  }) ?? null;
}

// Project the rear camera's forward vector (negative device Z) onto east/north.
export function cameraHeading({ alpha, beta, gamma }) {
  if (![alpha, beta, gamma].every(Number.isFinite)) return null;
  const a = alpha * Math.PI / 180;
  const b = beta * Math.PI / 180;
  const g = gamma * Math.PI / 180;
  const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  return Math.hypot(east, north) < 0.35 ? null : normalize(Math.atan2(east, north) * 180 / Math.PI);
}
