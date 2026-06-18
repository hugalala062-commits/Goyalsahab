import { pgTable, text, serial, integer, boolean, timestamp } from "drizzle-orm/pg-core";

export const verificationConfig = pgTable("verification_config", {
  guildId: text("guild_id").primaryKey(),
  verifiedRoleId: text("verified_role_id").notNull(),
  unverifiedRoleId: text("unverified_role_id"),
  verifyChannelId: text("verify_channel_id").notNull(),
  minAccountAgeDays: integer("min_account_age_days").default(0),
  enabled: boolean("enabled").default(true),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const pendingVerifications = pgTable("pending_verifications", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  code: text("code").notNull(),
  attempts: integer("attempts").default(0),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const antiRaidConfig = pgTable("anti_raid_config", {
  guildId: text("guild_id").primaryKey(),
  enabled: boolean("enabled").default(false),
  joinThreshold: integer("join_threshold").default(10),
  joinWindowSeconds: integer("join_window_seconds").default(30),
  action: text("action").default("kick"), // kick | ban | lockdown
  alertChannelId: text("alert_channel_id"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type VerificationConfig = typeof verificationConfig.$inferSelect;
export type PendingVerification = typeof pendingVerifications.$inferSelect;
export type AntiRaidConfig = typeof antiRaidConfig.$inferSelect;
