import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { cameraHeading, daysToRamadan, findZone, isoDay, qibla, readSchedule, turnBy, upcoming } from '../web/core.js';

const data = JSON.parse(await readFile(new URL('../web/data/zones.json', import.meta.url)));
test('GPS selects known zones on the Peninsula, in Sabah and in Sarawak', () => {
  const points = [
    [3.1578, 101.7118, 'WLY01'], [2.9264, 101.6964, 'WLY01'],
    [1.484, 103.764, 'JHR02'], [5.9804, 116.0735, 'SBH07'],
    [1.5533, 110.3592, 'SWK08'], [1.3521, 103.8198, undefined],
  ];
  assert.equal(data.zones.length, 60);
  assert.equal(new Set(data.features.map(({ code }) => code)).size, data.zones.length);
  for (const [lat, lon, zone] of points) assert.equal(findZone(data, lat, lon)?.code, zone, lat + ',' + lon);
});

test('Uses the Malaysian day and reports today, Ramadan and end of takwim', () => {
  assert.equal(isoDay(new Date('2026-12-08T16:00:00Z')), '2026-12-09');
  assert.equal(daysToRamadan('2026-12-09'), 61);
  assert.equal(daysToRamadan('2027-02-08'), 0);
  assert.equal(daysToRamadan('2027-02-09'), -1);
  assert.equal(daysToRamadan('2027-03-10'), null);
});

test('Parses JAKIM times, rejects a wrong zone and counts through midnight', () => {
  const row = { date: '09-Dis-2026', fajr: '05:55:00', syuruk: '07:06:00',
    dhuhr: '13:08:00', asr: '16:32:00', maghrib: '19:06:00', isha: '20:22:00' };
  const payload = { zone: 'WLY01', prayerTime: [row, { ...row, date: '10-Dis-2026' }, { ...row, date: '05-Ogos-2026' }] };
  assert.throws(() => readSchedule(payload, 'JHR02'));
  const schedule = readSchedule(payload, 'WLY01');
  assert.ok(schedule['2026-08-05']);
  assert.equal(upcoming(schedule, new Date('2026-12-09T05:00:00+08:00')).key, 'fajr');
  assert.equal(upcoming(schedule, new Date('2026-12-09T06:00:00+08:00')).key, 'dhuhr');
  assert.equal(upcoming(schedule, new Date('2026-12-09T23:00:00+08:00')).timestamp,
    Date.parse('2026-12-10T05:55:00+08:00'));
});

test('Camera orientation and shortest turns produce the right kiblat alignment', () => {
  const bearing = qibla(3.1578, 101.7118);
  assert.ok(bearing > 292 && bearing < 293);
  assert.equal(cameraHeading({ alpha: 0, beta: 0, gamma: 0 }), null);
  assert.equal(cameraHeading({ alpha: 0, beta: 90, gamma: 0 }), 0);
  assert.equal(cameraHeading({ alpha: 90, beta: 90, gamma: 0 }), 270);
  assert.equal(turnBy(5, 355), 10);
  assert.equal(turnBy(355, 5), -10);
  assert.ok(Math.abs(turnBy(bearing, cameraHeading({ alpha: 360 - bearing, beta: 90, gamma: 0 }))) < 0.0001);
});
