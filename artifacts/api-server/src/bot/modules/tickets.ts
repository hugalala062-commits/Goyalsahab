import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  TextChannel,
  OverwriteType,
  ButtonInteraction,
  GuildMember,
} from "discord.js";
import { db } from "@workspace/db";
import { tickets, guildSettings } from "@workspace/db";
import { eq, and, count, desc } from "drizzle-orm";

export function registerTicketHandlers(client: Client): void {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    if (!interaction.guild) return;

    if (interaction.customId === "ticket_create") {
      await handleTicketCreate(interaction as ButtonInteraction);
    } else if (interaction.customId.startsWith("ticket_close_")) {
      await handleTicketClose(interaction as ButtonInteraction);
    }
  });
}

async function handleTicketCreate(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const guildId = interaction.guild.id;
  const userId = interaction.user.id;

  const existing = await db
    .select()
    .from(tickets)
    .where(
      and(
        eq(tickets.guildId, guildId),
        eq(tickets.userId, userId),
        eq(tickets.status, "open"),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await interaction.editReply({
      content: `You already have an open ticket: <#${existing[0].channelId}>`,
    });
    return;
  }

  const settings = await db
    .select()
    .from(guildSettings)
    .where(eq(guildSettings.guildId, guildId))
    .limit(1);

  const ticketCountResult = await db
    .select({ value: count() })
    .from(tickets)
    .where(eq(tickets.guildId, guildId));
  const ticketNumber = (ticketCountResult[0]?.value ?? 0) + 1;

  const supportRoleId = settings[0]?.ticketSupportRoleId;
  const categoryId = settings[0]?.ticketCategoryId;

  const ticketChannel = await interaction.guild.channels.create({
    name: `ticket-${ticketNumber.toString().padStart(4, "0")}`,
    type: ChannelType.GuildText,
    parent: categoryId ?? undefined,
    topic: `Support ticket for <@${userId}>`,
    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone,
        deny: [PermissionFlagsBits.ViewChannel],
        type: OverwriteType.Role,
      },
      {
        id: userId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
        type: OverwriteType.Member,
      },
      ...(supportRoleId
        ? [
            {
              id: supportRoleId,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.ManageMessages,
              ],
              type: OverwriteType.Role,
            },
          ]
        : []),
    ],
  });

  await db.insert(tickets).values({
    guildId,
    ticketNumber,
    channelId: ticketChannel.id,
    userId,
    status: "open",
  });

  const closeRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket_close_${ticketChannel.id}`)
      .setLabel("Close Ticket")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("🔒"),
  );

  await ticketChannel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle(`Ticket #${ticketNumber.toString().padStart(4, "0")}`)
        .setDescription(
          `Hello <@${userId}>! A staff member will be with you shortly.\n\n` +
            `Please describe your issue in detail. Click **Close Ticket** when resolved.`,
        ),
    ],
    components: [closeRow],
  });

  await interaction.editReply({
    content: `Your ticket has been created: <#${ticketChannel.id}>`,
  });
}

async function handleTicketClose(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const channelId = interaction.customId.replace("ticket_close_", "");

  const ticket = await db
    .select()
    .from(tickets)
    .where(
      and(
        eq(tickets.guildId, interaction.guild.id),
        eq(tickets.channelId, channelId),
      ),
    )
    .limit(1);

  if (!ticket[0]) {
    await interaction.editReply({ content: "Ticket not found." });
    return;
  }

  const channel = interaction.guild.channels.cache.get(
    channelId,
  ) as TextChannel | undefined;

  let transcript = "";
  if (channel) {
    const messages = await channel.messages.fetch({ limit: 100 });
    transcript = messages
      .reverse()
      .map(
        (m) =>
          `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content}`,
      )
      .join("\n");
  }

  await db
    .update(tickets)
    .set({
      status: "closed",
      transcript,
      closedBy: interaction.user.id,
      closedAt: new Date(),
    })
    .where(eq(tickets.id, ticket[0].id));

  const closeEmbed = new EmbedBuilder()
    .setColor(Colors.Red)
    .setTitle("Ticket Closed")
    .setDescription(
      `Ticket closed by <@${interaction.user.id}>.\n\nTranscript saved.`,
    )
    .setTimestamp();

  if (channel) {
    await channel.send({ embeds: [closeEmbed] });
    setTimeout(async () => {
      await channel.delete("Ticket closed").catch(() => null);
    }, 5000);
  }

  await interaction.editReply({ content: "Ticket closed and transcript saved." });
}

export async function handleTicketSetup(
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

  const channel = interaction.options.getChannel("channel", true);
  const supportRole = interaction.options.getRole("support_role");

  await db
    .insert(guildSettings)
    .values({
      guildId: interaction.guild.id,
      ticketPanelChannelId: channel.id,
      ticketSupportRoleId: supportRole?.id,
    })
    .onConflictDoUpdate({
      target: guildSettings.guildId,
      set: {
        ticketPanelChannelId: channel.id,
        ticketSupportRoleId: supportRole?.id ?? null,
      },
    });

  const panelEmbed = new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle("Support Tickets")
    .setDescription(
      "Need help from our staff team? Click the button below to open a private support ticket.\n\n" +
        "A dedicated channel will be created just for you and the staff team.",
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_create")
      .setLabel("Create Ticket")
      .setStyle(ButtonStyle.Primary)
      .setEmoji("🎫"),
  );

  const panelChannel = interaction.guild.channels.cache.get(
    channel.id,
  ) as TextChannel | undefined;

  if (!panelChannel) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  const msg = await panelChannel.send({
    embeds: [panelEmbed],
    components: [row],
  });

  await db
    .update(guildSettings)
    .set({ ticketPanelMessageId: msg.id })
    .where(eq(guildSettings.guildId, interaction.guild.id));

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Ticket panel created in <#${channel.id}>.`),
    ],
    ephemeral: true,
  });
}
