import { Client, Message, VoiceBasedChannel, VoiceState } from "discord.js";
import { RANK_POINT_RULES } from "../../../shared/guildRanks";
import { isGuildWhitelisted } from "../utils/whitelist";
import {
  awardMessageActivityPoints,
  awardVoiceActivityPoints,
} from "./rankPointsService";

const eligibleSinceByKey = new Map<string, number>();
let voiceTrackerInterval: NodeJS.Timeout | null = null;
let isVoiceTickRunning = false;

function makeKey(guildId: string, discordId: string): string {
  return `${guildId}:${discordId}`;
}

function isVoiceStateUnmuted(vs: VoiceState): boolean {
  return !vs.selfMute && !vs.selfDeaf && !vs.serverMute && !vs.serverDeaf;
}

function isChannelCountable(channel: VoiceBasedChannel): boolean {
  if (channel.guild.afkChannelId && channel.id === channel.guild.afkChannelId) {
    return false;
  }
  let humanCount = 0;
  for (const member of channel.members.values()) {
    if (!member.user.bot) humanCount += 1;
    if (humanCount >= 2) return true;
  }
  return false;
}

function isMemberVoiceEligible(vs: VoiceState): boolean {
  if (!vs.channel || !vs.member || vs.member.user.bot) return false;
  if (!isVoiceStateUnmuted(vs)) return false;
  return isChannelCountable(vs.channel);
}

function syncChannelEligibility(channel: VoiceBasedChannel | null, nowMs: number): void {
  if (!channel) return;
  const countable = isChannelCountable(channel);
  const guildId = channel.guild.id;

  for (const member of channel.members.values()) {
    if (member.user.bot) continue;
    const key = makeKey(guildId, member.id);
    if (countable && isVoiceStateUnmuted(member.voice)) {
      if (!eligibleSinceByKey.has(key)) {
        eligibleSinceByKey.set(key, nowMs);
      }
    } else {
      eligibleSinceByKey.delete(key);
    }
  }
}

export async function handleRankMessageCreate(message: Message): Promise<void> {
  if (!message.guildId) return;
  if (message.author.bot || message.system || message.webhookId) return;

  const allowed = await isGuildWhitelisted(message.guildId);
  if (!allowed) return;

  await awardMessageActivityPoints(message.guildId, message.author.id);
}

export async function handleRankVoiceStateUpdate(
  oldState: VoiceState,
  newState: VoiceState
): Promise<void> {
  const guildId = newState.guild.id || oldState.guild.id;
  if (!guildId) return;

  const allowed = await isGuildWhitelisted(guildId);
  if (!allowed) return;

  const nowMs = Date.now();
  if (oldState.channel && oldState.channel.id !== newState.channel?.id) {
    syncChannelEligibility(oldState.channel, nowMs);
  }
  syncChannelEligibility(newState.channel, nowMs);

  if (!newState.channelId || !isMemberVoiceEligible(newState)) {
    eligibleSinceByKey.delete(makeKey(guildId, newState.id));
  }
}

async function runVoiceActivityTick(client: Client): Promise<void> {
  if (isVoiceTickRunning) return;
  isVoiceTickRunning = true;

  try {
    const now = new Date();
    const nowMs = now.getTime();
    const activeKeys = new Set<string>();
    const awardTargets: Array<{ guildId: string; discordId: string }> = [];

    for (const guild of client.guilds.cache.values()) {
      const allowed = await isGuildWhitelisted(guild.id);
      if (!allowed) continue;

      const visitedChannels = new Set<string>();
      for (const vs of guild.voiceStates.cache.values()) {
        const ch = vs.channel;
        if (!ch || visitedChannels.has(ch.id)) continue;
        visitedChannels.add(ch.id);

        if (!isChannelCountable(ch)) continue;
        for (const member of ch.members.values()) {
          if (member.user.bot) continue;
          const key = makeKey(guild.id, member.id);
          if (!isVoiceStateUnmuted(member.voice)) {
            eligibleSinceByKey.delete(key);
            continue;
          }

          activeKeys.add(key);
          const sinceMs = eligibleSinceByKey.get(key);
          if (sinceMs === undefined) {
            eligibleSinceByKey.set(key, nowMs);
          } else if (nowMs - sinceMs >= RANK_POINT_RULES.VOICE_MIN_ELIGIBLE_MS) {
            awardTargets.push({ guildId: guild.id, discordId: member.id });
          }
        }
      }
    }

    for (const key of eligibleSinceByKey.keys()) {
      if (!activeKeys.has(key)) {
        eligibleSinceByKey.delete(key);
      }
    }

    for (const target of awardTargets) {
      await awardVoiceActivityPoints(target.guildId, target.discordId, now);
    }
  } catch (err) {
    console.error(
      "[VoiceTracker] Lỗi tick tính điểm voice:",
      err instanceof Error ? err.message : err
    );
  } finally {
    isVoiceTickRunning = false;
  }
}

export function startVoiceActivityTracker(client: Client): void {
  if (voiceTrackerInterval) return;

  const nowMs = Date.now();
  for (const guild of client.guilds.cache.values()) {
    const visited = new Set<string>();
    for (const vs of guild.voiceStates.cache.values()) {
      if (!vs.channel || visited.has(vs.channel.id)) continue;
      visited.add(vs.channel.id);
      syncChannelEligibility(vs.channel, nowMs);
    }
  }

  voiceTrackerInterval = setInterval(() => {
    void runVoiceActivityTick(client);
  }, RANK_POINT_RULES.VOICE_TICK_INTERVAL_MS);

  console.log(
    `[VoiceTracker] Đã bật theo dõi voice mỗi ${RANK_POINT_RULES.VOICE_TICK_INTERVAL_MS / 1000}s (chỉ tính mở mic+loa, >= 2 người).`
  );
}
