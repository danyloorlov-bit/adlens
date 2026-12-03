import { mountGeo, label as geoLabel } from './geo.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// Where the AdLens server is: same origin locally; from mersizo.com, the tunnel address in config.json.
const CONF = await fetch('config.json?' + Date.now()).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const BASE = (CONF.api || '').replace(/\/$/, '');
let KEY = localStorage.getItem('adlensKey') || '';
let USER = localStorage.getItem('adlensUser');
if (!USER) localStorage.setItem('adlensUser', (USER = crypto.randomUUID().replace(/-/g, '')));
const api = async (url, opts = {}) => {
  let r;
  try {
    r = await fetch(BASE + url, { ...opts, headers: { ...(opts.headers || {}), 'x-adlens-key': KEY, 'x-adlens-user': USER } });
  } catch {
    showGate('offline');
    throw new Error('Сервер AdLens не отвечает');
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { showGate('login'); throw new Error(j.error || 'Нужен пароль'); }
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const SHOTS = BASE + '/shots/';

// Login / "server is off" screen.
function showGate(kind) {
  const g = document.getElementById('gate');
  g.classList.remove('hidden');
  g.querySelector('.g-login').classList.toggle('hidden', kind !== 'login');
  g.querySelector('.g-off').classList.toggle('hidden', kind !== 'offline');
  if (kind === 'login') setTimeout(() => g.querySelector('input').focus(), 0);
}
async function unlock() {
  for (;;) {
    try {
      const r = await fetch(BASE + '/api/ping', { headers: { 'x-adlens-key': KEY } });
      if (r.ok) { document.getElementById('gate').classList.add('hidden'); return; }
      showGate('login');
    } catch {
      showGate('offline');
    }
    await new Promise((ok) => {
      document.getElementById('gateForm').onsubmit = (e) => {
        e.preventDefault();
        KEY = e.target.pw.value.trim();
        localStorage.setItem('adlensKey', KEY);
        ok();
      };
      document.getElementById('gateRetry').onclick = ok;
    });
  }
}
await unlock();
const post = (url, body) => api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtDate = (ts) => (ts ? new Date(ts * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const num = (n) => (n ?? 0).toLocaleString('ru-RU');
const media = (ad) => { try { return JSON.parse(ad.media || '[]'); } catch { return []; } };
const local = (f) => (f ? `${BASE}/media/${encodeURIComponent(f)}` : null);
const thumbOf = (m) => (m ? local(m.posterLocal) || local(m.local) || (m.type !== 'preview' ? m.poster || (m.type === 'image' ? m.url : null) : null) : null);
const region = (c) => (c === 'ALL' || !c ? 'anywhere' : c);
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const SRC = { meta: 'Meta', google: 'Google' };

const state = { tab: 'ads', offset: 0, comp: decodeURIComponent(location.hash.replace(/^#c=/, '')) || null, domain: null, comps: [], filters: { minDays: '', source: '' } };

// ---------- competitors ----------
function statusOf(c) {
  const j = c.job;
  if (!j) return { text: c.ads ? `${num(c.ads)} креативов` : '', cls: '' };
  const p = j.progress || {};
  if (j.status === 'queued') return { text: 'В очереди — начнём после текущего', cls: 'run', bar: 'indet' };
  if (j.status === 'running') {
    if (p.stage === 'resolve') return { text: `Проходим воронки: ${p.done} из ${p.total}`, cls: 'run', bar: p.total ? (p.done / p.total) * 100 : 'indet' };
    if (p.stage === 'meta' || p.stage === 'google') return { text: `${p.text}${p.found ? ` · ${num(p.found)}` : ''}`, cls: 'run', bar: 'indet' };
    return { text: p.text || 'Ищем страницы конкурента…', cls: 'run', bar: 'indet' };
  }
  if (j.status === 'error') return { text: 'Не получилось — нажмите «Обновить»', cls: 'err' };
  if (j.status === 'cancelled') return { text: `Остановлено · ${num(c.ads)} ${plural(c.ads || 0, 'креатив', 'креатива', 'креативов')} · ${num(c.funnels)} ${plural(c.funnels || 0, 'связка', 'связки', 'связок')}`, cls: '' };
  if (!c.ads) return { text: 'Рекламы не нашли — проверьте ссылку', cls: 'err' };
  return { text: `${num(c.ads)} ${plural(c.ads, 'креатив', 'креатива', 'креативов')} · ${num(c.funnels)} ${plural(c.funnels, 'связка', 'связки', 'связок')}`, cls: '' };
}
const avatar = (c) => (c.pic ? `<img src="${esc(local(c.pic))}" alt="">` : esc((c.name || c.domain || '?').replace(/^@/, '')[0]?.toUpperCase()));
const running = () => state.comps.some((c) => c.job && (c.job.status === 'running' || c.job.status === 'queued'));

async function loadComps() {
  state.comps = await api('/api/competitors');
  $('#comps').innerHTML = state.comps.length
    ? state.comps.map((c) => {
        const s = statusOf(c);
        const live = c.job && (c.job.status === 'running' || c.job.status === 'queued');
        return `<div class="comp ${c.key === state.comp ? 'on' : ''}" data-key="${esc(c.key)}">
          <div class="av">${avatar(c)}</div>
          <div class="nm">${esc(c.name || c.domain || c.input)}${live ? `<button class="stop" data-stop="${c.job.id}" title="Остановить">■</button>` : ''}<button class="del" data-del="${esc(c.key)}" title="Удалить конкурента">✕</button></div>
          <div class="st ${s.cls}">${esc(s.text)}</div>
          ${s.bar ? `<div class="bar ${s.bar === 'indet' ? 'indet' : ''}"><i style="width:${s.bar === 'indet' ? 35 : s.bar}%"></i></div>` : ''}
        </div>`;
      }).join('')
    : '<div class="empty">Здесь появятся конкуренты, которых вы разобрали.</div>';
  renderHero();
  return running();
}

function renderHero() {
  const c = state.comps.find((x) => x.key === state.comp);
  if (!c) {
    $('#hero').innerHTML = '';
    return;
  }
  const s = statusOf(c);
  const pages = c.pages || [];
  const isRunning = c.job && (c.job.status === 'running' || c.job.status === 'queued');
  $('#hero').innerHTML = `<div class="hero-card">
    <div class="av">${avatar(c)}</div>
    <h1>${esc(c.name || c.domain || c.input)}</h1>
    <div class="sub">
      ${c.domain ? `<a href="https://${esc(c.domain)}" target="_blank" rel="noopener">${esc(c.domain)}</a>` : ''}
      ${pages.map((p) => `<a href="https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=${esc(c.country || 'ALL')}&view_all_page_id=${esc(p.id)}" target="_blank" rel="noopener">Meta: ${esc(p.name || p.id)}</a>`).join('')}
      <span>${geoLabel(c.country || 'ALL')}</span>
      ${c.job?.finished_at ? `<span>обновлено ${fmtDate(c.job.finished_at)}</span>` : ''}
    </div>
    <div class="acts">${isRunning ? `<button class="ghost danger" data-stop="${c.job.id}">■ Остановить</button>` : '<button class="ghost" id="rerun">Обновить</button>'}<button class="ghost danger" data-del="${esc(c.key)}">Удалить</button></div>
    ${isRunning ? `<div class="progress-line"><span class="dot"></span>${esc(s.text)}</div>` : ''}
    <div class="kpis">
      <div class="kpi"><b>${num(c.ads)}</b><span>креативов</span></div>
      <div class="kpi"><b>${num(c.meta_active != null ? c.meta_active + (c.g_active || 0) : c.active)}</b><span>активны сейчас${c.meta_active != null ? ` · Meta ${num(c.meta_active)}, Google ${num(c.g_active || 0)}` : ''}</span></div>
      <div class="kpi"><b>${num(c.meta)} / ${num(c.google)}</b><span>Meta / Google</span></div>
      <div class="kpi"><b>${num(c.funnels)}</b><span>${plural(c.funnels || 0, 'связка', 'связки', 'связок')}</span></div>
      <div class="kpi"><b>${c.max_days ? num(c.max_days) : '—'}</b><span>дней — самый долгий</span></div>
    </div>
  </div>`;
  const rr = $('#rerun');
  if (rr) rr.onclick = () => addCompetitor(c.input, c.country);
}

async function addCompetitor(input, country, active = false) {
  const { key } = await post('/api/competitor', { input, country, active });
  selectComp(key);
  await loadComps();
  poll();
}

async function removeComp(key) {
  const c = state.comps.find((x) => x.key === key);
  if (!confirm(`Удалить «${c?.name || c?.domain || c?.input || key}» из списка? Сбор по нему остановится.`)) return;
  await post('/api/competitor/remove', { key });
  if (state.comp === key) selectComp(null);
  await loadComps();
}

// No competitor selected = the start screen (link + countries + button), nothing else.
function showView() {
  $('#start').classList.toggle('hidden', !!state.comp);
  $('#workspace').classList.toggle('hidden', !state.comp);
  $('#newComp').classList.toggle('on', !state.comp);
  if (!state.comp) setTimeout(() => $('#addInput').focus(), 0);
}

function selectComp(key) {
  state.comp = key;
  state.domain = null;
  history.replaceState(null, '', key ? '#c=' + encodeURIComponent(key) : location.pathname);
  $$('.comp').forEach((el) => el.classList.toggle('on', el.dataset.key === key));
  showView();
  if (!key) return;
  renderHero();
  refreshTab();
  if (state.tab !== 'funnels') loadFunnels();
}

// ---------- creatives feed ----------
function filterParams() {
  const p = new URLSearchParams();
  for (const el of $$('#filters [name]')) {
    if (el.type === 'checkbox') { if (el.checked) p.set(el.name, el.value); }
    else if (el.value) p.set(el.name, el.value);
  }
  for (const [k, v] of Object.entries(state.filters)) if (v) p.set(k, v);
  if (state.domain) p.set('domain', state.domain);
  if (state.comp) p.set('competitor', state.comp);
  return p;
}

function card(ad) {
  const m = media(ad);
  const first = m[0];
  const thumb = thumbOf(first);
  return `<article class="card" data-id="${esc(ad.id)}">
    <div class="media ${ad.source === 'google' ? 'contain' : ''}">
      ${thumb ? `<img loading="lazy" src="${esc(thumb)}" alt="">` : `<div class="noimg">${esc(ad.format || 'без превью')}</div>`}
      ${first?.type === 'video' ? '<div class="play"></div>' : ''}
      <div class="tags">
        ${ad.days_running ? `<span class="tag ${ad.days_running >= 30 ? 'hot' : ''}">${num(ad.days_running)} дн</span>` : ''}
        ${ad.variants > 1 ? `<span class="tag" title="Столько объявлений с этим креативом">×${ad.variants}</span>` : ''}
        ${ad.is_active ? '<span class="tag live">● активно</span>' : ''}
        <span class="tag src">${SRC[ad.source] || ad.source}${ad.fav ? ' <span class="fav">★</span>' : ''}</span>
      </div>
    </div>
    <div class="body">
      <div class="adv">${ad.advertiser_pic ? `<img src="${esc(local(ad.advertiser_pic))}" alt="">` : '<span class="ph"></span>'}<span>${esc(ad.advertiser)}</span></div>
      ${ad.title ? `<div class="txt"><b>${esc(ad.title)}</b></div>` : ''}
      ${ad.body ? `<div class="txt">${esc(ad.body)}</div>` : ''}
      ${flowMini(ad)}
    </div>
  </article>`;
}

function flowMini(ad) {
  const parts = [];
  if (ad.final_domain) parts.push(`<span class="d">${esc(ad.final_domain)}</span>`);
  else if (ad.caption) parts.push(`<span class="d">${esc(ad.caption)}</span>`);
  if (ad.offer_domain && ad.offer_domain !== ad.final_domain) parts.push(`<span class="d off">${esc(ad.offer_domain)}</span>`);
  if (!parts.length) return '';
  return `<div class="flow">${parts.join('<span class="arrow">→</span>')}</div>`;
}

async function loadAds(append = false) {
  if (!append) state.offset = 0;
  const p = filterParams();
  p.set('offset', state.offset);
  const { total, rows } = await api('/api/ads?' + p);
  $('#nAds').textContent = num(total);
  const html = rows.map(card).join('');
  if (append) $('#grid').insertAdjacentHTML('beforeend', html);
  else $('#grid').innerHTML = html || `<div class="empty-state">${running() ? 'Собираем креативы — они появятся здесь через минуту.' : state.comps.length ? 'Ничего не подходит под фильтры.' : ''}</div>`;
  state.offset += rows.length;
  $('#more').classList.toggle('hidden', state.offset >= total);
  $('#pill').innerHTML = state.domain ? `<span class="pill">Связка: <b>${esc(state.domain)}</b><button data-clear-domain title="Сбросить">×</button></span>` : '';
}

// ---------- ad drawer ----------
async function openAd(id) {
  const { ad, landing, siblings } = await api('/api/ads/' + encodeURIComponent(id));
  const m = media(ad);
  const platforms = JSON.parse(ad.platforms || '[]');
  const libUrl = ad.source === 'google' ? `https://adstransparency.google.com/advertiser/${ad.advertiser_id}/creative/${ad.ext_id}?region=${region(ad.country)}` : `https://www.facebook.com/ads/library/?id=${ad.ext_id}`;
  const dl = m.find((x) => x.local);
  $('#drawerBody').innerHTML = `
    <div class="detail">
      <div>
        <div class="creative">
          <div id="mainMedia">${mediaEl(m[0], ad)}</div>
          ${m.length > 1 ? `<div class="thumbs">${m.map((x, i) => `<img data-i="${i}" class="${i ? '' : 'on'}" src="${esc(thumbOf(x) || '')}" alt="">`).join('')}</div>` : ''}
          ${ad.title ? `<div class="cbody"><b>${esc(ad.title)}</b></div>` : ''}
          ${ad.body ? `<div class="cbody">${esc(ad.body)}</div>` : ''}
          <div class="cfoot"><small>${esc(ad.caption || '')}</small>${ad.cta ? `<span class="cta">${esc(ad.cta)}</span>` : ''}</div>
        </div>
        <h3>Данные</h3>
        <dl class="kv">
          <dt>Рекламодатель</dt><dd>${ad.advertiser_url ? `<a href="${esc(ad.advertiser_url)}" target="_blank" rel="noopener">${esc(ad.advertiser)}</a>` : esc(ad.advertiser)}</dd>
          <dt>В показе</dt><dd><b>${ad.days_running ?? '—'} дн</b> · с ${fmtDate(ad.start_ts)}${ad.is_active ? ' · активно' : ` по ${fmtDate(ad.end_ts)}`}</dd>
          ${ad.variants > 1 ? `<dt>Копий</dt><dd>${ad.variants} объявлений с этим креативом</dd>` : ''}
          <dt>Формат</dt><dd>${esc(ad.format)}</dd>
          <dt>Площадки</dt><dd>${platforms.map((x) => esc(x.toLowerCase().replace(/_/g, ' '))).join(', ') || '—'}</dd>
          <dt>Ссылка</dt><dd>${ad.link_url ? `<a href="${esc(ad.link_url)}" target="_blank" rel="noopener">${esc(ad.link_url.length > 90 ? ad.link_url.slice(0, 90) + '…' : ad.link_url)}</a>` : '—'}</dd>
        </dl>
        <div class="actions">
          <button class="ghost" id="favBtn">${ad.fav ? '★ В избранном' : '☆ В избранное'}</button>
          ${dl ? `<a class="ghost" href="${esc(local(dl.local))}" download>Скачать</a>` : ''}
          <a href="${esc(libUrl)}" target="_blank" rel="noopener">в библиотеке ↗</a>
        </div>
      </div>
      <div>
        <h2>Связка</h2>
        ${funnelView(ad, landing)}
        ${siblings.length ? `<h3>Ещё ${siblings.length} ${plural(siblings.length, 'креатив', 'креатива', 'креативов')} на эту связку</h3><div class="sibs">${siblings.map((s) => `<div class="sib" data-id="${esc(s.id)}"><img src="${esc(thumbOf(media(s)[0]) || '')}" alt=""><span class="tag">${s.days_running ?? '?'} дн</span></div>`).join('')}</div>` : ''}
      </div>
    </div>`;
  $('#drawer').classList.remove('hidden');
  $$('.thumbs img').forEach((t) => (t.onclick = () => {
    $$('.thumbs img').forEach((x) => x.classList.remove('on'));
    t.classList.add('on');
    $('#mainMedia').innerHTML = mediaEl(m[t.dataset.i], ad);
  }));
  $$('.sib').forEach((s) => (s.onclick = () => openAd(s.dataset.id)));
  $('#favBtn').onclick = async () => { await post('/api/fav', { id: ad.id, on: !ad.fav }); openAd(id); };
  const rb = $('#resolveBtn');
  if (rb) rb.onclick = async () => {
    rb.disabled = true;
    rb.textContent = 'Проходим воронку… до 2–3 минут';
    const { job } = await post('/api/resolve', { url: ad.link_url });
    await waitJob(job);
    openAd(id);
  };
  const bd = $('#byDomain');
  if (bd) bd.onclick = () => {
    state.domain = bd.dataset.d;
    $('#drawer').classList.add('hidden');
    switchTab('ads');
  };
}

function mediaEl(m, ad) {
  if (!m) return '<div class="step"><div class="empty">Нет медиа</div></div>';
  if (m.type === 'video') return `<video controls preload="metadata" poster="${esc(local(m.posterLocal) || m.poster || '')}" src="${esc(local(m.local) || m.url)}"></video>`;
  if (m.type === 'preview') return `<div class="step"><div class="empty" style="height:240px">Видео / HTML-объявление — смотреть в&nbsp;<a target="_blank" rel="noopener" href="https://adstransparency.google.com/advertiser/${esc(ad.advertiser_id)}/creative/${esc(ad.ext_id)}?region=${region(ad.country)}">Google</a></div></div>`;
  return `<img src="${esc(local(m.local) || m.url)}" alt="">`;
}

function redirectsList(chainJson) {
  let chain = [];
  try { chain = JSON.parse(chainJson || '[]'); } catch {}
  if (chain.length < 2) return '';
  return `<ul class="redirects">${chain.map((c) => `<li><code>${c.status === 'app' ? 'app' : c.status}</code><span>${esc(c.url)}</span></li>`).join('')}</ul>`;
}

function step(label, domain, title, shot, url) {
  return `<div class="step">
    <header><div class="lbl">${label}</div><div class="dom">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(domain || '—')}</a>` : esc(domain || '—')}</div><div class="ttl" title="${esc(title)}">${esc(title || '')}</div></header>
    ${shot ? `<div class="shot"><img src="${SHOTS}${esc(shot)}" alt=""></div>` : `<div class="empty">Скриншота нет</div>`}
  </div>`;
}

const KIND = { article: 'Преленд', landing: 'Лендинг', quiz: 'Квиз', pricing: 'Тарифы', form: 'Форма', checkout: 'Оплата', app: 'Приложение', leadform: 'Лид-форма Meta', messenger: 'Переписка', whatsapp: 'WhatsApp' };
const END = {
  app: 'заканчивается установкой приложения',
  leadform: 'заявка через форму Meta, без сайта',
  messenger: 'ведёт в переписку',
  whatsapp: 'ведёт в WhatsApp',
  checkout: 'доходит до оплаты',
  form: 'дальше нужна форма — данные не вводим',
  stuck: 'дальше кнопок нет',
  loop: 'дальше воронка повторяется',
  timeout: 'остановились по времени',
  max: 'очень длинная — показаны первые шаги',
};
const stepsOf = (l) => { try { return JSON.parse(l?.steps || '[]'); } catch { return []; } };

// "Лендинг → Квиз ×4 → Форма"
function funnelSummary(steps) {
  const out = [];
  for (const [i, s] of steps.entries()) {
    const k = s.kind === 'landing' && i > 0 ? 'Экран' : KIND[s.kind] || s.kind;
    if (out.length && out[out.length - 1].k === k) out[out.length - 1].n++;
    else out.push({ k, n: 1 });
  }
  return out.map((x) => (x.n > 1 ? `${x.k} ×${x.n}` : x.k)).join(' → ');
}

function stepCard(s, i, total) {
  const head = s.kind === 'quiz' && s.question ? s.question : s.title;
  const extra = [
    s.prices?.length ? `<div class="sprices">${s.prices.slice(0, 4).map((p) => `<span>${esc(p)}</span>`).join('')}</div>` : '',
    s.kind === 'form' && s.fields?.length ? `<div class="sfields">просит: ${esc(s.fields.join(', '))}</div>` : '',
  ].join('');
  return `<div class="fstep k-${esc(s.kind)}">
    <header><div class="lbl"><span>${i + 1}</span>${esc(s.kind === 'landing' && i > 0 ? 'Экран' : KIND[s.kind] || s.kind)}${s.kind === 'quiz' && s.options ? ` · ${s.options} вар.` : ''}</div>
      <div class="dom"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.domain || '')}</a></div>
      <div class="ttl" title="${esc(head)}">${esc(head || '')}</div></header>
    ${s.shot ? `<div class="shot"><img loading="lazy" src="${SHOTS}${esc(s.shot)}" alt=""></div>` : `<div class="empty">${s.kind === 'app' ? esc(s.domain) : 'Скриншота нет'}</div>`}
    ${extra}
    ${s.action && i < total - 1 ? `<div class="saction">нажали ${esc(s.action)}</div>` : ''}
  </div>`;
}

function funnelView(ad, l) {
  if (!ad.link_url) {
    return `<p class="note">${ad.source === 'google' ? `Google показывает только домен рекламодателя${ad.caption ? ` — <b>${esc(ad.caption)}</b>` : ''}, без конкретной посадочной.` : 'У объявления нет внешней ссылки.'}</p>`;
  }
  if (!l || l.status !== 'ok') {
    return `<p class="note">${l?.status === 'error' ? `Прошлая попытка не удалась: ${esc(l.error)}<br>` : ''}Воронка ещё не пройдена.</p>
      <div class="actions"><button class="primary" id="resolveBtn">Пройти воронку</button></div>`;
  }
  let steps = stepsOf(l);
  if (!steps.length) {
    // funnels checked before the step-by-step walk existed
    steps = [{ kind: 'landing', domain: l.final_domain, title: l.title, shot: l.shot, url: l.final_url }];
    if (l.offer_domain) steps.push({ kind: 'landing', domain: l.offer_domain, title: l.offer_title, shot: l.offer_shot, url: l.offer_final_url });
  }
  let trackers = [];
  try { trackers = JSON.parse(l.trackers || '[]'); } catch {}
  const prices = [...new Set(steps.flatMap((s) => s.prices || []))];
  const ct = thumbOf(media(ad)[0]);
  return `
    <div class="fsum"><b>${steps.length} ${plural(steps.length, 'шаг', 'шага', 'шагов')}:</b> ${esc(funnelSummary(steps))}${END[l.end_kind] ? ` <span>· ${END[l.end_kind]}</span>` : ''}</div>
    <div class="fstrip">
      <div class="fstep k-ad"><header><div class="lbl"><span>0</span>Креатив</div><div class="dom">${esc(ad.advertiser)}</div><div class="ttl">${esc(ad.cta || '')} · ${ad.days_running ?? '?'} дн</div></header>
        ${ct ? `<div class="shot" style="background:var(--soft)"><img src="${esc(ct)}" alt=""></div>` : '<div class="empty">—</div>'}</div>
      ${steps.map((s, i) => stepCard(s, i, steps.length)).join('')}
    </div>
    ${prices.length ? `<h3>Цены в воронке</h3><div class="tchips">${prices.map((p) => `<span class="tchip">${esc(p)}</span>`).join('')}</div>` : ''}
    ${trackers.length ? `<h3>Трекинг и оплата</h3><div class="tchips">${trackers.map((t) => `<span class="tchip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${redirectsList(l.chain) ? `<h3>Редиректы до первого экрана</h3>${redirectsList(l.chain)}` : ''}
    <p class="note">Пройдено ${fmtDate(l.checked_at)} с обычного телефона, без прокси гео: в квизах выбираем первый ответ, данные в формы не вводим. Если лендинг за клоакой, будет «белая» страница.</p>
    <div class="actions"><button class="ghost" id="resolveBtn">Пройти заново</button>
      ${steps[0].kind === 'app' ? '' : `<button class="ghost" id="byDomain" data-d="${esc(l.final_domain)}">Все креативы на ${esc(l.final_domain)}</button>`}</div>`;
}

// ---------- funnels ----------
function funnelCard(f) {
  return `<div class="fcard" data-top="${esc(f.top_ad)}">
    <div class="fshots"><div class="${f.shot ? '' : 'none'}">${f.shot ? `<img loading="lazy" src="${SHOTS}${esc(f.shot)}" alt="">` : esc(f.final_domain)}</div>
      <div class="${f.offer_shot ? '' : 'none'}">${f.offer_shot ? `<img loading="lazy" src="${SHOTS}${esc(f.offer_shot)}" alt="">` : esc(END[f.end_kind] || 'один экран')}</div></div>
    <div class="fbody">
      <div class="flow"><span class="d">${esc(f.final_domain)}</span>${f.offer_domain && f.offer_domain !== f.final_domain ? `<span class="arrow">→</span><span class="d off">${esc(f.offer_domain)}</span>` : ''}</div>
      ${f.steps ? `<div class="fpath">${esc(funnelSummary(stepsOf(f)))}${END[f.end_kind] ? ` · <span>${END[f.end_kind]}</span>` : ''}</div>` : `<div class="txt">${esc(f.title || '')}</div>`}
      <div class="fnums"><span><b>${num(f.ads)}</b> ${plural(f.ads, 'креатив', 'креатива', 'креативов')}</span><span>до <b>${f.max_days ?? '?'}</b> дн</span><span><b>${num(f.active || 0)}</b> активных</span></div>
    </div></div>`;
}

function candRow(c) {
  const ad = c.top_ad || {};
  const th = thumbOf(media(ad)[0]);
  const btn = c.job === 'running' ? '<button class="ghost" disabled>Проходим…</button>'
    : c.job === 'queued' ? '<button class="ghost" disabled>В очереди</button>'
    : `<button class="ghost walk" data-url="${esc(c.url)}">${c.failed ? 'Попробовать снова' : 'Пройти воронку'}</button>`;
  return `<div class="cand">
    <div class="cth" data-ad="${esc(ad.id || '')}">${th ? `<img loading="lazy" src="${esc(th)}" alt="">` : ''}</div>
    <div class="cinfo"><div class="ckey">${esc(c.key)}</div>
      <div class="fnums"><span><b>${num(c.ads)}</b> ${plural(c.ads, 'креатив', 'креатива', 'креативов')}</span><span>до <b>${c.max_days}</b> дн</span><span><b>${num(c.active)}</b> активных</span>${c.failed ? '<span style="color:#c0392b">не открылась</span>' : ''}</div></div>
    ${btn}
  </div>`;
}

let candTimer;
async function loadFunnels() {
  const qs = new URLSearchParams(state.comp ? { competitor: state.comp } : {});
  const [rows, cands] = await Promise.all([api('/api/funnels?' + qs), api('/api/funnel-candidates?' + qs)]);
  $('#nFun').textContent = num(rows.length);
  const busy = running() || cands.some((c) => c.job);
  $('#funnels').innerHTML = `
    <h3 class="sec">Лучшие воронки${rows.length ? ` · ${rows.length}` : ''}</h3>
    ${rows.length ? `<div class="funnels">${rows.map(funnelCard).join('')}</div>`
      : `<div class="empty-state">${busy ? 'Проходим лучшие воронки — появятся здесь по мере готовности.' : 'Пройденных воронок пока нет.'}</div>`}
    ${cands.length ? `<h3 class="sec">Остальные связки · ${cands.length}</h3>
      <p class="lead">Автоматически проходим только 5 связок с самыми сильными креативами, чтобы не тратить время. Остальные — по кнопке, если нужно.</p>
      <div class="cands">${cands.map(candRow).join('')}</div>` : ''}`;
  $$('#funnels .fcard').forEach((c) => (c.onclick = () => openAd(c.dataset.top)));
  $$('#funnels .cth').forEach((c) => c.dataset.ad && (c.onclick = () => openAd(c.dataset.ad)));
  $$('#funnels .walk').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    b.textContent = 'В очереди';
    await post('/api/resolve', { url: b.dataset.url });
    loadFunnels();
  }));
  // Keep the list fresh while manually started walks are running.
  clearTimeout(candTimer);
  if (cands.some((c) => c.job) && state.tab === 'funnels') candTimer = setTimeout(loadFunnels, 4000);
}

// ---------- jobs ----------
async function waitJob(id) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const j = (await api('/api/jobs')).find((x) => x.id === id);
    if (!j || j.status === 'done' || j.status === 'error') return j;
  }
}
let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    while (await loadComps()) {
      if (state.offset <= 60) refreshTab();
      if (state.tab !== 'funnels') loadFunnels();
      await new Promise((r) => setTimeout(r, 3000));
    }
    refreshTab();
  } finally {
    polling = false;
  }
}

// ---------- wiring ----------
function refreshTab() {
  if (!state.comp) return;
  if (state.tab === 'ads') loadAds();
  if (state.tab === 'funnels') loadFunnels();
  if (state.tab === 'favs') api('/api/ads?fav=1&limit=200').then(({ rows }) => ($('#favGrid').innerHTML = rows.map(card).join('') || '<div class="empty-state">Отмечайте креативы звёздочкой — здесь будет ваш свайп-файл.</div>'));
}
function switchTab(t) {
  state.tab = t;
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $$('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + t));
  refreshTab();
}
$$('.tabs button').forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
document.addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (c) return openAd(c.dataset.id);
  const stop = e.target.closest('[data-stop]');
  if (stop) {
    stop.disabled = true;
    stop.textContent = stop.classList.contains('stop') ? '…' : 'Останавливаем…';
    return post('/api/cancel', { job: Number(stop.dataset.stop) }).then(() => poll());
  }
  const del = e.target.closest('[data-del]');
  if (del) return removeComp(del.dataset.del);
  const comp = e.target.closest('.comp');
  if (comp) return selectComp(comp.dataset.key);
  if (e.target.closest('#newComp')) return selectComp(null);
  if (e.target.closest('[data-close]')) $('#drawer').classList.add('hidden');
  if (e.target.closest('[data-clear-domain]')) { state.domain = null; loadAds(); }
  const chip = e.target.closest('.chips button');
  if (chip) {
    const group = chip.parentElement;
    $$('button', group).forEach((b) => b.classList.toggle('on', b === chip));
    state.filters[group.dataset.name] = chip.dataset.v;
    loadAds();
  }
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && $('#drawer').classList.add('hidden'));
$('#more').onclick = () => loadAds(true);

let ft;
$('#filters').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(() => loadAds(), 250); });
api('/api/stats').then((st) => {
  $('#filters [name=format]').innerHTML = '<option value="">Любой формат</option>' + st.formats.map((v) => `<option>${esc(v)}</option>`).join('');
});

const geo = mountGeo($('#geoPick'), { value: 'ALL' });
$('#add').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const btn = $('#add button[type=submit]');
  btn.disabled = true;
  try {
    await addCompetitor(f.get('input'), geo.get());
    e.target.input.value = '';
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
};

showView();
loadComps().then((r) => { if (state.comp && !state.comps.some((c) => c.key === state.comp)) selectComp(null); if (state.comp) { refreshTab(); loadFunnels(); } if (r) poll(); });
