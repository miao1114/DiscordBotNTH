import { GUEST_SLOT_ORDER, GuestSlotKey, SECTS, SectCode } from "./constants";

export interface DiscordRecruitmentSlotRow {
  slot_key: GuestSlotKey;
  max_slots: number;
  filled_slots: number;
}

export interface DiscordRecruitmentClaimRow {
  slot_key: GuestSlotKey;
  ingame_name: string;
  sect_code: SectCode;
}

function getEnvSectEmoji(code: SectCode): string {
  const meta = SECTS[code];
  const fromEnv = typeof process !== "undefined" ? process.env?.[meta.envEmojiKey] : undefined;
  return fromEnv && fromEnv.trim().length > 0 ? fromEnv.trim() : meta.fallbackEmoji;
}

function getComponentEmojiObj(
  slotKey: GuestSlotKey
): { name: string; id?: string; animated?: boolean } {
  if (slotKey === "ANY_DPS") {
    return { name: "⚔️" };
  }
  const raw = getEnvSectEmoji(slotKey);
  const match = raw.match(/^<(a?):([a-zA-Z0-9_]+):(\d+)>$/);
  if (match) {
    return {
      animated: match[1] === "a",
      name: match[2],
      id: match[3],
    };
  }
  return { name: SECTS[slotKey].fallbackEmoji };
}

function getSlotLabel(slotKey: GuestSlotKey): string {
  return slotKey === "ANY_DPS" ? "DPS tự do" : SECTS[slotKey].name;
}

function getSlotTextEmoji(slotKey: GuestSlotKey): string {
  return slotKey === "ANY_DPS" ? "⚔️" : getEnvSectEmoji(slotKey);
}

function sanitizeName(name: string): string {
  return name.replace(/[\r\n]+/g, " ").replace(/[`*_~|>]/g, "").trim() || "Vô danh";
}

function toDiscordUnix(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Math.floor(Date.now() / 1000) : Math.floor(ms / 1000);
}

/**
 * Tạo payload REST Discord (embeds + components) khớp 100% customId của Bot:
 * - `guest_claim:${recruitmentId}:${slotKey}`
 * - `guest_release:${recruitmentId}`
 * Dùng cho Web API POST/PATCH bảng Tuyển Scrim để người ngoài bấm là Bot xử lý real-time.
 */
export function buildGuestRecruitmentDiscordRestPayload(params: {
  recruitmentId: string;
  eventTitle: string;
  startTimeIso: string;
  isClosed: boolean;
  slots: readonly DiscordRecruitmentSlotRow[];
  claims?: readonly DiscordRecruitmentClaimRow[];
}): {
  embeds: Array<Record<string, unknown>>;
  components: Array<Record<string, unknown>>;
} {
  const activeSlots = [...params.slots]
    .filter((s) => s.max_slots > 0)
    .sort((a, b) => GUEST_SLOT_ORDER.indexOf(a.slot_key) - GUEST_SLOT_ORDER.indexOf(b.slot_key));

  const totalMax = activeSlots.reduce((sum, s) => sum + s.max_slots, 0);
  const totalFilled = activeSlots.reduce(
    (sum, s) => sum + Math.min(s.filled_slots, s.max_slots),
    0
  );
  const remaining = Math.max(0, totalMax - totalFilled);
  const isFull = remaining === 0 && totalMax > 0;

  const color = params.isClosed ? 0x475569 : isFull ? 0x10b981 : 0x06b6d4;
  const titlePrefix = params.isClosed ? "🔒 [ĐÃ ĐÓNG] TUYỂN SCRIM" : "📣 TUYỂN SCRIM";

  const claimsBySlot = new Map<GuestSlotKey, DiscordRecruitmentClaimRow[]>();
  for (const c of params.claims ?? []) {
    const arr = claimsBySlot.get(c.slot_key) ?? [];
    arr.push(c);
    claimsBySlot.set(c.slot_key, arr);
  }

  const slotBlocks = activeSlots.map((slot) => {
    const slotClaims = claimsBySlot.get(slot.slot_key) ?? [];
    const header = `${getSlotTextEmoji(slot.slot_key)} **${getSlotLabel(slot.slot_key)} (${slot.filled_slots}/${slot.max_slots})**`;
    const body =
      slotClaims.length > 0
        ? slotClaims
            .map((c) => {
              const sectBadge =
                slot.slot_key === "ANY_DPS" ? `${getEnvSectEmoji(c.sect_code)} ` : "";
              return `${sectBadge}${sanitizeName(c.ingame_name)}`;
            })
            .join(" · ")
        : "*Trống*";
    return `${header}\n${body}`;
  });

  const unix = toDiscordUnix(params.startTimeIso);
  const fields: Array<{ name: string; value: string; inline: boolean }> = [];
  let bucket = "";
  for (const block of slotBlocks) {
    const candidate = bucket ? `${bucket}\n${block}` : block;
    if (candidate.length > 980) {
      if (bucket) fields.push({ name: "\u200B", value: bucket, inline: false });
      bucket = block.slice(0, 980);
    } else {
      bucket = candidate;
    }
  }
  if (bucket) {
    fields.push({ name: "\u200B", value: bucket, inline: false });
  }

  const buttons: Array<Record<string, unknown>> = activeSlots.map((slot) => {
    const isSlotFull = slot.filled_slots >= slot.max_slots;
    const label = `${getSlotLabel(slot.slot_key)} (${slot.filled_slots}/${slot.max_slots})`.slice(
      0,
      80
    );
    return {
      type: 2,
      style: isSlotFull || params.isClosed ? 2 : 1,
      custom_id: `guest_claim:${params.recruitmentId}:${slot.slot_key}`,
      label,
      emoji: getComponentEmojiObj(slot.slot_key),
      disabled: isSlotFull || params.isClosed,
    };
  });

  buttons.push({
    type: 2,
    style: 4,
    custom_id: `guest_release:${params.recruitmentId}`,
    label: "Hủy",
    emoji: { name: "❌" },
    disabled: params.isClosed,
  });

  const components: Array<Record<string, unknown>> = [];
  for (let i = 0; i < buttons.length && components.length < 5; i += 5) {
    components.push({
      type: 1,
      components: buttons.slice(i, i + 5),
    });
  }

  return {
    embeds: [
      {
        title: `${titlePrefix} — ${params.eventTitle}`.slice(0, 256),
        description: `• Giờ đánh: <t:${unix}:f> (<t:${unix}:R>)`,
        color,
        fields: fields.slice(0, 24),
        footer: { text: `Mã tuyển Scrim: ${params.recruitmentId.slice(0, 8)} • Cập nhật` },
        timestamp: new Date().toISOString(),
      },
    ],
    components,
  };
}
