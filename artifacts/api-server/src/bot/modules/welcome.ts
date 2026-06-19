import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  GuildMember,
} from "discord.js";
import { db } from "@workspace/db";
import { welcomeConfig } from "@workspace/db";
import { eq } from "drizzle-orm";

function replacePlaceholders(
  template: string,
  member: GuildMember,
): string {
  const guild = member.guild;
  return template
    .replace(/\{mention\}/g, `<@${member.id}>`)
    .replace(/\{user\}/g, member.user.username)
    .replace(/\{server\}/g, guild.name)
    .replace(/\{membercount\}/g, guild.memberCount.toString())
    .replace(/\{tag\}/g, member.user.tag);
}

async function getConfig(guildId: string) {
  const rows = await db.select().from(welcomeConfig).where(eq(welcomeConfig.guildId, guildId)).limit(1);
  return rows[0] ?? null;
}

export function registerWelcomeHandlers(client: Client): void {
  client.on("guildMemberAdd", async (member) => {
    const cfg = await getConfig(member.guild.id);
    if (!cfg) return;

    // Channel welcome
    if (cfg.welcomeEnabled && cfg.welcomeChannelId) {
      const ch = member.guild.channels.cache.get(cfg.welcomeChannelId);
      if (ch?.isTextBased()) {
        const color = cfg.welcomeEmbedColor
          ? parseInt(cfg.welcomeEmbedColor.replace("#", ""), 16) || Colors.Blurple
          : Colors.Blurple;
        const embed = new EmbedBuilder().setColor(color);
        if (cfg.welcomeEmbedTitle) embed.setTitle(replacePlaceholders(cfg.welcomeEmbedTitle, member));
        embed.setDescription(replacePlaceholders(cfg.welcomeMessage ?? "", member));
        if (cfg.welcomeShowAvatar) embed.setThumbnail(member.user.displayAvatarURL());
        if (cfg.welcomeEmbedImage) embed.setImage(cfg.welcomeEmbedImage);
        if (cfg.welcomeEmbedFooter) embed.setFooter({ text: replacePlaceholders(cfg.welcomeEmbedFooter, member) });
        embed.setTimestamp();
        await ch.send({ embeds: [embed] }).catch(() => null);
      }
    }

    // DM welcome
    if (cfg.welcomeDmEnabled && cfg.welcomeDmMessage) {
      const dmMsg = replacePlaceholders(cfg.welcomeDmMessage, member);
      await member.send(dmMsg).catch(() => null);
    }
  });

  client.on("guildMemberRemove", async (member) => {
    const cfg = await getConfig(member.guild.id);
    if (!cfg?.farewellEnabled || !cfg.farewellChannelId) return;
    const ch = member.guild.channels.cache.get(cfg.farewellChannelId);
    if (!ch?.isTextBased()) return;
    const color = cfg.farewellEmbedColor
      ? parseInt(cfg.farewellEmbedColor.replace("#", ""), 16) || Colors.Red
      : Colors.Red;
    const embed = new EmbedBuilder()
      .setColor(color)
      .setDescription(
        (cfg.farewellMessage ?? "{user} has left the server. 👋")
          .replace(/\{mention\}/g, `<@${member.id}>`)
          .replace(/\{user\}/g, member.user.username)
          .replace(/\{server\}/g, member.guild.name)
          .replace(/\{tag\}/g, member.user.tag),
      )
      .setThumbnail(member.user.displayAvatarURL())
      .setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("guildBanAdd", async (ban) => {
    const cfg = await getConfig(ban.guild.id);
    if (!cfg?.banEnabled || !cfg.banChannelId) return;
    const ch = ban.guild.channels.cache.get(cfg.banChannelId);
    if (!ch?.isTextBased()) return;
    const embed = new EmbedBuilder()
      .setColor(Colors.DarkRed)
      .setTitle("Member Banned")
      .setThumbnail(ban.user.displayAvatarURL())
      .addFields(
        { name: "User", value: `${ban.user.tag} (${ban.user.id})`, inline: true },
        { name: "Reason", value: ban.reason ?? "No reason provided", inline: true },
      )
      .setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });
}

// ── /welcome setup ──
export async function handleWelcomeSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const channel = interaction.options.getChannel("channel", true);
  const message = interaction.options.getString("message");
  const color = interaction.options.getString("color");
  const title = interaction.options.getString("title");
  const image = interaction.options.getString("image");
  const footer = interaction.options.getString("footer");
  const dmEnabled = interaction.options.getBoolean("dm");
  const dmMessage = interaction.options.getString("dm_message");

  await db.insert(welcomeConfig).values({
    guildId: interaction.guild.id,
    welcomeChannelId: channel.id,
    welcomeEnabled: true,
    ...(message && { welcomeMessage: message }),
    ...(color && { welcomeEmbedColor: color }),
    ...(title && { welcomeEmbedTitle: title }),
    ...(image && { welcomeEmbedImage: image }),
    ...(footer && { welcomeEmbedFooter: footer }),
    ...(dmEnabled !== null && { welcomeDmEnabled: dmEnabled }),
    ...(dmMessage && { welcomeDmMessage: dmMessage }),
  }).onConflictDoUpdate({
    target: welcomeConfig.guildId,
    set: {
      welcomeChannelId: channel.id,
      welcomeEnabled: true,
      ...(message && { welcomeMessage: message }),
      ...(color && { welcomeEmbedColor: color }),
      ...(title && { welcomeEmbedTitle: title }),
      ...(image && { welcomeEmbedImage: image }),
      ...(footer && { welcomeEmbedFooter: footer }),
      ...(dmEnabled !== null && { welcomeDmEnabled: dmEnabled }),
      ...(dmMessage && { welcomeDmMessage: dmMessage }),
      updatedAt: new Date(),
    },
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Welcome Message Configured ✅")
        .addFields(
          { name: "Channel", value: `<#${channel.id}>`, inline: true },
          { name: "DM", value: dmEnabled ? "Enabled" : "Disabled", inline: true },
        )
        .setDescription(
          `**Variables available in messages:**\n\`{mention}\` \`{user}\` \`{server}\` \`{membercount}\` \`{tag}\``,
        ),
    ],
    ephemeral: true,
  });
}

