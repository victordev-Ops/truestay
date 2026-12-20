"use client";

import Link from "next/link";
import { useAccount } from "./account-provider";
import { AccountPageShell } from "./account-shell";
import { roleDisplayName, roleWorkspaceInfo } from "@truestay/types";
import {
  ChartIcon,
  ChevronRightIcon,
  LockIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";

export function AccountOverview() {
  const { profile } = useAccount();
  const activeRole = profile?.active_role ?? profile?.primary_role ?? null;
  const workspace = roleWorkspaceInfo(activeRole);
  const username =
    typeof profile?.username === "string" && profile.username.length > 0
      ? `@${profile.username}`
      : "Not set";
  const displayName =
    profile?.full_name?.trim() ||
    (profile?.username ? `@${profile.username}` : "TrueStay member");

  return (
    <AccountPageShell
      title="Settings"
      subtitle={`${displayName}${activeRole ? ` · ${roleDisplayName(activeRole)}` : ""}`}
    >
      <div className="acct-section">
        <p className="acct-section-label">Active role &amp; workspace</p>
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
          <Link className="acct-row" href="/dashboard">
            <span className="acct-row-icon" aria-hidden="true">
              <ChartIcon width={22} height={22} />
            </span>
            <span className="acct-row-title">{workspace.eyebrow.charAt(0) + workspace.eyebrow.slice(1).toLowerCase()}</span>
            <span className="acct-row-value">Open</span>
            <ChevronRightIcon
              className="acct-row-chevron"
              width={20}
              height={20}
            />
          </Link>
        </div>
      </div>

      <div className="acct-section">
        <p className="acct-section-label">Account</p>
        <div className="acct-card">
          <Link className="acct-row" href="/account/profile">
            <span className="acct-row-icon" aria-hidden="true">
              <UserIcon width={22} height={22} />
            </span>
            <span className="acct-row-title">Account</span>
            <span className="acct-row-value">{username}</span>
            <ChevronRightIcon
              className="acct-row-chevron"
              width={20}
              height={20}
            />
          </Link>
        </div>
      </div>

      <div className="acct-section">
        <p className="acct-section-label">Privacy &amp; security</p>
        <div className="acct-card">
          <Link className="acct-row" href="/account/security">
            <span className="acct-row-icon" aria-hidden="true">
              <LockIcon width={22} height={22} />
            </span>
            <span className="acct-row-title">Security and Access</span>
            <ChevronRightIcon
              className="acct-row-chevron"
              width={20}
              height={20}
            />
          </Link>
          <Link className="acct-row" href="/account/privacy">
            <span className="acct-row-icon" aria-hidden="true">
              <ShieldIcon width={22} height={22} />
            </span>
            <span className="acct-row-title">Privacy and Safety</span>
            <ChevronRightIcon
              className="acct-row-chevron"
              width={20}
              height={20}
            />
          </Link>
        </div>
      </div>

      <p className="acct-footnote">
        Only settings backed by working account features are shown. Notifications,
        payments, messages and other roadmap modules are not configurable yet.
      </p>
    </AccountPageShell>
  );
}
