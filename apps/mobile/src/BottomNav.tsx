import { BuildingIcon, HomeIcon, ReceiptIcon, UserIcon, WrenchIcon } from "./icons";
import type { RootView } from "./navigation";
import type { NavigationHandler } from "./discovery-feed";

const items = [
  { id: "home", label: "Home", icon: HomeIcon },
  { id: "property", label: "Property", icon: BuildingIcon },
  { id: "services", label: "Services", icon: WrenchIcon },
  { id: "bills", label: "Bill Payments", icon: ReceiptIcon },
  { id: "account", label: "Account", icon: UserIcon },
] as const;

export function BottomNav({
  activeView,
  onNavigate,
}: {
  activeView: RootView;
  onNavigate: NavigationHandler;
}) {
  function isActive(id: (typeof items)[number]["id"]) {
    if (id === "home") return activeView === "home";
    if (id === "property") return activeView === "properties" || activeView === "property";
    if (id === "services") return activeView === "services" || activeView === "service";
    if (id === "bills") return activeView === "bills";
    if (id === "account") return activeView === "account" || activeView === "dashboard" || activeView === "listing";
    return false;
  }

  function destinationFor(id: (typeof items)[number]["id"]) {
    switch (id) {
      case "home":
        return { view: "home" as const };
      case "property":
        return { view: "properties" as const };
      case "services":
        return { view: "services" as const };
      case "bills":
        return { view: "bills" as const };
      case "account":
        return { view: "account" as const };
    }
  }

  return (
    <nav className="hp-bottom-nav" aria-label="Primary">
      <ul>
        {items.map((item) => {
          const ItemIcon = item.icon;
          const active = isActive(item.id);
          return (
            <li key={item.id}>
              <a
                className={`hp-bottom-link ${active ? "active" : ""}`}
                href={item.id === "home" ? "/" : `/${item.id}`}
                aria-current={active ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(destinationFor(item.id));
                }}
              >
                <span className="hp-bottom-icon" aria-hidden="true">
                  <ItemIcon width={21} height={21} />
                </span>
                <span className="hp-bottom-label">{item.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
