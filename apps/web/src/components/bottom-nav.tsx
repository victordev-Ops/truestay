"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BuildingIcon,
  HomeIcon,
  ReceiptIcon,
  ShieldIcon,
  WrenchIcon,
} from "./icons";

const items = [
  { id: "home", label: "Home", href: "/", icon: HomeIcon },
  { id: "property", label: "Property", href: "/properties", icon: BuildingIcon },
  { id: "services", label: "Services", href: "/services", icon: WrenchIcon },
  { id: "bills", label: "Bill Payments", href: "/bills", icon: ReceiptIcon },
  { id: "plans", label: "Plans", href: "/#payments-protection", icon: ShieldIcon },
] as const;

/**
 * App-style fixed navigation for the mobile-first homepage.
 *
 * "Plans" currently points at the rent-protection section because TrueStay does
 * not have a dedicated plans product/pages yet. Change this destination only
 * when that product decision is approved and implemented.
 */
export function BottomNav() {
  const pathname = usePathname();
  const [hash, setHash] = useState("");

  useEffect(() => {
    function syncHash() {
      setHash(window.location.hash.replace("#", ""));
    }

    syncHash();
    window.addEventListener("hashchange", syncHash);

    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  function isActive(id: (typeof items)[number]["id"]) {
    if (id === "home") {
      return pathname === "/" && hash !== "payments-protection";
    }

    if (id === "plans") {
      return pathname === "/" && hash === "payments-protection";
    }

    if (id === "property") return pathname.startsWith("/properties");
    if (id === "services") return pathname.startsWith("/services");
    if (id === "bills") return pathname.startsWith("/bills");

    return false;
  }

  return (
    <nav className="hp-bottom-nav" aria-label="Primary">
      <ul>
        {items.map((item) => {
          const ItemIcon = item.icon;
          const active = isActive(item.id);
          const targetHash = item.href.includes("#") ? item.href.split("#")[1] ?? "" : "";

          return (
            <li key={item.id}>
              <Link
                className={`hp-bottom-link ${active ? "active" : ""}`}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setHash(targetHash)}
              >
                <span className="hp-bottom-icon" aria-hidden="true">
                  <ItemIcon width={21} height={21} />
                </span>
                <span className="hp-bottom-label">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
