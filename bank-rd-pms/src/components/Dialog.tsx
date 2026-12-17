import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  dismissible?: boolean;
  className?: string;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement || true,
  );
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
  dismissible = true,
  className = '',
}: DialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (panel) {
      const focusables = getFocusable(panel);
      (focusables[0] ?? panel).focus();
    }
    document.body.classList.add('modal-open');

    const handleKeyDown = (event: KeyboardEvent) => {
      const currentPanel = panelRef.current;
      if (!currentPanel) return;
      if (event.key === 'Escape') {
        if (dismissible) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }
      if (event.key === 'Tab') {
        const focusables = getFocusable(currentPanel);
        if (focusables.length === 0) {
          event.preventDefault();
          currentPanel.focus();
          return;
        }
        const first = focusables[0] as HTMLElement;
        const last = focusables[focusables.length - 1] as HTMLElement;
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || !currentPanel.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !currentPanel.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('modal-open');
      const previous = previousFocus.current;
      if (previous && document.contains(previous)) {
        previous.focus();
      }
    };
  }, [open, dismissible]);

  const handleOverlayMouseDown = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget && dismissible) onClose();
    },
    [dismissible, onClose],
  );

  if (!open) return null;

  return createPortal(
    <div className="dialog-overlay" onMouseDown={handleOverlayMouseDown}>
      <div
        ref={panelRef}
        className={`dialog dialog--${size} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
      >
        <div className="dialog__header">
          <h2 id={titleId} className="dialog__title">
            {title}
          </h2>
          {dismissible && (
            <button type="button" className="dialog__close icon-button" aria-label="关闭对话框" onClick={onClose}>
              ×
            </button>
          )}
        </div>
        {description && (
          <p id={descId} className="dialog__description">
            {description}
          </p>
        )}
        <div className="dialog__body">{children}</div>
        {footer && <div className="dialog__footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  danger?: boolean;
  auditNote?: string | null;
  confirmDisabled?: boolean;
}

export function ConfirmDialog({
  open,
  title,
  children,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  onConfirm,
  onCancel,
  busy = false,
  danger = false,
  auditNote = '本操作将写入审计记录。',
  confirmDisabled = false,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      {...(description ? { description } : {})}
      onClose={busy ? () => undefined : onCancel}
      dismissible={!busy}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
          >
            {busy ? '处理中…' : confirmLabel}
          </button>
        </>
      }
    >
      {children && <div className="confirm-body">{children}</div>}
      {auditNote && (
        <p className="audit-note">
          <span aria-hidden="true">ⓘ </span>
          {auditNote}
        </p>
      )}
    </Dialog>
  );
}

export function FormDrawer({
  open,
  title,
  onClose,
  children,
  footer,
  busy = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
}) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      dismissible={!busy}
      size="lg"
      className="dialog--drawer"
      footer={footer}
    >
      {children}
    </Dialog>
  );
}
