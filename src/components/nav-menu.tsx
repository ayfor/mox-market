"use client";

// The mobile top bar's menu (S2.5 AC-7, S2.5d6): a 44 px button, shown by CSS
// below 768 px in place of the tablist, that opens a bottom sheet holding the
// same three sections the desktop bar has (NavBar passes them in, so the
// "soon" items stay S2.4's SoonTab markup). The sheet is a Headless UI
// Dialog: portalled, focus-trapped, closed by Escape or a tap on the
// backdrop, and focus goes back to the menu button when it closes. No tab
// bar and no account entry: the product has neither.
import { NAV_LABELS } from "@/lib/copy/entry-points";
import {
  CloseButton,
  Dialog,
  DialogBackdrop,
  DialogPanel,
} from "@headlessui/react";
import { useRef, useState, type ReactNode } from "react";

export function NavMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="mm-nav-menu-btn"
        aria-label={NAV_LABELS.menu}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <Dialog
        open={open}
        onClose={close}
        className="mm-nav-sheet-root"
        aria-label={NAV_LABELS.menu}
      >
        <DialogBackdrop className="mm-nav-sheet-backdrop" />
        <DialogPanel className="mm-nav-sheet">
          {/* The expanded Menu button collapses the sheet from inside it
              (critique A11Y-5): a touch screen reader has no Escape key and
              the backdrop is outside the accessibility tree. It reuses
              NAV_LABELS.menu, so no copy is added. */}
          <CloseButton
            className="mm-nav-sheet-close"
            aria-label={NAV_LABELS.menu}
            aria-expanded={true}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </CloseButton>
          {children}
        </DialogPanel>
      </Dialog>
    </>
  );
}
