import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";

export const statChannels = pgTable("stat_channels", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  statType: text("stat_type").notNull(), // members | humans | bots | channels | roles
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type StatChannel = typeof statChannels.$inferSelect;
