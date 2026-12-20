import type { Metadata } from "next";
import { AccountSecurity } from "@/components/account/account-security";

export const metadata: Metadata = {
  title: "Security and Access | TrueStay",
  description: "Update your TrueStay sign-in email, password and active sessions.",
};

export default function AccountSecurityPage() {
  return <AccountSecurity />;
}
