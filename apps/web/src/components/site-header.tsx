"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import {
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  ChatIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  HelpIcon,
  HomeIcon,
  InfoIcon,
  KeyIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  StarIcon,
  UserIcon,
  UserPlusIcon,
  WalletIcon,
  WrenchIcon,
} from "./icons";

type SessionUser = {
  id: string;
  email: string | null;
  name: string;
  role: string | null;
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

const ROLE_LABELS: Record<string, string> = {
  tenant: "Tenant",
  agent: "Agent",
  landlord: "Landlord",
  artisan: "Artisan",
  admin: "Administrator",
};

function initialsFor(name: string, email: string | null): string {
  const source = name.trim() || email || "TrueStay";
  const parts = source.replace(/@.*/, "").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function SiteHeader() {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");
  const [purpose, setPurpose] = useState<"sale" | "rent" | "">("");
  const [propertiesOpen, setPropertiesOpen] = useState(false);

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const propertiesMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let active = true;
    let loadedUserId: string | null = null;

    async function applyUser(nextUser: { id: string; email?: string | null } | null) {
      if (!active) return;

      if (!nextUser) {
        loadedUserId = null;
        setUser(null);
        setAuthReady(true);
        return;
      }

      // Token refreshes fire regularly. Only re-read the profile when the
      // signed-in identity actually changes.
      if (loadedUserId === nextUser.id) {
        setAuthReady(true);
        return;
      }

      loadedUserId = nextUser.id;

      const { data } = await supabase
        .from("profiles")
        .select("full_name, primary_role")
        .eq("id", nextUser.id)
        .maybeSingle();

      if (!active) return;

      setUser({
        id: nextUser.id,
        email: nextUser.email ?? null,
        name: data?.full_name?.trim() || nextUser.email?.split("@")[0] || "TrueStay member",
        role: data?.primary_role ?? null,
      });
      setAuthReady(true);
    }

    void supabase.auth.getSession().then(({ data }) => {
      void applyUser(data.session?.user ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer profile reads so we never call Supabase inside the auth callback
      // lock (avoids the documented deadlock risk).
      window.setTimeout(() => {
        void applyUser(session?.user ?? null);
      }, 0);
    });

    return () => {
      active = false;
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
      "bills",
      "available-properties",
      "payments-protection",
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
    setPropertiesOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!propertiesOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (!propertiesMenuRef.current?.contains(event.target as Node)) {
        setPropertiesOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setPropertiesOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [propertiesOpen]);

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

  const signedIn = Boolean(user);
  const role = user?.role ?? null;
  const canManageProperties = role === "agent" || role === "landlord" || role === "admin";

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
          id: "featured",
          label: "Featured Properties",
          href: "/properties?view=featured",
          icon: <StarIcon />,
        },
        { id: "post", label: "Post Your Property", href: "/signup", icon: <PlusIcon /> },
      ],
    },
    {
      label: "Services",
      items: [
        { id: "home-services", label: "Home Services", href: "/#home-services", icon: <WrenchIcon /> },
        { id: "bills", label: "Bills & Utilities", href: "/#bills", icon: <ReceiptIcon /> },
        { id: "services", label: "Artisan Marketplace", href: "/services", icon: <WrenchIcon /> },
      ],
    },
  ];

  if (signedIn) {
    const accountItems: NavItem[] = [
      { id: "messages", label: "Messages", href: "/account#messages", icon: <ChatIcon /> },
      { id: "wallet", label: "Wallet & Payments", href: "/account#wallet", icon: <WalletIcon /> },
      {
        id: "bookings",
        label: "My Bookings / Inspections",
        href: "/account#bookings",
        icon: <CalendarIcon />,
      },
    ];

    if (canManageProperties) {
      accountItems.push({
        id: "properties",
        label: "My Properties",
        href: "/account#properties",
        icon: <BuildingIcon />,
      });
    }

    accountItems.push({ id: "reviews", label: "Reviews", href: "/account#reviews", icon: <StarIcon /> });

    navGroups.push({ label: "Your TrueStay", items: accountItems });
  } else {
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
    activeId = activeHash || "messages";
  } else if (pathname.startsWith("/bills")) {
    activeId = "bills";
  } else if (pathname.startsWith("/services")) {
    activeId = "home-services";
  } else if (pathname.startsWith("/properties")) {
    activeId = "properties";
  } else if (pathname === "/") {
    if (activeHash === "available-properties" && purpose) {
      activeId = purpose;
    } else {
      activeId = activeHash || "home";
    }
  } else if (pathname.startsWith("/signup")) {
    activeId = "signup";
  } else if (pathname.startsWith("/login")) {
    activeId = "login";
  } else {
    activeId = "";
  }

  async function signOut() {
    const client = getSupabaseBrowserClient();
    if (client) await client.auth.signOut();
    setOpen(false);
    window.location.href = "/";
  }

  const propertyMenu = [
    {
      id: "rent",
      label: "Rent a home",
      hint: "Apartments, houses and spaces for rent",
      href: "/properties?purpose=rent",
    },
    {
      id: "sale",
      label: "Buy a property",
      hint: "Properties currently listed for sale",
      href: "/properties?purpose=sale",
    },
    {
      id: "featured",
      label: "Featured listings",
      hint: "A curated view of recent approved properties",
      href: "/properties?view=featured",
    },
    {
      id: "search",
      label: "Search all properties",
      hint: "Filter by location, type and price",
      href: "/properties",
    },
  ];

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
            <div className="header-menu" ref={propertiesMenuRef}>
              <button
                type="button"
                className={`header-nav-link ${activeId === "properties" ? "active" : ""}`}
                aria-expanded={propertiesOpen}
                aria-haspopup="menu"
                onClick={() => setPropertiesOpen((value) => !value)}
              >
                Properties
                <ChevronDownIcon width={15} height={15} />
              </button>

              {propertiesOpen && (
                <div className="header-menu-panel" role="menu">
                  {propertyMenu.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setPropertiesOpen(false)}
                    >
                      <span>
                        <strong>{item.label}</strong>
                        <span>{item.hint}</span>
                      </span>
                      <ChevronRightIcon width={16} height={16} />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <Link
              className={`header-nav-link ${activeId === "home-services" ? "active" : ""}`}
              href="/#home-services"
            >
              Services
            </Link>
            <Link
              className={`header-nav-link ${activeId === "bills" ? "active" : ""}`}
              href="/#bills"
            >
              Bills &amp; Utilities
            </Link>
            <Link className="header-nav-link header-nav-search" href="/properties">
              <SearchIcon width={16} height={16} />
              Search
            </Link>
          </nav>

          <div className="header-spacer" />

          {signedIn ? (
            <div className="header-actions" aria-label="Account shortcuts">
              <Link className="icon-button" href="/account#messages" aria-label="Messages">
                <ChatIcon width={21} height={21} />
              </Link>
              <Link className="icon-button" href="/account#wallet" aria-label="Wallet and payments">
                <WalletIcon width={21} height={21} />
              </Link>
              <Link className="header-avatar" href="/account" aria-label="Open your account">
                <span aria-hidden="true">{initialsFor(user?.name ?? "", user?.email ?? null)}</span>
              </Link>
            </div>
          ) : authReady ? (
            <div className="header-auth">
              <Link className="header-signin" href="/login">
                Sign in
              </Link>
              <Link className="header-cta" href="/signup">
                Create account
              </Link>
            </div>
          ) : (
            <div className="header-actions header-loading" aria-hidden="true">
              <span className="header-skeleton" />
              <span className="header-skeleton header-skeleton-wide" />
            </div>
          )}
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
              <span>{role ? ROLE_LABELS[role] ?? role : "Complete your profile"}</span>
            </span>
            <Link className="drawer-user-link" href="/account" onClick={() => setOpen(false)}>
              Account
              <ChevronRightIcon width={16} height={16} />
            </Link>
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
            <button type="button" className="drawer-signout" onClick={() => void signOut()}>
              <LogOutIcon width={18} height={18} />
              Sign out
            </button>
          ) : (
            <p className="drawer-foot-note">Find homes. Manage property life. Connect with trusted people.</p>
          )}
          <Link className="drawer-foot-cta" href="/signup" onClick={() => setOpen(false)}>
            {signedIn ? "List a property" : "Join TrueStay"}
            <ArrowRightIcon width={17} height={17} />
          </Link>
        </div>
      </aside>
    </>
  );
}
