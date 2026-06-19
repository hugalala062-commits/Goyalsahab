import { Client, Events, GuildMember } from "discord.js";
import { db } from "@workspace/db";
import { messageStats, voiceSessionLogs, memberEvents } from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Voice join-time tracker (in-memory) ──────────────────────────────────────
// key: `${guildId}:${userId}`  value: join timestamp
const voiceJoinTimes = new Map<string, Date>();

// ── Registration ──────────────────────────────────────────────────────────────

export function registerStatsTrackerHandlers(client: Client): void {
  // Message counting
  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;
    try {
      await db
        .insert(messageStats)
        .values({
          guildId: message.guild.id,
          channelId: message.channelId,
          userId: message.author.id,
          date: todayStr(),
          count: 1,
        })
        .onConflictDoUpdate({
          target: [messageStats.guildId, messageStats.channelId, messageStats.userId, messageStats.date],
          set: { count: sql`${messageStats.count} + 1` },
        });
    } catch (err) {
      logger.error({ err }, "stats_tracker: message upsert failed");
    }
  });

  // Voice session tracking
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const guildId = newState.guild?.id ?? oldState.guild?.id;
    const userId = newState.member?.id ?? oldState.member?.id;
    if (!guildId || !userId) return;

    const key = `${guildId}:${userId}`;
    const joinedChannel = newState.channel;
    const leftChannel = oldState.channel;

    // Joined a channel
    if (!leftChannel && joinedChannel) {
      voiceJoinTimes.set(key, new Date());
    }

    // Left a channel or moved
    if (leftChannel && !joinedChannel) {
      const joinedAt = voiceJoinTimes.get(key);
      if (joinedAt) {
        voiceJoinTimes.delete(key);
        const durationMs = Date.now() - joinedAt.getTime();
        const durationMinutes = Math.floor(durationMs / 60000);
        if (durationMinutes >= 1) {
          try {
            await db.insert(voiceSessionLogs).values({
              guildId,
              userId,
              channelId: leftChannel?.id ?? "unknown",
              durationMinutes,
            });
          } catch (err) {
            logger.error({ err }, "stats_tracker: voice session insert failed");
          }
        }
      }
    }
  });

  // Member join/leave tracking
  client.on(Events.GuildMemberAdd, async (member: GuildMember) => {
    try {
      await db.insert(memberEvents).values({
        guildId: member.guild.id,
        userId: member.id,
        type: "join",
      });
    } catch (err) {
      logger.error({ err }, "stats_tracker: member join insert failed");
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    if (!member.guild) return;
    try {
      await db.insert(memberEvents).values({
        guildId: member.guild.id,
        userId: member.id,
        type: "leave",
      });
    } catch (err) {
      logger.error({ err }, "stats_tracker: member leave insert failed");
    }
  });

  logger.info("stats_tracker: event handlers registered");
}
