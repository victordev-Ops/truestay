"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ArrowRightIcon } from "@/components/icons";
import { useAccount } from "./account-provider";

type AccountPageShellProps = {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
};

export function AccountPageShell({
  title,
  subtitle,
  backHref,
  backLabel = "Settings",
  children,
}: AccountPageShellProps) {
  const { loading, error, profile, reload } = useAccount();

  if (loading) {
    return (
      <main className="home account-page acct-page">
        <SiteHeader />
        <section className="acct-state" aria-live="polite">
          <span className="acct-skeleton" />
          <p>Loading your settings…</p>
        </section>
        <SiteFooter />
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main className="home account-page acct-page">
        <SiteHeader />
        <section className="acct-state" role="alert">
          <h1>We couldn’t load your settings</h1>
          <p>
            {error ||
              "Your account could not be loaded right now. Check your connection and try again."}
          </p>
          <div className="acct-state-actions">
            <button
              type="button"
              className="acct-btn acct-btn-primary"
              onClick={reload}
            >
              Try again
            </button>
            <Link
              className="acct-btn acct-btn-secondary"
              href="/login?next=/account"
            >
              Sign in again
            </Link>
          </div>
        </section>
        <SiteFooter />
      </main>
    );
  }

  return (
    <main className="home account-page acct-page">
      <SiteHeader />
      <section className="acct-wrap">
        <div className="acct-header">
          {backHref && (
            <Link className="acct-back" href={backHref}>
              <ArrowRightIcon width={16} height={16} />
              <span>{backLabel}</span>
            </Link>
          )}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </section>
      <SiteFooter />
    </main>
  );
}
