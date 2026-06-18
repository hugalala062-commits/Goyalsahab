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

// Moderation
import {
  registerModerationHandlers,
  handleBan, handleKick, handleMute, handleUnmute, handleWarn,
  handlePurge, handleSetLog, handleAddCommand, handleDelCommand,
  handleAutomodAdd, handleAutomodRemove, handleModLogs,
} from "./modules/moderation.js";

// Pokemon
import {
  registerPokemonHandlers,
  handleCatch, handlePokemonCollection, handlePokedex, handlePokemonBattle,
} from "./modules/pokemon.js";

// Backups
import {
  handleBackupCreate, handleBackupList, handleBackupLoad, handleBackupDelete,
} from "./modules/backup.js";

// Events
import {
  registerEventHandlers,
  handleEventCreate, handleEventList, handleEventDelete,
} from "./modules/events.js";

// Voice
import {
  registerVoiceHandlers, handleVoiceMasterSetup,
} from "./modules/voice.js";

// Tickets
import {
  registerTicketHandlers, handleTicketSetup,
} from "./modules/tickets.js";

// Applications
import {
  registerApplicationHandlers,
  handleApplicationCreate, handleApplicationAddQuestion,
  handleApply, handleApplicationList, handleApplicationPanel,
} from "./modules/applications.js";

// Leveling
import {
  registerLevelingHandlers,
  handleRank, handleLeaderboard, handleLevelRoleAdd, handleLevelRoleRemove,
  handleLevelRoleList, handleInactive, handleStatroleAdd, handleStatroleRemove,
  handleStatroleList, handlePlayerStats, handleTopChatters, handleTopVoice,
} from "./modules/leveling.js";

// Stats
import {
  registerStatsHandlers,
  handleStatCounterAdd, handleStatCounterRemove, handleStatCounterList,
  handleServerStats,
} from "./modules/stats.js";

// Creator
import {
  registerCreatorHandlers,
  handleYoutubeAdd, handleYoutubeRemove, handleYoutubeList,
  handleTwitchAdd, handleTwitchRemove, handleTwitchList,
} from "./modules/creator.js";

// Verification + Anti-Raid
import {
  registerVerificationHandlers,
  handleVerifySetup, handleVerifyDisable, handleAntiRaidSetup,
} from "./modules/verification.js";

// Advanced Logging
import {
  registerAdvancedLoggingHandlers,
  handleLogSetup, handleLogStatus,
} from "./modules/advanced_logging.js";

// Announce
import { handleAnnounce } from "./modules/announce.js";

// Economy (Mimu-style)
import {
  registerEconomyHandlers,
  handleEconomySetup, handleBalance, handleDaily, handleWork,
  handlePay, handleGive, handleGamble, handlePet, handleSnuggle,
  handleRichlist, handleShopView, handleShopAdd, handleShopRemove,
  handleBuy, handleDrop,
  handleAutoresponderAdd, handleAutoresponderRemove, handleAutoresponderList,
} from "./modules/economy.js";

// Giveaway (Giveaway Boat-style)
import {
  registerGiveawayHandlers,
  handleGiveawayStart, handleGiveawayEnd, handleGiveawayReroll, handleGiveawayList,
} from "./modules/giveaway.js";

