import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { FOCUSABLE } from "./useFocusTrap";

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type Pending = { opts: ConfirmOptions; resolve: (v: boolean) => void };

const ConfirmCtx = createContext<(opts: ConfirmOptions) => Promise<boolean>>(
  async () => false,
);

/** Promise-based in-app confirm — a drop-in for window.confirm() that returns a
 *  Promise<boolean>, so it's accessible, styleable, and non-blocking. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  // The element focused when the dialog opened, so focus returns there on close.
  const triggerRef = useRef<HTMLElement | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    triggerRef.current = document.activeElement as HTMLElement | null;
    return new Promise<boolean>((resolve) => setPending({ opts, resolve }));
  }, []);

  const close = useCallback((value: boolean) => {
    setPending((p) => {
      p?.resolve(value);
      return null;
    });
    // Only return focus if the trigger is still in the document (it may have been
    // an element in a modal that has since unmounted, e.g. dialog-from-dialog).
    if (triggerRef.current?.isConnected) triggerRef.current.focus?.();
    triggerRef.current = null;
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close(false);
      if (e.key === "Enter") return close(true);
      if (e.key !== "Tab") return;
      // Trap Tab within the dialog so focus can't reach the inert-worthy page.
      const modal = modalRef.current;
      if (!modal) return;
      const items = Array.from(
        modal.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const activeEl = document.activeElement;
      if (
        e.shiftKey &&
        (activeEl === first || activeEl === modal || !modal.contains(activeEl))
      ) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (activeEl === last || !modal.contains(activeEl))) {
        e.preventDefault();
        first.focus();
      }
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [pending, close]);

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {pending && (
        <div className="modal-overlay" onClick={() => close(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={pending.opts.title ?? "Confirm"}
            ref={modalRef}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            {pending.opts.title && <h2>{pending.opts.title}</h2>}
            <p>{pending.opts.message}</p>
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => close(false)}>
                {pending.opts.cancelLabel ?? "Cancel"}
              </button>
              <button
                className={"btn" + (pending.opts.danger ? " danger" : "")}
                onClick={() => close(true)}
                autoFocus
              >
                {pending.opts.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmCtx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm() {
  return useContext(ConfirmCtx);
}
