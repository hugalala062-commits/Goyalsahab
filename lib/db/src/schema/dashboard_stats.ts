import { pgTable, serial, text, integer, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const messageStats = pgTable(
  "message_stats",
  {
    id: serial("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    userId: text("user_id").notNull(),
    date: text("date").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [uniqueIndex("msg_stats_unique").on(t.guildId, t.channelId, t.userId, t.date)],
);

export const memberEvents = pgTable("member_events", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  type: text("type").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
