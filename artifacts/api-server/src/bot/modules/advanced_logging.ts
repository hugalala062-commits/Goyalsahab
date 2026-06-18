import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  TextChannel,
  Guild,
  AuditLogEvent,
  GuildMember,
  User,
  VoiceState,
  Message,
  PartialMessage,
  Invite,
} from "discord.js";
import { db } from "@workspace/db";
import { logConfig } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

const inviteCache = new Map<string, Map<string, number>>();
const recentDeletions = new Map<string, number[]>();

async function getLogChannel(
  guild: Guild,
  type: "mod" | "message" | "server" | "member" | "voice",
): Promise<TextChannel | null> {
  const cfg = await db
    .select()
    .from(logConfig)
    .where(eq(logConfig.guildId, guild.id))
    .limit(1);
  if (!cfg[0]) return null;

  const channelId =
    type === "mod" ? cfg[0].modLogsChannelId :
    type === "message" ? cfg[0].messageLogsChannelId :
    type === "server" ? cfg[0].serverLogsChannelId :
    type === "member" ? cfg[0].memberLogsChannelId :
    cfg[0].voiceLogsChannelId;

  if (!channelId) return null;
  const ch = guild.channels.cache.get(channelId);
  return ch instanceof TextChannel ? ch : null;
}

async function send(
  guild: Guild,
  type: "mod" | "message" | "server" | "member" | "voice",
  embed: EmbedBuilder,
): Promise<void> {
  const ch = await getLogChannel(guild, type);
  if (!ch) return;
  await ch.send({ embeds: [embed] }).catch(() => null);
}

async function cacheGuildInvites(guild: Guild): Promise<void> {
  try {
    const invites = await guild.invites.fetch();
    const map = new Map<string, number>();
    invites.forEach((inv) => map.set(inv.code, inv.uses ?? 0));
    inviteCache.set(guild.id, map);
  } catch {
    // Missing permissions
  }
}

function checkAntiNuke(guildId: string): boolean {
  const now = Date.now();
  const deletions = recentDeletions.get(guildId) ?? [];
  deletions.push(now);
  const recent = deletions.filter((t) => now - t < 60_000);
  recentDeletions.set(guildId, recent);
  return recent.length >= 3;
}

