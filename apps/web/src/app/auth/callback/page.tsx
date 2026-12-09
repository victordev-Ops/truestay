"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { describeAuthError } from "@truestay/data-access";
import { resolvePostAuthPath, safeNextPath } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type CallbackState = "working" | "error";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [state, setState] = useState<CallbackState>("working");
  const [message, setMessage] = useState("Confirming your account…");

  useEffect(() => {
    let active = true;
    const client = getSupabaseBrowserClient();
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const issue =
      params.get("error_description") ??
      params.get("error") ??
      hashParams.get("error_description") ??
      hashParams.get("error");

    if (issue) {
      setState("error");
      setMessage(describeAuthError(issue, "Sign-in was cancelled. You can try again."));
      return;
    }

    if (!client) {
      setState("error");
      setMessage("Sign-in is not available in this environment yet.");
      return;
    }

    const supabase = client;
    const code = params.get("code");
    const next = safeNextPath(params.get("next"));

    async function run() {
      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!active) return;

        if (error || !data.session?.user) {
          setState("error");
          setMessage(
            describeAuthError(
              error,
              "This sign-in link is invalid or has expired. Request a new link.",
            ),
          );
          return;
        }

        if (next === "/reset-password") {
          router.replace("/reset-password");
          return;
        }

        try {
          const destination = await resolvePostAuthPath(supabase, data.session.user.id, { next });
          if (active) router.replace(destination);
        } catch {
          if (active) router.replace(next ?? "/");
        }
        return;
      }

      // Already signed in (for example, an email confirmation link that was
      // opened a second time). Continue instead of showing a dead end.
      const { data } = await supabase.auth.getSession();

      if (!active) return;

      if (data.session?.user) {
        try {
          const destination = await resolvePostAuthPath(supabase, data.session.user.id, { next });
          if (active) router.replace(destination);
        } catch {
          if (active) router.replace(next ?? "/");
        }
        return;
      }

      setState("error");
      setMessage("This confirmation link is invalid or has expired. Request a new link.");
    }

    void run();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="auth-page">
      <section className="auth-panel auth-standalone" aria-live="polite">
        <p className="auth-eyebrow">TRUESTAY ACCOUNT</p>
        <h1>{state === "working" ? "Finishing sign-in" : "Sign-in needs attention"}</h1>
        <p className="auth-description">{message}</p>
        {state === "error" && (
          <div className="onboarding-actions">
            <Link className="btn btn-primary" href="/login">
              Return to sign in
            </Link>
            <Link className="btn btn-secondary" href="/">
              Browse properties
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
