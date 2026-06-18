import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
} from "discord.js";
import { db } from "@workspace/db";
import { serverBackups } from "@workspace/db";
import { eq, and } from "drizzle-orm";

interface BackupData {
  guildName: string;
  guildIcon: string | null;
  categories: CategoryData[];
  roles: RoleData[];
}

interface CategoryData {
  name: string;
  position: number;
  channels: ChannelData[];
}

interface ChannelData {
  name: string;
  type: number;
  position: number;
  topic?: string | null;
  nsfw?: boolean;
  rateLimitPerUser?: number;
  bitrate?: number;
  userLimit?: number;
}

interface RoleData {
  name: string;
  color: number;
  hoist: boolean;
  mentionable: boolean;
  permissions: string;
  position: number;
}

export async function handleBackupCreate(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      content: "You need Administrator permission to create backups.",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const name = interaction.options.getString("name", true);
  const guild = interaction.guild;

  const categories: CategoryData[] = [];
  const sortedCategories = guild.channels.cache
    .filter((c) => c.type === ChannelType.GuildCategory)
    .sort((a, b) => (a as any).position - (b as any).position);

  for (const [, category] of sortedCategories) {
    if (category.type !== ChannelType.GuildCategory) continue;
    const channelsInCat = guild.channels.cache
      .filter(
        (c) =>
          c.type !== ChannelType.GuildCategory &&
          "parentId" in c &&
          (c as any).parentId === category.id,
      )
      .sort((a, b) => (a as any).position - (b as any).position);

    const channels: ChannelData[] = [];
    for (const [, ch] of channelsInCat) {
      const chData: ChannelData = {
        name: ch.name,
        type: ch.type,
        position: (ch as any).position ?? 0,
      };
      if ("topic" in ch) chData.topic = ch.topic;
      if ("nsfw" in ch) chData.nsfw = ch.nsfw;
      if ("rateLimitPerUser" in ch) chData.rateLimitPerUser = (ch as any).rateLimitPerUser ?? 0;
      if ("bitrate" in ch) chData.bitrate = (ch as any).bitrate;
      if ("userLimit" in ch) chData.userLimit = (ch as any).userLimit;
      channels.push(chData);
    }

    categories.push({
      name: category.name,
      position: category.position,
      channels,
    });
  }

  const roles: RoleData[] = guild.roles.cache
    .filter((r) => !r.managed && r.name !== "@everyone")
    .sort((a, b) => b.position - a.position)
    .map((r) => ({
      name: r.name,
      color: r.color,
      hoist: r.hoist,
      mentionable: r.mentionable,
      permissions: r.permissions.bitfield.toString(),
      position: r.position,
    }));

  const data: BackupData = {
    guildName: guild.name,
    guildIcon: guild.icon,
    categories,
    roles,
  };

  await db.insert(serverBackups).values({
    guildId: guild.id,
    name,
    createdBy: interaction.user.id,
    data,
  });

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Backup Created")
        .setDescription(
          `Server backup **"${name}"** has been saved.\n` +
            `Captured **${categories.length}** categories, **${roles.length}** roles.`,
        )
        .setTimestamp(),
    ],
  });
}

export async function handleBackupList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      content: "You need Administrator permission to view backups.",
      ephemeral: true,
    });
    return;
  }

  const backups = await db
    .select()
    .from(serverBackups)
    .where(eq(serverBackups.guildId, interaction.guild.id));

  if (!backups.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription("No backups found. Use `/backup create` to make one."),
      ],
      ephemeral: true,
    });
    return;
  }

  const lines = backups.map(
    (b) =>
      `**ID ${b.id}** — "${b.name}" — <t:${Math.floor(new Date(b.createdAt!).getTime() / 1000)}:R>`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Server Backups")
        .setDescription(lines.join("\n")),
    ],
    ephemeral: true,
  });
}

export async function handleBackupLoad(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      content: "You need Administrator permission to load backups.",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const id = interaction.options.getInteger("id", true);

  const backup = await db
    .select()
    .from(serverBackups)
    .where(
      and(
        eq(serverBackups.guildId, interaction.guild.id),
        eq(serverBackups.id, id),
      ),
    )
    .limit(1);

  if (!backup[0]) {
    await interaction.editReply({ content: "Backup not found." });
    return;
  }

  const data = backup[0].data as BackupData;
  const guild = interaction.guild;

  let restoredCategories = 0;
  let restoredChannels = 0;
  let restoredRoles = 0;

  for (const roleData of data.roles) {
    const existing = guild.roles.cache.find((r) => r.name === roleData.name);
    if (!existing) {
      await guild.roles
        .create({
          name: roleData.name,
          color: roleData.color,
          hoist: roleData.hoist,
          mentionable: roleData.mentionable,
          reason: `Restored from backup: ${backup[0].name}`,
        })
        .catch(() => null);
      restoredRoles++;
    }
  }

  for (const catData of data.categories) {
    const existing = guild.channels.cache.find(
      (c) =>
        c.type === ChannelType.GuildCategory && c.name === catData.name,
    );
    let categoryChannel = existing;
    if (!existing) {
      categoryChannel = await guild.channels
        .create({
          name: catData.name,
          type: ChannelType.GuildCategory,
          reason: `Restored from backup: ${backup[0].name}`,
        })
        .catch(() => null) as any;
      if (categoryChannel) restoredCategories++;
    }

    for (const chData of catData.channels) {
      const existingCh = guild.channels.cache.find(
        (c) => c.name === chData.name,
      );
      if (!existingCh) {
        await guild.channels
          .create({
            name: chData.name,
            type: chData.type as any,
            parent: categoryChannel?.id,
            reason: `Restored from backup: ${backup[0].name}`,
          })
          .catch(() => null);
        restoredChannels++;
      }
    }
  }

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Backup Restored")
        .setDescription(
          `Restored from **"${backup[0].name}"**:\n` +
            `• **${restoredCategories}** new categories\n` +
            `• **${restoredChannels}** new channels\n` +
            `• **${restoredRoles}** new roles`,
        )
        .setTimestamp(),
    ],
  });
}

export async function handleBackupDelete(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      content: "You need Administrator permission to delete backups.",
      ephemeral: true,
    });
    return;
  }

  const id = interaction.options.getInteger("id", true);
  await db
    .delete(serverBackups)
    .where(
      and(
        eq(serverBackups.guildId, interaction.guild.id),
        eq(serverBackups.id, id),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Backup #${id} deleted.`),
    ],
    ephemeral: true,
  });
}
