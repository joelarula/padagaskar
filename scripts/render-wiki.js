#!/usr/bin/env node
/**
 * Renders wiki/loogikavead/*.md from reviewed Estonian translations in copy/et_json
 * combined with the English originals in copy/json (source URL, names, references).
 *
 * The .md pages are now the master copy of the Estonian text and are edited by hand,
 * so an existing page is never overwritten: only missing pages are created.
 * --force overwrites anyway (hand edits are lost).
 *
 * copy/et_json/<source-file>.json fields:
 *   file             target wiki filename (e.g. "vale-dilemma.md")
 *   replaces         optional old filename to remove (when a page is renamed)
 *   title            Estonian name
 *   aka              Estonian alternative names (array)
 *   latin_name       optional Latin name; overrides the English source's latin_name
 *   description      text
 *   logical_form     text (lines kept as written)
 *   examples         [{ example, explanation }] — same order as the original
 *   local_examples   optional [{ example, explanation }] — additions not in the original
 *   local_notes      optional markdown — other Estonian additions (rendered as **Lisa (Eesti):**)
 *   exceptions, tips optional text
 *
 * Usage: node scripts/render-wiki.js [--force] [source-file.json ...]   (no args: all)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WIKI = path.join(ROOT, 'wiki', 'loogikavead');
const SRC = path.join(ROOT, 'copy', 'json');
const ET = path.join(ROOT, 'copy', 'et_json');

const q = s => JSON.stringify(s);
const quote = s => s.trim().split(/\r?\n/).map(l => (l.trim() ? '> ' + l : '>')).join('\n');
const block = s => s.trim().replace(/\n{3,}/g, '\n\n');

// Map original slug (lowercase) -> current wiki filename, from each page's source URL.
let linkMap = null;
function wikiLinkMap() {
  if (linkMap) return linkMap;
  linkMap = new Map();
  for (const f of fs.readdirSync(WIKI).filter(f => f.endsWith('.md'))) {
    const m = /logicallyfallacious\.com\/(?:logicalfallacies\/|fallacies\/)?([^"\s/]+?)(?:\.html)?["\s]/.exec(fs.readFileSync(path.join(WIKI, f), 'utf8'));
    if (m) linkMap.set(m[1].toLowerCase(), f);
  }
  return linkMap;
}

// Links to the original site become links to the Estonian page when one exists.
function localiseLinks(text) {
  return text.replace(/\]\((?:https?:\/\/(?:www\.)?logicallyfallacious\.com\/(?:logicalfallacies\/|fallacies\/)?|lf:)([^)\s#]+?)(?:\.html)?\)/g, (all, slug) => {
    const f = wikiLinkMap().get(slug.toLowerCase());
    return f ? `](${f})` : all;
  });
}

function render(src, et) {
  return localiseLinks(renderRaw(src, et));
}

function renderRaw(src, et) {
  const out = ['---', 'allikad:', `  - ${q(src.source_url)}`, `loogikavea_nimi: ${q(et.title)}`, `ingliskeelne_nimi: ${q(src.title)}`];
  const latin = (et.latin_name || src.latin_name || '').trim();
  if (latin) out.push(`ladinakeelne_nimi: ${q(latin)}`);
  out.push('keel: "eesti"', '---', '', `# ${et.title}`, '');
  if (latin) out.push(`*${latin}*`, '');
  if (et.aka && et.aka.length) out.push(`(tuntud ka kui: ${et.aka.join(', ')})`, '');
  if (src.also_known_as && src.also_known_as.length) out.push(`*Ingliskeelsed nimetused: ${[src.title, ...src.also_known_as].join(', ')}*`, '');
  else out.push(`*Ingliskeelne nimetus: ${src.title}*`, '');

  out.push('**Kirjeldus:**', block(et.description), '');
  if (et.logical_form && et.logical_form.trim()) out.push('**Loogiline vorm:**', '', block(et.logical_form), '');

  const n = (src.examples || []).length;
  if ((et.examples || []).length !== n) throw new Error(`${src.title}: ${et.examples.length} examples, original has ${n}`);
  et.examples.forEach((e, i) => {
    out.push(`**Näide ${i + 1}:**`, '', quote(e.example), '');
    if (e.explanation && e.explanation.trim()) out.push(`**Selgitus:** ${block(e.explanation)}`, '');
  });
  (et.local_examples || []).forEach((e, i) => {
    out.push(`**Näide (Eesti${et.local_examples.length > 1 ? ' ' + (i + 1) : ''}):**`, '', quote(e.example), '');
    if (e.explanation && e.explanation.trim()) out.push(`**Selgitus:** ${block(e.explanation)}`, '');
  });

  if (et.exceptions && et.exceptions.trim()) out.push(`**Erand:** ${block(et.exceptions)}`, '');
  if (et.tips && et.tips.trim()) out.push(`**Nipp:** ${block(et.tips)}`, '');
  if (et.local_notes && et.local_notes.trim()) out.push(`**Lisa (Eesti):** ${block(et.local_notes)}`, '');
  if (src.references && src.references.length) out.push('**Viited:**', ...src.references.map(r => `- ${r.trim()}`), '');
  return out.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const named = args.filter(a => a !== '--force');
  const files = named.length ? named : fs.readdirSync(ET).filter(f => f.endsWith('.json'));
  let skipped = 0;
  for (const f of files) {
    const name = path.basename(f);
    const et = JSON.parse(fs.readFileSync(path.join(ET, name), 'utf8'));
    const src = JSON.parse(fs.readFileSync(path.join(SRC, name), 'utf8'));
    if (!force && fs.existsSync(path.join(WIKI, et.file))) { skipped++; continue; }
    const md = render(src, et);
    if (et.replaces && et.replaces !== et.file && fs.existsSync(path.join(WIKI, et.replaces))) {
      fs.unlinkSync(path.join(WIKI, et.replaces));
      console.log(`renamed ${et.replaces} -> ${et.file}`);
    }
    fs.writeFileSync(path.join(WIKI, et.file), md, 'utf8');
    console.log(`wrote ${et.file}`);
  }
  if (skipped) console.log(`skipped ${skipped} existing page(s): the .md files are edited by hand (use --force to overwrite)`);
}

main();
