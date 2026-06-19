import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";

export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  ticketNumber: integer("ticket_number").notNull(),
  channelId: text("channel_id").notNull(),
  userId: text("user_id").notNull(),
  categoryId: integer("category_id"),
  status: text("status").notNull().default("open"),
  transcript: text("transcript"),
  closedBy: text("closed_by"),
  createdAt: timestamp("created_at").defaultNow(),
  closedAt: timestamp("closed_at"),
});

export type Ticket = typeof tickets.$inferSelect;
export type InsertTicket = typeof tickets.$inferInsert;
