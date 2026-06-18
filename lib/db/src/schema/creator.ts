import { pgTable, text, serial, boolean, timestamp } from "drizzle-orm/pg-core";

export const youtubeSubscriptions = pgTable("youtube_subscriptions", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  notifChannelId: text("notif_channel_id").notNull(),
  youtubeChannelId: text("youtube_channel_id").notNull(),
  youtubeChannelName: text("youtube_channel_name").notNull(),
  lastVideoId: text("last_video_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const twitchSubscriptions = pgTable("twitch_subscriptions", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  notifChannelId: text("notif_channel_id").notNull(),
  twitchUsername: text("twitch_username").notNull(),
  isLive: boolean("is_live").default(false),
  lastStreamTitle: text("last_stream_title"),
  createdAt: timestamp("created_at").defaultNow(),
});

export type YoutubeSubscription = typeof youtubeSubscriptions.$inferSelect;
export type TwitchSubscription = typeof twitchSubscriptions.$inferSelect;
