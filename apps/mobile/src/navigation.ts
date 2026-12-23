import type { PropertySearchMode } from "@truestay/types";

export type RootView =
  | "home"
  | "properties"
  | "property"
  | "services"
  | "service"
  | "bills"
  | "dashboard"
  | "listing"
  | "account"
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "onboarding"
  | "terms";

export interface PropertySearchParams {
  query?: string;
  mode?: PropertySearchMode;
  propertyType?: string;
  bedrooms?: string;
  maxPrice?: string;
  featured?: boolean;
  focusSearch?: boolean;
}

export type AccountScreenId = "settings" | "profile" | "security" | "privacy" | "roles";

export type Destination =
  | { view: "home"; section?: string }
  | { view: "properties"; params?: PropertySearchParams }
  | { view: "property"; slug: string }
  | { view: "services" }
  | { view: "service"; id: string }
  | { view: "bills" }
  | { view: "dashboard" }
  | { view: "listing" }
  | { view: "account"; screen?: AccountScreenId }
  | { view: "login" }
  | { view: "signup" }
  | { view: "forgot" }
  | { view: "reset" }
  | { view: "onboarding" }
  | { view: "terms" };

export const HOME_SEARCH_MODES = ["rent", "sale", "commercial"] as const;
export type HomeSearchMode = (typeof HOME_SEARCH_MODES)[number];

export const PROPERTY_SEARCH_MODE_LABELS: Record<HomeSearchMode, string> = {
  rent: "Rent",
  sale: "Buy",
  commercial: "Commercial",
};

export function propertyParamsFromQuery(search: string): PropertySearchParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const type = params.get("type");
  const purpose = params.get("purpose");
  let mode: PropertySearchMode | undefined;
  let propertyType: string | undefined;

  if (type === "commercial") {
    mode = "commercial";
    propertyType = "commercial";
  } else {
    if (purpose === "rent" || purpose === "sale") mode = purpose;
    if (type) propertyType = type;
    if (params.get("view") === "featured") mode = "all";
  }

  return {
    query: params.get("q") ?? undefined,
    mode,
    propertyType,
    bedrooms: params.get("bedrooms") ?? undefined,
    maxPrice: params.get("max_price") ?? undefined,
    featured: params.get("view") === "featured" || undefined,
    focusSearch: params.get("search_focus") === "1" || undefined,
  };
}

/**
 * Resolve the hrefs used by the web navigation, footer and stored recent
 * searches into mobile destinations. This keeps one navigation vocabulary
 * across clients without adding a router dependency.
 */
export function destinationFromHref(href: string): Destination | null {
  if (!href) return null;

  if (href.startsWith("/#")) {
    const section = href.slice(2).split("?")[0];
    return { view: "home", section: section || undefined };
  }
  if (href === "/" || href === "") return { view: "home" };
  if (href.startsWith("/properties/")) {
    const slug = href.slice("/properties/".length).split(/[?#]/)[0];
    if (slug) return { view: "property", slug };
  }
  if (href === "/properties" || href.startsWith("/properties?")) {
    const queryIndex = href.indexOf("?");
    return {
      view: "properties",
      params: propertyParamsFromQuery(queryIndex >= 0 ? href.slice(queryIndex + 1) : ""),
    };
  }
  if (href === "/services") return { view: "services" };
  if (href.startsWith("/services/")) {
    const id = href.slice("/services/".length).split(/[?#]/)[0];
    if (id) return { view: "service", id };
  }
  if (href === "/bills" || href.startsWith("/bills#")) return { view: "bills" };
  if (href === "/terms") return { view: "terms" };
  if (href === "/dashboard") return { view: "dashboard" };
  if (href === "/list-property") return { view: "listing" };
  if (href === "/account" || href.startsWith("/account/")) {
    const segment = href.slice("/account".length).replace(/^\//, "").split(/[?#]/)[0];
    const screen: AccountScreenId | undefined =
      segment === "profile" || segment === "security" || segment === "privacy" || segment === "roles"
        ? segment
        : undefined;
    return screen ? { view: "account", screen } : { view: "account" };
  }
  if (href === "/login" || href.startsWith("/login?")) return { view: "login" };
  if (href === "/signup") return { view: "signup" };
  return null;
}
