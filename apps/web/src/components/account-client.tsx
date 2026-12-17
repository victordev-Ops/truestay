"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  describeAuthError,
  getMyProfile,
  isAuthSessionMissingError,
  requestEmailChange,
  signOutCurrentUser,
  updatePassword,
} from "@truestay/data-access";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  ChatIcon,
  CheckShieldIcon,
  LogOutIcon,
  ReceiptIcon,
  StarIcon,
  UserIcon,
  WalletIcon,
} from "@/components/icons";

type ProfileRow = NonNullable<Awaited<ReturnType<typeof getMyProfile>>>;

const roleLabels: Record<string, string> = {
  tenant: "Tenant",
  agent: "Agent",
  landlord: "Landlord",
  artisan: "Artisan",
  admin: "Administrator",
};

type AccountSection = {
  id: string;
  title: string;
  description: string;
  emptyTitle: string;
  emptyCopy: string;
  icon: typeof ChatIcon;
  badge?: string;
  action?: { label: string; href: string };
};

function initialsFor(name: string, email: string | null): string {
  const source = name.trim() || email || "TrueStay";
  const parts = source.replace(/@.*/, "").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function AccountClient() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [activeSection, setActiveSection] = useState("messages");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [securityNotice, setSecurityNotice] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      setMessage("Supabase is not configured for this environment.");
      setLoading(false);
      return;
    }

    const client = supabase;
    let active = true;

    async function load() {
      try {
        const userResult = await client.auth.getUser();
        if (!active) return;

        if (userResult.error && !isAuthSessionMissingError(userResult.error)) {
          // A temporary auth error is not evidence that the session is gone.
          setMessage(
            describeAuthError(
              userResult.error,
              "We could not load your account right now. Check your connection and try again.",
            ),
          );
          return;
        }

        if (!userResult.data.user) {
          router.replace("/login?next=/account");
          return;
        }

        const row = await getMyProfile(client);
        if (!active) return;

        setProfile(row);
        setEmail(userResult.data.user.email ?? null);
      } catch (error) {
        if (active) {
          setMessage(
            describeAuthError(
              error,
              "We could not load your account right now. Please refresh and try again.",
            ),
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
  }, [router]);

  useEffect(() => {
    function syncHash() {
      const hash = window.location.hash.replace("#", "");
      if (hash) setActiveSection(hash);
    }

    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  const role = profile?.primary_role ?? null;
  const canManageProperties = role === "agent" || role === "landlord" || role === "admin";
  const displayName = profile?.full_name?.trim() || email?.split("@")[0] || "TrueStay member";

  const sections: AccountSection[] = [
    {
      id: "messages",
      title: "Messages",
      description: "Conversations with agents, landlords and service providers.",
      emptyTitle: "No conversations yet",
      emptyCopy:
        "Messaging is part of the TrueStay roadmap. Your property conversations will appear here once messaging is enabled.",
      icon: ChatIcon,
    },
    {
      id: "wallet",
      title: "Wallet & payments",
      description: "Payment history, receipts and transaction references.",
      emptyTitle: "No transactions yet",
      emptyCopy:
        "Wallet and payment history will appear here after the payment-provider integration is enabled. TrueStay never marks a payment complete without server-side verification.",
      icon: WalletIcon,
    },
    {
      id: "bookings",
      title: "Bookings & inspections",
      description: "Inspection requests, QR confirmation and visit history.",
      emptyTitle: "No inspections booked",
      emptyCopy:
        "Inspection booking will appear here once the inspection workflow is enabled. QR verification and attendance records will be handled server-side.",
      icon: CalendarIcon,
    },
  ];

  if (canManageProperties) {
    sections.push({
      id: "properties",
      title: "My properties",
      description: "Listings you create or manage on TrueStay.",
      emptyTitle: "No live listings yet",
      emptyCopy:
        "Open your listing dashboard to preview active, draft and inactive listings, track leads, messages and visits, and start a new property post. Agents can submit listings even when a landlord has no TrueStay account.",
      icon: BuildingIcon,
      badge: "Preview",
      action: { label: "Open listing dashboard", href: "/dashboard" },
    });
  }

  sections.push({
    id: "reviews",
    title: "Reviews",
    description: "Feedback tied to eligible property interactions.",
    emptyTitle: "No reviews yet",
    emptyCopy:
      "Reviews appear after an eligible completed interaction. Verified experiences and unverified opinions are kept distinct.",
    icon: StarIcon,
  });

  async function signOut() {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setMessage("We couldn’t sign you out right now. Please try again.");
      return;
    }

    setSigningOut(true);
    setMessage("");
    try {
      await signOutCurrentUser(client);
      router.replace("/");
      router.refresh();
    } catch (error) {
      // Do not clear the rendered account state when sign-out fails.
      setMessage(
        describeAuthError(error, "We couldn’t sign you out. Check your connection and try again."),
      );
    } finally {
      setSigningOut(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityNotice(null);

    const client = getSupabaseBrowserClient();
    if (!client) {
      setSecurityNotice({ kind: "error", text: "Account updates are not available right now." });
      return;
    }

    if (newPassword.length < 8) {
      setSecurityNotice({ kind: "error", text: "Use a password with at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityNotice({ kind: "error", text: "The new passwords do not match." });
      return;
    }

    setUpdatingPassword(true);
    try {
      await updatePassword(client, newPassword);
      setNewPassword("");
      setConfirmPassword("");
      setSecurityNotice({
        kind: "success",
        text: "Your password was updated. Use the new password the next time you sign in.",
      });
    } catch (error) {
      setSecurityNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingPassword(false);
    }
  }

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSecurityNotice(null);

    const client = getSupabaseBrowserClient();
    if (!client) {
      setSecurityNotice({ kind: "error", text: "Account updates are not available right now." });
      return;
    }

    const trimmed = newEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setSecurityNotice({ kind: "error", text: "Enter a valid email address." });
      return;
    }

    setUpdatingEmail(true);
    try {
      const result = await requestEmailChange(client, trimmed);
      setPendingEmail(result.pendingEmail);
      setNewEmail("");

      // Refresh the displayed auth user after requesting the change.
      const { data } = await client.auth.getUser();
      if (data.user) {
        setEmail(data.user.email ?? null);
      }

      setSecurityNotice({
        kind: "success",
        text: `We sent a confirmation link to ${result.pendingEmail}. Your email address will change after you confirm the new address.`,
      });
    } catch (error) {
      setSecurityNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingEmail(false);
    }
  }

  if (loading) {
    return (
      <main className="home account-page">
        <SiteHeader />
        <section className="account-loading">
          <div className="account-loading-card">
            <span className="account-loading-avatar" />
            <span className="account-loading-line" />
            <span className="account-loading-line short" />
          </div>
          <p>Loading your account…</p>
        </section>
        <SiteFooter />
      </main>
    );
  }

  return (
    <main className="home account-page">
      <SiteHeader />

      <section className="account-hero">
        <div className="section-inner account-hero-inner">
          <div>
            <p className="eyebrow">YOUR TRUESTAY</p>
            <h1>Your account</h1>
            <p>Manage your profile and keep track of your property journey.</p>
          </div>
          <Link className="btn btn-secondary" href="/#available-properties">
            Browse properties
            <ArrowRightIcon width={18} height={18} />
          </Link>
        </div>
      </section>

      <section className="account-main section-inner">
        {message && <p className="feed-message feed-error">{message}</p>}

        <div className="account-layout">
          <aside className="account-sidebar">
            <div className="account-profile-card">
              <span className="account-avatar" aria-hidden="true">
                {initialsFor(displayName, email)}
              </span>
              <div>
                <strong>{displayName}</strong>
                <span>{email}</span>
              </div>
              <span className="account-role">{role ? roleLabels[role] ?? role : "Profile incomplete"}</span>
              <span className="account-verified">
                <CheckShieldIcon width={15} height={15} />
                Identity verification is managed separately
              </span>
            </div>

            <nav className="account-nav" aria-label="Account sections">
              {sections.map((section) => {
                const SectionIcon = section.icon;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className={activeSection === section.id ? "active" : ""}
                    aria-current={activeSection === section.id ? "true" : undefined}
                    onClick={() => setActiveSection(section.id)}
                  >
                    <SectionIcon width={18} height={18} />
                    {section.title}
                  </a>
                );
              })}
              <Link href="/bills">
                <ReceiptIcon width={18} height={18} />
                Rent &amp; bill payments
              </Link>
              <a
                href="#security"
                className={activeSection === "security" ? "active" : ""}
                aria-current={activeSection === "security" ? "true" : undefined}
                onClick={() => setActiveSection("security")}
              >
                <UserIcon width={18} height={18} />
                Account settings
              </a>
            </nav>

            <button
              type="button"
              className="account-signout"
              onClick={() => void signOut()}
              disabled={signingOut}
            >
              <LogOutIcon width={18} height={18} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </aside>

          <div className="account-content">
            <div className="account-welcome">
              <span className="account-welcome-icon" aria-hidden="true">
                <UserIcon width={22} height={22} />
              </span>
              <div>
                <h2>Welcome, {displayName.split(" ")[0]}</h2>
                <p>
                  Your account keeps your role, listings, bookings and property activity together.
                  Modules that are still being connected are marked clearly.
                </p>
              </div>
            </div>

            <section className="account-module" id="security">
              <div className="account-module-head">
                <span className="account-module-icon" aria-hidden="true">
                  <CheckShieldIcon width={21} height={21} />
                </span>
                <div>
                  <h2>Account settings</h2>
                  <p>Update your sign-in email and password securely through Supabase Auth.</p>
                </div>
              </div>

              {securityNotice && (
                <p
                  className={`auth-alert ${securityNotice.kind === "error" ? "auth-error" : "auth-success"}`}
                  role={securityNotice.kind === "error" ? "alert" : "status"}
                  style={{ marginTop: 13 }}
                >
                  {securityNotice.text}
                </p>
              )}

              <form className="auth-form account-settings-form" onSubmit={changePassword}>
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                  />
                </label>
                <button className="btn btn-primary btn-sm" disabled={updatingPassword}>
                  {updatingPassword ? "Updating…" : "Change password"}
                </button>
              </form>

              <form className="auth-form account-settings-form" onSubmit={changeEmail}>
                <label>
                  New email address
                  <input
                    type="email"
                    autoComplete="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    placeholder={email ?? undefined}
                    required
                  />
                </label>
                {pendingEmail && (
                  <p className="auth-description" role="status">
                    Waiting for confirmation of {pendingEmail}. Check that inbox for the confirmation
                    link.
                  </p>
                )}
                <button className="btn btn-primary btn-sm" disabled={updatingEmail}>
                  {updatingEmail ? "Sending…" : "Change email"}
                </button>
              </form>
            </section>

            {sections.map((section) => {
              const SectionIcon = section.icon;
              return (
                <section className="account-module" id={section.id} key={section.id}>
                  <div className="account-module-head">
                    <span className="account-module-icon" aria-hidden="true">
                      <SectionIcon width={21} height={21} />
                    </span>
                    <div>
                      <h2>{section.title}</h2>
                      <p>{section.description}</p>
                    </div>
                    <span className="module-status">{section.badge ?? "Not live yet"}</span>
                  </div>

                  <div className="account-empty">
                    <strong>{section.emptyTitle}</strong>
                    <p>{section.emptyCopy}</p>
                    {section.action && (
                      <Link className="btn btn-primary btn-sm" href={section.action.href}>
                        {section.action.label}
                        <ArrowRightIcon width={17} height={17} />
                      </Link>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
