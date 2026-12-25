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
});

test('bad dates, duplicate anchors and untrusted source links fail the build', () => {
  const event = structuredClone(events[0]);
  assert.throws(() => validateEvents([{...event, date:'2024-02-31'}]), /Invalid date/);
  assert.throws(() => validateEvents([event,event]), /duplicate/);
  assert.throws(() => validateEvents([{...event, type:'other'}]), /type/);
  assert.throws(() => validateEvents([{...event, source:{kind:'channel',url:'https://example.com/'}}]), /channel/);
  assert.throws(() => validateEvents([{...event, source:{kind:'document',url:'../private.html',label:'x'}}]), /document/);
});

test('archive rendering publishes no raw archive paths or message IDs and escapes text', () => {
  const event = {...events.find(event => event.source.kind === 'archive'), title:'<img src=x>', text:'<script>alert(1)</script>'};
  const html = renderEvent(event);
  assert(!html.includes(event.source.file));
  assert(!html.includes(event.source.message));
  assert(!html.includes('<script>'));
  assert(html.includes('&lt;script&gt;'));
  assert(html.includes('Архив чата'));
  assert(html.includes(`href="#${event.id}"`));
});
