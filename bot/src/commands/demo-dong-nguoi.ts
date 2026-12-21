import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { DISPLAY_SECT_ORDER, SectCode, TEAM_RULES } from "../config/sects";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import {
  EventRecord,
  EventSignup,
  GuestRecruitment,
  GuestRecruitmentClaim,
  GuestRecruitmentSlot,
} from "../types/db";
import {
  buildEventSignupComponents,
  buildEventSignupEmbed,
  buildGuestRecruitmentEmbed,
} from "../utils/embedBuilders";

const BASE_60_DISTRIBUTION: Record<SectCode, number> = {
  TO_VAN: 20,
  THIET_Y: 4,
  HUYET_HA: 8,
  CUU_LINH: 7,
  THAN_TUONG: 8,
  HUYEN_CO: 5,
  TOAI_MONG: 4,
  LONG_NGAM: 4,
};

const VIETNAMESE_MOCK_NAMES = [
  "Lục Minh", "Tô Mộc", "Bạch Lăng", "Diệp Thu", "Hàn Phong", "Vân Khê",
  "Thanh Huyền", "Mặc Vũ", "Tử Yên", "Phong Dực", "Lâm Tịch", "Hạ Lam",
  "Thẩm Lãng", "Cố Niệm", "Kỷ Dao", "Ngôn Sơ", "Trình Dã", "Lạc Thần",
  "Vũ Văn", "Tần Mục", "Thương Ly", "Yến Bắc", "Hứa Vi", "Tiêu Dao",
  "Mộ Dung", "Lãnh Nguyệt", "Sở Lưu", "Tuyết Kiếm", "Thiên Vũ", "Nhược Thủy",
  "Hoàng Phủ", "Dạ Minh", "Huyền Thiên", "Bích Dao", "Linh Nhi", "Tử Hiên",
  "Thanh Phong", "Ngọc Hành", "Khai Dương", "Diêu Quang", "Thiên Xu", "Thiên Toàn",
  "Thiên Cơ", "Thiên Quyền", "Thần Phong", "Ám Dạ", "Huyết Sát", "Độc Cô",
  "Cửu U", "Linh Lung", "Vô Song", "Thanh Liên", "Kinh Hồng", "Thương Hải",
  "Bạch Hổ", "Chu Tước", "Huyền Vũ", "Thanh Long", "Kỳ Lân", "Phượng Hoàng",
  "Thiên Sứ", "Hải Đường", "Tử Đằng", "Mạn Đà", "Trúc Ảnh", "Mai Hoa",
  "Lan Đình", "Cúc Tàn", "Tùng Bách", "Phong Hoa",
];

function computeSectCounts(total: number): Record<SectCode, number> {
  if (total === 60) return { ...BASE_60_DISTRIBUTION };

  const result = {} as Record<SectCode, number>;
  const remainders: Array<{ code: SectCode; rem: number }> = [];
  let allocated = 0;

  for (const code of DISPLAY_SECT_ORDER) {
    const exact = (BASE_60_DISTRIBUTION[code] / 60) * total;
    const floorVal = Math.floor(exact);
    result[code] = floorVal;
    allocated += floorVal;
    remainders.push({ code, rem: exact - floorVal });
  }

  remainders.sort((a, b) => b.rem - a.rem);
  let idx = 0;
  while (allocated < total) {
    result[remainders[idx % remainders.length].code] += 1;
    allocated += 1;
    idx += 1;
  }

  return result;
}

export const demoDongNguoiCommand = new SlashCommandBuilder()
  .setName("demo-dong-nguoi")
  .setDescription("[Leader] Xem trước bảng báo danh / tuyển Scrim đông người (không lưu DB)")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addIntegerOption((opt) =>
    opt
      .setName("so_luong")
      .setDescription("Số lượng người tham gia giả lập (10–70, mặc định 60)")
      .setMinValue(10)
      .setMaxValue(70)
      .setRequired(false)
  )
  .addStringOption((opt) =>
    opt
      .setName("loai_bang")
      .setDescription("Loại bảng muốn xem trước (mặc định: scrim)")
      .addChoices(
        { name: "Bảng Báo danh Scrim (mặc định)", value: "scrim" },
        { name: "Bảng tuyển Scrim", value: "tuyen_scrim" }
      )
      .setRequired(false)
  );

