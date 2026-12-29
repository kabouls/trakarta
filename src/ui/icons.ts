export type TransitIconKind = 'train' | 'station' | 'track' | 'chevronRight' | 'search' | 'eye';

const SVG_PATHS: Record<TransitIconKind, string> = {
  // Sleek front-view KRL commuter train
  train:
    '<rect x="4" y="3" width="16" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M4 10h16" stroke="currentColor" stroke-width="1.8"/>' +
    '<circle cx="8.5" cy="13.8" r="1.2" fill="currentColor"/>' +
    '<circle cx="15.5" cy="13.8" r="1.2" fill="currentColor"/>' +
    '<path d="M8 17l-2.2 3.5M16 17l2.2 3.5M7.5 19.5h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

  // Classic railway station facade: tall center clock tower + side wings with windows + base (no text)
  station:
    '<path d="M8 5h8v2H8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M6.5 7h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M8 7v13M16 7v13" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="12" cy="11" r="2.1" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M12 10v1.1l.8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>' +
    '<path d="M10.2 20v-4.2h3.6V20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M3 12h5v8H3zM16 12h5v8h-5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M4.6 15h1.8M4.6 17.5h1.8M17.6 15h1.8M17.6 17.5h1.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '<path d="M2 20h20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

  // Parallel railway track with crossties
  track:
    '<path d="M7.5 3v18M16.5 3v18" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
    '<path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

  // Crisp right-pointed chevron
  chevronRight:
    '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',

  // Modern soft magnifying glass
  search:
    '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.1"/>' +
    '<path d="M16 16l4.2 4.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',

  // Crisp eye icon for focusing/highlighting a track lane
  eye:
    '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="2"/>',
};

/**
 * Create a crisp, offline-safe inline SVG icon for trains, stations, tracks, search, or chevrons.
 */
export function createTransitIcon(kind: TransitIconKind, color?: string, size = 14): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = `transit-icon is-${kind}`;
  wrap.setAttribute('aria-hidden', 'true');
  if (color) wrap.style.color = color;
  wrap.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" focusable="false">${SVG_PATHS[kind]}</svg>`;
  return wrap;
}

/**
 * Style 2 (Modern Soft Transit) signature squircle pastel-tinted icon badge.
 */
export function createSquircleIcon(
  kind: Exclude<TransitIconKind, 'chevronRight' | 'search' | 'eye'>,
  color: string,
  size: 'sm' | 'md' | 'lg' = 'md',
): HTMLElement {
  const badge = document.createElement('span');
  badge.className = `icon-squircle is-${size}`;
  badge.style.setProperty('--icon-accent', color);
  badge.setAttribute('aria-hidden', 'true');
  const iconPx = size === 'lg' ? 18 : size === 'md' ? 15 : 12;
  badge.append(createTransitIcon(kind, color, iconPx));
  return badge;
}
