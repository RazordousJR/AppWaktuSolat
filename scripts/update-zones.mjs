import { readFile, writeFile } from 'node:fs/promises';

const [portal, geography, mapping] = await Promise.all(process.argv.slice(2).map((file) => readFile(file, 'utf8')));
const official = new Map();
const tidy = (text) => text.trim().replace(/\s+/g, ' ').replaceAll('&amp;', '&');
for (const group of portal.matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)) {
  for (const option of group[2].matchAll(/<option value='([A-Z]{3}\d{2})'[^>]*>\1\s*-\s*([^<]+)/g)) {
    const code = option[1];
    official.set(code, { code, state: tidy(group[1]), label: tidy(option[2]) });
  }
}
if (official.size < 50) throw new Error('Kod zon e-Solat tidak lengkap');
const groups = JSON.parse(mapping);
const features = JSON.parse(geography).features.flatMap(({ properties, geometry }) => {
  const name = properties.shapeName;
  const code = groups[name]?.zone;
  if (!official.has(code)) return [];
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('Geometri tidak disokong: ' + name);
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of polygons.flat(2)) {
    bounds[0] = Math.min(bounds[0], lon);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lon);
    bounds[3] = Math.max(bounds[3], lat);
  }
  return [{ code, name, bounds, polygons }];
}).sort((a, b) => {
  // Smaller polygons take priority where a special zone and a district overlap.
  const area = ({ bounds: [w, s, e, n] }) => (e - w) * (n - s);
  return area(a) - area(b);
});
const coverage = new Set(features.map(({ code }) => code));
console.log(official.size + ' zon e-Solat; ' + features.length + ' sempadan; manual sahaja: '
  + [...official.keys()].filter((code) => !coverage.has(code)).join(', '));
await writeFile(new URL('../web/data/zones.json', import.meta.url),
  JSON.stringify({ zones: [...official.values()], features }) + '\n');
