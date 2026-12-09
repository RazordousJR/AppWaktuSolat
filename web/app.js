import {
  cameraHeading, daysToRamadan, findZone, isoDay, normalize, prayers,
  qibla, ramadan, readSchedule, turnBy, upcoming, zoneTime,
} from './core.js';
import { setupPhoto } from './photo.js';

const $ = (id) => document.getElementById(id);
const icons = (name) => '<svg aria-hidden="true"><use href="/assets/icons.svg#' + name + '"/></svg>';
const longDate = new Intl.DateTimeFormat('ms-MY', { dateStyle: 'full', timeZone: zoneTime });
const shortDate = new Intl.DateTimeFormat('ms-MY', { dateStyle: 'long', timeZone: zoneTime });
const endpoint = 'https://www.e-solat.gov.my/index.php?r=esolatApi/TakwimSolat&period=month&zone=';
const androidTools = window.WaktuSolatAndroid;
const byCode = new Map();
let zoneMap;
let activeZone = null;
let schedule = {};
let locationRequest = 0;
let scheduleRequest = 0;
let lastDate;
let renderedNext;
let nextRefresh = 0;

$('prayers').innerHTML = prayers.map(([key, label, icon]) =>
  '<li data-prayer="' + key + '">' + icons(icon) + '<span>' + label + '</span><time>—</time></li>').join('');

function stored(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private or full storage */ }
}
function updateText(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
function locationMessage(message) {
  updateText('zone-status', message);
  updateText('location-detail', message);
}
function updatePrayerOptions() {
  if (!androidTools) return;
  const settings = JSON.parse(androidTools.getSettings());
  const enabled = settings.reminder || settings.azan;
  $('reminder-toggle').checked = settings.reminder;
  $('azan-toggle').checked = settings.azan;
  $('prayer-notifications').hidden = !enabled || settings.notifications;
  $('prayer-exact').hidden = !enabled || settings.exact;
  updateText('prayer-settings-status', !enabled ? 'Aktifkan peringatan atau azan bila diperlukan.'
    : !settings.notifications || !settings.exact ? 'Benarkan akses yang diperlukan untuk berbunyi tepat pada waktunya.'
    : settings.scheduled ? 'Dijadualkan mengikut zon waktu solat.'
    : 'Menunggu jadual e-Solat. Semak pilihan zon dan sambungan internet.');
}
if (androidTools) {
  for (const key of ['reminder', 'azan']) {
    const input = $(key + '-toggle');
    input.disabled = false;
    input.onchange = () => {
      androidTools.setOption(key, input.checked);
      updatePrayerOptions();
    };
  }
  $('prayer-notifications').onclick = () => androidTools.openNotificationPermission();
  $('prayer-exact').onclick = () => androidTools.openExactAlarmPermission();
  window.addEventListener('prayer-permissions', updatePrayerOptions);
  updatePrayerOptions();
}
setupPhoto(androidTools);
$('open-credits').onclick = () => $('credits-dialog').showModal();
$('close-credits').onclick = () => $('credits-dialog').close();
function tick() {
  const now = new Date();
  const date = isoDay(now);
  if (date !== lastDate) {
    updateText('today', longDate.format(now));
    const remaining = daysToRamadan(date);
    const label = remaining === 0 ? 'Ramadan bermula hari ini'
      : remaining === null ? 'Menunggu takwim seterusnya' : 'Dalam bulan Ramadan';
    $('ramadan-count').replaceChildren();
    if (remaining > 0) {
      const number = document.createElement('strong');
      number.textContent = remaining;
      $('ramadan-count').append(number, ' hari lagi');
    } else {
      updateText('ramadan-count', label);
    }
    $('ramadan-date').textContent = shortDate.format(new Date(ramadan.start)) + ' · 1 Ramadan ' + ramadan.hijri;
    $('ramadan-date').href = ramadan.source;
    $('ramadan-date').hidden = remaining === null;
    const changed = Boolean(lastDate);
    lastDate = date;
    if (changed && activeZone) void chooseZone(activeZone, null);
  }
  const current = schedule[date];
  const next = current ? upcoming(schedule, now) : null;
  const nextKey = next?.key + ':' + next?.timestamp;
  if (renderedNext !== nextKey) {
    renderedNext = nextKey;
    updateText('next-name', next?.label ?? '—');
    updateText('next-time', next?.time.slice(0, 5) ?? '—');
  }
  if (next) {
    const remaining = Math.ceil((next.timestamp - now) / 1000);
    const countdown = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
      .map((part) => String(part).padStart(2, '0')).join(':');
    updateText('next-count', 'Dalam ' + countdown);
  } else {
    updateText('next-count', current ? 'Menunggu jadual hari esok.' : '');
  }
  for (const [key] of prayers) {
    const item = document.querySelector('[data-prayer="' + key + '"]');
    const clock = item.querySelector('time');
    const value = current?.[key]?.slice(0, 5) ?? '—';
    if (clock.textContent !== value) clock.textContent = value;
    if (current) clock.dateTime = value;
    else clock.removeAttribute('datetime');
    if (next?.key === key && isoDay(new Date(next.timestamp)) === date) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }
}

async function chooseZone(code, message) {
  const zone = byCode.get(code);
  if (!zone) return;
  const request = ++scheduleRequest;
  activeZone = code;
  $('zone-choice').value = code;
  updateText('top-zone', zone.label);
  if (message) locationMessage(message);
  const cache = stored('jadual:' + code);
  const date = isoDay(new Date());
  schedule = cache?.schedule ?? {};
  if (androidTools) {
    androidTools.selectZone(code);
    if (cache?.schedule) androidTools.updateSchedule(code, JSON.stringify(cache.schedule));
    updatePrayerOptions();
  }
  updateText('schedule-status', schedule[date] ? '' : 'Mengambil jadual e-Solat JAKIM…');
  tick();
  if (schedule[date] && Date.now() - cache.fetched < 86400000) return;
  try {
    const response = await fetch(endpoint + code, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const result = readSchedule(await response.json(), code);
    if (!result[date]) throw new Error('Jadual hari ini tiada');
    store('jadual:' + code, { fetched: Date.now(), schedule: result });
    if (request !== scheduleRequest) return;
    schedule = result;
    androidTools?.updateSchedule(code, JSON.stringify(result));
    updatePrayerOptions();
    updateText('schedule-status', '');
  } catch {
    if (request !== scheduleRequest) return;
    updateText('schedule-status', schedule[date] ? 'Memaparkan jadual e-Solat yang disimpan.'
      : 'Jadual e-Solat belum tersedia. Semak sambungan dan cuba lagi melalui pilihan zon.');
  }
  tick();
}

function getLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Lokasi tidak disokong.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true, maximumAge: 60_000, timeout: 12_000,
    });
  });
}
async function detectLocation(closeDialog = false) {
  const request = ++locationRequest;
  locationMessage('Mencari lokasi…');
  try {
    const { coords: point } = await getLocation();
    if (request !== locationRequest) return;
    const zone = findZone(zoneMap, point.latitude, point.longitude);
    if (!zone) {
      locationMessage('Zon tidak ditemui di lokasi ini. Pilih zon e-Solat secara manual.');
      if (!activeZone) updateText('schedule-status', 'Pilih zon untuk memaparkan jadual.');
      return;
    }
    if (point.accuracy > 3500) {
      locationMessage('Lokasi kurang tepat. Hidupkan lokasi tepat atau pilih zon secara manual.');
      if (!activeZone) updateText('schedule-status', 'Pilih zon untuk memaparkan jadual.');
      return;
    }
    store('zon-terakhir', zone.code);
    void chooseZone(zone.code, 'Lokasi GPS · ' + zone.name + ' · ' + zone.code);
    if (closeDialog) $('location-dialog').close();
  } catch (error) {
    if (request !== locationRequest) return;
    locationMessage(error.code === 1 ? 'Akses lokasi belum dibenarkan. Pilih zon secara manual.'
      : 'Lokasi belum dapat dikesan. Cuba lagi atau pilih zon secara manual.');
    if (!activeZone) updateText('schedule-status', 'Pilih zon untuk memaparkan jadual.');
  }
}
$('open-location').onclick = () => $('location-dialog').showModal();
$('close-location').onclick = () => $('location-dialog').close();
$('use-gps').onclick = () => { if (zoneMap) void detectLocation(true); };
$('zone-form').onsubmit = (event) => {
  event.preventDefault();
  ++locationRequest;
  const code = $('zone-choice').value;
  store('zon-terakhir', code);
  void chooseZone(code, 'Zon pilihan · ' + code);
  $('location-dialog').close();
};

