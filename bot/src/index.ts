import http from "http";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { env } from "./config/env";
import { preloadRankApplicationEmojis } from "./config/guildRanks";
import { isGuildWhitelisted, preloadWhitelistCache } from "./utils/whitelist";
import { handleEventAutocomplete } from "./utils/autocomplete";
import { handleHosoCommand, handleProfileModalSubmit, handleProfilePinButton, handleSectSelect, handleGuildPositionSelect } from "./commands/hoso";
import { handleDailyCommand, handleDailyQuizButton } from "./commands/daily";
import { handlePnthCommand, handlePnthEditButton } from "./commands/pnth";
import { handleChucVuCommand } from "./commands/chuc-vu";
import { handleKpiReviewButton, handleNopKpiCommand } from "./commands/nop-kpi";
import { handleHelpCommand } from "./commands/help";
import { handleMemeAutocomplete, handleMemeCommand } from "./commands/meme";
import { handleMemeMessage } from "./services/memeService";
import { handleResetMuaButton, handleResetMuaCommand } from "./commands/reset-mua";
import { handleToppvpCommand } from "./commands/toppvp";
import { handleToprankCommand, handleToprankPageButton } from "./commands/toprank";
import { handleBangVangCommand } from "./commands/bang-vang";
import { handleSetupBangCommand } from "./commands/setup-bang";
import { handleGuiBangHosoCommand } from "./commands/gui-bang-hoso";
import { handleTaoScrimCommand } from "./commands/tao-scrim";
import { handleThemNguoiCommand } from "./commands/them-nguoi";
import { handleTuyenScrimCommand } from "./commands/tuyen-scrim";
import { handleMoBangChienCommand } from "./commands/mo-bang-chien";
import { handleChotBaoDanhCommand } from "./commands/chot-bao-danh";
import { handleChotDuDoanCommand } from "./commands/chot-du-doan";
import { handleVangTranCommand } from "./commands/vang-tran";
import { handleNhacBaoDanhCommand } from "./commands/nhac-bao-danh";
import { handleDemoDongNguoiCommand } from "./commands/demo-dong-nguoi";
import {
  handleEventChangeSectButton,
  handleEventDeclineButton,
  handleEventJoinButton,
  handleEventSectPickSelect,
} from "./handlers/eventInteractions";
import {
  handleGuestClaimButton,
  handleGuestDpsSelect,
  handleGuestNameModalSubmit,
  handleGuestReleaseButton,
} from "./handlers/guestInteractions";
import {
  handlePredictionModalSubmit,
  handlePredictionOpenButton,
} from "./handlers/predictionInteractions";
import { registerDailyRankJob } from "./jobs/dailyRankUpdate";
import { registerWeeklyJobs } from "./jobs/weeklyBangChien";
import { registerWeeklyKpiRewardJobs } from "./jobs/weeklyKpiRewards";
import { registerDailyTaskHooks } from "./services/dailyTaskService";
import {
  handleRankMessageCreate,
  handleRankVoiceStateUpdate,
  startVoiceActivityTracker,
} from "./services/rankActivityTracker";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // Privileged: phải bật trong Developer Portal (dùng cho /meme)
    GatewayIntentBits.GuildVoiceStates,
  ],
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`✅ Bot đã online: ${readyClient.user.tag}`);
  void preloadWhitelistCache();
  void preloadRankApplicationEmojis(readyClient);
  registerWeeklyJobs(readyClient);
  registerWeeklyKpiRewardJobs(readyClient);
  registerDailyRankJob();
  registerDailyTaskHooks();
  startVoiceActivityTracker(readyClient);
});

client.on(Events.MessageCreate, (message) => {
  void handleRankMessageCreate(message);
  void handleMemeMessage(message);
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  void handleRankVoiceStateUpdate(oldState, newState);
});

