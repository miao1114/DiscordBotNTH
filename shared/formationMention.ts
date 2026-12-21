export interface FormationAnnouncePayloadInput {
  eventTitle: string;
  bcRoleId?: string | null;
  startTime?: string | Date | null;
  extraText?: string | null;
}

export interface FormationAnnouncePayloadResult {
  content: string;
  allowedRoleIds: string[];
  allowedMentionsRest: {
    parse: [];
    roles: string[];
  };
  warning?: string;
}

const DISCORD_SNOWFLAKE_RE = /^\d{15,25}$/;

function toUnixSeconds(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

/**
 * Dựng nội dung và cấu hình `allowedMentions` chuẩn cho tin nhắn công bố ảnh đội hình.
 *
 * Quy tắc bắt buộc:
 * - CHỈ tag duy nhất Role bang chúng (`guilds.bc_role_id`) nếu đã cấu hình.
 * - Tuyệt đối không `@everyone`, `@here` hay tag danh sách cá nhân.
 */
export function buildFormationAnnouncePayload(
  input: FormationAnnouncePayloadInput
): FormationAnnouncePayloadResult {
  const cleanRoleId =
    typeof input.bcRoleId === "string" && DISCORD_SNOWFLAKE_RE.test(input.bcRoleId.trim())
      ? input.bcRoleId.trim()
      : null;

  const lines: string[] = [];
  if (cleanRoleId) {
    lines.push(`<@&${cleanRoleId}>`);
  }

  lines.push(`📣 **ĐỘI HÌNH CHÍNH THỨC: ${input.eventTitle}**`);

  const unix = toUnixSeconds(input.startTime);
  if (unix !== null) {
    lines.push(`• Giờ đánh: <t:${unix}:f> (<t:${unix}:R>)`);
  }

  if (input.extraText && input.extraText.trim().length > 0) {
    lines.push(input.extraText.trim());
  }

  const allowedRoleIds = cleanRoleId ? [cleanRoleId] : [];

  return {
    content: lines.join("\n"),
    allowedRoleIds,
    allowedMentionsRest: {
      parse: [],
      roles: allowedRoleIds,
    },
    warning: cleanRoleId
      ? undefined
      : "Chưa cấu hình `role_bang_chien` nên ảnh được đăng không kèm tag role. Hãy dùng `/setup-bang` để cài đặt.",
  };
}
