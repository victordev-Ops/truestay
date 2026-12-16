"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  describeAuthError,
  exchangeAuthCode,
  parseAuthCallbackUrl,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import { resolvePostAuthPath } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type CallbackState = "working" | "profile-error" | "error";

const exchangeCache = new Map<string, ReturnType<typeof exchangeAuthCode>>();

function exchangeCodeOnce(client: TrueStaySupabaseClient, code: string) {
  const cached = exchangeCache.get(code);
  if (cached) {
    return cached;
  }

  const promise = exchangeAuthCode(client, code);
  exchangeCache.set(code, promise);
  return promise;
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [state, setState] = useState<CallbackState>("working");
  const [message, setMessage] = useState("Confirming your account…");
  const [userId, setUserId] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const client = getSupabaseBrowserClient();
    const parsed = parseAuthCallbackUrl(window.location.href);
    const next = parsed.next;

    setNextPath(next);

    if (parsed.error) {
      setState("error");
      setMessage(
        describeAuthError(parsed.error, "Sign-in was cancelled. You can try again."),
      );
      return;
    }

    if (!client) {
      setState("error");
      setMessage("Sign-in is not available in this environment yet.");
      return;
    }

    const supabase = client;

    async function establishSession() {
      if (parsed.code) {
        try {
          const outcome = await exchangeCodeOnce(supabase, parsed.code);
          return outcome.userId;
        } catch (exchangeError: unknown) {
          // Repeated execution of an already-used link may still have a valid
          // session from the first successful exchange. Otherwise report the
          // link as expired/invalid.
          const { data: existing, error: sessionError } =
            await supabase.auth.getSession();

          if (!active) return null;

          if (existing.session?.user) {
            return existing.session.user.id;
          }

          setState("error");
          setMessage(
            describeAuthError(
              exchangeError ?? sessionError,
              next === "/reset-password"
                ? "This password reset link is invalid or has expired. Request a new reset link."
                : "This confirmation link is invalid or has expired. Request a new link.",
            ),
          );
          return null;
        }
      }

      const sessionResult = await supabase.auth.getSession();
      const existingUser = sessionResult.data.session?.user ?? null;

      if (!active) return null;

      if (sessionResult.error && !existingUser) {
        setState("error");
        setMessage(
          describeAuthError(
            sessionResult.error,
            "This confirmation link is invalid or has expired. Request a new link.",
          ),
        );
        return null;
      }

      if (existingUser) {
        return existingUser.id;
      }

      setState("error");
      setMessage(
        next === "/reset-password"
          ? "This password reset link is invalid or has expired. Request a new reset link."
          : "This confirmation link is invalid or has expired. Request a new link.",
      );
      return null;
    }

    void establishSession().then((resolvedUserId) => {
      if (!active || !resolvedUserId) return;

      if (next === "/reset-password") {
        setMessage("Opening password reset…");
        router.replace("/reset-password");
        return;
      }

      setMessage("Loading your account…");
      setUserId(resolvedUserId);
    });

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!userId) return;

    const client = getSupabaseBrowserClient();
    if (!client) {
      setState("error");
      setMessage("Sign-in is not available in this environment yet.");
      return;
    }

    let active = true;
    setState("working");
    setMessage("Loading your account…");

    void resolvePostAuthPath(client, userId, { next: nextPath })
      .then((destination) => {
        if (!active) return;
        router.replace(destination);
        router.refresh();
      })
      .catch(() => {
        if (!active) return;
        setState("profile-error");
        setMessage(
          "Your email is confirmed and your session is active, but we couldn’t load your account details right now. Check your connection and try again.",
        );
      });

    return () => {
      active = false;
    };
  }, [attempt, nextPath, router, userId]);

  const resetFlow = nextPath === "/reset-password";

  return (
    <main className="auth-page">
      <section className="auth-panel auth-standalone" aria-live="polite">
        <p className="auth-eyebrow">TRUESTAY ACCOUNT</p>
        <h1>
          {state === "working"
            ? "Finishing sign-in"
            : state === "profile-error"
              ? "Almost there"
              : "Sign-in needs attention"}
        </h1>
        <p className="auth-description" role="status">
          {message}
        </p>

        {state === "profile-error" && (
          <div className="onboarding-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </button>
            <Link className="btn btn-secondary" href="/">
              Browse properties
            </Link>
          </div>
        )}

        {state === "error" && (
          <div className="onboarding-actions">
            {resetFlow ? (
              <Link className="btn btn-primary" href="/forgot-password">
                Request a new reset link
              </Link>
            ) : (
              <Link className="btn btn-primary" href="/login">
                Return to sign in
              </Link>
            )}
            {!resetFlow && (
              <Link className="btn btn-secondary" href="/signup">
                Create an account
              </Link>
            )}
            {resetFlow && (
              <Link className="btn btn-secondary" href="/login">
                Return to sign in
              </Link>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