export async function handleDemoDongNguoiCommand(interaction: ChatInputCommandInteraction) {
  const guildId = interaction.guildId;
  if (!guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const allowed = await getEventGuildConfigOrDeny(interaction);
  if (!allowed) return;

  const soLuong = interaction.options.getInteger("so_luong") ?? 60;
  const loaiBang = interaction.options.getString("loai_bang") ?? "scrim";

  const now = new Date();
  const startTime = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const lockTime = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  const mockEvent: EventRecord = {
    id: "demo0000-0000-4000-8000-000000000000",
    guild_id: guildId,
    event_type: "SCRIM",
    title: "DPHV vs Hyper Legion (Demo)",
    start_time: startTime.toISOString(),
    lock_time: lockTime.toISOString(),
    status: "OPEN",
    max_participants: TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
    channel_id: interaction.channelId,
    message_id: null,
    created_by_discord_id: interaction.user.id,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  };

  if (loaiBang === "tuyen_scrim") {
    const mockRec: GuestRecruitment = {
      id: "demo1111-1111-4000-8000-000000000000",
      event_id: mockEvent.id,
      guild_id: guildId,
      channel_id: interaction.channelId,
      message_id: null,
      status: "OPEN",
      created_by_discord_id: interaction.user.id,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };

    const mockSlots: GuestRecruitmentSlot[] = [
      { id: "s1", recruitment_id: mockRec.id, slot_key: "TO_VAN", max_slots: 2, filled_slots: 2 },
      { id: "s2", recruitment_id: mockRec.id, slot_key: "THIET_Y", max_slots: 1, filled_slots: 1 },
      { id: "s3", recruitment_id: mockRec.id, slot_key: "HUYET_HA", max_slots: 2, filled_slots: 1 },
      { id: "s4", recruitment_id: mockRec.id, slot_key: "THAN_TUONG", max_slots: 2, filled_slots: 0 },
      { id: "s5", recruitment_id: mockRec.id, slot_key: "ANY_DPS", max_slots: 3, filled_slots: 2 },
    ];

    const mockClaims: GuestRecruitmentClaim[] = [
      {
        recruitment_id: mockRec.id,
        discord_id: "1001",
        slot_key: "TO_VAN",
        ingame_name: "Bạch Lăng",
        sect_code: "TO_VAN",
        claimed_at: now.toISOString(),
      },
      {
        recruitment_id: mockRec.id,
        discord_id: "1002",
        slot_key: "TO_VAN",
        ingame_name: "Hạ Lam",
        sect_code: "TO_VAN",
        claimed_at: now.toISOString(),
      },
      {
        recruitment_id: mockRec.id,
        discord_id: "1003",
        slot_key: "THIET_Y",
        ingame_name: "Hàn Phong",
        sect_code: "THIET_Y",
        claimed_at: now.toISOString(),
      },
      {
        recruitment_id: mockRec.id,
        discord_id: "1004",
        slot_key: "HUYET_HA",
        ingame_name: "Độc Cô",
        sect_code: "HUYET_HA",
        claimed_at: now.toISOString(),
      },
      {
        recruitment_id: mockRec.id,
        discord_id: "1005",
        slot_key: "ANY_DPS",
        ingame_name: "Lục Minh",
        sect_code: "CUU_LINH",
        claimed_at: now.toISOString(),
      },
      {
        recruitment_id: mockRec.id,
        discord_id: "1006",
        slot_key: "ANY_DPS",
        ingame_name: "Tuyết Kiếm",
        sect_code: "TOAI_MONG",
        claimed_at: now.toISOString(),
      },
    ];

    const embed = buildGuestRecruitmentEmbed(mockRec, mockEvent, mockSlots, mockClaims);
    await interaction.editReply({
      content: "*(Bản xem thử bảng Tuyển Scrim — không lưu DB)*",
      embeds: [embed],
    });
    return;
  }

  // Giả lập bảng Báo danh Scrim đông người
  const counts = computeSectCounts(soLuong);
  const signups: EventSignup[] = [];
  let nameIdx = 0;

  for (const code of DISPLAY_SECT_ORDER) {
    const count = counts[code];
    for (let i = 0; i < count; i++) {
      const ingameName =
        VIETNAMESE_MOCK_NAMES[nameIdx % VIETNAMESE_MOCK_NAMES.length] +
        (nameIdx >= VIETNAMESE_MOCK_NAMES.length ? ` ${Math.floor(nameIdx / VIETNAMESE_MOCK_NAMES.length) + 1}` : "");
      // Gắn 4 nhãn [Scrim] rải rác để test hiển thị
      const isGuest = nameIdx === 3 || nameIdx === 18 || nameIdx === 31 || nameIdx === 47;
      signups.push({
        id: `demo-join-${nameIdx}`,
        event_id: mockEvent.id,
        guild_id: guildId,
        discord_id: String(2000 + nameIdx),
        ingame_name: ingameName,
        sect_code: code,
        status: "JOIN",
        is_guest: isGuest,
        note: null,
        signed_at: now.toISOString(),
        updated_at: now.toISOString(),
      });
      nameIdx++;
    }
  }

  // Chỉ thêm 3 Vắng mặt (không tạo RESERVE)
  const declineSamples: Array<{ name: string; sect: SectCode }> = [
    { name: "Sở Lưu", sect: "TOAI_MONG" },
    { name: "Mộ Dung", sect: "CUU_LINH" },
    { name: "Lãnh Nguyệt", sect: "HUYEN_CO" },
  ];
  declineSamples.forEach((d, idx) => {
    signups.push({
      id: `demo-dec-${idx}`,
      event_id: mockEvent.id,
      guild_id: guildId,
      discord_id: String(4000 + idx),
      ingame_name: d.name,
      sect_code: d.sect,
      status: "DECLINE",
      is_guest: false,
      note: null,
      signed_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
  });

  const embed = buildEventSignupEmbed(mockEvent, signups);
  const components = buildEventSignupComponents(mockEvent.id, true);
  await interaction.editReply({
    content: `*(Bản xem thử **${soLuong}** người tham gia — 3 nút chuẩn, không lưu DB)*`,
    embeds: [embed],
    components,
  });
}
