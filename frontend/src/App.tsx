import { useCallback, useEffect, useState } from "react";
import AuthCard, { AuthUser } from "./components/AuthCard";
import KaspiverrApp from "./components/KaspiverrApp";

const TOKEN_STORAGE_KEY = "kas_piverr_token";

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(Boolean(token));

  const handleAuthSuccess = useCallback((newToken: string, authUser: AuthUser) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(authUser);
    setAuthChecking(false);
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setAuthChecking(false);
      return;
    }
    let cancelled = false;
    setAuthChecking(true);
    fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Session expired");
        return (await res.json()) as AuthUser;
      })
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) handleLogout();
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, handleLogout]);

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] px-4 text-slate-300">
        <div className="flex items-center gap-3 rounded-xl border border-[#1E293B] bg-[#131A26] px-5 py-3 text-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#49EACB]" />
          Checking session...
        </div>
      </div>
    );
  }

  if (!user || !token) {
    return <AuthCard onSuccess={handleAuthSuccess} />;
  }

  return <KaspiverrApp user={user} token={token} onLogout={handleLogout} />;
}
