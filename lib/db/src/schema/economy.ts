import { pgTable, text, serial, integer, timestamp, boolean } from "drizzle-orm/pg-core";

export const economyConfig = pgTable("economy_config", {
  guildId: text("guild_id").primaryKey(),
  currencyName: text("currency_name").notNull().default("coins"),
  currencySymbol: text("currency_symbol").notNull().default("🪙"),
  dailyAmount: integer("daily_amount").notNull().default(100),
  workMin: integer("work_min").notNull().default(20),
  workMax: integer("work_max").notNull().default(60),
  messageEarnMin: integer("message_earn_min").notNull().default(1),
  messageEarnMax: integer("message_earn_max").notNull().default(5),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const economyBalances = pgTable("economy_balances", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  balance: integer("balance").notNull().default(0),
  totalEarned: integer("total_earned").notNull().default(0),
  lastDaily: timestamp("last_daily"),
  lastWork: timestamp("last_work"),
  lastMessageEarn: timestamp("last_message_earn"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const shopItems = pgTable("shop_items", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  price: integer("price").notNull(),
  roleId: text("role_id"),
  stock: integer("stock"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const autoresponders = pgTable("autoresponders", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  trigger: text("trigger").notNull(),
  response: text("response").notNull(),
  embedColor: text("embed_color"),
  embedTitle: text("embed_title"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export type EconomyConfig = typeof economyConfig.$inferSelect;
export type EconomyBalance = typeof economyBalances.$inferSelect;
export type ShopItem = typeof shopItems.$inferSelect;
export type Autoresponder = typeof autoresponders.$inferSelect;
