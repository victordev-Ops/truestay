import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRightIcon,
  BellIcon,
  BuildingIcon,
  ChartIcon,
  ChevronRightIcon,
  CloseIcon,
  HelpIcon,
  HomeIcon,
  InfoIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  StarIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from "./icons";
import { roleCanManageProperties, roleDisplayName, roleWorkspaceInfo } from "@truestay/types";
import type { SelfServiceRole, UserRole } from "@truestay/types";
import { destinationFromHref, type Destination } from "./navigation";
import type { NavigationHandler } from "./discovery-feed";

export type HeaderUser = {
  id: string;
  name: string;
  email?: string | null;
  role: UserRole | null;
};

type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: ReactNode;
  hint?: string;
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

export function initialsFor(name: string, email?: string | null): string {
  const source = name.trim() || email || "TrueStay";
  const parts = source.replace(/@.*/, "").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

type SiteHeaderProps = {
  user: HeaderUser | null;
  authStatus: string;
  activeId: string;
  signingOut: boolean;
  onSignOut: () => void;
  onRetry: () => void;
  onNavigate: NavigationHandler;
  onSwitchRole?: (role: SelfServiceRole) => Promise<string | null>;
};

export function SiteHeader({
  user,
  authStatus,
  activeId,
  signingOut,
  onSignOut,
  onRetry,
  onNavigate,
  onSwitchRole,
}: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<SelfServiceRole | null>(null);
  const [roleMenuError, setRoleMenuError] = useState("");
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const roleMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
    setRoleMenuOpen(false);
  }, [activeId]);

  useEffect(() => {
    if (!roleMenuOpen) return;
    function closeOnOutside(event: PointerEvent) {
      if (!roleMenuRef.current?.contains(event.target as Node)) setRoleMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setRoleMenuOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [roleMenuOpen]);

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 40);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }

      if (event.key !== "Tab" || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  function navigateHref(href: string) {
    const destination = destinationFromHref(href);
    if (destination) onNavigate(destination);
  }

  function go(destination: Destination) {
    setOpen(false);
    onNavigate(destination);
  }

  const signedIn = Boolean(user);
  const role = user?.role ?? null;
  const canManageProperties = roleCanManageProperties(role);
  const workspace = roleWorkspaceInfo(role);

  const navGroups: NavGroup[] = [
    {
      label: "Explore",
      items: [
        { id: "home", label: "Home", href: "/", icon: <HomeIcon /> },
        {
          id: "buy",
          label: "Buy Property",
          href: "/properties?purpose=sale",
          icon: <BuildingIcon />,
        },
        {
          id: "rent",
          label: "Rent Property",
          href: "/properties?purpose=rent",
          icon: <KeyIcon />,
        },
        {
          id: "commercial",
          label: "Commercial Property",
          href: "/properties?type=commercial",
          icon: <BuildingIcon />,
        },
        {
          id: "featured",
          label: "Featured Properties",
          href: "/properties?view=featured",
          icon: <StarIcon />,
        },
      ],
    },
    {
      label: "Services",
      items: [
        { id: "home-services", label: "Home Services", href: "/#home-services", icon: <WrenchIcon /> },
        { id: "bills", label: "Rent & Bill Payments", href: "/bills", icon: <ReceiptIcon /> },
        { id: "services", label: "Artisan Marketplace", href: "/services", icon: <WrenchIcon /> },
      ],
    },
  ];

  if (signedIn) {
    const workspaceItems: NavItem[] = [];
    if (role === "agent") {
      workspaceItems.push(
        { id: "dashboard", label: "Agent Workspace", href: "/dashboard", icon: <ChartIcon /> },
        { id: "post", label: "List a Property", href: "/list-property", icon: <PlusIcon /> },
      );
    } else if (role === "landlord") {
      workspaceItems.push(
        { id: "dashboard", label: "Landlord Workspace", href: "/dashboard", icon: <ChartIcon /> },
        { id: "post", label: "Add Property / Unit", href: "/list-property", icon: <PlusIcon /> },
      );
    } else if (role === "artisan") {
      workspaceItems.push(
        { id: "dashboard", label: "Artisan Workspace", href: "/dashboard", icon: <ChartIcon /> },
      );
    } else if (role === "admin") {
      workspaceItems.push(
        { id: "dashboard", label: "Admin Overview", href: "/dashboard", icon: <ChartIcon /> },
        { id: "post", label: "List a Property", href: "/list-property", icon: <PlusIcon /> },
      );
    } else {
      workspaceItems.push(
        { id: "dashboard", label: "Tenant Hub", href: "/dashboard", icon: <ChartIcon /> },
      );
    }

    navGroups.splice(1, 0, {
      label: role ? `${roleDisplayName(role)} Workspace` : "Workspace",
      items: workspaceItems,
    });

    navGroups.push({
      label: "Your TrueStay",
      items: [
        { id: "account-settings", label: "Account settings", href: "/account", icon: <UserIcon /> },
        {
          id: "switch-role",
          label: "Manage roles",
          href: "/account/roles",
          icon: <UsersIcon />,
          hint: role ? roleDisplayName(role) : undefined,
        },
        {
          id: "security",
          label: "Security and Access",
          href: "/account/security",
          icon: <LockIcon />,
        },
        {
          id: "privacy",
          label: "Privacy and Safety",
          href: "/account/privacy",
          icon: <ShieldIcon />,
        },
      ],
    });
  } else {
    navGroups[0].items.push(
      { id: "post", label: "Post Your Property", href: "/list-property", icon: <PlusIcon /> },
      { id: "dashboard", label: "Listing Dashboard", href: "/dashboard", icon: <ChartIcon /> },
    );
    navGroups.push({
      label: "Your account",
      items: [
        { id: "login", label: "Sign in", href: "/login", icon: <UserIcon /> },
        { id: "signup", label: "Create account", href: "/signup", icon: <UserPlusIcon /> },
      ],
    });
  }

  navGroups.push({
    label: "TrueStay",
    items: [
      { id: "help", label: "Help & Support", href: "/#help", icon: <HelpIcon /> },
      { id: "about", label: "About TrueStay", href: "/#about", icon: <InfoIcon /> },
    ],
  });

  async function switchRole(nextRole: SelfServiceRole) {
    if (!onSwitchRole || switchingRole) return;
    if (nextRole === role) {
      setRoleMenuOpen(false);
      return;
    }
    setSwitchingRole(nextRole);
    setRoleMenuError("");
    const error = await onSwitchRole(nextRole);
    if (error) setRoleMenuError(error);
    else setRoleMenuOpen(false);
    setSwitchingRole(null);
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <button
            type="button"
            className="icon-button menu-button"
            aria-label="Open navigation menu"
            aria-expanded={open}
            aria-controls="site-drawer"
            onClick={() => setOpen(true)}
          >
            <MenuIcon width={22} height={22} />
          </button>

          <a
            className="brand-link"
            href="/"
            aria-label="TrueStay home"
            onClick={(event) => {
              event.preventDefault();
              go({ view: "home" });
            }}
          >
            <img
              src="/brand/truestay-logo-light.svg"
              alt="TrueStay"
              width={132}
              height={40}
              className="brand-logo"
            />
          </a>

          <nav className="header-nav" aria-label="Primary navigation">
            <a
              className={`header-nav-link ${activeId === "sale" || activeId === "buy" ? "active" : ""}`}
              href="/properties?purpose=sale"
              onClick={(event) => {
                event.preventDefault();
                go({ view: "properties", params: { mode: "sale" } });
              }}
            >
              Buy
            </a>
            <a
              className={`header-nav-link ${activeId === "rent" ? "active" : ""}`}
              href="/properties?purpose=rent"
              onClick={(event) => {
                event.preventDefault();
                go({ view: "properties", params: { mode: "rent" } });
              }}
            >
              Rent
            </a>
            <a
              className={`header-nav-link ${activeId === "home-services" ? "active" : ""}`}
              href="/#home-services"
              onClick={(event) => {
                event.preventDefault();
                go({ view: "home", section: "home-services" });
              }}
            >
              Services
            </a>
            <a
              className={`header-nav-link ${activeId === "bills" ? "active" : ""}`}
              href="/bills"
              onClick={(event) => {
                event.preventDefault();
                go({ view: "bills" });
              }}
            >
              Bills &amp; Utilities
            </a>
            <a
              className="header-nav-link header-nav-search"
              href="/properties"
              onClick={(event) => {
                event.preventDefault();
                go({ view: "properties" });
              }}
            >
              <SearchIcon width={16} height={16} />
              Search
            </a>
          </nav>

          <div className="header-spacer" />

          <div className="header-actions" aria-label="Account shortcuts">
            <button
              type="button"
              className="icon-button"
              aria-label="Bills and payments"
              onClick={() => go({ view: "bills" })}
            >
              <WalletIcon width={21} height={21} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Account settings"
              onClick={() => go({ view: "account" })}
            >
              <BellIcon width={21} height={21} />
            </button>

            {authStatus === "loading-session" || authStatus === "loading-profile" ? (
              <span className="mobile-status" role="status">
                Loading account…
              </span>
            ) : authStatus === "profile-error" || authStatus === "auth-error" ? (
              <>
                <button type="button" className="header-cta" onClick={onRetry}>
                  Retry
                </button>
                {user && (
                  <button
                    type="button"
                    className="header-signin header-desktop-only"
                    onClick={onSignOut}
                    disabled={signingOut}
                  >
                    {signingOut ? "Signing out…" : "Sign out"}
                  </button>
                )}
              </>
            ) : signedIn ? (
              <>
                <button
                  type="button"
                  className="header-avatar header-desktop-only"
                  aria-label="Open your account"
                  onClick={() => go({ view: "account" })}
                >
                  <span aria-hidden="true">{initialsFor(user?.name ?? "", user?.email)}</span>
                </button>
                {role !== "admin" && onSwitchRole && (
                  <div className="header-role-switcher" ref={roleMenuRef}>
                    <button
                      type="button"
                      className="icon-button header-role-trigger"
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
                      <div className="header-role-menu" role="menu" aria-label="Switch role">
                        <span className="header-role-menu-title">Switch workspace</span>
                        {(["tenant", "agent", "landlord"] as SelfServiceRole[]).map((nextRole) => (
                          <button
                            type="button"
                            role="menuitem"
                            key={nextRole}
                            className={`header-role-option ${role === nextRole ? "active" : ""}`}
                            disabled={switchingRole !== null}
                            onClick={() => void switchRole(nextRole)}
                          >
                            <span>{roleDisplayName(nextRole)}</span>
                            {switchingRole === nextRole ? (
                              <span className="header-role-option-state">Switching…</span>
                            ) : role === nextRole ? (
                              <span className="header-role-option-state">Current</span>
                            ) : null}
                          </button>
                        ))}
                        {roleMenuError && (
                          <p className="header-role-menu-error" role="alert">
                            {roleMenuError}
                          </p>
                        )}
                        <button
                          type="button"
                          className="header-role-manage"
                          onClick={() => {
                            setRoleMenuOpen(false);
                            go({ view: "account" });
                          }}
                        >
                          Manage all roles
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {accountRoleIsReady(role) && (
                  <button
                    type="button"
                    className="header-cta header-post-cta header-desktop-only"
                    onClick={() =>
                      go(
                        canManageProperties
                          ? { view: "listing" }
                          : { view: "dashboard" },
                      )
                    }
                  >
                    {canManageProperties && <PlusIcon width={15} height={15} />}
                    <span>
                      {canManageProperties
                        ? role === "landlord"
                          ? "Add unit"
                          : "Post property"
                        : workspace.primaryCtaLabel}
                    </span>
                  </button>
                )}
                {!accountRoleIsReady(role) && (
                  <button
                    type="button"
                    className="header-cta header-post-cta header-desktop-only"
                    onClick={() => go({ view: "onboarding" })}
                  >
                    Finish setup
                  </button>
                )}
              </>
            ) : (
              authStatus === "unauthenticated" && (
                <>
                  <button
                    type="button"
                    className="header-signin header-desktop-only"
                    onClick={() => go({ view: "login" })}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    className="header-cta header-post-cta header-desktop-only"
                    onClick={() => go({ view: "listing" })}
                  >
                    <PlusIcon width={15} height={15} />
                    <span>Post property</span>
                  </button>
                </>
              )
            )}
          </div>
        </div>
      </header>

      <div
        className={`drawer-overlay ${open ? "open" : ""}`}
        aria-hidden={!open}
        onClick={() => setOpen(false)}
      />

      <aside
        ref={drawerRef}
        id="site-drawer"
        className={`site-drawer ${open ? "open" : ""}`}
        aria-label="Main navigation"
        aria-hidden={!open}
        inert={!open}
      >
        <div className="drawer-head">
          <a
            className="drawer-brand"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              go({ view: "home" });
            }}
            aria-label="TrueStay home"
          >
            <img
              src="/brand/truestay-logo-light.svg"
              alt="TrueStay"
              width={124}
              height={38}
              className="brand-logo"
            />
          </a>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-button drawer-close"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
          >
            <CloseIcon width={22} height={22} />
          </button>
        </div>

        {signedIn ? (
          <div className="drawer-user">
            <span className="drawer-avatar" aria-hidden="true">
              {initialsFor(user?.name ?? "", user?.email)}
            </span>
            <span className="drawer-user-copy">
              <strong>{user?.name}</strong>
              {role ? (
                <span className="drawer-role-badge">{roleDisplayName(role)}</span>
              ) : (
                <span>Complete your profile</span>
              )}
            </span>
          </div>
        ) : (
          <div className="drawer-guest">
            <p>You can browse TrueStay without an account.</p>
            <div className="drawer-guest-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => go({ view: "signup" })}
              >
                Create account
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => go({ view: "login" })}
              >
                Sign in
              </button>
            </div>
          </div>
        )}

        <nav className="drawer-nav" aria-label="TrueStay sections">
          {navGroups.map((group) => (
            <div className="drawer-group" key={group.label}>
              <p className="drawer-group-label">{group.label}</p>
              {group.items.map((item) => {
                const active =
                  activeId === item.id ||
                  (item.id === "featured" && activeId === "featured") ||
                  (item.id === "services" && activeId === "services");
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    className={`drawer-link ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      navigateHref(item.href);
                      setOpen(false);
                    }}
                  >
                    <span className="drawer-link-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="drawer-link-label">{item.label}</span>
                    {item.hint && <span className="drawer-link-hint">{item.hint}</span>}
                    {active ? (
                      <span className="drawer-link-active-dot" aria-hidden="true" />
                    ) : (
                      <ChevronRightIcon className="drawer-link-chevron" width={16} height={16} />
                    )}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="drawer-foot">
          {signedIn ? (
            <>
              <button
                type="button"
                className="drawer-signout"
                onClick={onSignOut}
                disabled={signingOut}
              >
                <LogOutIcon width={18} height={18} />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : (
            <p className="drawer-foot-note">
              Find homes. Manage property life. Connect with trusted people.
            </p>
          )}
          <button
            type="button"
            className="drawer-foot-cta"
            onClick={() =>
              go(
                signedIn
                  ? canManageProperties
                    ? { view: "listing" }
                    : { view: "account" }
                  : { view: "signup" },
              )
            }
          >
            {signedIn
              ? canManageProperties
                ? "List a property"
                : "Manage roles"
              : "Join TrueStay"}
            <ArrowRightIcon width={17} height={17} />
          </button>
        </div>
      </aside>
    </>
  );
}

function accountRoleIsReady(role: UserRole | null): boolean {
  return role !== null;
}
