/** Drawn like those of isoStride: 24 units, thin round lines. */
const PATHS = {
  runs: ['M3 12h4l3-8 4 16 3-8h4'],
  add: ['M12 5v14', 'M5 12h14'],
  settings: ['M5 4v7', 'M5 15v5', 'M12 4v3', 'M12 11v9', 'M19 4v9', 'M19 17v3', 'M2.5 13h5', 'M9.5 9h5', 'M16.5 15h5'],
  storage: ['M4 5h16v11H4z', 'M4 9h16', 'M9 20h6'],
  play: ['M8 5.5v13l10.5-6.5z'],
  pause: ['M8.5 5.5v13', 'M15.5 5.5v13'],
  back: ['M15 6l-6 6 6 6'],
  forward: ['M9 6l6 6-6 6'],
  previousLanding: ['M18 6l-7 6 7 6z', 'M7 6v12'],
  nextLanding: ['M6 6l7 6-7 6z', 'M17 6v12'],
  follow: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2.5v3', 'M12 18.5v3', 'M2.5 12h3', 'M18.5 12h3'],
  measure: ['M3 16.5L16.5 3 21 7.5 7.5 21z', 'M7 12.5l2 2', 'M10 9.5l2 2', 'M13 6.5l2 2'],
  depth: ['M12 3l9 4.5-9 4.5-9-4.5z', 'M3 12l9 4.5 9-4.5', 'M3 16.5L12 21l9-4.5'],
  strobe: ['M5 5v14', 'M10 5v14', 'M15 5v14', 'M20 5v14'],
  download: ['M12 4v11', 'M7.5 11l4.5 4.5 4.5-4.5', 'M5 20h14'],
  runner: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5'],
  trash: ['M5 7h14', 'M9 7V4.5h6V7', 'M7 7l.8 12.5h8.4L17 7', 'M10.5 11v5', 'M13.5 11v5'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  video: ['M3.5 6h12v12h-12z', 'M15.5 10.5l5-3v9l-5-3'],
  compare: ['M3.5 5h7v14h-7z', 'M13.5 5h7v14h-7z'],
  mirror: ['M12 3.5v17', 'M9 7v10H3.5z', 'M15 7v10h5.5z'],
  swap: ['M4 8.5h15', 'M15.5 5L19 8.5 15.5 12', 'M20 15.5H5', 'M8.5 12L5 15.5 8.5 19'],
  edit: ['M5 19l.8-3.8L16 5l3 3L8.8 18.2z'],
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ of: name, size = 18 }: { of: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {PATHS[name].map(d => <path key={d} d={d} />)}
  </svg>
);
