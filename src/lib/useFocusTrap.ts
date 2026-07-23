import { type RefObject, useEffect, useRef } from "react";

export const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Trap keyboard focus inside `ref` while `active` (a dialog / open drawer):
 *  - moves focus into the container on activate (if not already inside),
 *  - cycles Tab / Shift+Tab within the container's focusable elements,
 *  - calls `onEscape` on the Escape key,
 *  - restores focus to whatever was focused before, on deactivate.
 *  The container should have tabIndex={-1} so it can receive focus when it has
 *  no focusable children. Assumes only one trap is active at a time. */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void,
) {
  // Keep onEscape out of the effect deps so a new callback identity doesn't
  // re-run the effect (which would wrongly re-capture the focus-return target).
  const escRef = useRef(onEscape);
  escRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // getClientRects() (not offsetParent) so position:fixed drawers count.
    const focusables = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => el.getClientRects().length > 0);

    if (!container.contains(document.activeElement)) {
      (focusables()[0] ?? container).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        escRef.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const activeEl = document.activeElement;
      if (e.shiftKey) {
        // `container` itself is a wrap edge — it can hold focus (tabIndex=-1)
        // after a click on non-interactive space, and Shift+Tab must not escape.
        if (activeEl === first || activeEl === container || !container.contains(activeEl)) {
          e.preventDefault();
          last.focus();
        }
      } else if (activeEl === last || !container.contains(activeEl)) {
        e.preventDefault();
        first.focus();
      }
    };

    container.addEventListener("keydown", onKey);
    return () => {
      container.removeEventListener("keydown", onKey);
      // Restore focus to the trigger — but NOT if focus already moved to a live
      // element elsewhere (e.g. another dialog opened in the same commit), and
      // only if the trigger is still usable (a display:none toggle after a
      // resize would silently drop focus to <body>).
      const now = document.activeElement as HTMLElement | null;
      const movedElsewhere = !!now && now !== document.body && now.isConnected &&
        !container.contains(now) && now.getClientRects().length > 0;
      if (
        !movedElsewhere && previouslyFocused?.isConnected &&
        previouslyFocused.getClientRects().length > 0
      ) {
        previouslyFocused.focus?.();
      }
    };
  }, [active, ref]);
}
