import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  PermissionFlagsBits,
  TextChannel,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  ComponentType,
  Message,
} from "discord.js";
import { db } from "@workspace/db";
import { economyConfig, economyBalances, shopItems, autoresponders } from "@workspace/db";
import { eq, and, desc, ne } from "drizzle-orm";

// ── In-memory cooldown maps ──
const messageCooldowns = new Map<string, number>(); // `${guildId}:${userId}` → timestamp

async function getConfig(guildId: string) {
  const rows = await db.select().from(economyConfig).where(eq(economyConfig.guildId, guildId)).limit(1);
  if (rows[0]) return rows[0];
  const inserted = await db.insert(economyConfig).values({ guildId }).returning();
  return inserted[0]!;
}

async function getBalance(guildId: string, userId: string) {
  const rows = await db
    .select()
    .from(economyBalances)
    .where(and(eq(economyBalances.guildId, guildId), eq(economyBalances.userId, userId)))
    .limit(1);
  if (rows[0]) return rows[0];
  const inserted = await db.insert(economyBalances).values({ guildId, userId }).returning();
  return inserted[0]!;
}

async function addBalance(guildId: string, userId: string, amount: number) {
  const bal = await getBalance(guildId, userId);
  await db
    .update(economyBalances)
    .set({
      balance: Math.max(0, bal.balance + amount),
      totalEarned: amount > 0 ? bal.totalEarned + amount : bal.totalEarned,
      updatedAt: new Date(),
    })
    .where(eq(economyBalances.id, bal.id));
  return Math.max(0, bal.balance + amount);
}

// ── Passive message earnings ──
export function registerEconomyHandlers(client: Client): void {
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;
    const key = `${message.guild.id}:${message.author.id}`;
    const now = Date.now();
    const last = messageCooldowns.get(key) ?? 0;
    if (now - last < 60_000) return;
    messageCooldowns.set(key, now);

    const cfg = await getConfig(message.guild.id);
    const earn =
      Math.floor(Math.random() * (cfg.messageEarnMax - cfg.messageEarnMin + 1)) +
      cfg.messageEarnMin;
    await addBalance(message.guild.id, message.author.id, earn);
  });

  // Autoresponder listener
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;
    const rows = await db
      .select()
      .from(autoresponders)
      .where(and(eq(autoresponders.guildId, message.guild.id), eq(autoresponders.enabled, true)));

    const content = message.content.toLowerCase();
    for (const ar of rows) {
      if (content.includes(ar.trigger.toLowerCase())) {
        if (ar.embedColor || ar.embedTitle) {
          const color = ar.embedColor
            ? parseInt(ar.embedColor.replace("#", ""), 16) || Colors.Blurple
            : Colors.Blurple;
          const embed = new EmbedBuilder().setColor(color).setDescription(ar.response);
          if (ar.embedTitle) embed.setTitle(ar.embedTitle);
          await message.channel.send({ embeds: [embed] }).catch(() => null);
        } else {
          await message.channel.send(ar.response).catch(() => null);
        }
        break;
      }
    }
  });
}

// ── /economy setup ──
export async function handleEconomySetup(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const name = interaction.options.getString("name") ?? "coins";
  const symbol = interaction.options.getString("symbol") ?? "🪙";
  const daily = interaction.options.getInteger("daily") ?? 100;

  await db
    .insert(economyConfig)
    .values({ guildId: interaction.guild.id, currencyName: name, currencySymbol: symbol, dailyAmount: daily })
    .onConflictDoUpdate({
      target: economyConfig.guildId,
      set: { currencyName: name, currencySymbol: symbol, dailyAmount: daily, updatedAt: new Date() },
    });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Economy Configured")
        .setDescription(
          `Currency set to **${symbol} ${name}**.\nDaily reward: **${symbol} ${daily}**.`,
        ),
    ],
  });
}

// ── /balance ──
export async function handleBalance(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user") ?? interaction.user;
  const [cfg, bal] = await Promise.all([
    getConfig(interaction.guild.id),
    getBalance(interaction.guild.id, target.id),
  ]);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle(`${target.username}'s Balance`)
        .setThumbnail(target.displayAvatarURL())
        .addFields(
          { name: "Balance", value: `${cfg.currencySymbol} **${bal.balance.toLocaleString()}** ${cfg.currencyName}`, inline: true },
          { name: "Total Earned", value: `${cfg.currencySymbol} ${bal.totalEarned.toLocaleString()}`, inline: true },
        ),
    ],
  });
}