export function registerAdvancedLoggingHandlers(client: Client): void {
  // ── Cache invites on ready & guild join ──
  client.on("ready", async () => {
    for (const [, guild] of client.guilds.cache) {
      await cacheGuildInvites(guild);
    }
  });

  client.on("guildCreate", async (guild) => {
    await cacheGuildInvites(guild);
  });

  client.on("inviteCreate", (invite: Invite) => {
    if (!invite.guild) return;
    const map = inviteCache.get(invite.guild.id) ?? new Map();
    map.set(invite.code, 0);
    inviteCache.set(invite.guild.id, map);
  });

  // ── MESSAGE LOGS ──
  client.on("messageDelete", async (message: Message | PartialMessage) => {
    if (!message.guild || message.author?.bot) return;
    const ch = await getLogChannel(message.guild, "message");
    if (!ch) return;

    const embed = new EmbedBuilder()
      .setColor(Colors.Red)
      .setTitle("🗑️ Message Deleted")
      .addFields(
        { name: "Author", value: message.author ? `<@${message.author.id}> (${message.author.tag})` : "Unknown", inline: true },
        { name: "Channel", value: `<#${message.channel.id}>`, inline: true },
        { name: "Content", value: message.content?.slice(0, 1000) || "*No text content*" },
      )
      .setTimestamp();

    if (message.attachments?.size) {
      embed.addFields({
        name: "Attachments",
        value: message.attachments.map((a) => a.url).join("\n").slice(0, 500),
      });
    }

    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("messageUpdate", async (oldMsg: Message | PartialMessage, newMsg: Message | PartialMessage) => {
    if (!newMsg.guild || newMsg.author?.bot) return;
    if (oldMsg.content === newMsg.content) return;
    const ch = await getLogChannel(newMsg.guild, "message");
    if (!ch) return;

    const embed = new EmbedBuilder()
      .setColor(Colors.Yellow)
      .setTitle("✏️ Message Edited")
      .setURL(newMsg.url)
      .addFields(
        { name: "Author", value: `<@${newMsg.author!.id}> (${newMsg.author!.tag})`, inline: true },
        { name: "Channel", value: `<#${newMsg.channel.id}>`, inline: true },
        { name: "Before", value: (oldMsg.content?.slice(0, 500)) || "*Unknown*" },
        { name: "After", value: (newMsg.content?.slice(0, 500)) || "*Unknown*" },
      )
      .setTimestamp();

    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  // ── MEMBER LOGS ──
  client.on("guildMemberAdd", async (member: GuildMember) => {
    const ch = await getLogChannel(member.guild, "member");
    if (!ch) return;

    const accountAgeDays = Math.floor(
      (Date.now() - member.user.createdTimestamp) / 86_400_000,
    );
    const isNewAccount = accountAgeDays < 7;

    let usedInvite = "Unknown";
    try {
      const oldCache = inviteCache.get(member.guild.id) ?? new Map();
      const newInvites = await member.guild.invites.fetch();
      for (const [code, inv] of newInvites) {
        const oldUses = oldCache.get(code) ?? 0;
        if ((inv.uses ?? 0) > oldUses) {
          usedInvite = `\`${code}\` by <@${inv.inviter?.id ?? "Unknown"}>`;
          break;
        }
      }
      await cacheGuildInvites(member.guild);
    } catch {
      // No invite permissions
    }

    const embed = new EmbedBuilder()
      .setColor(isNewAccount ? Colors.Orange : Colors.Green)
      .setTitle(isNewAccount ? "⚠️ New Member Joined (New Account)" : "✅ Member Joined")
      .setThumbnail(member.user.displayAvatarURL())
      .addFields(
        { name: "User", value: `<@${member.id}> (${member.user.tag})`, inline: true },
        { name: "ID", value: member.id, inline: true },
        { name: "Account Age", value: `${accountAgeDays} days${isNewAccount ? " ⚠️" : ""}`, inline: true },
        { name: "Invite Used", value: usedInvite },
        { name: "Member Count", value: String(member.guild.memberCount), inline: true },
        { name: "Joined Discord", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
      )
      .setTimestamp();

    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("guildMemberRemove", async (member) => {
    const ch = await getLogChannel(member.guild, "member");
    if (!ch) return;

    const embed = new EmbedBuilder()
      .setColor(Colors.Red)
      .setTitle("🚪 Member Left")
      .setThumbnail(member.user.displayAvatarURL())
      .addFields(
        { name: "User", value: `<@${member.id}> (${member.user.tag})`, inline: true },
        { name: "ID", value: member.id, inline: true },
        { name: "Roles", value: member.roles.cache.filter((r) => r.id !== member.guild.roles.everyone.id).map((r) => `<@&${r.id}>`).join(" ") || "None" },
        { name: "Member Count", value: String(member.guild.memberCount), inline: true },
      )
      .setTimestamp();

    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("guildMemberUpdate", async (oldMember, newMember) => {
    const ch = await getLogChannel(newMember.guild, "member");
    if (!ch) return;

    if (oldMember.nickname !== newMember.nickname) {
      const embed = new EmbedBuilder()
        .setColor(Colors.Blue)
        .setTitle("📝 Nickname Changed")
        .addFields(
          { name: "User", value: `<@${newMember.id}> (${newMember.user.tag})`, inline: true },
          { name: "Before", value: oldMember.nickname ?? "*(none)*", inline: true },
          { name: "After", value: newMember.nickname ?? "*(removed)*", inline: true },
        )
        .setTimestamp();
      await ch.send({ embeds: [embed] }).catch(() => null);
    }

    const addedRoles = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
    const removedRoles = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));

    if (addedRoles.size || removedRoles.size) {
      const embed = new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("🏷️ Member Roles Updated")
        .addFields(
          { name: "User", value: `<@${newMember.id}> (${newMember.user.tag})`, inline: true },
          ...(addedRoles.size ? [{ name: "Roles Added", value: addedRoles.map((r) => `<@&${r.id}>`).join(" ") }] : []),
          ...(removedRoles.size ? [{ name: "Roles Removed", value: removedRoles.map((r) => `<@&${r.id}>`).join(" ") }] : []),
        )
        .setTimestamp();
      await ch.send({ embeds: [embed] }).catch(() => null);
    }
  });

  client.on("userUpdate", async (oldUser: User, newUser: User) => {
    for (const [, guild] of client.guilds.cache) {
      const member = guild.members.cache.get(newUser.id);
      if (!member) continue;
      const ch = await getLogChannel(guild, "member");
      if (!ch) continue;

      if (oldUser.username !== newUser.username) {
        const embed = new EmbedBuilder()
          .setColor(Colors.Orange)
          .setTitle("👤 Username Changed")
          .addFields(
            { name: "User", value: `<@${newUser.id}>`, inline: true },
            { name: "Before", value: oldUser.tag, inline: true },
            { name: "After", value: newUser.tag, inline: true },
          )
          .setTimestamp();
        await ch.send({ embeds: [embed] }).catch(() => null);
      }

      if (oldUser.avatar !== newUser.avatar) {
        const embed = new EmbedBuilder()
          .setColor(Colors.Blurple)
          .setTitle("🖼️ Avatar Changed")
          .addFields({ name: "User", value: `<@${newUser.id}> (${newUser.tag})` })
          .setImage(newUser.displayAvatarURL({ size: 256 }))
          .setTimestamp();
        await ch.send({ embeds: [embed] }).catch(() => null);
      }
      break;
    }
  });

  // ── VOICE LOGS ──
  client.on("voiceStateUpdate", async (oldState: VoiceState, newState: VoiceState) => {
    if (!newState.guild || newState.member?.user.bot) return;
    const ch = await getLogChannel(newState.guild, "voice");
    if (!ch) return;

    const user = `<@${newState.member!.id}> (${newState.member!.user.tag})`;

    if (!oldState.channelId && newState.channelId) {
      await ch.send({ embeds: [new EmbedBuilder().setColor(Colors.Green).setTitle("🔊 Joined Voice").addFields({ name: "User", value: user, inline: true }, { name: "Channel", value: `<#${newState.channelId}>`, inline: true }).setTimestamp()] }).catch(() => null);
    } else if (oldState.channelId && !newState.channelId) {
      await ch.send({ embeds: [new EmbedBuilder().setColor(Colors.Red).setTitle("🔇 Left Voice").addFields({ name: "User", value: user, inline: true }, { name: "Channel", value: `<#${oldState.channelId}>`, inline: true }).setTimestamp()] }).catch(() => null);
    } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
      await ch.send({ embeds: [new EmbedBuilder().setColor(Colors.Yellow).setTitle("🔀 Switched Voice Channel").addFields({ name: "User", value: user }, { name: "From", value: `<#${oldState.channelId}>`, inline: true }, { name: "To", value: `<#${newState.channelId}>`, inline: true }).setTimestamp()] }).catch(() => null);
    }

    if (!oldState.streaming && newState.streaming) {
      await ch.send({ embeds: [new EmbedBuilder().setColor(Colors.Purple).setTitle("📺 Started Streaming").addFields({ name: "User", value: user, inline: true }, { name: "Channel", value: `<#${newState.channelId!}>`, inline: true }).setTimestamp()] }).catch(() => null);
    }
  });

  // ── SERVER LOGS (Anti-Nuke) ──
  client.on("roleCreate", async (role) => {
    const ch = await getLogChannel(role.guild, "server");
    if (!ch) return;
    const embed = new EmbedBuilder().setColor(Colors.Green).setTitle("✅ Role Created").addFields({ name: "Role", value: `<@&${role.id}> (${role.name})`, inline: true }, { name: "Color", value: role.hexColor, inline: true }).setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("roleDelete", async (role) => {
    const ch = await getLogChannel(role.guild, "server");
    if (!ch) return;
    const isNuke = checkAntiNuke(role.guild.id);
    const embed = new EmbedBuilder()
      .setColor(isNuke ? Colors.Red : Colors.Orange)
      .setTitle(isNuke ? "🚨 ROLE DELETED — POSSIBLE NUKE DETECTED" : "❌ Role Deleted")
      .addFields({ name: "Role", value: role.name }, { name: "ID", value: role.id })
      .setTimestamp();
    if (isNuke) embed.setDescription("⚠️ **Multiple roles/channels deleted in rapid succession. Possible rogue admin or raid!**");
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("roleUpdate", async (oldRole, newRole) => {
    const ch = await getLogChannel(newRole.guild, "server");
    if (!ch) return;

    const changes: { name: string; value: string }[] = [];
    if (oldRole.name !== newRole.name) changes.push({ name: "Name", value: `\`${oldRole.name}\` → \`${newRole.name}\`` });
    if (oldRole.hexColor !== newRole.hexColor) changes.push({ name: "Color", value: `\`${oldRole.hexColor}\` → \`${newRole.hexColor}\`` });
    if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) changes.push({ name: "Permissions", value: "Permission bitfield changed — check audit log" });

    if (!changes.length) return;
    const embed = new EmbedBuilder().setColor(Colors.Yellow).setTitle("🔧 Role Updated").addFields({ name: "Role", value: `<@&${newRole.id}>` }, ...changes).setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("channelCreate", async (channel) => {
    if (!("guild" in channel)) return;
    const ch = await getLogChannel(channel.guild, "server");
    if (!ch) return;
    const embed = new EmbedBuilder().setColor(Colors.Green).setTitle("✅ Channel Created").addFields({ name: "Channel", value: `<#${channel.id}> (${channel.name})`, inline: true }, { name: "Type", value: String(channel.type), inline: true }).setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("channelDelete", async (channel) => {
    if (!("guild" in channel)) return;
    const ch = await getLogChannel(channel.guild, "server");
    if (!ch) return;
    const isNuke = checkAntiNuke(channel.guild.id);
    const embed = new EmbedBuilder()
      .setColor(isNuke ? Colors.Red : Colors.Orange)
      .setTitle(isNuke ? "🚨 CHANNEL DELETED — POSSIBLE NUKE DETECTED" : "❌ Channel Deleted")
      .addFields({ name: "Channel", value: channel.name }, { name: "ID", value: channel.id })
      .setTimestamp();
    if (isNuke) embed.setDescription("⚠️ **Multiple channels/roles deleted rapidly. Possible rogue admin or raid!**");
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("channelUpdate", async (oldChannel, newChannel) => {
    if (!("guild" in newChannel) || !("guild" in oldChannel)) return;
    const ch = await getLogChannel(newChannel.guild, "server");
    if (!ch) return;

    const changes: { name: string; value: string }[] = [];
    if (oldChannel.name !== newChannel.name) changes.push({ name: "Name", value: `\`${oldChannel.name}\` → \`${newChannel.name}\`` });
    if ("topic" in oldChannel && "topic" in newChannel && oldChannel.topic !== newChannel.topic) {
      changes.push({ name: "Topic", value: `Before: ${oldChannel.topic || "*(none)*"}\nAfter: ${newChannel.topic || "*(removed)*"}` });
    }

    if (!changes.length) return;
    const embed = new EmbedBuilder().setColor(Colors.Yellow).setTitle("🔧 Channel Updated").addFields({ name: "Channel", value: `<#${newChannel.id}>` }, ...changes).setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });

  client.on("guildUpdate", async (oldGuild, newGuild) => {
    const ch = await getLogChannel(newGuild, "server");
    if (!ch) return;
    const changes: { name: string; value: string }[] = [];
    if (oldGuild.name !== newGuild.name) changes.push({ name: "Name", value: `\`${oldGuild.name}\` → \`${newGuild.name}\`` });
    if (oldGuild.icon !== newGuild.icon) changes.push({ name: "Icon", value: "Server icon was changed" });
    if (!changes.length) return;
    const embed = new EmbedBuilder().setColor(Colors.Yellow).setTitle("🔧 Server Updated").addFields(...changes).setTimestamp();
    await ch.send({ embeds: [embed] }).catch(() => null);
  });
}

export async function handleLogSetup(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();
  const channel = interaction.options.getChannel("channel", true);

  const fieldMap: Record<string, Partial<typeof logConfig.$inferInsert>> = {
    mod: { modLogsChannelId: channel.id },
    messages: { messageLogsChannelId: channel.id },
    server: { serverLogsChannelId: channel.id },
    members: { memberLogsChannelId: channel.id },
    voice: { voiceLogsChannelId: channel.id },
  };

  const values = fieldMap[sub];
  if (!values) return;

  await db
    .insert(logConfig)
    .values({ guildId: interaction.guild.id, ...values })
    .onConflictDoUpdate({ target: logConfig.guildId, set: { ...values, updatedAt: new Date() } });

  const labels: Record<string, string> = {
    mod: "Mod Actions (#mod-logs)",
    messages: "Message Events (#message-logs)",
    server: "Server Changes & Anti-Nuke (#server-logs)",
    members: "Member Join/Leave & Invites (#member-logs)",
    voice: "Voice Channel Activity",
  };

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Log Channel Set")
        .setDescription(`**${labels[sub]}** will now be logged in <#${channel.id}>.`),
    ],
  });
}

export async function handleLogStatus(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;

  const cfg = await db
    .select()
    .from(logConfig)
    .where(eq(logConfig.guildId, interaction.guild.id))
    .limit(1);

  const c = cfg[0];
  const fmt = (id: string | null | undefined) => id ? `<#${id}>` : "*(not set)*";

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Logging Configuration")
        .addFields(
          { name: "🔨 Mod Logs", value: fmt(c?.modLogsChannelId), inline: true },
          { name: "💬 Message Logs", value: fmt(c?.messageLogsChannelId), inline: true },
          { name: "🏛️ Server Logs", value: fmt(c?.serverLogsChannelId), inline: true },
          { name: "👥 Member Logs", value: fmt(c?.memberLogsChannelId), inline: true },
          { name: "🔊 Voice Logs", value: fmt(c?.voiceLogsChannelId), inline: true },
        )
        .setFooter({ text: "Use /logsetup <type> to configure channels" }),
    ],
    ephemeral: true,
  });
}
