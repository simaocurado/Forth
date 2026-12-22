import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import Icon from './Icon';

type DialogProps = {
  onClose: () => void;
  busy?: boolean;
  className?: string;
  labelledBy?: string;
  describedBy?: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  backdropClassName?: string;
  closeOnBackdrop?: boolean;
  role?: string;
  initialFocusSelector?: string;
};

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const DEFAULT_INITIAL_FOCUS = 'input:not(:disabled):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select:not(:disabled), textarea:not(:disabled), [data-dialog-initial-focus]';

export function Dialog({
  onClose,
  busy = false,
  className = 'confirm-dialog',
  labelledBy,
  describedBy,
  onSubmit,
  children,
  backdropClassName = 'dialog-backdrop',
  closeOnBackdrop = true,
  role = 'dialog',
  initialFocusSelector,
}: DialogProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const preferred = initialFocusSelector ? panel.querySelector<HTMLElement>(initialFocusSelector) : null;
      const fallback = panel.querySelector<HTMLElement>(DEFAULT_INITIAL_FOCUS) ?? panel.querySelector<HTMLElement>(FOCUSABLE);
      (preferred ?? fallback ?? panel).focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (previous?.isConnected) previous.focus();
    };
  }, [initialFocusSelector]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const controls = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.offsetParent !== null);
    if (controls.length === 0) {
      event.preventDefault();
      return;
    }
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const panelProps = {
    ref: (node: HTMLElement | null) => { panelRef.current = node; },
    className,
    role,
    'aria-modal': true,
    'aria-labelledby': labelledBy,
    'aria-describedby': describedBy,
    tabIndex: -1,
    onKeyDown: handleKeyDown,
  };

  return (
    <div
      className={backdropClassName}
      onMouseDown={(event) => {
        if (closeOnBackdrop && !busy && event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      {onSubmit ? (
        <form {...panelProps} onSubmit={onSubmit}>{children}</form>
      ) : (
        <div {...panelProps}>{children}</div>
      )}
    </div>
  );
}

type DialogHeaderProps = {
  icon: string;
  title: string;
  titleId?: string;
  description?: ReactNode;
  descriptionId?: string;
  onClose?: () => void;
  busy?: boolean;
  tone?: 'default' | 'danger';
  eyebrow?: string;
};

export function DialogHeader({ icon, title, titleId, description, descriptionId, onClose, busy, tone = 'default', eyebrow }: DialogHeaderProps) {
  return (
    <header className={`dialog-head dialog-head-${tone}`}>
      <span className="dialog-head-icon"><Icon name={icon} /></span>
      <div className="dialog-head-text">
        {eyebrow && <span className="dialog-eyebrow">{eyebrow}</span>}
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId}>{description}</p>}
      </div>
      {onClose && (
        <button type="button" className="dialog-close" disabled={busy} onClick={onClose} aria-label="Fechar" title="Fechar">
          <Icon name="close" />
        </button>
      )}
    </header>
  );
}
