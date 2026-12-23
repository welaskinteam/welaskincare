const paths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  product: <><path d="M8 4h8l1 3v13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7l1-3Z" /><path d="M7 8h10M10 4V2h4v2M10 12h4" /></>,
  routine: <><path d="M0 0h24v24H0z" fill="none" stroke="none" /><g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1.955 12.368h6.86a.98.98 0 0 1 .98.98v8.82c0 .27-.22.49-.49.49h-7.84a.49.49 0 0 1-.49-.49v-8.82a.98.98 0 0 1 .98-.98m12.74-1.47h7.84s.49 0 .49.49v10.78s0 .49-.49.49h-7.84s-.49 0-.49-.49v-10.78s0-.49.49-.49" /><path d="M2.445 12.368V2.078a.735.735 0 0 1 1.176-.588l4.116 3.087c.37.277.588.713.588 1.176v6.615m-4.41 7.35h2.94m7.35-2.94h8.82m-8.82 2.94h8.82" /></g></>,
  customers: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5" /></>,
  chart: <><path d="M4 19V11M10 19V5M16 19v-6M22 19H2" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
  add: <><path d="M12 5v14M5 12h14" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  shield: <><path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3Z" /><path d="m9 12 2 2 4-4" /></>,
};

export default function AdminIcon({ name, size = 20, className = "" }) {
  return (
    <svg
      className={`admin-svg ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.grid}
    </svg>
  );
}
