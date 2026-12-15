"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BuildingIcon,
  HomeIcon,
  ReceiptIcon,
  UserIcon,
  WrenchIcon,
} from "./icons";

const items = [
  { id: "home", label: "Home", href: "/", icon: HomeIcon },
  { id: "property", label: "Property", href: "/properties", icon: BuildingIcon },
  { id: "services", label: "Services", href: "/services", icon: WrenchIcon },
  { id: "bills", label: "Bill Payments", href: "/bills", icon: ReceiptIcon },
  { id: "account", label: "Account", href: "/account", icon: UserIcon },
] as const;

/**
 * App-style fixed navigation for the mobile-first homepage.
 *
 * The former "Plans" destination pointed at the rent-protection section, which
 * was removed from the homepage. It is replaced by a dedicated account entry so
 * every tab still resolves to a real page.
 */
export function BottomNav() {
  const pathname = usePathname();

  function isActive(id: (typeof items)[number]["id"]) {
    if (id === "home") return pathname === "/";
    if (id === "property") return pathname.startsWith("/properties");
    if (id === "services") return pathname.startsWith("/services");
    if (id === "bills") return pathname.startsWith("/bills");
    if (id === "account") return pathname.startsWith("/account");

    return false;
  }

  return (
    <nav className="hp-bottom-nav" aria-label="Primary">
      <ul>
        {items.map((item) => {
          const ItemIcon = item.icon;
          const active = isActive(item.id);

          return (
            <li key={item.id}>
              <Link
                className={`hp-bottom-link ${active ? "active" : ""}`}
                href={item.href}
                aria-current={active ? "page" : undefined}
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
