"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  completeRoleOnboarding,
  describeOnboardingError,
  getProfileSummary,
} from "@truestay/data-access";
import {
  ONBOARDING_OPTIONS,
  roleDisplayName,
  type OnboardingOption,
  type SelfServiceRole,
} from "@truestay/types";
import { destinationForRole } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type Status = "checking" | "ready" | "saving";

export default function OnboardingPage() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("checking");
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedId, setSelectedId] = useState<OnboardingOption["id"] | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function check() {
      const client = getSupabaseBrowserClient();

      if (!client) {
        if (active) {
          setError("Account setup is not available in this environment yet.");
          setStatus("ready");
        }
        return;
      }

      const { data: sessionData, error: sessionError } = await client.auth.getSession();

      if (!active) return;

      if (sessionError) {
        setError(describeOnboardingError(sessionError));
        setStatus("ready");
        return;
      }

      if (!sessionData.session?.user) {
        router.replace("/login?next=/onboarding");
        return;
      }

      setEmail(sessionData.session.user.email ?? "");

      try {
        const profile = await getProfileSummary(client, sessionData.session.user.id);

        if (!active) return;

        if (profile?.primary_role) {
          const role = profile.primary_role as SelfServiceRole;
          router.replace(role === "admin" ? "/account" : destinationForRole(role));
          router.refresh();
          return;
        }

        setFullName(profile?.full_name ?? "");
      } catch {
        if (active) {
          setError("We couldn’t load your account details. Please refresh and try again.");
        }
      } finally {
        if (active) setStatus("ready");
      }
    }

    void check();

    return () => {
      active = false;
    };
  }, [router]);

  const selected = ONBOARDING_OPTIONS.find((option) => option.id === selectedId) ?? null;

  function continueToConfirm() {
    setError("");

    if (!selected) {
      setError("Choose how you want to use TrueStay to continue.");
      return;
    }

    setStep(2);
  }

  async function finish() {
    if (!selected) {
      setStep(1);
      setError("Choose how you want to use TrueStay to continue.");
      return;
    }

    const client = getSupabaseBrowserClient();

    if (!client) {
      setError("Account setup is not available in this environment yet.");
      return;
    }

    setStatus("saving");
    setError("");

    try {
      await completeRoleOnboarding(client, selected.role);
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : "";

      // A retried request after a lost response is still a success.
      if (code !== "23505") {
        setError(describeOnboardingError(err));
        setStatus("ready");
        return;
      }
    }

    if (selected.intent) {
      // Preference only; never used for authorization.
      await client.auth
        .updateUser({ data: { housing_intent: selected.intent } })
        .catch(() => undefined);
    }

    router.replace(destinationForRole(selected.role));
    router.refresh();
  }

  async function signOut() {
    const client = getSupabaseBrowserClient();
    if (client) await client.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  if (status === "checking") {
    return (
      <main className="auth-page">
        <section className="auth-panel auth-standalone">
          <p className="auth-eyebrow">TRUESTAY ONBOARDING</p>
          <h1>Checking your account…</h1>
          <p className="auth-description">This only takes a moment.</p>
        </section>
      </main>
    );
  }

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

      <section className="auth-panel auth-panel-wide auth-standalone">
        <div className="onboarding-progress" aria-label={`Step ${step} of 2`}>
          <span className="active" />
          <span className={step === 2 ? "active" : ""} />
        </div>

        {step === 1 ? (
          <>
            <p className="auth-eyebrow">ONE ACCOUNT, YOUR WAY</p>
            <h1>How will you use TrueStay?</h1>
            <p className="auth-description">
              Choose your primary role. You can request additional roles later.
            </p>

            <div className="role-grid" role="group" aria-label="Choose your account type">
              {ONBOARDING_OPTIONS.map((option) => {
                const isSelected = option.id === selectedId;

                return (
                  <button
                    type="button"
                    key={option.id}
                    className={`role-option ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedId(option.id);
                      setError("");
                    }}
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

            {error && (
              <p className="auth-alert auth-error" role="alert" aria-live="polite">
                {error}
              </p>
            )}

            <button className="auth-submit" onClick={continueToConfirm} disabled={status === "saving"}>
              Continue
            </button>
          </>
        ) : (
          <>
            <p className="auth-eyebrow">CONFIRM YOUR ACCOUNT</p>
            <h1>You’re almost set.</h1>
            <p className="auth-description">
              TrueStay will save this role to your profile. You can switch roles later from your
              account.
            </p>

            <div className="onboarding-summary">
              <div>
                <span>Account type</span>
                <strong>{selected?.title ?? roleDisplayName(selected?.role)}</strong>
              </div>
              <div>
                <span>Role</span>
                <strong>{roleDisplayName(selected?.role)}</strong>
              </div>
              {fullName && (
                <div>
                  <span>Name</span>
                  <strong>{fullName}</strong>
                </div>
              )}
              {email && (
                <div>
                  <span>Email</span>
                  <strong>{email}</strong>
                </div>
              )}
            </div>

            {error && (
              <p className="auth-alert auth-error" role="alert" aria-live="polite">
                {error}
              </p>
            )}

            <div className="onboarding-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setError("");
                  setStep(1);
                }}
                disabled={status === "saving"}
              >
                Back
              </button>
              <button
                type="button"
                className="auth-submit"
                onClick={() => void finish()}
                disabled={status === "saving"}
              >
                {status === "saving" ? "Saving…" : "Finish setup"}
              </button>
            </div>
          </>
        )}

        <button type="button" className="auth-text-button" onClick={() => void signOut()}>
          Sign out
        </button>
      </section>
    </main>
  );
}
