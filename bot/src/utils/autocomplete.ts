import { AutocompleteInteraction } from "discord.js";
import { supabase } from "../config/supabase";
import { formatVnDateTime } from "./datetime";

export async function handleEventAutocomplete(interaction: AutocompleteInteraction) {
  if (!interaction.guildId) {
    await interaction.respond([]);
    return;
  }

  const focused = interaction.options.getFocused(true);
  if (focused.name !== "su_kien") {
    await interaction.respond([]);
    return;
  }

  const query = focused.value.trim().toLowerCase();

  let dbQuery = supabase
    .from("events")
    .select("id, title, event_type, start_time")
    .eq("guild_id", interaction.guildId);

  if (interaction.commandName === "tuyen-scrim") {
    dbQuery = dbQuery.eq("event_type", "SCRIM").in("status", ["OPEN", "LOCKED"]);
  } else {
    dbQuery = dbQuery.eq("status", "OPEN");
  }

  const { data: events, error } = await dbQuery
    .order("start_time", { ascending: true })
    .limit(25);

  if (error || !events) {
    await interaction.respond([]);
    return;
  }

  const choices = events
    .map((ev) => {
      const prefix = ev.event_type === "BANG_CHIEN" ? "[BC]" : "[Scrim]";
      const timeLabel = formatVnDateTime(new Date(ev.start_time as string));
      const label = `${prefix} ${ev.title} (${timeLabel})`.slice(0, 100);
      return {
        name: label,
        value: ev.id as string,
      };
    })
    .filter((c) => !query || c.name.toLowerCase().includes(query))
    .slice(0, 25);

  await interaction.respond(choices);
}
