import { pgTable, text, serial, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

export const applicationForms = pgTable("application_forms", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  questions: jsonb("questions").notNull().default([]),
  reviewChannelId: text("review_channel_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const applicationSubmissions = pgTable("application_submissions", {
  id: serial("id").primaryKey(),
  formId: integer("form_id").notNull(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  answers: jsonb("answers").notNull().default([]),
  status: text("status").notNull().default("pending"), // pending | approved | denied
  reviewedBy: text("reviewed_by"),
  createdAt: timestamp("created_at").defaultNow(),
  reviewedAt: timestamp("reviewed_at"),
});

export type ApplicationForm = typeof applicationForms.$inferSelect;
export type ApplicationSubmission = typeof applicationSubmissions.$inferSelect;
