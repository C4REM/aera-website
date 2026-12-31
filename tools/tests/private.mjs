/* Checks for documents in Private (functions/portal/api/private.js). All made up.
     node tools/tests/private.mjs */
import { onRequest } from '../../functions/portal/api/private.js';

const m = new Map([['planner', JSON.stringify({ v: 3, members: [{ id: 'jack', name: 'Jack Example' }, { id: 'sam', name: 'Sam Example' }], tasks: [] })]]);
const kv = { get: async (k, type) => { const v = m.get(k); return v === undefined ? null : type === 'arrayBuffer' ? v : typeof v === 'string' ? v : new TextDecoder().decode(v); }, put: async (k, v) => { m.set(k, v); }, delete: async k => { m.delete(k); } };
const OWNER = { me: { id: 'jack', owner: true } }, SAM = { me: { id: 'sam', owner: false } };
const hit = (q, init, data = OWNER) => onRequest({ request: new Request('https://x.test/portal/api/private' + q, init), env: { PORTAL_KV: kv }, data });
const add = (id, name, body, data) => hit(`?doc=${encodeURIComponent(name)}&id=${id}`, { method: 'POST', body }, data);
const op = b => hit('', { method: 'POST', body: JSON.stringify(b) });
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); console.log('ok  ' + what); };
const PDF = '%PDF-1.4 made up', docs = () => [...m.keys()].filter(k => k.startsWith('private:doc:'));

eq((await add('sam', 'a.pdf', PDF, SAM)).status, 403, 'only the owner can add');
eq((await add('sam', 'a.pdf', '<html>')).status, 400, 'only PDFs');
eq((await add('sam', 'a.pdf', PDF + 'x'.repeat(10 * 1024 * 1024))).status, 413, 'not over 10 MB');
eq((await add('nobody', 'a.pdf', PDF)).status, 404, 'only for people who exist');
eq(docs().length, 0, 'nothing kept from the refused ones');
await op({ op: 'person.save', id: 'sam', role: 'Tester' });
const d = await (await add('sam', 'Sam’s role (signed).pdf', PDF)).json(), sam = d.people.find(p => p.id === 'sam'), x = sam.docs[0];
eq([x.name, sam.role], ['Sam’s role (signed)', 'Tester'], 'added, and their terms are kept');
const r = await hit(`?doc=${x.id}&id=sam`);
eq([r.status, r.headers.get('content-type'), await r.text()], [200, 'application/pdf', PDF], 'opens as it was');
eq((await hit(`?doc=${x.id}&id=sam`, {}, SAM)).status, 403, 'not even the person it’s about can open it');
eq((await hit(`?doc=${x.id}&id=jack`)).status, 404, 'only under the right person');
await op({ op: 'person.save', id: 'sam', role: 'Lead' });
eq(JSON.parse(m.get('private:team')).people.sam.docs.length, 1, 'saving terms keeps documents');
await op({ op: 'doc.remove', id: 'sam', docId: x.id });
eq([docs().length, JSON.parse(m.get('private:team')).people.sam.docs.length], [0, 0], 'deleting takes the file too');
const id = (await (await op({ op: 'person.add', name: 'Alex Example' })).json()).people.find(p => p.name === 'Alex Example').id;
await add(id, 'b.pdf', PDF); await op({ op: 'person.remove', id });
eq(docs().length, 0, 'removing a person takes their documents');
