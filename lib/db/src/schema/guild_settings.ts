import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const guildSettings = pgTable("guild_settings", {
  guildId: text("guild_id").primaryKey(),
  logChannelId: text("log_channel_id"),
  ticketCategoryId: text("ticket_category_id"),
  ticketSupportRoleId: text("ticket_support_role_id"),
  ticketPanelChannelId: text("ticket_panel_channel_id"),
  ticketPanelMessageId: text("ticket_panel_message_id"),
  voiceTriggerChannelId: text("voice_trigger_channel_id"),
  voiceCategoryId: text("voice_category_id"),
  applicationReviewChannelId: text("application_review_channel_id"),
  muteRoleId: text("mute_role_id"),
  antiSpam: boolean("anti_spam").default(false),
  antiMassMentions: boolean("anti_mass_mentions").default(false),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type GuildSettings = typeof guildSettings.$inferSelect;
export type InsertGuildSettings = typeof guildSettings.$inferInsert;
