// @ts-nocheck
/* eslint-disable */
import { HeroExperience, webglAvailable, CATEGORIES, EVENTS } from './hero';
import { UI } from './data/content';
import { setSceneLang } from './engine/i18n';
import { createScroller } from './scroll';

/** @param {{ lang: 'ar'|'en', assetBase?: string, go: (target: string) => void }} options */
export function mountExperience(host, options) {
  const { assetBase = '', go } = options;
  const $ = selector => host.querySelector(selector);
  const scope = new AbortController();
  const { signal } = scope;
  const timers = new Set();
  function schedule(callback, delay) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      callback();
    }, delay);
    timers.add(id);
    return id;
  }
  function cancel(id) {
    timers.delete(id);
    window.clearTimeout(id);
  }
  function listen(target, type, callback, options) {
    target.addEventListener(type, callback, { ...options, signal });
  }
  const html = document.documentElement;
  let lang = options.lang === 'ar' ? 'ar' : 'en';
  const t = (k) => k.split('.').reduce((o, p) => o?.[p], UI[lang]) ?? '';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const story = $('#story'), pin = $('#pin');
  const heroTitle = $('#copy h1');
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hero = null, chapter = 0, eventId = 'gala', playing = false, playTimer = null;
  try { const h = location.hash.slice(1); if (EVENTS.some(e => e.id === h)) eventId = h; } catch { }
  const CH = CATEGORIES.length;

  // ---------- static content
  function renderText() {
    host.querySelectorAll('[data-i]').forEach(el => { if (el !== heroTitle) el.textContent = t(el.dataset.i); });
    if (titleShown) renderLettering(heroTitle, t('h1')); else heroTitle.textContent = t('h1');
    $('#styleSeg').querySelectorAll('button').forEach((b, i) => b.textContent = UI[lang].styles[i]);
    $('#stops').setAttribute('aria-label', t('stops'));
    renderOccasions(); renderStops(); renderChapter(true);
    if (playing) $('#playText').textContent = t('pause');
  }
  function renderLettering(element, text) {
    if (rm) {
      element.textContent = text;
      return;
    }
    const accessible = document.createElement('span');
    accessible.className = 'sr';
    accessible.textContent = text;
    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');

    let step = 0;
    for (const word of text.split(/(\s+)/)) {
      if (!word.trim()) {
        visual.append(word);
        continue;
      }
      const group = document.createElement('span');
      group.className = 'hero-letter-word';
      // Arabic letters must stay connected so the browser can shape each word.
      for (const value of lang === 'ar' ? [word] : Array.from(word)) {
        const unit = document.createElement('span');
        unit.className = 'hero-letter-unit';
        unit.style.setProperty('--letter-delay', step++ * 34 + 'ms');
        const stroke = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        stroke.setAttribute('viewBox', '0 0 28 14');
        stroke.setAttribute('preserveAspectRatio', 'none');
        stroke.setAttribute('class', 'hero-letter-stroke');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M1 8 Q7 2 14 8 T27 8');
        path.setAttribute('pathLength', '1');
        stroke.append(path);
        const glyph = document.createElement('span');
        glyph.className = 'hero-letter-glyph';
        glyph.textContent = value;
        unit.append(stroke, glyph);
        group.append(unit);
      }
      visual.append(group);
    }
    element.replaceChildren(accessible, visual);
    const frame = pin.getBoundingClientRect();
    const originX = frame.left + Math.max(20, frame.width * .04);
    const originY = frame.top + 92;
    for (const unit of visual.querySelectorAll('.hero-letter-unit')) {
      const box = unit.getBoundingClientRect();
      unit.style.setProperty('--letter-in-x', (originX - box.left) + 'px');
      unit.style.setProperty('--letter-in-y', (originY - box.top) + 'px');
    }
  }

  function renderOccasions() {
    $('#occ').innerHTML = EVENTS.map((e, i) => `<button type="button" role="radio" aria-checked="${e.id === eventId}" tabindex="${e.id === eventId ? 0 : -1}" data-ev="${e.id}" style="--i:${i}"><b>${esc(e[lang].name)}</b><i>${esc(e[lang].line)}</i></button>`).join('');
    $('#occCurrent').textContent = EVENTS.find(e => e.id === eventId)?.[lang].name ?? '';
  }
  function renderStops() {
    $('#stops').innerHTML = CATEGORIES.slice(1).map((c, n) => `<button type="button" data-ch="${n + 1}" aria-label="${esc(c[lang].name)}"><i></i></button>`).join('');
  }
  let lastCh = -1;
  function renderChapter(force) {
    const c = CATEGORIES[chapter]; if (!c) return;
    if (!force && lastCh === chapter) return; lastCh = chapter;
    if (!force && !rm) { pin.classList.remove('landed'); void pin.offsetWidth; pin.classList.add('landed'); }
    $('#chapter-status').textContent = c[lang].name;
    $('#stops').querySelectorAll('button').forEach(b => +b.dataset.ch === chapter ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    $('#featured-num').textContent = String(Math.max(1, chapter)).padStart(2, '0');
    $('#featured-total').textContent = String(CH - 1).padStart(2, '0');
    pin.classList.toggle('planning', chapter >= CH - 2);
    $('#planner-panel').classList.toggle('on', chapter >= CH - 2);
    if (chapter >= CH - 2 && hero) { const st = hero.planStats(); if (st) { $('#rTables').textContent = st.tables; $('#rSeats').textContent = st.seats; } }
    pin.classList.toggle('wide', chapter >= 4);
  }

  // ---------- scroll → chapter
  function scrollChapter() {
    const r = story.getBoundingClientRect(); const total = story.offsetHeight - innerHeight;
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, total)));
    return { p, ch: Math.min(CH - 1, 1 + Math.floor(p * (CH - 1) * 0.999)) };
  }
  function chapterTop(i) { if (i <= 1) return 0; const total = story.offsetHeight - innerHeight; return story.offsetTop + Math.max(0, (i - 1 + 0.5) / (CH - 1)) * total; }
  // one resting point per category, then the top of the marketplace
  const stops = () => [...CATEGORIES.slice(1).map((_, n) => chapterTop(n + 1)), story.offsetTop + story.offsetHeight - innerHeight];
  const scroller = createScroller({ stops, reducedMotion: rm, signal, scope: story, onArrive: i => {
    if (i >= CH - 1) return;
    pin.classList.remove('landed'); void pin.offsetWidth; pin.classList.add('landed');
  } });
  let introDone = false;
  function onScroll() {
    if (!hero) return; const { p, ch } = scrollChapter();
    if (!introDone && p < 0.01) return;
    const target = introDone ? ch : Math.max(ch, chapter);
    if (target !== chapter) { chapter = target; hero.goToChapter(chapter); renderChapter(); }
    hero.setActive(story.getBoundingClientRect().bottom > 0);
  }

  // ---------- occasion selection
  function setEvent(id, focus) {
    if (!EVENTS.some(e => e.id === id) || id === eventId && !focus) return;
    eventId = id; renderOccasions();
    if (focus) $(`#occ [data-ev="${id}"]`)?.focus();
    hero?.setEvent(id); schedule(() => { if (chapter >= CH - 2 && hero) { const st = hero.planStats(); if (st) { $('#rTables').textContent = st.tables; $('#rSeats').textContent = st.seats; } } }, 50);
  }
  // the occasion picker is a closed tab until asked for
  const occTab = $('#occTab'), occToggle = $('#occToggle');
  function setOccOpen(open, focus) {
    occTab.classList.toggle('open', open); occToggle.setAttribute('aria-expanded', open);
    if (open && focus) $('#occ [aria-checked="true"]')?.focus({ preventScroll: true });
    if (!open && focus) occToggle.focus({ preventScroll: true });
  }
  listen(occToggle, 'click', () => setOccOpen(!occTab.classList.contains('open'), true));
  listen(document, 'pointerdown', e => { if (!occTab.contains(e.target)) setOccOpen(false); });
  listen(occTab, 'keydown', e => { if (e.key === 'Escape' && occTab.classList.contains('open')) { e.stopPropagation(); setOccOpen(false, true); } });
  listen($('#occ'), 'click', e => { const b = e.target.closest('[data-ev]'); if (b) { setEvent(b.dataset.ev); schedule(() => setOccOpen(false), 260); } });
  listen($('#occ'), 'keydown', e => {
    const i = EVENTS.findIndex(x => x.id === eventId); const fwd = html.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = html.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let n = null; if (e.key === fwd || e.key === 'ArrowDown') n = (i + 1) % EVENTS.length; if (e.key === back || e.key === 'ArrowUp') n = (i - 1 + EVENTS.length) % EVENTS.length;
    if (n !== null) { e.preventDefault(); setEvent(EVENTS[n].id, true);  }
  });

  // ---------- chapter jumps (planner and tour)
  function jumpTo(i) { introDone = true; scroller.stopAt(Math.max(1, i) - 1); }
  listen($('#stops'), 'click', e => { const b = e.target.closest('[data-ch]'); if (b) { stopPlay(); jumpTo(+b.dataset.ch); } });
  listen(host, 'click', e => { const a = e.target.closest('a[data-go]'); if (a) { e.preventDefault(); stopPlay(); go(a.dataset.go); } });
  function stopPlay() { if (!playing) return; playing = false; cancel(playTimer); $('#play').setAttribute('aria-pressed', 'false'); $('#playText').textContent = t('play'); }
  function tick() {
    if (!playing) return; const next = chapter + 1;
    if (next >= CH) { // after the tour, cycle occasions on the full scene
      const i = EVENTS.findIndex(e => e.id === eventId); setEvent(EVENTS[(i + 1) % EVENTS.length].id); playTimer = schedule(tick, 6500); return;
    }
    jumpTo(next); playTimer = schedule(tick, next >= 4 ? 4800 : 4000);
  }
  listen($('#play'), 'click', () => { if (playing) return stopPlay(); playing = true; $('#play').setAttribute('aria-pressed', 'true'); $('#playText').textContent = t('pause'); if (chapter >= CH - 1) jumpTo(1); playTimer = schedule(tick, 400); });
  ['wheel', 'touchstart', 'keydown'].forEach(ev => listen(window, ev, e => { if (playing && !(e.target.closest && e.target.closest('#play'))) stopPlay(); }, { passive: true }));

  // ---------- language
  function setLanguage(next) { next = next === 'ar' ? 'ar' : 'en'; if (next === lang) return; lang = next; setSceneLang(lang); renderText(); featuredContent = ''; requestAnimationFrame(() => { if (!signal.aborted) hero?.setLanguageDirection(); }); }

  // ---------- planner
  const gIn = $('#guests');
  function updatePlan() { if (!hero) return; const r = hero.setGuests(+gIn.value); if (r) { $('#rTables').textContent = r.tables; $('#rSeats').textContent = r.seats; } }
  let planT; listen(gIn, 'input', () => { $('#gOut').textContent = gIn.value; cancel(planT); planT = schedule(updatePlan, 220); });
  listen($('#styleSeg'), 'click', e => { const b = e.target.closest('button'); if (!b) return; $('#styleSeg').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); const map = { wedding: ['wedding', 'gala', 'outdoor'], conference: ['conference', 'exhibition', 'outdoor'], birthday: ['birthday', 'concert', 'outdoor'], gala: ['gala', 'wedding', 'outdoor'], outdoor: ['wedding', 'concert', 'outdoor'], concert: ['gala', 'concert', 'outdoor'], exhibition: ['conference', 'exhibition', 'outdoor'], graduation: ['graduation', 'gala', 'outdoor'] }; const next = map[eventId]?.[+b.dataset.s]; if (next && next !== eventId) setEvent(next); });

  // ---------- featured item
  const canvas = $('#scene');
  const feature = $('#featured-item');
  const card = $('.featured-card');
  const marker = $('.featured-marker');
  const copy = $('#copy');
  const titleHoldMs = 4500;
  let openingReady = false, openingClosing = false;

  function dismissOpeningCopy() {
    if (openingClosing) return;
    openingClosing = true;
    copy.classList.add('leaving');
    if (rm) copy.hidden = true;
    else schedule(() => { copy.hidden = true; }, 360);
  }

  let featuredContent = '';

  function updateFeaturedItem() {
    const category = CATEGORIES[chapter];
    // point as soon as the category starts arriving, at where its piece lands
    const anchor = clearAnchor(hero.anchors(category.id, 0.02));
    if (anchor && chapter >= 1 && openingReady) dismissOpeningCopy();
    feature.hidden = !copy.hidden;
    pin.classList.toggle('touring', !feature.hidden);
    if (feature.hidden) { hideArrow(); return; }

    const key = category.id + ':' + lang;
    const fresh = key !== featuredContent;
    if (fresh) {
      featuredContent = key;
      feature.href = category.href;
      renderLettering($('#featured-title'), category[lang].name);
      $('#featured-description').textContent = category[lang].items;
      if (!rm) {
        card.animate([
          { opacity: 0, transform: 'translateY(-43%)' },
          { opacity: 1, transform: 'translateY(-50%)' },
        ], { duration: 380, easing: 'ease-out' });
      }
    }

    marker.hidden = !anchor;
    if (anchor) {
      feature.style.setProperty('--marker-x', anchor.x.toFixed(1) + 'px');
      feature.style.setProperty('--marker-y', anchor.y.toFixed(1) + 'px');
    }
    pointAt(anchor, fresh);
  }

  // the first anchor that isn't hidden behind the copy, the planner, the navbar or the bottom bar
  function clearAnchor(list) {
    if (!list.length) return null;
    const frame = pin.getBoundingClientRect(); const rtl = html.dir === 'rtl';
    const c = (card.offsetWidth ? card : copy).getBoundingClientRect(); const edge = (rtl ? c.left : c.right) - frame.left;
    const plan = $('#planner-panel'); const p = plan.classList.contains('on') ? plan.getBoundingClientRect() : null;
    const ok = a => (rtl ? a.x < edge - 50 : a.x > edge + 50) && a.y > 88 && a.y < frame.height - 84
      && a.x > 30 && a.x < frame.width - 30
      && !(p && a.x > p.left - frame.left - 24 && a.x < p.right - frame.left + 24 && a.y > p.top - frame.top - 24 && a.y < p.bottom - frame.top + 24);
    return list.find(ok) || null;
  }

  // ---------- hand-drawn arrow from each category's name to the thing it names in the scene
  const arrowLine = $('#title-arrow .ta-line'), arrowHead = $('#title-arrow .ta-head');
  let arrowEnd = null, arrowFor = '';
  function hideArrow() { arrowFor = ''; pin.classList.remove('arrowing'); }
  function pointAt(anchor, fresh) {
    if (rm || !anchor) { hideArrow(); return; }
    const frame = pin.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents($('#featured-title'));
    const lines = range.getClientRects(); const box = lines[lines.length - 1];
    if (!box) return;
    const rtl = html.dir === 'rtl';
    const S = { x: (rtl ? box.left - 14 : box.right + 14) - frame.left, y: box.top - frame.top + box.height * .55 };
    // only point forward, away from the copy; behind the card would read as clutter
    if (rtl ? anchor.x > S.x - 50 : anchor.x < S.x + 50) { hideArrow(); return; }
    if (fresh || !arrowEnd || arrowFor !== featuredContent) arrowEnd = { x: anchor.x, y: anchor.y };
    else { arrowEnd.x += (anchor.x - arrowEnd.x) * .25; arrowEnd.y += (anchor.y - arrowEnd.y) * .25; }
    let dx = arrowEnd.x - S.x, dy = arrowEnd.y - S.y; const L = Math.hypot(dx, dy) || 1;
    const E = { x: arrowEnd.x - dx / L * 30, y: arrowEnd.y - dy / L * 30 }; // stop at the marker's halo
    if (!Number.isFinite(S.x + S.y + E.x + E.y)) return;
    dx = E.x - S.x; dy = E.y - S.y; const D = Math.hypot(dx, dy) || 1;
    let vx = dy / D, vy = -dx / D; if (vy > 0) { vx = -vx; vy = -vy; }
    const bow = Math.min(90, D * .28);
    const c1 = { x: S.x + dx * .3 + vx * bow, y: S.y + dy * .3 + vy * bow };
    const c2 = { x: S.x + dx * .75 + vx * bow * .9, y: S.y + dy * .75 + vy * bow * .9 };
    const f = v => v.x.toFixed(1) + ' ' + v.y.toFixed(1);
    arrowLine.setAttribute('d', `M${f(S)} C${f(c1)} ${f(c2)} ${f(E)}`);
    let tx = E.x - c2.x, ty = E.y - c2.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const head = a => { const c = Math.cos(a), sn = Math.sin(a); return `${(E.x - (tx * c - ty * sn) * 13).toFixed(1)} ${(E.y - (tx * sn + ty * c) * 13).toFixed(1)}`; };
    arrowHead.setAttribute('d', `M${head(.5)} L${f(E)} L${head(-.5)}`);
    if (arrowFor !== featuredContent) { // a new category draws a new stroke
      arrowFor = featuredContent;
      pin.classList.remove('arrowing'); void pin.offsetWidth; pin.classList.add('arrowing');
    }
  }

  let titleShown = false, revealed = false;
  function reveal() {
    if (revealed || signal.aborted) return; revealed = true;
    schedule(() => {
      titleShown = true; copy.classList.remove('waiting');
      renderLettering(heroTitle, t('h1'));
    }, 0);
  }
  schedule(reveal, 3200); // never keep the title back for a slow network

  function openCategory(cat) { stopPlay(); go(CATEGORIES.find(c => c.id === cat)?.href ?? '/products'); }

  listen(feature, 'click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openCategory(CATEGORIES[chapter].id);
  });
  listen(canvas, 'click', event => {
    const hit = hero?.pick(event.clientX, event.clientY);
    if (hit?.cat === CATEGORIES[chapter].id) openCategory(hit.cat);
  });


  // ---------- boot
  renderText();
  const gl = webglAvailable();
  if (!gl) { reveal(); $('#loader').textContent = t('noGL'); $('#scene').remove(); $('#play').remove(); $('#story').style.height = '100svh'; }
  if (gl) try {
    const q = new URLSearchParams(location.search).get('quality');
    setSceneLang(lang);
    hero = new HeroExperience(canvas, { assetBase, event: eventId, reducedMotion: rm, quality: ['low', 'mid', 'high'].includes(q) ? q : null });
    hero.on('progress', p => { const lb = $('#loadbar'); if (lb) lb.style.width = Math.round(p.loaded / Math.max(1, p.total) * 100) + '%'; });
    hero.on('frame', updateFeaturedItem);
    hero.on('chapter', i => { chapter = i; renderChapter(); });
    hero.init().then(() => {
      if (signal.aborted) return;
      $('#poster').style.opacity = 0; $('#loader').style.opacity = 0; schedule(() => $('#loader').remove(), 700);
      reveal();
      // the scene starts with delivery, then furnishes itself: alive from the first second
      schedule(() => { if (chapter < 1) { chapter = 1; hero.goToChapter(1); renderChapter(); } introDone = true; onScroll(); }, rm ? 0 : 1900);
      schedule(() => { openingReady = true; }, titleHoldMs);
      onScroll();
    }).catch(err => { if (!signal.aborted) { console.error(err); reveal(); $('#loader').textContent = t('noGL'); } });
  } catch (err) { console.error(err); reveal(); $('#loader').textContent = t('noGL'); }
  listen(window, 'scroll', onScroll, { passive: true });
  return { setLanguage, dispose: () => {
    scope.abort();
    timers.forEach(cancel);
    hero?.dispose();
    hero = null;
  }};
}
