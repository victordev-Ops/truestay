/// <reference types="vite/client" />
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import {
  activateSelfServiceRole,
  completeRoleOnboardingVerified,
  createMobileClient,
  describeAuthError,
  describeOnboardingError,
  describeRoleManagementError,
  exchangeAuthCode,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  parseAuthCallbackUrl,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutCurrentUser,
  signUpWithEmail,
  updatePassword,
  type AsyncStorageAdapter,
  type EmailAuthOutcome,
  type ProfileSummary,
} from "@truestay/data-access";
import {
  ONBOARDING_OPTIONS,
  roleCanManageProperties,
  roleDisplayName,
  type OnboardingOption,
  type SelfServiceRole,
  type UserRole,
} from "@truestay/types";
import {
  buildMobileAuthRedirect,
  MOBILE_SIGNUP_CONFIRMATION_MESSAGE,
} from "./auth-copy";
import { AccountSettings } from "./AccountSettings";
import { ListingFlow } from "./ListingFlow";
import { BottomNav } from "./BottomNav";
import { BillsView } from "./BillsView";
import { DashboardView } from "./DashboardView";
import { HomeView } from "./HomeView";
import { ServiceCategoryView, ServicesView } from "./ModuleViews";
import { PropertiesView } from "./PropertiesView";
import { PropertyDetailView } from "./PropertyDetailView";
import { SiteHeader } from "./SiteHeader";
import { TermsView } from "./TermsView";
import {
  type AccountScreenId,
  type Destination,
  type PropertySearchParams,
  type RootView,
} from "./navigation";

type View = RootView;
type AuthStatus =
  | "missing-config"
  | "loading-session"
  | "unauthenticated"
  | "loading-profile"
  | "onboarding-required"
  | "ready"
  | "profile-error"
  | "auth-error";
type User = { id: string; email?: string };
type Notice = { kind: "error" | "success"; text: string } | null;

const exchangeCache = new Map<string, Promise<EmailAuthOutcome>>();

function exchangeCodeOnce(client: NonNullable<ReturnType<typeof createMobileClient>>, code: string) {
  const cached = exchangeCache.get(code);
  if (cached) return cached;
  const promise = exchangeAuthCode(client, code);
  exchangeCache.set(code, promise);
  return promise;
}

const DRAFT_KEY = "truestay.mobile.onboarding-option";

/** Explicit localStorage adapter so session + PKCE state survive app restarts. */
const localAdapter: AsyncStorageAdapter = {
  getItem: async (key) => window.localStorage.getItem(key),
  setItem: async (key, value) => window.localStorage.setItem(key, value),
  removeItem: async (key) => window.localStorage.removeItem(key),
};

function readDraft(): OnboardingOption["id"] | null {
  try {
    const value = window.localStorage.getItem(DRAFT_KEY);
    if (!value) return null;
    return ONBOARDING_OPTIONS.some((option) => option.id === value)
      ? (value as OnboardingOption["id"])
      : null;
  } catch {
    return null;
  }
}

