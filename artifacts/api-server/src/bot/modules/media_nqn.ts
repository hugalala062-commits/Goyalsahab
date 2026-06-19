import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  Message,
  TextChannel,
  Webhook,
} from "discord.js";
import { db } from "@workspace/db";
import { mediaOnlyChannels, nqnConfig } from "@workspace/db";
import { eq, and } from "drizzle-orm";

// Webhook cache: channelId → Webhook
const webhookCache = new Map<string, Webhook>();

async function getOrCreateWebhook(channel: TextChannel): Promise<Webhook | null> {
  if (webhookCache.has(channel.id)) return webhookCache.get(channel.id)!;
  try {
    const hooks = await channel.fetchWebhooks();
    let hook = hooks.find((h) => h.name === "NQN Emotes" && h.owner);
    if (!hook) {
      hook = await channel.createWebhook({ name: "NQN Emotes", reason: "NQN emoji replacement" });
    }
    webhookCache.set(channel.id, hook);
    return hook;
  } catch {
    return null;
  }
}

function resolveEmoji(client: Client, name: string): string | null {
  const emoji = client.emojis.cache.find((e) => e.name?.toLowerCase() === name.toLowerCase());
  if (!emoji) return null;
  return emoji.toString(); // <:name:id> or <a:name:id>
}

export function registerMediaNqnHandlers(client: Client): void {
  client.on("messageCreate", async (message: Message) => {
    if (message.author.bot || !message.guild || !message.channel.isTextBased()) return;

    // ── NQN emoji replacement ──
    const nqnRows = await db
      .select()
      .from(nqnConfig)
      .where(eq(nqnConfig.guildId, message.guild.id))
      .limit(1);

    const nqnEnabled = nqnRows[0]?.enabled ?? false;

    if (nqnEnabled && /:([a-zA-Z0-9_]+):/.test(message.content)) {
      const pattern = /:([a-zA-Z0-9_]+):/g;
      let newContent = message.content;
      let changed = false;

      for (const match of message.content.matchAll(pattern)) {
        const emojiName = match[1]!;
        const resolved = resolveEmoji(client, emojiName);
        if (resolved) {
          newContent = newContent.replace(match[0], resolved);
          changed = true;
        }
      }

      if (changed) {
        const channel = message.channel as TextChannel;
        const hook = await getOrCreateWebhook(channel);
        if (hook) {
          await message.delete().catch(() => null);
          await hook.send({
            content: newContent,
            username: message.member?.displayName ?? message.author.username,
            avatarURL: message.author.displayAvatarURL(),
            allowedMentions: { parse: [] },
          }).catch(() => null);
          return;
        }
      }
    }

    // ── Message quoting (paste a message link → show preview) ──
    if (nqnEnabled) {
      const linkRegex = /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/g;
      for (const match of message.content.matchAll(linkRegex)) {
        const [, guildId, channelId, messageId] = match;
        if (guildId !== message.guild.id) continue;
        try {
          const targetChannel = message.guild.channels.cache.get(channelId!) as TextChannel | undefined;
          if (!targetChannel) continue;
          const quoted = await targetChannel.messages.fetch(messageId!);
          const embed = new EmbedBuilder()
            .setColor(Colors.DarkButNotBlack)
            .setAuthor({ name: quoted.author.username, iconURL: quoted.author.displayAvatarURL() })
            .setDescription(quoted.content || "*[No text content]*")
            .addFields({ name: "Source", value: `[Jump to message](${quoted.url})`, inline: true })
            .setTimestamp(quoted.createdAt);
          if ("send" in message.channel) await (message.channel as import("discord.js").TextChannel).send({ embeds: [embed] }).catch(() => null);
        } catch {
          // ignore
        }
      }
    }

    // ── Media-only channel enforcement ──
    const mediaRows = await db
      .select()
      .from(mediaOnlyChannels)
      .where(
        and(
          eq(mediaOnlyChannels.guildId, message.guild.id),
          eq(mediaOnlyChannels.channelId, message.channelId),
        ),
      )
      .limit(1);

    if (mediaRows[0]) {
      const hasMedia =
        message.attachments.size > 0 ||
        message.embeds.length > 0 ||
        /https?:\/\//.test(message.content);

      if (!hasMedia) {
        await message.delete().catch(() => null);
        const warning = "send" in message.channel
          ? await (message.channel as import("discord.js").TextChannel).send({ content: `<@${message.author.id}> This channel is media-only! 📸` }).catch(() => null)
          : null;
        if (warning) setTimeout(() => warning.delete().catch(() => null), 5000);
      }
    }
  });
}

// ── /mediaonly add ──
export async function handleMediaOnlyAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel("channel", true);

  const exists = await db
    .select()
    .from(mediaOnlyChannels)
    .where(and(eq(mediaOnlyChannels.guildId, interaction.guild.id), eq(mediaOnlyChannels.channelId, channel.id)))
    .limit(1);

  if (exists[0]) {
    await interaction.reply({ content: `<#${channel.id}> is already media-only.`, ephemeral: true });
    return;
  }

  await db.insert(mediaOnlyChannels).values({ guildId: interaction.guild.id, channelId: channel.id });
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`<#${channel.id}> is now **media-only** 📸`)],
    ephemeral: true,
  });
}

// ── /mediaonly remove ──
export async function handleMediaOnlyRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel("channel", true);
  await db
    .delete(mediaOnlyChannels)
    .where(and(eq(mediaOnlyChannels.guildId, interaction.guild.id), eq(mediaOnlyChannels.channelId, channel.id)));

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`<#${channel.id}> is no longer media-only.`)],
    ephemeral: true,
  });
}

// ── /nqn enable ──
export async function handleNqnToggle(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const enabled = interaction.options.getBoolean("enabled", true);
  await db.insert(nqnConfig).values({ guildId: interaction.guild.id, enabled })
    .onConflictDoUpdate({ target: nqnConfig.guildId, set: { enabled, updatedAt: new Date() } });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(enabled ? Colors.Green : Colors.Orange)
        .setDescription(`NQN emoji replacement **${enabled ? "enabled" : "disabled"}**.${enabled ? "\nMembers can now use `:emoji_name:` to post external/animated emojis!" : ""}`),
    ],
    ephemeral: true,
  });
}
