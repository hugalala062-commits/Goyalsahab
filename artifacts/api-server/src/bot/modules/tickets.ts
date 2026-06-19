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
  AttachmentBuilder,
} from "discord.js";
import { db } from "@workspace/db";
import { tickets, ticketCategories, guildSettings } from "@workspace/db";
import { eq, and, count } from "drizzle-orm";

async function getCategory(categoryId: number) {
  const rows = await db.select().from(ticketCategories).where(eq(ticketCategories.id, categoryId)).limit(1);
  return rows[0] ?? null;
}

export function registerTicketHandlers(client: Client): void {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || !interaction.guild) return;

    if (interaction.customId === "ticket_create") {
      await handleTicketCreate(interaction as ButtonInteraction, null);
    } else if (interaction.customId.startsWith("ticket_create_cat_")) {
      const catId = parseInt(interaction.customId.replace("ticket_create_cat_", ""));
      await handleTicketCreate(interaction as ButtonInteraction, catId);
    } else if (interaction.customId.startsWith("ticket_close_")) {
      await handleTicketClose(interaction as ButtonInteraction);
    }
  });
}

async function handleTicketCreate(interaction: ButtonInteraction, categoryId: number | null): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const guildId = interaction.guild.id;
  const userId = interaction.user.id;

  // Check for existing open ticket
  const existingQuery = categoryId != null
    ? and(eq(tickets.guildId, guildId), eq(tickets.userId, userId), eq(tickets.status, "open"), eq(tickets.categoryId, categoryId))
    : and(eq(tickets.guildId, guildId), eq(tickets.userId, userId), eq(tickets.status, "open"));

  const existing = await db.select().from(tickets).where(existingQuery).limit(1);
  if (existing[0]) {
    await interaction.editReply({ content: `You already have an open ticket: <#${existing[0].channelId}>` });
    return;
  }

  // Get settings based on category or global
  let supportRoleId: string | undefined;
  let discordCategoryId: string | undefined;
  let color = Colors.Blurple;
  let categoryName = "Support";
  let categoryEmoji = "🎫";
  let transcriptChannelId: string | null = null;

  if (categoryId != null) {
    const cat = await getCategory(categoryId);
    if (!cat || !cat.enabled) {
      await interaction.editReply({ content: "This ticket category is no longer available." });
      return;
    }
    supportRoleId = cat.supportRoleId ?? undefined;
    discordCategoryId = cat.discordCategoryId ?? undefined;
    categoryName = cat.name;
    categoryEmoji = cat.emoji ?? "🎫";
    transcriptChannelId = cat.transcriptChannelId ?? null;
    if (cat.embedColor) color = (parseInt(cat.embedColor.replace("#", ""), 16) || Colors.Blurple) as unknown as typeof Colors.Blurple;
  } else {
    const settings = await db.select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).limit(1);
    supportRoleId = settings[0]?.ticketSupportRoleId ?? undefined;
    discordCategoryId = settings[0]?.ticketCategoryId ?? undefined;
  }

  const [{ value: ticketCount }] = await db.select({ value: count() }).from(tickets).where(eq(tickets.guildId, guildId));
  const ticketNumber = ticketCount + 1;

  const ticketChannel = await interaction.guild.channels.create({
    name: `${categoryEmoji.replace(/[^\w]/g, "")}ticket-${ticketNumber.toString().padStart(4, "0")}`,
    type: ChannelType.GuildText,
    parent: discordCategoryId ?? undefined,
    topic: `${categoryName} ticket for <@${userId}>`,
    permissionOverwrites: [
      { id: interaction.guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel], type: OverwriteType.Role },
      {
        id: userId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        type: OverwriteType.Member,
      },
      ...(supportRoleId
        ? [{
          id: supportRoleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages],
          type: OverwriteType.Role,
        }]
        : []),
    ],
  });

  await db.insert(tickets).values({
    guildId,
    ticketNumber,
    channelId: ticketChannel.id,
    userId,
    categoryId: categoryId ?? undefined,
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
        .setColor(color)
        .setTitle(`${categoryEmoji} ${categoryName} Ticket #${ticketNumber.toString().padStart(4, "0")}`)
        .setDescription(
          `Hello <@${userId}>! A staff member will be with you shortly.\n\nPlease describe your issue in detail.\nClick **Close Ticket** when resolved.`,
        ),
    ],
    components: [closeRow],
  });

  await interaction.editReply({ content: `Your ticket has been created: <#${ticketChannel.id}>` });
}

