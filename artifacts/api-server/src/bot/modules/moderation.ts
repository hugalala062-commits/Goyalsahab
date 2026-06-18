import {
  Client,
  Guild,
  GuildMember,
  Message,
  PermissionFlagsBits,
  EmbedBuilder,
  Colors,
  ChatInputCommandInteraction,
  TextChannel,
} from "discord.js";
import { db } from "@workspace/db";
import {
  modLogs,
  mutedUsers,
  customCommands,
  automodFilters,
  guildSettings,
  userWarnings,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

async function getLogChannel(
  guild: Guild,
): Promise<TextChannel | null> {
  const settings = await db
    .select()
    .from(guildSettings)
    .where(eq(guildSettings.guildId, guild.id))
    .limit(1);
  if (!settings[0]?.logChannelId) return null;
  const ch = guild.channels.cache.get(settings[0].logChannelId);
  return ch instanceof TextChannel ? ch : null;
}

async function logAction(
  guild: Guild,
  action: string,
  color: number,
  fields: { name: string; value: string }[],
): Promise<void> {
  const ch = await getLogChannel(guild);
  if (!ch) return;
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`Moderation: ${action}`)
    .addFields(fields)
    .setTimestamp();
  await ch.send({ embeds: [embed] }).catch(() => null);
}

export function registerModerationHandlers(client: Client): void {
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;

    const guildId = message.guild.id;
    const content = message.content.toLowerCase();

    const filters = await db
      .select()
      .from(automodFilters)
      .where(eq(automodFilters.guildId, guildId));

    for (const filter of filters) {
      if (content.includes(filter.word.toLowerCase())) {
        await message.delete().catch(() => null);
        await message
          .channel
          .send(
            `<@${message.author.id}> Your message was removed for containing a blocked word.`,
          )
          .then((m) => setTimeout(() => m.delete().catch(() => null), 5000));

        const logCh = await getLogChannel(message.guild);
        if (logCh) {
          const embed = new EmbedBuilder()
            .setColor(Colors.Orange)
            .setTitle("AutoMod: Blocked Word Detected")
            .addFields(
              { name: "User", value: `<@${message.author.id}>` },
              {
                name: "Channel",
                value: `<#${message.channel.id}>`,
              },
              { name: "Triggered Word", value: `\`${filter.word}\`` },
            )
            .setTimestamp();
          await logCh.send({ embeds: [embed] }).catch(() => null);
        }
        return;
      }
    }

    const settings = await db
      .select()
      .from(guildSettings)
      .where(eq(guildSettings.guildId, guildId))
      .limit(1);

    if (settings[0]?.antiMassMentions) {
      const mentionCount = message.mentions.users.size + message.mentions.roles.size;
      if (mentionCount >= 5) {
        await message.delete().catch(() => null);
        await message.channel
          .send(
            `<@${message.author.id}> Mass mentions are not allowed.`,
          )
          .then((m) => setTimeout(() => m.delete().catch(() => null), 5000));
      }
    }

    const cmds = await db
      .select()
      .from(customCommands)
      .where(eq(customCommands.guildId, guildId));
    for (const cmd of cmds) {
      if (
        message.content.toLowerCase() === `!${cmd.name.toLowerCase()}` ||
        message.content.toLowerCase().startsWith(`!${cmd.name.toLowerCase()} `)
      ) {
        await message.channel.send(cmd.response);
        return;
      }
    }
  });

  client.on("messageDelete", async (message) => {
    if (!message.guild || message.author?.bot) return;
    const logCh = await getLogChannel(message.guild);
    if (!logCh) return;
    const embed = new EmbedBuilder()
      .setColor(Colors.Yellow)
      .setTitle("Message Deleted")
      .addFields(
        {
          name: "Author",
          value: message.author
            ? `<@${message.author.id}>`
            : "Unknown",
        },
        {
          name: "Channel",
          value: `<#${message.channel.id}>`,
        },
        {
          name: "Content",
          value: message.content?.slice(0, 1024) || "*No content*",
        },
      )
      .setTimestamp();
    await logCh.send({ embeds: [embed] }).catch(() => null);
  });
}