const PUBLIC_SLASH_COMMANDS = new Set(["pnth", "toppvp", "toprank", "bang-vang"]);

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // Defer sớm cho tất cả Slash Commands để không bao giờ bị timeout 3s
    if (interaction.isChatInputCommand()) {
      if (PUBLIC_SLASH_COMMANDS.has(interaction.commandName)) {
        await interaction.deferReply();
      } else {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      }
    }

    // Kiểm tra Whitelist cho mọi tương tác trong server
    if (interaction.guildId) {
      const allowed = await isGuildWhitelisted(interaction.guildId);
      if (!allowed) {
        if (interaction.isAutocomplete()) {
          await interaction.respond([]);
          return;
        }
        if (interaction.isRepliable()) {
          const msg =
            "⛔ Server này chưa được cấp quyền sử dụng Bot. Vui lòng liên hệ quản trị viên.";
          if (interaction.deferred || interaction.replied) {
            await interaction.editReply({ content: msg });
          } else {
            await interaction.reply({
              content: msg,
              flags: MessageFlags.Ephemeral,
            });
          }
        }
        return;
      }
    }

    if (interaction.isAutocomplete()) {
      if (interaction.commandName === "meme") {
        await handleMemeAutocomplete(interaction);
        return;
      }
      return await handleEventAutocomplete(interaction);
    }

    if (interaction.isChatInputCommand()) {
      switch (interaction.commandName) {
        case "meme":
          return await handleMemeCommand(interaction);
        case "help":
          return await handleHelpCommand(interaction);
        case "hoso":
          return await handleHosoCommand(interaction);
        case "daily":
          return await handleDailyCommand(interaction);
        case "pnth":
          return await handlePnthCommand(interaction);
        case "chuc-vu":
          return await handleChucVuCommand(interaction);
        case "nop-kpi":
          return await handleNopKpiCommand(interaction);
        case "reset-mua":
          return await handleResetMuaCommand(interaction);
        case "toppvp":
          return await handleToppvpCommand(interaction);
        case "toprank":
          return await handleToprankCommand(interaction);
        case "bang-vang":
          return await handleBangVangCommand(interaction);
        case "setup-bang":
          return await handleSetupBangCommand(interaction);
        case "gui-bang-hoso":
          return await handleGuiBangHosoCommand(interaction);
        case "tao-scrim":
          return await handleTaoScrimCommand(interaction);
        case "them-nguoi":
          return await handleThemNguoiCommand(interaction);
        case "tuyen-scrim":
          return await handleTuyenScrimCommand(interaction);
        case "mo-bang-chien":
          return await handleMoBangChienCommand(interaction);
        case "chot-bao-danh":
          return await handleChotBaoDanhCommand(interaction);
        case "chot-du-doan":
          return await handleChotDuDoanCommand(interaction);
        case "vang-tran":
          return await handleVangTranCommand(interaction);
        case "nhac-bao-danh":
          return await handleNhacBaoDanhCommand(interaction);
        case "demo-dong-nguoi":
          return await handleDemoDongNguoiCommand(interaction);
      }
    } else if (interaction.isButton()) {
      const id = interaction.customId;
      if (id === "profile_open_btn") {
        return await handleProfilePinButton(interaction);
      }
      if (id.startsWith("daily_quiz:")) {
        return await handleDailyQuizButton(interaction);
      }
      if (id.startsWith("pnth_edit:")) {
        return await handlePnthEditButton(interaction);
      }
      if (
        id.startsWith("kpi_approve:") ||
        id.startsWith("kpi_reject:") ||
        id.startsWith("kpi_reject_lock:")
      ) {
        return await handleKpiReviewButton(interaction);
      }
      if (id.startsWith("reset_mua_confirm:") || id.startsWith("reset_mua_cancel:")) {
        return await handleResetMuaButton(interaction);
      }
      if (id.startsWith("toprank_page:")) {
        return await handleToprankPageButton(interaction);
      }
      if (id.startsWith("ev_join:")) {
        return await handleEventJoinButton(interaction);
      }
      if (id.startsWith("ev_reserve:")) {
        await interaction.reply({
          content:
            "ℹ️ Lựa chọn Dự bị đã ngưng sử dụng, vui lòng chọn **Tham gia** hoặc **Vắng mặt**.",
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (id.startsWith("ev_decline:")) {
        return await handleEventDeclineButton(interaction);
      }
      if (id.startsWith("ev_sect:")) {
        return await handleEventChangeSectButton(interaction);
      }
      if (id.startsWith("guest_claim:")) {
        return await handleGuestClaimButton(interaction);
      }
      if (id.startsWith("guest_release:")) {
        return await handleGuestReleaseButton(interaction);
      }
      if (id.startsWith("pred_open_")) {
        return await handlePredictionOpenButton(interaction);
      }
    } else if (interaction.isStringSelectMenu()) {
      const id = interaction.customId;
      if (id === "profile_select_sect" || id.startsWith("profile_select_sect:")) {
        return await handleSectSelect(interaction);
      }
      if (id.startsWith("profile_select_pos:")) {
        return await handleGuildPositionSelect(interaction);
      }
      if (id.startsWith("ev_sect_pick:")) {
        return await handleEventSectPickSelect(interaction);
      }
      if (id.startsWith("guest_dps_select:")) {
        return await handleGuestDpsSelect(interaction);
      }
    } else if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      if (id.startsWith("profile_modal_name:")) {
        return await handleProfileModalSubmit(interaction);
      }
      if (id.startsWith("guest_modal_name:")) {
        return await handleGuestNameModalSubmit(interaction);
      }
      if (id.startsWith("pred_modal_")) {
        return await handlePredictionModalSubmit(interaction);
      }
    }
  } catch (err) {
    console.error("[Interaction Error]:", err);
    if (interaction.isRepliable()) {
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply({
            content: "❌ Đã xảy ra lỗi xử lý lệnh.",
          });
        } else {
          await interaction.reply({
            content: "❌ Đã xảy ra lỗi xử lý lệnh.",
            flags: MessageFlags.Ephemeral,
          });
        }
      } catch (replyErr) {
        console.error("[Interaction Error Reply Failed]:", replyErr);
      }
    }
  }
});

// HTTP Health-check server (để Render/Koyeb + UptimeRobot ping giữ bot online 24/7 miễn phí)
const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        bot: client.user?.tag ?? "starting",
        uptimeSec: Math.floor(process.uptime()),
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
});

server.listen(env.PORT, () => {
  console.log(`🌐 Health-check server đang lắng nghe tại cổng ${env.PORT}`);
});

client.login(env.DISCORD_TOKEN);
