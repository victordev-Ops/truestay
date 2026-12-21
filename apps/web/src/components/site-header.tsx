"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  activateSelfServiceRole,
  describeAuthError,
  describeRoleManagementError,
  signOutCurrentUser,
} from "@truestay/data-access";
import {
  roleCanManageProperties,
  roleDisplayName,
  roleWorkspaceInfo,
  type UserRole,
  type SelfServiceRole,
} from "@truestay/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { PROFILE_UPDATED_EVENT, destinationForRole } from "@/lib/auth";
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

type SessionUser = {
  id: string;
  email: string | null;
  name: string;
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

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "tenant" ||
    value === "agent" ||
    value === "landlord" ||
    value === "artisan" ||
    value === "admin"
  );
}

function initialsFor(name: string, email: string | null): string {
  const source = name.trim() || email || "TrueStay";
  const parts = source.replace(/@.*/, "").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");
  const [purpose, setPurpose] = useState<"sale" | "rent" | "">("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<SelfServiceRole | null>(null);
  const [roleMenuError, setRoleMenuError] = useState("");

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const roleMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      setAuthReady(true);
      return;
    }

    const client = supabase;
    let active = true;
    let loadedUserId: string | null = null;

    async function applyUser(
      nextUser: { id: string; email?: string | null } | null,
      force = false,
    ) {
      if (!active) return;

      if (!nextUser) {
        loadedUserId = null;
        setUser(null);
        setAuthReady(true);
        return;
      }

      // Token refreshes fire regularly. Only re-read the profile when the
      // signed-in identity changes or a profile update event was emitted.
      if (!force && loadedUserId === nextUser.id) {
        setAuthReady(true);
        return;
      }

      loadedUserId = nextUser.id;

      const { data } = await client
        .from("profiles")
        .select("full_name, username, primary_role, active_role")
        .eq("id", nextUser.id)
        .maybeSingle();

      if (!active) return;

      const username =
        typeof data?.username === "string" && data.username.length > 0
          ? `@${data.username}`
          : null;

      const rawRole = data?.active_role ?? data?.primary_role ?? null;
      setUser({
        id: nextUser.id,
        email: nextUser.email ?? null,
        name: data?.full_name?.trim() || username || "TrueStay member",
        role: isUserRole(rawRole) ? rawRole : null,
      });
      setAuthReady(true);
    }

    void client.auth.getSession().then(({ data }) => {
      void applyUser(data.session?.user ?? null);
    });

    const { data } = client.auth.onAuthStateChange((_event, session) => {
      // Defer profile reads so we never call Supabase inside the auth callback
      // lock (avoids the documented deadlock risk).
      window.setTimeout(() => {
        void applyUser(session?.user ?? null);
      }, 0);
    });

    function handleProfileUpdated() {
      window.setTimeout(() => {
        void client.auth.getUser().then(({ data: userData }) => {
          void applyUser(userData.user ?? null, true);
        });
      }, 0);
    }

    window.addEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);

    return () => {
      active = false;
      window.removeEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    function readLocation() {
      setActiveHash(window.location.hash.replace("#", ""));
      const params = new URLSearchParams(window.location.search);
      const nextPurpose = params.get("purpose");
      setPurpose(nextPurpose === "sale" || nextPurpose === "rent" ? nextPurpose : "");
    }

    readLocation();
    window.addEventListener("hashchange", readLocation);
    window.addEventListener("popstate", readLocation);
    window.addEventListener("truestay:navigation", readLocation);

    return () => {
      window.removeEventListener("hashchange", readLocation);
      window.removeEventListener("popstate", readLocation);
      window.removeEventListener("truestay:navigation", readLocation);
    };
  }, []);

  useEffect(() => {
    if (pathname !== "/" || typeof IntersectionObserver === "undefined") return;

    const sectionIds = [
      "home",
      "home-services",
      "available-properties",
      "help",
      "about",
    ];
    const sections = sectionIds
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => Boolean(section));

    if (!sections.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (visible?.target.id) {
          setActiveHash(visible.target.id);
        }
      },
      { rootMargin: "-20% 0px -62% 0px", threshold: [0, 0.15, 0.4] },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    setOpen(false);
    setRoleMenuOpen(false);
  }, [pathname]);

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

  async function switchHeaderRole(nextRole: SelfServiceRole) {
    const client = getSupabaseBrowserClient();
    if (!client || !user || switchingRole) return;
    setSwitchingRole(nextRole);
    setRoleMenuError("");
    try {
      await activateSelfServiceRole(client, nextRole);
      setRoleMenuOpen(false);
      setSwitchingRole(null);
      window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
      router.replace(destinationForRole(nextRole));
      router.refresh();
    } catch (switchError) {
      setRoleMenuError(describeRoleManagementError(switchError));
      setSwitchingRole(null);
    }
  }

  const signedIn = Boolean(user);
  const role = user?.role ?? null;
  const canManageProperties = roleCanManageProperties(role);
  const workspace = roleWorkspaceInfo(role);

  const navGroups: NavGroup[] = [
    {
      label: "Explore",
      items: [
        { id: "home", label: "Home", href: "/#home", icon: <HomeIcon /> },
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
        {
          id: "account-settings",
          label: "Account settings",
          href: "/account",
          icon: <UserIcon />,
        },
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

  let activeId = "home";
  if (pathname.startsWith("/account")) {
    if (pathname === "/account/roles") {
      activeId = "switch-role";
    } else if (pathname === "/account/security") {
      activeId = "security";
    } else if (pathname === "/account/privacy") {
      activeId = "privacy";
    } else {
      activeId = "account-settings";
    }
  } else if (pathname.startsWith("/bills")) {
    activeId = "bills";
  } else if (pathname.startsWith("/services")) {
    activeId = "home-services";
  } else if (pathname.startsWith("/properties")) {
    activeId = purpose === "rent" ? "rent" : purpose === "sale" ? "buy" : "properties";
  } else if (pathname === "/") {
    if (activeHash === "available-properties" && purpose) {
      activeId = purpose;
    } else {
      activeId = activeHash || "home";
    }
  } else if (pathname.startsWith("/signup")) {
    activeId = "signup";
  } else if (pathname.startsWith("/dashboard")) {
    activeId = "dashboard";
  } else if (pathname.startsWith("/list-property")) {
    activeId = "post";
  } else if (pathname.startsWith("/login")) {
    activeId = "login";
  } else {
    activeId = "";
  }

  async function signOut() {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setSignOutError("We couldn’t sign you out right now. Please try again.");
      return;
    }

    setSigningOut(true);
    setSignOutError("");
    try {
      await signOutCurrentUser(client);
      setOpen(false);
      router.replace("/");
      router.refresh();
    } catch (error) {
      // Keep the signed-in header state visible when sign-out fails.
      setSignOutError(
        describeAuthError(error, "We couldn’t sign you out. Check your connection and try again."),
      );
    } finally {
      setSigningOut(false);
    }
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

          <Link className="brand-link" href="/" aria-label="TrueStay home">
            <Image
              src="/brand/truestay-logo-light.svg"
              alt="TrueStay"
              width={132}
              height={40}
              priority
              unoptimized
              className="brand-logo"
            />
          </Link>

          <nav className="header-nav" aria-label="Primary navigation">
            <Link
              className={`header-nav-link ${activeId === "sale" || activeId === "buy" ? "active" : ""}`}
              href="/properties?purpose=sale"
            >
              Buy
            </Link>
            <Link
              className={`header-nav-link ${activeId === "rent" ? "active" : ""}`}
              href="/properties?purpose=rent"
            >
              Rent
            </Link>
            <Link
              className={`header-nav-link ${activeId === "home-services" ? "active" : ""}`}
              href="/#home-services"
            >
              Services
            </Link>
            <Link
              className={`header-nav-link ${activeId === "bills" ? "active" : ""}`}
              href="/bills"
            >
              Bills &amp; Utilities
            </Link>
            <Link className="header-nav-link header-nav-search" href="/properties">
              <SearchIcon width={16} height={16} />
              Search
            </Link>
          </nav>

          <div className="header-spacer" />

          <div className="header-actions" aria-label="Account shortcuts">
            <Link
              className="icon-button"
              href="/bills"
              aria-label="Bills and payments"
            >
              <WalletIcon width={21} height={21} />
            </Link>
            <Link
              className="icon-button"
              href="/account"
              aria-label="Account settings"
            >
              <BellIcon width={21} height={21} />
            </Link>

            {signedIn ? (
              <>

                <Link
                  className="header-avatar header-desktop-only"
                  href="/account"
                  aria-label="Open your account"
                >
                  <span aria-hidden="true">{initialsFor(user?.name ?? "", user?.email ?? null)}</span>
                </Link>
                {role !== "admin" && (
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
                            onClick={() => void switchHeaderRole(nextRole)}
                          >
                            <span>{roleDisplayName(nextRole)}</span>
                            {switchingRole === nextRole ? (
                              <span className="header-role-option-state">Switching…</span>
                            ) : role === nextRole ? (
                              <span className="header-role-option-state">Current</span>
                            ) : null}
                          </button>
                        ))}
                        {roleMenuError && <p className="header-role-menu-error" role="alert">{roleMenuError}</p>}
                        <Link className="header-role-manage" href="/account/roles" onClick={() => setRoleMenuOpen(false)}>
                          Manage all roles
                        </Link>
                      </div>
                    )}
                  </div>
                )}
                <Link
                  className="header-cta header-post-cta header-desktop-only"
                  href={canManageProperties ? "/list-property" : workspace.primaryCtaHref}
                >
                  {canManageProperties && <PlusIcon width={15} height={15} />}
                  <span>
                    {canManageProperties
                      ? role === "landlord"
                        ? "Add unit"
                        : "Post property"
                      : workspace.primaryCtaLabel}
                  </span>
                </Link>
              </>
            ) : (
              authReady && (
                <>
                  <Link className="header-signin header-desktop-only" href="/login">
                    Sign in
                  </Link>
                  <Link
                    className="header-cta header-post-cta header-desktop-only"
                    href="/list-property"
                  >
                    <PlusIcon width={15} height={15} />
                    <span>Post property</span>
                  </Link>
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
          <Link className="drawer-brand" href="/" onClick={() => setOpen(false)} aria-label="TrueStay home">
            <Image
              src="/brand/truestay-logo-light.svg"
              alt="TrueStay"
              width={124}
              height={38}
              unoptimized
              className="brand-logo"
            />
          </Link>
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
              {initialsFor(user?.name ?? "", user?.email ?? null)}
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
              <Link className="btn btn-primary btn-sm" href="/signup" onClick={() => setOpen(false)}>
                Create account
              </Link>
              <Link className="btn btn-ghost btn-sm" href="/login" onClick={() => setOpen(false)}>
                Sign in
              </Link>
            </div>
          </div>
        )}

        <nav className="drawer-nav" aria-label="TrueStay sections">
          {navGroups.map((group) => (
            <div className="drawer-group" key={group.label}>
              <p className="drawer-group-label">{group.label}</p>
              {group.items.map((item) => {
                const active = activeId === item.id;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={`drawer-link ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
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
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="drawer-foot">
          {signedIn ? (
            <>
              {signOutError && (
                <p className="auth-alert auth-error" role="alert">
                  {signOutError}
                </p>
              )}
              <button
                type="button"
                className="drawer-signout"
                onClick={() => void signOut()}
                disabled={signingOut}
              >
                <LogOutIcon width={18} height={18} />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : (
            <p className="drawer-foot-note">Find homes. Manage property life. Connect with trusted people.</p>
          )}
          <Link
            className="drawer-foot-cta"
            href={
              signedIn
                ? canManageProperties
                  ? "/list-property"
                  : "/account/roles"
                : "/signup"
            }
            onClick={() => setOpen(false)}
          >
            {signedIn
              ? canManageProperties
                ? "List a property"
                : "Manage roles"
              : "Join TrueStay"}
            <ArrowRightIcon width={17} height={17} />
          </Link>
        </div>
      </aside>
    </>
  );
}
