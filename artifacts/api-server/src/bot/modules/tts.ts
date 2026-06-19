import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from "discord.js";
import {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  getVoiceConnection,
  StreamType,
  VoiceConnectionStatus,
  entersState,
} from "@discordjs/voice";
import googleTTS from "google-tts-api";
import ffmpegPath from "ffmpeg-static";
import { spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import { logger } from "../../lib/logger.js";

// Set ffmpeg path for prism-media
if (ffmpegPath) {
  process.env["FFMPEG_PATH"] = ffmpegPath;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function streamFromUrl(url: string): PassThrough {
  const pass = new PassThrough();
  if (!ffmpegPath) {
    pass.destroy(new Error("ffmpeg-static not found"));
    return pass;
  }
  const proc = spawn(ffmpegPath, [
    "-i", url,
    "-acodec", "libopus",
    "-f", "opus",
    "-ar", "48000",
    "-ac", "2",
    "-vn",
    "pipe:1",
  ], { stdio: ["ignore", "pipe", "ignore"] });

  proc.stdout.pipe(pass);
  proc.on("error", (err) => pass.destroy(err));
  proc.stdout.on("error", (err) => pass.destroy(err));
  return pass;
}

// ── /tts say ──────────────────────────────────────────────────────────────────

export async function handleTtsSay(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const member = interaction.guild.members.cache.get(interaction.user.id);
  const voiceChannel = member?.voice.channel;

  if (!voiceChannel || !("joinable" in voiceChannel)) {
    await interaction.reply({ content: "You need to be in a voice channel to use TTS!", ephemeral: true });
    return;
  }

  const text = interaction.options.getString("message", true);
  const lang = interaction.options.getString("lang") ?? "en";

  if (text.length > 200) {
    await interaction.reply({ content: "Message is too long — max 200 characters.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const urls = googleTTS.getAllAudioUrls(text, { lang, slow: false, host: "https://translate.google.com" });

    let connection = getVoiceConnection(interaction.guild.id);
    if (!connection) {
      connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: interaction.guild.id,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: false,
        selfMute: false,
      });
      try {
        await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      } catch {
        connection.destroy();
        await interaction.editReply("Could not connect to the voice channel.");
        return;
      }
    }

    const player = createAudioPlayer();
    connection.subscribe(player);

    const playNext = async (index: number): Promise<void> => {
      if (index >= urls.length) {
        // All done — disconnect after a short pause
        setTimeout(() => {
          const conn = getVoiceConnection(interaction.guild!.id);
          if (conn && player.state.status === AudioPlayerStatus.Idle) conn.destroy();
        }, 2000);
        return;
      }

      const stream = streamFromUrl(urls[index]!.url);
      const resource = createAudioResource(stream, { inputType: StreamType.OggOpus });
      player.play(resource);

      player.once(AudioPlayerStatus.Idle, () => {
        playNext(index + 1).catch((err) => logger.error({ err }, "TTS playNext error"));
      });
    };

    await playNext(0);
    await interaction.editReply(`🔊 Speaking: **${text}**`);
  } catch (err) {
    logger.error({ err }, "TTS error");
    await interaction.editReply("Failed to play TTS audio.");
  }
}

// ── /tts stop ──────────────────────────────────────────────────────────────────

export async function handleTtsStop(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const connection = getVoiceConnection(interaction.guild.id);
  if (!connection) {
    await interaction.reply({ content: "I'm not in a voice channel.", ephemeral: true });
    return;
  }
  connection.destroy();
  await interaction.reply({ content: "✅ Disconnected and TTS stopped.", ephemeral: true });
}
