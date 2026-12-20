import type { Metadata } from "next";
import { AccountRoles } from "@/components/account/account-roles";

export const metadata: Metadata = {
  title: "Switch Role | TrueStay",
  description:
    "Switch between Tenant, Agent, Landlord and Artisan roles on one TrueStay account.",
};

export default function AccountRolesPage() {
  return <AccountRoles />;
}
