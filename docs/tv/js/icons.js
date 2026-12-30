// The Samsung app's icons (drawn like the Mac's symbols), and a few a browser needs.
var LINE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width=', ROUND = '<path ' + LINE + '"2" d="M12 4.5 A8.5 8.5 0 1 1 4.64 8.75"/><path fill="currentColor" d="M12.6 0.8 V8.2 L7 4.5 Z"/>';
var HEART = 'd="M12 20.6 C6.2 16.2 2.6 13 2.6 8.7 A4.9 4.9 0 0 1 12 6.6 A4.9 4.9 0 0 1 21.4 8.7 C21.4 13 17.8 16.2 12 20.6 Z"/>';
var ICONS = {
  heart: '<path ' + LINE + '"2.2" ' + HEART, hearted: '<path fill="currentColor" ' + HEART,
  play: '<path fill="currentColor" d="M6.5 4.4 V19.6 C6.5 20.6 7.6 21.2 8.5 20.6 L20.2 13 C21 12.5 21 11.5 20.2 11 L8.5 3.4 C7.6 2.8 6.5 3.4 6.5 4.4 Z"/>',
  pause: '<rect fill="currentColor" x="5" y="3.5" width="5" height="17" rx="1.5"/><rect fill="currentColor" x="14" y="3.5" width="5" height="17" rx="1.5"/>',
  next: '<path fill="currentColor" d="M4 5.6 V18.4 C4 19.4 5 20 5.9 19.4 L15.4 13 C16.1 12.5 16.1 11.5 15.4 11 L5.9 4.6 C5 4 4 4.6 4 5.6 Z"/><rect fill="currentColor" x="17.5" y="4.5" width="3" height="15" rx="1.4"/>',
  search: '<path ' + LINE + '"2.6" d="M15.4 15.4 L21 21 M17.3 10.4 A6.9 6.9 0 1 1 3.5 10.4 A6.9 6.9 0 1 1 17.3 10.4"/>',
  settings: '<path fill="currentColor" fill-rule="evenodd" d="M19.36,9.75 L21.95,10.33 L21.95,13.67 L19.36,14.25 L18.80,15.61 L20.2,17.85 L17.85,20.2 L15.61,18.80 L14.25,19.36 L13.67,21.95 L10.33,21.95 L9.75,19.36 L8.39,18.80 L6.15,20.2 L3.8,17.85 L5.20,15.61 L4.64,14.25 L2.05,13.67 L2.05,10.33 L4.64,9.75 L5.20,8.39 L3.8,6.15 L6.15,3.8 L8.39,5.20 L9.75,4.64 L10.33,2.05 L13.67,2.05 L14.25,4.64 L15.61,5.20 L17.85,3.8 L20.2,6.15 L18.80,8.39 Z M12,8.4 A3.6,3.6 0 1,0 12,15.6 A3.6,3.6 0 1,0 12,8.4 Z"/>',
  versions: '<path ' + LINE + '"2" d="M6 9.5 H18 A2 2 0 0 1 20 11.5 V19 A2 2 0 0 1 18 21 H6 A2 2 0 0 1 4 19 V11.5 A2 2 0 0 1 6 9.5 Z M6 6 H18 M8 2.8 H16"/>',
  captions: '<path ' + LINE + '"2" d="M5.5 4 H18.5 Q21.5 4 21.5 7 V14.5 Q21.5 17.5 18.5 17.5 H11.5 L7 21.3 V17.5 H5.5 Q2.5 17.5 2.5 14.5 V7 Q2.5 4 5.5 4 Z M7 9 H13 M16 9 H17 M7 12.8 H8 M11 12.8 H17"/>',
  trailer: '<path ' + LINE + '"2" d="M5.5 4.5 H18.5 Q21.5 4.5 21.5 7.5 V16.5 Q21.5 19.5 18.5 19.5 H5.5 Q2.5 19.5 2.5 16.5 V7.5 Q2.5 4.5 5.5 4.5 Z"/><path fill="currentColor" d="M10 8.4 V15.6 L16 12 Z"/>',
  restart: ROUND, back: ROUND, forward: '<g transform="matrix(-1 0 0 1 24 0)">' + ROUND + '</g>',
  tv: '<path ' + LINE + '"2" d="M5 4.5 H19 A2 2 0 0 1 21 6.5 V15 A2 2 0 0 1 19 17 H5 A2 2 0 0 1 3 15 V6.5 A2 2 0 0 1 5 4.5 Z M8.5 20.5 H15.5"/>',
  globe: '<path ' + LINE + '"2" d="M21 12 A9 9 0 1 1 3 12 A9 9 0 1 1 21 12 M3.5 12 H20.5 M12 3 C16 6.5 16 17.5 12 21 C8 17.5 8 6.5 12 3"/>',
  puzzle: '<path ' + LINE + '"2" d="M3.5 8.5 H7.6 C5.8 3.4 13.2 3.4 11.4 8.5 H15.5 V12.6 C20.6 10.8 20.6 18.2 15.5 16.4 V20.5 H3.5 Z"/>',
  trophy: '<path ' + LINE + '"2" d="M7.5 3.5 H16.5 V10 A4.5 4.5 0 0 1 7.5 10 Z M7.5 5.5 H4 C4 9 5.5 10.6 7.8 10.9 M16.5 5.5 H20 C20 9 18.5 10.6 16.2 10.9 M12 14.5 V20 M8.5 20.5 H15.5"/>',
  plus: '<path ' + LINE + '"2" d="M12 5 V19 M5 12 H19"/>',
  more: '<circle fill="currentColor" cx="4.8" cy="12" r="2.1"/><circle fill="currentColor" cx="12" cy="12" r="2.1"/><circle fill="currentColor" cx="19.2" cy="12" r="2.1"/>',
  check: '<path ' + LINE + '"3.6" d="M4 12.8 L9.6 18.4 L20 6.4"/>',
  chevron: '<path ' + LINE + '"3.4" d="M8 3.5 L16.5 12 L8 20.5"/>',
  choose: '<path ' + LINE + '"2.4" d="M7.5 9 L12 4.5 L16.5 9 M7.5 15 L12 19.5 L16.5 15"/>',
  star: '<path fill="currentColor" d="M12 1.8 L15.1 8.5 L22.4 9.4 L17 14.4 L18.4 21.6 L12 18 L5.6 21.6 L7 14.4 L1.6 9.4 L8.9 8.5 Z"/>',
  bolt: '<path fill="currentColor" d="M14 1.5 L4.5 13.6 H10.6 L9.4 22.5 L19.5 9.8 H13 Z"/>',
  wait: '<path ' + LINE + '"2.2" d="M5.5 3 H18.5 M5.5 21 H18.5 M7.5 3 C7.5 8 10.5 9.5 12 12 C10.5 14.5 7.5 16 7.5 21 M16.5 3 C16.5 8 13.5 9.5 12 12 C13.5 14.5 16.5 16 16.5 21"/>',
  link: '<path ' + LINE + '"2.4" d="M9.5 14.5 L14.5 9.5 M11 6.8 L13.4 4.4 A4.4 4.4 0 0 1 19.6 10.6 L17.2 13 M13 17.2 L10.6 19.6 A4.4 4.4 0 0 1 4.4 13.4 L6.8 11"/>',
  alert: '<path ' + LINE + '"2" d="M21.5 12 A9.5 9.5 0 1 1 2.5 12 A9.5 9.5 0 1 1 21.5 12 M12 7 V13"/><circle fill="currentColor" cx="12" cy="16.6" r="1.4"/>',
  sparkles: '<g transform="translate(0.4 0.3)"><path fill="currentColor" d="M10 3.4 L12.1 9.4 C12.3 10 12.7 10.4 13.3 10.6 L19.2 12.7 L13.3 14.8 C12.7 15 12.3 15.4 12.1 16 L10 22 L7.9 16 C7.7 15.4 7.3 15 6.7 14.8 L0.8 12.7 L6.7 10.6 C7.3 10.4 7.7 10 7.9 9.4 Z M18.6 1.4 L19.6 4.2 L22.4 5.2 L19.6 6.2 L18.6 9 L17.6 6.2 L14.8 5.2 L17.6 4.2 Z"/></g>',
  calendar: '<path ' + LINE + '"2.2" d="M6.5 5.5 H17.5 A2 2 0 0 1 19.5 7.5 V18 A2 2 0 0 1 17.5 20 H6.5 A2 2 0 0 1 4.5 18 V7.5 A2 2 0 0 1 6.5 5.5 Z M4.5 10 H19.5 M8.5 3.5 V7 M15.5 3.5 V7"/>',
  down: '<path ' + LINE + '"2.8" d="M5.5 9 L12 15.5 L18.5 9"/>',
  cycle: '<path ' + LINE + '"2.2" d="M19.5 10 A7.6 7.6 0 0 0 5.6 7.6 M5.5 3.8 V7.8 H9.5 M4.5 14 A7.6 7.6 0 0 0 18.4 16.4 M18.5 20.2 V16.2 H14.5"/>',
  shuffle: '<path ' + LINE + '"2.4" d="M2.5 7 H5.6 C10.6 7 12 17 17 17 H21 M2.5 17 H5.6 C7.4 17 8.7 15.7 9.8 14 M12.8 10 C13.9 8.3 15.2 7 17 7 H21 M18 3.8 L21.3 7 L18 10.2 M18 13.8 L21.3 17 L18 20.2"/>',
  offline: '<path ' + LINE + '"2" d="M2.5 9.2 A14 14 0 0 1 21.5 9.2 M6 13 A9 9 0 0 1 18 13 M9.3 16.6 A4 4 0 0 1 14.7 16.6 M4 3 L20 21"/><circle fill="currentColor" cx="12" cy="19.8" r="1.4"/>',
  volume: '<path fill="currentColor" d="M3 9.2 V14.8 H6.6 L11.6 19 V5 L6.6 9.2 Z"/><path ' + LINE + '"2" d="M15 9 A4.2 4.2 0 0 1 15 15 M17.6 6 A8.4 8.4 0 0 1 17.6 18"/>',
  muted: '<path fill="currentColor" d="M3 9.2 V14.8 H6.6 L11.6 19 V5 L6.6 9.2 Z"/><path ' + LINE + '"2" d="M15.5 9.5 L20.5 14.5 M20.5 9.5 L15.5 14.5"/>',
  full: '<path ' + LINE + '"2.2" d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15"/>',
  unfull: '<path ' + LINE + '"2.2" d="M9 4 V9 H4 M20 9 H15 V4 M15 20 V15 H20 M4 15 H9 V20"/>',
  pip: '<path ' + LINE + '"2" d="M10 19 H5 A2 2 0 0 1 3 17 V7 A2 2 0 0 1 5 5 H19 A2 2 0 0 1 21 7 V10"/><rect fill="currentColor" x="12.5" y="12.5" width="9" height="7" rx="1.5"/>',
  left: '<path ' + LINE + '"3" d="M15.5 4 L7.5 12 L15.5 20"/>',
  close: '<path ' + LINE + '"2.6" d="M5.5 5.5 L18.5 18.5 M18.5 5.5 L5.5 18.5"/>',
  out: '<path ' + LINE + '"2.2" d="M13 4.5 H19.5 V11 M19.5 4.5 L10.5 13.5 M9 5.5 H6 A2 2 0 0 0 4 7.5 V18 A2 2 0 0 0 6 20 H16.5 A2 2 0 0 0 18.5 18 V15"/>'
};

export function svg(name, text) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + (text ? '<text x="12" y="15.8" text-anchor="middle" font-size="7.6" font-weight="700" fill="currentColor">' + text + '</text>' : '') + '</svg>';
}
