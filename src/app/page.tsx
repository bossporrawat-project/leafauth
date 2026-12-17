"use client";

import {
  ArrowRight,
  Code2,
  KeyRound,
  Layers,
  Leaf,
  Lock,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  ExternalLink,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CodeBlock } from "@/components/CodeBlock";
import { LeafAuthWidgetPreview, type LiveSessionInfo } from "@/components/LeafAuthWidgetPreview";

const SWATCHES = [
  { name: "Emerald", color: "#0f766e" },
  { name: "Ocean", color: "#1d4ed8" },
  { name: "Amber", color: "#b45309" },
  { name: "Slate", color: "#1e293b" },
];

function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export default function HomePage() {
  const [demoKey, setDemoKey] = useState<string>("");
  const [appOrigin, setAppOrigin] = useState<string>("https://leafauth.vercel.app");
  const [accentColor, setAccentColor] = useState("#0f766e");
  const [surfaceMode, setSurfaceMode] = useState<"light" | "dark">("light");
  const [snippetTab, setSnippetTab] = useState<"script" | "modal" | "html" | "verify">("script");
  const [session, setSession] = useState<LiveSessionInfo>({ user: null, accessToken: null });
  const sdkClientRef = useRef<{ openModal: (opts?: Record<string, unknown>) => void } | null>(null);

  useEffect(() => {
    setAppOrigin(window.location.origin);
    fetch("/api/v1/demo-project")
      .then((r) => r.json())
      .then((d: { publishableKey?: string }) => {
        if (d.publishableKey) setDemoKey(d.publishableKey);
      })
      .catch(() => undefined);
  }, []);

  const decodedJwt = useMemo(() => decodeJwtPayload(session.accessToken), [session.accessToken]);

  const activeKey = demoKey || "pk_live_your_project_key";
  const snippets = useMemo(
    () => ({
      script: `<!-- 1. Drop in LeafAuth (Leaflet-style) -->
<script src="${appOrigin}/v1/leafauth.js"></script>
<div id="auth-box"></div>

<!-- 2. Initialize & mount -->
<script>
  const auth = LeafAuth.init({
    projectKey: "${activeKey}",
    theme: { accentColor: "${accentColor}", surfaceMode: "${surfaceMode}" }
  });

  auth.mount("#auth-box", {
    onAuth: ({ user, accessToken }) => {
      console.log("Signed in:", user.email);
    }
  });
</script>`,
      modal: `<script src="${appOrigin}/v1/leafauth.js"></script>
<button id="login-btn">Sign in</button>

<script>
  const auth = LeafAuth.init({ projectKey: "${activeKey}" });

  document.getElementById("login-btn").onclick = () => {
    auth.openModal({
      theme: { accentColor: "${accentColor}", surfaceMode: "${surfaceMode}" },
      onAuth: ({ user, accessToken }) => console.log("Welcome", user.email)
    });
  };
</script>`,
      html: `<!-- Zero JavaScript required: just paste these 2 lines -->
<div data-leafauth-key="${activeKey}" data-leafauth-view="signin"></div>
<script src="${appOrigin}/v1/leafauth.js"></script>`,
      verify: `// Verify LeafAuth RS256 JWTs in any Node.js / Edge backend (offline via JWKS)
import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS = createRemoteJWKSet(
  new URL("${appOrigin}/api/v1/projects/${activeKey}/.well-known/jwks.json")
);

export async function verifyUser(accessToken: string) {
  const { payload } = await jwtVerify(accessToken, JWKS);
  return payload; // { sub, email, email_verified, app_metadata, ... }
}`,
    }),
    [appOrigin, activeKey, accentColor, surfaceMode],
  );

  const themeOverride = useMemo(
    () => ({ accentColor, surfaceMode }),
    [accentColor, surfaceMode],
  );

  return (
    <div>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark">
              <Leaf size={18} />
            </span>
            <span>LeafAuth</span>
          </Link>

          <nav className="nav-links">
            <a href="#playground" className="nav-link">
              Live Playground
            </a>
            <a href="#architecture" className="nav-link">
              Security
            </a>
            <Link href="/console/login" className="btn btn-secondary btn-sm">
              Sign in
            </Link>
            <Link href="/console" className="btn btn-primary btn-sm">
              Developer Console
              <ArrowRight size={15} />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero" id="playground">
          <div className="container hero-grid">
            <div>
              <h1>
                Drop-in Auth.
                <br />
                Paste one script,
                <br />
                ship in 60 seconds.
              </h1>
              <p className="hero-lead">
                ระบบ Sign In / Sign Up แบบ Firebase Auth ที่ใช้งานง่ายเหมือน Leaflet — แค่คัดลอก{" "}
                <code className="mono">&lt;script&gt;</code> ไปวางก็ได้ฟอร์ม Login, Magic OTP, Reset Password,
                Social OAuth และ RS256 JWT พร้อมฐานข้อมูล PostgreSQL แบบ Multi-tenant ทันที
              </p>

              <div className="hero-cta">
                <Link href="/console" className="btn btn-primary">
                  สร้าง Project ของคุณฟรี
                  <ArrowRight size={16} />
                </Link>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!demoKey}
                  onClick={() =>
                    sdkClientRef.current?.openModal({
                      theme: { accentColor, surfaceMode },
                    })
                  }
                >
                  <ExternalLink size={15} />
                  ลองเปิดแบบ Modal Popup
                </button>
              </div>

              <div className="snippet-tabs">
                <button
                  type="button"
                  className="tab-btn"
                  data-active={snippetTab === "script"}
                  onClick={() => setSnippetTab("script")}
                >
                  Inline Script
                </button>
                <button
                  type="button"
                  className="tab-btn"
                  data-active={snippetTab === "modal"}
                  onClick={() => setSnippetTab("modal")}
                >
                  Modal Popup
                </button>
                <button
                  type="button"
                  className="tab-btn"
                  data-active={snippetTab === "html"}
                  onClick={() => setSnippetTab("html")}
                >
                  Zero-JS HTML
                </button>
                <button
                  type="button"
                  className="tab-btn"
                  data-active={snippetTab === "verify"}
                  onClick={() => setSnippetTab("verify")}
                >
                  Backend JWKS Verify
                </button>
              </div>

              <CodeBlock code={snippets[snippetTab]} />
            </div>

            <div className="playground-panel">
              <div className="playground-toolbar">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Sparkles size={16} color="var(--accent)" />
                  <strong style={{ fontSize: 14 }}>Live Sandbox Widget</strong>
                  <span className="badge badge-green">Real Postgres</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div className="swatch-row" aria-label="Accent color">
                    {SWATCHES.map((s) => (
                      <button
                        key={s.color}
                        type="button"
                        className="swatch"
                        style={{ background: s.color }}
                        title={s.name}
                        data-active={accentColor === s.color}
                        onClick={() => setAccentColor(s.color)}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSurfaceMode((m) => (m === "light" ? "dark" : "light"))}
                    title="Toggle widget dark/light mode"
                  >
                    {surfaceMode === "light" ? <Moon size={14} /> : <Sun size={14} />}
                  </button>
                </div>
              </div>

              <div
                style={{
                  background: surfaceMode === "dark" ? "#0b0f14" : "#f4f6f5",
                  borderRadius: 14,
                  padding: "24px 16px",
                  transition: "background 0.2s",
                }}
              >
                {demoKey ? (
                  <LeafAuthWidgetPreview
                    projectKey={demoKey}
                    themeOverride={themeOverride}
                    onSessionChange={setSession}
                    onClientReady={(c) => {
                      sdkClientRef.current = c as { openModal: (opts?: Record<string, unknown>) => void };
                    }}
                  />
                ) : (
                  <div style={{ textAlign: "center", padding: "48px 0", color: "var(--ink-muted)", fontSize: 14 }}>
                    Initializing live sandbox project...
                  </div>
                )}
              </div>

              {decodedJwt ? (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 6 }}>
                    DECODED LIVE RS256 ACCESS TOKEN PAYLOAD
                  </div>
                  <CodeBlock code={JSON.stringify(decodedJwt, null, 2)} />
                </div>
              ) : (
                <p style={{ margin: "14px 4px 0", fontSize: 12.5, color: "var(--ink-muted)" }}>
                  ลองสมัครสมาชิก, ล็อกอินด้วย <strong>Magic Code (OTP)</strong> หรือกด Forgot Password ได้จริงเลยครับ
                  ระบบจะแสดง Sandbox OTP Code ให้ทดสอบทันทีและถอดรหัส RS256 JWT ให้ดูด้านล่างนี้
                </p>
              )}
            </div>
          </div>
        </section>

        <section id="architecture" className="container">
          <div className="feature-grid">
            <div className="card feature-card">
              <div className="feature-icon">
                <Code2 size={20} />
              </div>
              <h3>Leaflet-Style Shadow DOM SDK</h3>
              <p>
                ไฟล์เดียวจบ (<code className="mono">/v1/leafauth.js</code>) แยก CSS ด้วย Shadow DOM ไม่ตีกับ
                Tailwind/Bootstrap ของเว็บลูกค้า รองรับทั้ง Inline Mount, Modal Popup และ Zero-JS HTML
              </p>
            </div>

            <div className="card feature-card">
              <div className="feature-icon">
                <KeyRound size={20} />
              </div>
              <h3>Per-Project RS256 &amp; JWKS</h3>
              <p>
                ทุกโปรเจกต์ได้คู่กุญแจ RSA-2048 แยกอิสระ พร้อม endpoint{" "}
                <code className="mono">/.well-known/jwks.json</code> ให้ Backend ลูกค้าตรวจสอบ JWT
                ได้เองแบบ stateless โดยไม่ต้องยิง API กลับมาถามทุก request
              </p>
            </div>

            <div className="card feature-card">
              <div className="feature-icon">
                <ShieldCheck size={20} />
              </div>
              <h3>Refresh Token Rotation &amp; RLS</h3>
              <p>
                เก็บรหัสผ่านด้วย <code className="mono">scrypt</code>, เก็บ Refresh Token แบบ SHA-256 hash
                พร้อมตรวจจับ Token Reuse (สั่ง revoke ทั้ง session family ทันที) และบังคับ CORS Allowed Origins
              </p>
            </div>

            <div className="card feature-card">
              <div className="feature-icon">
                <Layers size={20} />
              </div>
              <h3>Multi-Tenant PostgreSQL</h3>
              <p>
                แยกข้อมูลลูกค้าด้วย <code className="mono">UNIQUE (project_id, email)</code>{" "}
                ผู้ใช้อีเมลเดียวกันสมัครหลายแอปได้อิสระ พร้อมตาราง identities, sessions และ audit_logs ครบชุด
              </p>
            </div>

            <div className="card feature-card">
              <div className="feature-icon">
                <Lock size={20} />
              </div>
              <h3>Passwordless OTP &amp; Social OAuth</h3>
              <p>
                เปิด/ปิด Email+Password, 6-Digit Magic Code, Email Verification, Password Reset และ Google / GitHub
                OAuth แยกตามแต่ละโปรเจกต์ได้จากหน้า Developer Console
              </p>
            </div>

            <div className="card feature-card">
              <div className="feature-icon">
                <Sparkles size={20} />
              </div>
              <h3>Live Theme Studio</h3>
              <p>
                ปรับสีแบรนด์ โลโก้ มุมโค้ง โหมด Light/Dark และข้อความปุ่มได้จาก Dashboard
                แล้วอัปเดตหน้า Login บนเว็บลูกค้าทันทีโดยไม่ต้องแก้โค้ดใหม่
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
