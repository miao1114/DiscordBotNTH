import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  createSessionToken,
  getBaseUrl,
  getSessionCookieOptions,
  sanitizeNextPath,
} from "@/lib/session";

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req.url);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  const failRedirect = (msg: string) => {
    const res = NextResponse.redirect(
      `${baseUrl}/?auth_error=${encodeURIComponent(msg)}`
    );
    res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    return res;
  };

  if (oauthError) {
    return failRedirect("Bạn đã hủy đăng nhập Discord.");
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return failRedirect("Phiên đăng nhập OAuth2 không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");
  }

  let nextPath = "/";
  try {
    const parsedState = JSON.parse(
      Buffer.from(state, "base64url").toString("utf8")
    ) as { next?: string };
    nextPath = sanitizeNextPath(parsedState.next);
  } catch {
    nextPath = "/";
  }

  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return failRedirect(
      "Thiếu DISCORD_CLIENT_ID hoặc DISCORD_CLIENT_SECRET trong web/.env.local."
    );
  }

  const redirectUri = `${baseUrl}/api/auth/callback/discord`;
  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody.toString(),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    return failRedirect(
      `Không thể trao đổi token với Discord (HTTP ${tokenRes.status}). Hãy kiểm tra Redirect URI và DISCORD_CLIENT_SECRET.`
    );
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    return failRedirect("Discord không trả về access_token hợp lệ.");
  }

  const userRes = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    cache: "no-store",
  });

  if (!userRes.ok) {
    return failRedirect("Không thể đọc thông tin tài khoản Discord.");
  }

  const discordUser = (await userRes.json()) as {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
  };

  let sessionToken: string;
  try {
    sessionToken = createSessionToken({
      discordId: discordUser.id,
      username: discordUser.username,
      globalName: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi tạo session";
    return failRedirect(msg);
  }

  const response = NextResponse.redirect(`${baseUrl}${nextPath}`);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  response.cookies.set(
    SESSION_COOKIE_NAME,
    sessionToken,
    getSessionCookieOptions(baseUrl)
  );
  return response;
}
