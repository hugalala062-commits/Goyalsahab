import { pgTable, text, serial, timestamp, boolean } from "drizzle-orm/pg-core";

export const modLogs = pgTable("mod_logs", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  moderatorId: text("moderator_id").notNull(),
  action: text("action").notNull(), // warn | mute | kick | ban | unmute | unban
  reason: text("reason"),
  duration: text("duration"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const mutedUsers = pgTable("muted_users", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  mutedUntil: timestamp("muted_until"),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const customCommands = pgTable("custom_commands", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  response: text("response").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const automodFilters = pgTable("automod_filters", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  word: text("word").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userWarnings = pgTable("user_warnings", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  moderatorId: text("moderator_id").notNull(),
  reason: text("reason").notNull(),
  active: boolean("active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export type ModLog = typeof modLogs.$inferSelect;
export type MutedUser = typeof mutedUsers.$inferSelect;
export type CustomCommand = typeof customCommands.$inferSelect;
export type AutomodFilter = typeof automodFilters.$inferSelect;
