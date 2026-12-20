import type { Metadata } from "next";
import { AccountDetails } from "@/components/account/account-details";

export const metadata: Metadata = {
  title: "Account settings | TrueStay",
  description: "Edit your TrueStay username and choose your active role.",
};

export default function AccountDetailsPage() {
  return <AccountDetails />;
}
