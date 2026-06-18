import {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  Events,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
} from "discord.js";
import { logger } from "../lib/logger.js";
import { registerModerationHandlers, handleBan, handleKick, handleMute, handleUnmute, handleWarn, handlePurge, handleSetLog, handleAddCommand, handleDelCommand, handleAutomodAdd, handleAutomodRemove, handleModLogs } from "./modules/moderation.js";
import { registerPokemonHandlers, handleCatch, handlePokemonCollection, handlePokedex, handlePokemonBattle } from "./modules/pokemon.js";
import { handleBackupCreate, handleBackupList, handleBackupLoad, handleBackupDelete } from "./modules/backup.js";
import { registerEventHandlers, handleEventCreate, handleEventList, handleEventDelete } from "./modules/events.js";
import { registerVoiceHandlers, handleVoiceMasterSetup } from "./modules/voice.js";
import { registerTicketHandlers, handleTicketSetup } from "./modules/tickets.js";
import { registerApplicationHandlers, handleApplicationCreate, handleApplicationAddQuestion, handleApply, handleApplicationList } from "./modules/applications.js";

const commands = [
  // ── Moderation ──
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member from the server")
    .addUserOption((o) => o.setName("user").setDescription("Member to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason for the ban")),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick a member from the server")
    .addUserOption((o) => o.setName("user").setDescription("Member to kick").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason for the kick")),

  new SlashCommandBuilder()
    .setName("mute")
    .setDescription("Timeout a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to mute").setRequired(true))
    .addIntegerOption((o) => o.setName("duration").setDescription("Duration in minutes (default: 10)").setMinValue(1).setMaxValue(40320))
    .addStringOption((o) => o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder()
    .setName("unmute")
    .setDescription("Remove timeout from a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to unmute").setRequired(true)),

  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Warn a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true)),

  new SlashCommandBuilder()
    .setName("purge")
    .setDescription("Bulk delete messages")
    .addIntegerOption((o) => o.setName("amount").setDescription("Number of messages to delete (1-100)").setRequired(true).setMinValue(1).setMaxValue(100)),

  new SlashCommandBuilder()
    .setName("modlogs")
    .setDescription("View moderation history for a user")
    .addUserOption((o) => o.setName("user").setDescription("User to look up").setRequired(true)),

  new SlashCommandBuilder()
    .setName("setlog")
    .setDescription("Set the channel for moderation and audit logs")
    .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)),

  new SlashCommandBuilder()
    .setName("addcommand")
    .setDescription("Add a custom text command")
    .addStringOption((o) => o.setName("name").setDescription("Command name (without !)").setRequired(true))
    .addStringOption((o) => o.setName("response").setDescription("Bot response").setRequired(true)),

  new SlashCommandBuilder()
    .setName("delcommand")
    .setDescription("Delete a custom command")
    .addStringOption((o) => o.setName("name").setDescription("Command name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("automod")
    .setDescription("Manage automod word filters")
    .addSubcommand((s) =>
      s.setName("add").setDescription("Add a blocked word")
        .addStringOption((o) => o.setName("word").setDescription("Word to block").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("remove").setDescription("Remove a blocked word")
        .addStringOption((o) => o.setName("word").setDescription("Word to unblock").setRequired(true)),
    ),

  // ── Pokemon ──
  new SlashCommandBuilder()
    .setName("catch")
    .setDescription("Try to catch the wild Pokemon in this channel")
    .addStringOption((o) => o.setName("pokemon").setDescription("Pokemon name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("pokemon")
    .setDescription("View a user's Pokemon collection")
    .addUserOption((o) => o.setName("user").setDescription("User to view (defaults to you)")),

  new SlashCommandBuilder()
    .setName("pokedex")
    .setDescription("Look up a Pokemon")
    .addStringOption((o) => o.setName("pokemon").setDescription("Pokemon name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("battle")
    .setDescription("Battle another user's Pokemon")
    .addUserOption((o) => o.setName("user").setDescription("User to battle").setRequired(true)),

  // ── Backups ──
  new SlashCommandBuilder()
    .setName("backup")
    .setDescription("Manage server backups")
    .addSubcommand((s) =>
      s.setName("create").setDescription("Create a server snapshot")
        .addStringOption((o) => o.setName("name").setDescription("Backup name").setRequired(true)),
    )
    .addSubcommand((s) => s.setName("list").setDescription("List all backups"))
    .addSubcommand((s) =>
      s.setName("load").setDescription("Restore a backup")
        .addIntegerOption((o) => o.setName("id").setDescription("Backup ID").setRequired(true)),
    )
    .addSubcommand((s) =>
      s.setName("delete").setDescription("Delete a backup")
        .addIntegerOption((o) => o.setName("id").setDescription("Backup ID").setRequired(true)),
    ),

  // ── Events ──
  new SlashCommandBuilder()
    .setName("event")
    .setDescription("Manage server events")
    .addSubcommand((s) =>
      s.setName("create").setDescription("Schedule a new event")
        .addStringOption((o) => o.setName("title").setDescription("Event title").setRequired(true))
        .addStringOption((o) => o.setName("date").setDescription("Date (YYYY-MM-DD)").setRequired(true))
        .addStringOption((o) => o.setName("time").setDescription("Time (HH:MM, 24h)").setRequired(true))
        .addStringOption((o) => o.setName("description").setDescription("Event description")),
    )
    .addSubcommand((s) => s.setName("list").setDescription("List upcoming events"))
    .addSubcommand((s) =>
      s.setName("delete").setDescription("Delete an event")
        .addIntegerOption((o) => o.setName("id").setDescription("Event ID").setRequired(true)),
    ),

  // ── Voice ──
  new SlashCommandBuilder()
    .setName("voicemaster")
    .setDescription("Set up temporary voice channels")
    .addSubcommand((s) =>
      s.setName("setup").setDescription("Set the Join-to-Create trigger channel")
        .addChannelOption((o) => o.setName("channel").setDescription("The trigger voice channel").setRequired(true)),
    ),

  // ── Tickets ──
  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Manage the support ticket system")
    .addSubcommand((s) =>
      s.setName("setup").setDescription("Create the ticket support panel")
        .addChannelOption((o) => o.setName("channel").setDescription("Channel to post the panel in").setRequired(true))
        .addRoleOption((o) => o.setName("support_role").setDescription("Role that can see all tickets")),
    ),

  // ── Applications ──
  new SlashCommandBuilder()
    .setName("application")
    .setDescription("Manage application forms")
    .addSubcommand((s) =>
      s.setName("create").setDescription("Create a new application form")
        .addStringOption((o) => o.setName("name").setDescription("Form name (e.g. Staff Application)").setRequired(true))
        .addChannelOption((o) => o.setName("review_channel").setDescription("Channel where submissions are sent")),
    )
    .addSubcommand((s) =>
      s.setName("addquestion").setDescription("Add a question to a form")
        .addStringOption((o) => o.setName("form").setDescription("Form name").setRequired(true))
        .addStringOption((o) => o.setName("question").setDescription("The question to ask").setRequired(true)),
    )
    .addSubcommand((s) => s.setName("list").setDescription("List all application forms")),

  new SlashCommandBuilder()
    .setName("apply")
    .setDescription("Submit an application")
    .addStringOption((o) => o.setName("form").setDescription("Form name").setRequired(true)),

  // ── Help ──
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show all available commands"),
];

async function handleHelp(interaction: ChatInputCommandInteraction): Promise<void> {
  const embed = new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle("Bot Commands")
    .addFields(
      {
        name: "🛡️ Moderation",
        value: "`/ban` `/kick` `/mute` `/unmute` `/warn` `/purge` `/modlogs` `/setlog` `/addcommand` `/delcommand` `/automod add|remove`",
      },
      {
        name: "🎮 Pokemon",
        value: "`/catch` `/pokemon` `/pokedex` `/battle`\nPokemon spawn randomly when members chat!",
      },
      {
        name: "💾 Backups",
        value: "`/backup create|list|load|delete`",
      },
      {
        name: "📅 Events",
        value: "`/event create|list|delete`",
      },
      {
        name: "🔊 Voice",
        value: "`/voicemaster setup` — Auto-creates private voice rooms",
      },
      {
        name: "🎫 Tickets",
        value: "`/ticket setup` — Creates a support ticket panel",
      },
      {
        name: "📝 Applications",
        value: "`/application create|addquestion|list`\n`/apply [form]` — Submit via DM",
      },
    )
    .setFooter({ text: "All-in-One Discord Bot" });
  await interaction.reply({ embeds: [embed], ephemeral: true });
}

export async function startBot(): Promise<void> {
  const token = process.env["DISCORD_BOT_TOKEN"];
  if (!token) {
    logger.warn("DISCORD_BOT_TOKEN not set — bot will not start");
    return;
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.DirectMessages,
      GatewayIntentBits.GuildModeration,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User],
  });

  registerModerationHandlers(client);
  registerPokemonHandlers(client);
  registerEventHandlers(client);
  registerVoiceHandlers(client);
  registerTicketHandlers(client);
  registerApplicationHandlers(client);

  client.on(Events.ClientReady, async (c) => {
    logger.info({ tag: c.user.tag }, "Discord bot logged in");

    const rest = new REST().setToken(token);
    try {
      await rest.put(Routes.applicationCommands(c.user.id), {
        body: commands.map((cmd) => cmd.toJSON()),
      });
      logger.info("Slash commands registered globally");
    } catch (err) {
      logger.error({ err }, "Failed to register slash commands");
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    const { commandName } = interaction;
    const sub = interaction.options.getSubcommand(false);

    try {
      if (commandName === "ban") return await handleBan(interaction);
      if (commandName === "kick") return await handleKick(interaction);
      if (commandName === "mute") return await handleMute(interaction);
      if (commandName === "unmute") return await handleUnmute(interaction);
      if (commandName === "warn") return await handleWarn(interaction);
      if (commandName === "purge") return await handlePurge(interaction);
      if (commandName === "modlogs") return await handleModLogs(interaction);
      if (commandName === "setlog") return await handleSetLog(interaction);
      if (commandName === "addcommand") return await handleAddCommand(interaction);
      if (commandName === "delcommand") return await handleDelCommand(interaction);
      if (commandName === "automod" && sub === "add") return await handleAutomodAdd(interaction);
      if (commandName === "automod" && sub === "remove") return await handleAutomodRemove(interaction);

      if (commandName === "catch") return await handleCatch(interaction);
      if (commandName === "pokemon") return await handlePokemonCollection(interaction);
      if (commandName === "pokedex") return await handlePokedex(interaction);
      if (commandName === "battle") return await handlePokemonBattle(interaction);

      if (commandName === "backup" && sub === "create") return await handleBackupCreate(interaction);
      if (commandName === "backup" && sub === "list") return await handleBackupList(interaction);
      if (commandName === "backup" && sub === "load") return await handleBackupLoad(interaction);
      if (commandName === "backup" && sub === "delete") return await handleBackupDelete(interaction);

      if (commandName === "event" && sub === "create") return await handleEventCreate(interaction);
      if (commandName === "event" && sub === "list") return await handleEventList(interaction);
      if (commandName === "event" && sub === "delete") return await handleEventDelete(interaction);

      if (commandName === "voicemaster" && sub === "setup") return await handleVoiceMasterSetup(interaction);

      if (commandName === "ticket" && sub === "setup") return await handleTicketSetup(interaction);

      if (commandName === "application" && sub === "create") return await handleApplicationCreate(interaction);
      if (commandName === "application" && sub === "addquestion") return await handleApplicationAddQuestion(interaction);
      if (commandName === "application" && sub === "list") return await handleApplicationList(interaction);
      if (commandName === "apply") return await handleApply(interaction);

      if (commandName === "help") return await handleHelp(interaction);
    } catch (err) {
      logger.error({ err, commandName }, "Command handler error");
      const msg = { content: "An error occurred while running this command.", ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(msg).catch(() => null);
      } else {
        await interaction.reply(msg).catch(() => null);
      }
    }
  });

  client.on(Events.Error, (err) => {
    logger.error({ err }, "Discord client error");
  });

  await client.login(token);
}
