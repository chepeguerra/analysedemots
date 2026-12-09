(function () {
'use strict';
const LANGS = { en:'Anglais', de:'Allemand', sv:'Suédois', es:'Espagnol', pt:'Portugais', ja:'Japonais', pl:'Polonais' };
const ORDER = Object.keys(LANGS);
let OPT = { amb: 'sv' };
/* ---------- Détection ---------- */
// Mots-outils propres à chaque langue (sans les mots aussi français : de, en, on, des, du, son, mais, que...)
const LEX_SRC = {
  en: 'the and of to is that it was for with his he she they not you this have from had by were which their will would there been has her we about said what when who if my one all can than them then its into only some could these two may any our also how now him your very after such way most where much those',
  de: 'der die das und ist nicht ein eine einen einem einer zu mit auf für von sich auch als noch wie über nach aus bei oder wenn aber nur dem den im ich wir ihr sie war sind wird kann sehr schon durch gegen dass hat haben wurde ohne zum zur ja nein',
  sv: 'och att det som är på av för med till har inte om ett men var jag han hon vi kan från så sig vid ska eller när också sin här efter mycket bara blev hade skulle utan över mellan',
  es: 'hola estoy gracias buenos buenas amigo vamos usted el los las una unos unas por para del al su sus como pero muy está están fue ser sido hay también sobre cuando donde esto esta ese esa yo tú él ella nosotros',
  pt: 'também os um não são você nós eles elas muito pelo pela dos das ao aos foi era tem têm já só isso isto esse essa aquele onde ele eu meu minha seu sua',
  ja: 'desu masu deshita mashita arigato arigatou konnichiwa sayonara ohayo sensei sama kun chan sushi sake ramen kimono samurai ninja manga anime dojo katana',
  pl: 'nie się jest na że ale po czy tak już tylko być był była było przez dla od ze oraz który która które jego jej ich więc bardzo gdy kiedy tutaj tam ty my wy oni'
};
const LEX = new Map();
for (const l of ORDER) for (const w of LEX_SRC[l].split(/\s+/)) if (w && !LEX.has(w)) LEX.set(w, l);

// Indices orthographiques : [regex, poids]. Un mot est signalé à partir d'un score de 2.
const PAT = {
  en: [[/ough|igh|ould|^wh|^wr|sh/,2],[/^kn/,1],[/(ing|ness|ship|ly)$/,2],[/oo|ee|ck|th|w/,1]],
  de: [[/sch|tz|pf|ß/,2],[/(ung|heit|keit|lich|isch|chen|berg|burg|stein)$/,2],[/[äöü]/,3],[/^z[aeiou]|w/,1]],
  sv: [[/å/,3],[/(sson|gren|quist|lund|ström|dotter|borg|holm|stad|berg)$/,2],[/^(sj|skj|stj|hj|kj|tj)/,2],[/[äö]/,3]],
  es: [[/ñ|ción|sión|[¿¡]/,3],[/[áíúó]/,2],[/^ll|dad$|tad$/,2],[/(ito|ita|ado|ido)$/,1]],
  pt: [[/ção|ções|[ãõ]/,3],[/nh|lh/,1],[/(ão|ões|inho|inha)$/,2]],
  pl: [[/[ąęłżźśćń]/,3],[/cz|sz|rz|dz|ść/,2],[/(ski|ska|cki|cka|wicz|owa|owie)$/,2],[/ó/,2],[/ków|ów$/,2]],
  ja: []
};
const ROMAJI = /^(?:(?:[kgszdbpmrh]y|sh|ch|j|ts|[kgsztdnhbpmrwyf])?[aiueo]n?){2,}$/;

let DICT = null;

const FRCH = /[éèêëàâîïôûùçœ]/;
const ELIS = new Set('l d j m t s n c qu jusqu lorsqu puisqu quelqu aujourd presqu quoiqu'.split(' '));
const LETTERS = 'abcdefghijklmnopqrstuvwxyzéèêàâîôûç'.split('');
// Toponymes et prénoms français courants (absents du dictionnaire de noms communs)
const FRNAMES = new Set(('france espagne angleterre italie allemagne suède norvège danemark finlande islande russie belgique suisse portugal pologne grèce turquie ukraine écosse irlande autriche hongrie chine japon inde brésil argentine mexique canada londres paris madrid barcelone lisbonne rome berlin vienne bruxelles genève zurich milan venise naples florence athènes moscou varsovie prague budapest copenhague stockholm oslo helsinki édimbourg dublin amsterdam séville valence marseille lyon bordeaux toulouse nantes lille strasbourg versailles monaco nuremberg francfort cologne munich hambourg majorque andalousie catalogne bretagne normandie provence alsace baltique méditerranée atlantique europe afrique asie amérique ' +
 'alexis anne anna camille nicole elsa estelle fanny raoul alain yolande marie louise julie emma lucas hugo léa jules paul pierre jean jacques michel philippe françois nicolas thomas antoine laurent david daniel martin marc luc eric patrick bruno sophie isabelle catherine nathalie sylvie martine christine sandrine valérie véronique céline caroline claire hélène laure aurélie charlotte juliette sarah laura pauline manon chloé inès clara alice lucie marion mathilde margaux gabrielle étienne olivier vincent julien sébastien guillaume maxime romain damien florent cédric yann loïc gaël mado elena marta lydia hotel www com org net http https info email isbn mme mlle mmes mlles claude floride pennsylvanie philadelphie sicile antilles bahamas colombiens navarre californie virginie géorgie louisiane caroline texas chicago').split(' '));

// Flexions et dérivés français dont la base est au dictionnaire (formes verbales, féminins, pluriels, mots collés)
const ENDS = ['s','x','e','es','le','les','lle','lles','ment','ments','ant','ants','ante','antes','ait','aient','ais','a','as','at','ât','ai','ons','ez','ent','ions','iez','erait','eraient','erai','era','eront','it','is','ie','ies','ée','ées','é','és','euse','euses','use','uses','ive','ives','ique','iques','trice'];
const BASES = ['','er','ir','re','e','l','ur','if','eur','é','ant','ent','ement','aire'];
const GLUE = new Set(['de','du','et','la','le','au','en','un','à','ou']);
function segments(lw) { // mots collés : "livredepoche", "sciencefiction"
  const n = lw.length; if (n < 8) return false;
  const ok = new Array(n + 1).fill(0); ok[0] = 1;
  for (let i = 1; i <= n; i++) for (let j = Math.max(0, i - 20); j < i; j++) {
    if (!ok[j]) continue;
    const p = lw.slice(j, i);
    if ((p.length >= 4 && DICT.has(p)) || GLUE.has(p)) ok[i] = Math.max(ok[i], ok[j] + 1);
  }
  return ok[n] >= 3;
}
function frMorph(lw) {
  for (const e of ENDS) {
    if (!lw.endsWith(e)) continue;
    const st = lw.slice(0, -e.length);
    if (st.length < 4) continue;
    for (const b of BASES) if (st + b !== lw && DICT.has(st + b)) return true;
    if (st.endsWith('iss') && DICT.has(st.slice(0, -3) + 'ir')) return true;
  }
  return segments(lw);
}

// Fragments de mots coupés ("restau", "collabo", "lement", "tion") : début ou fin d'un mot du dictionnaire
let SORT = null, RSORT = null;
function lowerBound(arr, x) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; } return lo; }
function isClipping(lw) {
  if (!SORT) { SORT = [...DICT].sort(); RSORT = SORT.map(w => [...w].reverse().join('')).sort(); }
  let i = lowerBound(SORT, lw); if (SORT[i] === lw) i++;
  if (i < SORT.length && SORT[i].startsWith(lw)) return true;
  const r = [...lw].reverse().join('');
  i = lowerBound(RSORT, r); if (RSORT[i] === r) i++;
  return i < RSORT.length && RSORT[i].startsWith(r);
}

