import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  TextChannel,
  DMChannel,
} from "discord.js";
import { db } from "@workspace/db";
import { applicationForms, applicationSubmissions, applicationPanels } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const pendingSessions = new Map<
  string,
  {
    formId: number;
    guildId: string;
    questions: string[];
    answers: string[];
    currentQ: number;
    channelId: string;
  }
>();

export function registerApplicationHandlers(client: Client): void {
  client.on("messageCreate", async (message) => {
    if (message.author.bot) return;
    if (message.guild) return;

    const session = pendingSessions.get(message.author.id);
    if (!session) return;

    session.answers.push(message.content);
    session.currentQ++;

    if (session.currentQ < session.questions.length) {
      const nextQ = session.questions[session.currentQ]!;
      await message.channel.send(
        `**Question ${session.currentQ + 1}/${session.questions.length}:** ${nextQ}`,
      );
    } else {
      pendingSessions.delete(message.author.id);

      await db.insert(applicationSubmissions).values({
        formId: session.formId,
        guildId: session.guildId,
        userId: message.author.id,
        answers: session.answers,
        status: "pending",
      });

      const form = await db
        .select()
        .from(applicationForms)
        .where(eq(applicationForms.id, session.formId))
        .limit(1);

      await message.channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Green)
            .setTitle("Application Submitted!")
            .setDescription(
              `Your application for **${form[0]?.name ?? "Unknown"}** has been submitted.\n` +
                `You will be notified of the decision.`,
            ),
        ],
      });

      if (form[0]?.reviewChannelId) {
        const guild = client.guilds.cache.get(session.guildId);
        if (!guild) return;
        const reviewCh = guild.channels.cache.get(
          form[0].reviewChannelId,
        ) as TextChannel | undefined;
        if (!reviewCh) return;

        const sub = await db
          .select()
          .from(applicationSubmissions)
          .where(
            and(
              eq(applicationSubmissions.formId, session.formId),
              eq(applicationSubmissions.userId, message.author.id),
            ),
          )
          .orderBy(applicationSubmissions.createdAt)
          .limit(1);

        const subId = sub[0]?.id;

        const qaLines = session.questions
          .map((q, i) => `**Q${i + 1}:** ${q}\n**A:** ${session.answers[i] ?? "—"}`)
          .join("\n\n");

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`app_approve_${subId}`)
            .setLabel("Approve")
            .setStyle(ButtonStyle.Success)
            .setEmoji("✅"),
          new ButtonBuilder()
            .setCustomId(`app_deny_${subId}`)
            .setLabel("Deny")
            .setStyle(ButtonStyle.Danger)
            .setEmoji("❌"),
        );

        await reviewCh.send({
          embeds: [
            new EmbedBuilder()
              .setColor(Colors.Yellow)
              .setTitle(`New Application: ${form[0].name}`)
              .setDescription(
                `**Applicant:** <@${message.author.id}>\n\n${qaLines}`,
              )
              .setFooter({ text: `Submission ID: ${subId}` })
              .setTimestamp(),
          ],
          components: [row],
        });
      }
    }
  });

  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const id = interaction.customId;

    if (id.startsWith("app_approve_") || id.startsWith("app_deny_")) {
      const isApprove = id.startsWith("app_approve_");
      const subId = parseInt(id.split("_")[2]!, 10);

      await db
        .update(applicationSubmissions)
        .set({
          status: isApprove ? "approved" : "denied",
          reviewedBy: interaction.user.id,
          reviewedAt: new Date(),
        })
        .where(eq(applicationSubmissions.id, subId));

      const sub = await db
        .select()
        .from(applicationSubmissions)
        .where(eq(applicationSubmissions.id, subId))
        .limit(1);

      const form = sub[0]
        ? await db
            .select()
            .from(applicationForms)
            .where(eq(applicationForms.id, sub[0].formId))
            .limit(1)
        : null;

      if (sub[0]) {
        const user = await client.users.fetch(sub[0].userId).catch(() => null);
        if (user) {
          await user
            .send({
              embeds: [
                new EmbedBuilder()
                  .setColor(isApprove ? Colors.Green : Colors.Red)
                  .setTitle(
                    isApprove ? "Application Approved!" : "Application Denied",
                  )
                  .setDescription(
                    isApprove
                      ? `Your application for **${form?.[0]?.name ?? "Unknown"}** has been **approved**! Welcome!`
                      : `Your application for **${form?.[0]?.name ?? "Unknown"}** has been **denied**.`,
                  ),
              ],
            })
            .catch(() => null);
        }
      }

      await (interaction as ButtonInteraction).update({
        embeds: [
          new EmbedBuilder()
            .setColor(isApprove ? Colors.Green : Colors.Red)
            .setTitle(isApprove ? "Application Approved" : "Application Denied")
            .setDescription(
              `Reviewed by <@${interaction.user.id}>`,
            )
            .setTimestamp(),
        ],
        components: [],
      });
    }
  });
}

