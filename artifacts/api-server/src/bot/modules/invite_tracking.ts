import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  Invite,
  Guild,
} from "discord.js";
import { db } from "@workspace/db";
import { inviteRecords } from "@workspace/db";
import { eq, and, count, desc } from "drizzle-orm";

// Cache: guildId → Map<inviteCode, uses>
const inviteCache = new Map<string, Map<string, number>>();

async function cacheGuildInvites(guild: Guild): Promise<void> {
  try {
    const invites = await guild.invites.fetch();
    const map = new Map<string, number>();
    invites.forEach((inv) => map.set(inv.code, inv.uses ?? 0));
    inviteCache.set(guild.id, map);
  } catch {
    // Missing permissions — skip silently
  }
}

export function registerInviteHandlers(client: Client): void {
  client.on("ready", async () => {
    for (const guild of client.guilds.cache.values()) {
      await cacheGuildInvites(guild);
    }
  });

  client.on("guildCreate", async (guild) => {
    await cacheGuildInvites(guild);
  });

  client.on("inviteCreate", async (invite: Invite) => {
    if (!invite.guild) return;
    const guildId = invite.guild.id;
    if (!inviteCache.has(guildId)) inviteCache.set(guildId, new Map());
    inviteCache.get(guildId)!.set(invite.code, invite.uses ?? 0);
  });

  client.on("inviteDelete", async (invite: Invite) => {
    if (!invite.guild) return;
    inviteCache.get(invite.guild.id)?.delete(invite.code);
  });

  client.on("guildMemberAdd", async (member) => {
    const guildId = member.guild.id;
    const oldCache = new Map(inviteCache.get(guildId) ?? []);

    // Refresh cache
    await cacheGuildInvites(member.guild);
    const newCache = inviteCache.get(guildId) ?? new Map<string, number>();

    // Find invite with increased uses
    let inviterUserId: string | null = null;
    let usedCode: string | null = null;

    for (const [code, newUses] of newCache) {
      const oldUses = oldCache.get(code) ?? 0;
      if (newUses > oldUses) {
        // Look up inviter
        try {
          const invites = await member.guild.invites.fetch();
          const inv = invites.get(code);
          if (inv?.inviterId) {
            inviterUserId = inv.inviterId;
            usedCode = code;
          }
        } catch {
          // ignore
        }
        break;
      }
    }

    if (inviterUserId) {
      await db.insert(inviteRecords).values({
        guildId,
        inviterUserId,
        invitedUserId: member.id,
        inviteCode: usedCode ?? undefined,
      }).catch(() => null);
    }
  });

  client.on("guildMemberRemove", async (member) => {
    // Mark as left
    await db
      .update(inviteRecords)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(inviteRecords.guildId, member.guild.id),
          eq(inviteRecords.invitedUserId, member.id),
        ),
      )
      .catch(() => null);
  });
}

// ── /invites ──
export async function handleInvites(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user") ?? interaction.user;

  const rows = await db
    .select({ c: count() })
    .from(inviteRecords)
    .where(
      and(
        eq(inviteRecords.guildId, interaction.guild.id),
        eq(inviteRecords.inviterUserId, target.id),
      ),
    );

  const leftRows = await db
    .select({ c: count() })
    .from(inviteRecords)
    .where(
      and(
        eq(inviteRecords.guildId, interaction.guild.id),
        eq(inviteRecords.inviterUserId, target.id),
      ),
    );

  // Count members they invited who are still here vs left
  const allInvited = await db
    .select()
    .from(inviteRecords)
    .where(
      and(
        eq(inviteRecords.guildId, interaction.guild.id),
        eq(inviteRecords.inviterUserId, target.id),
      ),
    );

  const total = allInvited.length;
  const left = allInvited.filter((r) => r.leftAt !== null).length;
  const active = total - left;

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle(`${target.username}'s Invites`)
        .setThumbnail(target.displayAvatarURL())
        .addFields(
          { name: "Total Invites", value: String(total), inline: true },
          { name: "Active Members", value: String(active), inline: true },
          { name: "Left Server", value: String(left), inline: true },
        )
        .setFooter({ text: "Invite tracking data" }),
    ],
  });
}

// ── /inviteleaderboard ──
export async function handleInviteLeaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;

  const rows = await db
    .select({
      inviterUserId: inviteRecords.inviterUserId,
      inviteCount: count(),
    })
    .from(inviteRecords)
    .where(eq(inviteRecords.guildId, interaction.guild.id))
    .groupBy(inviteRecords.inviterUserId)
    .orderBy(desc(count()))
    .limit(10);

  if (!rows.length) {
    await interaction.reply({ content: "No invite data yet.", ephemeral: true });
    return;
  }

  const lines = rows.map(
    (r, i) => `**${i + 1}.** <@${r.inviterUserId}> — **${r.inviteCount}** invites`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle("🔗 Invite Leaderboard")
        .setDescription(lines.join("\n")),
    ],
  });
}
