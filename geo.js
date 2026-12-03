// Country picker: flags + Russian names + search, instead of bare ISO codes.
const names = new Intl.DisplayNames(['ru'], { type: 'region' });
export const POPULAR = ['GB', 'US', 'DE', 'FR', 'ES', 'IT', 'PL', 'UA', 'KZ', 'CA', 'AU', 'BR'];
const ALL = ('AE AR AT AU AZ BE BG BR BY CA CH CL CN CO CY CZ DE DK EE EG ES FI FR GB GE GR HK HR HU ID IE IL IN IT JP KR KZ LT LU LV MA MD MX MY NG NL NO NZ PE PH PK PL PT RO RS SA SE SG SI SK TH TR TW UA US UZ VN ZA').split(' ');
export const flag = (cc) => (cc === 'ALL' ? '🌍' : cc.replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0))));
export const countryName = (cc) => (cc === 'ALL' ? 'Все страны' : names.of(cc) || cc);
export const label = (cc) => `${flag(cc)} ${countryName(cc)}`;
// Countries where Cyrillic queries make sense.
export const CYRILLIC_OK = new Set(['ALL', 'UA', 'KZ', 'BY', 'MD', 'UZ', 'GE', 'AZ', 'BG', 'RS', 'LV', 'EE', 'LT']);
// A local-language example query for the tip, by country.
export const EXAMPLE = { GB: 'phone case', US: 'phone case', CA: 'phone case', AU: 'phone case', IE: 'phone case', DE: 'Handyhülle', FR: 'coque téléphone', ES: 'funda móvil', IT: 'cover telefono', PL: 'etui na telefon', NL: 'telefoonhoesje', PT: 'capa telemóvel', BR: 'capinha celular', TR: 'telefon kılıfı' };

export function mountGeo(root, { value = 'GB', onChange }) {
  let cur = value;
  root.innerHTML = `
    <button type="button" class="geo-btn"><span class="geo-cur"></span><small>где показывалась реклама</small><b>▾</b></button>
    <div class="geo-pop hidden">
      <input type="search" placeholder="Страна…" />
      <div class="geo-list"></div>
    </div>`;
  const btn = root.querySelector('.geo-btn');
  const pop = root.querySelector('.geo-pop');
  const input = pop.querySelector('input');
  const list = pop.querySelector('.geo-list');
  const item = (cc) => `<button type="button" data-cc="${cc}" class="${cc === cur ? 'on' : ''}">${flag(cc)}<span>${countryName(cc)}</span></button>`;
  const rest = ALL.filter((c) => !POPULAR.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b), 'ru'));
  function render() {
    const q = input.value.trim().toLowerCase();
    if (q) {
      const hits = ['ALL', ...ALL].filter((c) => countryName(c).toLowerCase().includes(q) || c.toLowerCase() === q);
      list.innerHTML = hits.map(item).join('') || '<div class="geo-none">Не нашли такую страну</div>';
    } else {
      list.innerHTML = `${item('ALL')}<div class="geo-sec">Популярные</div>${POPULAR.map(item).join('')}<div class="geo-sec">Все страны</div>${rest.map(item).join('')}`;
    }
  }
  function set(cc) {
    cur = cc;
    root.querySelector('.geo-cur').textContent = label(cc);
    onChange?.(cc);
  }
  btn.onclick = () => {
    pop.classList.toggle('hidden');
    if (!pop.classList.contains('hidden')) {
      input.value = '';
      render();
      input.focus();
    }
  };
  input.oninput = render;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = list.querySelector('[data-cc]');
      if (first) first.click();
    }
    if (e.key === 'Escape') pop.classList.add('hidden');
  };
  list.onclick = (e) => {
    const b = e.target.closest('[data-cc]');
    if (!b) return;
    set(b.dataset.cc);
    pop.classList.add('hidden');
  };
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target)) pop.classList.add('hidden');
  });
  set(cur);
  return { get: () => cur, set };
}
