/** Small line icons (24 × 24, drawn for this app). Fixed markup only. */
const PATHS = {
  select: '<path d="M5 3l6 17 2.5-6.5L20 11z"/>',
  wall: '<path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6"/>',
  door: '<path d="M6 21V3h12v18M3 21h18M14.5 12h.5"/>',
  window: '<path d="M4 4h16v16H4zM12 4v16M4 12h16"/>',
  furniture: '<path d="M5 11V7a2 2 0 012-2h10a2 2 0 012 2v4M3 11h4v3h10v-3h4v7H3zM6 18v2M18 18v2"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  light: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 11c.8.6 1 1.3 1 2h5c0-.7.2-1.4 1-2A6 6 0 0012 3z"/>',
  import: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16"/>',
  man: '<circle cx="12" cy="5" r="2.5"/><path d="M8 21v-6H7l1-6h8l1 6h-1v6M12 15v6"/>',
  woman: '<circle cx="12" cy="5" r="2.5"/><path d="M10 9h4l3 8H7zM10 17v4M14 17v4"/>',
  child: '<circle cx="12" cy="9" r="2.5"/><path d="M9 21v-4l-1-4h8l-1 4v4M12 18v3"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M18 8v6M15 11h6"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3"/>',
  newRoom: '<path d="M5 3h9l5 5v13H5zM12 11v6M9 14h6"/>',
  rooms: '<path d="M3 7V5h6l2 2h10v12H3z"/>',
  save: '<path d="M12 4v11M8 11l4 4 4-4M4 19h16"/>',
  open: '<path d="M12 15V4M8 8l4-4 4 4M4 19h16"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 113.5 2.3c-.8.4-1 .9-1 1.7M12 17h.01"/>',
};
export type IconName = keyof typeof PATHS;

/** Put an icon before a button's label. The label stays as its accessible name. */
export function iconButton(b: HTMLElement, icon: IconName, label = b.textContent ?? ''): void {
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[icon]}</svg>`;
  b.append(Object.assign(document.createElement('span'), { textContent: label }));
  b.setAttribute('aria-label', label);
}
