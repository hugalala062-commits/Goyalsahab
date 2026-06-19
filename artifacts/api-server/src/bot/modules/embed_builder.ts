import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  TextChannel,
  ModalBuilder,
  ActionRowBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalSubmitInteraction,
  Client,
} from "discord.js";

// Pending embed data keyed by interaction user id
const pendingEmbeds = new Map<string, Partial<{
  title: string; description: string; color: string; footer: string;
  image: string; thumbnail: string; author: string; authorIcon: string;
  channelId: string;
}>>();

export function registerEmbedBuilderHandlers(client: Client): void {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isModalSubmit()) return;
    if (!interaction.customId.startsWith("embed_modal_")) return;

    const modal = interaction as ModalSubmitInteraction;
    const channelId = interaction.customId.replace("embed_modal_", "");

    const title = modal.fields.getTextInputValue("embed_title");
    const description = modal.fields.getTextInputValue("embed_description");
    const color = modal.fields.getTextInputValue("embed_color");
    const footer = modal.fields.getTextInputValue("embed_footer");
    const imageUrl = modal.fields.getTextInputValue("embed_image");

    const hexColor = color ? parseInt(color.replace("#", ""), 16) || Colors.Blurple : Colors.Blurple;
    const embed = new EmbedBuilder().setColor(hexColor);
    if (title) embed.setTitle(title);
    if (description) embed.setDescription(description);
    if (footer) embed.setFooter({ text: footer });
    if (imageUrl) embed.setImage(imageUrl);
    embed.setTimestamp();

    if (!modal.guild) {
      await modal.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    const channel = modal.guild.channels.cache.get(channelId) as TextChannel | undefined;
    if (!channel) {
      await modal.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    await channel.send({ embeds: [embed] }).catch(() => null);
    await modal.reply({
      embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Embed sent to <#${channelId}>.`)],
      ephemeral: true,
    });
  });
}

// ── /embed send ──
export async function handleEmbedSend(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const channel = interaction.options.getChannel("channel", true);

  const modal = new ModalBuilder()
    .setCustomId(`embed_modal_${channel.id}`)
    .setTitle("Embed Builder");

  const titleInput = new TextInputBuilder()
    .setCustomId("embed_title")
    .setLabel("Title (optional)")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(256);

  const descInput = new TextInputBuilder()
    .setCustomId("embed_description")
    .setLabel("Description")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(4000);

  const colorInput = new TextInputBuilder()
    .setCustomId("embed_color")
    .setLabel("Hex Color (e.g. #FF9FF3) — leave blank for blue")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(7);

  const footerInput = new TextInputBuilder()
    .setCustomId("embed_footer")
    .setLabel("Footer Text (optional)")
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(256);

  const imageInput = new TextInputBuilder()
    .setCustomId("embed_image")
    .setLabel("Image URL (optional)")
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(descInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(colorInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(footerInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(imageInput),
  );

  await interaction.showModal(modal);
}

// ── /embed quick (fast, non-modal version) ──
export async function handleEmbedQuick(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const channel = interaction.options.getChannel("channel", true);
  const description = interaction.options.getString("description", true);
  const title = interaction.options.getString("title");
  const color = interaction.options.getString("color");
  const footer = interaction.options.getString("footer");
  const image = interaction.options.getString("image");
  const thumbnail = interaction.options.getString("thumbnail");
  const author = interaction.options.getString("author");

  const hexColor = color ? parseInt(color.replace("#", ""), 16) || Colors.Blurple : Colors.Blurple;
  const embed = new EmbedBuilder().setColor(hexColor).setDescription(description);
  if (title) embed.setTitle(title);
  if (footer) embed.setFooter({ text: footer });
  if (image) embed.setImage(image);
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (author) embed.setAuthor({ name: author });
  embed.setTimestamp();

  const target = interaction.guild.channels.cache.get(channel.id) as TextChannel | undefined;
  if (!target) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  await target.send({ embeds: [embed] });
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Embed sent to <#${channel.id}>.`)],
    ephemeral: true,
  });
}
