import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  getBaseUrl,
  isSecureCookieContext,
  sanitizeNextPath,
} from "@/lib/session";

export async function GET(req: NextRequest) {
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const baseUrl = getBaseUrl(req.url);

  if (!clientId) {
    return NextResponse.redirect(
      `${baseUrl}/?auth_error=${encodeURIComponent("Thiếu DISCORD_CLIENT_ID trong web/.env.local.")}`
    );
  }

  const nextPath = sanitizeNextPath(req.nextUrl.searchParams.get("next"));
  const stateNonce = crypto.randomBytes(16).toString("hex");
  const statePayload = Buffer.from(
    JSON.stringify({ nonce: stateNonce, next: nextPath }),
    "utf8"
  ).toString("base64url");

  const redirectUri = `${baseUrl}/api/auth/callback/discord`;
  const authUrl = new URL("https://discord.com/api/oauth2/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "identify");
  authUrl.searchParams.set("state", statePayload);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, statePayload, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureCookieContext(baseUrl),
    maxAge: 600, // 10 phút
  });

  return response;
}
