export type TrainMotionIconState = 'STOPPED' | 'TRANSITION' | 'MOVING' | 'OUTSIDE' | 'STANDBY';

/**
 * Global unified train motion state icon:
 * - MOVING:     looping chevron pointing & gliding right (seamless 2-chevron stream)
 * - TRANSITION: blinking standing-still chevron (departing / arriving)
 * - STOPPED:    static standing-still chevron (stopped at station)
 * - STANDBY:    static clock ring (long layover / waiting to re-operate at terminus)
 * - OUTSIDE:    looping chevron pointing left (far upstream outside approach window)
 *
 * Syncs CSS animation phase to `performance.now()` so 1s/2s live DOM refreshes
 * never stutter or reset the animation cycle.
 */
export function createTrainMotionGlyph(state: TrainMotionIconState): HTMLElement {
  const glyph = document.createElement('span');
  glyph.className = `rail-motion-glyph is-${state.toLowerCase()}`;
  glyph.setAttribute('aria-hidden', 'true');

  const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;

  if (state === 'STANDBY') {
    glyph.innerHTML =
      '<svg class="tmg-svg tmg-standby" width="12" height="12" viewBox="0 0 12 12" fill="none">' +
      '<circle cx="6" cy="6" r="4.6" stroke="currentColor" stroke-width="1.4"/>' +
      '<path d="M6 3.5V6L7.8 7.2" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  } else if (state === 'STOPPED') {
    glyph.innerHTML =
      '<svg class="tmg-svg tmg-stopped" width="10" height="12" viewBox="0 0 10 12" fill="none">' +
      '<path d="M3 2.2L7 6L3 9.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  } else if (state === 'TRANSITION') {
    const blinkPhase = (nowSec % 1.0).toFixed(3);
    glyph.style.setProperty('--tmg-blink-phase', `-${blinkPhase}s`);
    glyph.innerHTML =
      '<svg class="tmg-svg tmg-transition" width="10" height="12" viewBox="0 0 10 12" fill="none">' +
      '<path class="tmg-blink" d="M3 2.2L7 6L3 9.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  } else {
    const loopPhase = (nowSec % 1.2).toFixed(3);
    glyph.style.setProperty('--tmg-phase', `-${loopPhase}s`);
    const dirCls = state === 'OUTSIDE' ? ' tmg-left' : '';
    glyph.innerHTML =
      `<svg class="tmg-svg tmg-moving${dirCls}" width="15" height="12" viewBox="0 0 15 12" fill="none">` +
      '<path class="tmg-c1" d="M2.2 2.2L6 6L2.2 9.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="tmg-c2" d="M2.2 2.2L6 6L2.2 9.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  return glyph;
}
