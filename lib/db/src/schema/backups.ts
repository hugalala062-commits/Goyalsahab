import { pgTable, text, serial, jsonb, timestamp } from "drizzle-orm/pg-core";

export const serverBackups = pgTable("server_backups", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull(),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type ServerBackup = typeof serverBackups.$inferSelect;
export type InsertServerBackup = typeof serverBackups.$inferInsert;
