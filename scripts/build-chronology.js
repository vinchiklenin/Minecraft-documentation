const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const dateLabel = date => new Intl.DateTimeFormat('ru-RU', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${date}T00:00:00Z`)).replace(' г.', '');
function validateEvents(events) {
  assert(Array.isArray(events) && events.length, 'Chronology must contain events');
  const ids = new Set();
  for (const event of events) {
    assert(/^[a-z][a-z0-9-]+$/.test(event.id) && !ids.has(event.id), 'Invalid or duplicate chronology id');
    ids.add(event.id);
    const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
    assert(validDate(event.date), `Invalid date: ${event.id}`);
    assert(['lore','technical'].includes(event.type), `Invalid event type: ${event.id}`);
    for (const key of ['title','text']) assert(typeof event[key] === 'string' && event[key].trim(), `Missing ${key}: ${event.id}`);
    const source = event.source;
    assert(source && ['archive','channel','document','confirmation'].includes(source.kind), `Missing source: ${event.id}`);
    if (source.kind === 'archive') {
      assert(validDate(source.date) && /^messages\d*\.html$/.test(source.file) && /^message-?\d+$/.test(source.message), `Invalid archive reference: ${event.id}`);
      if (source.export !== undefined) assert(/^ChatExport_\d{4}-\d{2}-\d{2}$/.test(source.export), `Invalid archive export: ${event.id}`);
    } else if (source.kind === 'channel') {
      assert(/^https:\/\/t\.me\/minecraft_of_the_spring\/\d+$/.test(source.url), `Invalid channel source: ${event.id}`);
    } else if (source.kind === 'document') {
      assert(/^[a-z0-9/-]+\.html$/.test(source.url) && !source.url.includes('..') && source.label, `Invalid document source: ${event.id}`);
    }
    if (event.image) assert(/^[a-z-]+\.webp$/.test(event.image) && fs.existsSync(path.join(root,'docs/_assets/images/world',event.image)), `Invalid screenshot: ${event.id}`);
  }
  return events;
}
function renderEvent(event) {
  const source = event.source;
  let reference;
  if (source.kind === 'archive') reference = `Архив чата · ${escape(dateLabel(source.date))}`;
  else if (source.kind === 'confirmation') reference = 'Уточнение по истории сервера';
  else reference = `<a href="${escape(source.url)}"${source.kind === 'channel' ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(source.kind === 'channel' ? 'Канал сервера ↗' : source.label)}</a>`;
  return `<li id="${escape(event.id)}" class="chron-event ${event.type}" data-type="${event.type}" data-date="${event.date}"><article aria-labelledby="title-${event.id}">
    <div class="event-meta"><time datetime="${event.date}">${escape(dateLabel(event.date))}</time><span class="event-type">${event.type === 'technical' ? 'Техническое' : 'Лор'}</span></div>
    <h4 id="title-${event.id}">${escape(event.title)}</h4><p>${escape(event.text)}</p>
    ${event.image ? `<img src="../_assets/images/world/${event.image}" alt="${escape(event.title)}" loading="lazy" />` : ''}
    <div class="chron-source">Источник: ${reference} · <a href="#${event.id}" aria-label="Ссылка на событие: ${escape(event.title)}">#</a></div>
  </article></li>`;
}
function build() {
  const events = validateEvents(JSON.parse(fs.readFileSync(path.join(root,'site/chronology/events.json'),'utf8')).events).sort((a,b) => a.date.localeCompare(b.date));
  const years = [...new Set(events.map(event => event.date.slice(0,4)))];
  const groups = years.map(year => {
    const items = events.filter(event => event.date.startsWith(year));
    return `<section class="chron-year" id="year-${year}" aria-labelledby="heading-${year}"><h3 id="heading-${year}">${year}</h3><ol>${items.map(renderEvent).join('\n')}</ol></section>`;
  }).join('\n');
  const nav = years.map(year => `<a href="#year-${year}"><span>${year}</span><small>${events.filter(event => event.date.startsWith(year)).length}</small></a>`).join('\n');
  const replacements = {EVENTS:groups, YEARS:nav, ALL:events.length, LORE:events.filter(event => event.type === 'lore').length, TECH:events.filter(event => event.type === 'technical').length};
  const html = fs.readFileSync(path.join(root,'site/chronology/index.html'),'utf8').replace(/@@(\w+)@@/g, (_, key) => {
    assert(Object.hasOwn(replacements,key), `Unknown chronology placeholder: ${key}`);
    return replacements[key];
  });
  fs.writeFileSync(path.join(root,'docs-html/ru/history.html'),html);
  console.log(`Chronology: ${events.length} sourced events across ${years.length} years.`);
}
module.exports = {validateEvents, renderEvent, build};
if (require.main === module) build();
