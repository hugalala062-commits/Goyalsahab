import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";

export const userXp = pgTable("user_xp", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  guildId: text("guild_id").notNull(),
  xp: integer("xp").notNull().default(0),
  level: integer("level").notNull().default(0),
  totalMessages: integer("total_messages").notNull().default(0),
  voiceMinutes: integer("voice_minutes").notNull().default(0),
  weeklyMessages: integer("weekly_messages").notNull().default(0),
  weeklyVoiceMinutes: integer("weekly_voice_minutes").notNull().default(0),
  lastMessageAt: timestamp("last_message_at"),
  weeklyResetAt: timestamp("weekly_reset_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const levelRoles = pgTable("level_roles", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  level: integer("level").notNull(),
  roleId: text("role_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const voiceSessions = pgTable("voice_sessions", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  channelId: text("channel_id").notNull(),
  joinedAt: timestamp("joined_at").defaultNow(),
});

export const statroles = pgTable("statroles", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  roleId: text("role_id").notNull(),
  weeklyMessageThreshold: integer("weekly_message_threshold").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const voiceSessionLogs = pgTable("voice_session_logs", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  channelId: text("channel_id").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type UserXp = typeof userXp.$inferSelect;
export type LevelRole = typeof levelRoles.$inferSelect;
export type VoiceSession = typeof voiceSessions.$inferSelect;
export type Statrole = typeof statroles.$inferSelect;
export type VoiceSessionLog = typeof voiceSessionLogs.$inferSelect;
