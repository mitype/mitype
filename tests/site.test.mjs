// Site check: reads all of the code and stops the mistakes found in the
// December 2026 review from coming back. Runs with every "npm test".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p);
  }
})(path.join(ROOT, 'app'));
const code = new Map(files.map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]));

/** Every place where the pattern shows up, as "file:line". */
function find(re, skip = () => false) {
  const out = [];
  for (const [f, text] of code) {
    if (skip(f)) continue;
    for (const m of text.matchAll(re)) out.push(`${f}:${text.slice(0, m.index).split('\n').length}`);
  }
  return out;
}

test('every link inside the site leads to a page that exists', () => {
  const paths = [...code.keys()]
    .filter((f) => /\/(page|route)\.tsx?$/.test(f))
    .map((f) => '/' + f.split('/').slice(1, -1).filter((s) => !/^\(.*\)$/.test(s)).join('/'));
  const routes = paths.map((r) => new RegExp('^' + r.replace(/\[\.\.\.[^\]]+\]/g, '.+').replace(/\[[^\]]+\]/g, '[^/]+') + '/?$'));
  const bad = [];
  for (const [f, text] of code) {
    const re = /(?:href=\{?|router\.(?:push|replace)\(|href: )(["'`])(\/[^"'`]*)\1/g;
    for (const m of text.matchAll(re)) {
      const url = m[2].replace(/\$\{[^}]*\}/g, 'x').split(/[?#]/)[0];
      if (fs.existsSync(path.join(ROOT, 'public', url)) && url !== '/') continue;
      // "/course/${slug}" may also point at pages with fixed names.
      const loose = new RegExp('^' + m[2].split(/[?#]/)[0].replace(/\$\{[^}]*\}/g, '[^/]+') + '$');
      if (!routes.some((r) => r.test(url)) && !(m[2].includes('${') && paths.some((r) => loose.test(r)))) bad.push(`${f} -> ${m[2]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('one to one chats are only looked up and started through lib/dm', () => {
  const own = (f) => f === 'app/lib/dm.ts';
  assert.deepEqual(find(/\.contains\('participant_ids', \[[^\]]*,[^\]]*\]\)/g, own), []);
  assert.deepEqual(find(/status: 'pending',?\s*\}\)/g, (f) => own(f) || !code.get(f).includes("from('conversations')")), []);
});

test('member lists are only changed through lib/members', () => {
  assert.deepEqual(find(/\.update\(\{ participant_ids/g, (f) => f === 'app/lib/members.ts'), []);
});

test('typed text is never put bare into an "or" search', () => {
  assert.deepEqual(find(/\.or\(`[^`]*ilike/g), []);
});

test('picked days are read with lib/dates', () => {
  assert.deepEqual(find(/new Date\((deadline|dob|birthday|dateOfBirth)\)/g), []);
});

test('Seven Oaks is still closed to members until the owner opens it', () => {
  assert.match(code.get('app/lib/momentsFlags.ts'), /LOBBY_LIVE(: boolean)? = false/);
});

test('no secret keys are written in the code', () => {
  assert.deepEqual(find(/(sk_live_|ghp_|github_pat_|sb_secret_|eyJhbGciOiJIUzI1NiIs)[A-Za-z0-9_]{12,}/g), []);
});
