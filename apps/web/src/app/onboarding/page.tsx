"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  completeRoleOnboardingVerified,
  describeAuthError,
  describeOnboardingError,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  signOutCurrentUser,
} from "@truestay/data-access";
import {
  ONBOARDING_OPTIONS,
  roleDisplayName,
  type OnboardingOption,
  type UserRole,
} from "@truestay/types";
import { destinationForRole } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type Status = "checking" | "ready" | "saving" | "error";

export default function OnboardingPage() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("checking");
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedId, setSelectedId] = useState<OnboardingOption["id"] | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [conflictRole, setConflictRole] = useState<UserRole | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    async function check() {
      setStatus("checking");
      setError("");

      const client = getSupabaseBrowserClient();

      if (!client) {
        if (active) {
          setError("Account setup is not available in this environment yet.");
          setStatus("error");
        }
        return;
      }

      const { data: sessionData, error: sessionError } = await client.auth.getSession();

      if (!active) return;

      if (sessionError && !isAuthSessionMissingError(sessionError)) {
        setError(
          describeAuthError(
            sessionError,
            "We couldn’t check your session. Check your connection and try again.",
          ),
        );
        setStatus("error");
        return;
      }

      if (!sessionData.session?.user) {
        router.replace("/login?next=/onboarding");
        return;
      }

      const user = sessionData.session.user;
      setUserId(user.id);
      setEmail(user.email ?? "");

      try {
        const profile = await getOrRecoverProfileSummary(client, user.id);

        if (!active) return;

        if (profile.primary_role) {
          router.replace(
            destinationForRole(profile.active_role ?? profile.primary_role),
          );
          router.refresh();
          return;
        }

        setFullName(profile.full_name ?? "");
        setStatus("ready");
      } catch (loadError) {
        if (!active) return;
        setError(
          describeAuthError(
            loadError,
            "We couldn’t load your account details. Check your connection and try again.",
          ),
        );
        setStatus("error");
      }
    }

    void check();

    return () => {
      active = false;
    };
  }, [reloadKey, router]);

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

    if (!userId) {
      setError("Your session has expired. Please sign in again to finish setup.");
      return;
    }

    setStatus("saving");
    setError("");
    setConflictRole(null);

    let saved = false;

    try {
      const result = await completeRoleOnboardingVerified(
        client,
        userId,
        selected.role,
      );

      if (result.status === "conflict") {
        setConflictRole(result.currentRole);
        setError(
          `Your account already has the ${roleDisplayName(result.currentRole)} primary role. Each account has one primary role; request an additional role from Account → Switch Role instead.`,
        );
        setStatus("ready");
        return;
      }

      saved = true;
    } catch (err) {
      setError(describeOnboardingError(err));
      setStatus("ready");
      return;
    }

    if (!saved) {
      setStatus("ready");
      return;
    }

    if (selected.intent) {
      // Preference only; never used for authorization.
      try {
        await client.auth.updateUser({ data: { housing_intent: selected.intent } });
      } catch {
        // Role onboarding has already succeeded; preference failure is non-blocking.
      }
    }

    router.replace(destinationForRole(selected.role));
    router.refresh();
  }

  async function signOut() {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setError("We couldn’t sign you out right now. Please try again.");
      return;
    }

    setSigningOut(true);
    try {
      await signOutCurrentUser(client);
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(
        describeAuthError(
          err,
          "We couldn’t sign you out. Check your connection and try again.",
        ),
      );
    } finally {
      setSigningOut(false);
    }
  }

  if (status === "checking") {
    return (
      <main className="auth-page">
        <section className="auth-panel auth-standalone" aria-live="polite">
          <p className="auth-eyebrow">TRUESTAY ONBOARDING</p>
          <h1>Checking your account…</h1>
          <p className="auth-description">This only takes a moment.</p>
        </section>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="auth-page">
        <section className="auth-panel auth-standalone" aria-live="polite">
          <p className="auth-eyebrow">TRUESTAY ONBOARDING</p>
          <h1>We couldn’t load your account</h1>
          <p className="auth-description">
            Your session is still active. Check your connection and try again.
          </p>
          {error && (
            <p className="auth-alert auth-error" role="alert" aria-live="polite">
              {error}
            </p>
          )}
          <div className="onboarding-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Try again
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void signOut()}
              disabled={signingOut}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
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
              Choose your primary role. You can request additional roles later from Account →
              Switch Role.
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
                      setConflictRole(null);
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
              TrueStay will save this role to your profile. You can request additional roles later
              from Account → Switch Role.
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

            {conflictRole && (
              <div className="onboarding-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const destination = destinationForRole(conflictRole);
                    setConflictRole(null);
                    router.replace(destination);
                    router.refresh();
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
                  setError("");
                  setConflictRole(null);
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

        <button
          type="button"
          className="auth-text-button"
          onClick={() => void signOut()}
          disabled={signingOut}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </section>
    </main>
  );
}
