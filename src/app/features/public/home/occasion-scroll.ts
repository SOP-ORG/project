/** Reversible scroll motion for decorative layers only. No scroll interception or idle loop. */
export function attachOccasionScroll(
  stage: HTMLElement,
  plane: HTMLElement,
  win: Window,
  doc: Document,
  onProgress?: (progress: number) => void,
): () => void {
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0,
    progress = 0,
    target = 0,
    last = 0,
    dirty = true,
    disposed = false;
  let mobile = win.innerWidth <= 760;
  const clear = () => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    progress = target = 0;
    plane.style.removeProperty('transform');
    plane.style.removeProperty('--scene-progress');
    plane.classList.remove('is-scrolling');
  };
  const tick = (now: number) => {
    frame = 0;
    if (disposed || doc.hidden) return;
    let inView = true;
    if (dirty) {
      const story = stage.closest<HTMLElement>('.hero-story');
      const bounds = (story ?? stage).getBoundingClientRect();
      mobile = win.innerWidth <= 760;
      const distance = story
        ? bounds.height - stage.getBoundingClientRect().height
        : bounds.height * 0.85;
      target = Math.max(0, Math.min(1, -bounds.top / Math.max(1, distance)));
      inView = bounds.bottom > 0 && bounds.top < win.innerHeight;
      dirty = false;
    }
    onProgress?.(target);
    if (reduced.matches) return;
    const dt = Math.min(64, Math.max(1, now - last));
    last = now;
    progress = inView ? progress + (target - progress) * (1 - Math.exp(-dt / 75)) : target;
    const moving = Math.abs(target - progress) > 0.0002;
    if (!moving) progress = target;
    plane.style.setProperty('--scene-progress', String(progress));
    plane.style.transform = `translate3d(0, ${progress * (mobile ? 18 : 44)}px, 0) rotate(${progress * (mobile ? -3 : -7)}deg) scale(${1 + progress * (mobile ? 0.08 : 0.18)})`;
    plane.classList.toggle('is-scrolling', moving && inView);
    if (moving && inView) frame = win.requestAnimationFrame(tick);
  };
  const schedule = () => {
    dirty = true;
    if (disposed || doc.hidden || frame) return;
    last = win.performance.now();
    frame = win.requestAnimationFrame(tick);
  };
  const motion = () => {
    clear();
    schedule();
  };
  const visibility = () => {
    if (doc.hidden) {
      win.cancelAnimationFrame(frame);
      frame = 0;
    } else schedule();
  };
  win.addEventListener('scroll', schedule, { passive: true });
  win.addEventListener('resize', schedule, { passive: true });
  doc.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', motion);
  schedule();
  return () => {
    disposed = true;
    clear();
    win.removeEventListener('scroll', schedule);
    win.removeEventListener('resize', schedule);
    doc.removeEventListener('visibilitychange', visibility);
    reduced.removeEventListener('change', motion);
  };
}
