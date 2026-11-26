import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api/client";
import { getLocale } from "../i18n";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  verifyMfa: (challengeToken: string, code: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

export type SignInResult =
  | { mfaRequired: true; challengeToken: string }
  | { mfaRequired: false };

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void api.refreshSession().then((current) => {
      if (!active) return;
      setUser(current);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    const result = await api.login(email, password);
    if (result.mfaRequired) return result;
    setUser(result.user);
    void api.updateMyLocale(getLocale()).catch(() => undefined);
    return { mfaRequired: false };
  }, []);

  const verifyMfa = useCallback(async (challengeToken: string, code: string) => {
    const current = await api.verifyMfa(challengeToken, code);
    setUser(current);
    void api.updateMyLocale(getLocale()).catch(() => undefined);
  }, []);

  const refreshUser = useCallback(async () => {
    const current = await api.getMe();
    setUser(current);
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, signIn, verifyMfa, refreshUser, signOut }),
    [user, loading, signIn, verifyMfa, refreshUser, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
