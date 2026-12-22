import {
  BoltIcon,
  DropletIcon,
  HammerIcon,
  MoreIcon,
  PaintIcon,
  SnowflakeIcon,
  SofaIcon,
  SparklesIcon,
} from "./icons";
import type { ServiceCategoryId } from "@truestay/types";

export const SERVICE_CATEGORY_ICONS: Record<ServiceCategoryId, typeof DropletIcon> = {
  plumbing: DropletIcon,
  electrical: BoltIcon,
  cleaning: SparklesIcon,
  painting: PaintIcon,
  "ac-repairs": SnowflakeIcon,
  carpentry: HammerIcon,
  interiors: SofaIcon,
  other: MoreIcon,
};
