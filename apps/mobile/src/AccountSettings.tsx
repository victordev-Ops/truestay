import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  activateSelfServiceRole,
  clearSessionAfterAccountDeletion,
  clearTruestayLocalCache,
  describeAccountDeletionError,
  describeAuthError,
  describeRoleManagementError,
  describeUsernameError,
  listGrantedRoles,
  listOwnRoleVerifications,
  requestAccountDeletion,
  requestEmailChange,
  resolveAccountDeletionMethod,
  updatePassword,
  updateUsername,
  type AccountDeletionMethod,
  type ProfileSummary,
  type RoleVerificationSummary,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  SELF_SERVICE_ROLES,
  roleDisplayName,
  roleWorkspaceInfo,
  selfServiceRoleInfo,
  validateUsername,
  type SelfServiceRole,
  type UserRole,
} from "@truestay/types";

type AccountScreen = "settings" | "profile" | "security" | "privacy" | "roles";
type Notice = { kind: "error" | "success"; text: string } | null;

type AccountSettingsProps = {
  initialScreen?: AccountScreen;
  onScreenChange?: (screen: AccountScreen) => void;
  onOpenDashboard?: () => void;
  client: TrueStaySupabaseClient;
  userId: string;
  email: string | null;
  profile: ProfileSummary;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
  onProfileRefresh: () => Promise<ProfileSummary>;
  onAccountDeleted: () => Promise<void>;
};

function Icon({
  children,
  size = 22,
}: {
  children: ReactNode;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function UserIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </Icon>
  );
}

function LockIcon() {
  return (
    <Icon>
      <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
      <path d="M12 14v2.5" />
    </Icon>
  );
}

function ShieldIcon() {
  return (
    <Icon>
      <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6l7-2.5Z" />
    </Icon>
  );
}

function ChartIcon() {
  return (
    <Icon>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </Icon>
  );
}

function UsersIcon() {
  return (
    <Icon>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 6.2a3.1 3.1 0 0 1 0 5.9" />
      <path d="M17.5 14.4a5 5 0 0 1 3 4.4" />
    </Icon>
  );
}

function HomeIcon() {
  return (
    <Icon>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 9.5V20h12V9.5" />
      <path d="M10 20v-5h4v5" />
    </Icon>
  );
}

function BuildingIcon() {
  return (
    <Icon>
      <path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20" />
      <path d="M15 10h2.5A1.5 1.5 0 0 1 19 11.5V20" />
      <path d="M3.5 20h17" />
      <path d="M8 8h4M8 12h4M8 16h4" />
    </Icon>
  );
}

function WrenchIcon() {
  return (
    <Icon>
      <path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.4 2.4-2.5-.5-.5-2.5 2.4-2.4Z" />
    </Icon>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      className="ms-chevron"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 6-6 6 6 6" />
    </svg>
  );
}

