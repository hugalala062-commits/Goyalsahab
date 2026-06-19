import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
  VoiceState,
  VoiceChannel,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  ButtonInteraction,
  ComponentType,
  Message,
} from "discord.js";
import { db } from "@workspace/db";
import { tempVoiceChannels, voiceHubConfig } from "@workspace/db";
import { eq, and } from "drizzle-orm";

async function getHubConfig(guildId: string) {
  const rows = await db.select().from(voiceHubConfig).where(eq(voiceHubConfig.guildId, guildId)).limit(1);
  return rows[0] ?? null;
}

async function getOwnerChannel(guildId: string, userId: string) {
  const rows = await db
    .select()
    .from(tempVoiceChannels)
    .where(and(eq(tempVoiceChannels.guildId, guildId), eq(tempVoiceChannels.ownerId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export function registerVoiceHandlers(client: Client): void {
  client.on("voiceStateUpdate", async (oldState: VoiceState, newState: VoiceState) => {
    if (!newState.guild) return;
    const guildId = newState.guild.id;
    const cfg = await getHubConfig(guildId);
    const triggerChannelId = cfg?.hubChannelId;
    const categoryId = cfg?.categoryId;
    const defaultLimit = cfg?.defaultUserLimit ?? 10;

    // User joined hub → create temp channel
    if (newState.channelId && newState.channelId === triggerChannelId) {
      const member = newState.member;
      if (!member) return;

      const tempChannel = await newState.guild.channels.create({
        name: `${member.user.username}'s Channel`,
        type: ChannelType.GuildVoice,
        parent: categoryId ?? undefined,
        userLimit: defaultLimit,
        permissionOverwrites: [
          {
            id: member.id,
            allow: [
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.MuteMembers,
              PermissionFlagsBits.DeafenMembers,
              PermissionFlagsBits.MoveMembers,
            ],
          },
        ],
      });

      await member.voice.setChannel(tempChannel).catch(() => null);
      await db.insert(tempVoiceChannels).values({ guildId, channelId: tempChannel.id, ownerId: member.id });
    }

    // User left a temp channel → delete if empty
    if (oldState.channelId && oldState.channelId !== triggerChannelId) {
      const tempEntry = await db
        .select()
        .from(tempVoiceChannels)
        .where(and(eq(tempVoiceChannels.guildId, guildId), eq(tempVoiceChannels.channelId, oldState.channelId)))
        .limit(1);
      if (!tempEntry[0]) return;
      const channel = oldState.guild.channels.cache.get(oldState.channelId) as VoiceChannel | undefined;
      if (channel && channel.members.size === 0) {
        await channel.delete("Temp voice channel empty").catch(() => null);
        await db.delete(tempVoiceChannels).where(eq(tempVoiceChannels.id, tempEntry[0].id));
      }
    }
  });
}

// ── /voicemaster setup ──
export async function handleVoiceMasterSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "You need Manage Channels permission.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const category = await interaction.guild.channels.create({
    name: "Voice Channels",
    type: ChannelType.GuildCategory,
  });

  const triggerChannel = await interaction.guild.channels.create({
    name: "➕ Join to Create",
    type: ChannelType.GuildVoice,
    parent: category.id,
  });

  const waitingRoom = await interaction.guild.channels.create({
    name: "🔔 Waiting Room",
    type: ChannelType.GuildVoice,
    parent: category.id,
  });

  await db
    .insert(voiceHubConfig)
    .values({
      guildId: interaction.guild.id,
      hubChannelId: triggerChannel.id,
      categoryId: category.id,
      waitingRoomChannelId: waitingRoom.id,
    })
    .onConflictDoUpdate({
      target: voiceHubConfig.guildId,
      set: {
        hubChannelId: triggerChannel.id,
        categoryId: category.id,
        waitingRoomChannelId: waitingRoom.id,
        updatedAt: new Date(),
      },
    });

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("VoiceMaster Setup Complete ✅")
        .setDescription(
          `Join **${triggerChannel.name}** to get your own voice channel!\nWaiting room: <#${waitingRoom.id}>`,
        ),
    ],
  });
}

