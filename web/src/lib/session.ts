import crypto from "crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "nth_session";
export const OAUTH_STATE_COOKIE_NAME = "nth_oauth_state";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 ngày

export interface DiscordSessionUser {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "Thiếu hoặc cấu hình NEXTAUTH_SECRET chưa hợp lệ trong web/.env.local (tối thiểu 16 ký tự)."
    );
  }
  return secret;
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createSessionToken(
  user: Omit<DiscordSessionUser, "exp">
): string {
  const secret = getSessionSecret();
  const payload: DiscordSessionUser = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined): DiscordSessionUser | null {
  if (!token) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expectedSig = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as DiscordSessionUser;

    if (
      !parsed ||
      typeof parsed.discordId !== "string" ||
      typeof parsed.username !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionFromCookies(): Promise<DiscordSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function getBaseUrl(requestUrl?: string): string {
  const envUrl = process.env.NEXTAUTH_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  if (requestUrl) {
    try {
      const u = new URL(requestUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      // ignore
    }
  }
  return "http://localhost:3000";
}

export function isSecureCookieContext(baseUrl: string): boolean {
  return baseUrl.startsWith("https://") && process.env.NODE_ENV === "production";
}

export function getSessionCookieOptions(baseUrl: string) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isSecureCookieContext(baseUrl),
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  return trimmed;
}