export async function handleApplicationCreate(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }

  const name = interaction.options.getString("name", true);
  const reviewChannel = interaction.options.getChannel("review_channel");

  await db.insert(applicationForms).values({
    guildId: interaction.guild.id,
    name,
    questions: [],
    reviewChannelId: reviewChannel?.id,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `Application form **"${name}"** created.\n` +
            `Add questions with \`/application addquestion\`.`,
        ),
    ],
  });
}

export async function handleApplicationAddQuestion(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: "You need Manage Server permission.",
      ephemeral: true,
    });
    return;
  }

  const formName = interaction.options.getString("form", true);
  const question = interaction.options.getString("question", true);

  const form = await db
    .select()
    .from(applicationForms)
    .where(
      and(
        eq(applicationForms.guildId, interaction.guild.id),
        eq(applicationForms.name, formName),
      ),
    )
    .limit(1);

  if (!form[0]) {
    await interaction.reply({
      content: `Form "${formName}" not found.`,
      ephemeral: true,
    });
    return;
  }

  const currentQuestions = (form[0].questions as string[]) ?? [];
  currentQuestions.push(question);

  await db
    .update(applicationForms)
    .set({ questions: currentQuestions })
    .where(eq(applicationForms.id, form[0].id));

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `Question added to **"${formName}"**. Total: ${currentQuestions.length} questions.`,
        ),
    ],
  });
}

export async function handleApply(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const formName = interaction.options.getString("form", true);

  const form = await db
    .select()
    .from(applicationForms)
    .where(
      and(
        eq(applicationForms.guildId, interaction.guild.id),
        eq(applicationForms.name, formName),
      ),
    )
    .limit(1);

  if (!form[0]) {
    await interaction.reply({
      content: `Form "${formName}" not found.`,
      ephemeral: true,
    });
    return;
  }

  const questions = (form[0].questions as string[]) ?? [];
  if (!questions.length) {
    await interaction.reply({
      content: "This application form has no questions yet.",
      ephemeral: true,
    });
    return;
  }

  if (pendingSessions.has(interaction.user.id)) {
    await interaction.reply({
      content: "You already have an active application in progress. Check your DMs.",
      ephemeral: true,
    });
    return;
  }

  try {
    const dm = await interaction.user.createDM();
    await dm.send({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Blurple)
          .setTitle(`Application: ${form[0].name}`)
          .setDescription(
            `Starting your application for **${form[0].name}**.\n` +
              `This has **${questions.length}** question(s). Answer each one in this DM.\n\n` +
              `**Question 1/${questions.length}:** ${questions[0]}`,
          ),
      ],
    });

    pendingSessions.set(interaction.user.id, {
      formId: form[0].id,
      guildId: interaction.guild.id,
      questions,
      answers: [],
      currentQ: 0,
      channelId: interaction.channelId,
    });

    await interaction.reply({
      content: "Check your DMs! Your application has started.",
      ephemeral: true,
    });
  } catch {
    await interaction.reply({
      content:
        "I couldn't send you a DM. Please enable DMs from server members and try again.",
      ephemeral: true,
    });
  }
}

