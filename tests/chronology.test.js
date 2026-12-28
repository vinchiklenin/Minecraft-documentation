const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateEvents, renderEvent} = require('../scripts/build-chronology');
const {events} = require('../site/chronology/events.json');

test('published chronology has valid dates and traceable sources for both event types', () => {
  validateEvents(events);
  assert(events.some(event => event.type === 'lore'));
  assert(events.some(event => event.type === 'technical'));
  assert(events.some(event => event.source.kind === 'archive'));
  assert(events.some(event => event.source.kind === 'channel'));
  assert(events.some(event => event.source.kind === 'confirmation'));
});

test('bad dates, duplicate anchors and untrusted source links fail the build', () => {
  const event = structuredClone(events[0]);
  assert.throws(() => validateEvents([{...event, date:'2024-02-31'}]), /Invalid date/);
  assert.throws(() => validateEvents([event,event]), /duplicate/);
  assert.throws(() => validateEvents([{...event, type:'other'}]), /type/);
  assert.throws(() => validateEvents([{...event, source:{kind:'channel',url:'https://example.com/'}}]), /channel/);
  assert.throws(() => validateEvents([{...event, source:{kind:'document',url:'../private.html',label:'x'}}]), /document/);
  const archive = events.find(event => event.source.kind === 'archive');
  assert.throws(() => validateEvents([{...archive, source:{...archive.source,export:'../private'}}]), /archive export/);
});

test('archive rendering publishes no raw archive paths or message IDs and escapes text', () => {
  const event = {...events.find(event => event.source.kind === 'archive'), title:'<img src=x>', text:'<script>alert(1)</script>'};
  const html = renderEvent(event);
  assert(!html.includes(event.source.file));
  assert(!html.includes(event.source.message));
  assert(!html.includes(event.source.export));
  assert(!html.includes('<script>'));
  assert(html.includes('&lt;script&gt;'));
  assert(html.includes('Архив чата'));
  assert(html.includes(`href="#${event.id}"`));
});

test('confirmed dates render without exposing a private conversation or inventing a link', () => {
  const event = events.find(event => event.source.kind === 'confirmation');
  validateEvents([event]);
  const html = renderEvent(event);
  assert(html.includes('Уточнение по истории сервера'));
  assert(!html.includes('href="undefined"'));
  assert(!html.includes('ChatExport_'));
  assert(!html.includes('server-events.md'));
});

test('the public timeline preserves confirmed milestones and excludes discussions and polls', () => {
  const byId = new Map(events.map(event => [event.id,event]));
  for (const [id,date] of [
    ['central-railway-station','2024-06-25'],
    ['village-one-phase-one','2024-07-09'],
    ['village-two-completed','2024-07-13'],
    ['vermeer-storages-move','2024-07-26'],
    ['bamboo-farm-start','2024-07-31'],
    ['first-end-expedition','2024-08-22'],
    ['central-metro-opening','2024-09-08'],
    ['vtorchermet-completed','2024-11-03'],
    ['iset-hotel-open','2025-01-18'],
    ['k3-open','2025-04-29'],
    ['cooper-house-open','2025-10-10'],
    ['vermeer-embankment','2026-08-09'],
    ['shchorsa-station-relocation','2026-08-09'],
  ]) assert.equal(byId.get(id)?.date,date,id);
  assert(!byId.has('celina-discussion'));
  assert(!byId.has('urban-principles'));
  for (const event of events) assert(!/обсужд|предлож|опрос|планируется|анонс/i.test(event.title),event.id);
  assert.match(byId.get('isengard-exterior-ready').text,/официально ещё не сдан/);
  assert.match(byId.get('bkl-cherry-section').text,/кольцо ещё не замкнуто/);
  assert.match(byId.get('bee-farm-built').text,/ЦРФ продолжает строиться/);
});