const commands = [
  // ── Moderation ──
  new SlashCommandBuilder()
    .setName("ban").setDescription("Ban a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder()
    .setName("kick").setDescription("Kick a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to kick").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder()
    .setName("mute").setDescription("Timeout a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to mute").setRequired(true))
    .addIntegerOption((o) => o.setName("duration").setDescription("Duration in minutes").setMinValue(1).setMaxValue(40320))
    .addStringOption((o) => o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder()
    .setName("unmute").setDescription("Remove timeout from a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to unmute").setRequired(true)),

  new SlashCommandBuilder()
    .setName("warn").setDescription("Warn a member")
    .addUserOption((o) => o.setName("user").setDescription("Member to warn").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true)),

  new SlashCommandBuilder()
    .setName("purge").setDescription("Bulk delete messages")
    .addIntegerOption((o) => o.setName("amount").setDescription("Number to delete (1-100)").setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption((o) => o.setName("user").setDescription("Only delete messages from this user"))
    .addBooleanOption((o) => o.setName("bots").setDescription("Only delete bot messages")),

  new SlashCommandBuilder()
    .setName("modlogs").setDescription("View mod history for a user")
    .addUserOption((o) => o.setName("user").setDescription("User").setRequired(true)),

  new SlashCommandBuilder()
    .setName("setlog").setDescription("Set the mod/audit log channel")
    .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)),

  new SlashCommandBuilder()
    .setName("addcommand").setDescription("Add a custom text command")
    .addStringOption((o) => o.setName("name").setDescription("Command name (without !)").setRequired(true))
    .addStringOption((o) => o.setName("response").setDescription("Bot response").setRequired(true)),

  new SlashCommandBuilder()
    .setName("delcommand").setDescription("Delete a custom command")
    .addStringOption((o) => o.setName("name").setDescription("Command name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("automod").setDescription("Manage automod word filters")
    .addSubcommand((s) => s.setName("add").setDescription("Add a blocked word")
      .addStringOption((o) => o.setName("word").setDescription("Word to block").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a blocked word")
      .addStringOption((o) => o.setName("word").setDescription("Word to unblock").setRequired(true))),

  // ── Pokemon ──
  new SlashCommandBuilder()
    .setName("catch").setDescription("Catch the wild Pokemon in this channel")
    .addStringOption((o) => o.setName("pokemon").setDescription("Pokemon name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("pokemon").setDescription("View a user's Pokemon collection")
    .addUserOption((o) => o.setName("user").setDescription("User to view (defaults to you)")),

  new SlashCommandBuilder()
    .setName("pokedex").setDescription("Look up a Pokemon")
    .addStringOption((o) => o.setName("pokemon").setDescription("Pokemon name").setRequired(true)),

  new SlashCommandBuilder()
    .setName("battle").setDescription("Battle another user's Pokemon")
    .addUserOption((o) => o.setName("user").setDescription("User to battle").setRequired(true)),

  // ── Backups ──
  new SlashCommandBuilder()
    .setName("backup").setDescription("Manage server backups")
    .addSubcommand((s) => s.setName("create").setDescription("Create a snapshot")
      .addStringOption((o) => o.setName("name").setDescription("Backup name").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all backups"))
    .addSubcommand((s) => s.setName("load").setDescription("Restore a backup")
      .addIntegerOption((o) => o.setName("id").setDescription("Backup ID").setRequired(true)))
    .addSubcommand((s) => s.setName("delete").setDescription("Delete a backup")
      .addIntegerOption((o) => o.setName("id").setDescription("Backup ID").setRequired(true))),

  // ── Events ──
  new SlashCommandBuilder()
    .setName("event").setDescription("Manage server events")
    .addSubcommand((s) => s.setName("create").setDescription("Schedule a new event")
      .addStringOption((o) => o.setName("title").setDescription("Event title").setRequired(true))
      .addStringOption((o) => o.setName("date").setDescription("Date (YYYY-MM-DD)").setRequired(true))
      .addStringOption((o) => o.setName("time").setDescription("Time (HH:MM, 24h)").setRequired(true))
      .addStringOption((o) => o.setName("description").setDescription("Event description")))
    .addSubcommand((s) => s.setName("list").setDescription("List upcoming events"))
    .addSubcommand((s) => s.setName("delete").setDescription("Delete an event")
      .addIntegerOption((o) => o.setName("id").setDescription("Event ID").setRequired(true))),

  // ── Voice ──
  new SlashCommandBuilder()
    .setName("voicemaster").setDescription("Set up temporary voice channels")
    .addSubcommand((s) => s.setName("setup").setDescription("Set the Join-to-Create channel")
      .addChannelOption((o) => o.setName("channel").setDescription("Trigger voice channel").setRequired(true))),

  // ── Tickets ──
  new SlashCommandBuilder()
    .setName("ticket").setDescription("Manage the support ticket system")
    .addSubcommand((s) => s.setName("setup").setDescription("Create the ticket panel")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel for the panel").setRequired(true))
      .addRoleOption((o) => o.setName("support_role").setDescription("Role that sees all tickets"))),

  // ── Applications ──
  new SlashCommandBuilder()
    .setName("application").setDescription("Manage application forms and panels")
    .addSubcommand((s) => s.setName("create").setDescription("Create an application form")
      .addStringOption((o) => o.setName("name").setDescription("Form name").setRequired(true))
      .addChannelOption((o) => o.setName("review_channel").setDescription("Where submissions are sent")))
    .addSubcommand((s) => s.setName("addquestion").setDescription("Add a question to a form")
      .addStringOption((o) => o.setName("form").setDescription("Form name").setRequired(true))
      .addStringOption((o) => o.setName("question").setDescription("Question to ask").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all application forms"))
    .addSubcommand((s) => s.setName("panel-post").setDescription("Post a customizable apply panel")
      .addStringOption((o) => o.setName("form").setDescription("Form name").setRequired(true))
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to post in").setRequired(true))
      .addStringOption((o) => o.setName("title").setDescription("Panel title"))
      .addStringOption((o) => o.setName("description").setDescription("Panel description"))
      .addStringOption((o) => o.setName("color").setDescription("Hex color e.g. #5865F2"))
      .addStringOption((o) => o.setName("thumbnail_url").setDescription("Thumbnail image URL"))
      .addStringOption((o) => o.setName("footer").setDescription("Footer text"))
      .addStringOption((o) => o.setName("button_label").setDescription("Button label (default: Apply Now)"))
      .addStringOption((o) => o.setName("button_style").setDescription("Primary | Secondary | Success | Danger")))
    .addSubcommand((s) => s.setName("panel-edit").setDescription("Edit an existing panel")
      .addIntegerOption((o) => o.setName("panel_id").setDescription("Panel ID from /application panel-list").setRequired(true))
      .addStringOption((o) => o.setName("title").setDescription("New title"))
      .addStringOption((o) => o.setName("description").setDescription("New description"))
      .addStringOption((o) => o.setName("color").setDescription("New hex color"))
      .addStringOption((o) => o.setName("thumbnail_url").setDescription("New thumbnail URL"))
      .addStringOption((o) => o.setName("footer").setDescription("New footer text"))
      .addStringOption((o) => o.setName("button_label").setDescription("New button label"))
      .addStringOption((o) => o.setName("button_style").setDescription("Primary | Secondary | Success | Danger")))
    .addSubcommand((s) => s.setName("panel-list").setDescription("List all posted panels")),

  new SlashCommandBuilder()
    .setName("apply").setDescription("Submit an application via DM")
    .addStringOption((o) => o.setName("form").setDescription("Form name").setRequired(true)),

  // ── Announce ──
  new SlashCommandBuilder()
    .setName("announce").setDescription("Send a formatted announcement")
    .addChannelOption((o) => o.setName("channel").setDescription("Target channel").setRequired(true))
    .addStringOption((o) => o.setName("message").setDescription("Announcement body").setRequired(true))
    .addStringOption((o) => o.setName("title").setDescription("Embed title"))
    .addStringOption((o) => o.setName("color").setDescription("Color: red | green | blue | gold | blurple | or hex (#RRGGBB)"))
    .addStringOption((o) => o.setName("ping").setDescription("everyone | here"))
    .addStringOption((o) => o.setName("image_url").setDescription("Large image at the bottom"))
    .addStringOption((o) => o.setName("thumbnail_url").setDescription("Small thumbnail image"))
    .addStringOption((o) => o.setName("footer").setDescription("Footer text"))
    .addBooleanOption((o) => o.setName("embed").setDescription("Send as embed? (default: true)")),

  // ── Leveling (Arcane) ──
  new SlashCommandBuilder()
    .setName("rank").setDescription("View your XP rank")
    .addUserOption((o) => o.setName("user").setDescription("User to look up (defaults to you)")),

  new SlashCommandBuilder()
    .setName("leaderboard").setDescription("View the server XP leaderboard"),

  new SlashCommandBuilder()
    .setName("levelrole").setDescription("Manage level reward roles")
    .addSubcommand((s) => s.setName("add").setDescription("Assign a role when a level is reached")
      .addIntegerOption((o) => o.setName("level").setDescription("Required level").setRequired(true))
      .addRoleOption((o) => o.setName("role").setDescription("Role to assign").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a level role")
      .addIntegerOption((o) => o.setName("level").setDescription("Level to remove").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all level roles")),

  new SlashCommandBuilder()
    .setName("inactive").setDescription("List members with no XP activity")
    .addIntegerOption((o) => o.setName("days").setDescription("Days of inactivity (default: 30)").setMinValue(1)),

  new SlashCommandBuilder()
    .setName("statrole").setDescription("Manage auto-roles based on weekly activity")
    .addSubcommand((s) => s.setName("add").setDescription("Award a role for weekly message threshold")
      .addRoleOption((o) => o.setName("role").setDescription("Role to award").setRequired(true))
      .addIntegerOption((o) => o.setName("weekly_messages").setDescription("Messages per week required").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a statrole")
      .addRoleOption((o) => o.setName("role").setDescription("Role to remove").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all active statroles")),

  // ── Stats (ServerStats / Statbot) ──
  new SlashCommandBuilder()
    .setName("serverstats").setDescription("View live server statistics"),

  new SlashCommandBuilder()
    .setName("statcounter").setDescription("Manage live sidebar stat counters")
    .addSubcommand((s) => s.setName("add").setDescription("Add a live stat counter")
      .addStringOption((o) => o.setName("type").setDescription("members | humans | bots | channels | roles | online").setRequired(true))
      .addChannelOption((o) => o.setName("category").setDescription("Category to place it in")))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a stat counter")
      .addStringOption((o) => o.setName("channel_id").setDescription("Channel ID to remove").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all stat counters")),

  new SlashCommandBuilder()
    .setName("playerstats").setDescription("View deep analytics for a player")
    .addUserOption((o) => o.setName("user").setDescription("Player to inspect (defaults to you)")),

  new SlashCommandBuilder()
    .setName("topchatters").setDescription("Leaderboard ranked by message count")
    .addStringOption((o) =>
      o.setName("period")
        .setDescription("weekly (default) | alltime")
        .addChoices(
          { name: "This Week", value: "weekly" },
          { name: "All Time", value: "alltime" },
        ),
    ),

  new SlashCommandBuilder()
    .setName("topvoice").setDescription("Leaderboard ranked by voice time")
    .addStringOption((o) =>
      o.setName("period")
        .setDescription("weekly (default) | alltime")
        .addChoices(
          { name: "This Week", value: "weekly" },
          { name: "All Time", value: "alltime" },
        ),
    ),

  // ── Creator (R.O.T.I.) ──
  new SlashCommandBuilder()
    .setName("youtube").setDescription("Watch a YouTube channel for new uploads")
    .addSubcommand((s) => s.setName("add").setDescription("Subscribe to a channel")
      .addStringOption((o) => o.setName("channel_id").setDescription("YouTube channel ID").setRequired(true))
      .addChannelOption((o) => o.setName("notif_channel").setDescription("Where to post notifications").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a subscription")
      .addIntegerOption((o) => o.setName("id").setDescription("Subscription ID").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List YouTube subscriptions")),

  new SlashCommandBuilder()
    .setName("twitch").setDescription("Watch a Twitch streamer for go-live alerts")
    .addSubcommand((s) => s.setName("add").setDescription("Subscribe to a streamer")
      .addStringOption((o) => o.setName("username").setDescription("Twitch username").setRequired(true))
      .addChannelOption((o) => o.setName("notif_channel").setDescription("Where to post alerts").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a subscription")
      .addIntegerOption((o) => o.setName("id").setDescription("Subscription ID").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List Twitch subscriptions")),

  // ── Verification ──
  new SlashCommandBuilder()
    .setName("verify").setDescription("Manage the member verification gate")
    .addSubcommand((s) => s.setName("setup").setDescription("Enable and configure verification")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel where users verify").setRequired(true))
      .addRoleOption((o) => o.setName("verified_role").setDescription("Role granted on pass").setRequired(true))
      .addRoleOption((o) => o.setName("unverified_role").setDescription("Role for pending members"))
      .addIntegerOption((o) => o.setName("min_age_days").setDescription("Minimum account age in days (0 = disabled)")))
    .addSubcommand((s) => s.setName("disable").setDescription("Disable verification")),

  // ── Anti-Raid ──
  new SlashCommandBuilder()
    .setName("antiraid").setDescription("Manage anti-raid protection")
    .addSubcommand((s) => s.setName("enable").setDescription("Enable anti-raid"))
    .addSubcommand((s) => s.setName("disable").setDescription("Disable anti-raid"))
    .addSubcommand((s) => s.setName("config").setDescription("Configure anti-raid thresholds")
      .addIntegerOption((o) => o.setName("threshold").setDescription("Joins that trigger raid mode").setMinValue(3))
      .addIntegerOption((o) => o.setName("window_seconds").setDescription("Time window in seconds").setMinValue(5))
      .addStringOption((o) => o.setName("action").setDescription("kick | ban"))
      .addChannelOption((o) => o.setName("alert_channel").setDescription("Channel for raid alerts"))),

  // ── Economy (Mimu-style) ──
  new SlashCommandBuilder()
    .setName("economy").setDescription("Configure server economy")
    .addSubcommand((s) => s.setName("setup").setDescription("Set currency name, symbol, and daily reward")
      .addStringOption((o) => o.setName("name").setDescription("Currency name (e.g. coins)"))
      .addStringOption((o) => o.setName("symbol").setDescription("Currency emoji/symbol (e.g. 🍩)"))
      .addIntegerOption((o) => o.setName("daily").setDescription("Daily reward amount").setMinValue(1))),

  new SlashCommandBuilder()
    .setName("balance").setDescription("Check a user's balance")
    .addUserOption((o) => o.setName("user").setDescription("User to check (defaults to you)")),

  new SlashCommandBuilder()
    .setName("daily").setDescription("Claim your daily currency reward"),

  new SlashCommandBuilder()
    .setName("work").setDescription("Work for currency (1h cooldown)"),

  new SlashCommandBuilder()
    .setName("pay").setDescription("Send currency to another member")
    .addUserOption((o) => o.setName("user").setDescription("Who to pay").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("Amount to send").setRequired(true).setMinValue(1)),

  new SlashCommandBuilder()
    .setName("give").setDescription("Admin: give or remove currency from a user")
    .addUserOption((o) => o.setName("user").setDescription("Target user").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("Amount (negative to remove)").setRequired(true)),

  new SlashCommandBuilder()
    .setName("gamble").setDescription("Bet your currency on a 50/50 flip")
    .addIntegerOption((o) => o.setName("amount").setDescription("Amount to gamble").setRequired(true).setMinValue(1)),

  new SlashCommandBuilder()
    .setName("pet").setDescription("Pet another member and earn a small bonus")
    .addUserOption((o) => o.setName("user").setDescription("Who to pet").setRequired(true)),

  new SlashCommandBuilder()
    .setName("snuggle").setDescription("Snuggle another member and earn a warmth bonus")
    .addUserOption((o) => o.setName("user").setDescription("Who to snuggle").setRequired(true)),

  new SlashCommandBuilder()
    .setName("richlist").setDescription("View the server currency leaderboard"),

  new SlashCommandBuilder()
    .setName("shop").setDescription("Browse or manage the server shop")
    .addSubcommand((s) => s.setName("view").setDescription("Browse available items"))
    .addSubcommand((s) => s.setName("add").setDescription("Add a new shop item")
      .addStringOption((o) => o.setName("name").setDescription("Item name").setRequired(true))
      .addIntegerOption((o) => o.setName("price").setDescription("Price in currency").setRequired(true).setMinValue(1))
      .addRoleOption((o) => o.setName("role").setDescription("Role to grant on purchase"))
      .addStringOption((o) => o.setName("description").setDescription("Item description"))
      .addIntegerOption((o) => o.setName("stock").setDescription("Limited stock (leave blank for unlimited)").setMinValue(1)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove a shop item")
      .addIntegerOption((o) => o.setName("id").setDescription("Item ID").setRequired(true))),

  new SlashCommandBuilder()
    .setName("buy").setDescription("Buy an item from the shop")
    .addIntegerOption((o) => o.setName("id").setDescription("Item ID from /shop view").setRequired(true)),

  new SlashCommandBuilder()
    .setName("drop").setDescription("Drop currency for members to grab")
    .addIntegerOption((o) => o.setName("amount").setDescription("Amount per winner").setRequired(true).setMinValue(1))
    .addIntegerOption((o) => o.setName("winners").setDescription("How many winners (default: 1)").setMinValue(1)),

  new SlashCommandBuilder()
    .setName("autorespond").setDescription("Manage keyword autoresponders")
    .addSubcommand((s) => s.setName("add").setDescription("Add a trigger/response pair")
      .addStringOption((o) => o.setName("trigger").setDescription("Keyword or phrase to trigger on").setRequired(true))
      .addStringOption((o) => o.setName("response").setDescription("Response text").setRequired(true))
      .addStringOption((o) => o.setName("color").setDescription("Embed hex color (e.g. #ff9ff3)"))
      .addStringOption((o) => o.setName("title").setDescription("Embed title")))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove an autoresponder")
      .addIntegerOption((o) => o.setName("id").setDescription("Autoresponder ID").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List all autoresponders")),

  // ── Giveaways (Giveaway Boat-style) ──
  new SlashCommandBuilder()
    .setName("giveaway").setDescription("Manage giveaways")
    .addSubcommand((s) => s.setName("start").setDescription("Start a new giveaway")
      .addStringOption((o) => o.setName("prize").setDescription("What are you giving away?").setRequired(true))
      .addStringOption((o) => o.setName("duration").setDescription("Duration: 10m, 2h, 1d").setRequired(true))
      .addIntegerOption((o) => o.setName("winners").setDescription("Number of winners (default: 1)").setMinValue(1))
      .addStringOption((o) => o.setName("description").setDescription("Extra description shown on the card"))
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to post in (defaults to current)"))
      .addRoleOption((o) => o.setName("required_role").setDescription("Role required to enter"))
      .addRoleOption((o) => o.setName("bypass_role").setDescription("Role that bypasses requirements"))
      .addIntegerOption((o) => o.setName("min_level").setDescription("Minimum XP level required to enter").setMinValue(1))
      .addIntegerOption((o) => o.setName("min_messages").setDescription("Minimum weekly messages required").setMinValue(1))
      .addStringOption((o) => o.setName("image_url").setDescription("Image URL to show on the giveaway card")))
    .addSubcommand((s) => s.setName("end").setDescription("End a giveaway early and roll winners")
      .addIntegerOption((o) => o.setName("id").setDescription("Giveaway ID").setRequired(true)))
    .addSubcommand((s) => s.setName("reroll").setDescription("Reroll a winner from an ended giveaway")
      .addIntegerOption((o) => o.setName("id").setDescription("Giveaway ID").setRequired(true)))
    .addSubcommand((s) => s.setName("list").setDescription("List active giveaways")),

  // ── Logging (Zynrax-style) ──
  new SlashCommandBuilder()
    .setName("logsetup").setDescription("Configure granular log channels")
    .addSubcommand((s) => s.setName("mod").setDescription("Set #mod-logs channel (bans, kicks, mutes, warns)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)))
    .addSubcommand((s) => s.setName("messages").setDescription("Set #message-logs channel (deleted/edited messages)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)))
    .addSubcommand((s) => s.setName("server").setDescription("Set #server-logs channel (roles, channels, anti-nuke)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)))
    .addSubcommand((s) => s.setName("members").setDescription("Set #member-logs channel (join/leave, invites, nicknames)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true)))
    .addSubcommand((s) => s.setName("voice").setDescription("Set voice logs channel (join/leave/switch/stream)")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true))),

  new SlashCommandBuilder()
    .setName("logstatus").setDescription("View current logging configuration"),

  // ── Help ──
  new SlashCommandBuilder()
    .setName("help").setDescription("Show all available commands"),
];

async function handleHelp(interaction: ChatInputCommandInteraction): Promise<void> {
  const embed = new EmbedBuilder()
    .setColor(Colors.Blurple)
    .setTitle("All-in-One Bot — Commands")
    .addFields(
      { name: "🛡️ Moderation", value: "`/ban` `/kick` `/mute` `/unmute` `/warn` `/purge` `/modlogs` `/setlog` `/addcommand` `/delcommand` `/automod`" },
      { name: "🎮 Pokemon", value: "`/catch` `/pokemon` `/pokedex` `/battle` — Pokemon spawn randomly while chatting!" },
      { name: "💾 Backups", value: "`/backup create|list|load|delete`" },
      { name: "📅 Events", value: "`/event create|list|delete` — RSVP buttons auto-posted" },
      { name: "🔊 Voice", value: "`/voicemaster setup` — Auto temp channels on join" },
      { name: "🎫 Tickets", value: "`/ticket setup` — Private support ticket channels" },
      { name: "📝 Applications", value: "`/application create|addquestion|list` • `/application panel post|edit|list` • `/apply`" },
      { name: "📣 Announcements", value: "`/announce #channel [message]` — Fully customizable embeds with ping support" },
      { name: "🪙 Economy", value: "`/balance` `/daily` `/work` `/pay` `/gamble` `/pet` `/snuggle` `/richlist` `/shop` `/buy` `/drop` `/economy setup`" },
      { name: "🎉 Giveaways", value: "`/giveaway start|end|reroll|list` — Role/level gating, bypass roles, auto-end timers" },
      { name: "💬 Autoresponders", value: "`/autorespond add|remove|list` — Keyword-triggered embed responses" },
      { name: "⭐ Leveling", value: "`/rank` `/leaderboard` `/levelrole` `/inactive` `/statrole add|remove|list`" },
      { name: "📊 Stats", value: "`/serverstats` `/statcounter add|remove|list` `/playerstats` `/topchatters` `/topvoice`" },
      { name: "🎥 Creator Alerts", value: "`/youtube add|remove|list` `/twitch add|remove|list`" },
      { name: "🔒 Verification", value: "`/verify setup|disable` — CAPTCHA gate for new members" },
      { name: "🚨 Anti-Raid", value: "`/antiraid enable|disable|config` — Auto-kick mass-joins" },
      { name: "🔍 Logging", value: "`/logsetup mod|messages|server|members|voice` `/logstatus` — Zynrax-style 4-channel granular logging" },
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
      GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildPresences,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User],
  });

  // Register all event handlers
  registerModerationHandlers(client);
  registerPokemonHandlers(client);
  registerEventHandlers(client);
  registerVoiceHandlers(client);
  registerTicketHandlers(client);
  registerApplicationHandlers(client);
  registerLevelingHandlers(client);
  registerStatsHandlers(client);
  registerCreatorHandlers(client);
  registerVerificationHandlers(client);
  registerAdvancedLoggingHandlers(client);
  registerEconomyHandlers(client);
  registerGiveawayHandlers(client);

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
      // Moderation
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

      // Pokemon
      if (commandName === "catch") return await handleCatch(interaction);
      if (commandName === "pokemon") return await handlePokemonCollection(interaction);
      if (commandName === "pokedex") return await handlePokedex(interaction);
      if (commandName === "battle") return await handlePokemonBattle(interaction);

      // Backups
      if (commandName === "backup" && sub === "create") return await handleBackupCreate(interaction);
      if (commandName === "backup" && sub === "list") return await handleBackupList(interaction);
      if (commandName === "backup" && sub === "load") return await handleBackupLoad(interaction);
      if (commandName === "backup" && sub === "delete") return await handleBackupDelete(interaction);

      // Events
      if (commandName === "event" && sub === "create") return await handleEventCreate(interaction);
      if (commandName === "event" && sub === "list") return await handleEventList(interaction);
      if (commandName === "event" && sub === "delete") return await handleEventDelete(interaction);

      // Voice
      if (commandName === "voicemaster" && sub === "setup") return await handleVoiceMasterSetup(interaction);

      // Tickets
      if (commandName === "ticket" && sub === "setup") return await handleTicketSetup(interaction);

      // Applications
      if (commandName === "application" && sub === "create") return await handleApplicationCreate(interaction);
      if (commandName === "application" && sub === "addquestion") return await handleApplicationAddQuestion(interaction);
      if (commandName === "application" && sub === "list") return await handleApplicationList(interaction);
      if (commandName === "application" && (sub === "panel-post" || sub === "panel-edit" || sub === "panel-list")) return await handleApplicationPanel(interaction);
      if (commandName === "apply") return await handleApply(interaction);

      // Announce
      if (commandName === "announce") return await handleAnnounce(interaction);

      // Leveling
      if (commandName === "rank") return await handleRank(interaction);
      if (commandName === "leaderboard") return await handleLeaderboard(interaction);
      if (commandName === "levelrole" && sub === "add") return await handleLevelRoleAdd(interaction);
      if (commandName === "levelrole" && sub === "remove") return await handleLevelRoleRemove(interaction);
      if (commandName === "levelrole" && sub === "list") return await handleLevelRoleList(interaction);
      if (commandName === "inactive") return await handleInactive(interaction);
      if (commandName === "statrole" && sub === "add") return await handleStatroleAdd(interaction);
      if (commandName === "statrole" && sub === "remove") return await handleStatroleRemove(interaction);
      if (commandName === "statrole" && sub === "list") return await handleStatroleList(interaction);
      if (commandName === "playerstats") return await handlePlayerStats(interaction);
      if (commandName === "topchatters") return await handleTopChatters(interaction);
      if (commandName === "topvoice") return await handleTopVoice(interaction);

      // Stats
      if (commandName === "serverstats") return await handleServerStats(interaction);
      if (commandName === "statcounter" && sub === "add") return await handleStatCounterAdd(interaction);
      if (commandName === "statcounter" && sub === "remove") return await handleStatCounterRemove(interaction);
      if (commandName === "statcounter" && sub === "list") return await handleStatCounterList(interaction);

      // Creator
      if (commandName === "youtube" && sub === "add") return await handleYoutubeAdd(interaction);
      if (commandName === "youtube" && sub === "remove") return await handleYoutubeRemove(interaction);
      if (commandName === "youtube" && sub === "list") return await handleYoutubeList(interaction);
      if (commandName === "twitch" && sub === "add") return await handleTwitchAdd(interaction);
      if (commandName === "twitch" && sub === "remove") return await handleTwitchRemove(interaction);
      if (commandName === "twitch" && sub === "list") return await handleTwitchList(interaction);

      // Verification & Anti-Raid
      if (commandName === "verify" && sub === "setup") return await handleVerifySetup(interaction);
      if (commandName === "verify" && sub === "disable") return await handleVerifyDisable(interaction);
      if (commandName === "antiraid") return await handleAntiRaidSetup(interaction);

      // Economy
      if (commandName === "economy" && sub === "setup") return await handleEconomySetup(interaction);
      if (commandName === "balance") return await handleBalance(interaction);
      if (commandName === "daily") return await handleDaily(interaction);
      if (commandName === "work") return await handleWork(interaction);
      if (commandName === "pay") return await handlePay(interaction);
      if (commandName === "give") return await handleGive(interaction);
      if (commandName === "gamble") return await handleGamble(interaction);
      if (commandName === "pet") return await handlePet(interaction);
      if (commandName === "snuggle") return await handleSnuggle(interaction);
      if (commandName === "richlist") return await handleRichlist(interaction);
      if (commandName === "shop" && sub === "view") return await handleShopView(interaction);
      if (commandName === "shop" && sub === "add") return await handleShopAdd(interaction);
      if (commandName === "shop" && sub === "remove") return await handleShopRemove(interaction);
      if (commandName === "buy") return await handleBuy(interaction);
      if (commandName === "drop") return await handleDrop(interaction);
      if (commandName === "autorespond" && sub === "add") return await handleAutoresponderAdd(interaction);
      if (commandName === "autorespond" && sub === "remove") return await handleAutoresponderRemove(interaction);
      if (commandName === "autorespond" && sub === "list") return await handleAutoresponderList(interaction);

      // Giveaways
      if (commandName === "giveaway" && sub === "start") return await handleGiveawayStart(interaction, client);
      if (commandName === "giveaway" && sub === "end") return await handleGiveawayEnd(interaction, client);
      if (commandName === "giveaway" && sub === "reroll") return await handleGiveawayReroll(interaction, client);
      if (commandName === "giveaway" && sub === "list") return await handleGiveawayList(interaction);

      // Logging
      if (commandName === "logsetup") return await handleLogSetup(interaction);
      if (commandName === "logstatus") return await handleLogStatus(interaction);

      // Help
      if (commandName === "help") return await handleHelp(interaction);
    } catch (err) {
      logger.error({ err, commandName }, "Command handler error");
      const msg = { content: "An error occurred running this command.", ephemeral: true };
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
