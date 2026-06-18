import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  TextChannel,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  ComponentType,
  Message,
} from "discord.js";
import { db } from "@workspace/db";
import { giveaways, giveawayEntries, userXp } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

const giveawayTimers = new Map<number, ReturnType<typeof setTimeout>>();

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

function parseDuration(input: string): number | null {
  const match = input.match(/^(\d+)\s*(s|m|h|d)$/i);
  if (!match) return null;
  const value = parseInt(match[1]!);
  const unit = match[2]!.toLowerCase();
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return value * (multipliers[unit] ?? 0);
}

function buildEmbed(
  prize: string,
  hostId: string,
  endsAt: Date,
  winnerCount: number,
  entryCount: number,
  description?: string | null,
  imageUrl?: string | null,
  requiredRoleId?: string | null,
  minLevel?: number | null,
  minMessages?: number | null,
  active = true,
  winners?: string[],
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(active ? Colors.Gold : Colors.Grey)
    .setTitle(`🎉 ${prize}`)
    .addFields(
      { name: "Hosted by", value: `<@${hostId}>`, inline: true },
      { name: "Winners", value: String(winnerCount), inline: true },
      { name: "Entries", value: String(entryCount), inline: true },
    );

  if (active) {
    embed.addFields({ name: "Ends", value: `<t:${Math.floor(endsAt.getTime() / 1000)}:R>` });
  } else if (winners?.length) {
    embed.addFields({ name: "🏆 Winners", value: winners.map((id) => `<@${id}>`).join(", ") });
  } else {
    embed.addFields({ name: "Result", value: "No winners — not enough entries." });
  }

  if (description) embed.setDescription(description);
  if (imageUrl) embed.setImage(imageUrl);
  if (imageUrl) embed.setThumbnail(imageUrl);

  const reqs: string[] = [];
  if (requiredRoleId) reqs.push(`Role: <@&${requiredRoleId}>`);
  if (minLevel) reqs.push(`Min Level: ${minLevel}`);
  if (minMessages) reqs.push(`Min Messages (this week): ${minMessages}`);
  if (reqs.length) embed.addFields({ name: "Requirements", value: reqs.join("\n") });

  embed.setTimestamp();
  return embed;
}

async function rollWinners(
  giveawayId: number,
  winnerCount: number,
): Promise<string[]> {
  const entries = await db
    .select()
    .from(giveawayEntries)
    .where(eq(giveawayEntries.giveawayId, giveawayId));

  if (!entries.length) return [];

  const shuffled = [...entries].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(winnerCount, shuffled.length)).map((e) => e.userId);
}

async function endGiveaway(client: Client, giveawayId: number): Promise<void> {
  const [gw] = await db
    .select()
    .from(giveaways)
    .where(and(eq(giveaways.id, giveawayId), eq(giveaways.active, true)))
    .limit(1);

  if (!gw) return;

  const winners = await rollWinners(giveawayId, gw.winnerCount);
  const [{ entryCount }] = await db
    .select({ entryCount: count() })
    .from(giveawayEntries)
    .where(eq(giveawayEntries.giveawayId, giveawayId));

  await db
    .update(giveaways)
    .set({ active: false, endedAt: new Date(), winners })
    .where(eq(giveaways.id, giveawayId));

  const guild = client.guilds.cache.get(gw.guildId);
  if (!guild) return;

  const ch = guild.channels.cache.get(gw.channelId) as TextChannel | undefined;
  if (!ch) return;

  const embed = buildEmbed(
    gw.prize, gw.hostId, gw.endsAt, gw.winnerCount, entryCount,
    gw.description, gw.imageUrl, gw.requiredRoleId, gw.minLevel, gw.minMessages,
    false, winners,
  );

  const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`giveaway_enter_${giveawayId}`)
      .setLabel("🎉 Enter Giveaway — Ended")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
  );

  if (gw.messageId) {
    try {
      const msg = await ch.messages.fetch(gw.messageId);
      await msg.edit({ embeds: [embed], components: [disabledRow] });
    } catch {
      // message deleted
    }
  }

  if (winners.length) {
    await ch.send({
      content: winners.map((id) => `<@${id}>`).join(" "),
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Gold)
          .setTitle("🎉 Giveaway Ended!")
          .setDescription(
            `Congratulations ${winners.map((id) => `<@${id}>`).join(", ")}!\nYou won **${gw.prize}**!`,
          ),
      ],
    }).catch(() => null);
  } else {
    await ch.send({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Orange)
          .setDescription(`The giveaway for **${gw.prize}** ended with no eligible entries.`),
      ],
    }).catch(() => null);
  }
}