// ── /daily ──
export async function handleDaily(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const [cfg, bal] = await Promise.all([
    getConfig(interaction.guild.id),
    getBalance(interaction.guild.id, interaction.user.id),
  ]);

  if (bal.lastDaily) {
    const diff = Date.now() - new Date(bal.lastDaily).getTime();
    if (diff < 24 * 60 * 60 * 1000) {
      const next = new Date(new Date(bal.lastDaily).getTime() + 24 * 60 * 60 * 1000);
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Orange)
            .setDescription(
              `You already claimed your daily ${cfg.currencySymbol}! Come back <t:${Math.floor(next.getTime() / 1000)}:R>.`,
            ),
        ],
        ephemeral: true,
      });
      return;
    }
  }

  const newBal = await addBalance(interaction.guild.id, interaction.user.id, cfg.dailyAmount);
  await db
    .update(economyBalances)
    .set({ lastDaily: new Date() })
    .where(and(eq(economyBalances.guildId, interaction.guild.id), eq(economyBalances.userId, interaction.user.id)));

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle("Daily Claimed! 🎁")
        .setDescription(
          `You received **${cfg.currencySymbol} ${cfg.dailyAmount}** ${cfg.currencyName}!\nNew balance: **${cfg.currencySymbol} ${newBal.toLocaleString()}**`,
        ),
    ],
  });
}

// ── /work ──
export async function handleWork(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const [cfg, bal] = await Promise.all([
    getConfig(interaction.guild.id),
    getBalance(interaction.guild.id, interaction.user.id),
  ]);

  if (bal.lastWork) {
    const diff = Date.now() - new Date(bal.lastWork).getTime();
    if (diff < 60 * 60 * 1000) {
      const next = new Date(new Date(bal.lastWork).getTime() + 60 * 60 * 1000);
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(Colors.Orange)
            .setDescription(`You're tired! Rest until <t:${Math.floor(next.getTime() / 1000)}:R>.`),
        ],
        ephemeral: true,
      });
      return;
    }
  }

  const earn = Math.floor(Math.random() * (cfg.workMax - cfg.workMin + 1)) + cfg.workMin;
  const jobs = [
    `You delivered pizza and earned`, `You wrote code and earned`,
    `You streamed games and earned`, `You walked dogs and earned`,
    `You made art commissions and earned`, `You moderated a server and earned`,
    `You won a gaming tournament and earned`, `You sold crafts and earned`,
  ];
  const job = jobs[Math.floor(Math.random() * jobs.length)]!;
  const newBal = await addBalance(interaction.guild.id, interaction.user.id, earn);

  await db
    .update(economyBalances)
    .set({ lastWork: new Date() })
    .where(and(eq(economyBalances.guildId, interaction.guild.id), eq(economyBalances.userId, interaction.user.id)));

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `💼 ${job} **${cfg.currencySymbol} ${earn}** ${cfg.currencyName}!\nBalance: **${cfg.currencySymbol} ${newBal.toLocaleString()}**`,
        ),
    ],
  });
}

// ── /pay ──
export async function handlePay(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user", true);
  const amount = interaction.options.getInteger("amount", true);

  if (target.id === interaction.user.id) {
    await interaction.reply({ content: "You can't pay yourself!", ephemeral: true });
    return;
  }
  if (amount <= 0) {
    await interaction.reply({ content: "Amount must be positive.", ephemeral: true });
    return;
  }

  const [cfg, senderBal] = await Promise.all([
    getConfig(interaction.guild.id),
    getBalance(interaction.guild.id, interaction.user.id),
  ]);

  if (senderBal.balance < amount) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Red)
          .setDescription(`You don't have enough ${cfg.currencyName}! Balance: **${cfg.currencySymbol} ${senderBal.balance}**`),
      ],
      ephemeral: true,
    });
    return;
  }

  await addBalance(interaction.guild.id, interaction.user.id, -amount);
  const newRecipientBal = await addBalance(interaction.guild.id, target.id, amount);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `<@${interaction.user.id}> sent **${cfg.currencySymbol} ${amount}** ${cfg.currencyName} to <@${target.id}>!`,
        ),
    ],
  });
}