let WEAK = new Set(); // mots signalés par une simple graphie (indice faible)
function classify(w, unk, angl) {
  const lw = w.toLowerCase();
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(w)) return 'ja';
  if (ELIS.has(lw)) return null;
  const inDict = DICT.has(lw);
  if (inDict && !angl) return null;
  if (!inDict && LEX.has(lw)) return LEX.get(lw);
  if (!inDict && lw.length >= 4 && frMorph(lw)) return null;
  let best = null, bs = 0; const sc = {};
  for (const l of ORDER) {
    let s = 0;
    for (const [re, wt] of PAT[l]) if (re.test(lw)) s += wt;
    sc[l] = s;
    if (s > bs) { bs = s; best = l; }
  }
  if (best === 'de' && sc.sv === bs && OPT.amb === 'sv') best = 'sv'; // ä/ö sans autre indice
  if (inDict) return bs >= 2 && best === 'en' && !FRCH.test(lw) ? 'en' : null; // anglicismes
  if (bs >= 3 || (bs >= 2 && !FRCH.test(lw))) { if (bs < 3) WEAK.add(lw); return best; }
  if (unk && lw.length >= 3 && !FRCH.test(lw)) return '??';
  return null;
}

function tokenize(txt) {
  const out = [];
  for (const m of txt.matchAll(/[\p{L}\p{M}\u0001]+(?:['’‘ʼ`´\-][\p{L}\p{M}\u0001]+)*/gu)) {
    let full = m[0]; const idx = m.index, end = idx + full.length;
    if (full.includes('\u0001')) {
      // césure : "au-dessus" (mot composé du dictionnaire) ou "restaurant" (mot recollé)
      if (DICT.has(full.replace(/\u0001/g, '-').toLowerCase().replace(/[’‘ʼ`´]/g, "'"))) continue;
      full = full.replace(/\u0001/g, '');
    }
    if (!/['’‘ʼ`´\-]/.test(full)) {
      const cm = full.match(/^(\p{Ll}{2,})(\p{Lu}.*)$/u); // "etDeVasher" -> et + DeVasher
      if (cm && DICT.has(cm[1].toLowerCase())) { out.push({ w: cm[1], idx, end: idx + cm[1].length }); out.push({ w: cm[2], idx: idx + cm[1].length, end }); }
      else out.push({ w: full, idx, end });
      continue;
    }
    if (DICT.has(full.toLowerCase().replace(/[’‘ʼ`´]/g, "'"))) continue;
    let pos = idx;
    const parts = full.split(/['’‘ʼ`´\-]/);
    parts.forEach((p, i) => {
      if (i === parts.length - 1 || !ELIS.has(p.toLowerCase())) out.push({ w: p, idx: pos, end: pos + p.length });
      pos += p.length + 1;
    });
  }
  return out;
}

function analyse(PAGES, opt) {
  OPT = opt;
  const act = new Set(opt.langs);
  const ign = new Set((opt.ignore || '').toLowerCase().split(/\s+/).filter(Boolean));
  const unk = opt.unk, angl = opt.angl, first = opt.first;
  const off = opt.offset || 0, sel = opt.defl;
  WEAK = new Set();
  const cache = new Map();
  const cls = w => { let r = cache.get(w); if (r === undefined) { r = classify(w, unk, angl); cache.set(w, r); } return r; };
  const pages = PAGES.map(tokenize);
  // Mots étrangers connus (majuscule) : servent à repérer les initiales perdues ("ristian" ← Kristian)
  const S = new Set();
  pages.forEach(toks => toks.forEach(t => { if (t.w.length >= 4 && /^\p{Lu}/u.test(t.w) && cls(t.w)) S.add(t.w.toLowerCase()); }));
  const isFrag = lw => lw.length >= 5 && !DICT.has(lw) && LETTERS.some(x => DICT.has(x + lw) || S.has(x + lw));
  const top1 = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
  const groups = [];
  pages.forEach((toks, pi) => {
    const txt = PAGES[pi];
    const info = toks.map(t => {
      const lw = t.w.toLowerCase();
      let l = ign.has(lw) ? null : cls(t.w);
      if (l && l !== '??' && !act.has(l)) l = null;
      if (l && /^\p{Ll}/u.test(t.w) && !LEX.has(lw) && isFrag(lw)) l = null;
      return { ...t, lw, l, strong: !!l && l !== '??' && !WEAK.has(lw) };
    });
    // Phrases : une phrase où une langue domine (indices forts) donne sa langue aux mots sans indice
    let sid = 0; const bySid = [];
    info.forEach((t, i) => {
      if (i && /[.!?…;:«»—–]/.test(txt.slice(info[i - 1].end, t.idx))) sid++;
      t.sid = sid; (bySid[sid] = bySid[sid] || []).push(t);
    });
    for (const arr of bySid) {
      if (!arr) continue;
      const c = {};
      arr.forEach(t => { if (t.strong) c[t.l] = (c[t.l] || 0) + 1; });
      const top = top1(c);
      const dom = top && top[1] >= 2 && top[1] / arr.length >= 0.3 ? top[0] : null;
      arr.forEach(t => {
        t.dom = dom;
        if (dom && t.l === '??') t.l = dom;
        if (dom === 'sv' && t.l === 'de' && /[äö]/.test(t.lw)) t.l = 'sv';
      });
    }
    // Fragments : mots minuscules sans indice, très courts ou début/fin d'un mot français
    info.forEach(t => { if (t.l === '??' && /^\p{Ll}/u.test(t.w) && (t.lw.length <= 3 || isClipping(t.lw))) t.l = null; });
    let prev = null; const start = groups.length;
    for (const t of info) {
      let l = t.l;
      const adj = prev && /^[ \u00a0\n\-]$/.test(txt.slice(prev.end, t.idx));
      // petit mot partagé avec le français ("mit", "al") accepté au milieu d'un passage de cette langue
      if (!l && adj && !ign.has(t.lw) && DICT.has(t.lw) && (LEX.get(t.lw) === prev.lang || (t.dom === prev.lang && t.lw.length <= 3))) l = prev.lang;
      if (!l) { prev = null; continue; }
      if (adj && prev.words.length < 5 && prev.words[prev.words.length - 1].toLowerCase() !== t.lw && (prev.lang === l || prev.lang === '??' || l === '??')) {
        prev.words.push(t.w); prev.end = t.end; prev.strong += t.strong ? 1 : 0;
        if (prev.lang === '??') prev.lang = l;
      } else {
        prev = { words: [t.w], lang: l, end: t.end, page: pi + 1 + off, strong: t.strong ? 1 : 0 };
        groups.push(prev);
      }
    }
    // Repli par page : une langue très nettement dominante sur la page
    const pg = groups.slice(start), cw = {}; let tot = 0;
    pg.forEach(g => { if (g.strong) { cw[g.lang] = (cw[g.lang] || 0) + g.strong; tot += g.strong; } });
    const top = top1(cw);
    if (top && top[1] >= 4 && top[1] / tot >= 0.7) pg.forEach(g => { if (g.lang === '??') g.lang = top[0] + '?'; });
  });
  // Repli pour tout le livre : langue choisie, ou langue la plus fréquente parmi les mots étrangers repérés
  const bw = {};
  groups.forEach(g => { if (g.lang !== '??' && !g.lang.endsWith('?')) bw[g.lang] = (bw[g.lang] || 0) + g.words.length; });
  const bt = top1(bw);
  const fb = sel === 'auto' ? (bt ? bt[0] : '') : sel;
  if (fb && act.has(fb)) groups.forEach(g => { if (g.lang === '??') g.lang = fb + '?'; });

  const agg = new Map(), seen = new Set(), count = {};
  for (const g of groups) {
    let ws = g.words;
    if (first) {
      if (ws.length < 3) {
        while (ws.length && seen.has(ws[0].toLowerCase())) ws = ws.slice(1);
        while (ws.length && seen.has(ws[ws.length - 1].toLowerCase())) ws = ws.slice(0, -1);
      } else if (ws.every(w => seen.has(w.toLowerCase()))) ws = [];
      if (!ws.length) continue;
      ws.forEach(w => seen.add(w.toLowerCase()));
    }
    const word = ws.join(' '), key = first ? word.toLowerCase() : `${g.page}|${g.lang}|${word.toLowerCase()}`;
    const r = agg.get(key);
    if (r) { if (r.lang.endsWith('?') && !g.lang.endsWith('?')) r.lang = g.lang; }
    else agg.set(key, { page: g.page, lang: g.lang, word });
  }
  for (const r of agg.values()) count[r.lang] = (count[r.lang] || 0) + 1;
  return { rows: [...agg.values()], count, fallback: fb };
}

/* ---------- Prononciation (transcription à la française) ---------- */
// Marqueurs internes : Ç=ch  W=ou  U=u  Y=y  O=o  J=j
const R = {
  en: [[/^the$/g,'θeu'],[/^mck/g,'meuk'],[/^mc/g,'meuk'],[/^kn/g,'n'],[/tz/g,'ts'],[/tch/g,'tÇ'],[/igh/g,'aï'],[/ough/g,'o'],[/oo/g,'W'],[/ee|ea/g,'i'],[/ou|ow/g,'aW'],[/oa/g,'o'],[/ai|ay/g,'eï'],[/ck/g,'k'],[/sh/g,'Ç'],[/ch/g,'tÇ'],[/ph/g,'f'],[/th/g,'θ'],[/wh|w/g,'W'],[/qu/g,'kW'],[/x/g,'ks'],[/j/g,'dJ'],[/age\b/g,'idJ'],[/c(?=[eiy])/g,'s'],[/c/g,'k'],[/ing\b/g,'inng'],[/er\b/g,'eur'],[/y\b/g,'i'],[/([^aeiouy])e\b/g,'$1'],[/tion\b/g,'Çonne'],[/sion\b/g,'Jonne']],
  de: [[/eu|äu/g,'oï'],[/tsch/g,'tÇ'],[/sch/g,'Ç'],[/(?<=[aou])ch/g,'kh'],[/ch/g,'Ç'],[/^sp/g,'Çp'],[/^st/g,'Çt'],[/ß/g,'ss'],[/ä/g,'è'],[/ö/g,'Œ'],[/ü/g,'U'],[/v/g,'f'],[/w/g,'v'],[/qu/g,'kv'],[/(?<!s)s(?=[aeiouèU])/g,'z'],[/z/g,'ts'],[/j/g,'y'],[/ei/g,'aï'],[/ie/g,'i'],[/au/g,'aW'],[/u/g,'W'],[/ig\b/g,'iÇ']],
  sv: [[/skj|stj|sj/g,'Ç'],[/sk(?=[eiyäö])/g,'Ç'],[/\b(?:tj|kj)/g,'Ç'],[/ck/g,'k'],[/g(?=[eiyäö])/g,'Y'],[/j/g,'Y'],[/y/g,'U'],[/å/g,'O'],[/ä/g,'è'],[/ö/g,'eu'],[/o/g,'W'],[/w/g,'v']],
  es: [[/(?<!c)h/g,''],[/ll/g,'y'],[/ñ/g,'gn'],[/qu/g,'k'],[/gu(?=[ei])/g,'g'],[/g(?=[ei])/g,'kh'],[/j/g,'kh'],[/ch/g,'tÇ'],[/c(?=[ei])/g,'θ'],[/z/g,'θ'],[/c/g,'k'],[/v/g,'b'],[/x/g,'ks'],[/[uú]/g,'W'],[/[áà]/g,'a'],[/í/g,'i'],[/[óò]/g,'o']],
  pt: [[/ções/g,'sson-ins'],[/ção/g,'ssan-W'],[/ões/g,'on-ins'],[/ão/g,'an-W'],[/ã/g,'an'],[/õ/g,'on'],[/ç/g,'ss'],[/lh/g,'ill'],[/nh/g,'gn'],[/ch/g,'Ç'],[/qu(?=[ei])/g,'k'],[/qu/g,'kW'],[/gu(?=[ei])/g,'g'],[/g(?=[ei])/g,'J'],[/h/g,''],[/x/g,'Ç'],[/c(?=[ei])/g,'s'],[/c/g,'k'],[/j/g,'J'],[/(?<=[aeiouy])s(?=[aeiou])/g,'z'],[/\br/g,'rr'],[/e\b/g,'i'],[/o\b/g,'W'],[/u/g,'W']],
  pl: [[/dź|dż/g,'dJ'],[/ch/g,'kh'],[/(?<!k)h/g,'kh'],[/cz/g,'tÇ'],[/sz/g,'Ç'],[/rz|ż|ź/g,'J'],[/ci(?=[aeiouąęó])/g,'tÇ'],[/ć/g,'tÇ'],[/si(?=[aeiouąęó])/g,'Ç'],[/ś/g,'Ç'],[/ń/g,'gn'],[/ł/g,'W'],[/[óu]/g,'W'],[/ą/g,'on'],[/ę/g,'in'],[/w/g,'v'],[/j/g,'y'],[/c/g,'ts'],[/y/g,'i'],[/ie/g,'yé']],
  ja: [[/g(?=[ie])/g,'gu'],[/sh/g,'Ç'],[/ch/g,'tÇ'],[/j/g,'dJ'],[/ou/g,'ô'],[/ū/g,'W'],[/u/g,'W'],[/ō/g,'ô'],[/ā/g,'â'],[/ī/g,'i'],[/[ēê]/g,'é'],[/e/g,'é']]
};
const H = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const RM = 'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po'.split(' ');
function kana2romaji(s) {
  let out = '', gem = false;
  const small = { 'ゃ':'ya', 'ゅ':'yu', 'ょ':'yo' };
  for (const c0 of s) {
    let ch = c0; const c = ch.charCodeAt(0);
    if (c >= 0x30A1 && c <= 0x30F6) ch = String.fromCharCode(c - 0x60);
    if (ch === 'ー') { out += out.slice(-1); continue; }
    if (ch === 'っ') { gem = true; continue; }
    if (small[ch]) {
      let b = out.replace(/(sh|ch|j)i$/, '$1');
      if (b === out) b = out.replace(/i$/, '');
      out = b + (/(sh|ch|j)$/.test(b) ? small[ch].slice(1) : small[ch]);
      continue;
    }
    const k = H.indexOf(ch);
    if (k >= 0) { let r = RM[k]; if (gem) { r = (r[0] === 'c' ? 't' : r[0]) + r; gem = false; } out += r; continue; }
    out += /[\u4e00-\u9fff]/.test(ch) ? '?' : ch;
  }
  return out;
}
const fin = s => s.replace(/Ç/g,'ch').replace(/W/g,'ou').replace(/U/g,'u').replace(/Y/g,'y').replace(/O/g,'o').replace(/J/g,'j').replace(/Œ/g,'eu');
function pron(word, lang) {
  if (!R[lang]) return '';
  return word.split(/[\s-]+/).filter(Boolean).map(w => {
    let s = w.toLowerCase();
    if (lang === 'ja') s = kana2romaji(s);
    for (const [re, r] of R[lang]) s = s.replace(re, r);
    return fin(s);
  }).join(' ');
}

// Césure en fin de ligne : marqueur \u0001 pour trancher plus tard entre "audessus" et "au-dessus"
const dehyph = s => s.replace(/\u00AD/g, '').replace(/([\p{L}\p{M}])[-\u2010\u2011]\s*\n\s*([\p{L}\p{M}])/gu, '$1\u0001$2');
function setDict(set) { DICT = set; SORT = null; }
function addDict(w) { DICT.add(w); SORT = null; }
const engine = { LANGS, ORDER, FRNAMES, analyse, pron, dehyph, setDict, addDict };
if (typeof module !== 'undefined') module.exports = engine; else window.Engine = engine;

})();