// ── /vc lock ──
export async function handleVcLock(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false });
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`🔒 **${channel.name}** is now locked.`)],
    ephemeral: true,
  });
}

// ── /vc unlock ──
export async function handleVcUnlock(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: null });
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`🔓 **${channel.name}** is now unlocked.`)],
    ephemeral: true,
  });
}

// ── /vc limit ──
export async function handleVcLimit(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const limit = interaction.options.getInteger("limit", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  await channel.setUserLimit(limit);
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Blurple).setDescription(`👥 **${channel.name}** user limit set to **${limit === 0 ? "unlimited" : limit}**.`)],
    ephemeral: true,
  });
}

// ── /vc rename ──
export async function handleVcRename(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const name = interaction.options.getString("name", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  const old = channel.name;
  await channel.setName(name);
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Blurple).setDescription(`✏️ Renamed **${old}** → **${name}**.`)],
    ephemeral: true,
  });
}

// ── /vc kick ──
export async function handleVcKick(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const targetUser = interaction.options.getUser("user", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const member = interaction.guild.members.cache.get(targetUser.id);
  if (!member?.voice.channelId || member.voice.channelId !== entry.channelId) {
    await interaction.reply({ content: "That user is not in your channel.", ephemeral: true });
    return;
  }
  await member.voice.disconnect("Kicked from temp VC by owner");
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Orange).setDescription(`Kicked **${targetUser.username}** from your channel.`)],
    ephemeral: true,
  });
}

// ── /vc ban ──
export async function handleVcBan(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const targetUser = interaction.options.getUser("user", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  await channel.permissionOverwrites.edit(targetUser.id, { Connect: false, ViewChannel: false });
  const member = interaction.guild.members.cache.get(targetUser.id);
  if (member?.voice.channelId === entry.channelId) {
    await member.voice.disconnect("Banned from temp VC").catch(() => null);
  }
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Red).setDescription(`Banned **${targetUser.username}** from your channel.`)],
    ephemeral: true,
  });
}

// ── /vc unban ──
export async function handleVcUnban(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const targetUser = interaction.options.getUser("user", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (!channel) {
    await interaction.reply({ content: "Your channel wasn't found.", ephemeral: true });
    return;
  }
  await channel.permissionOverwrites.delete(targetUser.id);
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Unbanned **${targetUser.username}** from your channel.`)],
    ephemeral: true,
  });
}

// ── /vc transfer ──
export async function handleVcTransfer(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const targetUser = interaction.options.getUser("user", true);
  const entry = await getOwnerChannel(interaction.guild.id, interaction.user.id);
  if (!entry) {
    await interaction.reply({ content: "You don't own a temp voice channel.", ephemeral: true });
    return;
  }
  await db
    .update(tempVoiceChannels)
    .set({ ownerId: targetUser.id })
    .where(eq(tempVoiceChannels.id, entry.id));

  const channel = interaction.guild.channels.cache.get(entry.channelId) as VoiceChannel | undefined;
  if (channel) {
    await channel.permissionOverwrites.delete(interaction.user.id).catch(() => null);
    await channel.permissionOverwrites.edit(targetUser.id, {
      ManageChannels: true,
      MuteMembers: true,
      DeafenMembers: true,
      MoveMembers: true,
    }).catch(() => null);
  }

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Transferred ownership of the channel to <@${targetUser.id}>.`)],
    ephemeral: true,
  });
}

