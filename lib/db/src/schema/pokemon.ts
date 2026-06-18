import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";

export const userPokemon = pgTable("user_pokemon", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  guildId: text("guild_id").notNull(),
  pokemonId: integer("pokemon_id").notNull(),
  pokemonName: text("pokemon_name").notNull(),
  level: integer("level").notNull().default(1),
  caughtAt: timestamp("caught_at").defaultNow(),
});

export const activeSpawns = pgTable("active_spawns", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  pokemonId: integer("pokemon_id").notNull(),
  pokemonName: text("pokemon_name").notNull(),
  spawnedAt: timestamp("spawned_at").defaultNow(),
});

export const pokemonTrades = pgTable("pokemon_trades", {
  id: serial("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  fromUserId: text("from_user_id").notNull(),
  toUserId: text("to_user_id").notNull(),
  fromPokemonId: integer("from_pokemon_id").notNull(),
  toPokemonId: integer("to_pokemon_id"),
  status: text("status").notNull().default("pending"), // pending | accepted | declined
  createdAt: timestamp("created_at").defaultNow(),
});

export type UserPokemon = typeof userPokemon.$inferSelect;
export type ActiveSpawn = typeof activeSpawns.$inferSelect;
export type PokemonTrade = typeof pokemonTrades.$inferSelect;