const dialog = $('ar-dialog');
const arrow = $('ar-arrow');
const video = $('camera');
const cameraView = $('camera-view');
const native = window.KiblatAndroid;
let ar;

function presentHeading(heading, quality = true) {
  if (!ar) return;
  ar.haveSensor = true;
  if (!Number.isFinite(heading) || !quality) {
    arrow.setAttribute('hidden', '');
    cameraView.classList.remove('aligned');
    if (ar.ready) updateText('ar-status', quality ? 'Tegakkan telefon dan halakan kamera ke hadapan.'
      : 'Gerakkan telefon dalam bentuk angka 8 untuk menentukur kompas.');
    return;
  }
  ar.heading = heading;
  if (!ar.ready) return;
  const delta = turnBy(ar.bearing, heading);
  ar.rotation += turnBy(delta, ar.rotation);
  arrow.style.transform = 'rotate(' + ar.rotation + 'deg)';
  arrow.removeAttribute('hidden');
  const aligned = Math.abs(delta) <= 5;
  cameraView.classList.toggle('aligned', aligned);
  updateText('ar-status', aligned ? 'Anda menghadap kiblat.' :
    'Pusing ' + (delta < 0 ? 'ke kiri' : 'ke kanan') + ' ' + Math.round(Math.abs(delta)) + '°.');
}
window.addEventListener('kiblat-heading', (event) => presentHeading(event.detail.heading, event.detail.accurate));