function GoogleMark() {
  return (
    <svg className="auth-google-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

export default function App() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const client = useMemo(
    () => (url && key ? createMobileClient({ url, publishableKey: key }, localAdapter) : null),
    [url, key],
  );

  // Guests always land on the browsable home screen. Authentication is only
  // required when an action needs an account.
  const [view, setView] = useState<View>("home");
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    url && key ? "loading-session" : "missing-config",
  );
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [accountRole, setAccountRole] = useState<UserRole | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [selectedId, setSelectedId] = useState<OnboardingOption["id"] | null>(readDraft);
  const [confirming, setConfirming] = useState(false);
  const [conflictRole, setConflictRole] = useState<UserRole | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [propertySlug, setPropertySlug] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [propertyParams, setPropertyParams] = useState<PropertySearchParams | undefined>(undefined);
  const [propertiesKey, setPropertiesKey] = useState(0);
  const [accountScreen, setAccountScreen] = useState<AccountScreenId>("settings");
  const [accountKey, setAccountKey] = useState(0);
  const [pendingSection, setPendingSection] = useState<string | null>(null);
  const [homeScrollKey, setHomeScrollKey] = useState(0);

  const selected = ONBOARDING_OPTIONS.find((option) => option.id === selectedId) ?? null;

  function clearNotice() {
    setNotice(null);
  }

  function chooseOption(id: OnboardingOption["id"]) {
    setSelectedId(id);
    clearNotice();
    try {
      window.localStorage.setItem(DRAFT_KEY, id);
    } catch {
      // Draft persistence is a convenience only.
    }
  }

  function applyProfile(nextProfile: ProfileSummary) {
    setProfile(nextProfile);
    setAccountRole(nextProfile.active_role ?? nextProfile.primary_role ?? null);
    if (nextProfile.full_name) setName(nextProfile.full_name);
  }

  async function loadProfile(userId: string): Promise<ProfileSummary> {
    if (!client) {
      throw new Error("Account services are not configured.");
    }

    setAuthStatus("loading-profile");
    const profileResult = await getOrRecoverProfileSummary(client, userId);
    applyProfile(profileResult);
    return profileResult;
  }

  async function refreshProfile(): Promise<ProfileSummary> {
    if (!client || !user) {
      throw new Error("Account services are not available right now.");
    }
    const nextProfile = await getOrRecoverProfileSummary(client, user.id);
    applyProfile(nextProfile);
    return nextProfile;
  }

  async function switchHeaderRole(nextRole: SelfServiceRole): Promise<string | null> {
    if (!client || !user) return "Account services are not available right now.";
    if (nextRole === accountRole) return null;
    try {
      await activateSelfServiceRole(client, nextRole);
      await refreshProfile();
      setNotice({
        kind: "success",
        text: `You are now using TrueStay as ${roleDisplayName(nextRole)}.`,
      });
      return null;
    } catch (error) {
      return describeRoleManagementError(error);
    }
  }

  async function afterAuthenticated(userId: string, userEmail?: string | null) {
    setEmail(userEmail ?? "");
    if (!client) return;

    try {
      const profile = await loadProfile(userId);

      if (profile.primary_role) {
        setAuthStatus("ready");
        setView("home");
        return;
      }

      // New or unfinished accounts continue to role selection.
      setAuthStatus("onboarding-required");
      setView("onboarding");
      setConfirming(false);
    } catch (error) {
      // A temporary profile failure must not be treated as signed out.
      setAuthStatus("profile-error");
      setView("home");
      setNotice({
        kind: "error",
        text: describeAuthError(
          error,
          "We couldn’t load your account details. Check your connection and try again.",
        ),
      });
    }
  }

  async function retryProfile() {
    if (!client || !user) return;
    clearNotice();
    await afterAuthenticated(user.id, user.email ?? null);
  }

  useEffect(() => {
    if (!client) {
      setAuthStatus("missing-config");
      return;
    }

    const supabase = client;
    let active = true;

    setAuthStatus("loading-session");

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      setUser(
        session?.user
          ? { id: session.user.id, email: session.user.email ?? undefined }
          : null,
      );

      if (event === "PASSWORD_RECOVERY") {
        setEmail(session?.user.email ?? "");
        setAuthStatus("ready");
        setView("reset");
      }

      if (event === "SIGNED_OUT") {
        setProfile(null);
        setAccountRole(null);
        setAuthStatus("unauthenticated");
        setView("home");
      }
    });

    async function handleAuthUrl(incoming: string) {
      if (Capacitor.isNativePlatform()) {
        await Browser.close().catch(() => undefined);
      }

      const parsed = parseAuthCallbackUrl(incoming);

      if (parsed.error) {
        setNotice({
          kind: "error",
          text: describeAuthError(parsed.error, "Sign-in was cancelled. You can try again whenever you are ready."),
        });
        setAuthStatus("unauthenticated");
        setView("login");
        return;
      }

      if (!parsed.code) return;

      let outcome: EmailAuthOutcome;
      try {
        outcome = await exchangeCodeOnce(supabase, parsed.code);
      } catch (exchangeError) {
        const { data: existing } = await supabase.auth.getSession();
        if (!active) return;

        if (existing.session?.user) {
          outcome = {
            userId: existing.session.user.id,
            email: existing.session.user.email ?? null,
            hasSession: true,
          };
        } else {
          setNotice({
            kind: "error",
            text: describeAuthError(
              exchangeError,
              parsed.next === "/reset-password"
                ? "This password reset link is invalid or has expired. Request a new reset link."
                : "This sign-in link is invalid or has expired. Please try again.",
            ),
          });
          setAuthStatus("unauthenticated");
          setView(parsed.next === "/reset-password" ? "forgot" : "login");
          return;
        }
      }

      if (!active) return;

      setUser({ id: outcome.userId, email: outcome.email ?? undefined });
      setEmail(outcome.email ?? "");

      if (parsed.next === "/reset-password") {
        setAuthStatus("ready");
        setView("reset");
        return;
      }

      await afterAuthenticated(outcome.userId, outcome.email);
    }

    const appUrlListener = CapacitorApp.addListener("appUrlOpen", ({ url }) => {
      void handleAuthUrl(url);
    });

    (async () => {
      const parsed = parseAuthCallbackUrl(location.href);

      if (parsed.error) {
        setNotice({
          kind: "error",
          text: describeAuthError(parsed.error, "Sign-in was cancelled. You can try again."),
        });
        setAuthStatus("unauthenticated");
        setView("login");
        history.replaceState({}, document.title, location.pathname);
        return;
      }

      if (parsed.code) {
        await handleAuthUrl(location.href);
        history.replaceState({}, document.title, location.pathname);
        return;
      }

      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      if (error && !isAuthSessionMissingError(error)) {
        // A session restoration failure is an auth error, not signed-out state.
        setAuthStatus("auth-error");
        setNotice({ kind: "error", text: describeAuthError(error) });
        return;
      }

      if (data.session?.user) {
        setUser({ id: data.session.user.id, email: data.session.user.email ?? undefined });
        setEmail(data.session.user.email ?? "");
        await afterAuthenticated(data.session.user.id, data.session.user.email);
        return;
      }

      setAuthStatus("unauthenticated");
    })();

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
      void appUrlListener.then((listener) => listener.remove());
    };
    // The mobile client is stable for the life of the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, retryKey]);

  async function googleLogin() {
    clearNotice();

    if (!client) {
      setNotice({
        kind: "error",
        text: "Sign-in is not available in this environment yet. Please try again later.",
      });
      return;
    }

    setBusy(true);

    try {
      const native = Capacitor.isNativePlatform();
      const oauthUrl = await signInWithGoogle(client, {
        redirectTo: buildMobileAuthRedirect(native, location.origin),
        skipBrowserRedirect: native,
      });

      if (native && oauthUrl) {
        await Browser.open({ url: oauthUrl });
      }
    } catch (error) {
      setNotice({
        kind: "error",
        text: describeAuthError(error, "Google sign-in could not start. Please try again."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearNotice();

    if (!client) {
      setNotice({
        kind: "error",
        text: "Sign-in is not available in this environment yet. Please try again later.",
      });
      return;
    }

    if ((view === "signup" || view === "reset") && password.length < 8) {
      setNotice({ kind: "error", text: "Use a password with at least 8 characters." });
      return;
    }

    if (view === "reset" && password !== confirm) {
      setNotice({ kind: "error", text: "The passwords do not match." });
      return;
    }

    setBusy(true);

    try {
      if (view === "login") {
        const outcome = await signInWithEmail(client, {
          email,
          password,
        });
        setUser({ id: outcome.userId, email: outcome.email ?? undefined });
        await afterAuthenticated(outcome.userId, outcome.email);
      } else if (view === "signup") {
        const native = Capacitor.isNativePlatform();
        const outcome = await signUpWithEmail(client, {
          email,
          password,
          fullName: name,
          emailRedirectTo: buildMobileAuthRedirect(native, location.origin),
        });

        if (outcome.hasSession) {
          setUser({ id: outcome.userId, email: outcome.email ?? undefined });
          await afterAuthenticated(outcome.userId, outcome.email);
        } else {
          setNotice({
            kind: "success",
            text: MOBILE_SIGNUP_CONFIRMATION_MESSAGE,
          });
          setView("login");
        }
      } else if (view === "forgot") {
        await requestPasswordReset(
          client,
          email,
          buildMobileAuthRedirect(
            Capacitor.isNativePlatform(),
            location.origin,
            "/reset-password",
          ),
        );
        setNotice({
          kind: "success",
          text: "If an account exists for that email, a password reset link has been sent.",
        });
      } else {
        await updatePassword(client, password);
        setPassword("");
        setConfirm("");
        try {
          await signOutCurrentUser(client);
          setUser(null);
          setProfile(null);
          setAccountRole(null);
          setAuthStatus("unauthenticated");
          setNotice({ kind: "success", text: "Password updated. Sign in with your new password." });
          setView("login");
        } catch (signOutError) {
          const errorNotice: Notice = {
            kind: "error",
            text: describeAuthError(
              signOutError,
              "Your password was updated, but we couldn’t sign you out automatically. Sign out from your account when ready.",
            ),
          };
          setNotice(errorNotice);
          setView("account");
        }
      }
    } catch (error) {
      setNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function finishRole() {
    if (!client || !selected) {
      setNotice({ kind: "error", text: "Choose how you want to use TrueStay to continue." });
      return;
    }

    if (!user) {
      setNotice({ kind: "error", text: "Your session has expired. Please sign in again to finish setup." });
      setView("login");
      return;
    }

    setBusy(true);
    clearNotice();
    setConflictRole(null);

    try {
      const result = await completeRoleOnboardingVerified(
        client,
        user.id,
        selected.role,
      );

      if (result.status === "conflict") {
        setConflictRole(result.currentRole);
        setAccountRole(result.currentRole);
        setAuthStatus("ready");
        setNotice({
          kind: "error",
          text: `Your account already has the ${roleDisplayName(result.currentRole)} primary role. Each account has one primary role; request an additional role from Account → Switch Role instead.`,
        });
        setConfirming(false);
        return;
      }

      if (selected.intent) {
        await client.auth
          .updateUser({ data: { housing_intent: selected.intent } })
          .catch(() => undefined);
      }

      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // Draft persistence is a convenience only.
      }

      setAccountRole(result.role);
      setProfile((current) =>
        current
          ? {
              ...current,
              primary_role: current.primary_role ?? result.role,
              active_role: result.role,
            }
          : current,
      );
      setAuthStatus("ready");
      setConfirming(false);
      setView("home");
      setNotice({
        kind: "success",
        text: "Your role is saved. Welcome to TrueStay.",
      });
    } catch (error) {
      setNotice({ kind: "error", text: describeOnboardingError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function logout(options: { rethrow?: boolean } = {}) {
    if (!client) {
      const missingConfig = new Error("Account services are not configured.");
      setNotice({
        kind: "error",
        text: "We couldn’t sign you out right now. Check your connection and try again.",
      });
      if (options.rethrow) throw missingConfig;
      return;
    }

    setSigningOut(true);
    clearNotice();
    try {
      await signOutCurrentUser(client);
      // Local state is cleared only after Supabase confirms sign-out.
      setUser(null);
      setProfile(null);
      setAccountRole(null);
      setAuthStatus("unauthenticated");
      setView("home");
    } catch (error) {
      const errorNotice: Notice = {
        kind: "error",
        text: describeAuthError(
          error,
          "We couldn’t sign you out. Check your connection and try again.",
        ),
      };
      setNotice(errorNotice);
      if (options.rethrow) throw error;
    } finally {
      setSigningOut(false);
    }
  }

  async function handleAccountDeleted() {
    setUser(null);
    setProfile(null);
    setAccountRole(null);
    setEmail("");
    setAuthStatus("unauthenticated");
    setView("home");
    setNotice({
      kind: "success",
      text: "Your TrueStay account has been deleted. You have been signed out.",
    });
  }

  function openAuth(next: "login" | "signup" | "forgot" | "reset") {
    clearNotice();
    setPassword("");
    setConfirm("");
    setView(next);
  }

  function handlePostProperty() {
    clearNotice();

    if (!user) {
      setView("signup");
      return;
    }

    if (authStatus === "profile-error") {
      setNotice({
        kind: "error",
        text: "We couldn’t load your account details yet. Retry loading your account before continuing.",
      });
      return;
    }

    if (!accountRole) {
      setView("onboarding");
      setConfirming(false);
      return;
    }

    if (!roleCanManageProperties(accountRole)) {
      setNotice({
        kind: "error",
        text: `Your active role is ${roleDisplayName(accountRole)}. Choose Agent or Landlord from Account → Switch Role to list properties.`,
      });
      setView("account");
      return;
    }

    if (!client || !url || !key) {
      setNotice({
        kind: "error",
        text: "Property listing is not available because account services are not configured.",
      });
      return;
    }

    setView("listing");
  }

  useEffect(() => {
    if (view !== "home" || !pendingSection) return;
    const timer = window.requestAnimationFrame(() => {
      const target = document.getElementById(pendingSection);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    return () => window.cancelAnimationFrame(timer);
  }, [view, pendingSection, homeScrollKey]);

  useEffect(() => {
    if (view === "home" && pendingSection) return;
    window.scrollTo({ top: 0, left: 0 });
  }, [view, propertiesKey, propertySlug, serviceId, pendingSection]);

  function navigate(destination: Destination) {
    clearNotice();
    switch (destination.view) {
      case "home":
        setView("home");
        setPendingSection(destination.section ?? null);
        setHomeScrollKey((value) => value + 1);
        break;
      case "properties":
        setPropertyParams(destination.params);
        setPropertiesKey((value) => value + 1);
        setView("properties");
        break;
      case "property":
        setPropertySlug(destination.slug);
        setView("property");
        break;
      case "services":
        setView("services");
        break;
      case "service":
        setServiceId(destination.id);
        setView("service");
        break;
      case "bills":
        setView("bills");
        break;
      case "dashboard":
        setView("dashboard");
        break;
      case "listing":
        handlePostProperty();
        break;
      case "account":
        setAccountScreen(destination.screen ?? "settings");
        setAccountKey((value) => value + 1);
        setView("account");
        break;
      case "login":
      case "signup":
      case "forgot":
      case "reset":
        openAuth(destination.view);
        break;
      case "onboarding":
        setView("onboarding");
        break;
      case "terms":
        setView("terms");
        break;
    }
  }

  function headerRetry() {
    if (user) void retryProfile();
    else setRetryKey((value) => value + 1);
  }

  function activeHeaderId(): string {
    if (view === "home") {
      if (pendingSection === "home-services") return "home-services";
      if (pendingSection === "help") return "help";
      if (pendingSection === "about") return "about";
      return "home";
    }
    if (view === "property") return "properties";
    if (view === "properties") {
      if (propertyParams?.featured) return "featured";
      if (propertyParams?.mode === "sale") return "buy";
      if (propertyParams?.mode === "commercial") return "commercial";
      if (propertyParams?.mode === "rent") return "rent";
      return "properties";
    }
    if (view === "services" || view === "service") return "home-services";
    if (view === "bills") return "bills";
    if (view === "dashboard") return "dashboard";
    if (view === "listing") return "post";
    if (view === "account") {
      if (accountScreen === "roles") return "switch-role";
      if (accountScreen === "security") return "security";
      if (accountScreen === "privacy") return "privacy";
      return "account-settings";
    }
    if (view === "login") return "login";
    if (view === "signup") return "signup";
    return "";
  }

  if (view === "onboarding") {
    return (
      <main className="auth-page">
        <header className="auth-topbar">
          <a
            className="auth-topbar-brand"
            href="/"
            aria-label="TrueStay home"
            onClick={(event) => {
              event.preventDefault();
              setView("home");
            }}
          >
            <img src="/brand/truestay-logo-dark.svg" alt="TrueStay" width={126} height={38} />
          </a>
          <a
            className="auth-topbar-link"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              setView("home");
            }}
          >
            Browse as guest
          </a>
        </header>

        <section className="auth-panel auth-panel-wide auth-standalone">
          <div className="onboarding-progress" aria-label={`Step ${confirming ? 2 : 1} of 2`}>
            <span className="active" />
            <span className={confirming ? "active" : ""} />
          </div>

          {confirming ? (
            <>
              <p className="auth-eyebrow">CONFIRM YOUR ACCOUNT</p>
              <h1>You’re almost set.</h1>
              <p className="auth-description">
                TrueStay will save this role to your profile. You can request additional roles
                later from Account → Switch Role.
              </p>

              <div className="onboarding-summary">
                <div>
                  <span>Account type</span>
                  <strong>{selected?.title ?? roleDisplayName(selected?.role ?? null)}</strong>
                </div>
                <div>
                  <span>Role</span>
                  <strong>{roleDisplayName(selected?.role ?? null)}</strong>
                </div>
                {name && (
                  <div>
                    <span>Name</span>
                    <strong>{name}</strong>
                  </div>
                )}
                {email && (
                  <div>
                    <span>Email</span>
                    <strong>{email}</strong>
                  </div>
                )}
              </div>

              {notice && (
                <p
                  className={`auth-alert auth-${notice.kind === "error" ? "error" : "success"}`}
                  role={notice.kind === "error" ? "alert" : "status"}
                >
                  {notice.text}
                </p>
              )}

              {conflictRole && (
                <div className="onboarding-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setConflictRole(null);
                      setConfirming(false);
                      setView("home");
                    }}
                  >
                    Continue as {roleDisplayName(conflictRole)}
                  </button>
                </div>
              )}

              <div className="onboarding-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setConfirming(false);
                    clearNotice();
                  }}
                  disabled={busy}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="auth-submit"
                  onClick={() => void finishRole()}
                  disabled={busy}
                >
                  {busy ? "Saving…" : "Finish setup"}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="auth-eyebrow">ONE ACCOUNT, YOUR WAY</p>
              <h1>How will you use TrueStay?</h1>
              <p className="auth-description">
                Choose your primary role. You can request additional roles later from Account →
                Switch Role.
              </p>

              <div className="role-grid" role="group" aria-label="Choose your account type">
                {ONBOARDING_OPTIONS.map((option) => {
                  const isSelected = selectedId === option.id;
                  return (
                    <button
                      type="button"
                      key={option.id}
                      className={`role-option ${isSelected ? "selected" : ""}`}
                      onClick={() => chooseOption(option.id)}
                      aria-pressed={isSelected}
                    >
                      <span className="role-option-head">
                        <span className="role-radio" aria-hidden="true">
                          {isSelected ? "✓" : ""}
                        </span>
                        <span className="role-tag">{option.tag}</span>
                      </span>
                      <strong>{option.title}</strong>
                      <span>{option.description}</span>
                    </button>
                  );
                })}
              </div>

              {notice && (
                <p
                  className={`auth-alert auth-${notice.kind === "error" ? "error" : "success"}`}
                  role={notice.kind === "error" ? "alert" : "status"}
                >
                  {notice.text}
                </p>
              )}

              <button
                type="button"
                className="auth-submit"
                onClick={() => {
                  if (!selected) {
                    setNotice({
                      kind: "error",
                      text: "Choose how you want to use TrueStay to continue.",
                    });
                    return;
                  }
                  clearNotice();
                  setConfirming(true);
                }}
                disabled={busy}
              >
                Continue
              </button>
            </>
          )}

          <button
            type="button"
            className="auth-text-button"
            onClick={() => void logout()}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </section>
      </main>
    );
  }

  if (view === "login" || view === "signup" || view === "forgot" || view === "reset") {
    const [authTitle, authDescription, authButton] =
      view === "login"
        ? ["Sign in to TrueStay", "Continue your property journey.", "Sign in"]
        : view === "signup"
          ? [
              "Create your TrueStay account",
              "Save properties, contact agents and manage your property activity.",
              "Create account",
            ]
          : view === "forgot"
            ? [
                "Reset your password",
                "We’ll send a secure reset link to your email.",
                "Send reset link",
              ]
            : ["Choose a new password", "Use at least 8 characters.", "Update password"];

    return (
      <main className="auth-page">
        <header className="auth-topbar">
          <a
            className="auth-topbar-brand"
            href="/"
            aria-label="TrueStay home"
            onClick={(event) => {
              event.preventDefault();
              setView("home");
            }}
          >
            <img src="/brand/truestay-logo-dark.svg" alt="TrueStay" width={126} height={38} />
          </a>
          <a
            className="auth-topbar-link"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              setView("home");
            }}
          >
            Browse as guest
          </a>
        </header>

        <section className="auth-shell">
          <aside className="auth-promo" aria-label="About TrueStay">
            <div className="auth-promo-body">
              <p className="auth-promo-eyebrow">PROPERTY, SIMPLIFIED</p>
              <h2>One account for your whole property journey.</h2>
              <p className="auth-promo-copy">
                Discover rentals and properties for sale across Nigeria, connect with the people
                behind them, and keep the details that matter in one place.
              </p>
              <ul className="auth-promo-points">
                <li>Search by location, price and property type</li>
                <li>Contact agents and landlords</li>
                <li>Manage inspections and property activity</li>
              </ul>
            </div>
            <p className="auth-promo-foot">Verification-first. Transparent by design.</p>
          </aside>

          <section className="auth-panel">
            <p className="auth-eyebrow">YOUR PROPERTY JOURNEY STARTS HERE</p>
            <h1>{authTitle}</h1>
            <p className="auth-description">{authDescription}</p>

            {(view === "login" || view === "signup") && (
              <>
                <button
                  type="button"
                  className="auth-google"
                  onClick={() => void googleLogin()}
                  disabled={busy}
                >
                  <GoogleMark />
                  Continue with Google
                </button>
                <div className="auth-divider">
                  <span>or continue with email</span>
                </div>
              </>
            )}

            <form className="auth-form" onSubmit={submit}>
              {view === "signup" && (
                <label>
                  Full name
                  <input
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                </label>
              )}
              {view !== "reset" && (
                <label>
                  Email address
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </label>
              )}
              {(view === "login" || view === "signup" || view === "reset") && (
                <label>
                  {view === "reset" ? "New password" : "Password"}
                  <input
                    type="password"
                    autoComplete={view === "login" ? "current-password" : "new-password"}
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>
              )}
              {view === "reset" && (
                <label>
                  Confirm new password
                  <input
                    type="password"
                    minLength={8}
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    required
                  />
                </label>
              )}

              {notice && (
                <p
                  className={`auth-alert auth-${notice.kind === "error" ? "error" : "success"}`}
                  role={notice.kind === "error" ? "alert" : "status"}
                >
                  {notice.text}
                </p>
              )}

              <button className="auth-submit" disabled={busy}>
                {busy ? "Please wait…" : authButton}
              </button>
            </form>

            {view === "login" && (
              <>
                <p className="auth-small">
                  <a
                    href="/forgot-password"
                    onClick={(event) => {
                      event.preventDefault();
                      openAuth("forgot");
                    }}
                  >
                    Forgot password?
                  </a>
                </p>
                <p className="auth-footer">
                  New here?{" "}
                  <a
                    href="/signup"
                    onClick={(event) => {
                      event.preventDefault();
                      openAuth("signup");
                    }}
                  >
                    Create account
                  </a>
                </p>
              </>
            )}
            {view === "signup" && (
              <p className="auth-footer">
                Already registered?{" "}
                <a
                  href="/login"
                  onClick={(event) => {
                    event.preventDefault();
                    openAuth("login");
                  }}
                >
                  Sign in
                </a>
              </p>
            )}
            {(view === "forgot" || view === "reset") && (
              <a
                className="auth-back"
                href="/login"
                onClick={(event) => {
                  event.preventDefault();
                  openAuth("login");
                }}
              >
                Back to sign in
              </a>
            )}
          </section>
        </section>
      </main>
    );
  }

  if (view === "listing") {
    if (
      !client ||
      !user ||
      !accountRole ||
      !roleCanManageProperties(accountRole) ||
      !url ||
      !key
    ) {
      return (
        <main className="mobile-auth">
          <section className="mobile-auth-card">
            <button type="button" className="mobile-brand-button" onClick={() => setView("home")}>
              TrueStay
            </button>
            <p className="mobile-auth-description">
              Switch to an Agent or Landlord role to list a property.
            </p>
            <button type="button" className="mobile-auth-back" onClick={() => setView("home")}>
              ← Back to TrueStay
            </button>
          </section>
        </main>
      );
    }

    return (
      <ListingFlow
        client={client}
        activeRole={accountRole}
        userName={profile?.full_name ?? null}
        storageEnv={{ url, publishableKey: key }}
        onBack={() => setView("home")}
        onDone={(result) => {
          setView("home");
          setNotice({
            kind: "success",
            text:
              result.mode === "published"
                ? "Your property is live on TrueStay."
                : "Your property draft is saved to your account.",
          });
        }}
        onViewProperty={(slug) => navigate({ view: "property", slug })}
        onGoWorkspace={() => navigate({ view: "dashboard" })}
      />
    );
  }

  const headerUser = user
    ? {
        id: user.id,
        name:
          profile?.full_name?.trim() ||
          (profile?.username ? `@${profile.username}` : "TrueStay member"),
        email: email || user.email || null,
        role: accountRole,
      }
    : null;

  function renderAccount() {
    if (!user) {
      return (
        <section className="section-inner acct-state">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>Sign in to manage your settings.</h1>
          <p>
            Open your role workspace, update your account details and manage security and privacy
            settings.
          </p>
          <div className="ws-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate({ view: "login" })}
            >
              Sign in
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate({ view: "signup" })}
            >
              Create account
            </button>
          </div>
        </section>
      );
    }

    if (!client || !profile) {
      if (authStatus === "profile-error" || authStatus === "auth-error") {
        return (
          <section className="section-inner acct-state" role="alert">
            <h1>We couldn’t load your settings</h1>
            <p>
              Your account could not be loaded right now. Check your connection and try again.
            </p>
            <div className="ws-actions">
              <button type="button" className="btn btn-primary" onClick={headerRetry}>
                Try again
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void logout()}
                disabled={signingOut}
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </section>
        );
      }
      return (
        <section className="section-inner acct-state" aria-live="polite">
          <p>Loading your settings…</p>
        </section>
      );
    }

    return (
      <AccountSettings
        key={accountKey}
        initialScreen={accountScreen}
        onScreenChange={setAccountScreen}
        onOpenDashboard={() => navigate({ view: "dashboard" })}
        client={client}
        userId={user.id}
        email={email || user.email || null}
        profile={profile}
        signingOut={signingOut}
        onSignOut={() => logout({ rethrow: true })}
        onProfileRefresh={refreshProfile}
        onAccountDeleted={handleAccountDeleted}
      />
    );
  }

  function renderMain() {
    if (view === "properties") {
      return (
        <PropertiesView
          key={propertiesKey}
          client={client}
          initialParams={propertyParams}
          onNavigate={navigate}
        />
      );
    }
    if (view === "property") {
      return (
        <PropertyDetailView
          key={propertySlug}
          client={client}
          slug={propertySlug}
          onNavigate={navigate}
          onPostProperty={handlePostProperty}
        />
      );
    }
    if (view === "services") return <ServicesView onNavigate={navigate} />;
    if (view === "service") {
      return <ServiceCategoryView id={serviceId} onNavigate={navigate} />;
    }
    if (view === "bills") return <BillsView onNavigate={navigate} />;
    if (view === "dashboard") {
      return (
        <DashboardView
          key={`${accountRole ?? "signed-out"}-${authStatus}`}
          client={client}
          onNavigate={navigate}
        />
      );
    }
    if (view === "account") return renderAccount();
    if (view === "terms") return <TermsView onBack={() => navigate({ view: "home" })} />;
    return <HomeView client={client} onNavigate={navigate} />;
  }

  return (
    <main className="home hp-page">
      <SiteHeader
        user={headerUser}
        authStatus={authStatus}
        activeId={activeHeaderId()}
        signingOut={signingOut}
        onSignOut={() => void logout()}
        onRetry={headerRetry}
        onNavigate={navigate}
        onSwitchRole={switchHeaderRole}
      />

      {notice && (
        <div className="hp-container">
          <div
            className={`mobile-notice ${notice.kind === "error" ? "error" : "success"}`}
            role={notice.kind === "error" ? "alert" : "status"}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={clearNotice} aria-label="Dismiss message">
              ×
            </button>
          </div>
        </div>
      )}

      {renderMain()}

      <BottomNav activeView={view} onNavigate={navigate} />
    </main>
  );
}