export async function handleApplicationList(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const forms = await db
    .select()
    .from(applicationForms)
    .where(eq(applicationForms.guildId, interaction.guild.id));

  if (!forms.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription("No application forms. Use `/application create` to make one."),
      ],
    });
    return;
  }

  const lines = forms.map(
    (f) =>
      `**${f.name}** — ${(f.questions as string[]).length} questions`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Application Forms")
        .setDescription(lines.join("\n")),
    ],
  });
}

const BUTTON_STYLE_MAP: Record<string, ButtonStyle> = {
  Primary: ButtonStyle.Primary,
  Secondary: ButtonStyle.Secondary,
  Success: ButtonStyle.Success,
  Danger: ButtonStyle.Danger,
};

export async function handleApplicationPanel(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "panel-post") {
    const formName = interaction.options.getString("form", true);
    const channel = interaction.options.getChannel("channel", true);
    const title = interaction.options.getString("title");
    const description = interaction.options.getString("description");
    const color = interaction.options.getString("color");
    const thumbnailUrl = interaction.options.getString("thumbnail_url");
    const footer = interaction.options.getString("footer");
    const buttonLabel = interaction.options.getString("button_label") ?? "Apply Now";
    const buttonStyle = interaction.options.getString("button_style") ?? "Primary";

    const form = await db
      .select()
      .from(applicationForms)
      .where(
        and(
          eq(applicationForms.guildId, interaction.guild.id),
          eq(applicationForms.name, formName),
        ),
      )
      .limit(1);

    if (!form[0]) {
      await interaction.reply({ content: `Form **${formName}** not found.`, ephemeral: true });
      return;
    }

    const target = interaction.guild.channels.cache.get(channel.id) as TextChannel | undefined;
    if (!target) {
      await interaction.reply({ content: "Channel not found.", ephemeral: true });
      return;
    }

    const parsedColor = color
      ? parseInt(color.replace("#", ""), 16) || Colors.Blurple
      : Colors.Blurple;

    const embed = new EmbedBuilder()
      .setColor(parsedColor)
      .setTitle(title ?? `${form[0].name} Applications`)
      .setDescription(
        description ??
          `Click the button below to submit your application for **${form[0].name}**.\n\nYou will receive the questions via DM.`,
      )
      .addFields({
        name: "Questions",
        value: String((form[0].questions as string[]).length),
        inline: true,
      });

    if (thumbnailUrl) embed.setThumbnail(thumbnailUrl);
    if (footer) embed.setFooter({ text: footer });
    embed.setTimestamp();

    const style = BUTTON_STYLE_MAP[buttonStyle] ?? ButtonStyle.Primary;
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`apply_form_${form[0].id}`)
        .setLabel(buttonLabel)
        .setStyle(style),
    );

    const msg = await target.send({ embeds: [embed], components: [row] });

    await db.insert(applicationPanels).values({
      guildId: interaction.guild.id,
      formId: form[0].id,
      channelId: channel.id,
      messageId: msg.id,
      title: title ?? null,
      description: description ?? null,
      color: color ?? "#5865F2",
      thumbnailUrl: thumbnailUrl ?? null,
      footerText: footer ?? null,
      buttonLabel,
      buttonStyle,
    });

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setTitle("Application Panel Posted")
          .setDescription(
            `Panel for **${form[0].name}** posted in <#${channel.id}>.\nMembers can click the button to apply — they'll receive questions in DMs.`,
          ),
      ],
      ephemeral: true,
    });
    return;
  }

  if (sub === "panel-edit") {
    const panelId = interaction.options.getInteger("panel_id", true);
    const title = interaction.options.getString("title");
    const description = interaction.options.getString("description");
    const color = interaction.options.getString("color");
    const thumbnailUrl = interaction.options.getString("thumbnail_url");
    const footer = interaction.options.getString("footer");
    const buttonLabel = interaction.options.getString("button_label");
    const buttonStyle = interaction.options.getString("button_style");

    const panel = await db
      .select()
      .from(applicationPanels)
      .where(
        and(
          eq(applicationPanels.guildId, interaction.guild.id),
          eq(applicationPanels.id, panelId),
        ),
      )
      .limit(1);

    if (!panel[0]) {
      await interaction.reply({ content: `Panel #${panelId} not found.`, ephemeral: true });
      return;
    }

    const form = await db
      .select()
      .from(applicationForms)
      .where(eq(applicationForms.id, panel[0].formId))
      .limit(1);

    if (!form[0]) {
      await interaction.reply({ content: "Original form no longer exists.", ephemeral: true });
      return;
    }

    const updates: Partial<typeof applicationPanels.$inferInsert> = { updatedAt: new Date() };
    if (title !== null && title !== undefined) updates.title = title;
    if (description !== null && description !== undefined) updates.description = description;
    if (color !== null && color !== undefined) updates.color = color;
    if (thumbnailUrl !== null && thumbnailUrl !== undefined) updates.thumbnailUrl = thumbnailUrl;
    if (footer !== null && footer !== undefined) updates.footerText = footer;
    if (buttonLabel !== null && buttonLabel !== undefined) updates.buttonLabel = buttonLabel;
    if (buttonStyle !== null && buttonStyle !== undefined) updates.buttonStyle = buttonStyle;

    await db.update(applicationPanels).set(updates).where(eq(applicationPanels.id, panelId));

    const merged = { ...panel[0], ...updates };
    const parsedColor = merged.color
      ? parseInt(merged.color.replace("#", ""), 16) || Colors.Blurple
      : Colors.Blurple;

    const embed = new EmbedBuilder()
      .setColor(parsedColor)
      .setTitle(merged.title ?? `${form[0].name} Applications`)
      .setDescription(
        merged.description ??
          `Click the button below to submit your application for **${form[0].name}**.\n\nYou will receive the questions via DM.`,
      )
      .addFields({
        name: "Questions",
        value: String((form[0].questions as string[]).length),
        inline: true,
      })
      .setTimestamp();

    if (merged.thumbnailUrl) embed.setThumbnail(merged.thumbnailUrl);
    if (merged.footerText) embed.setFooter({ text: merged.footerText });

    const style = BUTTON_STYLE_MAP[merged.buttonStyle ?? "Primary"] ?? ButtonStyle.Primary;
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`apply_form_${form[0].id}`)
        .setLabel(merged.buttonLabel ?? "Apply Now")
        .setStyle(style),
    );

    try {
      const ch = interaction.guild.channels.cache.get(panel[0].channelId) as TextChannel | undefined;
      if (ch && panel[0].messageId) {
        const msg = await ch.messages.fetch(panel[0].messageId);
        await msg.edit({ embeds: [embed], components: [row] });
      }
    } catch {
      // Message may have been deleted
    }

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Green)
          .setDescription(`Panel #${panelId} updated successfully.`),
      ],
      ephemeral: true,
    });
    return;
  }

  if (sub === "panel-list") {
    const panels = await db
      .select()
      .from(applicationPanels)
      .where(eq(applicationPanels.guildId, interaction.guild.id));

    if (!panels.length) {
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Grey)
            .setDescription("No panels posted yet. Use `/application panel post` to create one."),
        ],
        ephemeral: true,
      });
      return;
    }

    const lines = panels.map(
      (p) => `**#${p.id}** — <#${p.channelId}> • Form ID: ${p.formId} • Button: \`${p.buttonLabel}\``,
    );

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Blurple)
          .setTitle("Application Panels")
          .setDescription(lines.join("\n"))
          .setFooter({ text: "Use /application panel edit [panel_id] to customize" }),
      ],
      ephemeral: true,
    });
  }
}
