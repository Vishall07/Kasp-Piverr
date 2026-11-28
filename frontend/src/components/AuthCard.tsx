import { FormEvent, useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { Banner, Button, Input } from "./ui";

export interface AuthUser {
  id: number;
  email: string;
  name: string | null;
  auth_provider: string;
  created_at: string;
}

interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

interface AuthCardProps {
  onSuccess: (token: string, user: AuthUser) => void;
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || "";

async function parseJsonResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) {
    return {};
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { detail: text };
  }
}

export default function AuthCard({ onSuccess }: AuthCardProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleBtnRef.current) return;

    let cancelled = false;

    const handleGoogleCredential = async (response: { credential: string }) => {
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: response.credential }),
        });
        const data = await parseJsonResponse(res);
        if (!res.ok) {
          const detail =
            typeof data.detail === "string" && data.detail
              ? data.detail
              : `Google authentication failed (HTTP ${res.status})`;
          throw new Error(detail);
        }
        onSuccess(
          (data as unknown as AuthResponse).access_token,
          (data as unknown as AuthResponse).user
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Google authentication failed");
      } finally {
        setSubmitting(false);
      }
    };

    const renderGoogleButton = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return false;
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        text: mode === "signup" ? "signup_with" : "signin_with",
        width: 340,
      });
      return true;
    };

    if (!renderGoogleButton()) {
      const interval = window.setInterval(() => {
        if (renderGoogleButton()) {
          window.clearInterval(interval);
        }
      }, 200);
      return () => {
        cancelled = true;
        window.clearInterval(interval);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [mode, onSuccess]);

  function switchMode(next: "login" | "signup") {
    setMode(next);
    setError(null);
    setPassword("");
    setConfirmPassword("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const body =
        mode === "signup"
          ? {
              email,
              password,
              confirm_password: confirmPassword,
              name: name.trim() || null,
            }
          : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await parseJsonResponse(res);
      if (!res.ok) {
        const message =
          typeof data.detail === "string" && data.detail
            ? data.detail
            : Array.isArray(data.detail) && data.detail[0]?.msg
              ? String(data.detail[0].msg)
              : `Authentication failed (HTTP ${res.status})`;
        throw new Error(message);
      }

      onSuccess(
        (data as unknown as AuthResponse).access_token,
        (data as unknown as AuthResponse).user
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0B0F17] px-4 py-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#49EACB]/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#1E293B] bg-[#131A26] p-6 shadow-2xl shadow-black/40 sm:p-8">
        {/* Brand Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#49EACB] text-[#0B0F17] shadow-lg shadow-[#49EACB]/25">
            <Zap className="h-6 w-6 fill-current" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">
            KAS<span className="text-[#49EACB]">-PIVERR</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {mode === "login" ? "Log in to your workspace" : "Create your Kaspa TN10 account"}
          </p>
        </div>

        {/* Auth Mode Tabs */}
        <div
          className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-1"
          role="tablist"
        >
          <button
            type="button"
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === "login"
                ? "bg-[#131A26] text-[#49EACB] ring-1 ring-[#49EACB]/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
            onClick={() => switchMode("login")}
          >
            Log In
          </button>
          <button
            type="button"
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === "signup"
                ? "bg-[#131A26] text-[#49EACB] ring-1 ring-[#49EACB]/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
            onClick={() => switchMode("signup")}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="mb-4">
            <Banner type="error">{error}</Banner>
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          {mode === "signup" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Name (optional)
              </label>
              <Input
                type="text"
                placeholder="Satoshi"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Email
            </label>
            <Input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Password
            </label>
            <Input
              type="password"
              placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
            />
          </div>

          {mode === "signup" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Confirm Password
              </label>
              <Input
                type="password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
          )}

          <Button type="submit" className="w-full py-2.5" disabled={submitting}>
            {submitting ? "Please wait..." : mode === "login" ? "Log In" : "Create Account"}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#1E293B]" />
          <span className="text-xs font-medium uppercase tracking-wider text-slate-500">or</span>
          <div className="h-px flex-1 bg-[#1E293B]" />
        </div>

        {GOOGLE_CLIENT_ID ? (
          <div className="flex justify-center" ref={googleBtnRef} />
        ) : (
          <div className="space-y-2 text-center">
            <Button type="button" tone="ghost" className="w-full" disabled>
              Continue with Google (set VITE_GOOGLE_CLIENT_ID)
            </Button>
            <p className="text-xs text-slate-500">
              Add <code className="font-mono text-slate-400">GOOGLE_CLIENT_ID</code> &amp;{" "}
              <code className="font-mono text-slate-400">VITE_GOOGLE_CLIENT_ID</code> in{" "}
              <code className="font-mono text-slate-400">.env</code> to enable Google Sign-In.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
