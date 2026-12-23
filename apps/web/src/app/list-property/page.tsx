import type { Metadata } from "next";
import { ListingFlowClient } from "@/components/listing-flow-client";

export const metadata: Metadata = {
  title: "List your property for free | TrueStay",
  description:
    "List and publish your property in five quick steps with additional property fees, Nigerian amenities, photos and a publication declaration.",
};

export default function ListPropertyPage() {
  return <ListingFlowClient />;
}
