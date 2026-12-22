import type { ReactElement, SVGProps } from "react";
import {
  SERVICE_CATEGORY_COPY,
  findServiceCategoryCopy,
  type ServiceCategoryCopy,
} from "@truestay/types";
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

export type ServiceCategory = Omit<ServiceCategoryCopy, "id"> & {
  id: ServiceCategoryCopy["id"];
  icon: (props: SVGProps<SVGSVGElement>) => ReactElement;
};

const SERVICE_ICONS: Record<
  ServiceCategoryCopy["id"],
  (props: SVGProps<SVGSVGElement>) => ReactElement
> = {
  plumbing: DropletIcon,
  electrical: BoltIcon,
  cleaning: SparklesIcon,
  painting: PaintIcon,
  "ac-repairs": SnowflakeIcon,
  carpentry: HammerIcon,
  interiors: SofaIcon,
  other: MoreIcon,
};

/**
 * Shared artisan service categories.
 *
 * Copy and stable ids come from @truestay/types; each client keeps its own
 * icon mapping.
 */
export const SERVICE_CATEGORIES: ServiceCategory[] = SERVICE_CATEGORY_COPY.map(
  (category) => ({
    ...category,
    icon: SERVICE_ICONS[category.id],
  }),
);

export function findServiceCategory(id: string): ServiceCategory | undefined {
  if (!findServiceCategoryCopy(id)) return undefined;
  return SERVICE_CATEGORIES.find((category) => category.id === id);
}
