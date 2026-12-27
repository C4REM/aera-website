/* Checks for one entry per meeting, and for recordings staying private. Everything
   in here is made up: this repo is public, so never paste real meetings into it.
     node tools/tests/meetings.mjs */
import { combine, findMeeting, foldCertain } from '../../functions/_lib/meetings.js';
import { onRequest as meetingsApi } from '../../functions/portal/api/meetings.js';
import { onRequest as callsApi } from '../../functions/portal/api/calls/[[path]].js';
import { fakeKV } from './fake-kv.mjs';

const ok = (v, m) => { if (!v) throw new Error(m || 'expected true'); }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m || ''} got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const T = [], test = (n, f) => T.push([n, f]);
const link = 'https://meet.google.com/abc-defg-hij';
const M = o => ({ title: 'Call', date: '2030-01-14', time: '11:30', tz: 'Europe/London', attendees: 'Sam', status: 'Draft', kind: 'meeting', joinUrl: link, agenda: [], actions: [], links: [], decisions: '', ...o });
const full = () => M({ id: 'a', title: 'Harbour call: agenda', attendees: 'Sam, Nadia', status: 'Agreed', agenda: [{ title: 'Dates', notes: 'March' }], actions: [{ id: 't1', text: 'Send dates', owner: 'Sam', due: '', done: false }] });
const thin = () => M({ id: 'b', title: 'Harbour', kind: 'call', withKind: 'job', withId: 'j1', withName: 'Harbour Co', joinUrl: link + '?authuser=1' });
const members = [{ id: 'jack', name: 'Jack Example' }, { id: 'sam', name: 'Sam Example' }, { id: 'kit', name: 'Kit Example' }];
const env = meetings => ({ PORTAL_KV: fakeKV({ meetings, planner: { v: 3, members, tasks: [], on: [], away: [] }, 'calls:access': { secret: 's', members: { jack: { admin: true }, sam: {}, kit: {} } } }) });
const me = id => ({ me: { id, name: id, admin: id === 'jack', owner: id === 'jack' } });
const hit = async (api, e, method, path, body, data = me('jack')) => { const r = await api({ request: new Request('https://x.test/' + path.join('/'), { method, body: body && JSON.stringify(body) }), env: e, params: { path }, data }); return { s: r.status, d: await r.json() }; };
const meet = (e, method, body, data) => hit(meetingsApi, e, method, [], body, data), call = (e, method, path, body, data) => hit(callsApi, e, method, path, body, data);

