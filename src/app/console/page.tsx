"use client";

import {
  Activity,
  Check,
  Code2,
  Copy,
  KeyRound,
  Leaf,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CodeBlock } from "@/components/CodeBlock";
import { LeafAuthWidgetPreview } from "@/components/LeafAuthWidgetPreview";
import type { AuditLog, AuthConfig, ThemeConfig } from "@/lib/types";

interface DeveloperProfile {
  id: string;
  email: string;
  name: string;
  plan: string;
}

interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  publishableKey: string;
  secretKeyPrefix: string;
  allowedOrigins: string[];
  jwksKid: string;
  themeConfig: ThemeConfig;
  authConfig: AuthConfig;
  secretsStatus: {
    hasGoogleSecret: boolean;
    hasGithubSecret: boolean;
    hasResendApiKey: boolean;
    resendFromEmail: string;
  };
  userCount?: number;
  createdAt: string;
}

interface EndUserItem {
  id: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  status: "active" | "banned" | "disabled";
  lastSignInAt: string | null;
  createdAt: string;
}

type ConsoleTab = "embed" | "users" | "security" | "theme" | "logs";

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="toggle-row">
      <div>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className="switch"
        data-checked={checked}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

export default function ConsolePage() {
  const router = useRouter();
  const [developer, setDeveloper] = useState<DeveloperProfile | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [activeProject, setActiveProject] = useState<ProjectSummary | null>(null);
  const [stats, setStats] = useState({ totalUsers: 0, verifiedUsers: 0, activeSessions: 0 });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<EndUserItem[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [tab, setTab] = useState<ConsoleTab>("embed");
  const [snippetTab, setSnippetTab] = useState<"script" | "modal" | "html" | "verify">("script");
  const [appOrigin, setAppOrigin] = useState("https://leafauth.vercel.app");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Create project modal state
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newSecretReveal, setNewSecretReveal] = useState<string | null>(null);

  // Editable project drafts
  const [originInput, setOriginInput] = useState("");
  const [originsDraft, setOriginsDraft] = useState<string[]>([]);
  const [themeDraft, setThemeDraft] = useState<ThemeConfig | null>(null);
  const [authDraft, setAuthDraft] = useState<AuthConfig | null>(null);
  const [googleSecretInput, setGoogleSecretInput] = useState("");
  const [githubSecretInput, setGithubSecretInput] = useState("");
  const [resendKeyInput, setResendKeyInput] = useState("");
  const [resendFromInput, setResendFromInput] = useState("");

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3800);
  }, []);

  const loadProjectDetail = useCallback(async (projectId: string) => {
    const [detailRes, usersRes] = await Promise.all([
      fetch(`/api/console/projects/${projectId}`),
      fetch(`/api/console/projects/${projectId}/users`),
    ]);
    if (detailRes.ok) {
      const detail = (await detailRes.json()) as {
        project: ProjectSummary;
        stats: { totalUsers: number; verifiedUsers: number; activeSessions: number };
        auditLogs: AuditLog[];
      };
      setActiveProject(detail.project);
      setStats(detail.stats);
      setAuditLogs(detail.auditLogs);
      setOriginsDraft(detail.project.allowedOrigins ?? []);
      setThemeDraft(detail.project.themeConfig);
      setAuthDraft(detail.project.authConfig);
      setResendFromInput(detail.project.secretsStatus.resendFromEmail ?? "");
      setGoogleSecretInput("");
      setGithubSecretInput("");
      setResendKeyInput("");
    }
    if (usersRes.ok) {
      const uData = (await usersRes.json()) as { users: EndUserItem[] };
      setUsers(uData.users);
    }
  }, []);

  const loadConsole = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch("/api/console/auth/me");
      if (!meRes.ok) {
        router.replace("/console/login");
        return;
      }
      const meData = (await meRes.json()) as { developer: DeveloperProfile };
      setDeveloper(meData.developer);

      const projRes = await fetch("/api/console/projects");
      if (projRes.ok) {
        const pData = (await projRes.json()) as { projects: ProjectSummary[] };
        setProjects(pData.projects);
        if (pData.projects.length > 0) {
          const initialId = selectedId || pData.projects[0].id;
          setSelectedId(initialId);
          await loadProjectDetail(initialId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [router, selectedId, loadProjectDetail]);

  useEffect(() => {
    setAppOrigin(window.location.origin);
    loadConsole();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectProject(id: string) {
    setSelectedId(id);
    setNewSecretReveal(null);
    await loadProjectDetail(id);
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/console/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newProjectName.trim() }),
      });
      const data = (await res.json()) as { project?: ProjectSummary; secretKey?: string; error?: string };
      if (!res.ok || !data.project) {
        showToast("err", data.error || "Could not create project");
        return;
      }
      setProjects((prev) => [data.project!, ...prev]);
      setNewProjectName("");
      setShowNewProject(false);
      setNewSecretReveal(data.secretKey || null);
      setSelectedId(data.project.id);
      await loadProjectDetail(data.project.id);
      showToast("ok", `Created project "${data.project.name}"`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProject(patch: Record<string, unknown>, successMsg: string) {
    if (!activeProject) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/console/projects/${activeProject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { project?: ProjectSummary; secretKey?: string; error?: string };
      if (!res.ok || !data.project) {
        showToast("err", data.error || "Update failed");
        return;
      }
      setActiveProject(data.project);
      setProjects((prev) => prev.map((p) => (p.id === data.project!.id ? { ...p, ...data.project! } : p)));
      setOriginsDraft(data.project.allowedOrigins ?? []);
      setThemeDraft(data.project.themeConfig);
      setAuthDraft(data.project.authConfig);
      if (data.secretKey) setNewSecretReveal(data.secretKey);
      showToast("ok", successMsg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProject() {
    if (!activeProject) return;
    if (!window.confirm(`Delete project "${activeProject.name}" and all its users? This cannot be undone.`)) {
      return;
    }
    const res = await fetch(`/api/console/projects/${activeProject.id}`, { method: "DELETE" });
    if (res.ok) {
      const remaining = projects.filter((p) => p.id !== activeProject.id);
      setProjects(remaining);
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
        await loadProjectDetail(remaining[0].id);
      } else {
        setActiveProject(null);
        setSelectedId("");
      }
      showToast("ok", "Project deleted");
    }
  }

  async function handleSearchUsers(query: string) {
    setUserSearch(query);
    if (!activeProject) return;
    const res = await fetch(
      `/api/console/projects/${activeProject.id}/users?q=${encodeURIComponent(query)}`,
    );
    if (res.ok) {
      const data = (await res.json()) as { users: EndUserItem[] };
      setUsers(data.users);
    }
  }

  async function handleUserAction(
    userId: string,
    payload: { status?: "active" | "banned"; emailVerified?: boolean; revokeAllSessions?: boolean },
    msg: string,
  ) {
    if (!activeProject) return;
    const res = await fetch(`/api/console/projects/${activeProject.id}/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: EndUserItem };
      setUsers((prev) => prev.map((u) => (u.id === userId ? data.user : u)));
      showToast("ok", msg);
    }
  }

  async function handleDeleteUser(userId: string, email: string) {
    if (!activeProject) return;
    if (!window.confirm(`Delete end-user ${email}?`)) return;
    const res = await fetch(`/api/console/projects/${activeProject.id}/users/${userId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setStats((s) => ({ ...s, totalUsers: Math.max(0, s.totalUsers - 1) }));
      showToast("ok", `Deleted ${email}`);
    }
  }

  async function handleLogout() {
    await fetch("/api/console/auth/logout", { method: "POST" });
    router.replace("/console/login");
  }

  const embedSnippets = useMemo(() => {
    const pk = activeProject?.publishableKey || "pk_live_...";
    return {
      script: `<!-- Paste in your HTML (Leaflet-style drop-in) -->
<script src="${appOrigin}/v1/leafauth.js"></script>
<div id="auth-box"></div>

<script>
  const auth = LeafAuth.init({ projectKey: "${pk}" });

  auth.mount("#auth-box", {
    onAuth: ({ user, accessToken }) => {
      console.log("Signed in:", user.email);
      // Send accessToken in Authorization: Bearer <token> to your backend
    }
  });
</script>`,
      modal: `<script src="${appOrigin}/v1/leafauth.js"></script>
<button id="signin-btn">Sign in</button>

<script>
  const auth = LeafAuth.init({ projectKey: "${pk}" });
  document.getElementById("signin-btn").addEventListener("click", () => {
    auth.openModal({
      onAuth: ({ user }) => alert("Hello " + user.email)
    });
  });
</script>`,
      html: `<!-- Zero JavaScript required -->
<div data-leafauth-key="${pk}" data-leafauth-view="signin"></div>
<script src="${appOrigin}/v1/leafauth.js"></script>`,
      verify: `import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS = createRemoteJWKSet(
  new URL("${appOrigin}/api/v1/projects/${pk}/.well-known/jwks.json")
);

export async function verifyLeafAuthToken(token: string) {
  const { payload } = await jwtVerify(token, JWKS, {
    audience: "${activeProject?.id || "prj_..."}",
  });
  return payload;
}`,
    };
  }, [activeProject, appOrigin]);

  if (loading) {
    return (
      <div className="auth-page">
        <div style={{ fontSize: 15, color: "var(--ink-muted)" }}>Loading LeafAuth Console...</div>
      </div>
    );
  }

  return (
    <div className="console-shell">
      <aside className="console-sidebar">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Link href="/" className="brand">
            <span className="brand-mark">
              <Leaf size={17} />
            </span>
            <span>LeafAuth</span>
          </Link>
          <span className="badge badge-green">Console</span>
        </div>

        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 8,
              padding: "0 4px",
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-muted)", letterSpacing: "0.05em" }}>
              Projects ({projects.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ height: 26, padding: "0 8px", fontSize: 12 }}
              onClick={() => setShowNewProject((v) => !v)}
            >
              <Plus size={13} /> New
            </button>
          </div>

          {showNewProject ? (
            <form
              onSubmit={handleCreateProject}
              style={{
                padding: 12,
                borderRadius: 10,
                background: "var(--surface-subtle)",
                border: "1px solid var(--border)",
                marginBottom: 10,
              }}
            >
              <input
                className="input"
                style={{ height: 34, fontSize: 13, marginBottom: 8 }}
                placeholder="App name (e.g. Acme SaaS)"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                required
              />
              <div style={{ display: "flex", gap: 6 }}>
                <button type="submit" className="btn btn-primary btn-sm" style={{ flex: 1 }} disabled={saving}>
                  Create
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowNewProject(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          <div className="project-list">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className="project-item"
                data-active={p.id === selectedId}
                onClick={() => selectProject(p.id)}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p.name}
                </span>
                <span className="badge badge-gray" style={{ fontSize: 11 }}>
                  {p.userCount ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginTop: "auto", paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          {developer ? (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{developer.name}</div>
              <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{developer.email}</div>
            </div>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: "100%" }}
            onClick={handleLogout}
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="console-main">
        {toast ? (
          <div className={`alert ${toast.type === "ok" ? "alert-success" : "alert-error"}`}>
            {toast.text}
          </div>
        ) : null}

        {newSecretReveal ? (
          <div className="alert alert-success" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong>Save your Secret Key now (shown only once):</strong>{" "}
              <code className="mono" style={{ fontWeight: 700 }}>{newSecretReveal}</code>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                navigator.clipboard.writeText(newSecretReveal);
                showToast("ok", "Secret key copied");
              }}
            >
              <Copy size={13} /> Copy Secret
            </button>
          </div>
        ) : null}

        {!activeProject ? (
          <div className="card card-pad" style={{ textAlign: "center", padding: 48 }}>
            <h2>No project selected</h2>
            <p style={{ color: "var(--ink-muted)" }}>Create a new project from the sidebar to generate your drop-in SDK key.</p>
          </div>
        ) : (
          <>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
                marginBottom: 20,
              }}
            >
              <div>
                <h1 style={{ margin: "0 0 4px", fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em" }}>
                  {activeProject.name}
                </h1>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <code className="mono" style={{ fontSize: 12.5, color: "var(--ink-secondary)", background: "var(--surface-subtle)", padding: "3px 8px", borderRadius: 6, border: "1px solid var(--border)" }}>
                    {activeProject.publishableKey}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ height: 28, padding: "0 10px", fontSize: 12 }}
                    onClick={() => {
                      navigator.clipboard.writeText(activeProject.publishableKey);
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 1500);
                    }}
                  >
                    {copiedKey ? <Check size={13} /> : <Copy size={13} />}
                    {copiedKey ? "Copied" : "Copy Key"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => loadProjectDetail(activeProject.id)}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>

            <div className="stats-grid">
              <div className="card stat-card">
                <div className="stat-label">Total End-Users</div>
                <div className="stat-value">{stats.totalUsers}</div>
              </div>
              <div className="card stat-card">
                <div className="stat-label">Verified Emails</div>
                <div className="stat-value">{stats.verifiedUsers}</div>
              </div>
              <div className="card stat-card">
                <div className="stat-label">Active Sessions</div>
                <div className="stat-value">{stats.activeSessions}</div>
              </div>
            </div>

            <div className="console-tabs">
              <button type="button" className="console-tab" data-active={tab === "embed"} onClick={() => setTab("embed")}>
                <Code2 size={15} /> Quickstart &amp; Embed
              </button>
              <button type="button" className="console-tab" data-active={tab === "users"} onClick={() => setTab("users")}>
                <Users size={15} /> Users ({stats.totalUsers})
              </button>
              <button type="button" className="console-tab" data-active={tab === "security"} onClick={() => setTab("security")}>
                <Shield size={15} /> Providers &amp; Security
              </button>
              <button type="button" className="console-tab" data-active={tab === "theme"} onClick={() => setTab("theme")}>
                <Palette size={15} /> Theme Studio
              </button>
              <button type="button" className="console-tab" data-active={tab === "logs"} onClick={() => setTab("logs")}>
                <Activity size={15} /> Audit Logs
              </button>
            </div>

            {tab === "embed" ? (
              <div className="two-col">
                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>Copy-Paste Embed Snippet</h2>
                  <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "var(--ink-secondary)" }}>
                    วางโค้ดด้านล่างลงในเว็บ HTML, React, Vue หรือ Next.js ของคุณเพื่อใช้งานระบบ Auth ของโปรเจกต์นี้ทันที
                  </p>

                  <div className="snippet-tabs">
                    <button type="button" className="tab-btn" data-active={snippetTab === "script"} onClick={() => setSnippetTab("script")}>
                      Inline Script
                    </button>
                    <button type="button" className="tab-btn" data-active={snippetTab === "modal"} onClick={() => setSnippetTab("modal")}>
                      Modal Popup
                    </button>
                    <button type="button" className="tab-btn" data-active={snippetTab === "html"} onClick={() => setSnippetTab("html")}>
                      Zero-JS HTML
                    </button>
                    <button type="button" className="tab-btn" data-active={snippetTab === "verify"} onClick={() => setSnippetTab("verify")}>
                      Backend JWKS
                    </button>
                  </div>

                  <CodeBlock code={embedSnippets[snippetTab]} />

                  <div style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--border)" }}>
                    <h3 style={{ margin: "0 0 10px", fontSize: 14.5, fontWeight: 700 }}>Project API Credentials</h3>
                    <div className="field">
                      <label>JWKS Endpoint (RS256 Public Key)</label>
                      <input
                        className="input mono"
                        style={{ fontSize: 12.5 }}
                        readOnly
                        value={`${appOrigin}/api/v1/projects/${activeProject.publishableKey}/.well-known/jwks.json`}
                      />
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>Server Secret Key</div>
                        <code className="mono" style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                          {activeProject.secretKeyPrefix}
                        </code>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={saving}
                        onClick={() =>
                          handleSaveProject({ rotateSecretKey: true }, "Rotated secret key. Save the new key above!")
                        }
                      >
                        <KeyRound size={14} /> Rotate Secret Key
                      </button>
                    </div>
                  </div>
                </div>

                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>Live Project Widget Tester</h2>
                  <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--ink-muted)" }}>
                    ทดสอบสมัครสมาชิกหรือล็อกอินจริงในโปรเจกต์ <strong>{activeProject.name}</strong> แล้วดูรายชื่อขึ้นในแท็บ Users ทันที
                  </p>
                  <div style={{ background: activeProject.themeConfig.surfaceMode === "dark" ? "#0b0f14" : "#f4f6f5", borderRadius: 14, padding: 18 }}>
                    <LeafAuthWidgetPreview
                      key={activeProject.id}
                      projectKey={activeProject.publishableKey}
                      onSessionChange={() => loadProjectDetail(activeProject.id)}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "users" ? (
              <div className="card">
                <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ position: "relative", width: "100%", maxWidth: 340 }}>
                    <Search size={15} style={{ position: "absolute", left: 12, top: 12, color: "var(--ink-muted)" }} />
                    <input
                      className="input"
                      style={{ paddingLeft: 36 }}
                      placeholder="Search users by email..."
                      value={userSearch}
                      onChange={(e) => handleSearchUsers(e.target.value)}
                    />
                  </div>
                  <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>
                    Showing {users.length} user{users.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Email Status</th>
                        <th>Account</th>
                        <th>Last Sign In</th>
                        <th style={{ textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ textAlign: "center", padding: 36, color: "var(--ink-muted)" }}>
                            No end-users registered in this project yet. Try signing up in the Quickstart Live Tester!
                          </td>
                        </tr>
                      ) : (
                        users.map((u) => (
                          <tr key={u.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{u.displayName || u.email.split("@")[0]}</div>
                              <div className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>{u.email}</div>
                            </td>
                            <td>
                              {u.emailVerified ? (
                                <span className="badge badge-green">Verified</span>
                              ) : (
                                <span className="badge badge-amber">Unverified</span>
                              )}
                            </td>
                            <td>
                              <span className={`badge ${u.status === "active" ? "badge-green" : "badge-red"}`}>
                                {u.status}
                              </span>
                            </td>
                            <td style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                              {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleString() : "—"}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div style={{ display: "inline-flex", gap: 6 }}>
                                {!u.emailVerified ? (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleUserAction(u.id, { emailVerified: true }, `Verified ${u.email}`)}
                                  >
                                    Verify
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    handleUserAction(
                                      u.id,
                                      { status: u.status === "banned" ? "active" : "banned" },
                                      u.status === "banned" ? `Unbanned ${u.email}` : `Banned ${u.email}`,
                                    )
                                  }
                                >
                                  {u.status === "banned" ? "Unban" : "Ban"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleDeleteUser(u.id, u.email)}
                                  title="Delete user"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {tab === "security" && authDraft ? (
              <div style={{ display: "grid", gap: 20 }}>
                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 700 }}>Authentication Methods</h2>
                  <Switch
                    checked={authDraft.enableEmailPassword}
                    onChange={(v) => setAuthDraft({ ...authDraft, enableEmailPassword: v })}
                    label="Email & Password"
                    hint="Standard sign-in and sign-up hashed with scrypt"
                  />
                  <Switch
                    checked={authDraft.allowSignUp}
                    onChange={(v) => setAuthDraft({ ...authDraft, allowSignUp: v })}
                    label="Allow Public Sign-Up"
                    hint="Disable to make your project invite-only"
                  />
                  <Switch
                    checked={authDraft.enableOtp}
                    onChange={(v) => setAuthDraft({ ...authDraft, enableOtp: v })}
                    label="6-Digit Magic Code (Passwordless OTP)"
                    hint="Users sign in with a one-time 6-digit email code"
                  />
                  <Switch
                    checked={authDraft.enableEmailVerification}
                    onChange={(v) => setAuthDraft({ ...authDraft, enableEmailVerification: v })}
                    label="Email Verification"
                    hint="Send 6-digit email verification code on new sign-ups"
                  />
                  <Switch
                    checked={authDraft.enablePasswordReset}
                    onChange={(v) => setAuthDraft({ ...authDraft, enablePasswordReset: v })}
                    label="Forgot Password / Reset Flow"
                    hint="Allow users to reset forgotten passwords and revoke old sessions"
                  />
                  <Switch
                    checked={authDraft.sandboxEmailPreview}
                    onChange={(v) => setAuthDraft({ ...authDraft, sandboxEmailPreview: v })}
                    label="Sandbox Email Code Preview"
                    hint="Show generated OTP codes inside the widget when no Resend API key is configured (turn off for strict production)"
                  />
                </div>

                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>Allowed Origins (CORS Whitelist)</h2>
                  <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--ink-muted)" }}>
                    จำกัดโดเมนที่สามารถเรียกใช้ <code className="mono">{activeProject.publishableKey}</code> ได้ รองรับ wildcard เช่น{" "}
                    <code className="mono">https://*.yourdomain.com</code> (เว้นว่างหรือใส่ <code className="mono">*</code> เพื่อเปิดทุกโดเมน)
                  </p>

                  <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                    <input
                      className="input"
                      placeholder="https://myapp.com"
                      value={originInput}
                      onChange={(e) => setOriginInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && originInput.trim()) {
                          e.preventDefault();
                          if (!originsDraft.includes(originInput.trim())) {
                            setOriginsDraft([...originsDraft, originInput.trim()]);
                          }
                          setOriginInput("");
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        if (originInput.trim() && !originsDraft.includes(originInput.trim())) {
                          setOriginsDraft([...originsDraft, originInput.trim()]);
                        }
                        setOriginInput("");
                      }}
                    >
                      Add Origin
                    </button>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {originsDraft.map((o) => (
                      <span key={o} className="badge badge-gray" style={{ padding: "5px 10px" }}>
                        <code className="mono" style={{ fontSize: 12 }}>{o}</code>
                        <button
                          type="button"
                          style={{ border: 0, background: "none", cursor: "pointer", padding: 0, display: "inline-flex" }}
                          onClick={() => setOriginsDraft(originsDraft.filter((x) => x !== o))}
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>Social OAuth Providers (Google &amp; GitHub)</h2>
                  <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--ink-muted)" }}>
                    Client Secrets ถูกเข้ารหัสแบบ AES-256-GCM ก่อนเก็บลง PostgreSQL
                  </p>

                  <div style={{ display: "grid", gap: 18 }}>
                    <div style={{ padding: 16, border: "1px solid var(--border)", borderRadius: 12 }}>
                      <Switch
                        checked={authDraft.enableGoogle}
                        onChange={(v) => setAuthDraft({ ...authDraft, enableGoogle: v })}
                        label="Google OAuth 2.0"
                        hint={`Callback URL: ${appOrigin}/api/v1/auth/oauth/google/callback`}
                      />
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>Google Client ID</label>
                          <input
                            className="input"
                            placeholder="xxx.apps.googleusercontent.com"
                            value={authDraft.googleClientId || ""}
                            onChange={(e) => setAuthDraft({ ...authDraft, googleClientId: e.target.value })}
                          />
                        </div>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>
                            Google Client Secret{" "}
                            {activeProject.secretsStatus.hasGoogleSecret ? (
                              <span className="badge badge-green" style={{ marginLeft: 6 }}>Saved</span>
                            ) : null}
                          </label>
                          <input
                            className="input"
                            type="password"
                            placeholder={activeProject.secretsStatus.hasGoogleSecret ? "Leave blank to keep existing" : "GOCSPX-..."}
                            value={googleSecretInput}
                            onChange={(e) => setGoogleSecretInput(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ padding: 16, border: "1px solid var(--border)", borderRadius: 12 }}>
                      <Switch
                        checked={authDraft.enableGithub}
                        onChange={(v) => setAuthDraft({ ...authDraft, enableGithub: v })}
                        label="GitHub OAuth"
                        hint={`Callback URL: ${appOrigin}/api/v1/auth/oauth/github/callback`}
                      />
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>GitHub Client ID</label>
                          <input
                            className="input"
                            placeholder="Ov23li..."
                            value={authDraft.githubClientId || ""}
                            onChange={(e) => setAuthDraft({ ...authDraft, githubClientId: e.target.value })}
                          />
                        </div>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>
                            GitHub Client Secret{" "}
                            {activeProject.secretsStatus.hasGithubSecret ? (
                              <span className="badge badge-green" style={{ marginLeft: 6 }}>Saved</span>
                            ) : null}
                          </label>
                          <input
                            className="input"
                            type="password"
                            placeholder={activeProject.secretsStatus.hasGithubSecret ? "Leave blank to keep existing" : "gho_..."}
                            value={githubSecretInput}
                            onChange={(e) => setGithubSecretInput(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div style={{ padding: 16, border: "1px solid var(--border)", borderRadius: 12 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Transactional Email (Resend)</div>
                      <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--ink-muted)" }}>
                        Optional: ส่งอีเมล OTP / Verify Email / Reset Password จริงผ่าน Resend API
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>From Email</label>
                          <input
                            className="input"
                            placeholder="Auth <auth@yourdomain.com>"
                            value={resendFromInput}
                            onChange={(e) => setResendFromInput(e.target.value)}
                          />
                        </div>
                        <div className="field" style={{ marginBottom: 0 }}>
                          <label>
                            Resend API Key{" "}
                            {activeProject.secretsStatus.hasResendApiKey ? (
                              <span className="badge badge-green" style={{ marginLeft: 6 }}>Saved</span>
                            ) : null}
                          </label>
                          <input
                            className="input"
                            type="password"
                            placeholder={activeProject.secretsStatus.hasResendApiKey ? "Leave blank to keep existing" : "re_..."}
                            value={resendKeyInput}
                            onChange={(e) => setResendKeyInput(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-danger" onClick={handleDeleteProject}>
                    <Trash2 size={15} /> Delete Project
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={saving}
                    onClick={() =>
                      handleSaveProject(
                        {
                          allowedOrigins: originsDraft,
                          authConfig: authDraft,
                          googleClientSecret: googleSecretInput || undefined,
                          githubClientSecret: githubSecretInput || undefined,
                          resendApiKey: resendKeyInput || undefined,
                          resendFromEmail: resendFromInput,
                        },
                        "Saved providers & security configuration",
                      )
                    }
                  >
                    {saving ? "Saving..." : "Save Security Settings"}
                  </button>
                </div>
              </div>
            ) : null}

            {tab === "theme" && themeDraft ? (
              <div className="two-col">
                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 14px", fontSize: 17, fontWeight: 700 }}>Widget Appearance</h2>

                  <div className="field">
                    <label>Brand Name</label>
                    <input
                      className="input"
                      value={themeDraft.brandName}
                      onChange={(e) => setThemeDraft({ ...themeDraft, brandName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Tagline</label>
                    <input
                      className="input"
                      value={themeDraft.tagline}
                      onChange={(e) => setThemeDraft({ ...themeDraft, tagline: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Logo Image URL (optional)</label>
                    <input
                      className="input"
                      placeholder="https://yourdomain.com/logo.png"
                      value={themeDraft.logoUrl}
                      onChange={(e) => setThemeDraft({ ...themeDraft, logoUrl: e.target.value })}
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="field">
                      <label>Accent Color</label>
                      <div style={{ display: "flex", gap: 8 }}>
                        <input
                          type="color"
                          value={themeDraft.accentColor}
                          onChange={(e) => setThemeDraft({ ...themeDraft, accentColor: e.target.value })}
                          style={{ width: 44, height: 40, border: "1px solid var(--border-strong)", borderRadius: 8, padding: 2, background: "#fff", cursor: "pointer" }}
                        />
                        <input
                          className="input mono"
                          value={themeDraft.accentColor}
                          onChange={(e) => setThemeDraft({ ...themeDraft, accentColor: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="field">
                      <label>Surface Mode</label>
                      <select
                        className="select"
                        value={themeDraft.surfaceMode}
                        onChange={(e) =>
                          setThemeDraft({ ...themeDraft, surfaceMode: e.target.value as "light" | "dark" })
                        }
                      >
                        <option value="light">Light</option>
                        <option value="dark">Dark</option>
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label>Corner Radius ({themeDraft.borderRadius}px)</label>
                    <input
                      type="range"
                      min={4}
                      max={24}
                      value={themeDraft.borderRadius}
                      onChange={(e) => setThemeDraft({ ...themeDraft, borderRadius: Number(e.target.value) })}
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="field">
                      <label>Sign In Button Label</label>
                      <input
                        className="input"
                        value={themeDraft.buttonTextSignIn}
                        onChange={(e) => setThemeDraft({ ...themeDraft, buttonTextSignIn: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Sign Up Button Label</label>
                      <input
                        className="input"
                        value={themeDraft.buttonTextSignUp}
                        onChange={(e) => setThemeDraft({ ...themeDraft, buttonTextSignUp: e.target.value })}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={saving}
                    onClick={() => handleSaveProject({ themeConfig: themeDraft }, "Published theme to live SDK")}
                  >
                    {saving ? "Publishing..." : "Publish Theme Changes"}
                  </button>
                </div>

                <div className="card card-pad">
                  <h2 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 700 }}>Live Shadow DOM Preview</h2>
                  <div
                    style={{
                      background: themeDraft.surfaceMode === "dark" ? "#0b0f14" : "#f4f6f5",
                      borderRadius: 14,
                      padding: 20,
                      transition: "background 0.2s",
                    }}
                  >
                    <LeafAuthWidgetPreview
                      key={`theme-${activeProject.id}`}
                      projectKey={activeProject.publishableKey}
                      themeOverride={themeDraft}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "logs" ? (
              <div className="card">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Status</th>
                        <th>Details</th>
                        <th>IP Address</th>
                        <th>Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} style={{ textAlign: "center", padding: 36, color: "var(--ink-muted)" }}>
                            No audit events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td>
                              <code className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{log.event}</code>
                            </td>
                            <td>
                              <span className={`badge ${log.status === "success" ? "badge-green" : "badge-red"}`}>
                                {log.status}
                              </span>
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                              {JSON.stringify(log.details)}
                            </td>
                            <td className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                              {log.ip_address || "—"}
                            </td>
                            <td style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                              {new Date(log.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
