#!/usr/bin/env node
/**
 * Faithfulness check: compares every wiki page in wiki/loogikavead against its
 * scraped original in copy/json and reports structural and content problems.
 *
 * Usage: node scripts/faithfulness-check.js [--md]
 * Writes copy/faithfulness_report.json (and copy/faithfulness_report.md with --md).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WIKI_DIR = path.join(ROOT, 'wiki', 'loogikavead');
const SRC_DIR = path.join(ROOT, 'copy', 'json');
const RAW_DIR = path.join(ROOT, 'copy', 'translated_json');
const SKIP = new Set(['sisukord.md', 'loogiliste-vigade-loend-koos-definitsioonide-ja-uksikasjalike-naidetega.md']);

const norm = s => s.toLowerCase().replace(/\.html(\.json)?$/, '').replace(/\.json$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function parse(content) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  const fm = {};
  if (m) {
    let key = null;
    for (const raw of m[1].split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('- ') && key) {
        if (!Array.isArray(fm[key])) fm[key] = [];
        fm[key].push(line.slice(2).replace(/^["']|["']$/g, '').trim());
      } else {
        const kv = /^([\w-]+):\s*(.*)$/.exec(line);
        if (kv) { key = kv[1]; fm[key] = kv[2].replace(/^["']|["']$/g, ''); }
      }
    }
  }
  return { fm, body: m ? content.slice(m[0].length) : content };
}

// Common English function words that essentially never occur in Estonian prose.
const EN_WORDS = new Set('the and of to is that which with for are was were this these those have has had be been being not but from they their there what when where who will would should could because therefore however also known as an by at it its into than then if or'.split(' '));
const ET_HINT = /[õäöü]/i;

function englishParagraphs(body) {
  // Ignore references block, link texts/URLs and inline code.
  const main = body.split(/\*\*Viited:?\*\*|###\s*Viited/i)[0];
  const out = [];
  for (const para of main.split(/\r?\n\s*\r?\n/)) {
    const text = para.replace(/\[([^\]]*)\]\([^)]*\)/g, ' ').replace(/https?:\S+/g, ' ').replace(/[*_>`#]/g, ' ');
    const words = text.toLowerCase().match(/[a-zõäöüšž']+/g) || [];
    if (words.length < 6 || /^\*Ingliskeel/.test(para.trim())) continue;
    const en = words.filter(w => EN_WORDS.has(w)).length;
    if (en / words.length > 0.18 && !(ET_HINT.test(text) && en / words.length < 0.3)) out.push(para.trim().slice(0, 120));
  }
  return out;
}

function numbers(s) {
  // Thousands separators (75,000 / 75 000) are normalised away; decimal comma -> dot.
  const m = s.match(/\d{1,3}(?:[ ,\u00a0]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g) || [];
  return new Set(m.map(n => (/^\d{1,3}([ ,\u00a0]\d{3})+$/.test(n) ? n.replace(/[ ,\u00a0]/g, "") : n.replace(",", "."))));
}

function countExamples(body) {
  return (body.match(/^\s*(?:###\s*Näide\b|\*\*Näide(?:\s*#?\s*\d+)?:?\*\*)/gim) || []).length;
}
function countExplanations(body) {
  return (body.match(/\*\*Selgitus:?\*\*|###\s*Selgitus/gi) || []).length;
}
const has = (body, re) => re.test(body);

function load() {
  const src = new Map();
  for (const f of fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'));
    d._file = f;
    src.set(norm(d.slug || f), d);
    src.set(norm((d.source_url || '').split('/').pop()), d);
    src.set(norm(d.title || ''), d);
  }
  const raw = new Set(fs.existsSync(RAW_DIR) ? fs.readdirSync(RAW_DIR).map(norm) : []);
  return { src, raw };
}

function check(file, content, { src, raw }) {
  const { fm, body } = parse(content);
  const urls = [].concat(fm.allikad || fm.allikas || []);
  let s = null;
  for (const u of urls) { s = src.get(norm(u.split('/').pop())); if (s) break; }
  if (!s && fm.ingliskeelne_nimi) s = src.get(norm(fm.ingliskeelne_nimi));
  if (!s) return { file, status: 'UNMATCHED', issues: ['NO_SOURCE_MATCH'], errors: 1, warnings: 0 };

  // Source pages with no fallacy content (e.g. the "Arguments" intro page) cannot be compared.
  if (!(s.description || '').trim() && !(s.examples || []).length && fm.liik === 'sissejuhatus') {
    return { file, source: s._file, status: 'WARN', examples: '0/0', length_ratio: null, errors: [], warnings: ['INTRO_PAGE_NO_SOURCE_TEXT'], english_samples: [] };
  }

  const errors = [], warnings = [];
  const srcEx = (s.examples || []).length;
  const ex = countExamples(body), expl = countExplanations(body);
  if (ex < srcEx) errors.push(`MISSING_EXAMPLES (${ex}/${srcEx})`);
  if (ex > srcEx) errors.push(`EXTRA_EXAMPLES (${ex}/${srcEx})`);
  const srcExpl = (s.examples || []).filter(e => e.explanation && e.explanation.trim()).length;
  if (expl < srcExpl) errors.push(`MISSING_EXPLANATIONS (${expl}/${srcExpl})`);

  if (s.description && !has(body, /\*\*Kirjeldus:?\*\*|###\s*Kirjeldus/i)) warnings.push('NONSTANDARD_LAYOUT');
  if (s.logical_form && s.logical_form.trim() && !has(body, /Loogiline vorm/i)) errors.push('MISSING_LOGICAL_FORM');
  if (s.exceptions && s.exceptions.trim() && !has(body, /\*\*Erand|###\s*Erand/i)) errors.push('MISSING_EXCEPTION');
  if (s.tips && s.tips.trim() && !has(body, /\*\*(Nipp|Nõuanne|Soovitus)|###\s*(Nipp|Nõuanne|Soovitus)/i)) errors.push('MISSING_TIP');
  if (s.references && s.references.length && !has(body, /\*\*Viited|###\s*Viited/i)) errors.push('MISSING_REFERENCES');
  if (s.also_known_as && s.also_known_as.length && !has(body, /tuntud ka kui|ka nimetatud|teised nimetused/i)) warnings.push('MISSING_AKA');
  if (s.latin_name && s.latin_name.trim() && !body.toLowerCase().includes(s.latin_name.toLowerCase().trim().slice(0, 12))) warnings.push('MISSING_LATIN_NAME');

  if (/^inglise \(also known/m.test(body)) errors.push('ENGLISH_AKA_LINE');
  const enParas = englishParagraphs(body);
  if (enParas.length) errors.push(`ENGLISH_TEXT (${enParas.length} paragraph(s))`);
  if (/\*{4,}/.test(body)) errors.push('MARKDOWN_ARTIFACTS');
  if (!/^ingliskeelne_nimi:/m.test(content)) warnings.push('NO_ENGLISH_NAME_FIELD');
  if (urls.some(u => /\.html$/.test(u))) warnings.push('OLD_SOURCE_URL');

  // Numbers in the original examples should survive translation.
  const srcText = (s.examples || []).map(e => e.example + ' ' + (e.explanation || '')).join(' ');
  const wikiNums = numbers(body);
  const lost = [...numbers(srcText)].filter(n => !wikiNums.has(n));
  if (lost.length) warnings.push(`NUMBERS_CHANGED (${lost.slice(0, 5).join(', ')})`);

  // Length ratio of the main text (without references) vs original.
  const srcLen = [s.description, s.logical_form, srcText, s.exceptions, s.tips].join(' ').length;
  const wikiLen = body.split(/\*\*Viited|###\s*Viited/i)[0].replace(/^inglise \(also known.*$/m, '').length;
  const ratio = +(wikiLen / Math.max(srcLen, 1)).toFixed(2);
  if (ratio < 0.7) errors.push(`TOO_SHORT (ratio ${ratio})`);
  else if (ratio > 1.8) warnings.push(`TOO_LONG (ratio ${ratio})`);

  const rawBatch = raw.has(norm(s.slug || s._file));
  return {
    file, title_ee: fm.loogikavea_nimi, title_en: s.title, source: s._file, raw_machine_translation: rawBatch,
    status: errors.length ? 'FAIL' : warnings.length ? 'WARN' : 'PASS',
    examples: `${ex}/${srcEx}`, length_ratio: ratio, errors, warnings, english_samples: enParas.slice(0, 2),
  };
}

function main() {
  const ctx = load();
  const files = fs.readdirSync(WIKI_DIR).filter(f => f.endsWith('.md') && !SKIP.has(f));
  const report = files.map(f => check(f, fs.readFileSync(path.join(WIKI_DIR, f), 'utf8'), ctx));

  // Sources with no wiki page.
  const covered = new Set(report.map(r => r.source).filter(Boolean));
  const allSrc = new Set([...ctx.src.values()].map(d => d._file));
  const missing = [...allSrc].filter(f => !covered.has(f) && !/listing/i.test(f));

  const count = k => report.filter(r => r.status === k).length;
  const summary = {
    checked: report.length, pass: count('PASS'), warn: count('WARN'), fail: count('FAIL'), unmatched: count('UNMATCHED'),
    raw_machine_translation: report.filter(r => r.raw_machine_translation).length,
    missing_pages: missing,
  };
  const issueCounts = {};
  for (const r of report) for (const i of [...r.errors, ...(r.warnings || [])]) {
    const k = i.split(' ')[0]; issueCounts[k] = (issueCounts[k] || 0) + 1;
  }
  summary.issue_counts = issueCounts;

  fs.writeFileSync(path.join(ROOT, 'copy', 'faithfulness_report.json'), JSON.stringify({ generated: new Date().toISOString(), summary, pages: report }, null, 2));
  if (process.argv.includes('--md')) {
    const lines = ['# Tõlke truuduse kontroll', '', `Kontrollitud: ${summary.checked} · PASS ${summary.pass} · WARN ${summary.warn} · FAIL ${summary.fail}`, '',
      '| Fail | Ingliskeelne nimi | Staatus | Toortõlge | Vead | Hoiatused |', '|---|---|---|---|---|---|'];
    for (const r of report.sort((a, b) => a.file.localeCompare(b.file)))
      lines.push(`| ${r.file} | ${r.title_en || ''} | ${r.status} | ${r.raw_machine_translation ? 'jah' : ''} | ${r.errors.join('; ')} | ${(r.warnings || []).join('; ')} |`);
    fs.writeFileSync(path.join(ROOT, 'copy', 'faithfulness_report.md'), lines.join('\n') + '\n');
  }
  console.log(JSON.stringify(summary, null, 2));
}

main();
