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

// TTS
import { handleTtsSay, handleTtsStop } from "./modules/tts.js";

// Stats tracker (passive event listeners)
import { registerStatsTrackerHandlers } from "./modules/stats_tracker.js";

// Welcome / Farewell (Carl-bot style)
import {
  registerWelcomeHandlers,
  handleWelcomeSetup, handleWelcomeTest, handleWelcomeDisable, handleFarewellSetup,
} from "./modules/welcome.js";

// Admin extras
import {
  handleDeleteChannel, handleDuplicateChannel, handleDeleteRole, handleDuplicateRole,
} from "./modules/admin_extra.js";

// Embed builder
import {
  registerEmbedBuilderHandlers, handleEmbedSend, handleEmbedQuick,
} from "./modules/embed_builder.js";

// Invite tracking
import {
  registerInviteHandlers, handleInvites, handleInviteLeaderboard,
} from "./modules/invite_tracking.js";

// Media-only + NQN
import {
  registerMediaNqnHandlers,
  handleMediaOnlyAdd, handleMediaOnlyRemove, handleNqnToggle,
} from "./modules/media_nqn.js";

// Enhanced Voice (user controls + drag me)
import {
  handleVcLock, handleVcUnlock, handleVcLimit, handleVcRename,
  handleVcKick, handleVcBan, handleVcUnban, handleVcTransfer, handleVcClaim,
  handleDragMe,
} from "./modules/voice.js";

