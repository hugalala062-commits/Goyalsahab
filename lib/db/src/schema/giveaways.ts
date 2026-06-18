import { pgTable, text, serial, integer, timestamp, boolean, jsonb } from "drizzle-orm/pg-core";

export const giveaways = pgTable("giveaways", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  hostId: text("host_id").notNull(),
  prize: text("prize").notNull(),
  description: text("description"),
  winnerCount: integer("winner_count").notNull().default(1),
  endsAt: timestamp("ends_at").notNull(),
  endedAt: timestamp("ended_at"),
  winners: jsonb("winners").$type<string[]>().default([]),
  requiredRoleId: text("required_role_id"),
  bypassRoleId: text("bypass_role_id"),
  minLevel: integer("min_level"),
  minMessages: integer("min_messages"),
  active: boolean("active").notNull().default(true),
  imageUrl: text("image_url"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const giveawayEntries = pgTable("giveaway_entries", {
  id: serial("id").primaryKey(),
  giveawayId: integer("giveaway_id").notNull(),
  userId: text("user_id").notNull(),
  enteredAt: timestamp("entered_at").defaultNow(),
});

export type Giveaway = typeof giveaways.$inferSelect;
export type GiveawayEntry = typeof giveawayEntries.$inferSelect;
