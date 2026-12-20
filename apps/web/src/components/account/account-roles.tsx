"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  activateSelfServiceRole,
  describeRoleManagementError,
  listGrantedRoles,
  listOwnRoleVerifications,
  type RoleVerificationSummary,
} from "@truestay/data-access";
import {
  SELF_SERVICE_ROLES,
  roleDisplayName,
  roleWorkspaceInfo,
  selfServiceRoleInfo,
  type SelfServiceRole,
  type UserRole,
} from "@truestay/types";
import { destinationForRole } from "@/lib/auth";
import { useAccount } from "./account-provider";
import { AccountPageShell } from "./account-shell";
import {
  BuildingIcon,
  HomeIcon,
  UsersIcon,
  WrenchIcon,
} from "@/components/icons";

type Notice = { kind: "error" | "success"; text: string } | null;

function RoleIcon({ role }: { role: SelfServiceRole }) {
  const icon = selfServiceRoleInfo(role).icon;
  if (icon === "users") return <UsersIcon width={22} height={22} />;
  if (icon === "building") return <BuildingIcon width={22} height={22} />;
  if (icon === "wrench") return <WrenchIcon width={22} height={22} />;
  return <HomeIcon width={22} height={22} />;
}

function verificationLabel(
  role: SelfServiceRole,
  records: RoleVerificationSummary[],
  granted: boolean,
): string {
  const roleRecords = records.filter((record) => record.role === role);
  if (!granted && roleRecords.length === 0) {
    return "Verification starts after activation";
  }
  if (roleRecords.some((record) => record.status === "verified")) {
    return "Verification verified";
  }
  if (roleRecords.some((record) => record.status === "rejected")) {
    return "Verification needs attention";
  }
  if (roleRecords.some((record) => record.status === "pending")) {
    return "Verification pending";
  }
  if (roleRecords.length > 0) {
    return "Verification unverified";
  }
  return "Verification not started";
}

export function AccountRoles() {
  const router = useRouter();
  const { client, user, profile, refreshProfile } = useAccount();
  const [grantedRoles, setGrantedRoles] = useState<UserRole[]>([]);
  const [verifications, setVerifications] = useState<RoleVerificationSummary[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [busyRole, setBusyRole] = useState<SelfServiceRole | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const activeRole = profile?.active_role ?? profile?.primary_role ?? null;
  const isAdminAccount = grantedRoles.includes("admin");

  useEffect(() => {
    if (!client || !user) return;
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const [roles, verificationRecords] = await Promise.all([
          listGrantedRoles(client!, user!.id),
          listOwnRoleVerifications(client!, user!.id),
        ]);
        if (!active) return;
        setGrantedRoles(roles);
        setVerifications(verificationRecords);
      } catch {
        if (!active) return;
        setLoadError(
          "We couldn’t load your roles right now. Check your connection and try again.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [client, user, reloadKey]);

  async function chooseRole(role: SelfServiceRole) {
    setNotice(null);
    if (!client || !user) {
      setNotice({
        kind: "error",
        text: "Role switching is not available right now.",
      });
      return;
    }

    const isGranted = grantedRoles.includes(role);
    setBusyRole(role);
    try {
      await activateSelfServiceRole(client, role, { isGranted });
      await refreshProfile();
      const [roles, verificationRecords] = await Promise.all([
        listGrantedRoles(client, user.id),
        listOwnRoleVerifications(client, user.id),
      ]);
      setGrantedRoles(roles);
      setVerifications(verificationRecords);
      setNotice({
        kind: "success",
        text: `You are now using TrueStay as ${roleDisplayName(role)}.`,
      });
      setBusyRole(null);
      router.replace(destinationForRole(role));
      router.refresh();
    } catch (error) {
      setNotice({ kind: "error", text: describeRoleManagementError(error) });
      setBusyRole(null);
    }
  }

  return (
    <AccountPageShell
      title="Switch Role"
      subtitle="Use one account for every way you work with property. Your profile and history stay with you."
      backHref="/account/profile"
      backLabel="Account"
    >
      <p className="acct-help acct-help-standalone">
        Role activation is separate from verification. Administrator access is
        protected and cannot be selected or granted here.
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

      {loading ? (
        <div className="acct-card acct-card-pad">
          <p className="acct-help">Loading your roles…</p>
        </div>
      ) : loadError ? (
        <div className="acct-card acct-card-pad" role="alert">
          <p className="acct-alert acct-alert-error">{loadError}</p>
          <button
            type="button"
            className="acct-btn acct-btn-secondary"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      ) : isAdminAccount ? (
        <div className="acct-card acct-card-pad">
          <p className="acct-help">
            This account has protected administrator access. Self-service role
            switching is not available for administrator accounts.
          </p>
        </div>
      ) : (
        <div className="acct-card acct-role-list">
          {SELF_SERVICE_ROLES.map((role) => {
            const info = selfServiceRoleInfo(role);
            const workspace = roleWorkspaceInfo(role);
            const isCurrent = activeRole === role;
            const isGranted = grantedRoles.includes(role);
            const isBusy = busyRole !== null;

            return (
              <div
                className={`acct-role-item ${isCurrent ? "is-current" : ""}`}
                key={role}
              >
                <span className="acct-row-icon" aria-hidden="true">
                  <RoleIcon role={role} />
                </span>
                <div className="acct-role-copy">
                  <div className="acct-role-head">
                    <strong>{info.name}</strong>
                    {isCurrent && (
                      <span className="acct-badge">Current</span>
                    )}
                    {!isCurrent && isGranted && (
                      <span className="acct-badge acct-badge-muted">Added</span>
                    )}
                  </div>
                  <p>{info.description}</p>
                  <span className="acct-role-meta">
                    {roleDisplayName(role)} ·{" "}
                    {verificationLabel(role, verifications, isGranted)}
                  </span>
                </div>
                {isCurrent ? (
                  <Link
                    href={destinationForRole(role)}
                    className="acct-btn acct-btn-primary acct-btn-sm"
                  >
                    Open {workspace.role === "tenant" ? "Home" : "Hub"}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="acct-btn acct-btn-secondary acct-btn-sm"
                    onClick={() => void chooseRole(role)}
                    disabled={isBusy}
                  >
                    {busyRole === role
                      ? "Updating…"
                      : isGranted
                        ? "Switch"
                        : "Activate"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AccountPageShell>
  );
}
