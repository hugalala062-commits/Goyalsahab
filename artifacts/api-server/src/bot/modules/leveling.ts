import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  GuildMember,
  VoiceState,
  TextChannel,
} from "discord.js";
import { db } from "@workspace/db";
import { userXp, levelRoles, voiceSessions, statroles } from "@workspace/db";
import { eq, and, desc, lt, isNull, or } from "drizzle-orm";

const XP_MIN = 15;
const XP_MAX = 25;
const XP_COOLDOWN_MS = 60_000;

export function xpForLevel(level: number): number {
  return level * level * 100;
}

export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(xp / 100));
}

async function getOrCreateUser(userId: string, guildId: string) {
  const existing = await db
    .select()
    .from(userXp)
    .where(and(eq(userXp.userId, userId), eq(userXp.guildId, guildId)))
    .limit(1);
  if (existing[0]) return existing[0];
  const inserted = await db
    .insert(userXp)
    .values({ userId, guildId })
    .returning();
  return inserted[0]!;
}

async function checkAndAssignLevelRoles(
  member: GuildMember,
  newLevel: number,
): Promise<void> {
  const roles = await db
    .select()
    .from(levelRoles)
    .where(eq(levelRoles.guildId, member.guild.id));

  for (const lr of roles) {
    if (newLevel >= lr.level) {
      if (!member.roles.cache.has(lr.roleId)) {
        await member.roles.add(lr.roleId, `Reached level ${lr.level}`).catch(() => null);
      }
    }
  }
}

export function registerLevelingHandlers(client: Client): void {
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;

    const now = new Date();
    const user = await getOrCreateUser(message.author.id, message.guild.id);

    if (
      user.lastMessageAt &&
      now.getTime() - new Date(user.lastMessageAt).getTime() < XP_COOLDOWN_MS
    ) {
      return;
    }

    const xpGain = Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)) + XP_MIN;
    const newXp = user.xp + xpGain;
    const oldLevel = user.level;
    const newLevel = levelForXp(newXp);

    await db
      .update(userXp)
      .set({
        xp: newXp,
        level: newLevel,
        totalMessages: user.totalMessages + 1,
        weeklyMessages: user.weeklyMessages + 1,
        lastMessageAt: now,
        updatedAt: now,
      })
      .where(eq(userXp.id, user.id));

    if (newLevel > oldLevel) {
      const channel = message.channel as TextChannel;
      await channel
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(Colors.Gold)
              .setDescription(
                `🎉 <@${message.author.id}> leveled up to **Level ${newLevel}**!`,
              ),
          ],
        })
        .catch(() => null);

      const member = message.guild.members.cache.get(message.author.id);
      if (member) await checkAndAssignLevelRoles(member, newLevel);
    }
  });

  client.on("voiceStateUpdate", async (oldState: VoiceState, newState: VoiceState) => {
    if (!newState.guild) return;
    const userId = newState.member?.id;
    if (!userId || newState.member?.user.bot) return;
    const guildId = newState.guild.id;

    if (!oldState.channelId && newState.channelId) {
      await db.insert(voiceSessions).values({
        guildId,
        userId,
        channelId: newState.channelId,
      });
    }

    if (oldState.channelId && !newState.channelId) {
      const session = await db
        .select()
        .from(voiceSessions)
        .where(
          and(eq(voiceSessions.guildId, guildId), eq(voiceSessions.userId, userId)),
        )
        .orderBy(desc(voiceSessions.joinedAt))
        .limit(1);

      if (session[0]) {
        const minutes = Math.floor(
          (Date.now() - new Date(session[0].joinedAt!).getTime()) / 60_000,
        );
        if (minutes > 0) {
          const xpGain = minutes * 10;
          const user = await getOrCreateUser(userId, guildId);
          const newXp = user.xp + xpGain;
          const newLevel = levelForXp(newXp);
          await db
            .update(userXp)
            .set({
              xp: newXp,
              level: newLevel,
              voiceMinutes: user.voiceMinutes + minutes,
              weeklyVoiceMinutes: user.weeklyVoiceMinutes + minutes,
              updatedAt: new Date(),
            })
            .where(eq(userXp.id, user.id));
        }
        await db.delete(voiceSessions).where(eq(voiceSessions.id, session[0].id));
      }
    }
  });

  setInterval(async () => {
    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const staleUsers = await db
      .select()
      .from(userXp)
      .where(
        or(
          lt(userXp.weeklyResetAt, oneWeekAgo),
          isNull(userXp.weeklyResetAt),
        ),
      );

    for (const u of staleUsers) {
      await db
        .update(userXp)
        .set({ weeklyMessages: 0, weeklyVoiceMinutes: 0, weeklyResetAt: new Date() })
        .where(eq(userXp.id, u.id));
    }

    const allStatroles = await db.select().from(statroles);
    for (const sr of allStatroles) {
      const guild = client.guilds.cache.get(sr.guildId);
      if (!guild) continue;

      const eligible = await db
        .select()
        .from(userXp)
        .where(eq(userXp.guildId, sr.guildId));

      for (const u of eligible) {
        const member = guild.members.cache.get(u.userId);
        if (!member) continue;
        if (u.weeklyMessages >= sr.weeklyMessageThreshold) {
          await member.roles.add(sr.roleId, "Statrole: active threshold met").catch(() => null);
        } else {
          await member.roles.remove(sr.roleId, "Statrole: inactive").catch(() => null);
        }
      }
    }
  }, 60 * 60 * 1000);
}

