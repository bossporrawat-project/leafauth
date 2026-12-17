"use client";

import { ArrowLeft, Leaf } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function ConsoleLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "signup" ? "/api/console/auth/signup" : "/api/console/auth/signin";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password } : { email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      router.push("/console");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div style={{ width: "100%", maxWidth: 420, marginBottom: 18 }}>
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13.5,
            color: "var(--ink-secondary)",
            fontWeight: 600,
          }}
        >
          <ArrowLeft size={15} />
          Back to LeafAuth
        </Link>
      </div>

      <div className="card auth-box">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <span className="brand-mark">
            <Leaf size={18} />
          </span>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: "-0.025em" }}>
              LeafAuth Console
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-muted)" }}>
              {mode === "signup"
                ? "Create your developer account to get your pk_live key"
                : "Sign in to manage your Auth projects & users"}
            </p>
          </div>
        </div>

        <div className="snippet-tabs" style={{ marginBottom: 20 }}>
          <button
            type="button"
            className="tab-btn"
            style={{ flex: 1 }}
            data-active={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setError("");
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            className="tab-btn"
            style={{ flex: 1 }}
            data-active={mode === "signin"}
            onClick={() => {
              setMode("signin");
              setError("");
            }}
          >
            Sign In
          </button>
        </div>

        {error ? <div className="alert alert-error">{error}</div> : null}

        <form onSubmit={handleSubmit}>
          {mode === "signup" ? (
            <div className="field">
              <label htmlFor="dev-name">Your Name</label>
              <input
                id="dev-name"
                className="input"
                type="text"
                placeholder="Boss Porrawat"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="dev-email">Work Email</label>
            <input
              id="dev-email"
              className="input"
              type="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="dev-password">Password</label>
            <input
              id="dev-password"
              className="input"
              type="password"
              placeholder={mode === "signup" ? "At least 8 characters" : "••••••••"}
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "signup"
                ? "Create Developer Account"
                : "Sign In to Console"}
          </button>
        </form>
      </div>
    </div>
  );
}
