/**
 * Reads an Estonian wiki page (wiki/loogikavead/*.md) into fields.
 * The .md pages are the master copy of the Estonian text: edit them by hand.
 *
 * Recognised bold labels at line start:
 *   **Kirjeldus:**, **Loogiline vorm:**, **Näide N:**, **Näide (Eesti…):**,
 *   **Selgitus:** (belongs to the example before it), **Erand:**, **Nipp:**, **Viited:**
 * Any other **Label:** section (Lõbus fakt, Variatsioon, Lisa (Eesti), your own notes)
 * is kept, with its label, in `notes`.
 */

const LABEL = /^\*\*([^*\n]{1,60}?):\*\*[ \t]*(.*)$/;

function unquote(text) {
  return text
    .split('\n')
    .map(l => l.replace(/^>\s?/, ''))
    .join('\n')
    .trim();
}

// Names are separated by ";" when any name contains a comma, otherwise by ","
// (commas inside „…“ quotes do not separate).
function splitNames(list) {
  const parts = list.includes(';') ? list.split(';') : list.split(/,(?![^„]*“)/);
  return parts.map(s => s.trim()).filter(Boolean);
}

export function parseWikiEt(body, frontmatter = {}) {
  const heading = /^#\s+(.+)$/m.exec(body);
  const akaM = /^\(tuntud ka kui:\s*(.+)\)\s*$/m.exec(body);

  const page = {
    title: frontmatter.loogikavea_nimi || (heading ? heading[1].trim() : ''),
    heading: heading ? heading[1].trim() : '',
    latin_name: frontmatter.ladinakeelne_nimi || '',
    aka: akaM ? splitNames(akaM[1]) : [],
    description: '',
    logical_form: '',
    examples: [],        // numbered examples, in order (**Näide N:**)
    local_examples: [],  // **Näide (Eesti…):**
    exceptions: '',
    tips: '',
    notes: '',
    references: [],
  };

  // Split the body into labelled sections.
  const sections = [];
  let cur = null;
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const m = LABEL.exec(line);
    if (m) {
      cur = { label: m[1].trim(), lines: m[2] ? [m[2]] : [] };
      sections.push(cur);
    } else if (cur) {
      cur.lines.push(line);
    }
  }

  const notes = [];
  let lastExample = null;
  for (const s of sections) {
    const text = s.lines.join('\n').trim();
    const label = s.label;
    if (/^Kirjeldus$/i.test(label)) page.description = text;
    else if (/^Loogiline vorm$/i.test(label)) page.logical_form = text;
    else if (/^Näide\s*\d+$/i.test(label)) {
      lastExample = { example: unquote(text), explanation: '' };
      page.examples.push(lastExample);
    } else if (/^Näide\s*\(/i.test(label)) {
      lastExample = { example: unquote(text), explanation: '' };
      page.local_examples.push(lastExample);
    } else if (/^Selgitus$/i.test(label) && lastExample) {
      lastExample.explanation = text;
    } else if (/^Erand$/i.test(label)) page.exceptions = text;
    else if (/^Nipp$/i.test(label)) page.tips = text;
    else if (/^Viited$/i.test(label)) {
      page.references = text.split('\n').map(l => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean);
    } else {
      notes.push(`**${label}:** ${text}`);
    }
    if (!/^(Näide|Selgitus)/i.test(label)) lastExample = null;
  }
  page.notes = notes.join('\n\n');
  return page;
}
