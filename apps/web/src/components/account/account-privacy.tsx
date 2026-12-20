"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  clearSessionAfterAccountDeletion,
  clearTruestayLocalCache,
  describeAccountDeletionError,
  requestAccountDeletion,
} from "@truestay/data-access";
import { useAccount } from "./account-provider";
import { AccountPageShell } from "./account-shell";

export function AccountPrivacy() {
  const router = useRouter();
  const { client, user } = useAccount();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmationRef = useRef<HTMLInputElement | null>(null);

  const needsPassword = user?.deletionMethod === "password";

  useEffect(() => {
    if (dialogOpen) {
      window.setTimeout(() => confirmationRef.current?.focus(), 20);
    }
  }, [dialogOpen]);

  useEffect(() => {
    if (!dialogOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        setDialogOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialogOpen, busy]);

  function openDialog() {
    setConfirmation("");
    setPassword("");
    setError("");
    setDialogOpen(true);
  }

  function closeDialog() {
    if (busy) return;
    setDialogOpen(false);
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!client || !user) {
      setError("Account deletion is not available right now.");
      return;
    }
    if (confirmation.trim() !== "DELETE") {
      setError("Type DELETE to confirm account deletion.");
      return;
    }
    if (needsPassword && !password) {
      setError("Enter your current password to confirm account deletion.");
      return;
    }

    setBusy(true);
    try {
      await requestAccountDeletion(client, {
        confirmation: confirmation.trim(),
        password: needsPassword ? password : undefined,
      });
      clearTruestayLocalCache(window.localStorage);
      clearTruestayLocalCache(window.sessionStorage);
      await clearSessionAfterAccountDeletion(client);
      router.replace("/?account=deleted");
      router.refresh();
    } catch (deletionError) {
      setError(describeAccountDeletionError(deletionError));
      setBusy(false);
    }
  }

  return (
    <AccountPageShell
      title="Privacy and Safety"
      subtitle="Control your personal data and account access."
      backHref="/account"
    >
      <section className="acct-section">
        <p className="acct-section-label">Account data</p>
        <div className="acct-card acct-card-pad">
          <p className="acct-help">
            Your profile, username and sign-in details are stored with TrueStay
            and our Supabase backend. Your email address is kept private and is
            never shown on the settings overview or public property pages.
          </p>
        </div>
      </section>

      <section className="acct-section acct-danger-zone">
        <p className="acct-section-label">Delete Account</p>
        <div className="acct-card acct-card-pad">
          <h2 className="acct-danger-title">Delete your TrueStay account</h2>
          <p className="acct-help">
            Permanently remove your TrueStay account and personal profile data.
            This action cannot be undone.
          </p>
          <ul className="acct-consequences">
            <li>Your profile, username, roles and verification requests are removed.</li>
            <li>Your sign-in is closed and you are signed out of this device.</li>
            <li>Your profile photo is removed from storage.</li>
            <li>
              Property, ownership, authorization and financial records may be
              retained where required for legal or record-keeping obligations,
              without an active public profile.
            </li>
          </ul>
          <button
            type="button"
            className="acct-btn acct-btn-danger acct-btn-block"
            onClick={openDialog}
          >
            Delete Account
          </button>
        </div>
      </section>

      {dialogOpen && (
        <div
          className="acct-dialog-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div
            className="acct-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="acct-delete-title"
            aria-describedby="acct-delete-description"
          >
            <h2 id="acct-delete-title">Delete your account?</h2>
            <p id="acct-delete-description" className="acct-help">
              This permanently closes your TrueStay account. If your account
              owns or manages property records, those records are retained
              anonymised where required and your representative access is
              revoked.
            </p>

            {needsPassword ? (
              <p className="acct-help">
                Enter your current password to verify this request.
              </p>
            ) : (
              <p className="acct-help">
                For security, you may need to sign out and sign in again before
                a social sign-in account can be deleted.
              </p>
            )}

            <form className="acct-form" onSubmit={deleteAccount}>
              <label htmlFor="acct-delete-confirm">
                Type DELETE to confirm
              </label>
              <input
                ref={confirmationRef}
                id="acct-delete-confirm"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder="DELETE"
                required
              />

              {needsPassword && (
                <>
                  <label htmlFor="acct-delete-password">
                    Current password
                  </label>
                  <input
                    id="acct-delete-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </>
              )}

              {error && (
                <p className="acct-alert acct-alert-error" role="alert">
                  {error}
                </p>
              )}

              <div className="acct-dialog-actions">
                <button
                  type="button"
                  className="acct-btn acct-btn-secondary"
                  onClick={closeDialog}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="acct-btn acct-btn-danger"
                  disabled={
                    busy ||
                    confirmation.trim() !== "DELETE" ||
                    (needsPassword && password.length === 0)
                  }
                >
                  {busy ? "Deleting…" : "Permanently delete account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AccountPageShell>
  );
}
