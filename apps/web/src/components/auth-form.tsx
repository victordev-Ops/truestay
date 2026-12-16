"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  describeAuthError,
  isAuthSessionMissingError,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutCurrentUser,
  signUpWithEmail,
  updatePassword,
} from "@truestay/data-access";
import {
  buildAuthCallbackUrl,
  resolvePostAuthPath,
  safeNextPath,
} from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type Mode = "login" | "signup" | "forgot" | "reset";

const labels: Record<Mode, [string, string, string]> = {
  login: ["Sign in to TrueStay", "Continue your property journey.", "Sign in"],
  signup: [
    "Create your TrueStay account",
    "Save properties, contact agents and manage your property activity.",
    "Create account",
  ],
  forgot: ["Reset your password", "We’ll send a secure reset link to your email.", "Send reset link"],
  reset: ["Choose a new password", "Use at least 8 characters.", "Update password"],
};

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

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [checkingRecovery, setCheckingRecovery] = useState(mode === "reset");
  const [recoveryMissing, setRecoveryMissing] = useState(false);

  useEffect(() => {
    if (mode !== "reset") return;

    const client = getSupabaseBrowserClient();
    if (!client) {
      setCheckingRecovery(false);
      return;
    }

    let active = true;
    void client.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;

        if (sessionError && !isAuthSessionMissingError(sessionError)) {
          setError(describeAuthError(sessionError));
          setCheckingRecovery(false);
          return;
        }

        if (!data.session?.user) {
          setRecoveryMissing(true);
          setError(
            "This password reset link is invalid or has expired. Request a new reset link.",
          );
        }
        setCheckingRecovery(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          describeAuthError(
            err,
            "We couldn’t verify your reset link. Check your connection and try again.",
          ),
        );
        setCheckingRecovery(false);
      });

    return () => {
      active = false;
    };
  }, [mode]);

  const nextPath =
    typeof window === "undefined"
      ? null
      : safeNextPath(new URLSearchParams(window.location.search).get("next"));

  function clearAlerts() {
    setError("");
    setMessage("");
  }

  async function handleGoogle() {
    clearAlerts();
    const client = getSupabaseBrowserClient();

    if (!client) {
      setError("Sign-in is not available in this environment yet. Please try again later.");
      return;
    }

    setBusy(true);
    try {
      await signInWithGoogle(client, {
        redirectTo: buildAuthCallbackUrl(nextPath),
      });
    } catch (err) {
      setError(describeAuthError(err, "Google sign-in could not start. Please try again."));
      setBusy(false);
    }
  }

  async function finishEmailAuth(userId: string) {
    const client = getSupabaseBrowserClient();

    if (!client) {
      setError("Sign-in is not available in this environment yet. Please try again later.");
      return;
    }

    try {
      const destination = await resolvePostAuthPath(client, userId, { next: nextPath });
      router.replace(destination);
    } catch {
      // The session is valid but the profile could not be read right now.
      // Onboarding shows a retry state and resolves the destination once the
      // profile request succeeds; never send an unresolved account home.
      router.replace("/onboarding");
      return;
    }

    router.refresh();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearAlerts();

    const client = getSupabaseBrowserClient();

    if (!client) {
      setError("Sign-in is not available in this environment yet. Please try again later.");
      return;
    }

    if ((mode === "signup" || mode === "reset") && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }

    if (mode === "reset" && password !== confirm) {
      setError("The passwords do not match.");
      return;
    }

    if (mode === "reset" && recoveryMissing) {
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        const outcome = await signInWithEmail(client, {
          email,
          password,
        });
        await finishEmailAuth(outcome.userId);
      } else if (mode === "signup") {
        const outcome = await signUpWithEmail(client, {
          email,
          password,
          fullName: name,
          emailRedirectTo: buildAuthCallbackUrl(nextPath),
        });

        if (outcome.hasSession) {
          await finishEmailAuth(outcome.userId);
        } else {
          setMessage(
            "Account created. Check your email and confirm your address. The confirmation link will bring you back to TrueStay to finish setting up your role.",
          );
        }
      } else if (mode === "forgot") {
        await requestPasswordReset(
          client,
          email,
          buildAuthCallbackUrl("/reset-password"),
        );
        setMessage(
          "If an account exists for that email, a password reset link has been sent.",
        );
      } else {
        await updatePassword(client, password);
        setPassword("");
        setConfirm("");
        setMessage("Password updated. You can now sign in with your new password.");

        try {
          await signOutCurrentUser(client);
          window.setTimeout(() => router.replace("/login"), 900);
        } catch (signOutError) {
          setError(
            describeAuthError(
              signOutError,
              "Your password was updated, but we couldn’t sign you out automatically. You are still signed in; sign out from your account when ready.",
            ),
          );
        }
      }
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  const [title, description, button] = labels[mode];

  return (
    <main className="auth-page">
      <header className="auth-topbar">
        <Link className="auth-topbar-brand" href="/" aria-label="TrueStay home">
          <Image
            src="/brand/truestay-logo-dark.svg"
            alt="TrueStay"
            width={126}
            height={38}
            priority
            unoptimized
          />
        </Link>
        <Link className="auth-topbar-link" href="/">
          Browse as guest
        </Link>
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
          <h1>{title}</h1>
          <p className="auth-description">{description}</p>

          {(mode === "login" || mode === "signup") && (
            <>
              <button
                type="button"
                className="auth-google"
                onClick={handleGoogle}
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

          {mode === "reset" && checkingRecovery && (
            <p className="auth-description" role="status" aria-live="polite">
              Checking your reset link…
            </p>
          )}

          {mode === "reset" && !checkingRecovery && recoveryMissing && (
            <>
              {error && (
                <p className="auth-alert auth-error" role="alert" aria-live="polite">
                  {error}
                </p>
              )}
              <div className="onboarding-actions">
                <Link className="btn btn-primary" href="/forgot-password">
                  Request a new reset link
                </Link>
                <Link className="btn btn-secondary" href="/login">
                  Back to sign in
                </Link>
              </div>
            </>
          )}

          {!(mode === "reset" && (checkingRecovery || recoveryMissing)) && (
          <form className="auth-form" onSubmit={submit}>
            {mode === "signup" && (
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

            {mode !== "reset" && (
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

            {(mode === "login" || mode === "signup" || mode === "reset") && (
              <label>
                {mode === "reset" ? "New password" : "Password"}
                <input
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
            )}

            {mode === "reset" && (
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

            {error && (
              <p className="auth-alert auth-error" role="alert" aria-live="polite">
                {error}
              </p>
            )}
            {message && (
              <p className="auth-alert auth-success" role="status" aria-live="polite">
                {message}
              </p>
            )}

            <button className="auth-submit" disabled={busy}>
              {busy ? "Please wait…" : button}
            </button>
          </form>
          )}

          {mode === "login" && (
            <p className="auth-small">
              <Link href="/forgot-password">Forgot password?</Link>
            </p>
          )}

          <div className="auth-footer">
            {mode === "login" && (
              <>
                New to TrueStay? <Link href="/signup">Create an account</Link>
              </>
            )}
            {mode === "signup" && (
              <>
                Already registered? <Link href="/login">Sign in</Link>
              </>
            )}
            {(mode === "forgot" || mode === "reset") && (
              <>
                {mode === "reset" && (
                  <>
                    Need a new link? <Link href="/forgot-password">Reset password</Link>
                    <br />
                  </>
                )}
                Back to <Link href="/login">sign in</Link>
              </>
            )}
          </div>

          {(mode === "login" || mode === "signup") && (
            <p className="auth-guest-note">
              You can browse properties without an account.{" "}
              <Link href="/">Continue as guest</Link>
            </p>
          )}
        </section>
      </section>
    </main>
  );
}
