/* Ask Pathway — conversation UI (experimental). Loaded on first use of the Ask tab.
 * Renders messages, suggestions and action buttons, and runs requests through the actions app.js provides.
 * Nothing here calculates or invents route facts: replies come from ask.js builders fed with app snapshots.
 * Accessibility:
 *  - The log is an ordered list; each message starts with a visible "You" / "Pathway" label.
 *  - A typed message keeps focus in the text field and the reply is announced once (or spoken, in Audio mode).
 *    A chosen suggestion or action moves focus to the reply instead, so nothing is announced twice.
 *  - Only the newest reply keeps its action buttons, so an old button can't act on a route that has since changed.
 */
(function (root) {
'use strict';
const Ask = root.PathwayAsk;
const $ = id => document.getElementById(id);
let act = null;
const conv = {awaiting: null, from: null, to: null, fromGPS: false, busy: false, started: false};

/* ------------------------------------------------------------ rendering */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function plain(reply) { return [].concat(reply.paras || [], reply.list || []).join(' '); }
// Bring the start of a new message into view (the sticky composer would cover the end of a long one at 'nearest').
function scrollTo(node) { node.scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); }
function postUser(text) {
  const li = el('li', 'msg msg-user'); li.append(el('p', 'who', 'You'), el('p', 'msg-text', text));
  $('ask-log').append(li); scrollTo(li);
  conv.started = true; $('ask-restart').hidden = false;
}
/** focus: move focus to the reply (after a button); otherwise announce it once and leave focus in the text field. */
function postPathway(reply, {focus = false, silent = false} = {}) {
  document.querySelectorAll('#ask-log .msg-actions').forEach(n => n.remove());
  const li = el('li', 'msg msg-pathway'); li.tabIndex = -1;
  li.append(el('p', 'who', 'Pathway'));
  (reply.paras || []).forEach(t => li.append(el('p', 'msg-text', t)));
  if (reply.list && reply.list.length) { const l = el(reply.ordered ? 'ol' : 'ul', 'msg-list'); reply.list.forEach(t => l.append(el('li', '', reply.ordered ? t.replace(/^\d+\.\s*/, '') : t))); li.append(l); }
  if (reply.note) li.append(el('p', 'msg-note small muted', reply.note));
  if (reply.actions && reply.actions.length) {
    const g = el('div', 'msg-actions'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Options for this reply');
    reply.actions.forEach((a, i) => { const b = el('button', 'btn' + (i === 0 && a.primary !== false ? ' primary' : ''), a.label); b.type = 'button';
      b.addEventListener('click', () => runAction(a)); g.append(b); });
    li.append(g);
  }
  $('ask-log').append(li); scrollTo(li);
  renderSuggestions();
  if (silent) return li;
  if (focus) { li.focus({preventScroll: true}); if (act.voiceOn()) act.read(plain(reply)); }
  else act.say(plain(reply));
  return li;
}
function merge(...replies) {
  return replies.filter(Boolean).reduce((m, r) => ({paras: m.paras.concat(r.paras || []), list: r.list || m.list, ordered: r.ordered || m.ordered,
    note: [m.note, r.note].filter(Boolean).join(' '), actions: m.actions.concat(r.actions || [])}), {paras: [], actions: [], note: ''});
}
function renderSuggestions() {
  const box = $('ask-suggest'); box.innerHTML = '';
  Ask.suggestions(act.snapshot()).forEach(t => { const b = el('button', 'chip-sm', t); b.type = 'button'; b.addEventListener('click', () => send(t, {focus: true})); box.append(b); });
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
  switch (q.intent) {
    case 'empty': return;
    case 'plan': return plan(q, focus);
    case 'prefs': return out(await applyPrefs(q.prefs, true));
    case 'compare': {
      const pre = q.prefs.length ? await applyPrefs(q.prefs, false) : null, s = act.snapshot();
      if (!s.routes.length) { conv.awaiting = 'end'; return out(merge(pre, {paras: ['Where are you starting from, and where are you going? For example “Orchard MRT to Paragon”.']})); }
      return out(merge(pre, Ask.compareReply(s)));
    }
    case 'avoid': return out(Ask.avoidReply(snap, q.kinds));
    case 'unverified': return out(Ask.unverifiedReply(snap));
    case 'live': return out(Ask.liveReply(q.topic, snap));
    case 'term': return out(Ask.termReply(q.term));
    case 'simpler': {
      const was = !!snap.prefs.simple; if (!was) act.setSimple(true);
      const lead = {paras: [was ? 'Simpler instructions are already on.' : 'I’ve turned on simpler instructions. They also apply in the planner and in Audio mode.'],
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
      act.swap(); return out({paras: ['Swapped. Now from ' + act.snapshot().start.name + ' to ' + act.snapshot().end.name + '.'], actions: [{do: 'compare', label: 'Find routes'}]});
    case 'guidance':
      if (!snap.routes.length || snap.routes[0].illustrative) return out({paras: ['Plan a route first. Then you can start guidance from the planner.']});
      return out({paras: ['I can’t start guidance from here. Guidance uses approximate GPS and can’t see crossings, obstacles or entrances, so it’s started from the planner when you’re ready.'], actions: [{do: 'guidance', label: 'Open journey guidance'}]});
    case 'where': return out({paras: ['To tell you roughly where you are, Pathway needs your GPS position once. It looks up a nearby place name with Photon (OpenStreetMap) and doesn’t store your position.'], actions: [{do: 'where', label: 'Find my location'}]});
    case 'restart': return restart(focus);
    case 'help': return out(Ask.helpReply(snap));
    case 'greeting': return out({paras: ['Hello. Tell me where you’re going, or ask about the route you’ve planned.'], actions: [{do: 'ask', label: 'What can you do?', primary: false}]});
    case 'thanks': return out({paras: ['You’re welcome.']});
    default: return out(Ask.unknownReply(snap));
  }
}

const NEEDS = {wheelchair: 'wheelchair user'};
const describe = keys => keys.map(k => act.snapshot().prefLabels[k] || k).join(', ');
async function applyPrefs(prefs, standalone) {
  const res = act.apply(prefs), need = res.needs.length ? 'Noted: ' + res.needs.map(n => NEEDS[n] || n).join(', ') + '. ' : '';
  if (!res.on.length) return {paras: [need + (need ? 'The related route settings were already on.' : 'Those settings are already on.')]};
  const reply = {paras: [need + 'Turned on: ' + describe(res.on) + '. These change which route Pathway suggests; they don’t make a route verified.'],
    actions: [{do: 'undo', arg: res.before, label: 'Undo', primary: false}]};
  if (res.replan) { await working('Recalculating routes with your settings…', () => act.plan()); return merge(reply, Ask.routesReply(act.snapshot())); }
  const s = act.snapshot();
  if (standalone && s.routes.length > 1) reply.paras.push('Suggested route now: ' + s.routes[s.recommended].label.toLowerCase() + '.');
  if (standalone && !s.routes.length) { reply.paras.push('Where are you going? For example “Orchard MRT to Paragon”.'); conv.awaiting = 'end'; }
  return reply;
}

/* Plan: resolve the places, confirm before replacing a route, then offer to find routes. */
async function plan(q, focus) {
  const lead = q.prefs.length ? await applyPrefs(q.prefs, false) : null;
  if (q.fromGPS) { conv.fromGPS = true; conv.from = null; }
  for (const which of ['from', 'to']) {
    if (!q[which]) continue;
    const found = await working('Searching for “' + q[which] + '”…', () => act.search(q[which]));
    const pick = Ask.pickPlace(q[which], found.results);
    if (pick.choice) { conv[which] = pick.choice; if (which === 'from') conv.fromGPS = false; continue; }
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
  if (hasRoute && changes) return postPathway(merge(lead, {paras: ['This will replace your current route from ' + s.start.name + ' to ' + s.end.name + '.'],
    actions: [{do: 'confirm', label: 'Replace it'}, {do: 'keep', label: 'Keep current route', primary: false}]}), {focus});
  return confirmJourney(lead, focus);
}
function confirmJourney(lead, focus) {
  if (conv.fromGPS) return postPathway(merge(lead, {paras: ['To start from where you are, Pathway needs your GPS position. It’s used on this device and not stored.'],
    actions: [{do: 'gps', label: 'Use my current location'}]}), {focus});
  if (conv.from) act.setPlace('start', conv.from);
  if (conv.to) act.setPlace('end', conv.to);
  conv.from = conv.to = null; conv.awaiting = null;
  const s = act.snapshot();
  if (!s.start || !s.end) return postPathway({paras: ['That place is outside Singapore, so Pathway can’t plan a route to it.']}, {focus});
  const station = s.start.station || s.end.station;
  const p = s.prefs, physical = p.stepfree || p.avoidstairs;
  return postPathway(merge(lead, {paras: ['I can help you compare routes from ' + s.start.name + ' to ' + s.end.name + '. ' +
    (physical ? 'I’ll look for recorded stairs' + (station ? ' and the station’s exits' : '') + ', but I can’t verify that every entrance, lift or crossing is accessible.'
      : 'I’ll show what map data records about stairs, lifts and crossings. None of it is verified on site.')],
    actions: [{do: 'compare', label: 'Find and compare routes'}, {do: 'ask', label: 'I use a wheelchair', primary: false, hide: !!p.stepfree}].filter(a => !a.hide)}), {focus});
}
async function findRoutes(focus) {
  await working('Finding routes. This can take a few seconds…', () => act.plan());
  postPathway(Ask.routesReply(act.snapshot()), {focus});
}

/* ------------------------------------------------------------ actions from reply buttons */
async function runAction(a) {
  if (conv.busy) { $('ask-status').textContent = 'Still working on your last request. One moment…'; return; }
  const focus = true, s = act.snapshot();
  switch (a.do) {
    case 'ask': return send(a.label, {focus});
    case 'compare': return findRoutes(focus);
    case 'overview': postPathway({paras: ['Showing the route options in the planner.']}, {silent: true}); return act.overview();
    case 'select': act.select(a.arg); return postPathway(Ask.routesReply(act.snapshot()), {focus});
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
    case 'keep': conv.from = conv.to = null; conv.fromGPS = false; conv.awaiting = null; return postPathway({paras: ['Okay, keeping your current route.']}, {focus});
    case 'confirm': // the person confirmed replacing their route: go straight to finding routes
      if (conv.fromGPS) return confirmJourney(null, focus);
      if (conv.from) act.setPlace('start', conv.from); if (conv.to) act.setPlace('end', conv.to);
      conv.from = conv.to = null; conv.awaiting = null;
      return findRoutes(focus);
    case 'pref': return postPathway(await applyPrefs([{key: a.arg}], true), {focus});
    case 'undo': { const r = act.restore(a.arg); if (r.replan) await working('Recalculating routes…', () => act.plan());
      return postPathway(merge({paras: ['Settings restored.']}, r.replan ? Ask.routesReply(act.snapshot()) : null), {focus}); }
    case 'simpleoff': act.setSimple(false); return postPathway({paras: ['Simpler instructions are off.']}, {focus});
    case 'steps': postPathway({paras: ['Showing all steps in the planner.']}, {silent: true}); return act.steps();
    case 'read': { const d = Ask.directionsReply(s, !!s.prefs.simple); act.read([].concat(d.paras, d.list || []).join(' ')); return; }
    case 'guidance': postPathway({paras: ['Opening journey guidance in the planner. Start it when you’re ready.']}, {silent: true}); return act.guidance();
    case 'place': conv[a.arg.which] = a.arg.r; if (a.arg.which === 'from') conv.fromGPS = false; return next(null, focus);
    case 'retype': conv.awaiting = a.arg === 'from' ? 'start' : 'end'; postPathway({paras: ['Please type the ' + (a.arg === 'from' ? 'starting point' : 'destination') + ' again with more detail, such as the street or postal code.']}, {focus: false});
      return $('ask-input').focus();
    case 'gps': {
      const r = await working('Finding your location…', () => act.useLocation());
      if (!r.ok) return postPathway({paras: [r.text], actions: [{do: 'gps', label: 'Try again'}]}, {focus});
      conv.fromGPS = false; conv.from = null;
      return next({paras: [r.text]}, focus);
    }
    case 'where': { const r = await working('Finding your location…', () => act.whereAmI()); return postPathway({paras: [r.text]}, {focus}); }
    case 'clearjourney': act.clearJourney(); return postPathway({paras: ['Journey cleared. Where would you like to go?']}, {focus});
  }
}

function restart(focus) {
  $('ask-log').innerHTML = ''; Object.assign(conv, {awaiting: null, from: null, to: null, fromGPS: false, started: false}); $('ask-restart').hidden = true;
  const s = act.snapshot();
  postPathway({paras: ['New conversation started.' + (s.start || s.end ? ' Your journey in the planner is unchanged.' : '')],
    actions: s.start || s.end ? [{do: 'clearjourney', label: 'Clear the journey too', primary: false}] : []}, {focus});
}
function welcome() {
  const s = act.snapshot();
  const route = s.routes.length && !s.routes[0].illustrative;
  postPathway({paras: [route ? 'You have a route from ' + s.start.name + ' to ' + s.end.name + '. Ask me about it, or tell me about a new journey.'
    : 'Tell me where you’re going, for example “Orchard MRT to Paragon”, or choose a suggestion below.']}, {silent: true});
}

function mount(actions) {
  act = actions;
  const input = $('ask-input');
  $('ask-form').addEventListener('submit', e => { e.preventDefault(); const t = input.value; input.value = ''; send(t); });
  $('ask-restart').addEventListener('click', () => restart(true));
  // On phones, give the conversation room while typing (the on-screen keyboard takes the lower half of the screen).
  input.addEventListener('focus', () => { if (act.isPhone()) act.setSheet('full'); });
  welcome();
}
root.PathwayAskUI = {mount};
})(window);
