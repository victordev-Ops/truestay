import type { ReactElement, SVGProps } from "react";
import {
  BoltIcon,
  DropletIcon,
  HammerIcon,
  MoreIcon,
  PaintIcon,
  SnowflakeIcon,
  SofaIcon,
  SparklesIcon,
} from "@/components/icons";

export type ServiceCategory = {
  id: string;
  label: string;
  summary: string;
  description: string;
  icon: (props: SVGProps<SVGSVGElement>) => ReactElement;
};

/**
 * Shared artisan service categories.
 *
 * The homepage grid and the services pages read from this single list so every
 * category keeps one stable URL (/services/[id]) and one source of copy.
 */
export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: "plumbing",
    label: "Plumbing",
    summary: "Leaks, fittings, pipes and water systems.",
    description:
      "Plumbing requests cover leaks, blocked drains, pipework, taps, toilets and water-system repairs. Each request will be matched with an artisan whose profile and service category have been reviewed.",
    icon: DropletIcon,
  },
  {
    id: "electrical",
    label: "Electrical",
    summary: "Wiring, fixtures, faults and safety checks.",
    description:
      "Electrical requests cover wiring, sockets, light fixtures, fault finding and safety checks. Electrical work should only be carried out by an eligible artisan, and identity verification does not on its own approve an artisan.",
    icon: BoltIcon,
  },
  {
    id: "cleaning",
    label: "Cleaning",
    summary: "Deep cleaning, move-in and move-out cleaning.",
    description:
      "Cleaning requests cover routine, deep, move-in and move-out cleaning. You will be able to describe the property and the work needed before agreeing a visit.",
    icon: SparklesIcon,
  },
  {
    id: "painting",
    label: "Painting",
    summary: "Interior and exterior painting, touch-ups and finishes.",
    description:
      "Painting requests cover interior and exterior painting, touch-ups and finishing work. Agree the scope, materials and timing with the artisan before the job starts.",
    icon: PaintIcon,
  },
  {
    id: "ac-repairs",
    label: "AC repairs",
    summary: "Servicing, repairs and installation for cooling systems.",
    description:
      "AC requests cover servicing, fault repairs and installation for cooling systems. Artisan eligibility is reviewed separately from ordinary identity verification.",
    icon: SnowflakeIcon,
  },
  {
    id: "carpentry",
    label: "Carpentry",
    summary: "Furniture, doors, cabinets and general repairs.",
    description:
      "Carpentry requests cover furniture, doors, cabinets, shelving and general repairs. Share the measurements and the property details when the request flow is live.",
    icon: HammerIcon,
  },
  {
    id: "interiors",
    label: "Interiors",
    summary: "Interior design and finishing for your space.",
    description:
      "Interior requests cover design guidance, space planning and finishing work. Interior design is part of the artisan marketplace, not a separate product module.",
    icon: SofaIcon,
  },
  {
    id: "other",
    label: "More services",
    summary: "Installations and other property improvements.",
    description:
      "Other requests cover installations and property improvements that do not fit the categories above. TrueStay will only list services that the artisan marketplace actually supports.",
    icon: MoreIcon,
  },
];

export function findServiceCategory(id: string): ServiceCategory | undefined {
  return SERVICE_CATEGORIES.find((category) => category.id === id);
}
