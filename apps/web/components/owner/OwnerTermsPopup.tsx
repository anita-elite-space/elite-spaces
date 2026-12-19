'use client';
// The space owner terms (Cleaning & readiness) in a popup: a link opens them, "I accept" ticks the box.
// With `withCheckbox`, the required "acceptTerms" tick box sits next to the link (space Details form).
import { useRef, type ReactNode } from 'react';

export function OwnerTermsPopup({
  children,
  withCheckbox = false,
  defaultChecked = false,
  linkText = 'Read the terms',
}: {
  /** The terms text (OwnerTerms, a server component). */
  children: ReactNode;
  withCheckbox?: boolean;
  defaultChecked?: boolean;
  linkText?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      {withCheckbox ? (
        <div className="check terms-check">
          <input ref={box} id="acceptTerms" type="checkbox" name="acceptTerms" value="yes" required defaultChecked={defaultChecked} />
          <label htmlFor="acceptTerms">I accept the space owner terms (Cleaning &amp; readiness)</label>
          <button type="button" className="link-button" onClick={() => dialog.current?.showModal()}>{linkText}</button>
          <span className="req">*</span>
        </div>
      ) : (
        <button type="button" className="link-button" onClick={() => dialog.current?.showModal()}>{linkText}</button>
      )}
      <dialog
        ref={dialog}
        className="popup"
        aria-label="Space owner terms"
        // A click on the dimmed area outside the card closes the popup.
        onClick={(e) => { if (e.target === dialog.current) close(); }}
      >
        <div className="popup-body">
          {children}
          <div className="popup-actions">
            {withCheckbox && (
              <button type="button" className="btn" onClick={() => { if (box.current) box.current.checked = true; close(); }}>I accept</button>
            )}
            <button type="button" className="btn btn-ghost" onClick={close}>Close</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
