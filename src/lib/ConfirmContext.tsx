import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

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

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ opts, resolve })),
    [],
  );

  const close = useCallback((value: boolean) => {
    setPending((p) => {
      p?.resolve(value);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
      if (e.key === "Enter") close(true);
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
