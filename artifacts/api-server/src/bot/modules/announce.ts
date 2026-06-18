import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  PermissionFlagsBits,
  TextChannel,
  Colors,
} from "discord.js";

const COLOR_MAP: Record<string, number> = {
  blurple: Colors.Blurple,
  red: Colors.Red,
  green: Colors.Green,
  yellow: Colors.Yellow,
  orange: Colors.Orange,
  blue: 0x3498db,
  purple: 0x9b59b6,
  gold: Colors.Gold,
  white: Colors.White,
  dark: Colors.DarkButNotBlack,
};

function resolveColor(input: string | null): number {
  if (!input) return Colors.Blurple;
  const lower = input.toLowerCase().trim();
  if (COLOR_MAP[lower]) return COLOR_MAP[lower]!;
  const hex = input.replace("#", "");
  const parsed = parseInt(hex, 16);
  return isNaN(parsed) ? Colors.Blurple : parsed;
}

export async function handleAnnounce(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const channel = interaction.options.getChannel("channel", true);
  const message = interaction.options.getString("message", true);
  const title = interaction.options.getString("title");
  const colorInput = interaction.options.getString("color");
  const pingOption = interaction.options.getString("ping");
  const imageUrl = interaction.options.getString("image_url");
  const thumbnailUrl = interaction.options.getString("thumbnail_url");
  const footer = interaction.options.getString("footer");
  const useEmbed = interaction.options.getBoolean("embed") ?? true;

  const target = interaction.guild.channels.cache.get(channel.id) as TextChannel | undefined;
  if (!target) {
    await interaction.editReply({ content: "Channel not found." });
    return;
  }

  let pingContent = "";
  if (pingOption === "everyone") pingContent = "@everyone";
  else if (pingOption === "here") pingContent = "@here";
  else if (pingOption?.startsWith("role:")) {
    const roleId = pingOption.replace("role:", "");
    pingContent = `<@&${roleId}>`;
  }

  if (!useEmbed) {
    const content = [pingContent, title ? `**${title}**` : "", message].filter(Boolean).join("\n");
    await target.send({ content, allowedMentions: { parse: ["everyone", "roles"] } });
    await interaction.editReply({ content: `Announcement sent to <#${channel.id}>.` });
    return;
  }

  const color = resolveColor(colorInput);
  const embed = new EmbedBuilder().setColor(color).setDescription(message).setTimestamp();

  if (title) embed.setTitle(title);
  if (imageUrl) embed.setImage(imageUrl);
  if (thumbnailUrl) embed.setThumbnail(thumbnailUrl);
  if (footer) embed.setFooter({ text: footer });
  if (!title && !footer) {
    embed.setAuthor({
      name: interaction.user.username,
      iconURL: interaction.user.displayAvatarURL(),
    });
  }

  await target.send({
    content: pingContent || undefined,
    embeds: [embed],
    allowedMentions: { parse: ["everyone", "roles"] },
  });

  await interaction.editReply({ content: `Announcement sent to <#${channel.id}>.` });
}
