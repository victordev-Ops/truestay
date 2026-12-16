/// <reference types="vite/client" />
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import {
  completeRoleOnboardingVerified,
  createMobileClient,
  describeAuthError,
  describeOnboardingError,
  exchangeAuthCode,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  listPublishedProperties,
  parseAuthCallbackUrl,
  requestEmailChange,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutCurrentUser,
  signUpWithEmail,
  updatePassword,
  type AsyncStorageAdapter,
  type EmailAuthOutcome,
  type ProfileSummary,
  type PublicProperty,
} from "@truestay/data-access";
import {
  ONBOARDING_OPTIONS,
  roleDisplayName,
  type OnboardingOption,
  type UserRole,
} from "@truestay/types";
import {
  buildMobileAuthRedirect,
  MOBILE_SIGNUP_CONFIRMATION_MESSAGE,
} from "./auth-copy";

type View = "home" | "login" | "signup" | "forgot" | "reset" | "onboarding" | "account";
type Feed = "loading" | "ready" | "empty" | "error" | "missing-config";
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

const billServices = [
  { name: "Airtime", description: "Mobile top-up" },
  { name: "Mobile data", description: "Data bundles" },
  { name: "Electricity", description: "Prepaid & postpaid" },
  { name: "Cable TV", description: "TV subscriptions" },
];

const homeServices = ["Plumbing", "Electrical", "Painting", "Cleaning", "Carpentry"];

