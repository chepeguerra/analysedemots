'use strict';
const $ = id => document.getElementById(id);
const E = window.Engine;
const KEY = 'mots-etrangers-v1';

pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

/* ---------- État ---------- */
let PAGES = [], FILE_NAME = '';
let baseRows = [];            // résultat brut du moteur
const edits = new Map();      // clé mot -> { lang?, pron?, word? }  (corrections manuelles, conservées au ré-calcul)
const removed = new Set();    // clés des lignes supprimées
let view = [];                // lignes affichées (après corrections)
let timer = null;

const keyOf = w => w.toLowerCase();
const langLabel = l => (l === '' || l === '??') ? '—' : E.LANGS[l] || l;

/* ---------- Réglages ---------- */
$('langBox').innerHTML = E.ORDER.map(l => `<label class="chip"><input type="checkbox" class="lg" value="${l}" checked><span>${E.LANGS[l]}</span></label>`).join('');
$('defl').insertAdjacentHTML('beforeend', E.ORDER.map(l => `<option value="${l}">${E.LANGS[l]}</option>`).join(''));

const FIELDS = ['first', 'unk', 'angl', 'defl', 'amb', 'offset', 'chunk', 'ignore', 'skip', 'noIndd'];
function saveSettings() {
  const s = { langs: [...document.querySelectorAll('.lg:checked')].map(x => x.value) };
  FIELDS.forEach(id => { const el = $(id); s[id] = el.type === 'checkbox' ? el.checked : el.value; });
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
}
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!s) return;
    document.querySelectorAll('.lg').forEach(c => { c.checked = s.langs ? s.langs.includes(c.value) : true; });
    FIELDS.forEach(id => { if (s[id] === undefined) return; const el = $(id); if (el.type === 'checkbox') el.checked = !!s[id]; else el.value = s[id]; });
  } catch (e) {}
}
loadSettings();
const options = () => ({
  langs: [...document.querySelectorAll('.lg:checked')].map(x => x.value),
  ignore: $('ignore').value, unk: $('unk').checked, angl: $('angl').checked, first: $('first').checked,
  offset: parseInt($('offset').value) || 0, defl: $('defl').value, amb: $('amb').value
});
function onSetting() { saveSettings(); clearTimeout(timer); timer = setTimeout(run, 250); }
['first', 'unk', 'angl', 'defl', 'amb', 'offset', 'ignore', 'skip', 'noIndd'].forEach(id => $(id).addEventListener('change', onSetting));
document.querySelectorAll('.lg').forEach(c => c.addEventListener('change', onSetting));
$('chunk').addEventListener('change', saveSettings);

/* ---------- Bibliothèque personnelle (mémorisée entre les livres) ---------- */
const LIB_KEY = 'mots-etrangers-lib';
let lib = new Map();
const escRe = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function parseLib(txt) {
  const m = new Map();
  for (const l of txt.split('\n')) {
    const [w, lang, pr] = l.split('|').map(x => (x || '').trim());
    if (w) m.set(w.toLowerCase(), { word: w, lang: (lang || '').toLowerCase(), pron: pr || '' });
  }
  return m;
}
function libToText() {
  $('lib').value = [...lib.values()].map(v => [v.word, v.lang, v.pron].join(' | ').replace(/( \| )+$/, '')).join('\n');
  try { localStorage.setItem(LIB_KEY, $('lib').value); } catch (e) {}
}
try { $('lib').value = localStorage.getItem(LIB_KEY) || ''; } catch (e) {}
lib = parseLib($('lib').value);
$('lib').addEventListener('change', () => { lib = parseLib($('lib').value); libToText(); run(); });
$('addLang').innerHTML = '<option value="">Langue ?</option>' + E.ORDER.map(l => `<option value="${l}">${E.LANGS[l]}</option>`).join('');
const manual = [];   // lignes ajoutées à la main pour le livre en cours

/* ---------- Dictionnaire ---------- */
const READY = (async () => {
  try {
    const bin = await window.api.readDict();
    const txt = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const set = new Set(txt.split('\n'));
    E.FRNAMES.forEach(w => set.add(w));
    E.setDict(set);
    $('dictInfo').textContent = `Dictionnaire français intégré : ${set.size.toLocaleString('fr-FR')} formes.`;
  } catch (e) {
    E.setDict(new Set());
    $('dictInfo').textContent = 'Dictionnaire indisponible : détection très limitée.';
  }
})();
$('btnDict').addEventListener('click', async () => {
  await READY;
  const txt = await window.api.openDict(); if (txt == null) return;
  let n = 0;
  for (const line of txt.split(/\r?\n/)) {
    const w = line.split(/[\t\/ ]/)[0].trim().toLowerCase();
    if (w && !/^\d+$/.test(w)) { E.addDict(w); n++; }
  }
  $('dictInfo').textContent += ` + ${n} mots ajoutés (cette session).`;
  run();
});