test('two entries for one call become one and keep everything', () => {
  const all = [thin(), full()]; eq(foldCertain(all), 1); eq(all.length, 1);
  const m = all[0]; eq([m.id, m.title, m.kind, m.withName, m.attendees, m.was], ['a', 'Harbour call: agenda', 'call', 'Harbour Co', 'Sam, Nadia', ['b']]);
  eq(m.actions.length, 1); eq(findMeeting(all, 'b'), 0);
});
test('the same moment in two time zones is one call', () => { const all = [full(), { ...thin(), time: '15:30', tz: 'Asia/Dubai' }]; eq(foldCertain(all), 1); });
test('a different time, day, link or a kept-apart pair stays two', () => {
  for (const o of [{ time: '12:30' }, { date: '2030-01-15' }, { joinUrl: 'https://meet.google.com/zzz-zzzz-zzz' }, { joinUrl: '' }, { time: '' }, { apart: ['a'] }, { tz: 'Asia/Dubai' }]) eq(foldCertain([full(), { ...thin(), ...o }]), 0, JSON.stringify(o));
});
test('people with the same first name are both kept', () => { eq(combine(M({ id: 'a', attendees: 'Sam One' }), M({ id: 'b', attendees: 'Sam Two' })).attendees, 'Sam One, Sam Two'); eq(combine(M({ id: 'a', attendees: 'Sam' }), M({ id: 'b', attendees: 'Sam Two' })).attendees, 'Sam'); });
test('never drops anything to make it fit', () => { const many = k => Array.from({ length: 30 }, (_, i) => ({ id: k + i, text: k + i, owner: '', due: '', done: false })); eq(combine(M({ id: 'a', actions: many('x') }), M({ id: 'b', actions: many('y') })), null); });
test('opening the list joins doubles, once, and keeps a copy of how it was', async () => {
  const e = env([full(), thin()]), kv = e.PORTAL_KV; eq((await meet(e, 'GET')).d.meetings.length, 1); await meet(e, 'GET');
  const baks = [...kv.m.keys()].filter(k => k.startsWith('meetings:bak:')); eq(baks.length, 1); eq(kv.json(baks[0]).length, 2);
});
test('adding a call that is already there goes into it', async () => { const e = env([full()]), r = await meet(e, 'POST', { ...thin(), id: undefined }); eq([r.d.meetings.length, r.d.id], [1, 'a']); });
test('a page left open on the old entry can add but not wipe or delete', async () => {
  const e = env([full(), thin()]); await meet(e, 'GET');
  let r = await meet(e, 'PUT', { ...thin(), agenda: [{ title: 'Budget', notes: '' }] }); eq([r.d.id, r.d.meetings[0].agenda.map(a => a.title)], ['a', ['Dates', 'Budget']]);
  r = await meet(e, 'DELETE', { id: 'b' }); eq(r.d.meetings.length, 1);
});
test('combine and keep both', async () => {
  const e = env([full(), { ...thin(), joinUrl: '' }]); let r = await meet(e, 'POST', { op: 'apart', id: 'a', with: 'b' }); eq(r.d.meetings.length, 2);
  r = await meet(e, 'POST', { op: 'combine', id: 'b', with: 'a' }); eq([r.d.meetings.length, r.d.id], [1, 'a']);
});
test('a recording is only for who it is shared with, and leaves no trace on the meeting', async () => {
  const e = env([full()]), id = (await call(e, 'POST', [], { title: 'Private', meetingId: 'a', date: '2030-01-14', team: ['sam'] })).d.call.id;
  eq((await call(e, 'GET', [], null, me('sam'))).d.calls.length, 1);
  eq((await call(e, 'GET', [], null, me('kit'))).d.calls.length, 0);
  eq((await call(e, 'GET', [id], null, me('kit'))).s, 404);
  eq((await call(e, 'POST', [id, 'tasks'], { actionIds: ['x'], meetingId: 'a' }, me('kit'))).s, 404);
  eq((await call(e, 'GET', [], null, {})).d, { locked: true });
  const m = (await meet(e, 'GET', null, me('kit'))).d; ok(!JSON.stringify(m).includes(id) && !('callId' in m.meetings[0]), 'the meeting gives it away');
});
test('an old recording link stored on a meeting is never sent out', async () => { const e = env([{ ...full(), callId: 'secret-id' }]); ok(!JSON.stringify((await meet(e, 'GET')).d).includes('secret-id')); });
test('an action goes on the to-dos once, through an old id too', async () => {
  const e = env([full(), thin()]); await meet(e, 'GET');
  const id = (await call(e, 'POST', [], { title: 'x', meetingId: 'b', team: [] })).d.call.id;
  const act = (await call(e, 'PUT', [id], { notes: { summary: 'Hidden', actions: [{ id: 'n1', text: 'Quote it', owner: 'Sam Example', due: '2030-01-20' }] } })).d.call.notes.actions[0];
  const r = await call(e, 'POST', [id, 'tasks'], { actionIds: [act.id], meetingId: 'b' }); eq([r.s, r.d.call.meetingId, r.d.actions.length], [200, 'a', 2]);
  eq((await call(e, 'POST', [id, 'tasks'], { actionIds: [act.id], meetingId: 'b' })).s, 400);
  ok(!JSON.stringify((await meet(e, 'GET')).d).includes('Hidden'));
});

let bad = 0;
for (const [n, f] of T) { try { await f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message); } }
console.log(`${T.length - bad} of ${T.length} passed`); process.exit(bad ? 1 : 0);