export async function handleBan(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)
  ) {
    await interaction.reply({
      content: "You do not have permission to ban members.",
      ephemeral: true,
    });
    return;
  }
  const target = interaction.options.getMember("user") as GuildMember | null;
  const reason = interaction.options.getString("reason") ?? "No reason provided";
  if (!target) {
    await interaction.reply({ content: "Member not found.", ephemeral: true });
    return;
  }
  await target.ban({ reason });
  await db.insert(modLogs).values({
    guildId: interaction.guild.id,
    userId: target.id,
    moderatorId: interaction.user.id,
    action: "ban",
    reason,
  });
  await logAction(interaction.guild, "Ban", Colors.Red, [
    { name: "User", value: `<@${target.id}>` },
    { name: "Moderator", value: `<@${interaction.user.id}>` },
    { name: "Reason", value: reason },
  ]);
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Red)
        .setDescription(`**${target.user.tag}** has been banned. Reason: ${reason}`),
    ],
  });
}

export async function handleKick(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.KickMembers)
  ) {
    await interaction.reply({
      content: "You do not have permission to kick members.",
      ephemeral: true,
    });
    return;
  }
  const target = interaction.options.getMember("user") as GuildMember | null;
  const reason = interaction.options.getString("reason") ?? "No reason provided";
  if (!target) {
    await interaction.reply({ content: "Member not found.", ephemeral: true });
    return;
  }
  await target.kick(reason);
  await db.insert(modLogs).values({
    guildId: interaction.guild.id,
    userId: target.id,
    moderatorId: interaction.user.id,
    action: "kick",
    reason,
  });
  await logAction(interaction.guild, "Kick", Colors.Orange, [
    { name: "User", value: `<@${target.id}>` },
    { name: "Moderator", value: `<@${interaction.user.id}>` },
    { name: "Reason", value: reason },
  ]);
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Orange)
        .setDescription(`**${target.user.tag}** has been kicked. Reason: ${reason}`),
    ],
  });
}

export async function handleMute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)
  ) {
    await interaction.reply({
      content: "You do not have permission to mute members.",
      ephemeral: true,
    });
    return;
  }
  const target = interaction.options.getMember("user") as GuildMember | null;
  const durationMins = interaction.options.getInteger("duration") ?? 10;
  const reason = interaction.options.getString("reason") ?? "No reason provided";
  if (!target) {
    await interaction.reply({ content: "Member not found.", ephemeral: true });
    return;
  }
  const mutedUntil = new Date(Date.now() + durationMins * 60 * 1000);
  await target.timeout(durationMins * 60 * 1000, reason);
  await db.insert(mutedUsers).values({
    guildId: interaction.guild.id,
    userId: target.id,
    mutedUntil,
    reason,
  });
  await db.insert(modLogs).values({
    guildId: interaction.guild.id,
    userId: target.id,
    moderatorId: interaction.user.id,
    action: "mute",
    reason,
    duration: `${durationMins}m`,
  });
  await logAction(interaction.guild, "Mute", Colors.Yellow, [
    { name: "User", value: `<@${target.id}>` },
    { name: "Moderator", value: `<@${interaction.user.id}>` },
    { name: "Duration", value: `${durationMins} minutes` },
    { name: "Reason", value: reason },
  ]);
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Yellow)
        .setDescription(
          `**${target.user.tag}** has been muted for ${durationMins} minutes. Reason: ${reason}`,
        ),
    ],
  });
}

export async function handleUnmute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getMember("user") as GuildMember | null;
  if (!target) {
    await interaction.reply({ content: "Member not found.", ephemeral: true });
    return;
  }
  await target.timeout(null);
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`**${target.user.tag}** has been unmuted.`),
    ],
  });
}

export async function handleWarn(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)
  ) {
    await interaction.reply({
      content: "You do not have permission to warn members.",
      ephemeral: true,
    });
    return;
  }
  const target = interaction.options.getMember("user") as GuildMember | null;
  const reason = interaction.options.getString("reason") ?? "No reason provided";
  if (!target) {
    await interaction.reply({ content: "Member not found.", ephemeral: true });
    return;
  }
  await db.insert(userWarnings).values({
    guildId: interaction.guild.id,
    userId: target.id,
    moderatorId: interaction.user.id,
    reason,
  });
  await db.insert(modLogs).values({
    guildId: interaction.guild.id,
    userId: target.id,
    moderatorId: interaction.user.id,
    action: "warn",
    reason,
  });
  await target.send(
    `You have been warned in **${interaction.guild.name}**: ${reason}`,
  ).catch(() => null);
  await logAction(interaction.guild, "Warn", Colors.Yellow, [
    { name: "User", value: `<@${target.id}>` },
    { name: "Moderator", value: `<@${interaction.user.id}>` },
    { name: "Reason", value: reason },
  ]);
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Yellow)
        .setDescription(`**${target.user.tag}** has been warned. Reason: ${reason}`),
    ],
  });
}

