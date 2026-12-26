import { GuestSlotKey, SectCode } from "@shared/constants";
import { FormationDivisionConfig } from "@shared/divisionConfig";
import { EventStatus, HistoricalFormationRecord, HistoricalFormationSlot } from "@shared/rosterPriority";

export interface EventDetailDto {
  id: string;
  guild_id: string;
  event_type: "BANG_CHIEN" | "SCRIM";
  title: string;
  start_time: string;
  lock_time: string;
  status: EventStatus;
  max_participants: number;
}

export interface GuildSafeDto {
  guild_id: string;
  guild_name: string;
  hasAnnounceChannel: boolean;
  hasGuestChannel?: boolean;
  hasBcRole: boolean;
  hasLeaderRole: boolean;
}

export interface EventSignupDto {
  id: string;
  discord_id: string;
  discord_username?: string | null;
  discord_display_name?: string | null;
  ingame_name: string;
  sect_code: SectCode;
  status: "JOIN" | "RESERVE" | "DECLINE";
  is_guest: boolean;
  is_manual_add?: boolean;
  added_by_discord_id?: string | null;
  note: string | null;
  signed_at: string;
}

export interface MemberProfileDto {
  discord_id: string;
  ingame_name: string;
  sect_code: SectCode;
  preferred_to_van_skill: "LUU_PHONG" | "TRUONG_CA_DIEP_VU" | null;
  luu_phong_count: number;
  truong_ca_count: number;
}

export interface FormationTemplateDto {
  id: string;
  guild_id: string;
  name: string;
  event_type: "BANG_CHIEN" | "SCRIM" | "ALL";
  layout_config: FormationDivisionConfig[];
  is_default: boolean;
  updated_at: string;
}

export interface FormationHeaderDto {
  id: string;
  event_id: string;
  guild_id: string;
  layout_config: FormationDivisionConfig[];
  global_notes: string | null;
  is_finalized: boolean;
  finalized_at: string | null;
  announced_channel_id: string | null;
  announced_message_id: string | null;
  announced_at: string | null;
  updated_at: string;
}

export interface StaticGroupDto {
  id: string;
  guild_id: string;
  group_name: string;
  preferred_role: string | null;
  is_active: boolean;
  created_at?: string;
  member_discord_ids: string[];
}

export interface ActiveRecruitmentDto {
  id: string;
  channel_id: string;
  message_id: string | null;
  status: string;
  slots: Array<{
    slot_key: GuestSlotKey;
    max_slots: number;
    filled_slots: number;
  }>;
  total_filled: number;
  total_max: number;
  message_url: string | null;
}

export interface PlacedSlotState {
  divisionIndex: number;
  teamIndex: number;
  slotIndex: number; // 1..6
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
  isGuest: boolean;
  isManualAdd?: boolean;
  assignedSkill: string | null;
  note?: string | null;
  isTeamLead: boolean;
  isTowerOverflow?: boolean;
  isTowerFiller?: boolean;
}

export interface EventBuilderPayload {
  event: EventDetailDto;
  guild: GuildSafeDto;
  signups: EventSignupDto[];
  profiles: MemberProfileDto[];
  formation: FormationHeaderDto | null;
  slots: Array<{
    division_index: number;
    division_key?: string | null;
    team_index: number;
    slot_index: number;
    discord_id: string | null;
    ingame_name: string | null;
    sect_code: SectCode | null;
    is_guest: boolean;
    assigned_skill: string | null;
    note?: string | null;
    is_team_lead: boolean;
  }>;
  templates: FormationTemplateDto[];
  staticGroups?: StaticGroupDto[];
  recommendedLayout?: FormationDivisionConfig[] | null;
  activeRecruitment?: ActiveRecruitmentDto | null;
  historyFormations: HistoricalFormationRecord[];
  historySlots: HistoricalFormationSlot[];
}

export interface PoolPlayerView {
  discordId: string;
  discordUsername?: string | null;
  discordDisplayName?: string | null;
  ingameName: string;
  sectCode: SectCode;
  isGuest: boolean;
  isManualAdd?: boolean;
  signedAt: string;
  isLegacyReserve: boolean;
  isMainRoster: boolean;
  isRoleProtected: boolean;
  matchesPlayed: number;
  topDivision: { divisionKey: string; count: number } | null;
}

export interface SlotAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export type TapSelection =
  | {
      kind: "POOL";
      discordId: string;
    }
  | {
      kind: "SLOT";
      divisionIndex: number;
      teamIndex: number;
      slotIndex: number;
      discordId: string | null;
    };
