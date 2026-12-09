// Tests du moteur de détection : node test/engine.test.js
const assert = require('assert'), fs = require('fs'), zlib = require('zlib'), path = require('path');
const E = require('../src/engine.js');
const set = new Set(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../src/dict-fr.txt.gz'))).toString().split('\n'));
E.FRNAMES.forEach(w => set.add(w)); E.setDict(set);
const opt = { langs: E.ORDER, ignore: '', unk: true, angl: false, first: true, offset: 0, defl: 'auto', amb: 'sv' };
const words = r => r.rows.map(x => x.word);

// 1. Les mots français (conjugaisons, césures, mots collés, élisions) ne sont pas signalés
let r = E.analyse(["Il y a quelqu'un aujourd'hui. Elle expliquat tout. Un restau\u0001rant, au\u0001dessus de la table, dix\u0001huit sciencefiction. Londres et l'Espagne."], opt);
assert.deepStrictEqual(words(r), [], 'faux positifs français : ' + words(r));

// 2. Les passages étrangers sont détectés avec leur langue
r = E.analyse(["Il murmura : Tack så mycket, Lennart. Puis elle dit : Los muertos al suelo. Wir fahren mit dem Zug nach Göteborg."], opt);
const by = Object.fromEntries(r.rows.map(x => [x.word, x.lang]));
assert.strictEqual(by['Tack så mycket'], 'sv'); assert.strictEqual(by['Los muertos al suelo'], 'es');

// 3. Première occurrence seulement + numéro de page
r = E.analyse(["Memphis est grande.", "Memphis, Memphis."], { ...opt, offset: 10 });
assert.strictEqual(r.rows.filter(x => x.word === 'Memphis').length, 1); assert.strictEqual(r.rows[0].page, 11);
r = E.analyse(["Memphis est grande.", "Memphis, Memphis."], { ...opt, first: false });
assert.strictEqual(r.rows.filter(x => x.word === 'Memphis').length, 2);

// 4. Mots à ignorer
r = E.analyse(["Memphis et Biloxi."], { ...opt, ignore: 'memphis' });
assert.ok(!words(r).includes('Memphis'));

// 5. Prononciation
assert.strictEqual(E.pron('Göteborg', 'sv'), 'yeutebourg');
assert.strictEqual(E.pron('Hola', 'es'), 'ola');
assert.strictEqual(E.pron('McKnight', 'en'), 'meuknaït');
assert.strictEqual(E.pron('Kraków', 'pl'), 'krakouv');
assert.ok(E.pron('ありがとう', 'ja').length > 0);
console.log('Tous les tests passent.');
