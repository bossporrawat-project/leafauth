export interface LeafAuthUser {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  metadata: Record<string, unknown>;
  appMetadata: Record<string, unknown>;
  status: "active" | "banned" | "disabled";
  lastSignInAt: string | null;
  createdAt: string;
}

export interface LeafAuthSession {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
  sessionId: string;
  user: LeafAuthUser;
  emailVerificationSent?: boolean;
  sandboxPreviewCode?: string;
}

export interface LeafAuthTheme {
  brandName?: string;
  tagline?: string;
  logoUrl?: string;
  accentColor?: string;
  surfaceMode?: "light" | "dark";
  borderRadius?: number;
  buttonTextSignIn?: string;
  buttonTextSignUp?: string;
}

export interface LeafAuthMountOptions {
  view?: "signin" | "signup" | "otp" | "reset";
  theme?: LeafAuthTheme;
  closeOnAuth?: boolean;
  onAuth?: (session: LeafAuthSession) => void;
  onSignOut?: () => void;
}

export interface LeafAuthMountHandle {
  unmount(): void;
  setView(view: "signin" | "signup" | "otp" | "reset"): void;
  setTheme(theme: LeafAuthTheme): void;
}

export interface LeafAuthClient {
  fetchConfig(force?: boolean): Promise<Record<string, unknown>>;
  getSession(): LeafAuthSession | null;
  getUser(): LeafAuthUser | null;
  getToken(): Promise<string | null>;
  refreshSession(): Promise<LeafAuthSession | null>;
  signUp(input: { email: string; password: string; displayName?: string; metadata?: Record<string, unknown> }): Promise<LeafAuthSession>;
  signIn(input: { email: string; password: string }): Promise<LeafAuthSession>;
  requestOtp(email: string): Promise<{ sent: boolean; sandboxPreviewCode?: string }>;
  verifyOtp(input: { email: string; code: string; displayName?: string }): Promise<LeafAuthSession>;
  requestEmailVerification(email: string): Promise<{ sent: boolean; sandboxPreviewCode?: string }>;
  confirmEmailVerification(input: { email: string; code: string }): Promise<{ verified: boolean; user: LeafAuthUser | null }>;
  requestPasswordReset(email: string): Promise<{ sent: boolean; sandboxPreviewCode?: string }>;
  confirmPasswordReset(input: { email: string; code: string; newPassword: string }): Promise<{ reset: boolean }>;
  updateProfile(patch: { displayName?: string; avatarUrl?: string; metadata?: Record<string, unknown> }): Promise<LeafAuthUser>;
  signInWithOAuth(provider: "google" | "github", opts?: { mode?: "popup" | "redirect"; redirectTo?: string }): Promise<LeafAuthSession | null>;
  signOut(opts?: { allDevices?: boolean }): Promise<void>;
  onAuthStateChange(cb: (state: { user: LeafAuthUser | null; accessToken: string | null; session: LeafAuthSession | null }) => void): () => void;
  mount(target: string | HTMLElement, opts?: LeafAuthMountOptions): LeafAuthMountHandle;
  openModal(opts?: LeafAuthMountOptions): LeafAuthMountHandle;
  closeModal(): void;
}

export interface LeafAuthGlobal {
  version: string;
  init(options: { projectKey: string; baseUrl?: string; theme?: LeafAuthTheme }): LeafAuthClient;
  autoMount(): void;
}

declare global {
  interface Window {
    LeafAuth: LeafAuthGlobal;
  }
}
