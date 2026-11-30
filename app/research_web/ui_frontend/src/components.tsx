import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function GlassSurface({ children, solid }: { children: ReactNode; solid?: boolean }) {
  return <div className="rwb-shell-surface" data-solid={solid || undefined}>{children}</div>;
}

export function GlassCard({ title, actions, children, className }: {
  title: string; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  const heading = useId();
  return (
    <section className={['rwb-card', className].filter(Boolean).join(' ')} aria-labelledby={heading}>
      <header><h2 id={heading}>{title}</h2>{actions}</header>
      {children}
    </section>
  );
}

export function Button({ variant = 'secondary', pending, disabled, type = 'button', children, ...props }:
  ComponentPropsWithoutRef<'button'> & { variant?: ButtonVariant; pending?: boolean }) {
  return (
    <button {...props} className="rwb-button" type={type} data-variant={variant}
      disabled={disabled || pending} aria-busy={pending || undefined}>
      {children}
    </button>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className="rwb-badge" data-tone={tone}>{children}</span>;
}

export function Field({ id: suppliedId, label, description, error, children }: {
  id?: string; label: string; description?: string; error?: string;
  children: (attributes: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}) {
  const generatedId = useId();
  const id = suppliedId || generatedId;
  const context = error || description;
  return (
    <div className="rwb-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': context ? `${id}-context` : undefined, 'aria-invalid': error ? true : undefined })}
      {context && <small id={`${id}-context`} data-tone={error ? 'danger' : undefined}>{context}</small>}
    </div>
  );
}

export function SecretInput({ disabled, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="rwb-secret-input">
      <input {...props} type={visible ? 'text' : 'password'} disabled={disabled} />
      <Button disabled={disabled} onClick={() => setVisible(current => !current)}>
        {visible ? '隐藏密钥' : '显示密钥'}
      </Button>
    </div>
  );
}

export function Select(props: ComponentPropsWithoutRef<'select'>) {
  return <select {...props} className="rwb-select" />;
}

export function ToggleSwitch({ label, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { label: string }) {
  return (
    <label className="rwb-toggle">
      <input {...props} type="checkbox" role="switch" />
      {label}
    </label>
  );
}

export function SegmentedControl({ label, options, value, onChange, disabled }: {
  label: string; options: readonly { value: string; label: string }[]; value: string;
  onChange: (value: string) => void; disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="rwb-segments" disabled={disabled}>
      <legend>{label}</legend>
      <div>{options.map(option => (
        <label key={option.value}>
          <input type="radio" name={name} value={option.value} checked={option.value === value}
            onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}</div>
    </fieldset>
  );
}

export function Tabs({ label, items, value, onChange }: {
  label: string; items: readonly { value: string; label: string; panel: ReactNode }[];
  value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const active = Math.max(0, items.findIndex(item => item.value === value));
  return (
    <div className="rwb-tabs">
      <div role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <button type="button" key={item.value} ref={node => { buttons.current[index] = node; }}
            id={`${id}-tab-${index}`} role="tab" aria-selected={active === index}
            aria-controls={`${id}-panel-${index}`} tabIndex={active === index ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={event => {
              const positions: Record<string, number> = {
                ArrowLeft: (index + items.length - 1) % items.length,
                ArrowRight: (index + 1) % items.length,
                Home: 0, End: items.length - 1,
              };
              const next = positions[event.key];
              if (next === undefined) return;
              event.preventDefault();
              buttons.current[next]?.focus();
              onChange(items[next].value);
            }}>
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item, index) => (
        <div key={item.value} id={`${id}-panel-${index}`} role="tabpanel" hidden={active !== index}
          aria-labelledby={`${id}-tab-${index}`} tabIndex={0}>{item.panel}</div>
      ))}
    </div>
  );
}

export function GlassModal({ title, open, onClose, children, drawer }: {
  title: string; open: boolean; onClose: () => void; children: ReactNode; drawer?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  return (
    <dialog ref={dialog} className="rwb-dialog" data-drawer={drawer || undefined}
      aria-labelledby={heading} onClose={() => { if (open) onClose(); }}>
      <header><h2 id={heading}>{title}</h2><Button variant="ghost" onClick={onClose}>关闭</Button></header>
      {children}
    </dialog>
  );
}

export function StatusBanner({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) {
  return <div className="rwb-status" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>{children}</div>;
}

export function StateView({ title, children, action, busy }: {
  title: string; children?: ReactNode; action?: ReactNode; busy?: boolean;
}) {
  return (
    <div className="rwb-state" role={busy ? 'status' : undefined}>
      <p><strong>{title}</strong></p>
      {children}
      {action}
    </div>
  );
}
