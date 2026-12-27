/* What North knows about the portal itself. Used twice: as part of what the
   model is told, and as the answer when there's no model to ask.
   Keep it true: change it when a screen changes. [words, answer, screen] */
export const GUIDE = [
  ['start next begin first priority what should i do work on today', 'Your own page has one thing at the top: what to do next. Press Start when you begin it, and everyone can see you’re on it.', 'me'],
  ['stuck blocked help waiting problem', 'On your page, press “I’m stuck” and say what you need. It shows next to your name for everyone, and Jack sees it on their list.', 'me'],
  ['add task work week plan planner', 'Press Add at the top, or the N key, and type it the way you’d say it, like “edit the cafe reel friday”. It goes on the Week. You can also click a day.', 'week'],
  ['finish done complete status mark review', 'Click the round mark on a piece of work to move it on: To do, In progress, Review, Done, Blocked. Finished on your page does the same.', 'week'],
  ['time zone hours abroad country clock late night', 'Set where you are and the hours you keep on Team now. Times in the portal show in your own time, with the original in brackets.', 'around'],
  ['who working online around available team colleague', 'Team now shows everyone’s local time, what they’re on, and the hours when people overlap.', 'around'],
  ['handover hand over leave note end of day pass on', 'On Team now, leave a handover for the next person. They see it on their page when they start.', 'around'],
  ['away holiday exam travel off leave', 'On the Week, open the ⋯ menu and choose Time away. Pick your dates and everyone can plan round them.', 'week'],
  ['job client shoot sheet call venue proposal review', 'Open Jobs and choose the client. The shoot sheet has the call time, place and shot list, and Review holds what the client said.', 'jobs'],
  ['meeting call minutes agenda invite todo to-do action assign', 'Meetings holds team meetings and client calls in one list: what’s booked, the notes and what’s left to do. On the meeting, tap a face to give a to-do to someone, and it shows on their own page straight away. Share to-dos gives you a private link for anyone who doesn’t use the portal.', 'meetings'],
  ['event events festival screening launch ticket going', 'Events is under More. Add what’s on, where it is and who’s going, and it shows on the Week next to the shoots and on each person’s page.', 'events'],
  ['money budget spend spending cost paid owed expense', 'Money shows what’s booked, paid and owed, and the budget under it. Press Add spending next to a part of the budget when you’ve paid for something.', 'money'],
  ['recording record transcript notes calls', 'Open the meeting or call in Meetings and press Add recording or notes. The transcript, notes and follow-up email then sit on the same page as the minutes. You only see the ones shared with you.', 'meetings'],
  ['kit gear camera lens borrow book equipment', 'Kit shows what’s booked out and who has it. Click a free day to book something.', 'gear'],
  ['lead leads pitch business prospect', 'Leads lists businesses worth contacting and where each one has got to: new, to contact, sent, replied. A lead moves into Jobs once they say yes to working together.', 'leads'],
  ['caption post reply email draft write chaser', 'Drafts writes captions, replies and chasers for you to check and change.', 'drafts'],
  ['footage music sound font tool free resource', 'Resources has free footage, sound, fonts and tools that are fine to use on client work.', 'resources'],
  ['logo colour brand type', 'Brand kit has the logo, colours and type.', 'kit'],
  ['passcode password sign in out forgot login device', 'Change your passcode at the bottom of your own page. If you’ve forgotten it, ask Jack for a new link.', 'me'],
  ['photo profile page goals portfolio', 'Your own page holds your photo, role, best work and goals. Press “Edit your page” to change it.', 'me'],
  ['tour show round tutorial again how does this work', 'I can show you round again. Press “Show me round” under this box.', '']
];
export const SCREENS = ['week', 'me', 'around', 'jobs', 'events', 'leads', 'meetings', 'gear', 'money', 'drafts', 'resources', 'kit'];

const STOP = new Set('a an the i im is it do does did to of in on for my me we you your how what where when can could should with and or this that there be am are not dont have has get'.split(' '));
export const words = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(w => w && !STOP.has(w));
/* The closest answer to a question, or null when nothing is close. */
export function lookUp(question) {
  const q = words(question);
  const same = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
  // A word that fits many answers ("work") counts for less than one that fits a single answer ("kit").
  const all = GUIDE.map(g => words(g[0])), weight = x => 1 / Math.max(1, all.filter(w => w.some(y => same(x, y))).length);
  let best = null, top = 0;
  all.forEach((w, i) => {
    const n = q.filter(x => w.some(y => same(x, y))).reduce((t, x) => t + weight(x), 0);
    if (n && n >= top) { top = n; best = GUIDE[i]; }
  });
  return best ? { text: best[1], go: best[2] } : null;
}
