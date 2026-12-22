/**
 * Shared artisan service category copy.
 *
 * Icon components stay in each client; web and mobile both read the stable
 * category ids and copy from this list so every category keeps one URL and
 * one source of truth. The marketplace is planned and not live yet.
 */

export type ServiceCategoryId =
  | "plumbing"
  | "electrical"
  | "cleaning"
  | "painting"
  | "ac-repairs"
  | "carpentry"
  | "interiors"
  | "other";

export interface ServiceCategoryCopy {
  id: ServiceCategoryId;
  label: string;
  summary: string;
  description: string;
}

export const SERVICE_CATEGORY_COPY: readonly ServiceCategoryCopy[] = [
  {
    id: "plumbing",
    label: "Plumbing",
    summary: "Leaks, fittings, pipes and water systems.",
    description:
      "Plumbing requests cover leaks, blocked drains, pipework, taps, toilets and water-system repairs. Each request will be matched with an artisan whose profile and service category have been reviewed.",
  },
  {
    id: "electrical",
    label: "Electrical",
    summary: "Wiring, fixtures, faults and safety checks.",
    description:
      "Electrical requests cover wiring, sockets, light fixtures, fault finding and safety checks. Electrical work should only be carried out by an eligible artisan, and identity verification does not on its own approve an artisan.",
  },
  {
    id: "cleaning",
    label: "Cleaning",
    summary: "Deep cleaning, move-in and move-out cleaning.",
    description:
      "Cleaning requests cover routine, deep, move-in and move-out cleaning. You will be able to describe the property and the work needed before agreeing a visit.",
  },
  {
    id: "painting",
    label: "Painting",
    summary: "Interior and exterior painting, touch-ups and finishes.",
    description:
      "Painting requests cover interior and exterior painting, touch-ups and finishing work. Agree the scope, materials and timing with the artisan before the job starts.",
  },
  {
    id: "ac-repairs",
    label: "AC repairs",
    summary: "Servicing, repairs and installation for cooling systems.",
    description:
      "AC requests cover servicing, fault repairs and installation for cooling systems. Artisan eligibility is reviewed separately from ordinary identity verification.",
  },
  {
    id: "carpentry",
    label: "Carpentry",
    summary: "Furniture, doors, cabinets and general repairs.",
    description:
      "Carpentry requests cover furniture, doors, cabinets, shelving and general repairs. Share the measurements and the property details when the request flow is live.",
  },
  {
    id: "interiors",
    label: "Interiors",
    summary: "Interior design and finishing for your space.",
    description:
      "Interior requests cover design guidance, space planning and finishing work. Interior design is part of the artisan marketplace, not a separate product module.",
  },
  {
    id: "other",
    label: "More services",
    summary: "Installations and other property improvements.",
    description:
      "Other requests cover installations and property improvements that do not fit the categories above. TrueStay will only list services that the artisan marketplace actually supports.",
  },
] as const;

export function findServiceCategoryCopy(id: string): ServiceCategoryCopy | undefined {
  return SERVICE_CATEGORY_COPY.find((category) => category.id === id);
}
