// Regenerates wiki/loogikavead/sisukord.md from the frontmatter of every page.
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'wiki', 'loogikavead');

const fmOf = text => {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const fm = {};
  if (m) for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([\w-]+):\s*"?(.*?)"?\s*$/.exec(line);
    if (kv) fm[kv[1]] = kv[2];
  }
  return fm;
};

const pages = [], intro = [];
for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.md') && f !== 'sisukord.md')) {
  const fm = fmOf(fs.readFileSync(path.join(DIR, file), 'utf8'));
  const title = fm.loogikavea_nimi || file.replace(/\.md$/, '');
  const entry = { file, title: title.charAt(0).toUpperCase() + title.slice(1), en: fm.ingliskeelne_nimi };
  (fm.liik === 'sissejuhatus' ? intro : pages).push(entry);
}
const key = t => t.replace(/^[^\p{L}\p{N}]+/u, '');
const cmp = (a, b) => key(a.title).localeCompare(key(b.title), 'et');
pages.sort(cmp);
const line = p => `- [${p.title}](${p.file})${p.en ? ` *(${p.en})*` : ''}`;

const out = ['# Loogikavigade sisukord', ''];
if (intro.length) out.push('## Sissejuhatus', '', ...intro.sort(cmp).map(line), '');
out.push(`Kokku: **${pages.length}** loogikaviga`, '');
const groups = new Map();
for (const p of pages) {
  const letter = key(p.title).charAt(0).toUpperCase();
  if (!groups.has(letter)) groups.set(letter, []);
  groups.get(letter).push(p);
}
for (const [letter, list] of groups) out.push(`## ${letter}`, '', ...list.map(line), '');
fs.writeFileSync(path.join(DIR, 'sisukord.md'), out.join('\n'));
console.log(`sisukord.md: ${pages.length} pages, ${intro.length} intro`);
