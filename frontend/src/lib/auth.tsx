import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { api, getToken, setToken, type User } from "./backend";

interface AuthContextValue {
  /** false while the saved login is being checked on page load. */
  ready: boolean;
  user: User | null;
  login: (email: string, password: string) => Promise<User>;
  register: (input: {
    email: string;
    full_name: string;
    password: string;
    phone_number?: string | null;
  }) => Promise<User>;
  logout: () => void;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUserState] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // The server render never knows the login; check the saved token after the page loads.
  useEffect(() => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    api
      .me()
      .then(setUserState)
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUserState(null);
    queryClient.clear();
  }, [queryClient]);

  // backend.ts fires this when the server rejects the token (expired).
  useEffect(() => {
    const onLogout = () => logout();
    window.addEventListener("otenga:logout", onLogout);
    return () => window.removeEventListener("otenga:logout", onLogout);
  }, [logout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      login: async (email, password) => {
        const res = await api.login({ email, password });
        setToken(res.access_token);
        setUserState(res.user);
        return res.user;
      },
      register: async (input) => {
        const res = await api.register(input);
        setToken(res.access_token);
        setUserState(res.user);
        return res.user;
      },
      logout,
      setUser: setUserState,
    }),
    [ready, user, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
