import { pgTable, text, serial, boolean, timestamp } from "drizzle-orm/pg-core";

export const ticketCategories = pgTable("ticket_categories", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  emoji: text("emoji").default("🎫"),
  supportRoleId: text("support_role_id"),
  discordCategoryId: text("discord_category_id"),
  transcriptChannelId: text("transcript_channel_id"),
  embedColor: text("embed_color").default("#5865F2"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export type TicketCategory = typeof ticketCategories.$inferSelect;
