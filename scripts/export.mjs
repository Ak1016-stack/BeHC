#!/usr/bin/env node
// Export the authoring Sheet into the frozen data file the site reads.
//
//   npm run export                 development build: sample (is_synthetic) rows allowed
//   npm run export:production      live-study build: refuses to run if any sample row remains
//
// Sources (each a local CSV path or a "Publish to web" CSV URL from Google Sheets):
//   SETS_CSV    default templates/Sets.csv
//   SLIDES_CSV  default templates/Slides.csv
//
// Output: public/data/stories-v1.json (true_outcome is removed; analysis reads it from the Sheet).

import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const production = process.argv.includes('--production');
const setsSrc = process.env.SETS_CSV || 'templates/Sets.csv';
const slidesSrc = process.env.SLIDES_CSV || 'templates/Slides.csv';
const outFile = path.join(root, 'public/data/stories-v1.json');

// ---- CSV parsing (handles quoted fields, commas and line breaks inside quotes) ----
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((v) => v.trim() !== ''));
  const keys = header.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

async function load(src) {
  if (/^https?:\/\//.test(src)) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Could not download ${src} (${res.status})`);
    return parseCSV(await res.text());
  }
  return parseCSV(await readFile(path.resolve(root, src), 'utf8'));
}

const bool = (v) => /^(true|yes|1)$/i.test(String(v).trim());
const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

const SET_REQUIRED = ['set_id', 'title', 'intro_text', 'question_text', 'target_option'];
const SLIDE_REQUIRED = ['slide_id', 'set_id', 'slide_order', 'is_market'];
const SET_PUBLIC = ['set_id', 'title', 'intro_text', 'question_text', 'target_option', 'domain'];
const SLIDE_PUBLIC = [
  'slide_id', 'set_id', 'slide_order', 'is_market', 'author_name', 'handle', 'outlet',
  'body_text', 'image_url', 'source_url', 'shown_probability', 'as_of', 'is_synthetic',
];

async function imageExists(url) {
  if (!url || /^https?:\/\//.test(url)) return true;
  try { await access(path.join(root, 'public', url.replace(/^\/+/, ''))); return true; }
  catch { return false; }
}

// Add a short fingerprint of the image's content to its address (images/x.png?v=1a2b3c4d),
// so a replaced image with the same file name is never served from an old cache.
async function versioned(url) {
  if (!url || /^https?:\/\//.test(url)) return url;
  const clean = url.replace(/\?.*$/, '');
  try {
    const buf = await readFile(path.join(root, 'public', clean.replace(/^\/+/, '')));
    return `${clean}?v=${createHash('sha256').update(buf).digest('hex').slice(0, 8)}`;
  } catch {
    return clean;
  }
}

const [setRows, slideRows] = await Promise.all([load(setsSrc), load(slidesSrc)]);

// ---- Sets ----
const sets = new Map();
for (const [n, r] of setRows.entries()) {
  const where = `Sets row ${n + 2}${r.set_id ? ` (${r.set_id})` : ''}`;
  for (const f of SET_REQUIRED) if (!r[f]) err(where, `missing ${f}`);
  if (r.set_id && sets.has(r.set_id)) err(where, 'duplicate set_id');
  const active = r.active === '' || r.active === undefined ? true : bool(r.active);
  if (r.set_id && active) {
    sets.set(r.set_id, { ...Object.fromEntries(SET_PUBLIC.map((k) => [k, r[k] ?? ''])), slides: [] });
  }
}

// ---- Slides ----
const slideIds = new Set();
for (const [n, r] of slideRows.entries()) {
  const where = `Slides row ${n + 2}${r.slide_id ? ` (${r.slide_id})` : ''}`;
  for (const f of SLIDE_REQUIRED) if (!r[f]) err(where, `missing ${f}`);
  if (r.slide_id && slideIds.has(r.slide_id)) err(where, 'duplicate slide_id');
  slideIds.add(r.slide_id);

  const set = sets.get(r.set_id);
  if (!set) {
    if (!setRows.some((s) => s.set_id === r.set_id)) err(where, `set_id "${r.set_id}" is not in the Sets tab`);
    continue; // belongs to an inactive set
  }

  const slide = Object.fromEntries(SLIDE_PUBLIC.map((k) => [k, r[k] ?? '']));
  slide.slide_order = Number(r.slide_order);
  slide.is_market = bool(r.is_market);
  slide.is_synthetic = bool(r.is_synthetic);
  if (Number.isNaN(slide.slide_order)) err(where, 'slide_order must be a number');
  if (slide.shown_probability !== '') {
    const p = Number(slide.shown_probability);
    if (Number.isNaN(p) || p < 0 || p > 100) err(where, 'shown_probability must be 0–100');
    slide.shown_probability = p;
  } else slide.shown_probability = null;

  if (slide.is_market && !slide.image_url) err(where, 'market slide needs image_url');
  if (!slide.is_market && !slide.body_text && !slide.image_url) err(where, 'non-market slide needs body_text or image_url');
  if (!slide.is_synthetic && !slide.source_url) warn(where, 'real content without source_url');
  if (!(await imageExists(slide.image_url))) err(where, `image not found: public/${slide.image_url}`);
  else slide.image_url = await versioned(slide.image_url);
  if (production && slide.is_synthetic) err(where, 'sample (is_synthetic) row in a production build');

  set.slides.push(slide);
}

// ---- Per-set checks ----
for (const set of sets.values()) {
  set.slides.sort((a, b) => a.slide_order - b.slide_order);
  const markets = set.slides.filter((s) => s.is_market);
  const news = set.slides.filter((s) => !s.is_market);
  if (!markets.length) err(`Set ${set.set_id}`, 'needs at least one market slide');
  else {
    if (markets[0].shown_probability === null) err(`Set ${set.set_id}`, 'main (first) market needs shown_probability');
    if (!markets[0].as_of) warn(`Set ${set.set_id}`, 'main market has no as_of');
  }
  if (!news.length) warn(`Set ${set.set_id}`, 'has no news slides');
}

for (const w of warnings) console.warn(`warning  ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`error    ${e}`);
  console.error(`\nExport failed: ${errors.length} error(s). Nothing was written.`);
  process.exit(1);
}

const out = {
  version: process.env.DATA_VERSION || 'v1',
  generated_at: new Date().toISOString(),
  production,
  sets: [...sets.values()],
};
await writeFile(outFile, JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${path.relative(root, outFile)}: ${out.sets.length} set(s), ${out.sets.reduce((n, s) => n + s.slides.length, 0)} slide(s)${production ? ' [production]' : ''}.`);
