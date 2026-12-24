import { SectCode, TEAM_RULES, ToVanSkillType } from "@shared/constants";
import {
  FormationDivisionConfig,
  createDefaultBangChienLayout,
  createQuickScrimLayout,
} from "@shared/divisionConfig";
import { HistoricalFormationRecord, HistoricalFormationSlot } from "@shared/rosterPriority";
import { suggestFormationSkills } from "@shared/teamSolver";
import {
  EventBuilderPayload,
  EventSignupDto,
  MemberProfileDto,
  PlacedSlotState,
} from "@/components/formation/types";

export const DEMO_UNREGISTERED_MEMBERS: Array<{
  discordId: string;
  username: string;
  globalName: string | null;
  nick: string | null;
  displayName: string;
  avatarUrl: string | null;
  ingameName: string | null;
  sectCode: SectCode | null;
  hasProfile: boolean;
  wasDeclined: boolean;
}> = [
  {
    discordId: "991001",
    username: "tieu_lam",
    globalName: "Tiểu Lam",
    nick: "Tiểu Lam [TV]",
    displayName: "Tiểu Lam [TV]",
    avatarUrl: null,
    ingameName: "Tiểu Lam",
    sectCode: "TO_VAN",
    hasProfile: true,
    wasDeclined: false,
  },
  {
    discordId: "991002",
    username: "mac_phong",
    globalName: "Mặc Phong",
    nick: null,
    displayName: "Mặc Phong",
    avatarUrl: null,
    ingameName: "Mặc Phong",
    sectCode: "HUYEN_CO",
    hasProfile: true,
    wasDeclined: false,
  },
  {
    discordId: "991003",
    username: "newbie_nth",
    globalName: "Tân Thủ NTH",
    nick: null,
    displayName: "Tân Thủ NTH",
    avatarUrl: null,
    ingameName: null,
    sectCode: null,
    hasProfile: false,
    wasDeclined: false,
  },
  {
    discordId: "991004",
    username: "du_hiep_99",
    globalName: null,
    nick: null,
    displayName: "du_hiep_99",
    avatarUrl: null,
    ingameName: null,
    sectCode: null,
    hasProfile: false,
    wasDeclined: false,
  },
];

const DEMO_SECT_DISTRIBUTION: Array<{ sect: SectCode; count: number }> = [
  { sect: "TO_VAN", count: 21 },
  { sect: "THIET_Y", count: 5 },
  { sect: "HUYET_HA", count: 9 },
  { sect: "CUU_LINH", count: 8 },
  { sect: "THAN_TUONG", count: 8 },
  { sect: "HUYEN_CO", count: 5 },
  { sect: "TOAI_MONG", count: 5 },
  { sect: "LONG_NGAM", count: 4 },
];

const DEMO_NAMES = [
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
  "Thiên Sứ", "Hải Đường", "Tử Đằng", "Mạn Đà", "Trúc Ảnh",
];

const GUEST_INDICES = new Set([19, 34, 48, 62]);