// ── /vc claim ──
export async function handleVcClaim(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const member = interaction.guild.members.cache.get(interaction.user.id);
  if (!member?.voice.channelId) {
    await interaction.reply({ content: "You need to be in a voice channel.", ephemeral: true });
    return;
  }
  const entry = await db
    .select()
    .from(tempVoiceChannels)
    .where(and(eq(tempVoiceChannels.guildId, interaction.guild.id), eq(tempVoiceChannels.channelId, member.voice.channelId)))
    .limit(1);

  if (!entry[0]) {
    await interaction.reply({ content: "This is not a managed temp voice channel.", ephemeral: true });
    return;
  }

  const ownerInChannel = interaction.guild.channels.cache
    .get(entry[0].channelId)
    ?.isVoiceBased()
    ? (interaction.guild.channels.cache.get(entry[0].channelId) as VoiceChannel).members.has(entry[0].ownerId)
    : false;

  if (ownerInChannel) {
    await interaction.reply({ content: "The channel owner is still in the channel.", ephemeral: true });
    return;
  }

  await db.update(tempVoiceChannels).set({ ownerId: interaction.user.id }).where(eq(tempVoiceChannels.id, entry[0].id));
  const channel = interaction.guild.channels.cache.get(entry[0].channelId) as VoiceChannel | undefined;
  if (channel) {
    await channel.permissionOverwrites.edit(interaction.user.id, {
      ManageChannels: true, MuteMembers: true, DeafenMembers: true, MoveMembers: true,
    }).catch(() => null);
  }

  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription("You are now the owner of this channel.")],
    ephemeral: true,
  });
}

// ── /dragme ──
export async function handleDragMe(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const member = interaction.guild.members.cache.get(interaction.user.id);
  if (!member?.voice.channelId) {
    await interaction.reply({ content: "You need to be in a voice channel (e.g. the Waiting Room) to use this.", ephemeral: true });
    return;
  }

  const fromChannel = interaction.guild.channels.cache.get(member.voice.channelId) as VoiceChannel | undefined;
  const channelName = fromChannel?.name ?? "a voice channel";

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`dragme_accept_${interaction.user.id}`)
      .setLabel(`🧲 Drag ${interaction.user.username} in`)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("dragme_deny")
      .setLabel("Deny")
      .setStyle(ButtonStyle.Secondary),
  );

  const embed = new EmbedBuilder()
    .setColor(Colors.Blue)
    .setTitle("🧲 Drag Request")
    .setDescription(`**<@${interaction.user.id}>** is in **${channelName}** and wants to be dragged into your voice channel.`)
    .setThumbnail(interaction.user.displayAvatarURL())
    .setTimestamp();

  await interaction.reply({ embeds: [embed], components: [row] });

  // Collect the drag button click
  const msg = await interaction.fetchReply() as Message;
  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120_000,
    filter: (btn) => {
      const clicker = interaction.guild!.members.cache.get(btn.user.id);
      return !!clicker?.permissions.has(PermissionFlagsBits.MoveMembers);
    },
  });

  collector.on("collect", async (btn: ButtonInteraction) => {
    collector.stop();
    if (btn.customId === "dragme_deny") {
      await btn.update({ content: "Request denied.", embeds: [], components: [] });
      return;
    }

    const dragger = interaction.guild!.members.cache.get(btn.user.id);
    if (!dragger?.voice.channelId) {
      await btn.reply({ content: "You need to be in a voice channel to drag someone.", ephemeral: true });
      return;
    }

    const target = interaction.guild!.members.cache.get(interaction.user.id);
    if (!target?.voice.channelId) {
      await btn.update({ content: `<@${interaction.user.id}> is no longer in a voice channel.`, embeds: [], components: [] });
      return;
    }

    await target.voice.setChannel(dragger.voice.channelId, "DragMe request accepted").catch(() => null);
    await btn.update({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setDescription(`✅ <@${btn.user.id}> dragged <@${interaction.user.id}> into <#${dragger.voice.channelId}>!`),
      ],
      components: [],
    });
  });

  collector.on("end", async (_, reason) => {
    if (reason === "time") {
      await interaction.editReply({ content: "Drag request expired.", embeds: [], components: [] }).catch(() => null);
    }
  });
}
