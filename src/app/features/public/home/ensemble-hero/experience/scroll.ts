// @ts-nocheck
/* eslint-disable */
// Free, fluid scrolling.
//
// The wheel drives one continuous eased glide: every notch adds to where the page is heading,
// so scrolling never stops between notches and never snaps. Arrow / Page keys still travel
// category to category. Touch and the scrollbar stay native.
export function createScroller({ stops, reducedMotion = false, signal, onArrive, scope = null }) {
  let raf = 0, last = 0, gliding = false, expected = -1;
  let target = scrollY, cur = scrollY;
  let lastWheel = 0, settlingTo = -1, lastStop = 0;
  let rate = 11;

  const maxY = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const clamp = y => Math.min(maxY(), Math.max(0, y));
  const listen = (el, type, fn, opts) => el.addEventListener(type, fn, { ...opts, signal });
  const storyEnd = () => { const s = stops(); return s[s.length - 1]; };

  function frame(now) {
    raf = 0;
    const dt = Math.min(48, now - (last || now - 16)) / 1000; last = now;
    cur += (target - cur) * (1 - Math.exp(-dt * rate));
    if (Math.abs(target - cur) < .4) cur = target;
    expected = Math.round(cur);
    window.scrollTo(0, cur);
    if (cur !== target) { raf = requestAnimationFrame(frame); return; }
    gliding = false; last = 0;
    if (settlingTo >= 0) { lastStop = settlingTo; const i = settlingTo; settlingTo = -1; onArrive?.(i); }
  }
  function glide(y, speed = 11) {
    target = clamp(y); rate = speed;
    if (reducedMotion) { cur = target; window.scrollTo(0, target); if (settlingTo >= 0) { lastStop = settlingTo; onArrive?.(settlingTo); settlingTo = -1; } return; }
    if (!gliding) { gliding = true; cur = scrollY; }
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function settleTo(i, speed = 7) { const s = stops(); if (s[i] == null) return; settlingTo = i; glide(s[i], speed); }

  function onWheel(e) {
    if (e.ctrlKey || e.defaultPrevented) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (e.target.closest?.('[data-native-scroll]')) return;
    if (scope && !scope.contains(e.target)) return;   // the rest of the page scrolls natively
    let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (!dy) return;
    e.preventDefault();
    dy = Math.sign(dy) * Math.min(Math.abs(dy), 320);   // one hard flick can't fling past the scene
    lastWheel = performance.now(); settlingTo = -1;
    const base = gliding ? target : scrollY;
    glide(base + dy, 7.5);
  }

  function onKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target;
    if (el.closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true], [role=radiogroup], [role=slider], [role=listbox], [role=dialog], [role=menu], .cdk-overlay-container, dialog')) return;
    if (scope) { const r = scope.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= innerHeight) return; }
    const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey);
    const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey);
    if (!down && !up) return;
    if (e.key === ' ' && el.closest?.('button, a')) return;
    const y = gliding ? target : scrollY; const dir = down ? 1 : -1;
    if (y > storyEnd() + 1 || (y >= storyEnd() - 1 && dir > 0)) return;  // native keys in the marketplace
    e.preventDefault();
    const s = stops();
    const i = dir > 0 ? s.findIndex(v => v > y + 2) : findLast(s, v => v < y - 2);
    if (i >= 0) settleTo(i, 9);
  }
  function findLast(a, fn) { for (let i = a.length - 1; i >= 0; i--) if (fn(a[i])) return i; return -1; }

  function onScroll() {
    if (gliding && Math.abs(Math.round(scrollY) - expected) > 3) { gliding = false; settlingTo = -1; cancelAnimationFrame(raf); raf = 0; }
    if (!gliding) { target = cur = scrollY; }
  }

  listen(window, 'wheel', onWheel, { passive: false });
  listen(window, 'keydown', onKey);
  listen(window, 'scroll', onScroll, { passive: true });
  signal.addEventListener('abort', () => cancelAnimationFrame(raf));

  return {
    scrollTo: y => { settlingTo = -1; glide(y, 7); },
    stopAt: i => settleTo(i, 7),
    get stopIndex() { return lastStop; },
  };
}
