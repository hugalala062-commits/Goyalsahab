import { pgTable, text, serial, boolean, integer, timestamp } from "drizzle-orm/pg-core";

export const mediaOnlyChannels = pgTable("media_only_channels", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  addedAt: timestamp("added_at").defaultNow(),
});

export const nqnConfig = pgTable("nqn_config", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const voiceHubConfig = pgTable("voice_hub_config", {
  guildId: text("guild_id").primaryKey(),
  hubChannelId: text("hub_channel_id"),
  categoryId: text("category_id"),
  waitingRoomChannelId: text("waiting_room_channel_id"),
  defaultUserLimit: integer("default_user_limit").default(10),
  allowRename: boolean("allow_rename").default(true),
  allowLimitChange: boolean("allow_limit_change").default(true),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type MediaOnlyChannel = typeof mediaOnlyChannels.$inferSelect;
export type NqnConfig = typeof nqnConfig.$inferSelect;
export type VoiceHubConfig = typeof voiceHubConfig.$inferSelect;