export function registerGiveawayHandlers(client: Client): void {
  // Re-schedule any active giveaways on startup
  client.on("ready", async () => {
    const active = await db
      .select()
      .from(giveaways)
      .where(eq(giveaways.active, true));

    for (const gw of active) {
      const remaining = new Date(gw.endsAt).getTime() - Date.now();
      if (remaining <= 0) {
        await endGiveaway(client, gw.id);
      } else {
        const timer = setTimeout(() => endGiveaway(client, gw.id), remaining);
        giveawayTimers.set(gw.id, timer);
      }
    }
  });

  // Button handler for giveaway entries
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    if (!interaction.customId.startsWith("giveaway_enter_")) return;

    const giveawayId = parseInt(interaction.customId.replace("giveaway_enter_", ""));
    if (isNaN(giveawayId)) return;

    const [gw] = await db
      .select()
      .from(giveaways)
      .where(and(eq(giveaways.id, giveawayId), eq(giveaways.active, true)))
      .limit(1);

    if (!gw) {
      await interaction.reply({ content: "This giveaway has already ended.", ephemeral: true });
      return;
    }

    const guild = interaction.guild;
    if (!guild) return;
    const member = guild.members.cache.get(interaction.user.id);
    if (!member) return;

    // Check bypass role
    const hasBypass = gw.bypassRoleId && member.roles.cache.has(gw.bypassRoleId);

    if (!hasBypass) {
      // Check required role
      if (gw.requiredRoleId && !member.roles.cache.has(gw.requiredRoleId)) {
        await interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(Colors.Red)
              .setDescription(`You need the <@&${gw.requiredRoleId}> role to enter this giveaway.`),
          ],
          ephemeral: true,
        });
        return;
      }

      // Check min level
      if (gw.minLevel) {
        const [xpData] = await db
          .select()
          .from(userXp)
          .where(and(eq(userXp.userId, interaction.user.id), eq(userXp.guildId, guild.id)))
          .limit(1);

        if (!xpData || xpData.level < gw.minLevel) {
          await interaction.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(Colors.Red)
                .setDescription(`You need to be at least **Level ${gw.minLevel}** to enter. You're currently Level ${xpData?.level ?? 0}.`),
            ],
            ephemeral: true,
          });
          return;
        }
      }

      // Check min weekly messages
      if (gw.minMessages) {
        const [xpData] = await db
          .select()
          .from(userXp)
          .where(and(eq(userXp.userId, interaction.user.id), eq(userXp.guildId, guild.id)))
          .limit(1);

        if (!xpData || xpData.weeklyMessages < gw.minMessages) {
          await interaction.reply({
            embeds: [
              new EmbedBuilder()
                .setColor(Colors.Red)
                .setDescription(`You need at least **${gw.minMessages} messages this week** to enter. You have ${xpData?.weeklyMessages ?? 0}.`),
            ],
            ephemeral: true,
          });
          return;
        }
      }
    }

    // Check if already entered
    const [existing] = await db
      .select()
      .from(giveawayEntries)
      .where(and(eq(giveawayEntries.giveawayId, giveawayId), eq(giveawayEntries.userId, interaction.user.id)))
      .limit(1);

    if (existing) {
      // Toggle out
      await db.delete(giveawayEntries).where(eq(giveawayEntries.id, existing.id));

      const [{ entryCount }] = await db
        .select({ entryCount: count() })
        .from(giveawayEntries)
        .where(eq(giveawayEntries.giveawayId, giveawayId));

      const newEmbed = buildEmbed(
        gw.prize, gw.hostId, gw.endsAt, gw.winnerCount, entryCount,
        gw.description, gw.imageUrl, gw.requiredRoleId, gw.minLevel, gw.minMessages,
      );

      await interaction.update({ embeds: [newEmbed] });
      await interaction.followUp({ content: "You've left the giveaway.", ephemeral: true });
      return;
    }

    // Enter
    await db.insert(giveawayEntries).values({ giveawayId, userId: interaction.user.id });

    const [{ entryCount }] = await db
      .select({ entryCount: count() })
      .from(giveawayEntries)
      .where(eq(giveawayEntries.giveawayId, giveawayId));

    const newEmbed = buildEmbed(
      gw.prize, gw.hostId, gw.endsAt, gw.winnerCount, entryCount,
      gw.description, gw.imageUrl, gw.requiredRoleId, gw.minLevel, gw.minMessages,
    );

    await interaction.update({ embeds: [newEmbed] });
    await interaction.followUp({ content: "🎉 You've entered the giveaway! Click again to leave.", ephemeral: true });
  });
}

