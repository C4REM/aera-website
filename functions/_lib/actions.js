/* ==========================================================================
   AERA: TO-DOS FROM A MEETING
   A to-do lives in one place, the meeting's own list (`actions` in KV
   'meetings': { id, text, owner, due, done }). The meeting, the person's own
   page and their private /todo/ link all read and tick that one entry.

   Before Dec 2026 the lists were copied into each person's 'todo:<id>', so an
   older copy may still sit there. Once its to-do is changed, `absorb` takes the
   copies out, and keeps the tick if one of them had been ticked.
   ========================================================================== */
const low = s => String(s || '').trim().toLowerCase();
const first = s => low(s).split(/\s+/)[0];

export async function readJSON(kv, k, fallback) {
  try { return JSON.parse(await kv.get(k)) || fallback; } catch { return fallback; }
}

// The copies had the date written on the end: "Book the van (by 5 Jan)".
export const isCopy = (item, meetingId, text) => item.meetingId === meetingId
  && (low(item.text) === low(text) || low(item.text).startsWith(low(text) + ' (by '));
export const names = s => String(s || '').split(',').map(first).filter(Boolean);
export const isFor = (name, person) => !!first(person) && names(name).includes(first(person));

// Takes out every copy of these to-dos. Returns the ids of those their own person had ticked.
export async function absorb(kv, meetingId, actions) {
  const ticked = new Set();
  if (!actions.length) return ticked;
  for (const id of Object.keys(await readJSON(kv, 'todo:keys', {}))) {
    const doc = await readJSON(kv, 'todo:' + id, null);
    if (!doc || !Array.isArray(doc.items)) continue;
    const keep = doc.items.filter(i => {
      const a = actions.find(x => isCopy(i, meetingId, x.text));
      if (a && i.done && isFor(a.owner, doc.name)) ticked.add(a.id);
      return !a;
    });
    if (keep.length === doc.items.length) continue;
    doc.items = keep; doc.updated = new Date().toISOString();
    await kv.put('todo:' + id, JSON.stringify(doc));
  }
  return ticked;
}

/* Changes some of a meeting's to-dos and leaves the rest as they are, so two
   people working down the same list don't undo each other. `set` holds whole or
   partial to-dos by id (an unknown id is a new one), `remove` holds ids. */
export async function changeActions(kv, meeting, set, remove = []) {
  const list = meeting.actions || [], has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const touched = list.filter(a => remove.includes(a.id) || set.some(s => s.id === a.id));
  const ticked = await absorb(kv, meeting.id, touched);
  const next = list.filter(a => !remove.includes(a.id)).map(a => {
    const s = set.find(x => x.id === a.id);
    return s ? { ...a, done: a.done || ticked.has(a.id), ...s } : a;
  });
  for (const s of set) if (!list.some(a => a.id === s.id) && has(s, 'text')) next.push(s);
  return next;
}
