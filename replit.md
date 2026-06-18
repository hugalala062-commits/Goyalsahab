# All-in-One Discord Bot

A single Discord bot that replaces Dyno, Pokétwo, Xenon, Apollo, VoiceMaster, Ticket Tool, and Application Bot — all 7 combined into one.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server + Discord bot (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `DISCORD_BOT_TOKEN` — Discord bot token (bot won't start without it, but server still runs)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Discord: discord.js v14
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/bot/index.ts` — Bot entry point, slash command definitions & router
- `artifacts/api-server/src/bot/data/pokemon.ts` — All 151 Gen 1 Pokémon data
- `artifacts/api-server/src/bot/modules/` — One file per feature module
- `lib/db/src/schema/` — Database tables (one file per module)

## Product — Bot Features

| Module | Inspired by | Commands |
|--------|------------|---------|
| Moderation | Dyno | `/ban` `/kick` `/mute` `/unmute` `/warn` `/purge` `/modlogs` `/setlog` `/addcommand` `/delcommand` `/automod add\|remove` |
| Pokémon Game | Pokétwo | `/catch` `/pokemon` `/pokedex` `/battle` (+ random spawns) |
| Server Backup | Xenon | `/backup create\|list\|load\|delete` |
| Events & RSVP | Apollo | `/event create\|list\|delete` (+ RSVP buttons) |
| Dynamic Voice | VoiceMaster | `/voicemaster setup` |
| Support Tickets | Ticket Tool | `/ticket setup` |
| Applications | Application Bot | `/application create\|addquestion\|list` `/apply` |

## Architecture decisions

- Bot and Express server co-exist in the same process; bot gracefully skips startup if `DISCORD_BOT_TOKEN` is not set.
- Slash commands are registered globally on bot ready (may take up to 1 hour for Discord to propagate worldwide).
- Pokémon spawn at 1/500 message probability per channel; only one active spawn per channel at a time.
- Application sessions are tracked in-memory (`Map`) while a user is answering DM questions.
- Temp voice channels are tracked in the DB and cleaned up on voiceStateUpdate events.
- Ticket transcripts are saved to the DB before the channel is deleted.

## Gotchas

- After adding `DISCORD_BOT_TOKEN`, restart the workflow for the bot to connect.
- The bot needs these Discord Privileged Gateway Intents enabled in the Developer Portal: **Server Members Intent**, **Message Content Intent**.
- For ticket/voice features the bot needs **Manage Channels** permission in your server.
- Slash commands can take up to 1 hour to appear globally; use a test server with guild-scoped commands for instant updates.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
