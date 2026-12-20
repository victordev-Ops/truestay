import type { Metadata } from "next";
import { AccountOverview } from "@/components/account/account-overview";

export const metadata: Metadata = {
  title: "Settings | TrueStay",
  description:
    "Manage your TrueStay account, username, active role, security and privacy settings.",
};

export default function AccountPage() {
  return <AccountOverview />;
}
