import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
  TextChannel,
  CategoryChannel,
  VoiceChannel,
} from "discord.js";

// ── /deletechannel ──
export async function handleDeleteChannel(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }
  const channel = interaction.options.getChannel("channel", true);
  const reason = interaction.options.getString("reason") ?? "Deleted by admin";

  const target = interaction.guild.channels.cache.get(channel.id);
  if (!target) {
    await interaction.reply({ content: "Channel not found.", ephemeral: true });
    return;
  }

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`Deleting **#${target.name}**...`)],
    ephemeral: true,
  });

  await target.delete(reason).catch(() => null);
}

// ── /duplicatechannel ──
export async function handleDuplicateChannel(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }

  const channelOption = interaction.options.getChannel("channel", true);
  const newName = interaction.options.getString("name");
  const channel = interaction.guild.channels.cache.get(channelOption.id);

  if (!channel || channel.isThread()) {
    await interaction.reply({ content: "Channel not found or cannot be cloned.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const cloned = await (channel as import("discord.js").NonThreadGuildBasedChannel).clone({
      name: newName ?? `${channel.name}-copy`,
      reason: `Duplicated by ${interaction.user.tag}`,
    });
    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setDescription(`Channel cloned: <#${cloned.id}>`),
      ],
    });
  } catch (err) {
    await interaction.editReply({ content: "Failed to duplicate channel." });
  }
}

// ── /deleterole ──
export async function handleDeleteRole(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
    await interaction.reply({ content: "You need Manage Roles permission.", ephemeral: true });
    return;
  }

  const roleOption = interaction.options.getRole("role", true);
  const reason = interaction.options.getString("reason") ?? "Deleted by admin";
  const role = interaction.guild.roles.cache.get(roleOption.id);

  if (!role) {
    await interaction.reply({ content: "Role not found.", ephemeral: true });
    return;
  }

  const me = interaction.guild.members.me;
  if (me && role.comparePositionTo(me.roles.highest) >= 0) {
    await interaction.reply({ content: "That role is higher than or equal to my highest role.", ephemeral: true });
    return;
  }

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`Deleted role **${role.name}**.`)],
    ephemeral: true,
  });

  await role.delete(reason).catch(() => null);
}

// ── /duplicaterole ──
export async function handleDuplicateRole(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
    await interaction.reply({ content: "You need Manage Roles permission.", ephemeral: true });
    return;
  }

  const roleOption = interaction.options.getRole("role", true);
  const newName = interaction.options.getString("name");
  const role = interaction.guild.roles.cache.get(roleOption.id);

  if (!role) {
    await interaction.reply({ content: "Role not found.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const newRole = await interaction.guild.roles.create({
      name: newName ?? `${role.name} (copy)`,
      color: role.color,
      hoist: role.hoist,
      mentionable: role.mentionable,
      permissions: role.permissions,
      reason: `Duplicated by ${interaction.user.tag}`,
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setTitle("Role Duplicated")
          .addFields(
            { name: "Original", value: `<@&${role.id}>`, inline: true },
            { name: "New Role", value: `<@&${newRole.id}>`, inline: true },
          ),
      ],
    });
  } catch {
    await interaction.editReply({ content: "Failed to duplicate role." });
  }
}
