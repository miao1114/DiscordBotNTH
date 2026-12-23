import {
  ActionRowBuilder,
  APIEmbedField,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import { createLayoutByTowerCount } from "../../../shared/divisionConfig";
import { computeScrimShortage } from "../../../shared/scrimRecruitment";
import {
  DISPLAY_SECT_ORDER,
  DPS_SECT_ORDER,
  GUEST_SLOT_ORDER,
  GuestSlotKey,
  SECTS,
  SectCode,
  SUPPORT_TANK_SECTS,
  TEAM_RULES,
  getSectEmoji,
  getSlotComponentEmoji,
  getSlotEmoji,
  getSlotLabel,
} from "../config/sects";
import {
  EventRecord,
  EventSignup,
  GuestRecruitment,
  GuestRecruitmentClaim,
  GuestRecruitmentSlot,
} from "../types/db";
import { toDiscordTimestamp } from "./datetime";

export const EMBED_COLORS = {
  SCRIM_OPEN: 0xf59e0b, // Vàng hổ phách
  BANG_CHIEN_OPEN: 0xe11d48, // Đỏ son
  GUEST_OPEN: 0x06b6d4, // Xanh Cyan
  GUEST_FULL: 0x10b981, // Xanh lá
  LOCKED: 0x475569, // Xám than
  PROFILE: 0x5865f2, // Blurple
} as const;

export function sanitizeDisplayName(name: string): string {
  return name.replace(/[\r\n]+/g, " ").replace(/[`*_~|>]/g, "").trim() || "Vô danh";
}

export function formatSignupName(signup: EventSignup, includeNote = false): string {
  const safeName = sanitizeDisplayName(signup.ingame_name);
  const guestTag = signup.is_guest ? " `[Scrim]`" : "";
  const notePart =
    includeNote && signup.note && signup.note.trim().length > 0
      ? ` _(${sanitizeDisplayName(signup.note)})_`
      : "";
  return `${safeName}${guestTag}${notePart}`;
}

/**
 * Tách 1 chuỗi danh sách dài (phân cách bởi ` · `) thành nhiều chunk <= maxChars
 * để không bao giờ vượt giới hạn 1024 ký tự/Field của Discord.
 */
function splitJoinedNames(
  headerLine: string,
  joinedNames: string,
  maxChars = 980,
  separator = " · "
): string[] {
  const singleBlock = `${headerLine}\n${joinedNames}`;
  if (singleBlock.length <= maxChars) return [singleBlock];

  const maxNamesFirst = maxChars - headerLine.length - 1;
  const parts = joinedNames.split(separator);
  const blocks: string[] = [];
  let current = "";
  let isFirst = true;

  for (const part of parts) {
    const limit = isFirst ? Math.max(120, maxNamesFirst) : maxChars;
    const candidate = current ? `${current}${separator}${part}` : part;
    if (candidate.length > limit) {
      if (current) {
        blocks.push(isFirst ? `${headerLine}\n${current}` : current);
        isFirst = false;
      }
      current = part.length > maxChars ? part.slice(0, maxChars - 3) + "..." : part;
    } else {
      current = candidate;
    }
  }

  if (current) {
    blocks.push(isFirst ? `${headerLine}\n${current}` : current);
  }
  return blocks;
}

/**
 * Đẩy các block môn phái vào Fields, giữ nguyên cụm tiêu đề + danh sách tên cùng nhau,
 * tự tách sang Field phụ `(1/2)`, `(2/2)` nếu vượt 980 ký tự.
 */
function pushChunkedBlocks(
  target: APIEmbedField[],
  baseName: string,
  blocks: string[],
  maxFieldChars = 980
): void {
  const buckets: string[] = [];
  let current = "";

  for (const block of blocks) {
    if (block.length > maxFieldChars) {
      if (current) {
        buckets.push(current);
        current = "";
      }
      const nlIdx = block.indexOf("\n");
      if (nlIdx > 0) {
        const header = block.slice(0, nlIdx);
        const body = block.slice(nlIdx + 1);
        for (const sub of splitJoinedNames(header, body, maxFieldChars)) {
          buckets.push(sub);
        }
      } else {
        buckets.push(block.slice(0, maxFieldChars - 3) + "...");
      }
      continue;
    }

    const candidate = current ? `${current}\n${block}` : block;
    if (candidate.length > maxFieldChars) {
      if (current) buckets.push(current);
      current = block;
    } else {
      current = candidate;
    }
  }
  if (current) buckets.push(current);

  buckets.forEach((value, idx) => {
    const name =
      buckets.length === 1
        ? baseName
        : baseName === "\u200B"
          ? "\u200B"
          : `${baseName} (${idx + 1}/${buckets.length})`;
    target.push({ name, value, inline: false });
  });
}

function groupJoinBySect(signups: EventSignup[]): Record<SectCode, EventSignup[]> {
  const map: Record<SectCode, EventSignup[]> = {
    TO_VAN: [],
    THIET_Y: [],
    CUU_LINH: [],
    THAN_TUONG: [],
    HUYET_HA: [],
    TOAI_MONG: [],
    LONG_NGAM: [],
    HUYEN_CO: [],
  };

  for (const s of signups) {
    if (s.status === "JOIN" && map[s.sect_code]) {
      map[s.sect_code].push(s);
    }
  }

  return map;
}

function buildSectBlock(sectCode: SectCode, list: EventSignup[]): string {
  const emoji = getSectEmoji(sectCode);
  const name = SECTS[sectCode].name;
  if (list.length === 0) {
    return `${emoji} **${name} (0):** *Trống*`;
  }
  const names = list.map((s) => formatSignupName(s)).join(" · ");
  return `${emoji} **${name} (${list.length})**\n${names}`;
}

export function buildEventSignupEmbed(event: EventRecord, signups: EventSignup[]): EmbedBuilder {
  const isOpen = event.status === "OPEN";
  const isBangChien = event.event_type === "BANG_CHIEN";
  const maxParticipants = event.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;

  const joins = signups.filter((s) => s.status === "JOIN");
  const declines = signups.filter((s) => s.status === "DECLINE");
  const bySect = groupJoinBySect(joins);

  const typePrefix = isBangChien ? "🏯 BANG CHIẾN" : "⚔️ SCRIM";
  const statusPrefix = isOpen ? "" : "[ĐÃ CHỐT SỔ] ";
  const statusBadge = isOpen ? "🟢 Đang mở" : "🔒 Đã chốt sổ";

  const color = !isOpen
    ? EMBED_COLORS.LOCKED
    : isBangChien
      ? EMBED_COLORS.BANG_CHIEN_OPEN
      : EMBED_COLORS.SCRIM_OPEN;

  const descriptionLines = [
    `• Trạng thái: ${statusBadge} • **${joins.length}/${maxParticipants}**`,
    `• Giờ đánh: ${toDiscordTimestamp(event.start_time, "f")} (${toDiscordTimestamp(event.start_time, "R")})`,
  ];

  const fields: APIEmbedField[] = [];

  // Nhóm 1: Hỗ trợ / Chống chịu (KHÔNG có (n) ở tiêu đề nhóm)
  const supportBlocks = SUPPORT_TANK_SECTS.map((code) => buildSectBlock(code, bySect[code]));
  pushChunkedBlocks(fields, "🌸 HỖ TRỢ & CHỐNG CHỊU", supportBlocks);

  // Nhóm 2: DPS Chủ lực & Sát thủ (KHÔNG có (n) ở tiêu đề nhóm)
  const dpsBlocks = DPS_SECT_ORDER.map((code) => buildSectBlock(code, bySect[code]));
  pushChunkedBlocks(fields, "⚔️ DPS CHỦ LỰC & SÁT THỦ", dpsBlocks);

  // Vắng mặt: CHỈ hiện khi > 0 (bỏ hẳn mục & chú thích Dự bị trên bảng công khai)
  const extraLines: string[] = [];
  if (declines.length > 0) {
    const declineNames = declines.map((d) => sanitizeDisplayName(d.ingame_name)).join(" · ");
    extraLines.push(`❌ **Vắng (${declines.length}):** ${declineNames}`);
  }

  if (extraLines.length > 0) {
    const extraBlocks: string[] = [];
    for (const line of extraLines) {
      if (line.length <= 980) {
        extraBlocks.push(line);
      } else {
        const colonIdx = line.indexOf(":** ");
        if (colonIdx > 0) {
          const prefix = line.slice(0, colonIdx + 3);
          const body = line.slice(colonIdx + 4);
          for (const sub of splitJoinedNames(prefix, body, 980)) {
            extraBlocks.push(sub.replace("\n", " "));
          }
        } else {
          extraBlocks.push(line.slice(0, 977) + "...");
        }
      }
    }
    pushChunkedBlocks(fields, "\u200B", extraBlocks);
  }

  return new EmbedBuilder()
    .setTitle(`${statusPrefix}${typePrefix}: ${event.title}`.slice(0, 256))
    .setDescription(descriptionLines.join("\n").slice(0, 4096))
    .setColor(color)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: `Mã trận: ${event.id.slice(0, 8)} • Cập nhật` })
    .setTimestamp();
}

export function buildEventSignupComponents(
  eventId: string,
  isLocked: boolean
): ActionRowBuilder<ButtonBuilder>[] {
  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`ev_join:${eventId}`)
      .setLabel("Tham gia")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success)
      .setDisabled(isLocked),
    new ButtonBuilder()
      .setCustomId(`ev_decline:${eventId}`)
      .setLabel("Vắng mặt")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(isLocked),
    new ButtonBuilder()
      .setCustomId(`ev_sect:${eventId}`)
      .setLabel("Đổi phái trận này")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(isLocked)
  );

  return [row1];
}

export function buildGuestRecruitmentEmbed(
  recruitment: GuestRecruitment,
  event: EventRecord,
  slots: GuestRecruitmentSlot[],
  claims: GuestRecruitmentClaim[]
): EmbedBuilder {
  const activeSlots = slots
    .filter((s) => s.max_slots > 0)
    .sort((a, b) => GUEST_SLOT_ORDER.indexOf(a.slot_key) - GUEST_SLOT_ORDER.indexOf(b.slot_key));

  const totalMax = activeSlots.reduce((sum, s) => sum + s.max_slots, 0);
  const totalFilled = activeSlots.reduce((sum, s) => sum + Math.min(s.filled_slots, s.max_slots), 0);
  const remaining = Math.max(0, totalMax - totalFilled);

  const isClosed =
    recruitment.status !== "OPEN" ||
    event.status === "PUBLISHED" ||
    event.status === "ARCHIVED";
  const isFull = remaining === 0 && totalMax > 0;

  const color = isClosed
    ? EMBED_COLORS.LOCKED
    : isFull
      ? EMBED_COLORS.GUEST_FULL
      : EMBED_COLORS.GUEST_OPEN;

  const titlePrefix = isClosed ? "🔒 [ĐÃ ĐÓNG] TUYỂN SCRIM" : "📣 TUYỂN SCRIM";

  const claimsBySlot = new Map<GuestSlotKey, GuestRecruitmentClaim[]>();
  for (const c of claims) {
    const arr = claimsBySlot.get(c.slot_key) ?? [];
    arr.push(c);
    claimsBySlot.set(c.slot_key, arr);
  }

  const slotBlocks: string[] = [];
  for (const slot of activeSlots) {
    const slotClaims = claimsBySlot.get(slot.slot_key) ?? [];
    const emoji = getSlotEmoji(slot.slot_key);
    const label = getSlotLabel(slot.slot_key);
    const header = `${emoji} **${label} (${slot.filled_slots}/${slot.max_slots})**`;

    const body =
      slotClaims.length > 0
        ? slotClaims
            .map((c) => {
              const sectBadge = slot.slot_key === "ANY_DPS" ? `${getSectEmoji(c.sect_code)} ` : "";
              return `${sectBadge}${sanitizeDisplayName(c.ingame_name)}`;
            })
            .join(" · ")
        : "*Trống*";

    slotBlocks.push(`${header}\n${body}`);
  }

  const fields: APIEmbedField[] = [];
  pushChunkedBlocks(fields, "\u200B", slotBlocks);

  return new EmbedBuilder()
    .setTitle(`${titlePrefix} — ${event.title}`.slice(0, 256))
    .setDescription(
      `• Giờ đánh: ${toDiscordTimestamp(event.start_time, "f")} (${toDiscordTimestamp(
        event.start_time,
        "R"
      )})`
    )
    .setColor(color)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: `Mã tuyển Scrim: ${recruitment.id.slice(0, 8)} • Cập nhật` })
    .setTimestamp();
}

export function buildGuestRecruitmentComponents(
  recruitmentId: string,
  slots: GuestRecruitmentSlot[],
  isClosed: boolean
): ActionRowBuilder<ButtonBuilder>[] {
  const activeSlots = slots
    .filter((s) => s.max_slots > 0)
    .sort((a, b) => GUEST_SLOT_ORDER.indexOf(a.slot_key) - GUEST_SLOT_ORDER.indexOf(b.slot_key));

  const buttons: ButtonBuilder[] = activeSlots.map((slot) => {
    const isSlotFull = slot.filled_slots >= slot.max_slots;
    const label = `${getSlotLabel(slot.slot_key)} (${slot.filled_slots}/${slot.max_slots})`;

    return new ButtonBuilder()
      .setCustomId(`guest_claim:${recruitmentId}:${slot.slot_key}`)
      .setLabel(label.slice(0, 80))
      .setEmoji(getSlotComponentEmoji(slot.slot_key))
      .setStyle(isSlotFull || isClosed ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(isSlotFull || isClosed);
  });

  buttons.push(
    new ButtonBuilder()
      .setCustomId(`guest_release:${recruitmentId}`)
      .setLabel("Hủy")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(isClosed)
  );

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + 5)));
  }

  return rows.slice(0, 5);
}

export function buildProfilePinEmbed(): EmbedBuilder {
  const sectSummary = DISPLAY_SECT_ORDER.map(
    (code) => `${getSectEmoji(code)} **${SECTS[code].name}**`
  ).join("  •  ");

  return new EmbedBuilder()
    .setTitle("🪪 HỒ SƠ THÀNH VIÊN BANG CHIẾN & SCRIM")
    .setDescription(
      [
        "Bấm nút bên dưới để **Đăng ký mới** hoặc **Cập nhật Tên In-game & Môn phái** của bạn.",
        "",
        "• Hồ sơ chỉ cần lưu **1 lần** — khi bấm báo danh Bang Chiến / Scrim sẽ tự động nhận đúng tên và phái của bạn.",
        "• Nếu bạn đổi phái tạm thời cho 1 trận riêng lẻ, hãy dùng nút **Đổi phái trận này** trên bảng báo danh (không làm mất phái gốc).",
        "",
        `**8 Môn phái hỗ trợ:**\n${sectSummary}`,
      ].join("\n")
    )
    .setColor(EMBED_COLORS.PROFILE)
    .setFooter({ text: "Bạn cũng có thể dùng lệnh /hoso bất cứ lúc nào" });
}

export function buildProfilePinComponents(): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("profile_open_btn")
        .setLabel("Đăng ký / Cập nhật Hồ sơ")
        .setEmoji("📝")
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

export function buildLeaderLockSummaryEmbed(
  event: EventRecord,
  signups: EventSignup[],
  reason = "Đã đến giờ chốt sổ",
  webDashboardUrl?: string,
  hasGuestChannel = false
): EmbedBuilder {
  const maxParticipants = event.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;
  const joins = signups.filter((s) => s.status === "JOIN");
  const reserves = signups.filter((s) => s.status === "RESERVE");
  const declines = signups.filter((s) => s.status === "DECLINE");
  const guests = joins.filter((s) => s.is_guest);
  const bySect = groupJoinBySect(joins);
  const overflowCount = Math.max(0, joins.length - maxParticipants);

  const sectBreakdown = DISPLAY_SECT_ORDER.map(
    (code) => `${getSectEmoji(code)} **${SECTS[code].name}:** ${bySect[code].length}`
  ).join("\n");

  const fields: APIEmbedField[] = [
    {
      name: `📊 Quân số tham gia theo phái (${joins.length}/${maxParticipants})`,
      value: sectBreakdown,
      inline: false,
    },
  ];

  if (guests.length > 0) {
    const guestLines = guests.map(
      (g) => `• ${getSectEmoji(g.sect_code)} ${sanitizeDisplayName(g.ingame_name)} \`[Scrim]\``
    );
    pushChunkedBlocks(fields, `🤝 Slot tuyển Scrim (${guests.length})`, guestLines);
  }

  if (reserves.length > 0) {
    const reserveLines = reserves.map(
      (r) => `• ${getSectEmoji(r.sect_code)} ${formatSignupName(r, true)}`
    );
    pushChunkedBlocks(fields, `⏳ Danh sách Dự bị cũ (${reserves.length})`, reserveLines);
  }

  const cleanWebBase = webDashboardUrl ? webDashboardUrl.trim().replace(/\/+$/, "") : "";
  const descriptionLines = [
    `• Lý do: ${reason}`,
    `• Giờ đánh: ${toDiscordTimestamp(event.start_time, "f")} (${toDiscordTimestamp(event.start_time, "R")})`,
    `• Tổng kết: ✅ **${joins.length}/${maxParticipants}** Tham gia (trong đó **${guests.length}** \`[Scrim]\`)  |  ❌ **${declines.length}** Vắng`,
  ];

  if (overflowCount > 0) {
    descriptionLines.push(
      `• Dư **${overflowCount}** người so với định mức **${maxParticipants}** — Web Dashboard sẽ tự tách suất chính & cột Dự bị.`
    );
  }

  if (cleanWebBase) {
    descriptionLines.push(`• 👉 [Mở Web Dashboard xếp đội hình](${cleanWebBase}/events/${event.id})`);
  }

  if (event.event_type === "SCRIM") {
    const shortage = computeScrimShortage(createLayoutByTowerCount(2, 10), joins);
    if (shortage.totalMissing > 0 || shortage.hasCoreSectShortage) {
      const actionHint = hasGuestChannel
        ? `Vào Web bấm **Mở bảng Tuyển Scrim** hoặc dùng \`${shortage.suggestedCommand}\`.`
        : `Chưa cài \`kenh_tuyen_scrim\` — hãy chạy \`/setup-bang kenh_tuyen_scrim:...\` rồi bấm **Mở bảng Tuyển Scrim** trên Web.`;
      fields.push({
        name: `⚠️ Scrim chưa đủ 10 team (${shortage.currentPlayers}/${shortage.requiredPlayers})`,
        value: [...shortage.summaryLines, `• 👉 ${actionHint}`].join("\n").slice(0, 1024),
        inline: false,
      });
    }
  }

  return new EmbedBuilder()
    .setTitle(`🔒 TỔNG KẾT CHỐT SỔ: ${event.title}`.slice(0, 256))
    .setDescription(descriptionLines.join("\n"))
    .setColor(EMBED_COLORS.LOCKED)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: `Mã trận: ${event.id.slice(0, 8)} • Cập nhật` })
    .setTimestamp();
}
