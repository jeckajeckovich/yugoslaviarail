const cyrillic = Object.fromEntries([
  ['а','a'],['б','b'],['в','v'],['г','g'],['д','d'],['ђ','dj'],['е','e'],['ё','e'],
  ['ж','z'],['з','z'],['и','i'],['й','j'],['ј','j'],['к','k'],['л','l'],['љ','lj'],
  ['м','m'],['н','n'],['њ','nj'],['о','o'],['п','p'],['р','r'],['с','s'],['т','t'],
  ['ћ','c'],['у','u'],['ф','f'],['х','h'],['ц','c'],['ч','c'],['џ','dz'],['ш','s'],
  ['щ','sc'],['ъ',''],['ы','y'],['ь',''],['э','e'],['ю','ju'],['я','ja']
]);
export const stationSearchKey = (s) => String(s).toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[а-яёђјљњћџ]/gu, (ch) => cyrillic[ch] ?? ch)
  .replace(/đ/g, 'dj').replace(/\b(?:belgrade|belgrad)\b/g, 'beograd')
  .replace(/\bnish\b/g, 'nis').replace(/[^a-z0-9]+/g, ' ').trim();

const widgets = new Map();
const maxResults = 9;
const popular = ['beograd centar', 'beograd', 'petrovaradin', 'tps novi sad', 'novi sad', 'nis', 'subotica', 'valjevo', 'uzice'];
const availableOptions = (select) => Array.from(select.options).filter((option) => option.value && !option.disabled && !option.parentElement?.disabled)
  .map((option) => ({
    option,
    label: option.text,
    key: stationSearchKey(option.text),
    country: option.parentElement?.tagName === 'OPTGROUP' ? option.parentElement.label : ''
  }));
const suggestionScore = (row, key) => {
  if (!key) {
    const rank = popular.indexOf(row.key);
    return rank === -1 ? 100 : rank;
  }
  if (row.key === key) return 0;
  if (row.key.startsWith(key)) return 1;
  if (row.key.split(' ').some((word) => word.startsWith(key))) return 2;
  if (row.key.includes(key)) return 3;
  if (key === 'novi sad' && row.key === 'petrovaradin') return 4;
  return Infinity;
};

function setup(select) {
  const wrapper = document.createElement('span');
  wrapper.className = 'station-combobox';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = select.id + '-search';
  input.placeholder = select.id === 'explore-station' ? 'Type a city' : 'Type a station';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.autocapitalize = 'none';
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');
  const instruction = document.createElement('span');
  instruction.id = select.id + '-search-hint';
  instruction.className = 'station-sr-only';
  instruction.textContent = 'Use the arrow keys to browse, then select a suggestion.';
  input.setAttribute('aria-describedby', instruction.id);
  const panel = document.createElement('span');
  panel.className = 'station-suggestion-panel';
  panel.hidden = true;
  const list = document.createElement('span');
  list.id = select.id + '-suggestions';
  list.className = 'station-suggestions';
  list.setAttribute('role','listbox');
  input.setAttribute('aria-controls',list.id);
  const status = document.createElement('span');
  status.className = 'station-search-status';
  status.setAttribute('role','status');
  status.hidden = true;
  panel.append(list, status);
  wrapper.append(input, instruction, panel);
  select.after(wrapper);
  for (const label of select.labels || []) label.htmlFor = input.id;
  select.classList.add('station-canonical-select');
  select.hidden = true;
  select.tabIndex = -1;

  let rows = [];
  let active = -1;
  let draft = false;
  const close = () => {
    panel.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const sync = () => {
    const option = select.selectedOptions[0];
    input.value = option?.text || '';
    input.disabled = !availableOptions(select).length || select.disabled;
    input.setCustomValidity('');
    input.removeAttribute('aria-invalid');
    draft = false;
    close();
  };
  const choose = (row, emit = true) => {
    if (!row?.option.isConnected) return;
    const changed = select.value !== row.option.value;
    select.value = row.option.value;
    sync();
    if (emit && changed) select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const activate = (idx, scroll = false) => {
    active = idx;
    Array.from(list.children).forEach((option, i) => option.setAttribute('aria-selected', String(i === idx)));
    if (idx < 0) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const element = list.children[idx];
    input.setAttribute('aria-activedescendant', element.id);
    if (scroll) element.scrollIntoView({block:'nearest'});
  };
  const show = () => {
    const key = draft ? stationSearchKey(input.value) : '';
    rows = availableOptions(select).map((row) => ({...row, score: suggestionScore(row, key)}))
      .filter((row) => Number.isFinite(row.score))
      .sort((a,b) => a.score - b.score || a.label.localeCompare(b.label))
      .slice(0,maxResults);
    list.replaceChildren(...rows.map((row, index) => {
      const item = document.createElement('span');
      item.id = list.id + '-' + index;
      item.setAttribute('role','option');
      item.setAttribute('aria-selected','false');
      item.dataset.stationIndex = String(index);
      const label = document.createElement('span');
      label.textContent = row.label;
      item.append(label);
      if (row.country) {
        const country = document.createElement('small');
        country.textContent = row.country;
        item.append(country);
      }
      return item;
    }));
    status.hidden = !!rows.length;
    status.textContent = rows.length ? '' : 'No matching stations';
    panel.hidden = false;
    input.setAttribute('aria-expanded','true');
    activate(-1);
  };
  input.addEventListener('focus', () => {
    if (!draft) input.select();
  });
  input.addEventListener('click', () => {
    if (panel.hidden) show();
  });
  input.addEventListener('input', () => {
    draft = true;
    input.setCustomValidity('');
    input.removeAttribute('aria-invalid');
    show();
  });
  input.addEventListener('blur', close);
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const item = event.target.closest('[data-station-index]');
    if (item) choose(rows[Number(item.dataset.stationIndex)]);
  });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (!panel.hidden || draft) {
        event.preventDefault();
        sync();
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (panel.hidden) show();
      if (!rows.length) return;
      activate(active === -1 ? (event.key === 'ArrowDown' ? 0 : rows.length - 1)
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length, true);
    } else if (event.key === 'Enter' && !panel.hidden && rows.length) {
      event.preventDefault();
      choose(rows[active < 0 ? 0 : active]);
    }
  });
  select.addEventListener('change', sync);
  new MutationObserver(sync).observe(select, {childList:true, subtree:true, attributes:true, attributeFilter:['disabled']});
  sync();
  return {input, sync, prepare: () => {
    if (!draft) return !!select.value;
    const key = stationSearchKey(input.value);
    const matching = key ? availableOptions(select).filter((row) => row.key === key) : [];
    if (matching.length === 1) {
      choose(matching[0], false);
      return true;
    }
    input.setAttribute('aria-invalid','true');
    input.focus();
    show();
    if (!matching.length && rows.length) activate(0);
    if (rows.length) {
      status.hidden = false;
      status.textContent = 'Use the arrow keys to browse, then select a suggestion.';
    }
    return false;
  }};
}

export function enhanceStationSelects(...ids) {
  for (const id of ids) {
    const select = document.getElementById(id);
    if (select && !widgets.has(id)) widgets.set(id, setup(select));
  }
}
export function syncStationComboboxes(...ids) {
  for (const id of ids) widgets.get(id)?.sync();
}
export function focusStationCombobox(id) {
  (widgets.get(id)?.input || document.getElementById(id))?.focus();
}
export function prepareStationComboboxSubmission(...ids) {
  return ids.every((id) => widgets.get(id)?.prepare() ?? true);
}
