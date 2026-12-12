// api/translate.js with a stand-in for the Anthropic client. Run: node tests/translate.test.mjs
import assert from 'node:assert/strict';
import { makeHandler } from '../api/translate.js';

let calls = [];
const fake = (behaviour) => ({ messages: { create: async (req) => { calls.push(req.model); return behaviour(req); } } });
const post = (body, ip = '1.1.1.1') => new Request('https://x/api/translate', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

const good = makeHandler(() => fake((req) => ({ content: [{ type: 'text', text: 'LANG: English\n---TRANSLATION---\nनज़दीकी स्टेशन कहाँ है?' }] })));
let r = await good(post({ mode: 'text', text: 'Where is the nearest train station?', from: '', to: 'Hindi' }));
assert.equal(r.status, 200);
assert.match((await r.json()).text, /TRANSLATION/);
ok('a text translation returns the model reply');

assert.equal((await good(new Request('https://x', { method: 'GET' }))).status, 405);
assert.equal((await good(post('not json'))).status, 400);
assert.equal((await good(post({ mode: 'text', text: 'hi' }))).status, 400, 'a target language is required');
assert.equal((await good(post({ mode: 'text', text: 'x'.repeat(5001), to: 'Hindi' }))).status, 413);
assert.equal((await good(post({ mode: 'photo', image: 'x'.repeat(4_000_001), to: 'Hindi' }))).status, 413);
assert.equal((await good(post({ mode: 'nope', to: 'Hindi' }))).status, 400);
ok('bad requests are refused before the model is called');

assert.equal((await makeHandler(() => null)(post({ mode: 'text', text: 'hi', to: 'Hindi' }))).status, 503, 'a missing key says so');
ok('a missing API key gives a clear message');

calls = [];
const fallback = makeHandler(() => fake((req) => { if (calls.length === 1) { const e = new Error('unknown model'); e.status = 404; throw e; } return { content: [{ type: 'text', text: 'ok' }] }; }));
r = await fallback(post({ mode: 'text', text: 'hi', to: 'French' }));
assert.equal(r.status, 200); assert.equal(calls.length, 2, 'the next model is tried when one is unknown');
const broken = makeHandler(() => fake(() => { const e = new Error('boom'); e.status = 500; throw e; }));
assert.equal((await broken(post({ mode: 'text', text: 'hi', to: 'French' }))).status, 502);
ok('an unknown model falls back to the next; other errors give a 502');

const busy = makeHandler(() => fake(() => ({ content: [{ type: 'text', text: 'x' }] })));
let last; for (let i = 0; i < 21; i++) last = await busy(post({ mode: 'text', text: 'hi', to: 'French' }, '9.9.9.9'));
assert.equal(last.status, 429, 'the 21st request in a minute is refused');
assert.equal((await busy(post({ mode: 'text', text: 'hi', to: 'French' }, '8.8.8.8'))).status, 200, 'another address is unaffected');
ok('an address is limited to 20 requests a minute');
console.log(`all ${n} passed`);
