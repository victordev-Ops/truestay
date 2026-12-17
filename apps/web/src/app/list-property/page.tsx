import type { Metadata } from "next";
import { ListingFlowClient } from "@/components/listing-flow-client";

export const metadata: Metadata = {
  title: "List your property for free | TrueStay",
  description:
    "Post a property in four quick steps. Choose your city, property type, ad type, key details and up to six photos.",
};

export default function ListPropertyPage() {
  return <ListingFlowClient />;
}
