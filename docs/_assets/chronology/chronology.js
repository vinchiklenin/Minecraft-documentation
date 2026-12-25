(() => {
  const form = document.querySelector('.chron-controls');
  const timeline = document.querySelector('.chron-timeline');
  const groups = [...document.querySelectorAll('.chron-year')];
  const events = [...document.querySelectorAll('.chron-event')];
  const result = document.querySelector('.chron-result');
  const normalize = (text) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е');
  form.hidden = false;
  result.hidden = false;
  function update() {
    const values = new FormData(form);
    const type = values.get('type');
    const query = normalize(values.get('query').trim());
    const desc = values.get('sort') === 'desc';
    let count = 0;
    for (const event of events) {
      event.hidden = (type !== 'all' && event.dataset.type !== type) || !normalize(event.textContent).includes(query);
      if (!event.hidden) count++;
    }
    for (const group of [...groups].sort((a,b) => desc ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id))) {
      const list = group.querySelector('ol');
      [...list.children].sort((a,b) => desc ? b.dataset.date.localeCompare(a.dataset.date) : a.dataset.date.localeCompare(b.dataset.date)).forEach(event => list.append(event));
      const visible = [...list.children].filter(event => !event.hidden).length;
      group.hidden = !visible;
      const year = document.querySelector(`.chron-years a[href="#${group.id}"]`);
      year.hidden = !visible;
      year.querySelector('small').textContent = visible;
      timeline.append(group);
    }
    const yearNav = document.querySelector('.chron-years');
    [...yearNav.children].sort((a,b) => desc ? b.hash.localeCompare(a.hash) : a.hash.localeCompare(b.hash)).forEach(link => yearNav.append(link));
    result.textContent = `Показано: ${count} из ${events.length}`;
    document.querySelector('.chron-empty').hidden = count !== 0;
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
})();