/* ---------- Lecture des fichiers ---------- */
function setStatus(msg, err) { const s = $('status'); s.textContent = msg; s.classList.toggle('err', !!err); }
function setProgress(f) { $('progress').hidden = f == null; $('bar').style.width = f == null ? '0' : Math.round(f * 100) + '%'; }
const tick = () => new Promise(r => setTimeout(r));

function chunk(t, n) {
  const r = []; let i = 0;
  while (i < t.length) {
    let j = Math.min(i + n, t.length);
    if (j < t.length) { const k = t.indexOf(' ', j); j = k < 0 ? t.length : k; }
    r.push(t.slice(i, j)); i = j;
  }
  return r;
}

async function readPdf(buf) {
  let pdf;
  try { pdf = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise; }
  catch (e) {
    if (e && /password/i.test(e.message || e.name || '')) throw new Error('Ce PDF est protégé par un mot de passe.');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '';
    pdf = await pdfjsLib.getDocument({ data: buf.slice(0), disableWorker: true }).promise;
  }
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    if (p % 5 === 0) { setStatus(`Lecture de la page ${p} / ${pdf.numPages}…`); setProgress(p / pdf.numPages); await tick(); }
    const content = await (await pdf.getPage(p)).getTextContent();
    let s = '', ly = null;
    for (const it of content.items) {
      const y = it.transform[5];
      if (ly !== null && Math.abs(y - ly) > 2 && !s.endsWith('\n')) s += '\n';
      s += it.str;
      if (it.hasEOL && !s.endsWith('\n')) s += '\n';
      ly = y;
    }
    pages.push(E.dehyph(s));
  }
  const chars = pages.reduce((a, p) => a + p.trim().length, 0);
  if (chars < 50 * Math.max(1, pages.length) * 0.2) throw new Error('Ce PDF ne contient pas de texte (document scanné ?). Une reconnaissance de texte (OCR) est nécessaire avant l\'analyse.');
  return pages;
}

