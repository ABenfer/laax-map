// Fetches the current SLF avalanche bulletin (region Flims) and the snow station La Fuorcla.
// Runs in GitHub Actions before every deployment. Any error stops the deployment: the old page
// stays online and its bulletin runs out by itself at the time the SLF gave it.
import fs from 'fs';
const OUT = process.env.OUT || 'site/data/conditions.json', REGION = 'CH-5124', STATION = 'CMA2';
const LEVELS = ['no_rating', 'low', 'moderate', 'considerable', 'high', 'very_high'], ALL = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const plain = t => (t || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const get = async u => { const r = await fetch(u, { headers: { 'User-Agent': 'private non-commercial ski map (GitHub Pages)' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error(`${u}: ${r.status}`); return r.json(); };
export function convert(data, now = Date.now()) {
  const mine = data.bulletins.filter(b => b.regions.some(r => r.regionID === REGION) && Date.parse(b.validTime.endTime) > now).sort((a, b) => Date.parse(b.publicationTime) - Date.parse(a.publicationTime))[0];
  if (!mine) return { bulletin: null, snow: [], lastSnow: null };
  const level = Math.max(0, ...(mine.dangerRatings || []).map(d => LEVELS.indexOf(d.mainValue))), P = mine.avalancheProblems || [], main = P.filter(p => LEVELS.indexOf(p.dangerRatingValue) >= level), use = main.length ? main : P;
  // several problems: show the widest zone, never a smaller one than the SLF names
  const some = use.length > 0 && use.every(p => p.aspects?.length), aspects = some ? ALL.filter(a => use.some(p => p.aspects.includes(a))) : ALL;
  const low = use.map(p => { const e = p.elevation?.lowerBound; return e == null ? 0 : Number.isFinite(+e) ? +e : 1800; }), above = low.length ? Math.min(...low) : 0; // "treeline" is taken as 1800 m
  const weather = mine.customData?.CH?.weather || [], day = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Zurich' });
  const snow = weather.map(w => [w.period.end, w.newSnow?.find(s => s.elevationM === 2500)?.snowCm]).filter(s => s[1] != null), big = snow.filter(s => s[1] >= 5).at(-1);
  return {
    bulletin: level ? { from: mine.publicationTime, to: mine.validTime.endTime, level, above, aspects, text: P.map(p => plain(p.comment)).filter((t, i, a) => t && a.indexOf(t) === i).join(' '), deep: plain(mine.snowpackStructure?.comment), trend: plain(mine.tendency?.[0]?.comment) } : null,
    snow: snow.map(([d, c]) => [day(d), Math.round(c)]), lastSnow: big ? big[0].slice(0, 10) : snow[0] ? new Date(Date.parse(snow[0][0]) - 864e5).toISOString().slice(0, 10) : null
  };
}
export function station(rows, now = Date.now()) {
  const r = rows.filter(x => x.HS != null && x.TA_30MIN_MEAN != null).sort((a, b) => Date.parse(a.measure_date) - Date.parse(b.measure_date)).at(-1);
  return r && now - Date.parse(r.measure_date) < 864e5 ? { name: 'La Fuorcla', elev: 2325, depth: Math.round(r.HS), temp: Math.round(r.TA_30MIN_MEAN), wind: Math.round((r.VW_30MIN_MEAN || 0) * 3.6), time: r.measure_date } : null;
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const [b, m] = await Promise.all([get('https://aws.slf.ch/api/bulletin/caaml/en/json'), get(`https://measurement-api.slf.ch/public/api/imis/station/${STATION}/measurements`).catch(e => (console.warn('Station not available:', e.message), []))]);
  const c = { region: 'Flims', source: 'WSL Institute for Snow and Avalanche Research SLF, www.slf.ch, CC BY 4.0', ...convert(b), station: station(m) };
  try { // snow depth is an extra: without it the page still goes out, and says that there are no measurements
    const { make } = await import('./depth.mjs'), api = 'https://measurement-api.slf.ch/public/api/', [auto, plots] = await Promise.all([get(api + 'imis/daily-snow'), get(api + 'study-plot/measurements')]), d = make(auto, plots);
    fs.writeFileSync('site/data/depth.json', JSON.stringify(d)); console.log(d ? `Snow depth for ${d.date} from ${d.used} stations, typical error ${d.err} cm` : 'Snow depth: too few measurements', d?.points);
  } catch (e) { console.warn('::warning::Snow depth not available:', e.message); fs.writeFileSync('site/data/depth.json', 'null'); }
  fs.writeFileSync(OUT, JSON.stringify(c, null, 1)); console.log(c.bulletin ? `Level ${c.bulletin.level}, valid until ${c.bulletin.to}` : 'No valid bulletin', c.station);
}