function orientation(event) {
  if (event.absolute || event.type === 'deviceorientationabsolute') {
    if (![event.alpha, event.beta, event.gamma].every(Number.isFinite)) return;
    presentHeading(cameraHeading(event));
  } else if (Number.isFinite(event.webkitCompassHeading) && event.webkitCompassAccuracy >= 0) {
    // Safari supplies a magnetic north reference for alpha.
    presentHeading(cameraHeading({ alpha: normalize(-event.webkitCompassHeading), beta: event.beta, gamma: event.gamma }));
  }
}

function stopAR() {
  clearTimeout(ar?.timeout);
  ar?.stream?.getTracks().forEach((track) => track.stop());
  ar = null;
  window.removeEventListener('deviceorientationabsolute', orientation);
  window.removeEventListener('deviceorientation', orientation);
  native?.stopHeading();
  video.srcObject = null;
  arrow.setAttribute('hidden', '');
  cameraView.classList.remove('aligned');
  updateText('ar-bearing', '');
}

async function startAR() {
  stopAR();
  const session = { rotation: 0, heading: null, ready: false };
  ar = session;
  $('retry-ar').hidden = true;
  updateText('ar-status', 'Menyediakan kamera, lokasi dan kompas…');
  try {
    const motion = !native && typeof window.DeviceOrientationEvent?.requestPermission === 'function'
      ? DeviceOrientationEvent.requestPermission(true) : Promise.resolve('granted');
    const streamPromise = navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const streamTask = streamPromise?.then((stream) => {
      if (session !== ar) stream.getTracks().forEach((track) => track.stop());
      else session.stream = stream;
      return stream;
    });
    if (!streamTask) throw new Error('Paparan kamera memerlukan pelayar dan peranti yang menyokongnya.');
    const [stream, position, motionStatus] = await Promise.all([streamTask, getLocation(), motion]);
    if (session !== ar) return;
    if (motionStatus !== 'granted') throw new Error('Benarkan akses kompas dan cuba lagi.');
    const { coords: point } = position;
    if (point.accuracy > 3500) throw new Error('Hidupkan lokasi tepat dan cuba lagi.');
    session.bearing = qibla(point.latitude, point.longitude);
    updateText('ar-bearing', 'Kiblat ' + session.bearing.toFixed(1) + '° dari utara benar');
    video.srcObject = stream;
    await video.play();
    if (session !== ar) return;
    session.ready = true;
    updateText('ar-status', 'Pegang telefon tegak dan halakan kamera ke hadapan.');
    if (native) {
      native.startHeading(point.latitude, point.longitude, point.altitude ?? 0);
    } else {
      window.addEventListener('deviceorientationabsolute', orientation);
      window.addEventListener('deviceorientation', orientation);
    }
    session.timeout = setTimeout(() => {
      if (ar === session && !session.haveSensor) {
        updateText('ar-status', 'Kompas langsung tidak dikesan. Cuba pada telefon yang mempunyai kompas.');
        $('retry-ar').hidden = false;
      }
    }, 4500);
  } catch (error) {
    if (session !== ar) return;
    stopAR();
    const message = error.name === 'NotAllowedError' || error.code === 1 ? 'Benarkan akses kamera dan lokasi, kemudian cuba lagi.'
      : error.name === 'NotFoundError' ? 'Kamera tidak dikesan pada peranti ini.'
      : error.code ? 'Lokasi belum dapat dikesan. Cuba lagi di kawasan terbuka.' : error.message;
    updateText('ar-status', message || 'Kamera AR tidak dapat dimulakan.');
    $('retry-ar').hidden = false;
  }
}
$('open-ar').onclick = () => { dialog.showModal(); void startAR(); };
$('retry-ar').onclick = () => { void startAR(); };
$('close-ar').onclick = () => dialog.close();
dialog.addEventListener('close', stopAR);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && dialog.open) dialog.close();
  if (!document.hidden) tick();
});

tick();
setInterval(() => {
  tick();
  if (activeZone && Date.now() > nextRefresh && !schedule[isoDay(new Date())]) {
    nextRefresh = Date.now() + 300_000;
    void chooseZone(activeZone, null);
  }
}, 1000);
nextRefresh = Date.now() + 300_000;
try {
  const response = await fetch('/data/zones.json');
  if (!response.ok) throw new Error('Peta tidak tersedia');
  zoneMap = await response.json();
  for (const zone of zoneMap.zones) byCode.set(zone.code, zone);
  $('zone-choice').append(new Option('Pilih zon JAKIM…', ''));
  for (const { code, label, state } of zoneMap.zones) {
    $('zone-choice').append(new Option(code + ' — ' + state + ' · ' + label, code));
  }
  const last = stored('zon-terakhir');
  if (byCode.has(last)) void chooseZone(last, 'Zon terakhir · ' + last);
  void detectLocation();
} catch {
  locationMessage('Senarai zon tidak dapat dibuka.');
  updateText('schedule-status', 'Muat semula app untuk mencuba lagi.');
}
