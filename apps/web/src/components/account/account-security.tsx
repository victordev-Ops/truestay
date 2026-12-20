"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  describeAuthError,
  requestEmailChange,
  updatePassword,
} from "@truestay/data-access";
import { useAccount } from "./account-provider";
import { AccountPageShell } from "./account-shell";

type Notice = { kind: "error" | "success"; text: string } | null;

export function AccountSecurity() {
  const { client, user, signOut } = useAccount();
  const [email, setEmail] = useState(user?.email ?? "");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (user?.email) setEmail(user.email);
  }, [user?.email]);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!client) {
      setNotice({
        kind: "error",
        text: "Account updates are not available right now.",
      });
      return;
    }
    if (newPassword.length < 8) {
      setNotice({
        kind: "error",
        text: "Use a password with at least 8 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({
        kind: "error",
        text: "The new passwords do not match.",
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      await updatePassword(client, newPassword);
      setNewPassword("");
      setConfirmPassword("");
      setNotice({
        kind: "success",
        text: "Your password was updated. Use the new password the next time you sign in.",
      });
    } catch (error) {
      setNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingPassword(false);
    }
  }

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!client) {
      setNotice({
        kind: "error",
        text: "Account updates are not available right now.",
      });
      return;
    }

    const trimmed = newEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setNotice({ kind: "error", text: "Enter a valid email address." });
      return;
    }

    setUpdatingEmail(true);
    try {
      const result = await requestEmailChange(client, trimmed);
      setPendingEmail(result.pendingEmail);
      setNewEmail("");

      const { data } = await client.auth.getUser();
      if (data.user) {
        setEmail(data.user.email ?? "");
      }

      setNotice({
        kind: "success",
        text: `We sent a confirmation link to ${result.pendingEmail}. Your email address will change after you confirm the new address.`,
      });
    } catch (error) {
      setNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingEmail(false);
    }
  }

  async function handleSignOut() {
    setNotice(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      // Do not clear the rendered account state when sign-out fails.
      setNotice({
        kind: "error",
        text: describeAuthError(
          error,
          "We couldn’t sign you out. Check your connection and try again.",
        ),
      });
      setSigningOut(false);
    }
  }

  return (
    <AccountPageShell
      title="Security and Access"
      subtitle="Manage your sign-in details and active session."
      backHref="/account"
    >
      {notice && (
        <p
          className={`acct-alert ${
            notice.kind === "error"
              ? "acct-alert-error"
              : "acct-alert-success"
          }`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      <section className="acct-section">
        <p className="acct-section-label">Sign-in email</p>
        <div className="acct-card acct-card-pad">
          <p className="acct-current-value">
            <span>Current email</span>
            <strong>{email || "Not available"}</strong>
          </p>
          {pendingEmail && (
            <p className="acct-help" role="status">
              Waiting for confirmation of {pendingEmail}. Your email changes
              after you open the confirmation link.
            </p>
          )}
          <form className="acct-form" onSubmit={changeEmail}>
            <label htmlFor="acct-new-email">New email address</label>
            <input
              id="acct-new-email"
              type="email"
              autoComplete="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder={email || "you@example.com"}
              required
            />
            <button
              type="submit"
              className="acct-btn acct-btn-primary"
              disabled={updatingEmail}
            >
              {updatingEmail ? "Sending…" : "Change email"}
            </button>
          </form>
        </div>
      </section>

      <section className="acct-section">
        <p className="acct-section-label">Password</p>
        <div className="acct-card acct-card-pad">
          <form className="acct-form" onSubmit={changePassword}>
            <label htmlFor="acct-new-password">New password</label>
            <input
              id="acct-new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
            <label htmlFor="acct-confirm-password">Confirm new password</label>
            <input
              id="acct-confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
            <button
              type="submit"
              className="acct-btn acct-btn-primary"
              disabled={updatingPassword}
            >
              {updatingPassword ? "Updating…" : "Change password"}
            </button>
          </form>
        </div>
      </section>

      <section className="acct-section">
        <p className="acct-section-label">Session</p>
        <div className="acct-card">
          <button
            type="button"
            className="acct-row acct-row-button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
          >
            <span className="acct-row-title">
              {signingOut ? "Signing out…" : "Sign out of all devices"}
            </span>
            <span className="acct-row-value">End active sessions</span>
          </button>
        </div>
      </section>
    </AccountPageShell>
  );
}