// Multi-category Tickets
import {
  handleTicketCategoryAdd, handleTicketCategoryList, handleTicketCategoryRemove, handleTicketPanelPost,
} from "./modules/tickets.js";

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
    .setName("voicemaster").setDescription("Set up the Join-to-Create + Waiting Room voice system")
    .addSubcommand((s) => s.setName("setup").setDescription("Auto-create hub category, trigger channel, and waiting room")),

  new SlashCommandBuilder()
    .setName("vc").setDescription("Control your temporary voice channel")
    .addSubcommand((s) => s.setName("lock").setDescription("Lock your channel (no new joins)"))
    .addSubcommand((s) => s.setName("unlock").setDescription("Unlock your channel"))
    .addSubcommand((s) => s.setName("limit").setDescription("Set user limit")
      .addIntegerOption((o) => o.setName("limit").setDescription("Max users (0 = unlimited)").setRequired(true).setMinValue(0).setMaxValue(99)))
    .addSubcommand((s) => s.setName("rename").setDescription("Rename your channel")
      .addStringOption((o) => o.setName("name").setDescription("New channel name").setRequired(true).setMaxLength(100)))
    .addSubcommand((s) => s.setName("kick").setDescription("Kick a user from your channel")
      .addUserOption((o) => o.setName("user").setDescription("User to kick").setRequired(true)))
    .addSubcommand((s) => s.setName("ban").setDescription("Ban a user from your channel")
      .addUserOption((o) => o.setName("user").setDescription("User to ban").setRequired(true)))
    .addSubcommand((s) => s.setName("unban").setDescription("Unban a user from your channel")
      .addUserOption((o) => o.setName("user").setDescription("User to unban").setRequired(true)))
    .addSubcommand((s) => s.setName("transfer").setDescription("Transfer ownership to another member")
      .addUserOption((o) => o.setName("user").setDescription("New owner").setRequired(true)))
    .addSubcommand((s) => s.setName("claim").setDescription("Claim an ownerless temp channel you are in")),

  new SlashCommandBuilder()
    .setName("dragme").setDescription("Request to be dragged from waiting room into a locked VC"),

  // ── Tickets ──
  new SlashCommandBuilder()
    .setName("ticket").setDescription("Manage the support ticket system")
    .addSubcommand((s) => s.setName("setup").setDescription("Create a default single-category ticket panel")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel for the panel").setRequired(true))
      .addRoleOption((o) => o.setName("support_role").setDescription("Role that sees all tickets")))
    .addSubcommand((s) => s.setName("category-add").setDescription("Add a ticket category with its own panel")
      .addStringOption((o) => o.setName("name").setDescription("Category name").setRequired(true))
      .addStringOption((o) => o.setName("description").setDescription("Description shown on the panel"))
      .addStringOption((o) => o.setName("emoji").setDescription("Emoji for this category (e.g. 🎫)"))
      .addRoleOption((o) => o.setName("support_role").setDescription("Support role for this category"))
      .addChannelOption((o) => o.setName("category").setDescription("Discord category channel for tickets"))
      .addChannelOption((o) => o.setName("transcript_channel").setDescription("Channel to post transcripts when closed"))
      .addStringOption((o) => o.setName("color").setDescription("Embed hex color (e.g. #5865F2)")))
    .addSubcommand((s) => s.setName("category-list").setDescription("List all ticket categories"))
    .addSubcommand((s) => s.setName("category-remove").setDescription("Remove a ticket category")
      .addIntegerOption((o) => o.setName("id").setDescription("Category ID").setRequired(true)))
    .addSubcommand((s) => s.setName("panel-post").setDescription("Post a category's panel button to a channel")
      .addIntegerOption((o) => o.setName("category_id").setDescription("Category ID from /ticket category-list").setRequired(true))
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to post in").setRequired(true))),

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

  // ── Welcome / Farewell (Carl-bot style) ──
  new SlashCommandBuilder()
    .setName("welcome").setDescription("Configure welcome messages")
    .addSubcommand((s) => s.setName("setup").setDescription("Set up the welcome message")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to post welcome in").setRequired(true))
      .addStringOption((o) => o.setName("message").setDescription("Message text — use {mention} {user} {server} {membercount}"))
      .addStringOption((o) => o.setName("title").setDescription("Embed title"))
      .addStringOption((o) => o.setName("color").setDescription("Hex color (e.g. #5865F2)"))
      .addStringOption((o) => o.setName("footer").setDescription("Footer text"))
      .addStringOption((o) => o.setName("image").setDescription("Banner image URL"))
      .addBooleanOption((o) => o.setName("dm").setDescription("Also send a DM to new members?"))
      .addStringOption((o) => o.setName("dm_message").setDescription("DM message text")))
    .addSubcommand((s) => s.setName("test").setDescription("Preview the welcome message for yourself"))
    .addSubcommand((s) => s.setName("disable").setDescription("Disable welcome or farewell messages")
      .addStringOption((o) => o.setName("type").setDescription("welcome or farewell").setRequired(true)
        .addChoices({ name: "Welcome", value: "welcome" }, { name: "Farewell", value: "farewell" }))),

  new SlashCommandBuilder()
    .setName("farewell").setDescription("Configure farewell messages")
    .addSubcommand((s) => s.setName("setup").setDescription("Set up the farewell message")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel for farewell messages").setRequired(true))
      .addStringOption((o) => o.setName("message").setDescription("Message — use {user} {server}"))
      .addStringOption((o) => o.setName("color").setDescription("Hex color (e.g. #F04747)"))),

  // ── Admin Extras ──
  new SlashCommandBuilder()
    .setName("deletechannel").setDescription("Delete a channel")
    .addChannelOption((o) => o.setName("channel").setDescription("Channel to delete").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason for deletion")),

  new SlashCommandBuilder()
    .setName("duplicatechannel").setDescription("Clone a channel with all its settings")
    .addChannelOption((o) => o.setName("channel").setDescription("Channel to clone").setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Name for the cloned channel")),

  new SlashCommandBuilder()
    .setName("deleterole").setDescription("Delete a role")
    .addRoleOption((o) => o.setName("role").setDescription("Role to delete").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder()
    .setName("duplicaterole").setDescription("Duplicate a role with same color and permissions")
    .addRoleOption((o) => o.setName("role").setDescription("Role to duplicate").setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Name for the new role")),

  // ── Embed Builder ──
  new SlashCommandBuilder()
    .setName("embed").setDescription("Create and send custom embeds")
    .addSubcommand((s) => s.setName("send").setDescription("Open the embed builder form (modal)")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to send embed in").setRequired(true)))
    .addSubcommand((s) => s.setName("quick").setDescription("Build embed via command options (no modal)")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to send in").setRequired(true))
      .addStringOption((o) => o.setName("description").setDescription("Embed body text").setRequired(true))
      .addStringOption((o) => o.setName("title").setDescription("Title"))
      .addStringOption((o) => o.setName("color").setDescription("Hex color (e.g. #5865F2)"))
      .addStringOption((o) => o.setName("footer").setDescription("Footer text"))
      .addStringOption((o) => o.setName("image").setDescription("Full-size image URL"))
      .addStringOption((o) => o.setName("thumbnail").setDescription("Small thumbnail URL"))
      .addStringOption((o) => o.setName("author").setDescription("Author name"))),

  // ── Invite Tracking ──
  new SlashCommandBuilder()
    .setName("invites").setDescription("See how many members a user has invited")
    .addUserOption((o) => o.setName("user").setDescription("User to check (defaults to you)")),

  new SlashCommandBuilder()
    .setName("inviteleaderboard").setDescription("View the top inviters leaderboard"),

  // ── Media-only + NQN ──
  new SlashCommandBuilder()
    .setName("mediaonly").setDescription("Restrict a channel to media/links only")
    .addSubcommand((s) => s.setName("add").setDescription("Enable media-only mode in a channel")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to lock to media-only").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Remove media-only restriction")
      .addChannelOption((o) => o.setName("channel").setDescription("Channel to unrestrict").setRequired(true))),

  new SlashCommandBuilder()
    .setName("nqn").setDescription("Toggle NQN-style external emoji replacement for this server")
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable").setRequired(true)),

  // ── TTS ──
  new SlashCommandBuilder()
    .setName("tts").setDescription("Text-to-speech in your current voice channel")
    .addSubcommand((s) => s.setName("say").setDescription("Read a message aloud in VC")
      .addStringOption((o) => o.setName("message").setDescription("Text to speak (max 200 chars)").setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName("lang").setDescription("Language code (default: en)").addChoices(
        { name: "English", value: "en" },
        { name: "Spanish", value: "es" },
        { name: "French", value: "fr" },
        { name: "German", value: "de" },
        { name: "Japanese", value: "ja" },
        { name: "Korean", value: "ko" },
        { name: "Portuguese", value: "pt" },
        { name: "Russian", value: "ru" },
        { name: "Chinese", value: "zh" },
      )))
    .addSubcommand((s) => s.setName("stop").setDescription("Stop TTS and disconnect bot from VC")),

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
      { name: "🔊 Voice", value: "`/voicemaster setup` auto-creates hub + waiting room • `/vc lock|unlock|limit|rename|kick|ban|transfer|claim` — owner controls • `/dragme` — request drag from waiting room" },
      { name: "🎫 Tickets", value: "`/ticket setup` default panel • `/ticket category-add|list|remove` multi-category • `/ticket panel-post` — transcript-to-channel on close" },
      { name: "📝 Applications", value: "`/application create|addquestion|list` • `/application panel post|edit|list` • `/apply`" },
      { name: "📣 Announcements", value: "`/announce #channel [message]` — Fully customizable embeds with ping support" },
      { name: "🪙 Economy", value: "`/balance` `/daily` `/work` `/pay` `/gamble` `/pet` `/snuggle` `/richlist` `/shop` `/buy` `/drop` `/economy setup`" },
      { name: "🎉 Giveaways", value: "`/giveaway start|end|reroll|list` — Role/level gating, bypass roles, auto-end timers" },
      { name: "💬 Autoresponders", value: "`/autorespond add|remove|list` — Keyword-triggered embed responses" },
      { name: "👋 Welcome/Farewell", value: "`/welcome setup|test|disable` `/farewell setup` — custom embeds with `{mention}` `{user}` `{server}` `{membercount}`, DM welcome, ban log" },
      { name: "🔧 Admin Tools", value: "`/deletechannel` `/duplicatechannel` `/deleterole` `/duplicaterole`" },
      { name: "🎨 Embed Builder", value: "`/embed send` (modal form) `/embed quick` (command options) — send custom embeds to any channel" },
      { name: "🔗 Invite Tracking", value: "`/invites [@user]` `/inviteleaderboard` — tracks who invited whom" },
      { name: "📸 Media-only", value: "`/mediaonly add|remove` — restrict channels to images/links only" },
      { name: "🎭 NQN Emojis", value: "`/nqn enable:true/false` — use `:emoji_name:` to post external/animated emojis via webhook + paste links to get message previews" },
      { name: "🔈 TTS", value: "`/tts say [message]` — reads text aloud in your VC (supports 9 languages) • `/tts stop` — disconnect" },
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
  registerWelcomeHandlers(client);
  registerInviteHandlers(client);
  registerMediaNqnHandlers(client);
  registerEmbedBuilderHandlers(client);
  registerStatsTrackerHandlers(client);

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
      if (commandName === "vc" && sub === "lock") return await handleVcLock(interaction);
      if (commandName === "vc" && sub === "unlock") return await handleVcUnlock(interaction);
      if (commandName === "vc" && sub === "limit") return await handleVcLimit(interaction);
      if (commandName === "vc" && sub === "rename") return await handleVcRename(interaction);
      if (commandName === "vc" && sub === "kick") return await handleVcKick(interaction);
      if (commandName === "vc" && sub === "ban") return await handleVcBan(interaction);
      if (commandName === "vc" && sub === "unban") return await handleVcUnban(interaction);
      if (commandName === "vc" && sub === "transfer") return await handleVcTransfer(interaction);
      if (commandName === "vc" && sub === "claim") return await handleVcClaim(interaction);
      if (commandName === "dragme") return await handleDragMe(interaction);

      // Tickets
      if (commandName === "ticket" && sub === "setup") return await handleTicketSetup(interaction);
      if (commandName === "ticket" && sub === "category-add") return await handleTicketCategoryAdd(interaction);
      if (commandName === "ticket" && sub === "category-list") return await handleTicketCategoryList(interaction);
      if (commandName === "ticket" && sub === "category-remove") return await handleTicketCategoryRemove(interaction);
      if (commandName === "ticket" && sub === "panel-post") return await handleTicketPanelPost(interaction);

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

      // Welcome / Farewell
      if (commandName === "welcome" && sub === "setup") return await handleWelcomeSetup(interaction);
      if (commandName === "welcome" && sub === "test") return await handleWelcomeTest(interaction);
      if (commandName === "welcome" && sub === "disable") return await handleWelcomeDisable(interaction);
      if (commandName === "farewell" && sub === "setup") return await handleFarewellSetup(interaction);

      // Admin extras
      if (commandName === "deletechannel") return await handleDeleteChannel(interaction);
      if (commandName === "duplicatechannel") return await handleDuplicateChannel(interaction);
      if (commandName === "deleterole") return await handleDeleteRole(interaction);
      if (commandName === "duplicaterole") return await handleDuplicateRole(interaction);

      // Embed builder
      if (commandName === "embed" && sub === "send") return await handleEmbedSend(interaction);
      if (commandName === "embed" && sub === "quick") return await handleEmbedQuick(interaction);

      // Invite tracking
      if (commandName === "invites") return await handleInvites(interaction);
      if (commandName === "inviteleaderboard") return await handleInviteLeaderboard(interaction);

      // Media-only + NQN
      if (commandName === "mediaonly" && sub === "add") return await handleMediaOnlyAdd(interaction);
      if (commandName === "mediaonly" && sub === "remove") return await handleMediaOnlyRemove(interaction);
      if (commandName === "nqn") return await handleNqnToggle(interaction);

      // TTS
      if (commandName === "tts" && sub === "say") return await handleTtsSay(interaction);
      if (commandName === "tts" && sub === "stop") return await handleTtsStop(interaction);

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
