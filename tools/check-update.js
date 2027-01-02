// Safety check for the twice-daily update. Usage: node tools/check-update.js
// Compares index.html with the last commit. Passes only if nothing changed except the four marked
// lists and two "checked" dates, and every new item follows the rules below.
const fs = require('fs'), vm = require('vm'), { execSync } = require('child_process');
const LISTS = ['news', 'trains', 'airport', 'dates'], DAYS = ['newsdate', 'traveldate'], MAX_NEW = 3;
const HOSTS = ['chathamborough.org', 'chathamtownship.org', 'chatham-nj.org', 'morriscountynj.gov', 'njtransit.com', 'nj.gov', 'newarkairport.com', 'panynj.gov', 'njta.gov'];
const NEEDS_OK = /\b(vot(e|es|er|ers|ing)|ballots?|referend\w*|bonds?|petitions?|candidates?|elect\w*|lawsuits?|courts?|judges?|sued?|tax(es)?|levy|revaluation|assess\w*|budgets?|housing|affordable|zoning|developers?|redevelopment|mayors?|councilm\w+|committeem\w+|trustees?|appoint\w*|resign\w*|arrest\w*|charged|police|crash\w*|died|death|killed|minors?|salar\w+)\b/i;
const errs = [], bad = m => errs.push(m);
const now = fs.readFileSync('index.html', 'utf8'), old = execSync('git show HEAD:index.html', { maxBuffer: 2e7 }).toString();
const other = execSync('git status --porcelain').toString().split('\n').filter(l => l && l.slice(3) !== 'index.html');
if (other.length) bad('Other files changed: ' + other.join(', '));
const marks = n => DAYS.includes(n) ? [`<!--auto:${n}-->`, `<!--end:${n}-->`] : [`/*auto:${n}*/`, `/*end:${n}*/`];
const part = (s, n) => { const [a, b] = marks(n); if (s.split(a).length !== 2 || s.split(b).length !== 2) throw Error('Marker missing or repeated: ' + n); return s.slice(s.indexOf(a) + a.length, s.indexOf(b)); };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const real = (y, m, d) => [y, m, d].every(Number.isInteger) && new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10) === iso(y, m, d);
const link = u => { try { const x = new URL(u); return x.protocol === 'https:' && !/["'<>`\s]/.test(u) && HOSTS.some(h => x.hostname === h || x.hostname.endsWith('.' + h)); } catch { return false; } };
const items = t => { if (/[`]|\$\{/.test(t)) throw Error('Only plain text lists are allowed'); return JSON.parse(JSON.stringify(vm.runInNewContext(`[${t}]`, Object.create(null), { timeout: 200 }))); };
try {
  let a = old, b = now;
  for (const n of [...LISTS, ...DAYS]) { const [x, y] = marks(n); part(a, n); part(b, n); const cut = s => s.slice(0, s.indexOf(x)) + s.slice(s.indexOf(y)); a = cut(a); b = cut(b); }
  if (a !== b) bad('Something outside the marked lists changed.');
  const long = new Date(today + 'T12:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  for (const n of DAYS) if (part(now, n) !== part(old, n) && part(now, n) !== long) bad(`${n} must be today: ${long}`);
  let added = 0;
  for (const n of LISTS) {
    const was = items(part(old, n)), is = items(part(now, n)), key = x => JSON.stringify(x), W = was.map(key), I = is.map(key);
    if (new Set(I).size !== I.length) bad(n + ': repeated item');
    if (is.length > (n === 'dates' ? 25 : n === 'news' ? 7 : 4)) bad(n + ': too many items');
    was.forEach((x, i) => { if (I.includes(W[i])) return; const end = n === 'dates' ? iso(2027, x[0], x[1]) : n === 'news' ? '' : x[3] ? iso(...x[3]) : ''; if (!end || end >= today) bad(`${n}: removed or edited an item that has not passed: ${x.find(v => typeof v === 'string')}`); });
    if (I.filter(k => W.includes(k)).join() !== W.filter(k => I.includes(k)).join()) bad(n + ': existing items were reordered');
    is.forEach((x, i) => {
      if (W.includes(I[i])) return;
      added++;
      const say = m => bad(`${n}: ${m}: ${key(x).slice(0, 90)}`), text = (v, max) => typeof v === 'string' && v.trim().length > 7 && v.length <= max;
      let words, url;
      if (n === 'news') { if (x.length !== 4 || !text(x[0], 80) || !text(x[2], 220) || !text(x[3], 60)) say('wrong shape or too long'); url = x[1]; words = [x[0], x[2], x[3]]; }
      else if (n === 'dates') { if (x.length !== 6 || !real(2027, x[0], x[1]) || !text(x[2], 70) || typeof x[3] !== 'string' || x[3].length > 110 || x[4] !== 0) say('wrong shape'); else if (iso(2027, x[0], x[1]) < today) say('date has passed'); url = x[5]; words = [x[2], x[3]]; }
      else { if (x.length !== 5 || !text(x[0], 100) || !text(x[1], 330) || x[2] !== '' || !Array.isArray(x[3]) || !real(...x[3])) say('wrong shape'); else if (iso(...x[3]) < today) say('notice has passed'); url = x[4]; words = [x[0], x[1]]; }
      if (!link(url)) say('link is not an official source');
      const t = words.join(' '); if (/[<>&]/.test(t)) say('no code in text'); const hit = t.match(NEEDS_OK); if (hit) say(`needs Metehan's OK because of "${hit[0]}"`);
    });
  }
  // The page shows the next 12 dates (SHOW) before the "Show more" button, so new ones must never push a highlighted date (the school vote) off the list.
  const size = (html) => +(html.match(/const SHOW=(\d+)/) || [])[1] || 12;
  const next = t => items(t).filter(x => iso(2027, x[0], x[1]) >= today), shown = next(part(now, 'dates')).slice(0, size(now)).map(x => x[2]);
  next(part(old, 'dates')).filter(x => x[4] === 1).forEach(x => { if (!shown.includes(x[2])) bad(`dates: too many new dates, "${x[2]}" would no longer show on the page`); });
  if (added > MAX_NEW) bad(`Too many new items (${added}, limit ${MAX_NEW})`);
  for (const m of now.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
  if (!errs.length) console.log(`PASS: ${added} new item(s)`);
} catch (e) { bad(e.message); }
if (errs.length) { console.log('FAIL\n- ' + errs.join('\n- ')); process.exit(1); }
