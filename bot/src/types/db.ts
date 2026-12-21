import { GuestSlotKey, SectCode } from "../config/sects";

export type EventType = "BANG_CHIEN" | "SCRIM";
export type EventStatus = "OPEN" | "LOCKED" | "PUBLISHED" | "ARCHIVED";
export type SignupStatus = "JOIN" | "RESERVE" | "DECLINE";
export type GuestRecruitmentStatus = "OPEN" | "CLOSED";

export interface GuildConfig {
  guild_id: string;
  guild_name: string;
  is_whitelisted: boolean;
  signup_channel_id: string | null;
  guest_channel_id: string | null;
  leader_channel_id: string | null;
  announce_channel_id: string | null;
  bc_role_id: string | null;
  leader_role_id: string | null;
  auto_bc_enabled: boolean;
  auto_bc_post_cron: string;
  auto_bc_lock_cron: string;
  created_at: string;
  updated_at: string;
}

export interface MemberProfile {
  id: string;
  guild_id: string;
  discord_id: string;
  ingame_name: string;
  sect_code: SectCode;
  preferred_to_van_skill: "LUU_PHONG" | "TRUONG_CA_DIEP_VU" | null;
  luu_phong_count: number;
  truong_ca_count: number;
  has_mic: boolean;
  default_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRecord {
  id: string;
  guild_id: string;
  event_type: EventType;
  title: string;
  start_time: string;
  lock_time: string;
  status: EventStatus;
  max_participants?: number;
  channel_id: string | null;
  message_id: string | null;
  created_by_discord_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventSignup {
  id: string;
  event_id: string;
  guild_id: string;
  discord_id: string;
  ingame_name: string;
  sect_code: SectCode;
  status: SignupStatus;
  is_guest: boolean;
  note: string | null;
  signed_at: string;
  updated_at: string;
}

export interface GuestRecruitment {
  id: string;
  event_id: string;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  status: GuestRecruitmentStatus;
  created_by_discord_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuestRecruitmentSlot {
  id: string;
  recruitment_id: string;
  slot_key: GuestSlotKey;
  max_slots: number;
  filled_slots: number;
}

export interface GuestRecruitmentClaim {
  recruitment_id: string;
  discord_id: string;
  slot_key: GuestSlotKey;
  ingame_name: string;
  sect_code: SectCode;
  claimed_at: string;
}

export interface FormationRecord {
  id: string;
  event_id: string;
  guild_id: string;
  layout_config: unknown;
  global_notes: string | null;
  is_finalized: boolean;
  finalized_at: string | null;
  announced_channel_id: string | null;
  announced_message_id: string | null;
  announced_at: string | null;
  updated_by_discord_id: string | null;
  updated_at: string;
}

export interface FormationSlotRecord {
  id: string;
  formation_id: string;
  division_index: number;
  team_index: number;
  slot_index: number;
  discord_id: string | null;
  ingame_name: string | null;
  sect_code: SectCode | null;
  is_guest: boolean;
  assigned_skill: string | null;
  is_team_lead: boolean;
  has_mic: boolean;
}

export interface PlayerSynergyRecord {
  guild_id: string;
  player_a_discord_id: string;
  player_b_discord_id: string;
  matches_together: number;
  synergy_score: number;
  last_played_at: string;
}
