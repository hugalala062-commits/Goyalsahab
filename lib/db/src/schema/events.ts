import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";

export const guildEvents = pgTable("guild_events", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  startTime: timestamp("start_time").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  organizerId: text("organizer_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const eventRsvps = pgTable("event_rsvps", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull(),
  userId: text("user_id").notNull(),
  status: text("status").notNull(), // accept | decline | tentative
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type GuildEvent = typeof guildEvents.$inferSelect;
export type EventRsvp = typeof eventRsvps.$inferSelect;
