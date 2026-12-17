import crypto from "crypto";
import { exportJWK, exportPKCS8, generateKeyPair, importPKCS8, importJWK, jwtVerify, SignJWT } from "jose";
import type { EndUser, Project } from "./types";

const SCRYPT_KEYLEN = 64;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;

/**
 * Generates a time-ordered prefixed ID (e.g. usr_20261217194500123_a1b2c3d4e5f6)
 * to preserve B-tree index locality in PostgreSQL.
 */
export function newId(prefix: string): string {
  const now = new Date();
  const ts = now
    .toISOString()
    .replace(/[-:TZ.]/g, "")
    .slice(0, 17);
  const rand = crypto.randomBytes(6).toString("hex");
  return `${prefix}_${ts}_${rand}`;
}

export function generateApiKey(prefix: "pk_live_" | "sk_live_"): string {
  return `${prefix}${crypto.randomBytes(24).toString("base64url")}`;
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");

  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, { N, r, p }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getMasterKey(): Buffer {
  const hex = process.env.LEAFAUTH_MASTER_KEY;
  if (!hex || hex.length < 64) {
    throw new Error("LEAFAUTH_MASTER_KEY must be a 64-character hex string (32 bytes)");
  }
  return Buffer.from(hex.slice(0, 64), "hex");
}

export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted payload format");
  }
  const key = getMasterKey();
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export async function generateProjectKeyPair() {
  const kid = `kid_${crypto.randomBytes(8).toString("hex")}`;
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    modulusLength: 2048,
    extractable: true,
  });
  const publicJwk = await exportJWK(publicKey);
  const privatePem = await exportPKCS8(privateKey);

  return {
    kid,
    publicJwk: {
      ...publicJwk,
      kid,
      alg: "RS256",
      use: "sig",
    },
    privateKeyEnc: encryptSecret(privatePem),
  };
}

export async function signProjectAccessToken(
  project: Project,
  user: EndUser,
  sessionId: string,
  issuer: string,
): Promise<{ token: string; expiresIn: number }> {
  const privatePem = decryptSecret(project.jwks_private_key_enc);
  const privateKey = await importPKCS8(privatePem, "RS256");
  const ttl = Math.max(60, Math.min(86400, project.auth_config?.accessTokenTtlSec ?? 900));

  const token = await new SignJWT({
    email: user.email,
    email_verified: user.email_verified,
    name: user.display_name ?? undefined,
    picture: user.avatar_url ?? undefined,
    sid: sessionId,
    project_key: project.publishable_key,
    app_metadata: user.app_metadata ?? {},
    user_metadata: user.metadata ?? {},
  })
    .setProtectedHeader({ alg: "RS256", kid: project.jwks_kid, typ: "JWT" })
    .setIssuer(issuer)
    .setSubject(user.id)
    .setAudience(project.id)
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(privateKey);

  return { token, expiresIn: ttl };
}

export async function verifyProjectAccessToken(project: Project, token: string) {
  const publicKey = await importJWK(project.jwks_public_jwk as Record<string, string>, "RS256");
  const { payload } = await jwtVerify(token, publicKey, {
    audience: project.id,
  });
  return payload;
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `app-${crypto.randomBytes(3).toString("hex")}`;
}
