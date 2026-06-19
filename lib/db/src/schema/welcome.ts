import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const welcomeConfig = pgTable("welcome_config", {
  guildId: text("guild_id").primaryKey(),
  // Welcome
  welcomeChannelId: text("welcome_channel_id"),
  welcomeMessage: text("welcome_message").default(
    "Welcome {mention} to **{server}**! You are member **#{membercount}**. 🎉",
  ),
  welcomeEmbedColor: text("welcome_embed_color").default("#5865F2"),
  welcomeEmbedTitle: text("welcome_embed_title"),
  welcomeEmbedImage: text("welcome_embed_image"),
  welcomeEmbedFooter: text("welcome_embed_footer"),
  welcomeShowAvatar: boolean("welcome_show_avatar").default(true),
  welcomeEnabled: boolean("welcome_enabled").default(false),
  // DM welcome
  welcomeDmEnabled: boolean("welcome_dm_enabled").default(false),
  welcomeDmMessage: text("welcome_dm_message"),
  // Farewell
  farewellChannelId: text("farewell_channel_id"),
  farewellMessage: text("farewell_message").default("{user} has left the server. 👋"),
  farewellEmbedColor: text("farewell_embed_color").default("#F04747"),
  farewellEnabled: boolean("farewell_enabled").default(false),
  // Ban log message
  banChannelId: text("ban_channel_id"),
  banEnabled: boolean("ban_enabled").default(false),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type WelcomeConfig = typeof welcomeConfig.$inferSelect;
