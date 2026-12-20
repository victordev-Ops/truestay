import type { ReactNode } from "react";
import { AccountProvider } from "@/components/account/account-provider";

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AccountProvider>{children}</AccountProvider>;
}
