import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  TextChannel,
} from "discord.js";
import { db } from "@workspace/db";
import { youtubeSubscriptions, twitchSubscriptions } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { logger } from "../../lib/logger.js";

async function fetchYoutubeRss(channelId: string): Promise<{ videoId: string; title: string; url: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
    );
    if (!res.ok) return null;
    const xml = await res.text();

    const videoIdMatch = xml.match(/<yt:videoId>(.*?)<\/yt:videoId>/);
    const titleMatch = xml.match(/<title>(.*?)<\/title>/s);

    if (!videoIdMatch || !titleMatch) return null;

    const videoId = videoIdMatch[1]!;
    const titles = xml.match(/<title>(.*?)<\/title>/gs) ?? [];
    const title = titles[1]?.replace(/<\/?title>/g, "") ?? "New Video";

    return {
      videoId,
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  } catch {
    return null;
  }
}

async function fetchYoutubeChannelName(channelId: string): Promise<string> {
  try {
    const res = await fetch(`https://www.youtube.com/channel/${channelId}`);
    const html = await res.text();
    const match = html.match(/"channelName":"(.*?)"/);
    return match?.[1] ?? channelId;
  } catch {
    return channelId;
  }
}

async function checkYoutubeFeeds(client: Client): Promise<void> {
  const subs = await db.select().from(youtubeSubscriptions);

  for (const sub of subs) {
    const latest = await fetchYoutubeRss(sub.youtubeChannelId);
    if (!latest) continue;
    if (latest.videoId === sub.lastVideoId) continue;

    await db
      .update(youtubeSubscriptions)
      .set({ lastVideoId: latest.videoId })
      .where(eq(youtubeSubscriptions.id, sub.id));

    const guild = client.guilds.cache.get(sub.guildId);
    if (!guild) continue;
    const ch = guild.channels.cache.get(sub.notifChannelId) as
      | TextChannel
      | undefined;
    if (!ch) continue;

    await ch
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xff0000)
            .setTitle(`🎥 New Video from ${sub.youtubeChannelName}`)
            .setDescription(`**${latest.title}**\n${latest.url}`)
            .setURL(latest.url)
            .setTimestamp(),
        ],
      })
      .catch(() => null);
  }
}

async function checkTwitchStreams(client: Client): Promise<void> {
  const token = process.env["TWITCH_CLIENT_ID"];
  const secret = process.env["TWITCH_CLIENT_SECRET"];
  if (!token || !secret) return;

  const subs = await db.select().from(twitchSubscriptions);

  for (const sub of subs) {
    try {
      const tokenRes = await fetch(
        `https://id.twitch.tv/oauth2/token?client_id=${token}&client_secret=${secret}&grant_type=client_credentials`,
        { method: "POST" },
      );
      const tokenData = (await tokenRes.json()) as { access_token: string };
      const accessToken = tokenData.access_token;

      const streamRes = await fetch(
        `https://api.twitch.tv/helix/streams?user_login=${sub.twitchUsername}`,
        {
          headers: {
            "Client-ID": token,
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );
      const streamData = (await streamRes.json()) as {
        data: { title: string; game_name: string; thumbnail_url: string }[];
      };
      const isLive = streamData.data.length > 0;
      const stream = streamData.data[0];

      if (isLive && !sub.isLive) {
        await db
          .update(twitchSubscriptions)
          .set({ isLive: true, lastStreamTitle: stream?.title ?? null })
          .where(eq(twitchSubscriptions.id, sub.id));

        const guild = client.guilds.cache.get(sub.guildId);
        if (!guild) continue;
        const ch = guild.channels.cache.get(sub.notifChannelId) as
          | TextChannel
          | undefined;
        if (!ch) continue;

        const embed = new EmbedBuilder()
          .setColor(0x9146ff)
          .setTitle(`🔴 ${sub.twitchUsername} is now LIVE!`)
          .setDescription(stream?.title ?? "")
          .addFields({ name: "Game", value: stream?.game_name ?? "Unknown" })
          .setURL(`https://twitch.tv/${sub.twitchUsername}`)
          .setTimestamp();

        if (stream?.thumbnail_url) {
          embed.setImage(
            stream.thumbnail_url
              .replace("{width}", "1280")
              .replace("{height}", "720"),
          );
        }

        await ch.send({ embeds: [embed] }).catch(() => null);
      } else if (!isLive && sub.isLive) {
        await db
          .update(twitchSubscriptions)
          .set({ isLive: false })
          .where(eq(twitchSubscriptions.id, sub.id));
      }
    } catch (err) {
      logger.error({ err, twitchUsername: sub.twitchUsername }, "Twitch check failed");
    }
  }
}

export function registerCreatorHandlers(client: Client): void {
  client.on("ready", () => {
    setTimeout(() => checkYoutubeFeeds(client), 10_000);
    setInterval(() => checkYoutubeFeeds(client), 10 * 60 * 1000);

    setInterval(() => checkTwitchStreams(client), 5 * 60 * 1000);
  });
}

export async function handleYoutubeAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  await interaction.deferReply();

  const channelId = interaction.options.getString("channel_id", true);
  const notifChannel = interaction.options.getChannel("notif_channel", true);

  const name = await fetchYoutubeChannelName(channelId);
  const latest = await fetchYoutubeRss(channelId);

  await db.insert(youtubeSubscriptions).values({
    guildId: interaction.guild.id,
    notifChannelId: notifChannel.id,
    youtubeChannelId: channelId,
    youtubeChannelName: name,
    lastVideoId: latest?.videoId ?? null,
  });

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(0xff0000)
        .setDescription(
          `Now watching **${name}** for new uploads. Notifications will go to <#${notifChannel.id}>.`,
        ),
    ],
  });
}

