/**
 * Collect public Job Bank postings for the installed web app.
 *
 * A web page cannot read Job Bank directly, so this runs on a schedule and writes one JSON file
 * that the app downloads and filters on the device. The list of cities and roles is fixed: nothing
 * about a person's city, profile or study topics is used here or sent anywhere.
 *
 *   node scripts/collect-jobs.mjs <output.json> [previous.json]
 *
 * SF_JOBS_CITIES and SF_JOBS_ROLES (separated by "|") narrow a trial run. SF_JOBS_MINUTES caps the time.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://www.jobbank.gc.ca';
const DELAY = 5000; // robots.txt asks for five seconds between requests
const PER_SEARCH = 8;
const KEEP_DAYS = 14;
const CITIES = ['Ottawa, ON', 'Toronto, ON', 'Montréal, QC', 'Vancouver, BC', 'Calgary, AB', 'Halifax, NS'];
const ROLES = [
  'personal support worker', 'health care aide', 'nursing student', 'porter', 'préposé aux bénéficiaires',
  'home support worker', 'mental health worker', 'pharmacy assistant', 'laboratory assistant', 'physiotherapy assistant',
  'community support worker', 'administrative assistant', 'tutor', 'software developer', 'engineering technician', 'nurse'
];

/** The app's own parsers, so a posting reads the same here and on the device. */
export function loadParsers() {
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout,
    S: { briefing: {}, mind: {}, me: {} },
    ACTIONS: {}, esc: s => String(s || ''), val: () => '', save() {}, render() {}, toast() {},
    document: { addEventListener() {} }
  });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  return ctx.SFJobs;
}

const BUSINESS = /\b(?:inc|ltd|ltée|llc|corp|co|company|group|groupe|services?|care|caregivers?|health|santé|homes?|centre|center|clinic|clinique|hospital|hôpital|lodge|residence|résidence|villa|manor|living|agency|agence|pharmacy|pharmacie|pharmasave|school|école|university|université|college|collège|foundation|society|association|city|ville|government|ministry|solutions|systems|technologies|labs?|laborator\w*|restaurant|staffing|consulting|enterprises?|industries|canada|ontario|québec|quebec)\b|\d|&/i;
/** Households often post under a person's own name, which should not be republished. */
export const employerLabel = org => {
  const name = String(org || '').trim();
  if (!name) return '';
  const words = name.split(/\s+/);
  return words.length <= 5 && !BUSINESS.test(name) && words.length > 1 ? 'Private employer' : name;
};

/** Duties only: the address and contact lines that follow are left out. */
export const dutiesOnly = about => {
  const text = String(about || '').replace(/^.*?\bJob details\b/, '').trim();
  const cut = text.search(/\bLocation\s+[A-ZÀ-Ý]|\bOverview\b|\bScreening questions\b|\bEmployment terms options\b/);
  return (cut > 80 ? text.slice(0, cut) : text)
    .replace(/\S+@\S+/g, '').replace(/\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/g, '').replace(/https?:\/\/\S+/g, '').slice(0, 900).trim();
};

const cityOf = location => String(location || '').replace(/\s*\([A-Z]{2}\)\s*/i, '').split(',')[0].trim();

export async function collect({ get, parsers, previous, cities = CITIES, roles = ROLES, deadline = Infinity, now = Date.now() }) {
  const old = new Map(((previous && previous.jobs) || []).map(j => [j.url, j]));
  const points = Object.assign({}, previous && previous.points);
  const inTime = () => Date.now() < deadline;
  const lookup = async place => {
    const key = place.toLowerCase();
    if (points[key]) return points[key];
    const raw = await get(`${BASE}/core/ta-cityprovsuggest_en/select?wt=json&rows=5&q=${encodeURIComponent(cityOf(place))}`);
    try {
      const prov = (place.match(/\b([A-Z]{2})\)?$/) || [])[1];
      const docs = JSON.parse(raw).response.docs || [];
      const d = docs.find(x => prov && JSON.stringify(x).includes(`"${prov}"`)) || docs[0];
      if (d && d.latitude) points[key] = { lat: +d.latitude, lon: +d.longitude, id: d.city_id };
    } catch (_) { /* an unknown city is skipped below */ }
    return points[key] || null;
  };

  const found = new Map();
  let answered = 0;
  for (const place of cities) {
    const city = await lookup(place);
    if (!city || !city.id) continue;
    for (const role of roles) {
      if (!inTime()) break;
      const html = await get(`${BASE}/jobsearch/jobsearch?searchstring=${encodeURIComponent(role)}&locationstring=${encodeURIComponent(place)}&mid=${encodeURIComponent(city.id)}&d=50&sort=D`);
      if (html) answered++;
      parsers.parseJobSearchHtml(html).slice(0, PER_SEARCH).forEach(j => found.set(j.url, j));
    }
  }

  const jobs = [];
  for (const j of found.values()) {
    const seen = old.get(j.url);
    if (seen) { jobs.push(Object.assign({}, seen, { pay: j.pay, seen: now })); continue; }
    if (!inTime()) break;
    const where = await lookup(j.location);
    if (!where) continue;
    const html = await get(j.url);
    if (!parsers.postingLooksReal(html)) continue;
    jobs.push({
      title: j.title, org: employerLabel(j.org), location: j.location, pay: j.pay, url: j.url,
      lat: where.lat, lon: where.lon, about: dutiesOnly(parsers.postingAbout(html)), seen: now
    });
  }
  // A posting that slipped past the newest few is kept a while, unless nothing answered at all.
  const have = new Set(jobs.map(j => j.url));
  old.forEach((j, url) => { if (!have.has(url) && now - (j.seen || 0) < KEEP_DAYS * 864e5) jobs.push(j); });
  return { ok: answered > 0, data: { v: 1, at: now, source: 'Job Bank (jobbank.gc.ca)', points, jobs } };
}

async function main() {
  const [out, prev] = process.argv.slice(2);
  if (!out) throw new Error('Usage: node scripts/collect-jobs.mjs <output.json> [previous.json]');
  let last = 0, previous = null;
  try { previous = JSON.parse(fs.readFileSync(prev, 'utf8')); } catch (_) { /* first run */ }
  const get = async url => {
    const wait = last + DELAY - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'StudyForge/1.0' }, signal: AbortSignal.timeout(20000) });
      return r.ok ? await r.text() : '';
    } catch (_) { return ''; }
  };
  const list = (name, fallback) => process.env[name] ? process.env[name].split('|') : fallback;
  const { ok, data } = await collect({
    get, parsers: loadParsers(), previous,
    cities: list('SF_JOBS_CITIES', CITIES), roles: list('SF_JOBS_ROLES', ROLES),
    deadline: Date.now() + (+process.env.SF_JOBS_MINUTES || 60) * 60000
  });
  if (!ok) throw new Error('Job Bank did not answer, so the previous file is left as it is');
  fs.writeFileSync(out, JSON.stringify(data));
  console.log(`Saved ${data.jobs.length} postings (${Math.round(fs.statSync(out).size / 1024)} KB)`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
