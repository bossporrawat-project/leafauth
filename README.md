# LeafAuth — Drop-in Auth-as-a-Service

Firebase-style Authentication with Leaflet-style single-script embeddability.

## Quick Drop-in Usage (Leaflet-Style)

Paste one `<script>` tag into any HTML, React, Vue, or Next.js page:

```html
<script src="https://leafauth.vercel.app/v1/leafauth.js"></script>
<div id="auth-box"></div>

<script>
  const auth = LeafAuth.init({
    projectKey: "pk_live_your_project_key",
  });

  auth.mount("#auth-box", {
    onAuth: ({ user, accessToken }) => {
      console.log("Signed in:", user.email);
    },
  });
</script>
```

Or zero-JavaScript declarative HTML:

```html
<div data-leafauth-key="pk_live_your_project_key" data-leafauth-view="signin"></div>
<script src="https://leafauth.vercel.app/v1/leafauth.js"></script>
```

## Features

- **Multi-Tenant PostgreSQL (Supabase)** with `UNIQUE (project_id, email)`, foreign-key indexes, and deny-all RLS
- **Per-Project RS256 Keypairs & JWKS** (`/.well-known/jwks.json`) for stateless backend JWT verification
- **scrypt Password Hashing** + **Refresh Token Rotation & Family Reuse Detection**
- **6-Digit Magic Code (OTP)**, **Email Verification**, and **Forgot Password** (Resend API + Sandbox Preview mode)
- **Social OAuth 2.0 (Google & GitHub)** with per-project AES-256-GCM encrypted client secrets
- **Shadow DOM Drop-in SDK** (`/v1/leafauth.js`) with inline mount, modal popup, and live Theme Studio
- **Developer Console** (`/console`) for Projects, Users, Allowed Origins (CORS), OAuth Providers, Theme Studio, and Audit Logs