// .docx = archive zip : on lit word/document.xml sans bibliothèque externe
async function readDocx(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Fichier .docx illisible.');
  let p = dv.getUint32(e + 16, true);
  const n = dv.getUint16(e + 10, true), dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const lo = dv.getUint32(p + 42, true), name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    if (name === 'word/document.xml') {
      const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      let data = buf.subarray(ds, ds + csize);
      if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      return docxPages(dec.decode(data));
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('Ce fichier .docx ne contient pas de texte lisible.');
}
function docxPages(xml) {
  const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const useRendered = xml.includes('<w:lastRenderedPageBreak'); // vraies pages telles que Word les a mises en page
  const pages = []; let cur = '';
  const re = /<\/w:p>|<w:tab\/>|<w:br\/>|<w:br w:type="page"\/>|<w:lastRenderedPageBreak\/>|<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g;
  let m;
  while ((m = re.exec(xml))) {
    const t = m[0];
    if (m[1] !== undefined) cur += ent(m[1]);
    else if (t === '</w:p>' || t === '<w:br/>') cur += '\n';
    else if (t === '<w:tab/>') cur += ' ';
    else if ((useRendered && t.startsWith('<w:lastR')) || (!useRendered && t.startsWith('<w:br w:'))) { pages.push(cur); cur = ''; }
  }
  pages.push(cur);
  return pages;
}

async function extract(name, buf) {
  const low = name.toLowerCase();
  if (low.endsWith('.pdf')) return readPdf(buf);
  if (low.endsWith('.docx')) {
    const pg = await readDocx(buf);
    // sans saut de page exploitable : on découpe le texte par blocs de caractères
    return (pg.length > 1 ? pg : chunk(pg[0], parseInt($('chunk').value) || 2000)).map(E.dehyph);
  }
  let t = new TextDecoder('utf-8').decode(buf);
  if (/\.html?$/.test(low)) t = new DOMParser().parseFromString(t, 'text/html').body.textContent;
  return (t.includes('\f') ? t.split('\f') : chunk(t, parseInt($('chunk').value) || 2000)).map(E.dehyph);
}

async function loadFile(name, data) {
  const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
  setStatus('Lecture du fichier…'); setProgress(0);
  $('dropTitle').textContent = name;
  try {
    await READY;
    PAGES = await extract(name, buf);
    FILE_NAME = name.replace(/\.[^.]+$/, '');
    edits.clear(); removed.clear(); manual.length = 0;
    $('dropSub').textContent = `${PAGES.length} pages — déposez un autre fichier pour recommencer`;
    setProgress(0.99); await tick();
    run();
  } catch (err) {
    console.error(err);
    PAGES = []; baseRows = []; render();
    $('dropTitle').textContent = 'Déposez un livre ici';
    $('dropSub').textContent = 'PDF, Word (.docx), texte, Markdown ou HTML — ou cliquez pour parcourir';
    setStatus(`Erreur : ${err.message}`, true);
  } finally { setProgress(null); }
}
/* ---------- Analyse + corrections ---------- */
function run() {
  if (!PAGES.length && !manual.length) return;
  // Pages de garde vidées (la numérotation est conservée) ; lignes InDesign « xxx.indd 12 … » retirées
  const skip = Math.max(0, parseInt($('skip').value) || 0), noIndd = $('noIndd').checked;
  const pages = PAGES.map((p, i) => i < skip ? '' : noIndd ? p.replace(/^.*indd.*$/gim, '') : p);
  const o = options();
  const r = PAGES.length ? E.analyse(pages, o) : { rows: [], count: {} };
  const rows = r.rows, have = new Set(rows.map(x => x.word.toLowerCase()));
  const covered = k => have.has(k) || [...have].some(h => h.split(' ').includes(k));
  // mots de la bibliothèque : repérés dans le texte, à leur première page
  for (const [k, v] of lib) {
    if (covered(k)) continue;
    const re = new RegExp('(?<![\\p{L}\\p{M}])' + escRe(v.word).replace(/\s+/g, '\\s+') + '(?![\\p{L}\\p{M}])', 'iu');
    const i = pages.findIndex(p => re.test(p));
    if (i >= 0) { rows.push({ page: i + 1 + o.offset, lang: v.lang || '??', word: v.word }); have.add(k); }
  }
  // mots ajoutés à la main
  for (const m of manual) { const k = m.word.toLowerCase(); if (!have.has(k)) { rows.push({ ...m }); have.add(k); } }
  rows.sort((a, b) => a.page - b.page);
  baseRows = rows;
  const parts = Object.entries(r.count).map(([l, n]) => `${(E.LANGS[l.replace('?', '')] || '?')}${l.endsWith('?') ? ' (supposé)' : ''} ${n}`);
  setStatus(rows.length ? `Terminé — ${parts.join(' · ')}.` : 'Aucun mot étranger détecté avec ces réglages.');
  render();
}

function buildView() {
  view = baseRows.filter(r => !removed.has(keyOf(r.word))).map(r => {
    const ed = edits.get(keyOf(r.word)) || {};
    const L = lib.get(keyOf(r.word));
    const lang = ed.lang !== undefined ? ed.lang : (L && L.lang) ? L.lang : r.lang;   // 'sv', 'sv?', '??'
    const base = lang.replace('?', '');
    const auto = E.pron(r.word, base === '??' ? '' : base);
    return { key: keyOf(r.word), page: r.page, word: ed.word !== undefined ? ed.word : r.word, lang, guess: lang.endsWith('?') || lang === '??',
             pron: ed.pron !== undefined ? ed.pron : (L && L.pron) ? L.pron : auto, auto, editedPron: ed.pron !== undefined || !!(L && L.pron), editedWord: ed.word !== undefined };
  });
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function render() {
  buildView();
  const f = $('filter').value.trim().toLowerCase();
  const rows = f ? view.filter(r => r.word.toLowerCase().includes(f) || r.pron.toLowerCase().includes(f) || String(r.page) === f) : view;
  const opts = E.ORDER.map(l => `<option value="${l}">${E.LANGS[l]}</option>`).join('');
  $('rows').innerHTML = rows.map(r => {
    const base = r.lang.replace('?', '');
    const sel = `<select class="lang${r.guess ? ' guess' : ''}" data-k="${esc(r.key)}" aria-label="Langue">` +
      `<option value="">—</option>` + opts.replace(`value="${base}"`, `value="${base}" selected`) + `</select>`;
    return `<tr data-k="${esc(r.key)}"><td class="page">${r.page}</td>` +
      `<td class="word${r.editedWord ? ' edited' : ''}" contenteditable="plaintext-only" spellcheck="false" data-f="word">${esc(r.word)}</td>` +
      `<td>${sel}</td>` +
      `<td class="pron${r.editedPron ? ' edited' : ''}" contenteditable="plaintext-only" spellcheck="false" data-f="pron">${esc(r.pron)}</td>` +
      `<td class="act"><button class="star" data-a="lib" title="Mémoriser dans la bibliothèque" aria-label="Mémoriser dans la bibliothèque">★</button><button data-a="ign" title="Ignorer ce mot pour toujours" aria-label="Ignorer ce mot pour toujours">⊘</button><button data-a="del" title="Supprimer la ligne" aria-label="Supprimer la ligne">✕</button></td></tr>`;
  }).join('');
  $('empty').hidden = view.length > 0;
  $('stats').innerHTML = PAGES.length ? `<em>${view.length}</em> mots étrangers · ${PAGES.length} pages${f ? ` · ${rows.length} affichés` : ''}` : 'Aucun fichier chargé';
  refreshBar();
}

function refreshBar() {
  const n = view.length;
  $('barInfo').textContent = n ? `${n} ligne${n > 1 ? 's' : ''} prête${n > 1 ? 's' : ''} — p. page : mot → prononciation` : '0 ligne';
  $('btnCopy').disabled = $('btnSave').disabled = n === 0;
}

$('rows').addEventListener('change', e => {
  if (!e.target.classList.contains('lang')) return;
  const k = e.target.dataset.k, ed = edits.get(k) || {};
  ed.lang = e.target.value; delete ed.pron; edits.set(k, ed); // nouvelle langue : prononciation recalculée
  render();
});
$('rows').addEventListener('focusout', e => {
  const td = e.target; if (!td.dataset || !td.dataset.f) return;
  const tr = td.closest('tr'), k = tr.dataset.k, row = view.find(r => r.key === k); if (!row) return;
  const v = td.textContent.replace(/[\t\r\n]+/g, ' ').trim();
  const ed = edits.get(k) || {};
  if (td.dataset.f === 'pron') { if (v === row.auto) delete ed.pron; else ed.pron = v; }
  else { if (v === baseRows.find(r => keyOf(r.word) === k)?.word) delete ed.word; else ed.word = v; delete ed.pron; }
  edits.set(k, ed); render();
});
$('rows').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('rows').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const k = b.closest('tr').dataset.k;
  if (b.dataset.a === 'lib') {
    const row = view.find(r => r.key === k);
    if (row) { lib.set(k, { word: row.word, lang: row.lang.replace('?', '').replace('??', ''), pron: row.pron }); libToText(); toast(`« ${row.word} » mémorisé dans la bibliothèque`); }
    render(); return;
  }
  if (b.dataset.a === 'del') { removed.add(k); }
  else if (b.dataset.a === 'ign') { const ta = $('ignore'); ta.value = (ta.value.trim() + '\n' + k).trim(); saveSettings(); removed.add(k); toast(`« ${k} » sera toujours ignoré`); }
  render();
});
$('filter').addEventListener('input', render);

