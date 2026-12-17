export interface ThemeConfig {
  brandName: string;
  tagline: string;
  logoUrl: string;
  accentColor: string;
  surfaceMode: "light" | "dark";
  borderRadius: number;
  buttonTextSignIn: string;
  buttonTextSignUp: string;
}

export interface AuthConfig {
  enableEmailPassword: boolean;
  enableOtp: boolean;
  enableEmailVerification: boolean;
  enablePasswordReset: boolean;
  enableGoogle: boolean;
  enableGithub: boolean;
  allowSignUp: boolean;
  sandboxEmailPreview: boolean;
  accessTokenTtlSec: number;
  refreshTokenTtlSec: number;
  googleClientId?: string;
  githubClientId?: string;
}

export interface OAuthSecretsEnc {
  googleClientSecretEnc?: string;
  githubClientSecretEnc?: string;
  resendApiKeyEnc?: string;
  resendFromEmail?: string;
}

export interface Developer {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  plan: "free" | "pro" | "enterprise";
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  developer_id: string;
  name: string;
  slug: string;
  publishable_key: string;
  secret_key_hash: string;
  secret_key_prefix: string;
  allowed_origins: string[];
  jwks_kid: string;
  jwks_public_jwk: Record<string, unknown>;
  jwks_private_key_enc: string;
  theme_config: ThemeConfig;
  auth_config: AuthConfig;
  oauth_secrets_enc: OAuthSecretsEnc;
  created_at: string;
  updated_at: string;
}

export interface EndUser {
  id: string;
  project_id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  password_hash: string | null;
  email_verified: boolean;
  metadata: Record<string, unknown>;
  app_metadata: Record<string, unknown>;
  status: "active" | "banned" | "disabled";
  last_sign_in_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserIdentity {
  id: string;
  project_id: string;
  user_id: string;
  provider: "google" | "github";
  provider_user_id: string;
  provider_email: string | null;
  profile_data: Record<string, unknown>;
  created_at: string;
}

export interface UserSession {
  id: string;
  project_id: string;
  user_id: string;
  family_id: string;
  refresh_token_hash: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface VerificationToken {
  id: string;
  project_id: string;
  user_id: string | null;
  email: string;
  type: "otp_signin" | "email_verify" | "password_reset" | "oauth_state" | "oauth_exchange";
  token_hash: string;
  payload: Record<string, unknown>;
  attempts: number;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  project_id: string;
  user_id: string | null;
  event: string;
  status: "success" | "failure";
  ip_address: string | null;
  user_agent: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  brandName: "My App",
  tagline: "Sign in to continue",
  logoUrl: "",
  accentColor: "#0f766e",
  surfaceMode: "light",
  borderRadius: 12,
  buttonTextSignIn: "Sign in",
  buttonTextSignUp: "Create account",
};

export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  enableEmailPassword: true,
  enableOtp: true,
  enableEmailVerification: true,
  enablePasswordReset: true,
  enableGoogle: false,
  enableGithub: false,
  allowSignUp: true,
  sandboxEmailPreview: true,
  accessTokenTtlSec: 900, // 15 minutes
  refreshTokenTtlSec: 60 * 60 * 24 * 14, // 14 days
};
