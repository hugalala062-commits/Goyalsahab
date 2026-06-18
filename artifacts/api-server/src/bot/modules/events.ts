import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  TextChannel,
  Client,
} from "discord.js";
import { db } from "@workspace/db";
import { guildEvents, eventRsvps } from "@workspace/db";
import { eq, and } from "drizzle-orm";

function buildEventEmbed(
  event: {
    id: number;
    title: string;
    description: string | null;
    startTime: Date;
    organizerId: string;
  },
  accepts: number,
  declines: number,
  tentatives: number,
): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle(`📅 ${event.title}`)
    .setDescription(event.description ?? "")
    .addFields(
      {
        name: "Start Time",
        value: `<t:${Math.floor(new Date(event.startTime).getTime() / 1000)}:F>`,
      },
      { name: "Organizer", value: `<@${event.organizerId}>` },
      {
        name: "RSVPs",
        value: `✅ **${accepts}** Accept  |  ❌ **${declines}** Decline  |  ❓ **${tentatives}** Tentative`,
      },
    )
    .setFooter({ text: `Event ID: ${event.id}` })
    .setTimestamp();
}

function buildRsvpRow(eventId: number): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`event_rsvp_accept_${eventId}`)
      .setLabel("Accept")
      .setStyle(ButtonStyle.Success)
      .setEmoji("✅"),
    new ButtonBuilder()
      .setCustomId(`event_rsvp_decline_${eventId}`)
      .setLabel("Decline")
      .setStyle(ButtonStyle.Danger)
      .setEmoji("❌"),
    new ButtonBuilder()
      .setCustomId(`event_rsvp_tentative_${eventId}`)
      .setLabel("Tentative")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("❓"),
  );
}

async function getRsvpCounts(
  eventId: number,
): Promise<{ accepts: number; declines: number; tentatives: number }> {
  const rsvps = await db
    .select()
    .from(eventRsvps)
    .where(eq(eventRsvps.eventId, eventId));
  return {
    accepts: rsvps.filter((r) => r.status === "accept").length,
    declines: rsvps.filter((r) => r.status === "decline").length,
    tentatives: rsvps.filter((r) => r.status === "tentative").length,
  };
}

export function registerEventHandlers(client: Client): void {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const id = interaction.customId;
    if (!id.startsWith("event_rsvp_")) return;

    const parts = id.split("_");
    const status = parts[2]!;
    const eventId = parseInt(parts[3]!, 10);

    if (isNaN(eventId)) return;

    const event = await db
      .select()
      .from(guildEvents)
      .where(eq(guildEvents.id, eventId))
      .limit(1);
    if (!event[0]) return;

    const existing = await db
      .select()
      .from(eventRsvps)
      .where(
        and(
          eq(eventRsvps.eventId, eventId),
          eq(eventRsvps.userId, interaction.user.id),
        ),
      )
      .limit(1);

    if (existing[0]) {
      await db
        .update(eventRsvps)
        .set({ status, updatedAt: new Date() })
        .where(eq(eventRsvps.id, existing[0].id));
    } else {
      await db.insert(eventRsvps).values({
        eventId,
        userId: interaction.user.id,
        status,
      });
    }

    const counts = await getRsvpCounts(eventId);
    const embed = buildEventEmbed(event[0], counts.accepts, counts.declines, counts.tentatives);

    await (interaction as ButtonInteraction).update({
      embeds: [embed],
      components: [buildRsvpRow(eventId)],
    });
  });

  client.on("ready", () => {
    setInterval(async () => {
      const now = new Date();
      const soon = new Date(now.getTime() + 15 * 60 * 1000);
      const events = await db.select().from(guildEvents);
      for (const event of events) {
        const start = new Date(event.startTime);
        if (start > now && start <= soon) {
          const guild = client.guilds.cache.get(event.guildId);
          if (!guild) continue;
          const ch = guild.channels.cache.get(event.channelId);
          if (!(ch instanceof TextChannel)) continue;
          const rsvps = await db
            .select()
            .from(eventRsvps)
            .where(
              and(
                eq(eventRsvps.eventId, event.id),
                eq(eventRsvps.status, "accept"),
              ),
            );
          const mentions = rsvps.map((r) => `<@${r.userId}>`).join(" ");
          await ch
            .send(
              `⏰ Reminder! **${event.title}** starts <t:${Math.floor(start.getTime() / 1000)}:R>!\n${mentions}`,
            )
            .catch(() => null);
        }
      }
    }, 5 * 60 * 1000);
  });
}

export async function handleEventCreate(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply();

  const title = interaction.options.getString("title", true);
  const description = interaction.options.getString("description");
  const dateStr = interaction.options.getString("date", true);
  const timeStr = interaction.options.getString("time", true);

  const startTime = new Date(`${dateStr}T${timeStr}:00`);
  if (isNaN(startTime.getTime())) {
    await interaction.editReply({
      content:
        "Invalid date/time format. Use YYYY-MM-DD for date and HH:MM for time.",
    });
    return;
  }

  const inserted = await db
    .insert(guildEvents)
    .values({
      guildId: interaction.guild.id,
      title,
      description,
      startTime,
      channelId: interaction.channelId,
      organizerId: interaction.user.id,
    })
    .returning();

  const event = inserted[0]!;
  const embed = buildEventEmbed(event, 0, 0, 0);
  const row = buildRsvpRow(event.id);

  const msg = await (interaction.channel as TextChannel).send({
    embeds: [embed],
    components: [row],
  });

  await db
    .update(guildEvents)
    .set({ messageId: msg.id })
    .where(eq(guildEvents.id, event.id));

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `Event **${title}** created! RSVP panel posted above.`,
        ),
    ],
  });
}

export async function handleEventList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const events = await db
    .select()
    .from(guildEvents)
    .where(eq(guildEvents.guildId, interaction.guild.id));

  if (!events.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription(
            "No upcoming events. Use `/event create` to schedule one.",
          ),
      ],
    });
    return;
  }

  const lines = events.map(
    (e) =>
      `**#${e.id}** — ${e.title} — <t:${Math.floor(new Date(e.startTime).getTime() / 1000)}:R>`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Upcoming Events")
        .setDescription(lines.join("\n")),
    ],
  });
}

export async function handleEventDelete(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const id = interaction.options.getInteger("id", true);
  await db
    .delete(guildEvents)
    .where(
      and(
        eq(guildEvents.id, id),
        eq(guildEvents.guildId, interaction.guild.id),
      ),
    );
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(`Event #${id} deleted.`),
    ],
  });
}
