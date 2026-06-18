import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ChannelType,
  VoiceState,
  VoiceChannel,
} from "discord.js";
import { db } from "@workspace/db";
import { tempVoiceChannels, guildSettings } from "@workspace/db";
import { eq, and } from "drizzle-orm";

export function registerVoiceHandlers(client: Client): void {
  client.on("voiceStateUpdate", async (oldState: VoiceState, newState: VoiceState) => {
    if (!newState.guild) return;
    const guildId = newState.guild.id;

    const settings = await db
      .select()
      .from(guildSettings)
      .where(eq(guildSettings.guildId, guildId))
      .limit(1);

    const triggerChannelId = settings[0]?.voiceTriggerChannelId;
    const categoryId = settings[0]?.voiceCategoryId;

    if (newState.channelId && newState.channelId === triggerChannelId) {
      const member = newState.member;
      if (!member) return;

      const tempChannel = await newState.guild.channels.create({
        name: `${member.user.username}'s Channel`,
        type: ChannelType.GuildVoice,
        parent: categoryId ?? undefined,
        userLimit: 10,
        permissionOverwrites: [
          {
            id: member.id,
            allow: [
              PermissionFlagsBits.ManageChannels,
              PermissionFlagsBits.MuteMembers,
              PermissionFlagsBits.DeafenMembers,
            ],
          },
        ],
      });

      await member.voice.setChannel(tempChannel).catch(() => null);

      await db.insert(tempVoiceChannels).values({
        guildId,
        channelId: tempChannel.id,
        ownerId: member.id,
      });
    }

    if (oldState.channelId && oldState.channelId !== triggerChannelId) {
      const tempEntry = await db
        .select()
        .from(tempVoiceChannels)
        .where(
          and(
            eq(tempVoiceChannels.guildId, guildId),
            eq(tempVoiceChannels.channelId, oldState.channelId),
          ),
        )
        .limit(1);

      if (!tempEntry[0]) return;

      const channel = oldState.guild.channels.cache.get(
        oldState.channelId,
      ) as VoiceChannel | undefined;

      if (channel && channel.members.size === 0) {
        await channel.delete("Temporary voice channel empty").catch(() => null);
        await db
          .delete(tempVoiceChannels)
          .where(eq(tempVoiceChannels.id, tempEntry[0].id));
      }
    }
  });
}

export async function handleVoiceMasterSetup(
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

  const triggerChannel = interaction.options.getChannel("channel", true);

  let categoryId: string | undefined;
  const category = await interaction.guild.channels.create({
    name: "Voice Channels",
    type: ChannelType.GuildCategory,
    reason: "VoiceMaster category",
  });
  categoryId = category.id;

  await db
    .insert(guildSettings)
    .values({
      guildId: interaction.guild.id,
      voiceTriggerChannelId: triggerChannel.id,
      voiceCategoryId: categoryId,
    })
    .onConflictDoUpdate({
      target: guildSettings.guildId,
      set: {
        voiceTriggerChannelId: triggerChannel.id,
        voiceCategoryId: categoryId,
      },
    });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("VoiceMaster Setup Complete")
        .setDescription(
          `When members join <#${triggerChannel.id}>, a private voice channel will be created for them automatically.\n` +
            `Channels are deleted when everyone leaves.`,
        ),
    ],
  });
}
