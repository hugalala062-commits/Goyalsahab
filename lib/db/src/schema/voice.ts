import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";

export const tempVoiceChannels = pgTable("temp_voice_channels", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  ownerId: text("owner_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type TempVoiceChannel = typeof tempVoiceChannels.$inferSelect;