// ── /give (admin) ──
export async function handleGive(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const target = interaction.options.getUser("user", true);
  const amount = interaction.options.getInteger("amount", true);
  const cfg = await getConfig(interaction.guild.id);
  const newBal = await addBalance(interaction.guild.id, target.id, amount);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setDescription(
          `${amount > 0 ? "Gave" : "Removed"} **${cfg.currencySymbol} ${Math.abs(amount)}** ${amount > 0 ? "to" : "from"} <@${target.id}>. New balance: **${cfg.currencySymbol} ${newBal}**`,
        ),
    ],
  });
}

// ── /gamble ──
export async function handleGamble(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const amount = interaction.options.getInteger("amount", true);
  if (amount <= 0) {
    await interaction.reply({ content: "Amount must be positive.", ephemeral: true });
    return;
  }

  const [cfg, bal] = await Promise.all([
    getConfig(interaction.guild.id),
    getBalance(interaction.guild.id, interaction.user.id),
  ]);

  if (bal.balance < amount) {
    await interaction.reply({
      embeds: [new EmbedBuilder().setColor(Colors.Red).setDescription(`Not enough ${cfg.currencyName}! Balance: **${cfg.currencySymbol} ${bal.balance}**`)],
      ephemeral: true,
    });
    return;
  }

  const win = Math.random() < 0.5;
  const change = win ? amount : -amount;
  const newBal = await addBalance(interaction.guild.id, interaction.user.id, change);

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(win ? Colors.Green : Colors.Red)
        .setTitle(win ? "🎲 You Won!" : "🎲 You Lost!")
        .setDescription(
          win
            ? `You won **${cfg.currencySymbol} ${amount}**! New balance: **${cfg.currencySymbol} ${newBal}**`
            : `You lost **${cfg.currencySymbol} ${amount}**. New balance: **${cfg.currencySymbol} ${newBal}**`,
        ),
    ],
  });
}

// ── /pet ──
export async function handlePet(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user", true);
  const cfg = await getConfig(interaction.guild.id);
  const bonus = Math.floor(Math.random() * 10) + 5;
  await addBalance(interaction.guild.id, interaction.user.id, bonus);

  const actions = ["pets", "gently pats", "boops", "headpats"];
  const action = actions[Math.floor(Math.random() * actions.length)]!;
  const emojis = ["🐾", "🌸", "💖", "✨", "🎀"];
  const emoji = emojis[Math.floor(Math.random() * emojis.length)]!;

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0xff9ff3)
        .setDescription(
          `${emoji} **<@${interaction.user.id}>** ${action} **<@${target.id}>**! So cute!\n*You earned ${cfg.currencySymbol} ${bonus} ${cfg.currencyName}!*`,
        ),
    ],
  });
}

// ── /snuggle ──
export async function handleSnuggle(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user", true);
  const cfg = await getConfig(interaction.guild.id);
  const bonus = Math.floor(Math.random() * 15) + 10;
  await addBalance(interaction.guild.id, interaction.user.id, bonus);

  const phrases = [
    "wraps in a warm hug",
    "snuggles up to",
    "nuzzles",
    "cuddles with",
  ];
  const phrase = phrases[Math.floor(Math.random() * phrases.length)]!;

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0xfeca57)
        .setDescription(
          `🌙 **<@${interaction.user.id}>** ${phrase} **<@${target.id}>**! 💛\n*You earned ${cfg.currencySymbol} ${bonus} ${cfg.currencyName} for spreading warmth!*`,
        ),
    ],
  });
}

// ── /richlist ──
export async function handleRichlist(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const cfg = await getConfig(interaction.guild.id);

  const top = await db
    .select()
    .from(economyBalances)
    .where(and(eq(economyBalances.guildId, interaction.guild.id), ne(economyBalances.balance, 0)))
    .orderBy(desc(economyBalances.balance))
    .limit(10);

  if (!top.length) {
    await interaction.reply({ content: "No economy data yet!", ephemeral: true });
    return;
  }

  const lines = top.map(
    (b, i) => `**${i + 1}.** <@${b.userId}> — ${cfg.currencySymbol} **${b.balance.toLocaleString()}**`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle(`${cfg.currencySymbol} ${interaction.guild.name} — Rich List`)
        .setDescription(lines.join("\n"))
        .setTimestamp(),
    ],
  });
}

