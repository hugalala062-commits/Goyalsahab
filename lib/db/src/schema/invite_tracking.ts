import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";

export const inviteRecords = pgTable("invite_records", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  inviterUserId: text("inviter_user_id").notNull(),
  invitedUserId: text("invited_user_id").notNull(),
  inviteCode: text("invite_code"),
  joinedAt: timestamp("joined_at").defaultNow(),
  leftAt: timestamp("left_at"),
});

export type InviteRecord = typeof inviteRecords.$inferSelect;
