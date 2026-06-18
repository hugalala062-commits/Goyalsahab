import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const logConfig = pgTable("log_config", {
  guildId: text("guild_id").primaryKey(),
  modLogsChannelId: text("mod_logs_channel_id"),
  messageLogsChannelId: text("message_logs_channel_id"),
  serverLogsChannelId: text("server_logs_channel_id"),
  memberLogsChannelId: text("member_logs_channel_id"),
  voiceLogsChannelId: text("voice_logs_channel_id"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type LogConfig = typeof logConfig.$inferSelect;
