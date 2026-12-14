import { X } from 'lucide-react';
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { parseNum } from '../lib/num';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none select-none',
        size === 'sm' && 'h-8 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-[15px]',
        size === 'lg' && 'h-14 px-6 text-lg',
        variant === 'primary' && 'bg-accent text-accent-ink hover:brightness-110',
        variant === 'secondary' && 'bg-surface-2 text-zinc-100 hover:bg-zinc-700',
        variant === 'ghost' && 'text-zinc-300 hover:bg-surface-2',
        variant === 'danger' && 'bg-red-500/15 text-danger hover:bg-red-500/25',
        className,
      )}
    />
  );
}

export function IconButton({ className, label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-surface-2 active:scale-95 disabled:opacity-30',
        className,
      )}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        'h-11 w-full rounded-xl border border-line bg-bg px-3 text-[15px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-accent',
        className,
      )}
    />
  );
}

/** Number input that emits `undefined` for empty values. */
export function NumberInput({
  value,
  onValue,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number | undefined;
  onValue: (v: number | undefined) => void;
}) {
  // Text field + local draft so a Brazilian keyboard's decimal comma works ("80,6", and "80," while typing).
  const show = (v: number | undefined) => (v == null || !Number.isFinite(v) ? '' : String(v).replace('.', ','));
  const [text, setText] = useState(() => show(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(show(value));
  }, [value, focused]);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.,-]/g, '');
        setText(raw);
        onValue(raw.trim() === '' ? undefined : parseNum(raw));
      }}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      className={cx(
        'h-10 w-full rounded-lg border border-line bg-bg px-2 text-center text-[15px] text-zinc-100 outline-none focus:border-accent',
        className,
      )}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cx(
        'h-11 w-full rounded-xl border border-line bg-bg px-3 text-[15px] text-zinc-100 outline-none focus:border-accent',
        className,
      )}
    >
      {children}
    </select>
  );
}

/**
 * Labelled form field. Use `group` when the children contain buttons (chips,
 * segmented controls): a <label> would forward taps to its first control.
 */
export function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="block space-y-1.5" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
      {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
    </Tag>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-2xl border border-line/60 bg-surface p-4', className)}>{children}</div>;
}

export function Chip({
  active,
  onClick,
  children,
  className,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'shrink-0 rounded-full border px-3 py-1 text-sm font-medium transition',
        active ? 'border-accent bg-accent text-accent-ink' : 'border-line text-zinc-300 hover:border-zinc-500',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function PageHeader({ title, right, left }: { title: ReactNode; right?: ReactNode; left?: ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-20 border-b border-line/60 bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
        {left}
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{title}</h1>
        {right}
      </div>
    </header>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="pb-safe relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border border-line bg-surface sm:rounded-3xl">
        <div className="flex items-center gap-2 border-b border-line/60 px-4 py-3">
          <h2 className="flex-1 truncate text-lg font-bold">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-line/60 p-4">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="text-zinc-600">{icon}</div>
      <p className="text-lg font-semibold">{title}</p>
      {body && <p className="max-w-xs text-sm text-muted">{body}</p>}
      {action}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300">{title}</h2>
      {children}
    </Card>
  );
}

export function Segmented({
  value,
  options,
  labels,
  onChange,
}: {
  value: string;
  options: string[];
  labels?: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex h-11 rounded-xl bg-bg p-1">
      {options.map((o, i) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cx('flex-1 rounded-lg text-sm font-bold', value === o ? 'bg-accent text-accent-ink' : 'text-zinc-400')}
        >
          {labels?.[i] ?? o}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-lime-400" />
      {label}
    </label>
  );
}

/**
 * Decimal text input: accepts "62,5" or "62.5" (iOS pt-BR keyboards type a comma,
 * which a type="number" input rejects). The caller keeps the text and parses it.
 */
export function DecimalInput({
  value,
  onText,
  suffix,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onText: (v: string) => void; suffix?: string }) {
  return (
    <div className={cx('relative', className)}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onText(e.target.value.replace(/[^\d.,-]/g, ''))}
        onFocus={(e) => e.target.select()}
        {...props}
        className={cx(
          'h-11 w-full rounded-xl border border-line bg-bg px-3 text-[16px] tabular-nums text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-accent',
          suffix && 'pr-12',
        )}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{suffix}</span>}
    </div>
  );
}
