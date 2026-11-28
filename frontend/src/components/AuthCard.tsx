import { FormEvent, useEffect, useRef, useState } from "react";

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
    <div className="auth-wrapper">
      <div className="card auth-card">
        <div className="auth-header">
          <h1>Kas-Piverr</h1>
          <p className="subtitle">
            {mode === "login" ? "Log in to your account" : "Create a new account"}
          </p>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            className={`tab-btn ${mode === "login" ? "active" : ""}`}
            onClick={() => switchMode("login")}
          >
            Log In
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === "signup" ? "active" : ""}`}
            onClick={() => switchMode("signup")}
          >
            Sign Up
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === "signup" && (
            <label className="field">
              <span>Name (optional)</span>
              <input
                type="text"
                placeholder="Satoshi"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </label>
          )}

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
            />
          </label>

          {mode === "signup" && (
            <label className="field">
              <span>Confirm Password</span>
              <input
                type="password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </label>
          )}

          <button type="submit" className="full-width" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "login"
                ? "Log In"
                : "Create Account"}
          </button>
        </form>

        <div className="divider">
          <span>or</span>
        </div>

        {GOOGLE_CLIENT_ID ? (
          <div className="google-btn-slot" ref={googleBtnRef} />
        ) : (
          <div className="google-placeholder">
            <button type="button" className="secondary full-width" disabled>
              Continue with Google (set VITE_GOOGLE_CLIENT_ID)
            </button>
            <p className="muted" style={{ margin: "0.45rem 0 0", textAlign: "center" }}>
              Add <code>GOOGLE_CLIENT_ID</code> &amp; <code>VITE_GOOGLE_CLIENT_ID</code> in{" "}
              <code>.env</code> to enable Google Sign-In.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