function price(property: PublicProperty) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: (property.currency || "NGN").trim(),
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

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
    <svg className="mobile-auth-google-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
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
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feed, setFeed] = useState<Feed>("loading");
  const [search, setSearch] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<Notice>(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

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

  async function loadProfile(userId: string): Promise<ProfileSummary> {
    if (!client) {
      throw new Error("Account services are not configured.");
    }

    setAuthStatus("loading-profile");
    const profile = await getOrRecoverProfileSummary(client, userId);
    setAccountRole(profile.primary_role ?? null);
    if (profile.full_name) setName(profile.full_name);
    return profile;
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
      setFeed("missing-config");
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
        setAccountRole(null);
        setPendingEmail(null);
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

  useEffect(() => {
    if (!client || view !== "home") return;

    let active = true;

    listPublishedProperties(client, { limit: 24 })
      .then((rows) => {
        if (!active) return;
        setProperties(rows);
        setFeed(rows.length ? "ready" : "empty");
      })
      .catch(() => {
        if (active) setFeed("error");
      });

    return () => {
      active = false;
    };
  }, [client, view]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return properties;

    return properties.filter((property) =>
      [property.title, property.city, property.area, property.state, property.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [properties, search]);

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
          setAccountNotice(errorNotice);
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
          text: `Your account already has the ${roleDisplayName(result.currentRole)} primary role. Each account has one primary role; request an additional role from your account instead.`,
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

  async function logout() {
    if (!client) {
      setNotice({
        kind: "error",
        text: "We couldn’t sign you out right now. Check your connection and try again.",
      });
      return;
    }

    setSigningOut(true);
    clearNotice();
    try {
      await signOutCurrentUser(client);
      // Local state is cleared only after Supabase confirms sign-out.
      setUser(null);
      setAccountRole(null);
      setPendingEmail(null);
      setAuthStatus("unauthenticated");
      setView("home");
      setFeed("loading");
      setProperties([]);
    } catch (error) {
      const errorNotice: Notice = {
        kind: "error",
        text: describeAuthError(
          error,
          "We couldn’t sign you out. Check your connection and try again.",
        ),
      };
      setNotice(errorNotice);
      if (view === "account") setAccountNotice(errorNotice);
    } finally {
      setSigningOut(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice(null);

    if (!client) {
      setAccountNotice({ kind: "error", text: "Account updates are not available right now." });
      return;
    }
    if (newPassword.length < 8) {
      setAccountNotice({ kind: "error", text: "Use a password with at least 8 characters." });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAccountNotice({ kind: "error", text: "The new passwords do not match." });
      return;
    }

    setUpdatingPassword(true);
    try {
      await updatePassword(client, newPassword);
      setNewPassword("");
      setConfirmNewPassword("");
      setAccountNotice({
        kind: "success",
        text: "Your password was updated. Use the new password the next time you sign in.",
      });
    } catch (error) {
      setAccountNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingPassword(false);
    }
  }

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice(null);

    if (!client) {
      setAccountNotice({ kind: "error", text: "Account updates are not available right now." });
      return;
    }

    const trimmed = newEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAccountNotice({ kind: "error", text: "Enter a valid email address." });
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
        setUser((current) =>
          current ? { ...current, email: data.user.email ?? current.email } : current,
        );
      }
      setAccountNotice({
        kind: "success",
        text: `We sent a confirmation link to ${result.pendingEmail}. Your email address will change after you confirm the new address.`,
      });
    } catch (error) {
      setAccountNotice({ kind: "error", text: describeAuthError(error) });
    } finally {
      setUpdatingEmail(false);
    }
  }

  function openAuth(next: "login" | "signup" | "forgot") {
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

    setNotice({
      kind: "success",
      text: "Property listing tools are being completed for mobile. Your account is ready; publishing is currently handled on TrueStay web.",
    });
  }

  if (view === "onboarding") {
    return (
      <main className="mobile-auth">
        <section className="mobile-auth-card mobile-onboarding-card">
          <button type="button" className="mobile-brand-button" onClick={() => setView("home")}>
            TrueStay
          </button>
          <p className="mobile-auth-eyebrow">ONE ACCOUNT, YOUR WAY</p>

          {confirming ? (
            <>
              <h1>Confirm your account type</h1>
              <p className="mobile-auth-description">
                You can change this selection before finishing, and request more roles later.
              </p>

              <div className="mobile-onboarding-summary">
                <span>Selected option</span>
                <strong>{selected?.title ?? "Choose a role"}</strong>
                <span>TrueStay role</span>
                <strong>{roleDisplayName(selected?.role ?? null)}</strong>
                {name && (
                  <>
                    <span>Name</span>
                    <strong>{name}</strong>
                  </>
                )}
                {email && (
                  <>
                    <span>Email</span>
                    <strong>{email}</strong>
                  </>
                )}
              </div>

              {notice && (
                <p
                  className={`mobile-auth-alert mobile-auth-${notice.kind === "error" ? "error" : "success"}`}
                  role="alert"
                >
                  {notice.text}
                </p>
              )}

              <div className="mobile-onboarding-actions">
                <button
                  type="button"
                  className="mobile-auth-secondary"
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
                  className="mobile-auth-submit"
                  onClick={() => void finishRole()}
                  disabled={busy}
                >
                  {busy ? "Saving…" : "Finish setup"}
                </button>
              </div>
            </>
          ) : (
            <>
              <h1>How will you use TrueStay?</h1>
              <p className="mobile-auth-description">
                Choose your primary role. You can change it before submitting and request
                additional roles later.
              </p>

              <div className="mobile-role-list">
                {ONBOARDING_OPTIONS.map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    className={`mobile-role-option ${selectedId === option.id ? "selected" : ""}`}
                    onClick={() => chooseOption(option.id)}
                    aria-pressed={selectedId === option.id}
                  >
                    <span className="mobile-role-head">
                      <strong>{option.title}</strong>
                      <span className="mobile-role-tag">{option.tag}</span>
                    </span>
                    <span>{option.description}</span>
                  </button>
                ))}
              </div>

              {notice && (
                <p
                  className={`mobile-auth-alert mobile-auth-${notice.kind === "error" ? "error" : "success"}`}
                  role="alert"
                >
                  {notice.text}
                </p>
              )}

              <button
                type="button"
                className="mobile-auth-submit"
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

          {conflictRole && (
            <button
              type="button"
              className="mobile-auth-submit"
              onClick={() => {
                setConflictRole(null);
                setConfirming(false);
                setView("home");
              }}
            >
              Continue as {roleDisplayName(conflictRole)}
            </button>
          )}

          <button
            type="button"
            className="mobile-auth-secondary"
            onClick={() => void logout()}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          <button type="button" className="mobile-auth-back" onClick={() => setView("home")}>
            ← Continue browsing as guest
          </button>
        </section>
      </main>
    );
  }

  if (view === "login" || view === "signup" || view === "forgot" || view === "reset") {
    return (
      <main className="mobile-auth">
        <section className="mobile-auth-card">
          <button type="button" className="mobile-brand-button" onClick={() => setView("home")}>
            TrueStay
          </button>
          <p className="mobile-auth-eyebrow">YOUR PROPERTY JOURNEY STARTS HERE</p>
          <h1>
            {view === "login"
              ? "Welcome back"
              : view === "signup"
                ? "Create your account"
                : view === "forgot"
                  ? "Reset your password"
                  : "Choose a new password"}
          </h1>
          <p className="mobile-auth-description">
            {view === "login"
              ? "Sign in to continue to your TrueStay account."
              : view === "signup"
                ? "Save properties, contact agents and manage your property activity."
                : view === "forgot"
                  ? "Enter your email and we’ll send a secure reset link."
                  : "Use at least 8 characters."}
          </p>

          {(view === "login" || view === "signup") && (
            <>
              <button
                type="button"
                className="mobile-auth-google"
                onClick={() => void googleLogin()}
                disabled={busy}
              >
                <GoogleMark />
                Continue with Google
              </button>
              <div className="mobile-auth-divider">
                <span>or continue with email</span>
              </div>
            </>
          )}

          <form className="mobile-auth-form" onSubmit={submit}>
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
                className={`mobile-auth-alert mobile-auth-${notice.kind === "error" ? "error" : "success"}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </p>
            )}

            <button className="mobile-auth-submit" disabled={busy}>
              {busy
                ? "Please wait…"
                : view === "login"
                  ? "Sign in"
                  : view === "signup"
                    ? "Create account"
                    : view === "forgot"
                      ? "Send reset link"
                      : "Update password"}
            </button>
          </form>

          <div className="mobile-auth-links">
            {view === "login" && (
              <>
                <button type="button" onClick={() => openAuth("forgot")}>
                  Forgot password?
                </button>
                <span>
                  New here?{" "}
                  <button type="button" onClick={() => openAuth("signup")}>
                    Create account
                  </button>
                </span>
              </>
            )}
            {view === "signup" && (
              <span>
                Already registered?{" "}
                <button type="button" onClick={() => openAuth("login")}>
                  Sign in
                </button>
              </span>
            )}
            {(view === "forgot" || view === "reset") && (
              <button type="button" onClick={() => openAuth("login")}>
                Back to sign in
              </button>
            )}
          </div>

          <button type="button" className="mobile-auth-back" onClick={() => setView("home")}>
            ← Continue browsing as guest
          </button>
        </section>
      </main>
    );
  }

  if (view === "account") {
    return (
      <main className="mobile-auth">
        <section className="mobile-auth-card mobile-account-card">
          <button type="button" className="mobile-brand-button" onClick={() => setView("home")}>
            TrueStay
          </button>
          <p className="mobile-auth-eyebrow">YOUR ACCOUNT</p>
          <h1>Account settings</h1>
          <p className="mobile-auth-description">
            Manage your sign-in email and password. Your primary role is{" "}
            {roleDisplayName(accountRole)}.
          </p>

          <div className="mobile-onboarding-summary">
            <span>Email address</span>
            <strong>{email || user?.email || "Not available"}</strong>
            {name && (
              <>
                <span>Name</span>
                <strong>{name}</strong>
              </>
            )}
            {pendingEmail && (
              <>
                <span>Pending email confirmation</span>
                <strong>{pendingEmail}</strong>
              </>
            )}
          </div>

          {accountNotice && (
            <p
              className={`mobile-auth-alert mobile-auth-${accountNotice.kind === "error" ? "error" : "success"}`}
              role={accountNotice.kind === "error" ? "alert" : "status"}
            >
              {accountNotice.text}
            </p>
          )}

          {pendingEmail && (
            <p className="mobile-auth-description">
              Check {pendingEmail} for the confirmation link. Your email address changes after the
              link is confirmed.
            </p>
          )}

          <form className="mobile-auth-form" onSubmit={changePassword}>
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
                value={confirmNewPassword}
                onChange={(event) => setConfirmNewPassword(event.target.value)}
                required
              />
            </label>
            <button className="mobile-auth-submit" disabled={updatingPassword}>
              {updatingPassword ? "Updating…" : "Change password"}
            </button>
          </form>

          <form className="mobile-auth-form" onSubmit={changeEmail}>
            <label>
              New email address
              <input
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                placeholder={email || user?.email || undefined}
                required
              />
            </label>
            <button className="mobile-auth-submit" disabled={updatingEmail}>
              {updatingEmail ? "Sending…" : "Change email"}
            </button>
          </form>

          <button
            type="button"
            className="mobile-auth-secondary"
            onClick={() => void logout()}
            disabled={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          <button type="button" className="mobile-auth-back" onClick={() => setView("home")}>
            ← Back to TrueStay
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="mobile-home">
      <header className="mobile-topbar">
        <button
          type="button"
          className="mobile-brand-button"
          onClick={() => setView("home")}
          aria-label="TrueStay home"
        >
          <img
            src="/brand/truestay-logo-dark.svg"
            alt="TrueStay"
            className="mobile-brand-logo"
            width={124}
            height={32}
          />
        </button>

        {authStatus === "loading-session" || authStatus === "loading-profile" ? (
          <div className="mobile-header-actions">
            <span className="mobile-status" role="status">Loading account…</span>
          </div>
        ) : authStatus === "profile-error" || authStatus === "auth-error" ? (
          <div className="mobile-header-actions">
            <span className="mobile-status">Account unavailable</span>
            <button
              type="button"
              className="mobile-header-cta"
              onClick={() => {
                if (user) void retryProfile();
                else setRetryKey((value) => value + 1);
              }}
            >
              Retry
            </button>
            {user && (
              <button
                type="button"
                className="mobile-header-text"
                onClick={() => void logout()}
                disabled={signingOut}
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            )}
          </div>
        ) : user ? (
          <div className="mobile-header-actions">
            <button
              type="button"
              className="mobile-status"
              title={user.email ?? undefined}
              onClick={() => {
                setAccountNotice(null);
                setView("account");
              }}
            >
              {accountRole ? roleDisplayName(accountRole) : "Finish setup"}
            </button>
            {authStatus === "onboarding-required" || !accountRole ? (
              <button type="button" className="mobile-header-cta" onClick={() => setView("onboarding")}>
                Finish setup
              </button>
            ) : null}
            <button
              type="button"
              className="mobile-header-text"
              onClick={() => void logout()}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        ) : (
          <div className="mobile-header-actions">
            <button type="button" className="mobile-header-text" onClick={() => openAuth("login")}>
              Sign in
            </button>
            <button type="button" className="mobile-header-cta" onClick={() => openAuth("signup")}>
              Create account
            </button>
          </div>
        )}
      </header>

      {notice && (
        <div className={`mobile-notice ${notice.kind === "error" ? "error" : "success"}`} role="status">
          <span>{notice.text}</span>
          <button type="button" onClick={clearNotice} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}

      <section className="mobile-intro" aria-label="TrueStay introduction">
        <div className="mobile-intro-media">
          <video
            className="mobile-intro-video"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster="/media/truestay-hero.avif"
            aria-label="TrueStay home animation"
          >
            <source src="/media/truestay-hero.webm" type="video/webm" />
          </video>
        </div>
      </section>

      <section className="mobile-discovery" aria-label="TrueStay services and discovery">
        <p className="eyebrow mobile-center">EVERYTHING PROPERTY, IN ONE PLACE</p>
        <h1 className="mobile-discovery-title">Find a home. Manage life around it.</h1>

        <div className="m-discover-grid-a" id="search-property">
          <div className="m-card m-card-search">
            <div className="m-card-copy">
              <p className="m-kicker">Buy &amp; Rent Effortlessly</p>
              <h2>Search Property</h2>
              <p className="m-sub">Residential &amp; Commercial</p>
              <div className="m-search">
                <label className="sr-only" htmlFor="m-search">
                  Search city, area or property
                </label>
                <input
                  id="m-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      document
                        .getElementById("available-properties")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }
                  }}
                  placeholder="Search city, area or property"
                />
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById("available-properties")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Search
                </button>
              </div>
            </div>
            <div className="m-card-art" aria-hidden="true">
              <svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="mb1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fff" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#fff" stopOpacity="0.06" />
                  </linearGradient>
                </defs>
                <rect x="28" y="92" width="72" height="150" rx="4" fill="url(#mb1)" />
                <rect x="44" y="110" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35" />
                <rect x="72" y="110" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35" />
                <rect x="44" y="136" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35" />
                <rect x="72" y="136" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35" />
                <rect x="54" y="196" width="20" height="46" rx="2" fill="#fff" fillOpacity="0.25" />
                <path d="M118 242V118l62-44 62 44v124z" fill="url(#mb1)" />
                <path d="M108 124l72-52 72 52" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round" />
                <rect x="152" y="142" width="22" height="22" rx="3" fill="#fff" fillOpacity="0.35" />
                <rect x="186" y="142" width="22" height="22" rx="3" fill="#fff" fillOpacity="0.35" />
                <rect x="166" y="188" width="28" height="54" rx="3" fill="#fff" fillOpacity="0.28" />
                <rect x="0" y="238" width="320" height="8" rx="2" fill="#fff" fillOpacity="0.18" />
              </svg>
            </div>
          </div>

          <div className="m-discover-stack">
            <button type="button" className="m-card m-card-post" onClick={handlePostProperty}>
              <div className="m-card-copy">
                <p className="m-kicker">For landlords &amp; agents</p>
                <h2>Post Your Property</h2>
                <p className="m-sub">List your property and reach genuine tenants and buyers.</p>
              </div>
              <span className="m-arrow" aria-hidden="true">
                →
              </span>
            </button>
            <a className="m-card m-card-explore" href="#available-properties">
              <div className="m-card-copy">
                <p className="m-kicker">Homes across Nigeria</p>
                <h2>Explore Properties</h2>
                <p className="m-sub">Browse available homes, rentals and spaces ready for you.</p>
              </div>
              <span className="m-arrow" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>

        <div className="m-card m-card-services" id="home-services">
          <div className="m-services-head">
            <div>
              <p className="m-kicker">Trusted property help</p>
              <h2>Home Services</h2>
              <p className="m-sub">Find skilled artisans for everyday home needs.</p>
            </div>
            <span className="m-note">On TrueStay</span>
          </div>
          <div className="m-services-row" aria-label="Home service categories">
            {homeServices.map((service) => (
              <div className="m-service-pill" key={service}>
                <span className="m-service-name">{service}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="m-card m-card-bills-home" id="bills">
          <div className="m-services-head">
            <div>
              <p className="m-kicker">Bills &amp; Utilities</p>
              <h2>Home bills in one place</h2>
              <p className="m-sub">Airtime, data, electricity and TV.</p>
            </div>
            <span className="m-note">Planned</span>
          </div>
          <div className="m-bills-grid">
            {billServices.map((service) => (
              <div className="m-bill-item" key={service.name}>
                <strong>{service.name}</strong>
                <span>{service.description}</span>
                <em>Planned</em>
              </div>
            ))}
          </div>
          <p className="m-bills-note">
            No utility payment provider is connected yet, so no bill can be paid in the app until
            the backend integration is live.
          </p>
        </div>

        <div className="m-card m-card-payments" id="payments-protection">
          <div className="m-payments-copy">
            <p className="m-kicker">Safe &amp; transparent</p>
            <h2>Payments &amp; Protection</h2>
            <p className="m-sub">
              Property unlock and booking fees are recorded through TrueStay with a traceable
              activity trail.
            </p>
            <div className="m-payments-points">
              <span>Secure records</span>
              <span>Verified trail</span>
              <span>Protected interactions</span>
            </div>
          </div>
          <div className="m-payments-art" aria-hidden="true">
            <svg viewBox="0 0 180 140" xmlns="http://www.w3.org/2000/svg">
              <path d="M90 18l44 16v34c0 28-18 46-44 58-26-12-44-30-44-58V34z" fill="#fff" fillOpacity="0.16" stroke="#fff" strokeOpacity="0.5" strokeWidth="2.5" />
              <path d="M74 72l12 12 24-28" fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </section>

      <section className="mobile-listings" id="available-properties" aria-live="polite">
        <h2>Available properties</h2>
        {feed === "loading" && <p className="mobile-feed-message">Loading properties…</p>}
        {feed === "missing-config" && (
          <p className="mobile-feed-message">
            Property listings will appear here once the app is connected to Supabase.
          </p>
        )}
        {feed === "error" && (
          <p className="mobile-feed-message mobile-feed-error">
            We couldn’t load properties right now. Please try again shortly.
          </p>
        )}
        {feed === "empty" && (
          <p className="mobile-feed-message">
            No published properties are available yet. New approved listings will appear here.
          </p>
        )}
        {feed === "ready" && !visible.length && (
          <p className="mobile-feed-message">
            No listings match “{search.trim()}”. Try another location or keyword.
          </p>
        )}

        <div className="mobile-property-list">
          {visible.map((property) => (
            <article className="mobile-property-card" key={property.id}>
              <div className="mobile-property-placeholder">
                <span>{property.property_type.replaceAll("_", " ")}</span>
              </div>
              <div className="mobile-property-content">
                <p className="mobile-property-location">
                  {[property.area, property.city, property.state].filter(Boolean).join(", ") ||
                    "Location available on request"}
                </p>
                <h3>{property.title}</h3>
                <p className="mobile-property-description">
                  {property.description || "Property details available on TrueStay."}
                </p>
                <strong>
                  {price(property)}
                  {property.purpose === "rent" ? " / rent" : " / sale"}
                </strong>
                <p className="mobile-property-meta">
                  {property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths ·{" "}
                  {property.property_type.replaceAll("_", " ")}
                </p>
                <span>
                  {property.authorization_status === "verified"
                    ? "Authorization verified"
                    : "Authorization not verified"}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
