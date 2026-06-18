import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  GuildMember,
  TextChannel,
  ButtonInteraction,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Message,
} from "discord.js";
import { db } from "@workspace/db";
import { verificationConfig, pendingVerifications, antiRaidConfig } from "@workspace/db";
import { eq, and, gt } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

function generateCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

const recentJoins = new Map<string, number[]>();

async function checkAntiRaid(member: GuildMember): Promise<boolean> {
  const config = await db
    .select()
    .from(antiRaidConfig)
    .where(eq(antiRaidConfig.guildId, member.guild.id))
    .limit(1);

  const cfg = config[0];
  if (!cfg?.enabled) return false;

  const guildId = member.guild.id;
  const now = Date.now();
  const windowMs = (cfg.joinWindowSeconds ?? 30) * 1000;

  const joins = recentJoins.get(guildId) ?? [];
  joins.push(now);
  const recent = joins.filter((t) => now - t < windowMs);
  recentJoins.set(guildId, recent);

  if (recent.length >= (cfg.joinThreshold ?? 10)) {
    const alertChannelId = cfg.alertChannelId;
    if (alertChannelId) {
      const ch = member.guild.channels.cache.get(alertChannelId) as
        | TextChannel
        | undefined;
      if (ch) {
        await ch
          .send({
            embeds: [
              new EmbedBuilder()
                .setColor(Colors.Red)
                .setTitle("🚨 RAID DETECTED")
                .setDescription(
                  `**${recent.length}** users joined in the last ${cfg.joinWindowSeconds}s.\nAutomatic action: **${cfg.action?.toUpperCase()}**`,
                )
                .setTimestamp(),
            ],
          })
          .catch(() => null);
      }
    }

    if (cfg.action === "kick") {
      await member.kick("Anti-raid: mass join detected").catch(() => null);
    } else if (cfg.action === "ban") {
      await member.ban({ reason: "Anti-raid: mass join detected" }).catch(() => null);
    }
    return true;
  }
  return false;
}

export function registerVerificationHandlers(client: Client): void {
  client.on("guildMemberAdd", async (member: GuildMember) => {
    const raided = await checkAntiRaid(member);
    if (raided) return;

    const config = await db
      .select()
      .from(verificationConfig)
      .where(eq(verificationConfig.guildId, member.guild.id))
      .limit(1);

    const cfg = config[0];
    if (!cfg?.enabled) return;

    const accountAgeDays = Math.floor(
      (Date.now() - member.user.createdTimestamp) / 86_400_000,
    );

    if (cfg.minAccountAgeDays && accountAgeDays < cfg.minAccountAgeDays) {
      const verifyChannel = member.guild.channels.cache.get(
        cfg.verifyChannelId,
      ) as TextChannel | undefined;

      if (verifyChannel) {
        await verifyChannel
          .send({
            embeds: [
              new EmbedBuilder()
                .setColor(Colors.Red)
                .setDescription(
                  `<@${member.id}> Your account is too new (${accountAgeDays} days old). ` +
                    `Minimum account age required: **${cfg.minAccountAgeDays} days**. ` +
                    `You have been kicked.`,
                ),
            ],
          })
          .catch(() => null);
      }
      await member.kick(`Account too new: ${accountAgeDays} days`).catch(() => null);
      return;
    }

    const code = generateCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db
      .delete(pendingVerifications)
      .where(
        and(
          eq(pendingVerifications.guildId, member.guild.id),
          eq(pendingVerifications.userId, member.id),
        ),
      );

    await db.insert(pendingVerifications).values({
      guildId: member.guild.id,
      userId: member.id,
      code,
      expiresAt,
    });

    const verifyChannel = member.guild.channels.cache.get(
      cfg.verifyChannelId,
    ) as TextChannel | undefined;

    if (cfg.unverifiedRoleId) {
      await member.roles.add(cfg.unverifiedRoleId, "Pending verification").catch(() => null);
    }

    if (verifyChannel) {
      const embed = new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Verification Required")
        .setDescription(
          `Welcome <@${member.id}>!\n\n` +
            `To access the server, type your verification code in this channel:\n\n` +
            `**Code: \`${code}\`**\n\n` +
            `This code expires in 10 minutes.`,
        )
        .setFooter({ text: `Account age: ${accountAgeDays} days` });

      await verifyChannel.send({ embeds: [embed] }).catch(() => null);
    }
  });

  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;

    const config = await db
      .select()
      .from(verificationConfig)
      .where(eq(verificationConfig.guildId, message.guild.id))
      .limit(1);

    const cfg = config[0];
    if (!cfg?.enabled || message.channel.id !== cfg.verifyChannelId) return;

    const pending = await db
      .select()
      .from(pendingVerifications)
      .where(
        and(
          eq(pendingVerifications.guildId, message.guild.id),
          eq(pendingVerifications.userId, message.author.id),
          gt(pendingVerifications.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!pending[0]) {
      await message.delete().catch(() => null);
      return;
    }

    const entry = pending[0];

    if (message.content.trim().toUpperCase() !== entry.code) {
      const attempts = (entry.attempts ?? 0) + 1;
      await db
        .update(pendingVerifications)
        .set({ attempts })
        .where(eq(pendingVerifications.id, entry.id));

      await message.delete().catch(() => null);

      if (attempts >= 5) {
        await message.channel
          .send(
            `<@${message.author.id}> Too many incorrect attempts. You have been kicked. Rejoin to try again.`,
          )
          .then((m) => setTimeout(() => m.delete().catch(() => null), 5000));
        await message.guild.members
          .fetch(message.author.id)
          .then((m) => m.kick("Failed verification: too many attempts"))
          .catch(() => null);
        await db.delete(pendingVerifications).where(eq(pendingVerifications.id, entry.id));
      } else {
        await message.channel
          .send(`<@${message.author.id}> Incorrect code. ${5 - attempts} attempts remaining.`)
          .then((m) => setTimeout(() => m.delete().catch(() => null), 5000));
      }
      return;
    }

    const member = message.guild.members.cache.get(message.author.id);
    if (member) {
      await member.roles.add(cfg.verifiedRoleId, "Verification passed").catch(() => null);
      if (cfg.unverifiedRoleId) {
        await member.roles.remove(cfg.unverifiedRoleId, "Verification passed").catch(() => null);
      }
    }

    await db.delete(pendingVerifications).where(eq(pendingVerifications.id, entry.id));
    await message.delete().catch(() => null);

    await message.channel
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Green)
            .setDescription(
              `<@${message.author.id}> Verification successful! Welcome to the server.`,
            ),
        ],
      })
      .then((m) => setTimeout(() => m.delete().catch(() => null), 10_000));
  });
}