/* ---------- Sortie : copier / enregistrer ---------- */
function outputText() {
  return view.map(r => `p. ${r.page} : ${r.word} → ${r.pron}`).join('\n');
}
let toastT = null;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }
$('btnCopy').addEventListener('click', async () => {
  await window.api.copy(outputText());
  const b = $('btnCopy'); b.classList.add('done'); b.textContent = `Copié ✓  (${view.length} lignes)`;
  setTimeout(() => { b.classList.remove('done'); b.textContent = 'Copier la liste'; }, 2200);
});
$('btnSave').addEventListener('click', async () => {
  const p = await window.api.saveText(`${FILE_NAME || 'mots-etrangers'}_mots-etrangers.txt`, outputText());
  if (p) toast('Fichier enregistré');
});
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c' && view.length) { e.preventDefault(); $('btnCopy').click(); } });

/* ---------- Ajout manuel ---------- */
$('addForm').addEventListener('submit', e => {
  e.preventDefault();
  const w = $('addWord').value.trim().replace(/\s+/g, ' '); if (!w) return;
  const lang = $('addLang').value, pageV = parseInt($('addPage').value), mem = $('addMem').checked;
  if (!pageV && !mem) { toast('Indiquez une page, ou cochez « Mémoriser »'); return; }
  const k = w.toLowerCase();
  if (mem) { lib.set(k, { word: w, lang, pron: (lib.get(k) || {}).pron || '' }); libToText(); }
  if (pageV) { removed.delete(k); manual.push({ page: pageV, lang: lang || '??', word: w }); }
  run();
  toast(pageV ? `« ${w} » ajouté` : `« ${w} » mémorisé : il sera repéré dans le texte`);
  $('addWord').value = ''; $('addWord').focus();
});

/* ---------- Dépôt de fichier ---------- */
const drop = $('drop');
async function pick() { const f = await window.api.openFile(); if (f) loadFile(f.name, f.data); }
drop.addEventListener('click', pick);
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); }));
document.addEventListener('drop', async e => {
  const f = e.dataTransfer.files[0]; if (!f) return;
  loadFile(f.name, new Uint8Array(await f.arrayBuffer()));
});
render();