export async function handlePurge(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You do not have permission to manage messages.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const amount = Math.min(100, Math.max(1, interaction.options.getInteger("amount") ?? 10));
  const filterUser = interaction.options.getUser("user");
  const botsOnly = interaction.options.getBoolean("bots") ?? false;
  const channel = interaction.channel as TextChannel;

  if (!filterUser && !botsOnly) {
    const deleted = await channel.bulkDelete(amount, true);
    await interaction.editReply({
      embeds: [new EmbedBuilder().setColor(Colors.Blurple).setDescription(`🗑️ Deleted **${deleted.size}** messages.`)],
    });
    return;
  }

  // Fetch more messages to find enough matching ones
  const fetched = await channel.messages.fetch({ limit: 100 });
  let filtered = fetched.filter((m) => {
    const withinAge = Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000;
    if (!withinAge) return false;
    if (botsOnly) return m.author.bot;
    if (filterUser) return m.author.id === filterUser.id;
    return true;
  });

  // Only take up to the requested amount
  const toDelete = [...filtered.values()].slice(0, amount);
  if (!toDelete.length) {
    await interaction.editReply({ content: "No matching messages found within the last 14 days." });
    return;
  }

  const ids = toDelete.map((m) => m.id);
  const deleted = await channel.bulkDelete(ids, true);

  const label = botsOnly ? "bot" : filterUser ? `${filterUser.username}'s` : "";
  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setDescription(`🗑️ Deleted **${deleted.size}** ${label} messages.`),
    ],
  });
}

export async function handleSetLog(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }
  const channel = interaction.options.getChannel("channel");
  if (!channel) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }
  await db
    .insert(guildSettings)
    .values({ guildId: interaction.guild.id, logChannelId: channel.id })
    .onConflictDoUpdate({
      target: guildSettings.guildId,
      set: { logChannelId: channel.id },
    });
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Log channel set to <#${channel.id}>.`),
    ],
  });
}

export async function handleAddCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }
  const name = interaction.options.getString("name", true).toLowerCase();
  const response = interaction.options.getString("response", true);
  await db.insert(customCommands).values({
    guildId: interaction.guild.id,
    name,
    response,
  });
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Custom command \`!${name}\` created.`),
    ],
  });
}

export async function handleDelCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }
  const name = interaction.options.getString("name", true).toLowerCase();
  await db
    .delete(customCommands)
    .where(
      and(
        eq(customCommands.guildId, interaction.guild.id),
        eq(customCommands.name, name),
      ),
    );
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Custom command \`!${name}\` deleted.`),
    ],
  });
}

export async function handleAutomodAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }
  const word = interaction.options.getString("word", true).toLowerCase();
  await db.insert(automodFilters).values({
    guildId: interaction.guild.id,
    word,
  });
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Word \`${word}\` added to automod filter.`),
    ],
  });
}

export async function handleAutomodRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const word = interaction.options.getString("word", true).toLowerCase();
  await db
    .delete(automodFilters)
    .where(
      and(
        eq(automodFilters.guildId, interaction.guild.id),
        eq(automodFilters.word, word),
      ),
    );
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Word \`${word}\` removed from automod filter.`),
    ],
  });
}

export async function handleModLogs(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user", true);
  const logs = await db
    .select()
    .from(modLogs)
    .where(
      and(
        eq(modLogs.guildId, interaction.guild.id),
        eq(modLogs.userId, target.id),
      ),
    )
    .limit(10);

  if (!logs.length) {
    await interaction.reply({
      content: `No moderation history for **${target.tag}**.`,
      ephemeral: true,
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle(`Mod Logs — ${target.tag}`)
    .setDescription(
      logs
        .map(
          (l) =>
            `**${l.action.toUpperCase()}** — ${l.reason ?? "No reason"} (by <@${l.moderatorId}>)`,
        )
        .join("\n"),
    );
  await interaction.reply({ embeds: [embed], ephemeral: true });
}