export async function handleVerifySetup(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: "You need Administrator permission.", ephemeral: true });
    return;
  }

  const verifyChannel = interaction.options.getChannel("channel", true);
  const verifiedRole = interaction.options.getRole("verified_role", true);
  const unverifiedRole = interaction.options.getRole("unverified_role");
  const minAge = interaction.options.getInteger("min_age_days") ?? 0;

  await db
    .insert(verificationConfig)
    .values({
      guildId: interaction.guild.id,
      verifyChannelId: verifyChannel.id,
      verifiedRoleId: verifiedRole.id,
      unverifiedRoleId: unverifiedRole?.id ?? null,
      minAccountAgeDays: minAge,
      enabled: true,
    })
    .onConflictDoUpdate({
      target: verificationConfig.guildId,
      set: {
        verifyChannelId: verifyChannel.id,
        verifiedRoleId: verifiedRole.id,
        unverifiedRoleId: unverifiedRole?.id ?? null,
        minAccountAgeDays: minAge,
        enabled: true,
        updatedAt: new Date(),
      },
    });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Verification System Enabled")
        .addFields(
          { name: "Verify Channel", value: `<#${verifyChannel.id}>`, inline: true },
          { name: "Verified Role", value: `<@&${verifiedRole.id}>`, inline: true },
          { name: "Min Account Age", value: `${minAge} days`, inline: true },
          ...(unverifiedRole
            ? [{ name: "Unverified Role", value: `<@&${unverifiedRole.id}>`, inline: true }]
            : []),
        )
        .setDescription(
          "New members will be sent a 6-character CAPTCHA code and must type it to gain access. " +
            (minAge > 0
              ? `Accounts younger than **${minAge} days** will be automatically kicked.`
              : ""),
        ),
    ],
  });
}

export async function handleVerifyDisable(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: "You need Administrator permission.", ephemeral: true });
    return;
  }

  await db
    .update(verificationConfig)
    .set({ enabled: false })
    .where(eq(verificationConfig.guildId, interaction.guild.id));

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription("Verification system disabled. New members can join freely."),
    ],
  });
}

export async function handleAntiRaidSetup(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: "You need Administrator permission.", ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "enable" || sub === "disable") {
    const enabled = sub === "enable";
    await db
      .insert(antiRaidConfig)
      .values({ guildId: interaction.guild.id, enabled })
      .onConflictDoUpdate({
        target: antiRaidConfig.guildId,
        set: { enabled, updatedAt: new Date() },
      });

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(enabled ? Colors.Green : Colors.Grey)
          .setDescription(`Anti-raid protection ${enabled ? "**enabled**" : "**disabled**"}.`),
      ],
    });
    return;
  }

  if (sub === "config") {
    const threshold = interaction.options.getInteger("threshold") ?? 10;
    const window = interaction.options.getInteger("window_seconds") ?? 30;
    const action = interaction.options.getString("action") ?? "kick";
    const alertChannel = interaction.options.getChannel("alert_channel");

    await db
      .insert(antiRaidConfig)
      .values({
        guildId: interaction.guild.id,
        enabled: true,
        joinThreshold: threshold,
        joinWindowSeconds: window,
        action,
        alertChannelId: alertChannel?.id ?? null,
      })
      .onConflictDoUpdate({
        target: antiRaidConfig.guildId,
        set: {
          joinThreshold: threshold,
          joinWindowSeconds: window,
          action,
          alertChannelId: alertChannel?.id ?? null,
          updatedAt: new Date(),
        },
      });

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setTitle("Anti-Raid Configured")
          .addFields(
            { name: "Trigger", value: `${threshold} joins in ${window}s`, inline: true },
            { name: "Action", value: action.toUpperCase(), inline: true },
            ...(alertChannel
              ? [{ name: "Alert Channel", value: `<#${alertChannel.id}>`, inline: true }]
              : []),
          ),
      ],
    });
  }
}