export function createDemoBuilderPayload(): EventBuilderPayload {
  const now = Date.now();
  const startIso = new Date(now + 3 * 60 * 60 * 1000).toISOString();
  const lockIso = new Date(now + 1 * 60 * 60 * 1000).toISOString();

  const signups: EventSignupDto[] = [];
  const profiles: MemberProfileDto[] = [];
  let idx = 0;

  for (const bucket of DEMO_SECT_DISTRIBUTION) {
    for (let i = 0; i < bucket.count; i += 1) {
      const discordId = String(900001 + idx);
      const ingameName = DEMO_NAMES[idx % DEMO_NAMES.length];
      const isGuest = GUEST_INDICES.has(idx);
      const signedAt = new Date(now - (65 - idx) * 60_000).toISOString();

      const slug = ingameName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "");

      signups.push({
        id: `demo-signup-${idx}`,
        discord_id: discordId,
        discord_username: `${slug}_${idx + 1}`,
        discord_display_name: ingameName,
        ingame_name: ingameName,
        sect_code: bucket.sect,
        status: "JOIN",
        is_guest: isGuest,
        note: null,
        signed_at: signedAt,
      });

      const preferredSkill =
        bucket.sect === "TO_VAN"
          ? i % 2 === 0
            ? "LUU_PHONG"
            : "TRUONG_CA_DIEP_VU"
          : null;

      profiles.push({
        discord_id: discordId,
        ingame_name: ingameName,
        sect_code: bucket.sect,
        preferred_to_van_skill: preferredSkill,
        luu_phong_count: preferredSkill === "LUU_PHONG" ? 4 : 0,
        truong_ca_count: preferredSkill === "TRUONG_CA_DIEP_VU" ? 4 : 0,
      });

      idx += 1;
    }
  }

  // Thêm 3 người báo vắng để giống thực tế
  const declineSamples: Array<{ name: string; sect: SectCode }> = [
    { name: "Mai Hoa", sect: "TO_VAN" },
    { name: "Lan Đình", sect: "CUU_LINH" },
    { name: "Cúc Tàn", sect: "HUYET_HA" },
  ];
  declineSamples.forEach((d, dIdx) => {
    signups.push({
      id: `demo-decline-${dIdx}`,
      discord_id: String(910001 + dIdx),
      ingame_name: d.name,
      sect_code: d.sect,
      status: "DECLINE",
      is_guest: false,
      note: null,
      signed_at: new Date(now - 10 * 60_000).toISOString(),
    });
  });

  // 3 trận lịch sử hợp lệ để hiển thị badge lịch sử + tách Top 60 / Dự bị #61-65
  const defaultLayout = createDefaultBangChienLayout();
  const historyFormations: HistoricalFormationRecord[] = [1, 2, 3].map((n) => {
    const pastIso = new Date(now - n * 7 * 24 * 60 * 60 * 1000).toISOString();
    return {
      id: `demo-hist-form-${n}`,
      event_id: `demo-hist-ev-${n}`,
      guild_id: "demo-guild",
      is_finalized: true,
      finalized_at: pastIso,
      announced_message_id: `13000000000000000${n}`,
      announced_at: pastIso,
      event_status: "PUBLISHED",
      layout_config: defaultLayout,
    };
  });

  const divisionKeys = ["DEF_TOP", "DEF_MID", "DEF_BOT", "TRU", "FLEX"];
  const historySlots: HistoricalFormationSlot[] = [];

  for (const form of historyFormations) {
    // 55 người đầu có lịch sử đều 3 trận; người #56..#60 có 1 trận; #61..#65 chưa đánh trận nào
    for (let pIdx = 0; pIdx < 60; pIdx += 1) {
      if (pIdx >= 55 && form.id !== "demo-hist-form-1") continue;
      const divIdx = (pIdx % 5) + 1;
      const divKey = divisionKeys[divIdx - 1];
      const teamIdx = (pIdx % 10) + 1;
      const slotIdx = (Math.floor(pIdx / 10) % 6) + 1;
      const signup = signups[pIdx];
      if (!signup) continue;

      // Mô phỏng 2 người đổi phái (#50 và #51) để test bỏ qua trí nhớ khi đổi phái
      const simulatedSect: SectCode =
        pIdx === 50
          ? signup.sect_code === "CUU_LINH"
            ? "HUYET_HA"
            : "CUU_LINH"
          : pIdx === 51
            ? signup.sect_code === "TO_VAN"
              ? "THAN_TUONG"
              : "TO_VAN"
            : signup.sect_code;

      let assignedSkill: string | null = null;
      if (simulatedSect === "TO_VAN") {
        assignedSkill =
          pIdx % 4 === 1 ? "DIEP_VU" : pIdx % 2 === 0 ? "LUU_PHONG" : "TRUONG_CA";
      } else if (simulatedSect === "THIET_Y") {
        assignedSkill = "THAI_CUC_DO";
      } else if (divKey === "TRU") {
        if (simulatedSect === "HUYEN_CO") {
          assignedSkill = slotIdx <= 2 ? "QUAN_THIEN" : "PHAP_THIEN";
        } else if (simulatedSect === "LONG_NGAM") {
          assignedSkill = "QUAN_QUANG";
        } else {
          assignedSkill = "VAN_KIEM_QUYET";
        }
      } else if (simulatedSect === "TOAI_MONG") {
        assignedSkill = "KIEM_PHA";
      } else if (simulatedSect === "CUU_LINH") {
        assignedSkill = "CUU_THIEN";
      } else if (pIdx === 28) {
        assignedSkill = "VAN_KIEM_QUYET";
      } else if (pIdx === 29) {
        assignedSkill = "BANG_HOA";
      } else if (pIdx === 30) {
        assignedSkill = "GAY_KHI";
      } else if (simulatedSect === "HUYET_HA") {
        assignedSkill = "TUYET_KI_PHAI";
      }

      historySlots.push({
        formation_id: form.id,
        division_index: divIdx,
        division_key: divKey,
        team_index: teamIdx,
        slot_index: slotIdx,
        discord_id: String(900001 + pIdx),
        sect_code: simulatedSect,
        assigned_skill: assignedSkill,
      });
    }
  }

  return {
    event: {
      id: "demo-event-65",
      guild_id: "demo-guild",
      event_type: "BANG_CHIEN",
      title: "Bang Chiến Thứ 7 — DPHV (Demo 65 người)",
      start_time: startIso,
      lock_time: lockIso,
      status: "LOCKED",
      max_participants: TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
    },
    guild: {
      guild_id: "demo-guild",
      guild_name: "Đông Phương Hoa Vũ (Demo)",
      hasAnnounceChannel: true,
      hasGuestChannel: true,
      hasBcRole: true,
      hasLeaderRole: true,
    },
    signups,
    profiles,
    formation: null,
    slots: [],
    templates: [
      {
        id: "demo-tpl-bc",
        guild_id: "demo-guild",
        name: "Bang Chiến 5 Đoàn chuẩn (10 Team)",
        event_type: "BANG_CHIEN",
        layout_config: defaultLayout,
        is_default: true,
        updated_at: new Date(now).toISOString(),
      },
      {
        id: "demo-tpl-scrim",
        guild_id: "demo-guild",
        name: "Scrim 10 Team chuẩn (2 Trụ · 60 người)",
        event_type: "SCRIM",
        layout_config: createQuickScrimLayout(),
        is_default: false,
        updated_at: new Date(now).toISOString(),
      },
    ],
    staticGroups: [
      {
        id: "demo-sg-1",
        guild_id: "demo-guild",
        group_name: "Tổ đội Def Mid",
        preferred_role: "DEF_MID",
        is_active: true,
        member_discord_ids: ["900001", "900022", "900027", "900035"],
      },
    ],
    recommendedLayout: defaultLayout,
    activeRecruitment: null,
    historyFormations,
    historySlots,
  };
}

