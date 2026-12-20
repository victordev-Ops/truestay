"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  describeUsernameError,
  updateUsername,
} from "@truestay/data-access";
import {
  roleDisplayName,
  validateUsername,
} from "@truestay/types";
import { useAccount } from "./account-provider";
import { AccountPageShell } from "./account-shell";
import { ChevronRightIcon, UsersIcon } from "@/components/icons";

type Notice = { kind: "error" | "success"; text: string } | null;

export function AccountDetails() {
  const { client, user, profile, refreshProfile } = useAccount();
  const [username, setUsername] = useState(profile?.username ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setUsername(profile?.username ?? "");
  }, [profile?.username]);

  const activeRole = profile?.active_role ?? profile?.primary_role ?? null;

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (!client || !user) {
      setNotice({
        kind: "error",
        text: "Account updates are not available right now.",
      });
      return;
    }

    const validation = validateUsername(username);
    if (!validation.ok) {
      setNotice({ kind: "error", text: validation.message });
      return;
    }

    setSaving(true);
    try {
      const result = await updateUsername(client, user.id, validation.username);
      setUsername(result.username);
      await refreshProfile();
      setNotice({ kind: "success", text: "Your username was updated." });
    } catch (error) {
      setNotice({ kind: "error", text: describeUsernameError(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountPageShell
      title="Account"
      subtitle="Manage how you appear on TrueStay."
      backHref="/account"
    >
      <section className="acct-section" aria-labelledby="username-heading">
        <h2 className="acct-section-label" id="username-heading">
          Username
        </h2>
        <div className="acct-card acct-card-pad">
          <p className="acct-help">
            This is your public TrueStay username. It is 3–20 characters using
            lowercase letters, numbers and underscores, and must start with a
            letter. Your email address stays private and is never shown on the
            settings overview.
          </p>

          {notice && (
            <p
              className={`acct-alert ${
                notice.kind === "error" ? "acct-alert-error" : "acct-alert-success"
              }`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          )}

          <form className="acct-form" onSubmit={saveUsername}>
            <label htmlFor="acct-username">Username</label>
            <div className="acct-input-prefix">
              <span aria-hidden="true">@</span>
              <input
                id="acct-username"
                type="text"
                inputMode="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={20}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="your_username"
              />
            </div>
            <button
              type="submit"
              className="acct-btn acct-btn-primary"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save username"}
            </button>
          </form>
        </div>
      </section>

      <section className="acct-section">
        <p className="acct-section-label">Role</p>
        <div className="acct-card">
          <Link className="acct-row" href="/account/roles">
            <span className="acct-row-icon" aria-hidden="true">
              <UsersIcon width={22} height={22} />
            </span>
            <span className="acct-row-title">Switch Role</span>
            <span className="acct-row-value">
              {roleDisplayName(activeRole)}
            </span>
            <ChevronRightIcon
              className="acct-row-chevron"
              width={20}
              height={20}
            />
          </Link>
        </div>
      </section>
    </AccountPageShell>
  );
}