async function handleTicketClose(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const channelId = interaction.customId.replace("ticket_close_", "");
  const ticket = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.guildId, interaction.guild.id), eq(tickets.channelId, channelId)))
    .limit(1);

  if (!ticket[0]) {
    await interaction.editReply({ content: "Ticket not found." });
    return;
  }

  const channel = interaction.guild.channels.cache.get(channelId) as TextChannel | undefined;

  // Build transcript
  let transcript = `=== Ticket #${ticket[0].ticketNumber} Transcript ===\n`;
  transcript += `Opened by: <@${ticket[0].userId}>\nClosed by: ${interaction.user.tag}\nClosed at: ${new Date().toISOString()}\n\n`;

  if (channel) {
    const messages = await channel.messages.fetch({ limit: 100 });
    transcript += messages
      .reverse()
      .map((m) => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || "[embed/attachment]"}`)
      .join("\n");
  }

  await db.update(tickets).set({
    status: "closed",
    transcript,
    closedBy: interaction.user.id,
    closedAt: new Date(),
  }).where(eq(tickets.id, ticket[0].id));

  // Post transcript to transcript channel if configured
  let transcriptChannelId: string | null = null;
  if (ticket[0].categoryId) {
    const cat = await getCategory(ticket[0].categoryId);
    transcriptChannelId = cat?.transcriptChannelId ?? null;
  }

  if (transcriptChannelId) {
    const transcriptCh = interaction.guild.channels.cache.get(transcriptChannelId) as TextChannel | undefined;
    if (transcriptCh) {
      const buf = Buffer.from(transcript, "utf-8");
      const attachment = new AttachmentBuilder(buf, {
        name: `ticket-${ticket[0].ticketNumber.toString().padStart(4, "0")}-transcript.txt`,
      });
      await transcriptCh.send({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Greyple)
            .setTitle(`📋 Ticket #${ticket[0].ticketNumber} Closed`)
            .addFields(
              { name: "Opened by", value: `<@${ticket[0].userId}>`, inline: true },
              { name: "Closed by", value: `<@${interaction.user.id}>`, inline: true },
            )
            .setTimestamp(),
        ],
        files: [attachment],
      }).catch(() => null);
    }
  }

  if (channel) {
    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Red)
          .setTitle("Ticket Closed")
          .setDescription(`Closed by <@${interaction.user.id}>. This channel will be deleted in 5 seconds.`)
          .setTimestamp(),
      ],
    });
    setTimeout(async () => { await channel.delete("Ticket closed").catch(() => null); }, 5000);
  }

  await interaction.editReply({ content: "Ticket closed." });
}

// ── /ticket setup (default single-category) ──
export async function handleTicketSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }

  const channel = interaction.options.getChannel("channel", true);
  const supportRole = interaction.options.getRole("support_role");

  await db.insert(guildSettings).values({
    guildId: interaction.guild.id,
    ticketPanelChannelId: channel.id,
    ticketSupportRoleId: supportRole?.id,
  }).onConflictDoUpdate({
    target: guildSettings.guildId,
    set: { ticketPanelChannelId: channel.id, ticketSupportRoleId: supportRole?.id ?? null },
  });

  const panelChannel = interaction.guild.channels.cache.get(channel.id) as TextChannel | undefined;
  if (!panelChannel) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  const msg = await panelChannel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("🎫 Support Tickets")
        .setDescription("Need help from our staff? Click below to open a private ticket."),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("ticket_create").setLabel("Create Ticket").setStyle(ButtonStyle.Primary).setEmoji("🎫"),
      ),
    ],
  });

  await db.update(guildSettings).set({ ticketPanelMessageId: msg.id }).where(eq(guildSettings.guildId, interaction.guild.id));
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Ticket panel created in <#${channel.id}>.`)],
    ephemeral: true,
  });
}

