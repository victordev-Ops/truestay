/// <reference types="vite/client" />
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  listPublishedProperties,
  listPublishedPropertyImages,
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
  type PublicProperty,
} from "@truestay/data-access";
import {
  ONBOARDING_OPTIONS,
  getRoleCapabilities,
  roleCanManageProperties,
  roleDisplayName,
  roleWorkspaceInfo,
  type OnboardingOption,
  type SelfServiceRole,
  type UserRole,
} from "@truestay/types";
import {
  buildMobileAuthRedirect,
  MOBILE_SIGNUP_CONFIRMATION_MESSAGE,
} from "./auth-copy";
import { AccountSettings } from "./AccountSettings";
import { AgentCRM } from "./AgentCRM";
import { ListingFlow } from "./ListingFlow";

type View =
  | "home"
  | "listing"
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "onboarding"
  | "account";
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
const HEADER_ROLE_OPTIONS: readonly SelfServiceRole[] = ["tenant", "agent", "landlord"];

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
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [propertyImages, setPropertyImages] = useState<Record<string, string>>({});
  const [feed, setFeed] = useState<Feed>("loading");
  const [mediaError, setMediaError] = useState("");
  const [search, setSearch] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<SelfServiceRole | null>(null);
  const [roleMenuError, setRoleMenuError] = useState("");
  const roleMenuRef = useRef<HTMLDivElement | null>(null);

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

  async function switchHeaderRole(nextRole: SelfServiceRole) {
    if (!client || !user || switchingRole) return;
    if (nextRole === accountRole) {
      setRoleMenuOpen(false);
      setRoleMenuError("");
      return;
    }
    setSwitchingRole(nextRole);
    setRoleMenuError("");
    try {
      await activateSelfServiceRole(client, nextRole);
      await refreshProfile();
      setRoleMenuOpen(false);
      setSwitchingRole(null);
      setNotice({
        kind: "success",
        text: `You are now using TrueStay as ${roleDisplayName(nextRole)}.`,
      });
    } catch (error) {
      setRoleMenuError(describeRoleManagementError(error));
      setSwitchingRole(null);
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
    if (!roleMenuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (roleMenuRef.current && !roleMenuRef.current.contains(event.target as Node)) {
        setRoleMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setRoleMenuOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [roleMenuOpen]);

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
        setProfile(null);
        setAccountRole(null);
        setAuthStatus("unauthenticated");
        setRoleMenuOpen(false);
        setRoleMenuError("");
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
      .then(async (rows) => {
        if (!active) return;
        setProperties(rows);
        setFeed(rows.length ? "ready" : "empty");

        if (rows.length === 0) return;

        try {
          const images = await listPublishedPropertyImages(
            client,
            rows.map((property) => property.id),
          );
          if (!active) return;
          setPropertyImages(
            images.reduce<Record<string, string>>((result, image) => {
              if (!result[image.propertyId]) result[image.propertyId] = image.url;
              return result;
            }, {}),
          );
        } catch (error) {
          console.error("Failed to load published property photos", error);
          if (active) setMediaError("Property photos could not be loaded. Please try again later.");
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load published properties", error);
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
      setRoleMenuOpen(false);
      setRoleMenuError("");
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
      if (options.rethrow) throw error;
    } finally {
      setSigningOut(false);
    }
  }

  async function handleAccountDeleted() {
    setUser(null);
    setProfile(null);
    setAccountRole(null);
    setRoleMenuOpen(false);
    setRoleMenuError("");
    setEmail("");
    setAuthStatus("unauthenticated");
    setView("home");
    setFeed("loading");
    setProperties([]);
    setNotice({
      kind: "success",
      text: "Your TrueStay account has been deleted. You have been signed out.",
    });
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
                additional roles later from Account → Switch Role.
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
      />
    );
  }

  if (view === "account") {
    if (!client || !user || !profile) {
      return (
        <main className="mobile-auth">
          <section className="mobile-auth-card">
            <button type="button" className="mobile-brand-button" onClick={() => setView("home")}>
              TrueStay
            </button>
            <p className="mobile-auth-description">Loading your account…</p>
            <button type="button" className="mobile-auth-back" onClick={() => setView("home")}>
              ← Back to TrueStay
            </button>
          </section>
        </main>
      );
    }

    return (
      <AccountSettings
        client={client}
        userId={user.id}
        email={email || user.email || null}
        profile={profile}
        signingOut={signingOut}
        onBackHome={() => setView("home")}
        onSignOut={() => logout({ rethrow: true })}
        onProfileRefresh={refreshProfile}
        onAccountDeleted={handleAccountDeleted}
      />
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
            <div className="mobile-role-switcher" ref={roleMenuRef}>
              <button
                type="button"
                className={`mobile-status ${accountRole ? "mobile-status-role" : ""}`}
                title={profile?.username ? `@${profile.username}` : undefined}
                onClick={() => {
                  setRoleMenuOpen(false);
                  setRoleMenuError("");
                  setView("account");
                }}
              >
                {accountRole ? roleDisplayName(accountRole) : "Finish setup"}
              </button>
              {accountRole && accountRole !== "admin" && (
                <>
                  <button
                    type="button"
                    className="mobile-role-trigger"
                    aria-label="Switch account role"
                    aria-haspopup="menu"
                    aria-expanded={roleMenuOpen}
                    onClick={() => {
                      setRoleMenuOpen((value) => !value);
                      setRoleMenuError("");
                    }}
                  >
                    <span aria-hidden="true">⋮</span>
                  </button>
                  {roleMenuOpen && (
                    <div className="mobile-role-menu" role="menu" aria-label="Switch role">
                      <span className="mobile-role-menu-title">Switch workspace</span>
                      {HEADER_ROLE_OPTIONS.map((nextRole) => (
                        <button
                          type="button"
                          role="menuitem"
                          key={nextRole}
                          className={`mobile-header-role-option ${
                            accountRole === nextRole ? "active" : ""
                          }`}
                          disabled={switchingRole !== null}
                          onClick={() => void switchHeaderRole(nextRole)}
                        >
                          <span>{roleDisplayName(nextRole)}</span>
                          {switchingRole === nextRole ? (
                            <span className="mobile-header-role-option-state">Switching…</span>
                          ) : accountRole === nextRole ? (
                            <span className="mobile-header-role-option-state">Current</span>
                          ) : null}
                        </button>
                      ))}
                      {roleMenuError && (
                        <p className="mobile-role-menu-error" role="alert">
                          {roleMenuError}
                        </p>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        className="mobile-role-manage"
                        onClick={() => {
                          setRoleMenuOpen(false);
                          setView("account");
                        }}
                      >
                        All account roles
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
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

      {user && accountRole && (
        <section className="mobile-workspace-banner" aria-label="Active role workspace">
          <div className="mobile-workspace-head">
            <div>
              <p className="m-kicker">{roleWorkspaceInfo(accountRole).eyebrow}</p>
              <span className="mobile-workspace-role-badge">{roleDisplayName(accountRole)}</span>
            </div>
          </div>
          <p className="m-sub">{roleWorkspaceInfo(accountRole).summary}</p>
          <ul className="mobile-workspace-caps">
            {getRoleCapabilities(accountRole).map((capability) => (
              <li key={capability.id}>
                <strong>{capability.label}</strong>
                <span>{capability.status === "live" ? "Active" : "Planned"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {user && accountRole === "agent" && (
        <AgentCRM
          key={user.id}
          storageKey={`truestay.mobile.agent-crm.v1.${user.id}`}
        />
      )}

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

      {(feed === "loading" || feed === "missing-config" || feed === "error") && (
        <div className="mobile-feed-status" aria-live="polite">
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
        </div>
      )}

      {visible.length > 0 && (
        <section className="mobile-listings" id="available-properties" aria-live="polite">
          <h2>Available properties</h2>
          {mediaError && (
            <p className="mobile-feed-message mobile-feed-error" role="alert">
              {mediaError}
            </p>
          )}
          <div className="mobile-property-list">
            {visible.map((property) => (
              <article className="mobile-property-card" key={property.id}>
                <div
                  className={`mobile-property-placeholder ${
                    propertyImages[property.id] ? "has-image" : ""
                  }`}
                >
                  {propertyImages[property.id] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="mobile-property-image"
                      src={propertyImages[property.id]}
                      alt={property.title}
                    />
                  )}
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
      )}
    </main>
  );
}
