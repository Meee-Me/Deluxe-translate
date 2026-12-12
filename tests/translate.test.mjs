// api/translate.js with a stand-in for Max. Run: node tests/translate.test.mjs
import assert from 'node:assert/strict';
import { makeHandler } from '../api/translate.js';

let seen = [];
const fake = (behaviour) => async (content) => { seen.push(content); return behaviour(content); };
const post = (body, ip = '1.1.1.1') => new Request('https://x/api/translate', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

const good = makeHandler(() => fake(() => 'LANG: English\n---TRANSLATION---\nनज़दीकी स्टेशन कहाँ है?'));
let r = await good(post({ mode: 'text', text: 'Where is the nearest train station?', from: '', to: 'Hindi' }));
assert.equal(r.status, 200);
assert.match((await r.json()).text, /TRANSLATION/);
ok('a text translation returns Max\'s reply');

seen = [];
r = await good(post({ mode: 'photo', image: 'abc', to: 'Hindi' }));
assert.equal(r.status, 200);
assert.equal(seen[0][0].type, 'image_url');
assert.equal(seen[0][0].image_url.url, 'data:image/jpeg;base64,abc');
ok('a photo goes to Max as an image_url');

assert.equal((await good(new Request('https://x', { method: 'GET' }))).status, 405);
assert.equal((await good(post('not json'))).status, 400);
assert.equal((await good(post({ mode: 'text', text: 'hi' }))).status, 400, 'a target language is required');
assert.equal((await good(post({ mode: 'text', text: 'x'.repeat(5001), to: 'Hindi' }))).status, 413);
assert.equal((await good(post({ mode: 'photo', image: 'x'.repeat(1_100_001), to: 'Hindi' }))).status, 413);
assert.equal((await good(post({ mode: 'nope', to: 'Hindi' }))).status, 400);
ok('bad requests are refused before Max is called');

assert.equal((await makeHandler(() => null)(post({ mode: 'text', text: 'hi', to: 'Hindi' }))).status, 503, 'a missing key says so');
ok('a missing Max key gives a clear message');

const broken = makeHandler(() => fake(() => { throw new Error('boom'); }));
assert.equal((await broken(post({ mode: 'text', text: 'hi', to: 'French' }))).status, 502);
ok('a Max failure gives a 502');

const busy = makeHandler(() => fake(() => 'x'));
let last; for (let i = 0; i < 21; i++) last = await busy(post({ mode: 'text', text: 'hi', to: 'French' }, '9.9.9.9'));
assert.equal(last.status, 429, 'the 21st request in a minute is refused');
assert.equal((await busy(post({ mode: 'text', text: 'hi', to: 'French' }, '8.8.8.8'))).status, 200, 'another address is unaffected');
ok('an address is limited to 20 requests a minute');
console.log(`all ${n} passed`);