export async function handleRank(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user") ?? interaction.user;

  const user = await db
    .select()
    .from(userXp)
    .where(
      and(eq(userXp.userId, target.id), eq(userXp.guildId, interaction.guild.id)),
    )
    .limit(1);

  const data = user[0];
  if (!data) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription(
            `**${target.username}** has no XP yet — they need to send a message first!`,
          ),
      ],
    });
    return;
  }

  const nextLevelXp = xpForLevel(data.level + 1);
  const currentLevelXp = xpForLevel(data.level);
  const progress = data.xp - currentLevelXp;
  const needed = nextLevelXp - currentLevelXp;
  const barFilled = Math.floor((progress / needed) * 20);
  const bar = "█".repeat(barFilled) + "░".repeat(20 - barFilled);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle(`${target.username}'s Rank`)
        .setThumbnail(target.displayAvatarURL())
        .addFields(
          { name: "Level", value: String(data.level), inline: true },
          { name: "Total XP", value: String(data.xp), inline: true },
          { name: "Messages", value: String(data.totalMessages), inline: true },
          { name: "Voice Time", value: `${data.voiceMinutes} min`, inline: true },
          { name: "Weekly Messages", value: String(data.weeklyMessages), inline: true },
        )
        .setDescription(
          `**Progress to Level ${data.level + 1}**\n\`${bar}\` ${progress}/${needed} XP`,
        ),
    ],
  });
}

export async function handleLeaderboard(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;

  const top = await db
    .select()
    .from(userXp)
    .where(eq(userXp.guildId, interaction.guild.id))
    .orderBy(desc(userXp.xp))
    .limit(10);

  if (!top.length) {
    await interaction.reply({
      content: "No XP data yet — members need to chat first!",
    });
    return;
  }

  const lines = top.map(
    (u, i) =>
      `**${i + 1}.** <@${u.userId}> — Level ${u.level} • ${u.xp} XP`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle(`${interaction.guild.name} — XP Leaderboard`)
        .setDescription(lines.join("\n"))
        .setTimestamp(),
    ],
  });
}

export async function handleLevelRoleAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const level = interaction.options.getInteger("level", true);
  const role = interaction.options.getRole("role", true);

  await db.insert(levelRoles).values({
    guildId: interaction.guild.id,
    level,
    roleId: role.id,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `Members who reach **Level ${level}** will automatically receive <@&${role.id}>.`,
        ),
    ],
  });
}

export async function handleLevelRoleRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const level = interaction.options.getInteger("level", true);

  await db
    .delete(levelRoles)
    .where(
      and(
        eq(levelRoles.guildId, interaction.guild.id),
        eq(levelRoles.level, level),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Level role for **Level ${level}** removed.`),
    ],
  });
}

export async function handleLevelRoleList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const roles = await db
    .select()
    .from(levelRoles)
    .where(eq(levelRoles.guildId, interaction.guild.id))
    .orderBy(levelRoles.level);

  if (!roles.length) {
    await interaction.reply({
      content: "No level roles configured. Use `/levelrole add` to set some up.",
      ephemeral: true,
    });
    return;
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Level Roles")
        .setDescription(
          roles.map((r) => `Level **${r.level}** → <@&${r.roleId}>`).join("\n"),
        ),
    ],
  });
}

export async function handleInactive(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply();

  const days = interaction.options.getInteger("days") ?? 30;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const inactive = await db
    .select()
    .from(userXp)
    .where(
      and(
        eq(userXp.guildId, interaction.guild.id),
        or(lt(userXp.lastMessageAt, cutoff), isNull(userXp.lastMessageAt)),
      ),
    )
    .orderBy(userXp.lastMessageAt)
    .limit(25);

  if (!inactive.length) {
    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setDescription(`No inactive members found (last ${days} days).`),
      ],
    });
    return;
  }

  const lines = inactive.map((u) => {
    const lastSeen = u.lastMessageAt
      ? `<t:${Math.floor(new Date(u.lastMessageAt).getTime() / 1000)}:R>`
      : "Never";
    return `<@${u.userId}> — last message: ${lastSeen}`;
  });

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Orange)
        .setTitle(`Inactive Members (${days}+ days)`)
        .setDescription(lines.join("\n"))
        .setFooter({ text: `Showing up to 25 results` }),
    ],
  });
}

export async function handleStatroleAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const role = interaction.options.getRole("role", true);
  const threshold = interaction.options.getInteger("weekly_messages", true);

  await db.insert(statroles).values({
    guildId: interaction.guild.id,
    roleId: role.id,
    weeklyMessageThreshold: threshold,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `Members who send **${threshold}+ messages per week** will automatically receive <@&${role.id}>. The role is removed if they drop below the threshold.`,
        ),
    ],
  });
}

export async function handleStatroleRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const role = interaction.options.getRole("role", true);

  await db
    .delete(statroles)
    .where(
      and(
        eq(statroles.guildId, interaction.guild.id),
        eq(statroles.roleId, role.id),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Statrole for <@&${role.id}> removed.`),
    ],
  });
}
