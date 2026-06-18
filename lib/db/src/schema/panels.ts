import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";

export const applicationPanels = pgTable("application_panels", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  formId: integer("form_id").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  title: text("title"),
  description: text("description"),
  color: text("color").default("#5865F2"),
  thumbnailUrl: text("thumbnail_url"),
  footerText: text("footer_text"),
  buttonLabel: text("button_label").default("Apply Now"),
  buttonStyle: text("button_style").default("Primary"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type ApplicationPanel = typeof applicationPanels.$inferSelect;
export type InsertApplicationPanel = typeof applicationPanels.$inferInsert;
