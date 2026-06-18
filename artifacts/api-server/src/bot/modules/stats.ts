import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
  VoiceChannel,
  Guild,
} from "discord.js";
import { db } from "@workspace/db";
import { statChannels } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const STAT_LABELS: Record<string, string> = {
  members: "👥 Members",
  humans: "🧑 Humans",
  bots: "🤖 Bots",
  channels: "💬 Channels",
  roles: "🏷️ Roles",
  online: "🟢 Online",
};

async function getStatValue(guild: Guild, statType: string): Promise<string> {
  switch (statType) {
    case "members":
      return String(guild.memberCount);
    case "humans":
      return String(guild.members.cache.filter((m) => !m.user.bot).size);
    case "bots":
      return String(guild.members.cache.filter((m) => m.user.bot).size);
    case "channels":
      return String(guild.channels.cache.size);
    case "roles":
      return String(guild.roles.cache.size);
    case "online":
      return String(
        guild.members.cache.filter(
          (m) =>
            !m.user.bot &&
            m.presence != null &&
            m.presence.status !== "offline",
        ).size,
      );
    default:
      return "?";
  }
}

async function updateStatChannels(client: Client): Promise<void> {
  const all = await db.select().from(statChannels);

  for (const sc of all) {
    const guild = client.guilds.cache.get(sc.guildId);
    if (!guild) continue;

    const channel = guild.channels.cache.get(sc.channelId) as
      | VoiceChannel
      | undefined;
    if (!channel) {
      await db.delete(statChannels).where(eq(statChannels.id, sc.id));
      continue;
    }

    const value = await getStatValue(guild, sc.statType);
    const label = STAT_LABELS[sc.statType] ?? sc.statType;
    const newName = `${label}: ${value}`;

    if (channel.name !== newName) {
      await channel.setName(newName).catch(() => null);
      await db
        .update(statChannels)
        .set({ updatedAt: new Date() })
        .where(eq(statChannels.id, sc.id));
    }
  }
}

export function registerStatsHandlers(client: Client): void {
  client.on("ready", () => {
    setTimeout(() => updateStatChannels(client), 5000);
    setInterval(() => updateStatChannels(client), 5 * 60 * 1000);
  });

  client.on("guildMemberAdd", () => updateStatChannels(client));
  client.on("guildMemberRemove", () => updateStatChannels(client));
}

export async function handleStatCounterAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({
      content: "You need Manage Channels permission.",
      ephemeral: true,
    });
    return;
  }

  const statType = interaction.options.getString("type", true);
  const category = interaction.options.getChannel("category");

  if (!STAT_LABELS[statType]) {
    await interaction.reply({
      content: `Invalid stat type. Choose from: ${Object.keys(STAT_LABELS).join(", ")}`,
      ephemeral: true,
    });
    return;
  }

  const value = await getStatValue(interaction.guild, statType);
  const label = STAT_LABELS[statType]!;

  const channel = await interaction.guild.channels.create({
    name: `${label}: ${value}`,
    type: ChannelType.GuildVoice,
    parent: category?.id ?? undefined,
    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone,
        deny: [PermissionFlagsBits.Connect],
      },
    ],
    reason: `Stat counter: ${statType}`,
  });

  await db.insert(statChannels).values({
    guildId: interaction.guild.id,
    channelId: channel.id,
    statType,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Stat Counter Created")
        .setDescription(
          `Created **${label}: ${value}** counter.\nIt updates automatically every 5 minutes.`,
        ),
    ],
  });
}

export async function handleStatCounterRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({
      content: "You need Manage Channels permission.",
      ephemeral: true,
    });
    return;
  }

  const channelId = interaction.options.getString("channel_id", true);
  const channel = interaction.guild.channels.cache.get(channelId);
  if (channel) await channel.delete("Stat counter removed").catch(() => null);

  await db
    .delete(statChannels)
    .where(
      and(
        eq(statChannels.guildId, interaction.guild.id),
        eq(statChannels.channelId, channelId),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Stat counter removed.`),
    ],
    ephemeral: true,
  });
}

export async function handleStatCounterList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const counters = await db
    .select()
    .from(statChannels)
    .where(eq(statChannels.guildId, interaction.guild.id));

  if (!counters.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription(
            "No stat counters set up. Use `/statcounter add` to create one.",
          ),
      ],
    });
    return;
  }

  const lines = counters.map(
    (c) => `<#${c.channelId}> — \`${c.statType}\``,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Stat Counters")
        .setDescription(lines.join("\n")),
    ],
  });
}

export async function handleServerStats(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const guild = interaction.guild;
  await guild.members.fetch().catch(() => null);

  const humans = guild.members.cache.filter((m) => !m.user.bot).size;
  const bots = guild.members.cache.filter((m) => m.user.bot).size;

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle(`${guild.name} — Server Stats`)
        .setThumbnail(guild.iconURL())
        .addFields(
          { name: "Total Members", value: String(guild.memberCount), inline: true },
          { name: "Humans", value: String(humans), inline: true },
          { name: "Bots", value: String(bots), inline: true },
          { name: "Channels", value: String(guild.channels.cache.size), inline: true },
          { name: "Roles", value: String(guild.roles.cache.size), inline: true },
          {
            name: "Created",
            value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`,
            inline: true,
          },
        )
        .setTimestamp(),
    ],
  });
}
