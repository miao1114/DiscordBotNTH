import dotenv from "dotenv";

dotenv.config();

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Thiếu biến môi trường bắt buộc: ${name}. Hãy kiểm tra file bot/.env`);
  }
  return val;
}

export const env = {
  DISCORD_TOKEN: requireEnv("DISCORD_TOKEN"),
  DISCORD_CLIENT_ID: requireEnv("DISCORD_CLIENT_ID"),
  DEV_GUILD_ID: process.env.DEV_GUILD_ID || "",
  SUPABASE_URL: requireEnv("SUPABASE_URL"),
  SUPABASE_SERVICE_ROLE_KEY: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  PORT: Number(process.env.PORT || 3001),
  TIMEZONE: process.env.TIMEZONE || "Asia/Ho_Chi_Minh",
  WEB_DASHBOARD_URL: (process.env.WEB_DASHBOARD_URL || "").trim().replace(/\/+$/, ""),
};
