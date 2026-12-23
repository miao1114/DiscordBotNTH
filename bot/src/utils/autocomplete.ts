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

  if (interaction.commandName === "chot-du-doan") {
    const { data: predictions, error: predErr } = await supabase
      .from("match_predictions")
      .select("id, event_id, status, question_text, reward_points")
      .eq("guild_id", interaction.guildId)
      .in("status", ["OPEN", "LOCKED"])
      .order("created_at", { ascending: false })
      .limit(25);

    if (predErr || !predictions || predictions.length === 0) {
      await interaction.respond([]);
      return;
    }

    const eventIds = Array.from(
      new Set(predictions.map((p) => p.event_id as string))
    );
    const { data: evRows } = await supabase
      .from("events")
      .select("id, title")
      .in("id", eventIds);

    const titleByEventId = new Map<string, string>();
    for (const ev of (evRows ?? []) as Array<{ id: string; title: string }>) {
      titleByEventId.set(ev.id, ev.title);
    }

    const choices = predictions
      .map((p) => {
        const title = titleByEventId.get(p.event_id as string) ?? "Sự kiện";
        const label = `[${p.status}] ${title} — ${p.question_text}`.slice(0, 100);
        return {
          name: label,
          value: p.id as string,
        };
      })
      .filter((c) => !query || c.name.toLowerCase().includes(query))
      .slice(0, 25);

    await interaction.respond(choices);
    return;
  }

  if (interaction.commandName === "vang-tran") {
    const { data: formations, error: formErr } = await supabase
      .from("formations")
      .select("event_id, announced_at")
      .eq("guild_id", interaction.guildId)
      .eq("is_finalized", true)
      .not("announced_message_id", "is", null)
      .not("announced_at", "is", null)
      .order("announced_at", { ascending: false })
      .limit(25);

    if (formErr || !formations || formations.length === 0) {
      await interaction.respond([]);
      return;
    }

    const eventIds = Array.from(
      new Set(formations.map((f) => f.event_id as string))
    );
    const { data: evRows, error: evErr } = await supabase
      .from("events")
      .select("id, title, event_type, start_time, status")
      .eq("guild_id", interaction.guildId)
      .in("status", ["PUBLISHED", "ARCHIVED"])
      .in("id", eventIds)
      .order("start_time", { ascending: false });

    if (evErr || !evRows) {
      await interaction.respond([]);
      return;
    }

    const choices = evRows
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
    return;
  }

  let dbQuery = supabase
    .from("events")
    .select("id, title, event_type, start_time")
    .eq("guild_id", interaction.guildId);

  if (interaction.commandName === "tuyen-scrim") {
    dbQuery = dbQuery.eq("event_type", "SCRIM").in("status", ["OPEN", "LOCKED"]);
  } else if (interaction.commandName === "them-nguoi") {
    dbQuery = dbQuery.in("status", ["OPEN", "LOCKED"]);
  } else {
    dbQuery = dbQuery.eq("status", "OPEN");
  }

  const { data: events, error } = await dbQuery
    .order("start_time", { ascending: interaction.commandName !== "them-nguoi" })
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
