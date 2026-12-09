import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { daysToRamadan, isoDay, prayers, qibla, readSchedule, upcoming } from '../web/core.js';

const url = 'http://localhost:4173/';
const location = { latitude: 3.1578, longitude: 101.7118, accuracy: 15 };
const date = isoDay(new Date());
const clock = new Date(date + 'T12:05:00+08:00');
const evidence = new URL('../evidence/', import.meta.url);
const path = (file) => decodeURIComponent(new URL(file, evidence).pathname.slice(process.platform === 'win32' ? 1 : 0));
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const log = [];
const seenErrors = [];
const endpoint = (zone) => '**/index.php?r=esolatApi/TakwimSolat&period=month&zone=' + zone;
async function open(viewport, permissions = []) {
  const context = await browser.newContext({ viewport, permissions, geolocation: location, timezoneId: 'Asia/Kuala_Lumpur' });
  const page = await context.newPage();
  page.on('pageerror', (error) => seenErrors.push(error.message));
  await page.clock.setFixedTime(clock);
  return { context, page };
}
async function verifySchedule(page, zone, responsePromise) {
  const response = await responsePromise;
  assert.equal(response.status(), 200);
  const payload = await response.json();
  await writeFile(new URL('jakim-' + zone.toLowerCase() + '.json', evidence), JSON.stringify(payload, null, 2));
  const schedule = readSchedule(payload, zone);
  const row = schedule[date];
  assert.ok(row, 'JAKIM did not return the test date');
  const expected = prayers.map(([key]) => row[key].slice(0, 5));
  await page.waitForFunction((times) => [...document.querySelectorAll('#prayers time')]
    .map((item) => item.textContent).join() === times.join(), expected);
  log.push(zone + ' · e-Solat JAKIM HTTP 200 · ' + expected.join(', '));
  return schedule;
}
try {
  const desktop = await open({ width: 1440, height: 980 }, ['geolocation']);
  const live = desktop.page.waitForResponse(endpoint('WLY01'));
  await desktop.page.goto(url);
  const schedule = await verifySchedule(desktop.page, 'WLY01', live);
  assert.match(await desktop.page.locator('#zone-status').innerText(), /GPS.*WLY01/);
  const days = daysToRamadan(date);
  if (days > 0) assert.equal(await desktop.page.locator('#ramadan-count strong').innerText(), String(days));
  const next = upcoming(schedule, clock);
  assert.equal(await desktop.page.locator('#next-name').innerText(), next.label);
  await desktop.page.screenshot({ path: path('pelayar-desktop.png'), fullPage: true });
  await desktop.context.close();
  log.push('GPS automatik Kuala Lumpur, enam waktu sepadan, solat seterusnya ' + next.label
    + (days > 0 ? ', ' + days + ' hari ke Ramadan.' : '.'));

  const manual = await open({ width: 390, height: 844 });
  await manual.context.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, fail) => fail({ code: 1 });
  });
  await manual.page.goto(url);
  await manual.page.waitForFunction(() => document.querySelector('#zone-status').textContent.includes('belum dibenarkan'));
  await manual.page.getByRole('button', { name: 'Pilih zon' }).click();
  const johor = manual.page.waitForResponse(endpoint('JHR02'));
  await manual.page.locator('#zone-choice').selectOption('JHR02');
  await manual.page.getByRole('button', { name: 'Papar jadual zon' }).click();
  await verifySchedule(manual.page, 'JHR02', johor);
  assert.match(await manual.page.locator('#zone-status').innerText(), /Zon pilihan.*JHR02/);
  await manual.context.route('https://www.e-solat.gov.my/**', (route) => route.abort());
  await manual.page.reload();
  await manual.page.waitForFunction(() => document.querySelector('.prayers time').textContent !== '—');
  await manual.page.screenshot({ path: path('pelayar-mudah-alih.png'), fullPage: true });
  await manual.context.close();
  log.push('Lokasi ditolak; pemilihan JHR02 berjaya; jadual tersimpan dipaparkan selepas muat semula.');

  const mobile = await open({ width: 416, height: 880 }, ['geolocation', 'camera']);
  await mobile.context.addInitScript(() => {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      Object.defineProperty(DeviceOrientationEvent, 'requestPermission', { value: async () => 'granted' });
    }
  });
  await mobile.page.goto(url);
  await mobile.page.getByRole('button', { name: 'Buka Kamera AR' }).click();
  try {
    await mobile.page.waitForFunction(() => document.querySelector('#ar-status').textContent.includes('halakan kamera')
      && document.querySelector('#camera').readyState >= 2);
  } catch (error) {
    throw new Error('Kamera AR: ' + await mobile.page.locator('#ar-status').innerText(), { cause: error });
  }
  const qiblaBearing = qibla(location.latitude, location.longitude);
  const heading = (value) => mobile.page.evaluate((angle) => {
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute',
      { alpha: (360 - angle) % 360, beta: 90, gamma: 0, absolute: true }));
  }, value);
  await heading(qiblaBearing + 70);
  await mobile.page.getByText(/Pusing ke kiri 70°/).waitFor();
  assert.ok(await mobile.page.locator('#ar-arrow').isVisible());
  const turning = await mobile.page.locator('#ar-arrow').evaluate((arrow) => arrow.style.transform);
  assert.ok(Math.abs(Number.parseFloat(turning.slice(7)) + 70) < 0.1);
  await heading(qiblaBearing);
  await mobile.page.getByText('Anda menghadap kiblat.').waitFor();
  assert.ok(await mobile.page.locator('#ar-arrow').isVisible());
  await mobile.page.screenshot({ path: path('pelayar-kiblat-ar.png') });
  const track = await mobile.page.evaluateHandle(() => document.querySelector('#camera').srcObject.getVideoTracks()[0]);
  await mobile.page.getByRole('button', { name: 'Tutup kamera' }).click();
  await mobile.page.waitForFunction((item) => item.readyState === 'ended', track);
  await mobile.context.close();
  log.push('AR: strim kamera ujian, putaran 70°, penjajaran kiblat, kamera dilepaskan selepas dialog ditutup.');

  const tools = await open({ width: 430, height: 900 }, ['geolocation', 'camera']);
  await tools.context.addInitScript(() => {
    const settings = { reminder: false, azan: false, notifications: false, exact: false, scheduled: false };
    const calls = [];
    window.testAndroid = { settings, calls };
    window.WaktuSolatAndroid = {
      getSettings: () => JSON.stringify(settings),
      setOption: (key, value) => { settings[key] = value; calls.push(['toggle', key, value]); },
      selectZone: (code) => calls.push(['zone', code]),
      updateSchedule: (code, rows) => { settings.scheduled = !!Object.keys(JSON.parse(rows)).length; },
      openNotificationPermission: () => { settings.notifications = true; window.dispatchEvent(new Event('prayer-permissions')); },
      openExactAlarmPermission: () => { settings.exact = true; window.dispatchEvent(new Event('prayer-permissions')); },
      sharePhoto: (jpeg) => { calls.push(['photo', jpeg.startsWith('/9j/'), jpeg.length]); return true; },
    };
  });
  await tools.page.goto(url);
  const reminder = tools.page.getByRole('switch', { name: 'Ingatkan 5 minit sebelum waktu' });
  const azan = tools.page.getByRole('switch', { name: 'Mainkan azan apabila masuk waktu' });
  await reminder.check();
  assert.equal(await azan.isChecked(), false);
  await azan.check();
  await tools.page.getByRole('button', { name: 'Benarkan notifikasi' }).click();
  await tools.page.getByRole('button', { name: 'Benarkan penggera tepat' }).click();
  await tools.page.getByText('Dijadualkan mengikut zon waktu solat.').waitFor();
  await azan.uncheck();
  assert.ok(await reminder.isChecked());
  await tools.page.locator('.daily-tools').screenshot({ path: path('pelayar-peringatan-foto.png') });
  await tools.page.getByRole('button', { name: 'Buka kamera', exact: true }).click();
  const capture = tools.page.getByRole('button', { name: 'Tangkap gambar' });
  await capture.click();
  await tools.page.getByRole('img', { name: 'Pratonton gambar yang diambil' }).waitFor();
  assert.equal(await tools.page.locator('#photo-video').evaluate((element) => element.srcObject), null);
  await tools.page.getByRole('button', { name: 'Ambil semula' }).click();
  await capture.click();
  await tools.page.getByRole('button', { name: 'Kongsi ke Instagram' }).click();
  await tools.page.waitForFunction(() => window.testAndroid.calls.some(([key, jpeg, length]) => key === 'photo' && jpeg && length > 100));
  await tools.page.locator('#photo-dialog').screenshot({ path: path('pelayar-pratonton-foto.png') });
  await tools.page.getByRole('button', { name: 'Tutup gambar' }).click();
  await tools.page.getByRole('button', { name: 'Kredit aplikasi' }).click();
  const credits = tools.page.getByRole('dialog', { name: 'Kredit aplikasi' });
  await credits.getByText('All Rights Reserved by Hamzah Asyrani Sulaiman', { exact: true }).waitFor();
  assert.equal(await credits.getByRole('link', { name: 'razordous@gmail.com' }).getAttribute('href'), 'mailto:razordous@gmail.com');
  assert.equal(await credits.getByRole('link', { name: 'www.asyrani.com' }).getAttribute('href'), 'https://www.asyrani.com/');
  await credits.screenshot({ path: path('pelayar-kredit-1.1.1.png') });
  await tools.page.getByRole('button', { name: 'Tutup kredit' }).click();
  assert.equal(await credits.isVisible(), false);
  await tools.context.close();
  assert.deepEqual(seenErrors, []);
  log.push('Peringatan dan azan: dua suis bebas, aliran izin notifikasi dan penggera tepat (Android disimulasi).');
  log.push('Kamera: tangkap, pratonton, ambil semula dan serahkan JPEG ke fungsi kongsi (Android disimulasi).');
  log.push('Kredit: paparan dibuka dan ditutup; nama, e-mel dan pautan laman dipadankan.');
  await writeFile(new URL('ujian-pelayar.txt', evidence), log.join('\n') + '\n');
  console.log(log.join('\n'));
} finally {
  await browser.close();
}