// ── /welcome test ──
export async function handleWelcomeTest(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const member = interaction.guild.members.cache.get(interaction.user.id);
  if (!member) return;
  const cfg = await getConfig(interaction.guild.id);
  if (!cfg?.welcomeEnabled) {
    await interaction.reply({ content: "Welcome messages are not configured yet.", ephemeral: true });
    return;
  }

  const color = cfg.welcomeEmbedColor
    ? parseInt(cfg.welcomeEmbedColor.replace("#", ""), 16) || Colors.Blurple
    : Colors.Blurple;
  const embed = new EmbedBuilder().setColor(color);
  if (cfg.welcomeEmbedTitle) embed.setTitle(replacePlaceholders(cfg.welcomeEmbedTitle, member));
  embed.setDescription(replacePlaceholders(cfg.welcomeMessage ?? "", member));
  if (cfg.welcomeShowAvatar) embed.setThumbnail(interaction.user.displayAvatarURL());
  if (cfg.welcomeEmbedImage) embed.setImage(cfg.welcomeEmbedImage);
  if (cfg.welcomeEmbedFooter) embed.setFooter({ text: replacePlaceholders(cfg.welcomeEmbedFooter, member) });
  embed.setTimestamp();

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

// ── /farewell setup ──
export async function handleFarewellSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel("channel", true);
  const message = interaction.options.getString("message");
  const color = interaction.options.getString("color");

  await db.insert(welcomeConfig).values({
    guildId: interaction.guild.id,
    farewellChannelId: channel.id,
    farewellEnabled: true,
    ...(message && { farewellMessage: message }),
    ...(color && { farewellEmbedColor: color }),
  }).onConflictDoUpdate({
    target: welcomeConfig.guildId,
    set: {
      farewellChannelId: channel.id,
      farewellEnabled: true,
      ...(message && { farewellMessage: message }),
      ...(color && { farewellEmbedColor: color }),
      updatedAt: new Date(),
    },
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Farewell Message Configured ✅")
        .setDescription(`Farewell messages will be sent to <#${channel.id}>.`),
    ],
    ephemeral: true,
  });
}

// ── /welcome disable / /farewell disable ──
export async function handleWelcomeDisable(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const type = interaction.options.getString("type", true);
  if (type === "welcome") {
    await db.insert(welcomeConfig).values({ guildId: interaction.guild.id, welcomeEnabled: false })
      .onConflictDoUpdate({ target: welcomeConfig.guildId, set: { welcomeEnabled: false } });
  } else {
    await db.insert(welcomeConfig).values({ guildId: interaction.guild.id, farewellEnabled: false })
      .onConflictDoUpdate({ target: welcomeConfig.guildId, set: { farewellEnabled: false } });
  }
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`${type === "welcome" ? "Welcome" : "Farewell"} messages disabled.`)],
    ephemeral: true,
  });
}
