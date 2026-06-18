import {
  Client,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Colors,
  TextChannel,
} from "discord.js";
import { db } from "@workspace/db";
import { userPokemon, activeSpawns } from "@workspace/db";
import { eq, and, ilike } from "drizzle-orm";
import {
  getRandomPokemon,
  findPokemonByName,
  getPokemonSpriteUrl,
} from "../data/pokemon.js";

const SPAWN_CHANCE = 1 / 500;

export function registerPokemonHandlers(client: Client): void {
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.guild) return;
    if (Math.random() > SPAWN_CHANCE) return;

    const existing = await db
      .select()
      .from(activeSpawns)
      .where(
        and(
          eq(activeSpawns.guildId, message.guild.id),
          eq(activeSpawns.channelId, message.channel.id),
        ),
      )
      .limit(1);
    if (existing.length > 0) return;

    const pokemon = getRandomPokemon();
    await db.insert(activeSpawns).values({
      guildId: message.guild.id,
      channelId: message.channel.id,
      pokemonId: pokemon.id,
      pokemonName: pokemon.name,
    });

    const embed = new EmbedBuilder()
      .setColor(Colors.Yellow)
      .setTitle("A wild Pokemon appeared!")
      .setDescription(
        `A wild **???** appeared in the channel!\nType \`/catch [pokemon name]\` to catch it!`,
      )
      .setImage(getPokemonSpriteUrl(pokemon.id))
      .setFooter({ text: "Hint: Look at the silhouette carefully..." })
      .setTimestamp();

    const channel = message.channel as TextChannel;
    await channel.send({ embeds: [embed] }).catch(() => null);
  });
}

export async function handleCatch(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  await interaction.deferReply();

  const guess = interaction.options.getString("pokemon", true);

  const spawn = await db
    .select()
    .from(activeSpawns)
    .where(
      and(
        eq(activeSpawns.guildId, interaction.guild.id),
        eq(activeSpawns.channelId, interaction.channelId),
      ),
    )
    .limit(1);

  if (!spawn[0]) {
    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Red)
          .setDescription("There is no wild Pokemon in this channel right now!"),
      ],
    });
    return;
  }

  const correct = spawn[0].pokemonName.toLowerCase() === guess.toLowerCase();

  if (!correct) {
    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Red)
          .setDescription(`That's not right! The Pokemon is still out there...`),
      ],
    });
    return;
  }

  const level = Math.floor(Math.random() * 50) + 1;
  await db.insert(userPokemon).values({
    userId: interaction.user.id,
    guildId: interaction.guild.id,
    pokemonId: spawn[0].pokemonId,
    pokemonName: spawn[0].pokemonName,
    level,
  });

  await db
    .delete(activeSpawns)
    .where(eq(activeSpawns.id, spawn[0].id));

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Green)
        .setTitle("Gotcha!")
        .setDescription(
          `<@${interaction.user.id}> caught a **${spawn[0].pokemonName}** (Lv. ${level})!`,
        )
        .setImage(getPokemonSpriteUrl(spawn[0].pokemonId))
        .setTimestamp(),
    ],
  });
}

export async function handlePokemonCollection(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;
  const target = interaction.options.getUser("user") ?? interaction.user;

  const collection = await db
    .select()
    .from(userPokemon)
    .where(
      and(
        eq(userPokemon.userId, target.id),
        eq(userPokemon.guildId, interaction.guild.id),
      ),
    );

  if (!collection.length) {
    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(Colors.Grey)
          .setDescription(
            `**${target.username}** has no Pokemon yet! Wait for one to spawn.`,
          ),
      ],
    });
    return;
  }

  const lines = collection
    .slice(0, 20)
    .map(
      (p, i) =>
        `**${i + 1}.** ${p.pokemonName} (Lv. ${p.level})`,
    )
    .join("\n");

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Blurple)
        .setTitle(`${target.username}'s Pokemon Collection`)
        .setDescription(lines)
        .setFooter({
          text: `Total: ${collection.length} Pokemon`,
        }),
    ],
  });
}

export async function handlePokedex(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const name = interaction.options.getString("pokemon", true);
  const pokemon = findPokemonByName(name);

  if (!pokemon) {
    await interaction.reply({
      content: `No Pokemon named "${name}" found.`,
      ephemeral: true,
    });
    return;
  }

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Yellow)
        .setTitle(`#${pokemon.id} — ${pokemon.name}`)
        .addFields(
          { name: "Type", value: pokemon.type, inline: true },
          { name: "Pokedex #", value: String(pokemon.id), inline: true },
        )
        .setImage(getPokemonSpriteUrl(pokemon.id)),
    ],
  });
}

export async function handlePokemonBattle(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guild) return;

  const opponent = interaction.options.getUser("user", true);

  if (opponent.id === interaction.user.id) {
    await interaction.reply({
      content: "You can't battle yourself!",
      ephemeral: true,
    });
    return;
  }

  const myPokemon = await db
    .select()
    .from(userPokemon)
    .where(
      and(
        eq(userPokemon.userId, interaction.user.id),
        eq(userPokemon.guildId, interaction.guild.id),
      ),
    )
    .limit(1);

  const theirPokemon = await db
    .select()
    .from(userPokemon)
    .where(
      and(
        eq(userPokemon.userId, opponent.id),
        eq(userPokemon.guildId, interaction.guild.id),
      ),
    )
    .limit(1);

  if (!myPokemon[0]) {
    await interaction.reply({
      content: "You don't have any Pokemon! Catch one first.",
      ephemeral: true,
    });
    return;
  }

  if (!theirPokemon[0]) {
    await interaction.reply({
      content: `${opponent.username} doesn't have any Pokemon!`,
      ephemeral: true,
    });
    return;
  }

  const myLead = myPokemon[0];
  const theirLead = theirPokemon[0];
  const myScore = myLead.level + Math.floor(Math.random() * 30);
  const theirScore = theirLead.level + Math.floor(Math.random() * 30);
  const winner = myScore >= theirScore ? interaction.user : opponent;

  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(Colors.Red)
        .setTitle("Pokemon Battle!")
        .setDescription(
          `<@${interaction.user.id}>'s **${myLead.pokemonName}** (Lv. ${myLead.level}) ` +
            `vs <@${opponent.id}>'s **${theirLead.pokemonName}** (Lv. ${theirLead.level})\n\n` +
            `**Winner: <@${winner.id}>!** 🏆`,
        )
        .setTimestamp(),
    ],
  });
}
