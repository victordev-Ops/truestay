import type { Metadata } from "next";
import { AccountPrivacy } from "@/components/account/account-privacy";

export const metadata: Metadata = {
  title: "Privacy and Safety | TrueStay",
  description:
    "Understand how TrueStay handles your account data and delete your account securely.",
};

export default function AccountPrivacyPage() {
  return <AccountPrivacy />;
}
