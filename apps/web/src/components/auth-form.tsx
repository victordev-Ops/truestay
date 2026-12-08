"use client";
import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createWebBrowserClient, signInWithGoogle } from "@truestay/data-access";

type Mode = "login" | "signup" | "forgot" | "reset";

const labels: Record<Mode, [string, string, string]> = {
  login: ["Login to TrueStay", "Welcome back. Sign in to continue your property journey.", "Sign in"],
  signup: ["Create your TrueStay account", "Search homes, connect with agents and manage property activity.", "Create account"],
  forgot: ["Reset your password", "Enter your email and we’ll send you a secure reset link.", "Send reset link"],
  reset: ["Choose a new password", "Use a strong password you have not used elsewhere.", "Update password"],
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
  const client = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    return url && key ? createWebBrowserClient({ url, publishableKey: key }) : null;
  }, []);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function clearAlerts() {
    setError("");
    setMessage("");
  }

  async function handleGoogle() {
    clearAlerts();
    if (!client) {
      setError("Supabase is not configured. Add the web URL and publishable key to apps/web/.env.local.");
      return;
    }
    setBusy(true);
    try {
      await signInWithGoogle(client, {
        redirectTo: `${window.location.origin}/auth/callback`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in could not start. Please try again.");
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearAlerts();
    if (!client) {
      setError("Supabase is not configured. Add the web URL and publishable key to apps/web/.env.local.");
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
    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace("/onboarding");
        router.refresh();
      } else if (mode === "signup") {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/onboarding");
          router.refresh();
        } else {
          setMessage("Account created. Check your email and confirm your address before signing in.");
        }
      } else if (mode === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        });
        if (error) throw error;
        setMessage("If an account exists for that email, a password reset link has been sent.");
      } else {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        setMessage("Password updated. You can now sign in.");
        window.setTimeout(() => router.replace("/login"), 800);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const [title, description, button] = labels[mode];

  return (
    <main className="auth-page">
      <section className="auth-shell">
        <aside className="auth-promo">
          <Link className="auth-promo-brand" href="/">TrueStay</Link>
          <div className="auth-promo-body">
            <p className="auth-promo-eyebrow">PROPERTY, SIMPLIFIED</p>
            <h2>Find a home you can truly call your own.</h2>
            <p className="auth-promo-copy">
              Discover rental and sale listings across Nigeria and connect with the people behind them.
            </p>
            <ul className="auth-promo-points">
              <li>Search by location, price and property type</li>
              <li>Connect with agents and landlords</li>
              <li>Manage inspections and rentals in one place</li>
            </ul>
          </div>
          <p className="auth-promo-foot">One account for your whole property journey.</p>
        </aside>

        <section className="auth-panel">
          <Link className="auth-brand" href="/">TrueStay</Link>
          <p className="auth-eyebrow">YOUR PROPERTY JOURNEY STARTS HERE</p>
          <h1>{title}</h1>
          <p className="auth-description">{description}</p>

          {(mode === "login" || mode === "signup") && (
            <>
              <button type="button" className="auth-google" onClick={handleGoogle} disabled={busy}>
                <GoogleMark />
                Continue with Google
              </button>
              <div className="auth-divider"><span>or continue with email</span></div>
            </>
          )}

          <form className="auth-form" onSubmit={submit}>
            {mode === "signup" && <label>Full name<input autoComplete="name" value={name} onChange={e => setName(e.target.value)} required /></label>}
            {mode !== "reset" && <label>Email address<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>}
            {(mode === "login" || mode === "signup" || mode === "reset") && <label>{mode === "reset" ? "New password" : "Password"}<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} value={password} onChange={e => setPassword(e.target.value)} required /></label>}
            {mode === "reset" && <label>Confirm new password<input type="password" minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} required /></label>}
            {error && <p className="auth-alert auth-error" role="alert">{error}</p>}
            {message && <p className="auth-alert auth-success" role="status">{message}</p>}
            <button className="auth-submit" disabled={busy}>{busy ? "Please wait…" : button}</button>
          </form>

          {mode === "login" && <p className="auth-small"><Link href="/forgot-password">Forgot password?</Link></p>}
          <div className="auth-footer">
            {mode === "login" && <>New to TrueStay? <Link href="/signup">Create an account</Link></>}
            {mode === "signup" && <>Already registered? <Link href="/login">Sign in</Link></>}
            {(mode === "forgot" || mode === "reset") && <>Back to <Link href="/login">sign in</Link></>}
          </div>
          <Link className="auth-back" href="/">← Back to property search</Link>
        </section>
      </section>
    </main>
  );
}
