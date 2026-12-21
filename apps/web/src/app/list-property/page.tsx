import type { Metadata } from "next";
import { ListingFlowClient } from "@/components/listing-flow-client";

export const metadata: Metadata = {
  title: "List your property for free | TrueStay",
  description:
    "List and publish your property in four quick steps. Select amenities, add photos and go live on TrueStay.",
};

export default function ListPropertyPage() {
  return <ListingFlowClient />;
}
