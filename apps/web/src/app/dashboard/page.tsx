import type { Metadata } from "next";
import { DashboardClient } from "@/components/dashboard-client";

export const metadata: Metadata = {
  title: "Listing dashboard | TrueStay",
  description:
    "Manage your TrueStay property listings, track leads, messages and visits, and post a property for free.",
};

export default function DashboardPage() {
  return <DashboardClient />;
}