function RoleIcon({ role }: { role: SelfServiceRole }) {
  const icon = selfServiceRoleInfo(role).icon;
  if (icon === "users") return <UsersIcon />;
  if (icon === "building") return <BuildingIcon />;
  if (icon === "wrench") return <WrenchIcon />;
  return <HomeIcon />;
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

export function AccountSettings({
  initialScreen = "settings",
  onScreenChange,
  onOpenDashboard,
  client,
  userId,
  email,
  profile,
  signingOut,
  onSignOut,
  onProfileRefresh,
  onAccountDeleted,
}: AccountSettingsProps) {
  const [screen, setScreen] = useState<AccountScreen>(initialScreen);
  const [accountNotice, setAccountNotice] = useState<Notice>(null);

  const activeRole = profile.active_role ?? profile.primary_role ?? null;

  function navigate(next: AccountScreen) {
    setAccountNotice(null);
    setScreen(next);
    onScreenChange?.(next);
  }

  return (
    <div className="mobile-settings">
      <div className="ms-wrap">
        {screen === "settings" ? (
          <header className="ms-top">
            <h1>Settings</h1>
            <p>
              {profile.full_name?.trim() ||
                (profile.username ? `@${profile.username}` : "TrueStay member")}
              {activeRole ? ` · ${roleDisplayName(activeRole)}` : ""}
            </p>
          </header>
        ) : (
          <header className="ms-top ms-top-sub">
            <button
              type="button"
              className="ms-back"
              onClick={() =>
                navigate(screen === "roles" ? "profile" : "settings")
              }
            >
              <BackIcon />
              <span>{screen === "roles" ? "Account" : "Settings"}</span>
            </button>
            <h1>
              {screen === "profile"
                ? "Account"
                : screen === "security"
                  ? "Security and Access"
                  : screen === "privacy"
                    ? "Privacy and Safety"
                    : "Switch Role"}
            </h1>
            <p>
              {screen === "profile"
                ? "Manage how you appear on TrueStay."
                : screen === "security"
                  ? "Manage your sign-in details and active session."
                  : screen === "privacy"
                    ? "Control your personal data and account access."
                    : "Use one account for every way you work with property."}
            </p>
          </header>
        )}

        {screen === "settings" && (
          <SettingsOverview
            username={profile.username}
            activeRole={activeRole}
            onOpen={navigate}
            onOpenDashboard={onOpenDashboard}
          />
        )}

        {screen === "profile" && (
          <AccountProfileScreen
            client={client}
            userId={userId}
            username={profile.username}
            activeRole={activeRole}
            notice={accountNotice}
            setNotice={setAccountNotice}
            onRefreshProfile={onProfileRefresh}
            onOpenRoles={() => navigate("roles")}
          />
        )}

        {screen === "security" && (
          <AccountSecurityScreen
            client={client}
            email={email}
            notice={accountNotice}
            setNotice={setAccountNotice}
            signingOut={signingOut}
            onSignOut={onSignOut}
          />
        )}

        {screen === "privacy" && (
          <AccountPrivacyScreen
            client={client}
            onAccountDeleted={onAccountDeleted}
          />
        )}

        {screen === "roles" && (
          <AccountRolesScreen
            client={client}
            userId={userId}
            activeRole={activeRole}
            notice={accountNotice}
            setNotice={setAccountNotice}
            onRefreshProfile={onProfileRefresh}
          />
        )}
      </div>
    </div>
  );
}

function SettingsOverview({
  username,
  activeRole,
  onOpen,
  onOpenDashboard,
}: {
  username: string | null;
  activeRole: UserRole | null;
  onOpen: (screen: AccountScreen) => void;
  onOpenDashboard?: () => void;
}) {
  const workspace = roleWorkspaceInfo(activeRole);
  return (
    <>
      <section className="ms-section">
        <p className="ms-section-label">Active role &amp; workspace</p>
        <div className="ms-card">
          <button
            type="button"
            className="ms-row"
            onClick={() => onOpen("roles")}
          >
            <span className="ms-row-icon">
              <UsersIcon />
            </span>
            <span className="ms-row-title">Switch Role</span>
            <span className="ms-row-value">{roleDisplayName(activeRole)}</span>
            <ChevronRightIcon />
          </button>
          {onOpenDashboard && (
            <button
              type="button"
              className="ms-row"
              onClick={onOpenDashboard}
            >
              <span className="ms-row-icon">
                <ChartIcon />
              </span>
              <span className="ms-row-title">
                {workspace.eyebrow.charAt(0) + workspace.eyebrow.slice(1).toLowerCase()}
              </span>
              <span className="ms-row-value">Open</span>
              <ChevronRightIcon />
            </button>
          )}
        </div>
      </section>

      <section className="ms-section">
        <p className="ms-section-label">Account</p>
        <div className="ms-card">
          <button
            type="button"
            className="ms-row"
            onClick={() => onOpen("profile")}
          >
            <span className="ms-row-icon">
              <UserIcon />
            </span>
            <span className="ms-row-title">Account</span>
            <span className="ms-row-value">
              {username ? `@${username}` : "Not set"}
            </span>
            <ChevronRightIcon />
          </button>
        </div>
      </section>

      <section className="ms-section">
        <p className="ms-section-label">Privacy &amp; security</p>
        <div className="ms-card">
          <button
            type="button"
            className="ms-row"
            onClick={() => onOpen("security")}
          >
            <span className="ms-row-icon">
              <LockIcon />
            </span>
            <span className="ms-row-title">Security and Access</span>
            <ChevronRightIcon />
          </button>
          <button
            type="button"
            className="ms-row"
            onClick={() => onOpen("privacy")}
          >
            <span className="ms-row-icon">
              <ShieldIcon />
            </span>
            <span className="ms-row-title">Privacy and Safety</span>
            <ChevronRightIcon />
          </button>
        </div>
      </section>

      <p className="ms-footnote">
        Only settings backed by working account features are shown. Notifications,
        payments, messages and other roadmap modules are not configurable yet.
      </p>
    </>
  );
}

function AccountProfileScreen({
  client,
  userId,
  username: initialUsername,
  activeRole,
  notice,
  setNotice,
  onRefreshProfile,
  onOpenRoles,
}: {
  client: TrueStaySupabaseClient;
  userId: string;
  username: string | null;
  activeRole: UserRole | null;
  notice: Notice;
  setNotice: (notice: Notice) => void;
  onRefreshProfile: () => Promise<ProfileSummary>;
  onOpenRoles: () => void;
}) {
  const [username, setUsername] = useState(initialUsername ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUsername(initialUsername ?? "");
  }, [initialUsername]);

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const validation = validateUsername(username);
    if (!validation.ok) {
      setNotice({ kind: "error", text: validation.message });
      return;
    }

    setSaving(true);
    try {
      const result = await updateUsername(client, userId, validation.username);
      setUsername(result.username);
      await onRefreshProfile();
      setNotice({ kind: "success", text: "Your username was updated." });
    } catch (error) {
      setNotice({ kind: "error", text: describeUsernameError(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="ms-section">
        <h2 className="ms-section-label">Username</h2>
        <div className="ms-card ms-card-pad">
          <p className="ms-help">
            This is your public TrueStay username. It is 3–20 characters using
            lowercase letters, numbers and underscores, and must start with a
            letter. Your email address stays private and is never shown on the
            settings overview.
          </p>

          {notice && (
            <p
              className={`ms-alert ms-alert-${notice.kind}`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          )}

          <form className="ms-form" onSubmit={saveUsername}>
            <label htmlFor="ms-username">Username</label>
            <div className="ms-input-prefix">
              <span aria-hidden="true">@</span>
              <input
                id="ms-username"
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
              className="ms-btn ms-btn-primary"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save username"}
            </button>
          </form>
        </div>
      </section>

      <section className="ms-section">
        <p className="ms-section-label">Role</p>
        <div className="ms-card">
          <button type="button" className="ms-row" onClick={onOpenRoles}>
            <span className="ms-row-icon">
              <UsersIcon />
            </span>
            <span className="ms-row-title">Switch Role</span>
            <span className="ms-row-value">{roleDisplayName(activeRole)}</span>
            <ChevronRightIcon />
          </button>
        </div>
      </section>
    </>
  );
}

function AccountSecurityScreen({
  client,
  email: initialEmail,
  notice,
  setNotice,
  signingOut,
  onSignOut,
}: {
  client: TrueStaySupabaseClient;
  email: string | null;
  notice: Notice;
  setNotice: (notice: Notice) => void;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [email, setEmail] = useState(initialEmail ?? "");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [updatingEmail, setUpdatingEmail] = useState(false);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (newPassword.length < 8) {
      setNotice({
        kind: "error",
        text: "Use a password with at least 8 characters.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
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
      setConfirmNewPassword("");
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
      if (data.user) setEmail(data.user.email ?? "");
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

  async function signOut() {
    setNotice(null);
    try {
      await onSignOut();
    } catch (error) {
      setNotice({
        kind: "error",
        text: describeAuthError(
          error,
          "We couldn’t sign you out. Check your connection and try again.",
        ),
      });
    }
  }

  return (
    <>
      {notice && (
        <p
          className={`ms-alert ms-alert-${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      <section className="ms-section">
        <p className="ms-section-label">Sign-in email</p>
        <div className="ms-card ms-card-pad">
          <p className="ms-current-value">
            <span>Current email</span>
            <strong>{email || "Not available"}</strong>
          </p>
          {pendingEmail && (
            <p className="ms-help" role="status">
              Waiting for confirmation of {pendingEmail}. Your email changes
              after you open the confirmation link.
            </p>
          )}
          <form className="ms-form" onSubmit={changeEmail}>
            <label htmlFor="ms-new-email">New email address</label>
            <input
              id="ms-new-email"
              type="email"
              autoComplete="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder={email || "you@example.com"}
              required
            />
            <button
              type="submit"
              className="ms-btn ms-btn-primary"
              disabled={updatingEmail}
            >
              {updatingEmail ? "Sending…" : "Change email"}
            </button>
          </form>
        </div>
      </section>

      <section className="ms-section">
        <p className="ms-section-label">Password</p>
        <div className="ms-card ms-card-pad">
          <form className="ms-form" onSubmit={changePassword}>
            <label htmlFor="ms-new-password">New password</label>
            <input
              id="ms-new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
            <label htmlFor="ms-confirm-password">Confirm new password</label>
            <input
              id="ms-confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmNewPassword}
              onChange={(event) => setConfirmNewPassword(event.target.value)}
              required
            />
            <button
              type="submit"
              className="ms-btn ms-btn-primary"
              disabled={updatingPassword}
            >
              {updatingPassword ? "Updating…" : "Change password"}
            </button>
          </form>
        </div>
      </section>

      <section className="ms-section">
        <p className="ms-section-label">Session</p>
        <div className="ms-card">
          <button
            type="button"
            className="ms-row ms-row-button"
            onClick={() => void signOut()}
            disabled={signingOut}
          >
            <span className="ms-row-title">
              {signingOut ? "Signing out…" : "Sign out"}
            </span>
            <span className="ms-row-value">End all sessions</span>
          </button>
        </div>
      </section>
    </>
  );
}

function AccountPrivacyScreen({
  client,
  onAccountDeleted,
}: {
  client: TrueStaySupabaseClient;
  onAccountDeleted: () => Promise<void>;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [deletionMethod, setDeletionMethod] =
    useState<AccountDeletionMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmationRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!dialogOpen) return;
    let active = true;
    setDeletionMethod(null);
    const focusTimer = window.setTimeout(() => confirmationRef.current?.focus(), 20);
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        setDialogOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    void client.auth
      .getUser()
      .then(({ data }) => {
        if (active) setDeletionMethod(resolveAccountDeletionMethod(data.user));
      })
      .catch(() => {
        if (active) setDeletionMethod("recent_login");
      });
    return () => {
      active = false;
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [busy, client, dialogOpen]);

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

    if (confirmation.trim() !== "DELETE") {
      setError("Type DELETE to confirm account deletion.");
      return;
    }
    if (deletionMethod === "password" && !password) {
      setError("Enter your current password to confirm account deletion.");
      return;
    }

    setBusy(true);
    try {
      await requestAccountDeletion(client, {
        confirmation: confirmation.trim(),
        password: deletionMethod === "password" ? password : undefined,
      });
      clearTruestayLocalCache(window.localStorage);
      clearTruestayLocalCache(window.sessionStorage);
      await clearSessionAfterAccountDeletion(client);
      await onAccountDeleted();
    } catch (deletionError) {
      setError(describeAccountDeletionError(deletionError));
      setBusy(false);
    }
  }

  return (
    <>
      <section className="ms-section">
        <p className="ms-section-label">Account data</p>
        <div className="ms-card ms-card-pad">
          <p className="ms-help">
            Your profile, username and sign-in details are stored with TrueStay
            and our Supabase backend. Your email address is kept private and is
            never shown on the settings overview or public property pages.
          </p>
        </div>
      </section>

      <section className="ms-section ms-danger-zone">
        <p className="ms-section-label">Delete Account</p>
        <div className="ms-card ms-card-pad">
          <h2 className="ms-danger-title">Delete your TrueStay account</h2>
          <p className="ms-help">
            Permanently remove your TrueStay account and personal profile data.
            This action cannot be undone.
          </p>
          <ul className="ms-consequences">
            <li>
              Your profile, username, roles and verification requests are
              removed.
            </li>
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
            className="ms-btn ms-btn-danger ms-btn-block"
            onClick={openDialog}
          >
            Delete Account
          </button>
        </div>
      </section>

      {dialogOpen && (
        <div
          className="ms-dialog-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div
            className="ms-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ms-delete-title"
            aria-describedby="ms-delete-description"
          >
            <h2 id="ms-delete-title">Delete your account?</h2>
            <p id="ms-delete-description" className="ms-help">
              This permanently closes your TrueStay account. If your account
              owns or manages property records, those records are retained
              anonymised where required and your representative access is
              revoked.
            </p>

            {deletionMethod === null ? (
              <p className="ms-help" role="status">
                Checking your sign-in security…
              </p>
            ) : deletionMethod === "password" ? (
              <p className="ms-help">
                Enter your current password to verify this request.
              </p>
            ) : (
              <p className="ms-help">
                For security, you may need to sign out and sign in again before
                a social sign-in account can be deleted.
              </p>
            )}

            <form className="ms-form" onSubmit={deleteAccount}>
              <label htmlFor="ms-delete-confirm">
                Type DELETE to confirm
              </label>
              <input
                ref={confirmationRef}
                id="ms-delete-confirm"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder="DELETE"
                required
              />

              {deletionMethod === "password" && (
                <>
                  <label htmlFor="ms-delete-password">Current password</label>
                  <input
                    id="ms-delete-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </>
              )}

              {error && (
                <p className="ms-alert ms-alert-error" role="alert">
                  {error}
                </p>
              )}

              <div className="ms-dialog-actions">
                <button
                  type="button"
                  className="ms-btn ms-btn-secondary"
                  onClick={closeDialog}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ms-btn ms-btn-danger"
                  disabled={
                    busy ||
                    deletionMethod === null ||
                    confirmation.trim() !== "DELETE" ||
                    (deletionMethod === "password" && password.length === 0)
                  }
                >
                  {busy ? "Deleting…" : "Permanently delete account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function AccountRolesScreen({
  client,
  userId,
  activeRole,
  notice,
  setNotice,
  onRefreshProfile,
}: {
  client: TrueStaySupabaseClient;
  userId: string;
  activeRole: UserRole | null;
  notice: Notice;
  setNotice: (notice: Notice) => void;
  onRefreshProfile: () => Promise<ProfileSummary>;
}) {
  const [grantedRoles, setGrantedRoles] = useState<UserRole[]>([]);
  const [verifications, setVerifications] = useState<RoleVerificationSummary[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [busyRole, setBusyRole] = useState<SelfServiceRole | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const [roles, records] = await Promise.all([
          listGrantedRoles(client, userId),
          listOwnRoleVerifications(client, userId),
        ]);
        if (!active) return;
        setGrantedRoles(roles);
        setVerifications(records);
      } catch {
        if (active) {
          setLoadError(
            "We couldn’t load your roles right now. Check your connection and try again.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [client, userId, reloadKey]);

  async function chooseRole(role: SelfServiceRole) {
    setNotice(null);
    const isGranted = grantedRoles.includes(role);
    setBusyRole(role);
    try {
      await activateSelfServiceRole(client, role, { isGranted });
      await onRefreshProfile();
      const [roles, records] = await Promise.all([
        listGrantedRoles(client, userId),
        listOwnRoleVerifications(client, userId),
      ]);
      setGrantedRoles(roles);
      setVerifications(records);
      setNotice({
        kind: "success",
        text: `You are now using TrueStay as ${roleDisplayName(role)}.`,
      });
    } catch (error) {
      setNotice({ kind: "error", text: describeRoleManagementError(error) });
    } finally {
      setBusyRole(null);
    }
  }

  const isAdminAccount = grantedRoles.includes("admin");

  return (
    <>
      <p className="ms-help ms-help-standalone">
        Role activation is separate from verification. Administrator access is
        protected and cannot be selected or granted here.
      </p>

      {notice && (
        <p
          className={`ms-alert ms-alert-${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="ms-card ms-card-pad">
          <p className="ms-help">Loading your roles…</p>
        </div>
      ) : loadError ? (
        <div className="ms-card ms-card-pad" role="alert">
          <p className="ms-alert ms-alert-error">{loadError}</p>
          <button
            type="button"
            className="ms-btn ms-btn-secondary"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      ) : isAdminAccount ? (
        <div className="ms-card ms-card-pad">
          <p className="ms-help">
            This account has protected administrator access. Self-service role
            switching is not available for administrator accounts.
          </p>
        </div>
      ) : (
        <div className="ms-card ms-role-list">
          {SELF_SERVICE_ROLES.map((role) => {
            const info = selfServiceRoleInfo(role);
            const isCurrent = activeRole === role;
            const isGranted = grantedRoles.includes(role);

            return (
              <div
                className={`ms-role-item ${isCurrent ? "is-current" : ""}`}
                key={role}
              >
                <span className="ms-row-icon">
                  <RoleIcon role={role} />
                </span>
                <div className="ms-role-copy">
                  <div className="ms-role-head">
                    <strong>{info.name}</strong>
                    {isCurrent && <span className="ms-badge">Current</span>}
                  </div>
                  <p>{info.description}</p>
                  <span className="ms-role-meta">
                    {verificationLabel(role, verifications, isGranted)}
                  </span>
                </div>
                {!isCurrent && (
                  <button
                    type="button"
                    className="ms-btn ms-btn-secondary ms-btn-sm"
                    onClick={() => void chooseRole(role)}
                    disabled={busyRole !== null}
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
    </>
  );
}