// ── /giveaway start ──
export async function handleGiveawayStart(interaction: ChatInputCommandInteraction, client: Client): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const prize = interaction.options.getString("prize", true);
  const durationStr = interaction.options.getString("duration", true);
  const winnerCount = interaction.options.getInteger("winners") ?? 1;
  const description = interaction.options.getString("description");
  const channel = interaction.options.getChannel("channel");
  const requiredRole = interaction.options.getRole("required_role");
  const bypassRole = interaction.options.getRole("bypass_role");
  const minLevel = interaction.options.getInteger("min_level");
  const minMessages = interaction.options.getInteger("min_messages");
  const imageUrl = interaction.options.getString("image_url");

  const durationMs = parseDuration(durationStr);
  if (!durationMs) {
    await interaction.reply({ content: "Invalid duration. Use formats like `10m`, `2h`, `1d`.", ephemeral: true });
    return;
  }

  const endsAt = new Date(Date.now() + durationMs);
  const targetChannelId = channel?.id ?? interaction.channelId;
  const targetChannel = interaction.guild.channels.cache.get(targetChannelId) as TextChannel | undefined;

  if (!targetChannel) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const [gw] = await db
    .insert(giveaways)
    .values({
      guildId: interaction.guild.id,
      channelId: targetChannelId,
      hostId: interaction.user.id,
      prize,
      description: description ?? null,
      winnerCount,
      endsAt,
      requiredRoleId: requiredRole?.id ?? null,
      bypassRoleId: bypassRole?.id ?? null,
      minLevel: minLevel ?? null,
      minMessages: minMessages ?? null,
      imageUrl: imageUrl ?? null,
    })
    .returning();

  const embed = buildEmbed(
    prize, interaction.user.id, endsAt, winnerCount, 0,
    description, imageUrl, requiredRole?.id, minLevel, minMessages,
  );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`giveaway_enter_${gw!.id}`)
      .setLabel("🎉 Enter Giveaway")
      .setStyle(ButtonStyle.Primary),
  );

  const msg = await targetChannel.send({ embeds: [embed], components: [row] });

  await db.update(giveaways).set({ messageId: msg.id }).where(eq(giveaways.id, gw!.id));

  const timer = setTimeout(() => endGiveaway(client, gw!.id), durationMs);
  giveawayTimers.set(gw!.id, timer);

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Giveaway started in <#${targetChannelId}>!\nPrize: **${prize}** • Duration: **${formatDuration(durationMs)}** • Winners: **${winnerCount}**`),
    ],
  });
}

// ── /giveaway end ──
export async function handleGiveawayEnd(interaction: ChatInputCommandInteraction, client: Client): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const id = interaction.options.getInteger("id", true);
  const [gw] = await db
    .select()
    .from(giveaways)
    .where(and(eq(giveaways.id, id), eq(giveaways.guildId, interaction.guild.id), eq(giveaways.active, true)))
    .limit(1);

  if (!gw) {
    await interaction.reply({ content: `Giveaway #${id} not found or already ended.`, ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const timer = giveawayTimers.get(id);
  if (timer) { clearTimeout(timer); giveawayTimers.delete(id); }

  await endGiveaway(client, id);
  await interaction.editReply({ content: `Giveaway #${id} ended.` });
}

// ── /giveaway reroll ──
export async function handleGiveawayReroll(interaction: ChatInputCommandInteraction, client: Client): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const id = interaction.options.getInteger("id", true);
  const [gw] = await db
    .select()
    .from(giveaways)
    .where(and(eq(giveaways.id, id), eq(giveaways.guildId, interaction.guild.id), eq(giveaways.active, false)))
    .limit(1);

  if (!gw) {
    await interaction.reply({ content: `Giveaway #${id} not found or still active.`, ephemeral: true });
    return;
  }

  const newWinners = await rollWinners(id, gw.winnerCount);
  if (!newWinners.length) {
    await interaction.reply({ content: "No eligible entries to reroll from.", ephemeral: true });
    return;
  }

  await db.update(giveaways).set({ winners: newWinners }).where(eq(giveaways.id, id));

  const ch = interaction.guild.channels.cache.get(gw.channelId) as TextChannel | undefined;
  if (ch) {
    await ch.send({
      content: newWinners.map((id) => `<@${id}>`).join(" "),
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Gold)
          .setTitle("🎲 Giveaway Rerolled!")
          .setDescription(`New winner${newWinners.length > 1 ? "s" : ""}: ${newWinners.map((id) => `<@${id}>`).join(", ")}\nPrize: **${gw.prize}**`),
      ],
    }).catch(() => null);
  }

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Giveaway #${id} rerolled. New winner(s): ${newWinners.map((id) => `<@${id}>`).join(", ")}`)],
    ephemeral: true,
  });
}

// ── /giveaway list ──
export async function handleGiveawayList(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;

  const active = await db
    .select()
    .from(giveaways)
    .where(and(eq(giveaways.guildId, interaction.guild.id), eq(giveaways.active, true)));

  if (!active.length) {
    await interaction.reply({ embeds: [new EmbedBuilder().setColor(Colors.Grey).setDescription("No active giveaways.")], ephemeral: true });
    return;
  }

  const lines = active.map(
    (gw) =>
      `**#${gw.id}** — **${gw.prize}** in <#${gw.channelId}>\nEnds <t:${Math.floor(new Date(gw.endsAt).getTime() / 1000)}:R> • ${gw.winnerCount} winner(s)`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle("🎉 Active Giveaways")
        .setDescription(lines.join("\n\n")),
    ],
    ephemeral: true,
  });
}
