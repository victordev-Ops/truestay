"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  describeAuthError,
  getOrRecoverProfileSummary,
  isAuthSessionMissingError,
  resolveAccountDeletionMethod,
  signOutCurrentUser,
  type AccountDeletionMethod,
  type ProfileSummary,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import { notifyProfileUpdated } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

export type AccountUser = {
  id: string;
  email: string | null;
  deletionMethod: AccountDeletionMethod;
};

type AccountContextValue = {
  client: TrueStaySupabaseClient | null;
  user: AccountUser | null;
  profile: ProfileSummary | null;
  loading: boolean;
  error: string;
  reload: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const [client, setClient] = useState<TrueStaySupabaseClient | null>(null);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();

    if (!supabase) {
      setClient(null);
      setError("Account settings are not available in this environment yet.");
      setLoading(false);
      return;
    }

    setClient(supabase);
    const supabaseClient = supabase;
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const userResult = await supabaseClient.auth.getUser();
        if (!active) return;

        if (
          userResult.error &&
          !isAuthSessionMissingError(userResult.error)
        ) {
          // A temporary auth error is not evidence that the session is gone.
          setError(
            describeAuthError(
              userResult.error,
              "We couldn’t load your account right now. Check your connection and try again.",
            ),
          );
          return;
        }

        const authUser = userResult.data.user;
        if (!authUser) {
          router.replace(
            `/login?next=${encodeURIComponent(pathnameRef.current || "/account")}`,
          );
          return;
        }

        const row = await getOrRecoverProfileSummary(supabaseClient, authUser.id);
        if (!active) return;

        setUser({
          id: authUser.id,
          email: authUser.email ?? null,
          deletionMethod: resolveAccountDeletionMethod(authUser),
        });
        setProfile(row);
      } catch (loadError) {
        if (!active) return;
        setError(
          describeAuthError(
            loadError,
            "We couldn’t load your account right now. Please refresh and try again.",
          ),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [reloadKey, router]);

  const refreshProfile = useCallback(async () => {
    if (!client || !user) return;
    const row = await getOrRecoverProfileSummary(client, user.id);
    setProfile(row);
    notifyProfileUpdated();
  }, [client, user]);

  const signOut = useCallback(async () => {
    if (!client) {
      throw new Error("Account services are not available right now.");
    }
    await signOutCurrentUser(client);
    router.replace("/");
    router.refresh();
  }, [client, router]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const value = useMemo<AccountContextValue>(
    () => ({
      client,
      user,
      profile,
      loading,
      error,
      reload,
      refreshProfile,
      signOut,
    }),
    [client, user, profile, loading, error, reload, refreshProfile, signOut],
  );

  return (
    <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
  );
}

export function useAccount(): AccountContextValue {
  const value = useContext(AccountContext);
  if (!value) {
    throw new Error("useAccount must be used inside AccountProvider");
  }
  return value;
}