/**
 * Xếp nhanh 60 người mẫu từ danh sách 65 người sao cho đạt chuẩn 100% luật cứng
 * (đúng 2 Tố Vấn đủ Lưu Phong + Trường Ca, mỗi Đoàn >= 1 Thiết Y, max 1 Toái Mộng & 1 Long Ngâm),
 * đồng thời chừa lại 5 người ở cột DỰ BỊ để test xuất PNG.
 */
export function createDemoFilledSlots(
  payload: EventBuilderPayload,
  layout: FormationDivisionConfig[]
): PlacedSlotState[] {
  const joins = payload.signups.filter((s) => s.status === "JOIN");
  const used = new Set<string>();

  const takePlayer = (predicate: (s: EventSignupDto) => boolean): EventSignupDto | null => {
    const found = joins.find((s) => !used.has(s.discord_id) && predicate(s));
    if (!found) return null;
    used.add(found.discord_id);
    return found;
  };

  const placed: PlacedSlotState[] = [];

  for (const division of layout) {
    let divHasTank = false;

    for (const team of division.teams) {
      let slotCounter = 1;

      // 1. Lấy 2 Tố Vấn (1 Lưu Phong + 1 Trường Ca / Điệp Vũ)
      const tv1 = takePlayer((s) => s.sect_code === "TO_VAN");
      const tv2 = takePlayer((s) => s.sect_code === "TO_VAN");

      if (tv1) {
        placed.push({
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          slotIndex: slotCounter++,
          discordId: tv1.discord_id,
          ingameName: tv1.ingame_name,
          sectCode: tv1.sect_code,
          isGuest: tv1.is_guest,
          assignedSkill: "Lưu Phong",
          isTeamLead: false,
        });
      }

      if (tv2) {
        placed.push({
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          slotIndex: slotCounter++,
          discordId: tv2.discord_id,
          ingameName: tv2.ingame_name,
          sectCode: tv2.sect_code,
          isGuest: tv2.is_guest,
          assignedSkill: "Trường Ca / Điệp Vũ",
          isTeamLead: false,
        });
      }

      // 2. Đảm bảo mỗi Đoàn có ít nhất 1 Thiết Y ở team đầu tiên của Đoàn
      if (!divHasTank) {
        const tank = takePlayer((s) => s.sect_code === "THIET_Y");
        if (tank) {
          divHasTank = true;
          placed.push({
            divisionIndex: division.divisionIndex,
            teamIndex: team.teamIndex,
            slotIndex: slotCounter++,
            discordId: tank.discord_id,
            ingameName: tank.ingame_name,
            sectCode: tank.sect_code,
            isGuest: tank.is_guest,
            assignedSkill: null,
            isTeamLead: true,
          });
        }
      }

      // 3. Lấp đầy các ô còn lại tới 6 người (tôn trọng max 1 Toái Mộng, max 1 Long Ngâm)
      let hasToaiMong = false;
      let hasLongNgam = false;
      let hasLead = placed.some(
        (p) =>
          p.divisionIndex === division.divisionIndex &&
          p.teamIndex === team.teamIndex &&
          p.isTeamLead
      );

      while (slotCounter <= TEAM_RULES.TEAM_SIZE) {
        const candidate = takePlayer((s) => {
          if (s.sect_code === "TO_VAN") return false;
          if (s.sect_code === "TOAI_MONG" && hasToaiMong) return false;
          if (s.sect_code === "LONG_NGAM" && hasLongNgam) return false;
          return true;
        });
        if (!candidate) break;

        if (candidate.sect_code === "TOAI_MONG") hasToaiMong = true;
        if (candidate.sect_code === "LONG_NGAM") hasLongNgam = true;

        const makeLead = !hasLead;
        if (makeLead) hasLead = true;

        placed.push({
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          slotIndex: slotCounter++,
          discordId: candidate.discord_id,
          ingameName: candidate.ingame_name,
          sectCode: candidate.sect_code,
          isGuest: candidate.is_guest,
          assignedSkill: null,
          isTeamLead: makeLead,
        });
      }
    }
  }

  const prefMap: Record<string, ToVanSkillType | null> = {};
  for (const p of payload.profiles ?? []) {
    prefMap[p.discord_id] = p.preferred_to_van_skill ?? null;
  }

  return suggestFormationSkills(layout, placed, prefMap);
}
