import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { playerOf, type SeasonData } from '../data/model';
import { sleeper } from '../api/sleeper';

export function Card({ title, subtitle, children, right, className = '' }: {
  title?: ReactNode; subtitle?: ReactNode; children: ReactNode; right?: ReactNode; className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h3 className="text-[15px] font-semibold text-[var(--text)]">{title}</h3>}
            {subtitle && <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-[var(--text-2)]">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="text-xs uppercase tracking-wide text-[var(--text-2)]">{label}</div>
      <div className={`num mt-1 text-2xl font-semibold ${tone === 'good' ? 'text-[var(--good)]' : tone === 'bad' ? 'text-[var(--bad)]' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-[var(--text-2)]">{sub}</div>}
    </div>
  );
}

export function Grid({ cols = 2, children }: { cols?: 1 | 2 | 3 | 4; children: ReactNode }) {
  const c = { 1: 'grid-cols-1', 2: 'grid-cols-1 xl:grid-cols-2', 3: 'grid-cols-1 lg:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[cols];
  return <div className={`grid gap-4 ${c}`}>{children}</div>;
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--text-2)]">{children}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--text-2)]">{children}</div>;
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  /** Value used for sorting; omit to make the column unsortable. */
  sort?: (row: T) => number | string;
  align?: 'left' | 'right';
  title?: string;
}

export function DataTable<T>({ rows, columns, initialSort, limit, step = 20, dense, wrap }: {
  rows: T[]; columns: Column<T>[]; initialSort?: { key: string; dir: 'asc' | 'desc' }; limit?: number;
  /** With `limit`: how many more rows each click on "Show more" reveals (default 20). */
  step?: number; dense?: boolean;
  /** Let headers and cells wrap so the table fits its container; it only scrolls sideways if it truly cannot (very narrow screens). */
  wrap?: boolean;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [extra, setExtra] = useState(0);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);
  const shown = limit ? sorted.slice(0, limit + extra) : sorted;
  const remaining = rows.length - shown.length;
  const pad = wrap ? (dense ? 'px-1 py-1 sm:px-2' : 'px-1.5 py-1.5 sm:px-3') : dense ? 'px-2 py-1' : 'px-3 py-1.5';
  const nowrap = wrap ? '' : 'whitespace-nowrap';
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-[var(--border)] text-xs text-[var(--text-2)]">
            {columns.map((c) => (
              <th key={c.key} title={c.title} className={`${pad} font-medium ${c.align === 'right' ? 'text-right' : ''} ${nowrap} ${wrap ? 'align-bottom leading-tight' : ''}`}>
                {c.sort ? (
                  <button
                    className={`inline-flex items-center gap-1 hover:text-[var(--text)] ${wrap ? 'text-inherit' : ''}`}
                    onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key: c.key, dir: 'desc' }))}
                  >
                    {c.header}
                    <span aria-hidden className="text-[10px]">{sort?.key === c.key ? (sort.dir === 'desc' ? '▼' : '▲') : ''}</span>
                  </button>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className="border-b border-[var(--border)]/60 last:border-0 hover:bg-[var(--surface-2)]">
              {columns.map((c) => (
                <td key={c.key} className={`${pad} num ${c.align === 'right' ? 'text-right' : ''} ${nowrap}`}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {limit && rows.length > limit && (
        <div className="mt-2 flex items-center gap-3 text-xs">
          {remaining > 0 && (
            <button className="text-[var(--accent)] hover:underline" onClick={() => setExtra((n) => n + step)}>
              Show {Math.min(step, remaining)} more
            </button>
          )}
          {extra > 0 && <button className="text-[var(--accent)] hover:underline" onClick={() => setExtra(0)}>Show fewer</button>}
          <span className="text-[var(--text-2)]">Showing {shown.length} of {rows.length}</span>
        </div>
      )}
    </div>
  );
}

export function TeamLabel({ d, id }: { d: Pick<SeasonData, 'teamById'>; id: number | null | undefined }) {
  if (id == null) return <span className="text-[var(--text-2)]">–</span>;
  const t = d.teamById.get(id);
  const url = sleeper.avatarUrl(t?.avatar);
  return (
    <span className="inline-flex items-center gap-2">
      {url ? <img src={url} alt="" className="h-5 w-5 rounded-full" loading="lazy" /> : (
        <span className="grid h-5 w-5 place-items-center rounded-full bg-[var(--surface-2)] text-[10px] text-[var(--text-2)]">{(t?.name ?? '?').slice(0, 1)}</span>
      )}
      <span>{t?.name ?? `Team ${id}`}</span>
    </span>
  );
}

export function PlayerLabel({ d, id }: { d: Pick<SeasonData, 'players'>; id: string }) {
  const p = playerOf(d, id);
  return (
    <span>
      {p.name} <span className="text-xs text-[var(--text-2)]">{p.pos} · {p.team}</span>
    </span>
  );
}

/**
 * Labelled dropdown used everywhere a single choice is needed. It is a native <select> (so it stays
 * keyboard and screen-reader friendly and opens a proper list on phones) wrapped in a bordered field
 * with an inline caption, a chevron, a hover state and a focus ring.
 */
export function Select<T extends string | number>({ label, value, onChange, options, disabled, width = 220 }: {
  label: string; value: T; onChange: (v: T) => void;
  options: { value: T; label: string }[]; disabled?: boolean;
  /** Max width in px of the selected text; longer names are truncated. */
  width?: number;
}) {
  return (
    <label className={`group relative inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-1 pl-3 pr-2 text-xs transition-colors focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/30 ${disabled ? 'opacity-50' : 'hover:border-[#4a4a4a]'}`}>
      <span className="select-none whitespace-nowrap text-[11px] font-medium uppercase tracking-wide text-[var(--text-2)]">{label}</span>
      <select
        disabled={disabled}
        aria-label={label}
        value={String(value)}
        onChange={(e) => {
          const o = options.find((x) => String(x.value) === e.target.value);
          if (o) onChange(o.value);
        }}
        style={{ maxWidth: width }}
        className="cursor-pointer appearance-none truncate bg-transparent py-0.5 pr-5 text-[13px] font-medium text-[var(--text)] outline-none disabled:cursor-not-allowed"
      >
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
      <svg aria-hidden viewBox="0 0 12 12" className="pointer-events-none absolute right-2.5 h-3 w-3 text-[var(--text-2)] transition-colors group-hover:text-[var(--text)]">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <div role="group" className="inline-flex overflow-hidden rounded-lg border border-[var(--border)]">
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1 text-xs ${o.value === value ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)]'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A panel positioned next to an anchor element, rendered in a portal on <body> so no scrolling or
 * overflow:hidden ancestor can clip it. It is measured after mount, then clamped to the viewport and
 * flipped above the anchor when there is no room below.
 */
export function Floating({ anchor, align = 'center', className = '', minWidth, children, panelRef }: {
  anchor: HTMLElement; align?: 'center' | 'start'; className?: string; minWidth?: number; children: ReactNode;
  panelRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const ref = panelRef ?? inner;
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', top: 0, left: 0, visibility: 'hidden' });
  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = align === 'center' ? r.left + r.width / 2 - w / 2 : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    // Hide the panel while its anchor is scrolled out of view.
    const offscreen = r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth;
    setStyle({ position: 'fixed', top, left, visibility: offscreen ? 'hidden' : 'visible', minWidth: minWidth ? Math.max(minWidth, r.width) : undefined });
  }, [anchor, align, minWidth, ref]);
  useLayoutEffect(place, [place, children]);
  // Follow the anchor when the page or any scroll container moves, or the window resizes.
  useEffect(() => {
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [place]);
  return createPortal(<div ref={ref} style={style} className={`z-50 ${className}`}>{children}</div>, document.body);
}

/**
 * Dotted-underlined text that shows a popover with extra detail on hover, keyboard focus or tap.
 * (The browser's native `title` tooltip is too slow and unreliable, and never shows on touch screens.)
 * Renders plain text when there is nothing to show.
 */
export function Hover({ title, children }: { title?: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  if (!title) return <>{children}</>;
  return (
    <>
      <span
        ref={ref}
        tabIndex={0}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        className="cursor-help underline decoration-dotted decoration-[var(--text-2)] underline-offset-4"
      >
        {children}
      </span>
      {open && ref.current && (
        <Floating anchor={ref.current} className="pointer-events-none max-w-[320px]">
          <div id={id} role="tooltip" className="whitespace-pre-line rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left text-xs leading-relaxed text-[var(--text)] shadow-xl shadow-black/50">
            {title}
          </div>
        </Floating>
      )}
    </>
  );
}

export function Delta({ v, d = 1, suffix = '' }: { v: number; d?: number; suffix?: string }) {
  const tone = v > 0.05 ? 'text-[var(--good)]' : v < -0.05 ? 'text-[var(--bad)]' : 'text-[var(--text-2)]';
  const icon = v > 0.05 ? '▲' : v < -0.05 ? '▼' : '•';
  return <span className={tone}><span aria-hidden className="mr-1 text-[10px]">{icon}</span>{v > 0 ? '+' : ''}{v.toFixed(d)}{suffix}</span>;
}