// ── /shop (view) ──
export async function handleShopView(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const cfg = await getConfig(interaction.guild.id);

  const items = await db
    .select()
    .from(shopItems)
    .where(and(eq(shopItems.guildId, interaction.guild.id), eq(shopItems.enabled, true)));

  if (!items.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription("The shop is empty! Admins can add items with `/shop add`."),
      ],
    });
    return;
  }

  const lines = items.map(
    (item) =>
      `**#${item.id} — ${item.name}** — ${cfg.currencySymbol} **${item.price.toLocaleString()}**${item.roleId ? ` 🏷️ <@&${item.roleId}>` : ""}${item.stock != null ? ` (${item.stock} left)` : ""}\n${item.description ? `> ${item.description}` : ""}`,
  );

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle(`${cfg.currencySymbol} Server Shop`)
        .setDescription(lines.join("\n\n"))
        .setFooter({ text: `Use /buy [id] to purchase • Currency: ${cfg.currencyName}` }),
    ],
  });
}

// ── /shop add ──
export async function handleShopAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }

  const name = interaction.options.getString("name", true);
  const price = interaction.options.getInteger("price", true);
  const role = interaction.options.getRole("role");
  const description = interaction.options.getString("description");
  const stock = interaction.options.getInteger("stock");
  const cfg = await getConfig(interaction.guild.id);

  const [item] = await db
    .insert(shopItems)
    .values({
      guildId: interaction.guild.id,
      name,
      price,
      roleId: role?.id ?? null,
      description: description ?? null,
      stock: stock ?? null,
    })
    .returning();

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Shop Item Added")
        .addFields(
          { name: "Name", value: name, inline: true },
          { name: "Price", value: `${cfg.currencySymbol} ${price}`, inline: true },
          ...(role ? [{ name: "Grants Role", value: `<@&${role.id}>`, inline: true }] : []),
          ...(stock != null ? [{ name: "Stock", value: String(stock), inline: true }] : []),
          ...(description ? [{ name: "Description", value: description }] : []),
        )
        .setFooter({ text: `Item ID: ${item!.id}` }),
    ],
  });
}

// ── /shop remove ──
export async function handleShopRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "You need Manage Server permission.", ephemeral: true });
    return;
  }
  const id = interaction.options.getInteger("id", true);
  await db.delete(shopItems).where(and(eq(shopItems.guildId, interaction.guild.id), eq(shopItems.id, id)));
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Shop item #${id} removed.`)],
  });
}

// ── /buy ──
export async function handleBuy(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const id = interaction.options.getInteger("id", true);

  const [cfg, item] = await Promise.all([
    getConfig(interaction.guild.id),
    db.select().from(shopItems).where(and(eq(shopItems.guildId, interaction.guild.id), eq(shopItems.id, id), eq(shopItems.enabled, true))).limit(1),
  ]);

  const shopItem = item[0];
  if (!shopItem) {
    await interaction.reply({ content: `Item #${id} not found in the shop.`, ephemeral: true });
    return;
  }

  if (shopItem.stock === 0) {
    await interaction.reply({ content: `**${shopItem.name}** is sold out!`, ephemeral: true });
    return;
  }

  const bal = await getBalance(interaction.guild.id, interaction.user.id);
  if (bal.balance < shopItem.price) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Red)
          .setDescription(`You need **${cfg.currencySymbol} ${shopItem.price}** but only have **${cfg.currencySymbol} ${bal.balance}**.`),
      ],
      ephemeral: true,
    });
    return;
  }

  await addBalance(interaction.guild.id, interaction.user.id, -shopItem.price);

  if (shopItem.roleId) {
    const member = interaction.guild.members.cache.get(interaction.user.id);
    await member?.roles.add(shopItem.roleId, `Bought from shop: ${shopItem.name}`).catch(() => null);
  }

  if (shopItem.stock != null) {
    await db
      .update(shopItems)
      .set({ stock: shopItem.stock - 1, enabled: shopItem.stock - 1 > 0 })
      .where(eq(shopItems.id, shopItem.id));
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Gold)
        .setTitle("Purchase Successful! 🛍️")
        .setDescription(
          `You bought **${shopItem.name}** for **${cfg.currencySymbol} ${shopItem.price}**!${shopItem.roleId ? `\nYou've been given <@&${shopItem.roleId}>.` : ""}`,
        ),
    ],
  });
}

