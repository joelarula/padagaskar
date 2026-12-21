#!/usr/bin/env node
/**
 * Re-parses copy/raw_html/*.html with scripts/parser.js and updates copy/json
 * only where the new parse recovers content without losing any.
 * Usage: node scripts/reparse.js [--write]
 */
const fs = require('fs');
const path = require('path');
const { parseFallacyPage } = require('./parser');

const ROOT = path.resolve(__dirname, '..');
const JSON_DIR = path.join(ROOT, 'copy', 'json');
const HTML_DIR = path.join(ROOT, 'copy', 'raw_html');
const write = process.argv.includes('--write');

const len = s => (s || '').length;
let updated = 0;
for (const f of fs.readdirSync(JSON_DIR).filter(f => f.endsWith('.json'))) {
  const htmlFile = path.join(HTML_DIR, f.replace(/\.json$/, '').replace(/\.html$/, '') + '.html');
  if (!fs.existsSync(htmlFile)) continue;
  const old = JSON.parse(fs.readFileSync(path.join(JSON_DIR, f), 'utf8'));
  const neu = parseFallacyPage(fs.readFileSync(htmlFile, 'utf8'), old.source_url);

  const lost = [];
  for (const k of ['description', 'logical_form', 'exceptions', 'tips']) if (len(old[k]) > 0 && len(neu[k]) < len(old[k]) * 0.9) lost.push(k);
  if (neu.examples.length < old.examples.length) lost.push('examples');
  if (neu.references.length < old.references.length) lost.push('references');

  const gained = [];
  for (const k of ['description', 'logical_form', 'exceptions', 'tips']) if (len(neu[k]) > len(old[k]) * 1.1 + 5) gained.push(k);
  if (neu.examples.length > old.examples.length) gained.push(`examples ${old.examples.length}->${neu.examples.length}`);
  const oldExpl = old.examples.filter(e => e.explanation).length, neuExpl = neu.examples.filter(e => e.explanation).length;
  if (neuExpl !== oldExpl) gained.push(`explanations ${oldExpl}->${neuExpl}`);
  if (neu.references.length > old.references.length) gained.push('references');

  if (!gained.length) continue;
  console.log(`${lost.length ? 'SKIP' : 'UPDATE'} ${f}: +${gained.join(', +')}${lost.length ? '  LOST ' + lost.join(', ') : ''}`);
  if (lost.length || !write) continue;
  const merged = { ...old };
  for (const k of ['description', 'logical_form', 'examples', 'exceptions', 'tips', 'references']) merged[k] = neu[k];
  fs.writeFileSync(path.join(JSON_DIR, f), JSON.stringify(merged, null, 2));
  updated++;
}
console.log(write ? `updated ${updated}` : 'dry run (pass --write to apply)');