// ── /ticket category add ──
export async function handleTicketCategoryAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }

  const name = interaction.options.getString("name", true);
  const description = interaction.options.getString("description");
  const emoji = interaction.options.getString("emoji") ?? "🎫";
  const supportRole = interaction.options.getRole("support_role");
  const category = interaction.options.getChannel("category");
  const transcriptChannel = interaction.options.getChannel("transcript_channel");
  const color = interaction.options.getString("color") ?? "#5865F2";

  const [cat] = await db.insert(ticketCategories).values({
    guildId: interaction.guild.id,
    name,
    description: description ?? null,
    emoji,
    supportRoleId: supportRole?.id ?? null,
    discordCategoryId: category?.id ?? null,
    transcriptChannelId: transcriptChannel?.id ?? null,
    embedColor: color,
  }).returning();

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Ticket Category Created")
        .addFields(
          { name: "Name", value: `${emoji} ${name}`, inline: true },
          { name: "ID", value: String(cat!.id), inline: true },
          ...(transcriptChannel ? [{ name: "Transcript Channel", value: `<#${transcriptChannel.id}>`, inline: true }] : []),
          ...(supportRole ? [{ name: "Support Role", value: `<@&${supportRole.id}>`, inline: true }] : []),
        )
        .setDescription("Use `/ticket panel post` to post the panel button to a channel."),
    ],
    ephemeral: true,
  });
}

// ── /ticket category list ──
export async function handleTicketCategoryList(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const cats = await db.select().from(ticketCategories).where(eq(ticketCategories.guildId, interaction.guild.id));
  if (!cats.length) {
    await interaction.reply({ content: "No ticket categories set up. Use `/ticket category add`.", ephemeral: true });
    return;
  }
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Ticket Categories")
        .setDescription(cats.map((c) => `**#${c.id}** ${c.emoji} **${c.name}** ${c.enabled ? "✅" : "❌"}${c.transcriptChannelId ? ` | Transcript: <#${c.transcriptChannelId}>` : ""}`).join("\n")),
    ],
    ephemeral: true,
  });
}

// ── /ticket category remove ──
export async function handleTicketCategoryRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }
  const id = interaction.options.getInteger("id", true);
  await db.delete(ticketCategories).where(and(eq(ticketCategories.guildId, interaction.guild.id), eq(ticketCategories.id, id)));
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`Ticket category #${id} removed.`)],
    ephemeral: true,
  });
}

// ── /ticket panel post ──
export async function handleTicketPanelPost(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }

  const catId = interaction.options.getInteger("category_id", true);
  const channel = interaction.options.getChannel("channel", true);

  const cat = await getCategory(catId);
  if (!cat || cat.guildId !== interaction.guild.id) {
    await interaction.reply({ content: "Category not found.", ephemeral: true });
    return;
  }

  const ch = interaction.guild.channels.cache.get(channel.id) as TextChannel | undefined;
  if (!ch) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  const hexColor = cat.embedColor ? parseInt(cat.embedColor.replace("#", ""), 16) || Colors.Blurple : Colors.Blurple;
  await ch.send({
    embeds: [
      new EmbedBuilder()
        .setColor(hexColor)
        .setTitle(`${cat.emoji} ${cat.name}`)
        .setDescription(cat.description ?? "Click the button below to open a support ticket."),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`ticket_create_cat_${cat.id}`)
          .setLabel(`Open ${cat.name} Ticket`)
          .setStyle(ButtonStyle.Primary)
          .setEmoji(cat.emoji ?? "🎫"),
      ),
    ],
  });

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`**${cat.emoji} ${cat.name}** panel posted in <#${channel.id}>.`)],
    ephemeral: true,
  });
}