// ── /drop ──
export async function handleDrop(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const amount = interaction.options.getInteger("amount", true);
  const winners = interaction.options.getInteger("winners") ?? 1;
  const cfg = await getConfig(interaction.guild.id);

  await interaction.deferReply();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("drop_grab")
      .setLabel(`Grab ${cfg.currencySymbol} ${amount}!`)
      .setStyle(ButtonStyle.Success),
  );

  const embed = new EmbedBuilder()
    .setColor(Colors.Gold)
    .setTitle(`💸 Currency Drop!`)
    .setDescription(
      `**${cfg.currencySymbol} ${amount}** ${cfg.currencyName} dropped!\nFirst **${winners}** ${winners === 1 ? "person" : "people"} to click wins!`,
    )
    .setTimestamp();

  const msg = await interaction.editReply({ embeds: [embed], components: [row] });
  const grabbed = new Set<string>();

  const collector = (msg as Message).createMessageComponentCollector({
    componentType: ComponentType.Button,
    filter: (i) => i.customId === "drop_grab" && !grabbed.has(i.user.id),
    time: 60_000,
  });

  collector.on("collect", async (btn: ButtonInteraction) => {
    grabbed.add(btn.user.id);
    await addBalance(interaction.guild!.id, btn.user.id, amount);
    await btn.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Gold)
          .setDescription(`🎉 <@${btn.user.id}> grabbed **${cfg.currencySymbol} ${amount}** ${cfg.currencyName}!`),
      ],
    });
    if (grabbed.size >= winners) collector.stop("claimed");
  });

  collector.on("end", async () => {
    const disabled = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("drop_grab").setLabel("Claimed!").setStyle(ButtonStyle.Secondary).setDisabled(true),
    );
    await (msg as Message).edit({ components: [disabled] }).catch(() => null);
  });
}

// ── /autorespond add ──
export async function handleAutoresponderAdd(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }

  const trigger = interaction.options.getString("trigger", true);
  const response = interaction.options.getString("response", true);
  const embedColor = interaction.options.getString("color");
  const embedTitle = interaction.options.getString("title");

  await db.insert(autoresponders).values({
    guildId: interaction.guild.id,
    trigger,
    response,
    embedColor: embedColor ?? null,
    embedTitle: embedTitle ?? null,
  });

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Autoresponder Added")
        .addFields(
          { name: "Trigger", value: `\`${trigger}\`` },
          { name: "Response", value: response.slice(0, 300) },
          ...(embedColor ? [{ name: "Color", value: embedColor, inline: true }] : []),
          ...(embedTitle ? [{ name: "Title", value: embedTitle, inline: true }] : []),
        ),
    ],
    ephemeral: true,
  });
}

// ── /autorespond remove ──
export async function handleAutoresponderRemove(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({ content: "You need Manage Messages permission.", ephemeral: true });
    return;
  }
  const id = interaction.options.getInteger("id", true);
  await db.delete(autoresponders).where(and(eq(autoresponders.guildId, interaction.guild.id), eq(autoresponders.id, id)));
  await interaction.reply({
    embeds: [new EmbedBuilder().setColor(Colors.Green).setDescription(`Autoresponder #${id} removed.`)],
    ephemeral: true,
  });
}

// ── /autorespond list ──
export async function handleAutoresponderList(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild) return;
  const rows = await db
    .select()
    .from(autoresponders)
    .where(eq(autoresponders.guildId, interaction.guild.id));

  if (!rows.length) {
    await interaction.reply({ content: "No autoresponders set up.", ephemeral: true });
    return;
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle("Autoresponders")
        .setDescription(
          rows.map((r) => `**#${r.id}** Trigger: \`${r.trigger}\` — ${r.response.slice(0, 60)}${r.response.length > 60 ? "…" : ""}`).join("\n"),
        ),
    ],
    ephemeral: true,
  });
}
