/* Ask Pathway — conversation UI (experimental). Loaded on first use of the Ask tab.
 * Renders messages, suggestions and action buttons, and runs requests through the actions app.js provides.
 * Nothing here calculates or invents route facts: replies come from ask.js builders fed with app snapshots.
 * Accessibility:
 *  - The log is an ordered list. Each message starts with a "You" / "Pathway" label that screen readers read; on
 *    screen, the sender is shown by the bubble (purple on the right for you, neutral with the Pathway mark on the left),
 *    so the label is visually hidden rather than repeated on every message.
 *  - A typed message keeps focus in the text field and the reply is announced once (or spoken, in Audio mode).
 *    A chosen suggestion or action moves focus to the reply instead, so nothing is announced twice.
 *  - Only the newest reply keeps its action buttons, so an old button can't act on a route that has since changed.
 *    The buttons sit inside the reply, under the question they answer, and are labelled by it.
 *  - New messages are scrolled into view only if the person was already at the end of the conversation; someone
 *    reading older messages gets a "Jump to the latest reply" button instead of being pulled away.
 */
(function (root) {
'use strict';
const Ask = root.PathwayAsk;
const $ = id => document.getElementById(id);
let act = null;
const conv = {awaiting: null, from: null, to: null, fromGPS: false, busy: false, started: false, misses: 0, lastBefore: null, pendingTo: null};

/* ------------------------------------------------------------ rendering */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const plain = reply => Ask.replyText(reply);
/* ------------------------------------------------------------ scrolling */
// The conversation scrolls inside the journey panel; the composer is sticky at its bottom.
const scroller = () => $('sheet-content');
const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
let lastId = 0;
/** The end of the conversation (the newest message) is in view above the composer, give or take a few lines, so a new
 *  message may scroll into view. Measured from the message, not the panel: suggestions sit between it and the composer. */
function atEnd() {
  const last = $('ask-log').lastElementChild; if (!last) return true;
  const r = last.getBoundingClientRect(), s = scroller().getBoundingClientRect();
  return r.bottom <= $('ask-form').getBoundingClientRect().top + 120 && r.bottom >= s.top;
}
/** Show a new message without hiding it behind the composer: the whole of it, with the message before it if both fit,
 *  or else its start. Never moves focus. */
function reveal(li) {
  const s = scroller(), view = s.getBoundingClientRect(), composer = $('ask-form').getBoundingClientRect().height;
  const room = s.clientHeight - composer - 12, prev = li.previousElementSibling;
  const top = el => el.getBoundingClientRect().top - view.top + s.scrollTop;
  const end = top(li) + li.offsetHeight;
  let target;
  if (prev && end - top(prev) <= room) target = end - room;      // the question and its answer together
  else if (li.offsetHeight <= room) target = end - room;          // the whole message
  else target = top(li) - 8;                                       // a long message: its start
  s.scrollTo({top: Math.max(0, Math.max(target, s.scrollTop)), behavior: motion()});
  $('ask-jump').hidden = true;
}
function postUser(text) {
  const li = el('li', 'msg msg-user'); li.append(el('p', 'who visually-hidden', 'You'), el('p', 'msg-text', text));
  $('ask-log').append(li); reveal(li); // you just sent it, so it's always shown
  conv.started = true; $('ask-restart').hidden = false;
}
const AVATAR = '<svg class="icon" aria-hidden="true" focusable="false"><use href="#i-route"/></svg>';
/** focus: move focus to the reply (after a button); otherwise announce it once and leave focus in the text field. */
function postPathway(reply, {focus = false, silent = false} = {}) {
  // Older replies keep their text but lose their controls, so nothing old can act on a route that has changed since.
  document.querySelectorAll('#ask-log .msg-actions').forEach(n => n.remove());
  retireCards($('ask-log'));
  const follow = atEnd(); // decided before the new message changes the scroll height
  const li = el('li', 'msg msg-pathway'); li.tabIndex = -1;
  const avatar = el('span', 'msg-avatar'); avatar.innerHTML = AVATAR;
  const body = el('div', 'msg-body');
  li.append(avatar, body);
  body.append(el('p', 'who visually-hidden', 'Pathway'));
  (reply.paras || []).forEach(t => body.append(el('p', 'msg-text', t)));
  if (reply.list && reply.list.length) { const l = el(reply.ordered ? 'ol' : 'ul', 'msg-list'); reply.list.forEach(t => l.append(el('li', '', reply.ordered ? t.replace(/^\d+\.\s*/, '') : t))); body.append(l); }
  if (reply.cards && reply.cards.length) { body.append(routeCards(reply.cards)); li.dataset.sig = act.snapshot().sig; }
  (reply.after || []).forEach(t => body.append(el('p', 'msg-text', t)));
  if (reply.note) body.append(el('p', 'msg-note small muted', reply.note));
  if (reply.question) body.append(el('p', 'msg-text msg-question', reply.question));
  // Main action first, then the rest, with Undo always last so it never sits above the choice being asked for.
  const all = reply.actions || [], rank = a => a.do === 'undo' ? 2 : a.primary === false ? 1 : 0;
  const actions = all.map((a, i) => [a, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(x => x[0]);
  if (actions.length) {
    const g = el('div', 'msg-actions'); g.setAttribute('role', 'group');
    // The buttons answer the question just above them: label the group with it, so it's read on entering the group.
    const q = [...body.querySelectorAll('.msg-text')].pop();
    if (q && /\?$/.test(q.textContent.trim()) && q.textContent.length <= 140) { q.id = 'ask-q' + (++lastId); g.setAttribute('aria-labelledby', q.id); }
    else g.setAttribute('aria-label', 'Options for this reply');
    actions.forEach((a, i) => { const b = el('button', 'btn' + (i === 0 && a.primary !== false ? ' primary' : ''), a.label); b.type = 'button';
      b.addEventListener('click', () => runAction(a)); g.append(b); });
    body.append(g);
  }
  $('ask-log').append(li);
  renderSuggestions();
  if (follow) reveal(li); else $('ask-jump').hidden = false; // reading older messages: don't pull them away
  if (silent) return li;
  if (focus) { li.focus({preventScroll: true}); if (act.voiceOn()) act.read(plain(reply)); }
  else act.say(plain(reply));
  return li;
}
/** The route options as compact cards: one button each, which selects that route (the same as tapping its card in the planner). */
function routeCards(cards) {
  const box = el('ul', 'msg-routes'); box.setAttribute('aria-label', 'Route options');
  cards.forEach(c => {
    const item = el('li'), b = el('button', 'route-pick'); b.type = 'button'; b.setAttribute('aria-pressed', String(!!c.selected)); b.dataset.index = c.index;
    const top = el('span', 'route-pick-top'); top.append(el('strong', '', c.label), el('span', 'route-pick-time', c.time));
    const meta = el('span', 'route-pick-meta', [c.dist].concat(c.tags, c.selected ? ['Selected'] : []).join(' · ')); meta.dataset.base = [c.dist].concat(c.tags).join(' · ');
    b.append(top, meta, el('span', 'route-pick-facts', c.facts.join(' · ')));
    b.addEventListener('click', () => runAction({do: 'select', arg: c.index}));
    item.append(b); box.append(item);
  });
  return box;
}
/** Static copies of route buttons: they keep their text but can no longer select anything. */
function retireCards(scope) {
  scope.querySelectorAll('button.route-pick').forEach(b => { const d = el('div', 'route-pick is-static'); d.append(...b.childNodes); b.replaceWith(d); });
}
/**
 * The planner changed its routes or selection (a different exit, a recalculation, a route chosen on the map).
 * Route options shown in the conversation must not disagree with the planner: if the routes themselves changed, the
 * old options stop being buttons and say they're out of date; if only the selection changed, "Selected" follows it.
 */
function routesChanged(e) {
  const li = [...document.querySelectorAll('#ask-log .msg-pathway[data-sig]')].pop();
  if (!li || !li.querySelector('button.route-pick')) return;
  const {sig, selected} = e.detail;
  if (li.dataset.sig !== sig) {
    retireCards(li);
    if (conv.busy) return; // Ask itself is recalculating: its next reply shows the new options
    if (!li.querySelector('.msg-stale')) li.querySelector('.msg-routes').after(el('p', 'msg-note msg-stale small', 'The routes have changed in the planner since these options. Ask again to see the current ones.'));
    return;
  }
  li.querySelectorAll('button.route-pick').forEach(b => {
    const on = Number(b.dataset.index) === selected, meta = b.querySelector('.route-pick-meta');
    b.setAttribute('aria-pressed', String(on)); meta.textContent = meta.dataset.base + (on ? (meta.dataset.base ? ' · ' : '') + 'Selected' : '');
  });
}
function merge(...replies) {
  return replies.filter(Boolean).reduce((m, r) => ({paras: m.paras.concat(r.paras || []), list: (m.list || []).concat(r.list || []), ordered: r.ordered || m.ordered, cards: r.cards || m.cards,
    after: (m.after || []).concat(r.after || []), note: [m.note, r.note].filter(Boolean).join(' '), question: r.question || m.question, actions: m.actions.concat(r.actions || [])}), {paras: [], actions: [], note: ''});
}
const alsoActions = q => ({actions: (q.also || []).map(a => ({do: 'ask', label: a.label, primary: false}))});
function renderSuggestions() {
  const box = $('ask-suggest'); box.innerHTML = '';
  // Leave out anything the newest reply already offers as a button, so the same choice isn't shown twice.
  const shown = new Set([...document.querySelectorAll('#ask-log .msg-actions button')].map(b => b.textContent.trim()));
  Ask.suggestions(act.snapshot()).filter(t => !shown.has(t)).forEach(t => { const b = el('button', 'chip-sm', t); b.type = 'button'; b.addEventListener('click', () => send(t, {focus: true})); box.append(b); });
}
function busy(text) {
  conv.busy = !!text; $('ask-status').textContent = text || ''; $('ask-log').setAttribute('aria-busy', String(!!text));
  $('ask-send').disabled = !!text;
}
async function working(text, fn) { busy(text); try { return await fn(); } finally { busy(''); } }

/* ------------------------------------------------------------ requests */
async function send(text, {focus = false} = {}) {
  text = String(text || '').trim();
  if (!text) { $('ask-input').focus(); return; }
  if (conv.busy) { $('ask-status').textContent = 'Still working on your last request. One moment…'; return; }
  postUser(text);
  const snap = act.snapshot(), hasRoute = snap.routes.length > 0 && !snap.routes[0].illustrative;
  const q = Ask.parse(text, {awaiting: conv.awaiting, hasRoute});
  try { await handle(q, snap, focus); }
  catch (e) { postPathway({paras: ['Something went wrong while I was working on that: ' + (e && e.message || 'unknown error') + '. The planner still works.'], actions: [{do: 'overview', label: 'Open the planner'}]}, {focus}); }
}
async function handle(q, snap, focus) {
  const out = (reply, opts = {}) => postPathway(reply, {focus, ...opts});
  conv.misses = ['unknown', 'outside'].includes(q.intent) ? conv.misses + 1 : 0;
  switch (q.intent) {
    case 'empty': return;
    case 'plan': return plan(q, focus);
    case 'prefs': return out(merge(await applyPrefs(q.prefs, true, q.permanent), alsoActions(q)));
    case 'needs': return out(Ask.needsReply(q.notes));
    case 'compare': {
      const pre = q.prefs.length ? await applyPrefs(q.prefs, false, q.permanent) : null, s = act.snapshot();
      if (!s.routes.length) { conv.awaiting = 'end'; return out(merge(pre, {paras: ['Where are you starting from, and where are you going? For example “Orchard MRT to Paragon”.']})); }
      return out(merge(pre, Ask.compareReply(s)));
    }
    case 'avoid': return out(Ask.avoidReply(snap, q.kinds));
    case 'unverified': return out(Ask.unverifiedReply(snap));
    case 'live': return out(merge(Ask.liveReply(q.topic, snap), alsoActions(q)));
    case 'fact': return out(Ask.factReply(q.topic, snap));
    case 'preview': return out(Ask.previewReply(snap));
    case 'distance': return out(Ask.distanceReply(snap));
    case 'routeend': return out(Ask.routeEndReply(snap));
    case 'exitwhich': return out(Ask.exitWhichReply(snap));
    case 'arrived': return out(Ask.arrivedReply(snap));
    case 'clarify': return out(Ask.clarifyReply(q, snap));
    case 'outside': return out(Ask.outsideReply(q.what, snap, conv.misses - 1));
    case 'term': return out(Ask.termReply(q.term));
    case 'undo': if (!conv.lastBefore) return out({paras: ['There’s no settings change to undo. To change the route, tell me what you need, or use the planner.']});
      { const before = conv.lastBefore; conv.lastBefore = null; return undoTo(before, focus); }
    case 'simpler': {
      const was = !!snap.prefs.simple; if (!was) act.setSimple(true);
      const lead = {paras: [was ? 'Simpler instructions are already on.' : 'I’ve turned on simpler instructions. This changes how directions are written, not the route. It also applies in the planner and Audio mode.'],
        actions: was ? [] : [{do: 'simpleoff', label: 'Turn simpler instructions off', primary: false}]};
      const s = act.snapshot();
      return out(s.routes.length && !s.routes[0].illustrative ? merge(lead, Ask.directionsReply(s, true)) : merge(lead, {paras: ['Plan a route and its directions will use short steps.']}));
    }
    case 'directions': return out(Ask.directionsReply(snap, !!snap.prefs.simple));
    case 'overview': out({paras: ['Showing the route options in the planner. The Ask tab keeps this conversation.']}, {silent: true}); return act.overview();
    case 'exits': if (act.exits()) return out({paras: ['Showing the station exits in the planner. Exit locations are official LTA data; lift access at exits isn’t.']}, {silent: true});
      return out({paras: ['Station exits appear when your start or destination is an MRT station. Try “Orchard MRT to Paragon”.']});
    case 'swap':
      if (!snap.start || !snap.end) return out({paras: ['Choose a start and a destination first, then I can swap them.']});
      act.swap(); return findRoutes(focus, 'Swapped. Now from ' + act.snapshot().start.name + ' to ' + act.snapshot().end.name + '.');
    case 'guidance':
      if (!snap.routes.length || snap.routes[0].illustrative) return out({paras: ['Plan a route first. Then you can start guidance from the planner.']});
      return out({kind: 'unsafe', paras: ['I can’t start guidance from here. Guidance uses approximate GPS and can’t see crossings, obstacles or entrances, so you start it yourself in the planner when you’re ready.'], actions: [{do: 'guidance', label: 'Open journey guidance'}]});
    case 'where': return out({paras: ['To tell you roughly where you are, Pathway needs your GPS position once. It looks up a nearby place name with Photon (OpenStreetMap) and doesn’t store your position.'], actions: [{do: 'where', label: 'Find my location'}]});
    case 'restart': return restart(focus);
    case 'help': return out(Ask.helpReply(snap));
    case 'greeting': return out({paras: ['Hello. Tell me where you’re going, or ask about the route you’ve planned.'], actions: [{do: 'ask', label: 'What can you do?', primary: false}]});
    case 'thanks': return out({paras: ['You’re welcome.']});
    default: return out(Ask.unknownReply(snap, conv.misses - 1));
  }
}

async function applyPrefs(prefs, standalone, permanent = false, {defer = false} = {}) {
  // A need with its own settings (e.g. a pram) carries them; presets (wheelchair, mobility) are defined by the planner.
  const changes = prefs.map(c => c.need && c.on !== false && Ask.NEEDS[c.need] && Ask.NEEDS[c.need].keys ? {...c, keys: Ask.NEEDS[c.need].keys} : c);
  const res = act.apply(changes, {permanent}), reply = Ask.prefsReply(res, act.snapshot(), {brief: !standalone});
  if (res.on.length || res.off.length) conv.lastBefore = res.before;
  // With a new journey in the same message, the routes are found once, for that journey, not first for the old one.
  if (res.replan && defer) { conv.replan = true; return reply; }
  if (res.replan) { await working('Recalculating routes with your settings…', () => act.plan()); return merge(reply, Ask.routesReply(act.snapshot(), {lead: 'Updated routes:'})); }
  const s = act.snapshot();
  if (standalone && (res.on.length || res.off.length) && s.routes.length > 1) reply.paras.push('Suggested route now: ' + s.routes[s.recommended].label.toLowerCase() + '.');
  if (standalone && !s.routes.length) { reply.paras.push('Where are you going? For example “Orchard MRT to Paragon”.'); conv.awaiting = 'end'; }
  return reply;
}

/* Plan: resolve the places, ask which one when a name is ambiguous, confirm before replacing a route, then find routes. */
async function plan(q, focus) {
  if (Ask.PLACE_WORDS.test(q.to) || Ask.PLACE_WORDS.test(q.from)) return postPathway(Ask.clarifyReply({about: 'saved'}, act.snapshot()), {focus});
  const lead = q.prefs.length ? await applyPrefs(q.prefs, false, q.permanent, {defer: !!(q.to || q.from || q.fromGPS)}) : null;
  // A destination typed in the same message as an unclear start ("Raffles to Paragon") waits until the start is chosen.
  if (!q.to && conv.pendingTo) q = {...q, to: conv.pendingTo};
  conv.pendingTo = null;
  if (q.fromGPS) { conv.fromGPS = true; conv.from = null; }
  for (const which of ['from', 'to']) {
    if (!q[which]) continue;
    const found = await working('Searching for “' + q[which] + '”…', () => act.search(q[which]));
    const pick = Ask.pickPlace(q[which], found.results);
    if (pick.choice) { conv[which] = pick.choice; if (which === 'from') conv.fromGPS = false; continue; }
    if (which === 'from' && q.to) conv.pendingTo = q.to;
    if (pick.options.length) {
      return postPathway(merge(lead, {paras: ['Which ' + (which === 'from' ? 'starting point' : 'destination') + ' did you mean by “' + q[which] + '”?'],
        actions: pick.options.map(r => ({do: 'place', arg: {which, r, focus}, label: r.name + (r.address ? ', ' + r.address : '') + (r.approximate ? ' (approximate)' : ''), primary: false}))
          .concat([{do: 'retype', arg: which, label: 'None of these', primary: false}])}), {focus});
    }
    conv.awaiting = which === 'from' ? 'start' : 'end';
    return postPathway(merge(lead, {paras: [found.status === 'unavailable' ? found.message : 'I couldn’t find “' + q[which] + '”. Try a building name, a street or a six-digit postal code.'],
      actions: [{do: 'overview', label: 'Use the planner search', primary: false}]}), {focus});
  }
  return next(lead, focus);
}
async function next(lead, focus) {
  const s = act.snapshot();
  const start = conv.from || (conv.fromGPS ? null : s.start), end = conv.to || s.end;
  if (!end) { conv.awaiting = 'end'; return postPathway(merge(lead, {paras: ['Where are you going?']}), {focus}); }
  if (!start && !conv.fromGPS) {
    conv.awaiting = 'start';
    return postPathway(merge(lead, {paras: ['Going to ' + end.name + '. Where are you starting from? Type a place, or use your current location.'], actions: [{do: 'gps', label: 'Use my current location'}]}), {focus});
  }
  const hasRoute = s.routes.length && !s.routes[0].illustrative;
  const changes = (conv.from && (!s.start || conv.from.name !== s.start.name)) || conv.fromGPS || (conv.to && (!s.end || conv.to.name !== s.end.name));
  if (hasRoute && changes) {
    // One decision: replace or keep. Anything else from the same message (Save, Undo) waits for the next reply.
    const sameStart = !conv.fromGPS && (!conv.from || conv.from.name === s.start.name);
    const from = conv.fromGPS ? 'your location' : (conv.from || s.start).name, to = (conv.to || s.end).name;
    conv.held = lead ? {actions: lead.actions || [], note: lead.note || ''} : null;
    return postPathway({paras: (lead ? lead.paras : []).concat([sameStart ? 'You already have a route to ' + s.end.name + '.' : 'You already have a route from ' + s.start.name + ' to ' + s.end.name + '.']),
      question: sameStart ? 'Replace it with a route to ' + to + '?' : 'Replace it with a route from ' + from + ' to ' + to + '?',
      actions: [{do: 'confirm', label: 'Replace route'}, {do: 'keep', label: 'Keep current route', primary: false}]}, {focus});
  }
  return confirmJourney(lead, focus);
}
/** Both places are known and nothing would be replaced: set them in the planner and find routes straight away. */
async function confirmJourney(lead, focus) {
  if (conv.fromGPS) return postPathway(merge(lead, {paras: ['To start from where you are, Pathway needs your GPS position. It’s used on this device and not stored.'],
    actions: [{do: 'gps', label: 'Use my current location'}]}), {focus});
  if (conv.from) act.setPlace('start', conv.from);
  if (conv.to) act.setPlace('end', conv.to);
  conv.from = conv.to = null; conv.awaiting = null;
  const s = act.snapshot();
  if (!s.start || !s.end) return postPathway({paras: ['That place is outside Singapore, so Pathway can’t plan a route to it.']}, {focus});
  return findRoutes(focus, null, lead);
}
async function findRoutes(focus, leadText, lead) {
  conv.replan = false;
  await working('Finding routes. This can take a few seconds…', () => act.plan());
  postPathway(merge(lead, leadText ? {paras: [leadText]} : null, Ask.routesReply(act.snapshot())), {focus});
}

/* ------------------------------------------------------------ actions from reply buttons */
async function undoTo(before, focus) {
  const r = act.restore(before); if (r.replan) await working('Recalculating routes…', () => act.plan());
  return postPathway(merge({paras: ['Settings restored to how they were.']}, r.replan ? Ask.routesReply(act.snapshot()) : null), {focus});
}
async function runAction(a) {
  if (conv.busy) { $('ask-status').textContent = 'Still working on your last request. One moment…'; return; }
  const focus = true, s = act.snapshot();
  switch (a.do) {
    case 'ask': return send(a.label, {focus});
    case 'compare': return findRoutes(focus);
    case 'overview': postPathway({paras: ['Showing the route options in the planner.']}, {silent: true}); return act.overview();
    case 'select': { act.select(a.arg); const n = act.snapshot(); return postPathway(Ask.routesReply(n, {lead: 'Selected the ' + n.routes[n.selected].label.toLowerCase() + '. The map and planner show it too.'}), {focus}); }
    case 'avoid': {
      // Remember which route the person was on and how many of that feature it had, to report honestly what changed.
      const was = s.routes[s.selected], kind = was && was.steps[a.arg] && was.steps[a.arg].kind;
      const countOf = r => r.steps.filter(x => x.kind === kind).length, before = was ? countOf(was) : 0;
      const ok = await working('Looking for a route that avoids that point…', () => act.avoid(a.arg));
      if (!ok) return postPathway({paras: ['That point is no longer on the selected route. Ask again and I’ll list what’s on it now.']}, {focus});
      let n = act.snapshot();
      if (!n.routes.length || n.routes[0].illustrative) return postPathway({paras: ['I couldn’t find a walking route that avoids that point. The routing service may not know another way, or it didn’t respond.'],
        actions: [{do: 'clearavoid', label: 'Stop avoiding it'}]}, {focus});
      const same = n.routes.findIndex(r => r.profile === was.profile);
      if (same >= 0 && same !== n.selected) { act.select(same); n = act.snapshot(); }
      const now = n.routes[n.selected], after = countOf(now), word = Ask.kindWord(kind, after), label = now.label.toLowerCase();
      const lead = after < before ? 'The new ' + label + ' has ' + (after ? after + ' ' + word : 'no ' + Ask.kindWord(kind, 2)) + ' in its directions, ' + (before - after) + ' fewer than before.'
        : 'The new ' + label + ' still has ' + after + ' ' + word + ' in its directions. The router may have used a different one, or found no other way round.';
      return postPathway(merge({paras: [lead, 'Pathway can’t confirm the new route is accessible.']}, Ask.routesReply(n), {actions: [{do: 'clearavoid', label: 'Stop avoiding it', primary: false}]}), {focus});
    }
    case 'clearavoid': await working('Recalculating without that change…', () => act.clearAvoid()); return postPathway(Ask.routesReply(act.snapshot()), {focus});
    case 'avoidmenu': return postPathway(Ask.avoidReply(s, [a.arg]), {focus});
    case 'cancel': return postPathway({paras: ['Okay, keeping the current route.']}, {focus});
    case 'keep': { conv.from = conv.to = conv.pendingTo = null; conv.fromGPS = false; conv.awaiting = null; const held = conv.held; conv.held = null;
      if (conv.replan) { conv.replan = false; await working('Recalculating routes with your preferences…', () => act.plan());
        return postPathway(merge(Ask.routesReply(act.snapshot(), {lead: 'Okay, keeping your current route. Recalculated with your preferences:'}), held), {focus}); }
      return postPathway(merge({paras: ['Okay, keeping your current route.']}, held), {focus}); }
    case 'confirm': // the person confirmed replacing their route: go straight to finding routes
      { const held = conv.held; conv.held = null;
        if (conv.fromGPS) return confirmJourney(held, focus);
        if (conv.from) act.setPlace('start', conv.from); if (conv.to) act.setPlace('end', conv.to);
        conv.from = conv.to = null; conv.awaiting = null;
        return findRoutes(focus, null, held); }
    case 'pref': return postPathway(await applyPrefs([{key: a.arg}], true), {focus});
    case 'undo': conv.lastBefore = null; return undoTo(a.arg, focus);
    case 'keepprefs': { const keys = act.keepPrefs(); conv.lastBefore = null;
      return postPathway({paras: [keys.length ? 'Saved. Pathway will use these preferences for future journeys on this device. You can change them under “Your preferences” in the planner.' : 'There’s nothing new to save: your saved preferences already match.']}, {focus}); }
    case 'usesaved': { const r = act.useSaved(); conv.lastBefore = null; if (r.replan) await working('Recalculating routes…', () => act.plan());
      return postPathway(merge({paras: [r.keys.length ? 'Back to your saved preferences. This journey’s changes are dropped.' : 'You’re already using your saved preferences.']}, r.replan ? Ask.routesReply(act.snapshot(), {lead: 'Updated routes:'}) : {}), {focus}); }
    case 'simpleoff': act.setSimple(false); return postPathway({paras: ['Simpler instructions are off.']}, {focus});
    case 'steps': postPathway({paras: ['Showing all steps in the planner.']}, {silent: true}); return act.steps();
    case 'read': { const d = Ask.directionsReply(s, !!s.prefs.simple); act.read([].concat(d.paras, d.list || []).join(' ')); return; }
    case 'guidance': postPathway({paras: ['Opening journey guidance in the planner. Start it when you’re ready.']}, {silent: true}); return act.guidance();
    case 'place': conv[a.arg.which] = a.arg.r; if (a.arg.which === 'from') conv.fromGPS = false;
      return conv.pendingTo ? plan({prefs: [], from: '', to: ''}, focus) : next(null, focus);
    case 'retype': conv.awaiting = a.arg === 'from' ? 'start' : 'end'; postPathway({paras: ['Please type the ' + (a.arg === 'from' ? 'starting point' : 'destination') + ' again with more detail, such as the street or postal code.']}, {focus: false});
      return $('ask-input').focus();
    case 'gps': {
      const r = await working('Finding your location…', () => act.useLocation());
      if (!r.ok) return postPathway({paras: [r.text], actions: [{do: 'gps', label: 'Try again'}]}, {focus});
      conv.fromGPS = false; conv.from = null;
      return next({paras: [r.text]}, focus);
    }
    case 'where': { const r = await working('Finding your location…', () => act.whereAmI()); return postPathway({paras: [r.text]}, {focus}); }
    case 'audiomode': act.audioMode(); return postPathway({paras: ['Audio mode is on. The conversation stays here; the planner is now one readable column with large controls.']}, {focus});
    case 'preview': postPathway({paras: ['Showing “Before you go” in the planner.']}, {silent: true}); return act.preview();
    case 'arrival': postPathway({paras: ['Showing the arrival details in the planner.']}, {silent: true}); return act.arrival();
    case 'exits': if (act.exits()) return postPathway({paras: ['Showing the station exits in the planner.']}, {silent: true}); return postPathway({paras: ['Station exits appear when your start or destination is an MRT station.']}, {focus});
    case 'clearjourney': act.clearJourney(); return postPathway({paras: ['Journey cleared. Where would you like to go?']}, {focus});
  }
}

function restart(focus) {
  $('ask-log').innerHTML = ''; Object.assign(conv, {awaiting: null, from: null, to: null, fromGPS: false, started: false, misses: 0, lastBefore: null, pendingTo: null, held: null, replan: false}); $('ask-restart').hidden = true;
  const s = act.snapshot();
  postPathway({paras: ['New conversation started.' + (s.start || s.end ? ' Your journey in the planner is unchanged.' : '')],
    actions: s.start || s.end ? [{do: 'clearjourney', label: 'Clear the journey too', primary: false}] : []}, {focus});
}
function welcome() {
  const s = act.snapshot();
  const route = s.routes.length && !s.routes[0].illustrative;
  postPathway({paras: [route ? 'You have a route from ' + s.start.name + ' to ' + s.end.name + '. Ask me about it, or tell me about a new journey.'
    : 'Where are you going? You can add what you need in the same message, for example “Orchard MRT to Paragon, I can’t walk far”.']}, {silent: true});
}

function mount(actions) {
  act = actions;
  const input = $('ask-input');
  $('ask-form').addEventListener('submit', e => { e.preventDefault(); const t = input.value; input.value = ''; send(t); });
  $('ask-restart').addEventListener('click', () => restart(true));
  $('ask-jump').addEventListener('click', () => { const li = [...document.querySelectorAll('#ask-log .msg-pathway')].pop(); if (li) { reveal(li); li.focus({preventScroll: true}); } });
  scroller().addEventListener('scroll', () => { if (!$('ask-jump').hidden && atEnd()) $('ask-jump').hidden = true; }, {passive: true});
  keyboardInset();
  document.addEventListener('pathway:routes', routesChanged);
  // On phones, give the conversation room while typing (the on-screen keyboard takes the lower half of the screen).
  input.addEventListener('focus', () => { if (act.isPhone()) act.setSheet('full'); });
  welcome();
}
/* The on-screen keyboard: phone browsers overlay it on the page rather than resizing the layout, which can leave the
 * composer underneath it. The visual viewport says how much is covered; the composer is lifted by that amount. */
function keyboardInset() {
  const vv = root.visualViewport; if (!vv) return;
  const update = () => {
    const covered = Math.max(0, root.innerHeight - vv.height - vv.offsetTop);
    // Below ~80 px it's browser chrome (address bar), not a keyboard.
    document.documentElement.style.setProperty('--kb', (covered > 80 ? covered : 0) + 'px');
    if (covered > 80 && document.activeElement === $('ask-input')) { const last = $('ask-log').lastElementChild; if (last && atEnd()) reveal(last); }
  };
  vv.addEventListener('resize', update); vv.addEventListener('scroll', update); update();
}
root.PathwayAskUI = {mount};
})(window);