export async function handleYoutubeRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const id = interaction.options.getInteger("id", true);

  await db
    .delete(youtubeSubscriptions)
    .where(
      and(
        eq(youtubeSubscriptions.guildId, interaction.guild.id),
        eq(youtubeSubscriptions.id, id),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder().setColor(Colors.Green).setDescription(`YouTube subscription #${id} removed.`),
    ],
  });
}

export async function handleYoutubeList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const subs = await db
    .select()
    .from(youtubeSubscriptions)
    .where(eq(youtubeSubscriptions.guildId, interaction.guild.id));

  if (!subs.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription("No YouTube subscriptions. Use `/youtube add` to watch a channel."),
      ],
    });
    return;
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0xff0000)
        .setTitle("YouTube Subscriptions")
        .setDescription(
          subs
            .map(
              (s) =>
                `**#${s.id}** — [${s.youtubeChannelName}](https://youtube.com/channel/${s.youtubeChannelId}) → <#${s.notifChannelId}>`,
            )
            .join("\n"),
        ),
    ],
  });
}

export async function handleTwitchAdd(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const username = interaction.options.getString("username", true).toLowerCase();
  const notifChannel = interaction.options.getChannel("notif_channel", true);

  await db.insert(twitchSubscriptions).values({
    guildId: interaction.guild.id,
    notifChannelId: notifChannel.id,
    twitchUsername: username,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x9146ff)
        .setDescription(
          `Now watching **${username}** on Twitch. Go-live alerts will go to <#${notifChannel.id}>.${
            !process.env["TWITCH_CLIENT_ID"]
              ? "\n\n**Note:** Set `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` secrets to enable Twitch polling."
              : ""
          }`,
        ),
    ],
  });
}

export async function handleTwitchRemove(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const id = interaction.options.getInteger("id", true);

  await db
    .delete(twitchSubscriptions)
    .where(
      and(
        eq(twitchSubscriptions.guildId, interaction.guild.id),
        eq(twitchSubscriptions.id, id),
      ),
    );

  await interaction.reply({
    embeds: [
      new EmbedBuilder().setColor(Colors.Green).setDescription(`Twitch subscription #${id} removed.`),
    ],
  });
}

export async function handleTwitchList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const subs = await db
    .select()
    .from(twitchSubscriptions)
    .where(eq(twitchSubscriptions.guildId, interaction.guild.id));

  if (!subs.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription("No Twitch subscriptions. Use `/twitch add` to watch a streamer."),
      ],
    });
    return;
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x9146ff)
        .setTitle("Twitch Subscriptions")
        .setDescription(
          subs
            .map(
              (s) =>
                `**#${s.id}** — [${s.twitchUsername}](https://twitch.tv/${s.twitchUsername}) → <#${s.notifChannelId}> ${s.isLive ? "🔴 LIVE" : "⚫ Offline"}`,
            )
            .join("\n"),
        ),
    ],
  });
}
