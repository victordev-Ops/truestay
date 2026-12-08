import type { Metadata } from "next";
import { AccountClient } from "@/components/account-client";

export const metadata: Metadata = {
  title: "Your account | TrueStay",
  description: "Manage your TrueStay profile, messages, bookings, properties and payment history.",
};

export default function AccountPage() {
  return <AccountClient />;
}
