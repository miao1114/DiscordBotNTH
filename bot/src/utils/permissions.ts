import { APIInteractionGuildMember, GuildMember, PermissionsBitField } from "discord.js";
import { GuildConfig } from "../types/db";

/**
 * Kiểm tra thành viên có quyền Leader hoặc Admin/ManageGuild/ManageEvents hay không.
 * Chỉ ĐỌC role/permission, tuyệt đối không thêm/xóa role.
 */
export function isLeaderOrAdmin(
  member: GuildMember | APIInteractionGuildMember | null,
  guildConfig: GuildConfig | null
): boolean {
  if (!member) return false;

  if (member instanceof GuildMember) {
    if (
      member.permissions.has(PermissionsBitField.Flags.Administrator) ||
      member.permissions.has(PermissionsBitField.Flags.ManageGuild) ||
      member.permissions.has(PermissionsBitField.Flags.ManageEvents)
    ) {
      return true;
    }
    if (guildConfig?.leader_role_id && member.roles.cache.has(guildConfig.leader_role_id)) {
      return true;
    }
    return false;
  }

  // APIInteractionGuildMember (trường hợp GuildMember chưa được cache đầy đủ)
  const perms = new PermissionsBitField(BigInt(member.permissions));
  if (
    perms.has(PermissionsBitField.Flags.Administrator) ||
    perms.has(PermissionsBitField.Flags.ManageGuild) ||
    perms.has(PermissionsBitField.Flags.ManageEvents)
  ) {
    return true;
  }
  if (guildConfig?.leader_role_id && member.roles.includes(guildConfig.leader_role_id)) {
    return true;
  }
  return false;
}

/**
 * Kiểm tra quyền duyệt/reset KPI PvP: chỉ Admin có ManageGuild (bao gồm Administrator)
 * hoặc thành viên có Role Leader được cấu hình trong guild.
 */
export function isKpiAdminOrLeader(
  member: GuildMember | APIInteractionGuildMember | null,
  guildConfig: GuildConfig | null
): boolean {
  if (!member) return false;

  if (member instanceof GuildMember) {
    if (
      member.permissions.has(PermissionsBitField.Flags.Administrator) ||
      member.permissions.has(PermissionsBitField.Flags.ManageGuild)
    ) {
      return true;
    }
    if (guildConfig?.leader_role_id && member.roles.cache.has(guildConfig.leader_role_id)) {
      return true;
    }
    return false;
  }

  const perms = new PermissionsBitField(BigInt(member.permissions));
  if (
    perms.has(PermissionsBitField.Flags.Administrator) ||
    perms.has(PermissionsBitField.Flags.ManageGuild)
  ) {
    return true;
  }
  if (guildConfig?.leader_role_id && member.roles.includes(guildConfig.leader_role_id)) {
    return true;
  }
  return false;
}

/**
 * Kiểm tra thành viên có Role Bang Chúng (`bc_role_id`) hoặc là Admin/Leader hay không.
 * Fail-closed: nếu chưa cấu hình `bc_role_id` thì chỉ Admin/Leader qua được.
 * Chỉ ĐỌC role/permission, tuyệt đối không thêm/xóa role.
 */
export function isGuildMemberOrLeader(
  member: GuildMember | APIInteractionGuildMember | null,
  guildConfig: GuildConfig | null
): boolean {
  if (!member) return false;
  if (isKpiAdminOrLeader(member, guildConfig)) return true;

  const bcRoleId = guildConfig?.bc_role_id;
  if (!bcRoleId) return false;

  if (member instanceof GuildMember) {
    return member.roles.cache.has(bcRoleId);
  }
  return member.roles.includes(bcRoleId);
}

export function buildGuildMemberOnlyMessage(
  guildConfig: GuildConfig | null,
  actionText: string
): string {
  if (guildConfig?.bc_role_id) {
    return `⛔ Chỉ thành viên có role <@&${guildConfig.bc_role_id}> (hoặc Admin/Leader) mới được phép ${actionText}.`;
  }
  return `⚠️ Server chưa cấu hình Role Bang Chúng (\`role_bang_chien\`). Vui lòng báo Admin/Leader chạy \`/setup-bang role_bang_chien:...\` trước khi ${actionText}.`;
}
