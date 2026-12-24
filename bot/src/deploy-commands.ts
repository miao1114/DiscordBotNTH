import { REST, Routes } from "discord.js";
import { env } from "./config/env";
import { bangVangCommand } from "./commands/bang-vang";
import { chotBaoDanhCommand } from "./commands/chot-bao-danh";
import { chotDuDoanCommand } from "./commands/chot-du-doan";
import { vangTranCommand } from "./commands/vang-tran";
import { chucVuCommand } from "./commands/chuc-vu";
import { dailyCommand } from "./commands/daily";
import { demoDongNguoiCommand } from "./commands/demo-dong-nguoi";
import { guiBangHosoCommand } from "./commands/gui-bang-hoso";
import { helpCommand } from "./commands/help";
import { hosoCommand } from "./commands/hoso";
import { memeCommand } from "./commands/meme";
import { moBangChienCommand } from "./commands/mo-bang-chien";
import { nhacBaoDanhCommand } from "./commands/nhac-bao-danh";
import { nopKpiCommand } from "./commands/nop-kpi";
import { pnthCommand } from "./commands/pnth";
import { resetMuaCommand } from "./commands/reset-mua";
import { setupBangCommand } from "./commands/setup-bang";
import { toppvpCommand } from "./commands/toppvp";
import { toprankCommand } from "./commands/toprank";
import { tuyenScrimCommand } from "./commands/tuyen-scrim";
import { taoScrimCommand } from "./commands/tao-scrim";
import { themNguoiCommand } from "./commands/them-nguoi";

const commands = [
  helpCommand.toJSON(),
  memeCommand.toJSON(),
  hosoCommand.toJSON(),
  dailyCommand.toJSON(),
  pnthCommand.toJSON(),
  chucVuCommand.toJSON(),
  nopKpiCommand.toJSON(),
  resetMuaCommand.toJSON(),
  toppvpCommand.toJSON(),
  toprankCommand.toJSON(),
  bangVangCommand.toJSON(),
  setupBangCommand.toJSON(),
  guiBangHosoCommand.toJSON(),
  taoScrimCommand.toJSON(),
  themNguoiCommand.toJSON(),
  tuyenScrimCommand.toJSON(),
  moBangChienCommand.toJSON(),
  chotBaoDanhCommand.toJSON(),
  chotDuDoanCommand.toJSON(),
  vangTranCommand.toJSON(),
  nhacBaoDanhCommand.toJSON(),
  demoDongNguoiCommand.toJSON(),
];

const rest = new REST({ version: "10" }).setToken(env.DISCORD_TOKEN);

async function deploy() {
  try {
    console.log(`Đang đăng ký ${commands.length} Slash Commands...`);

    if (env.DEV_GUILD_ID) {
      await rest.put(
        Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DEV_GUILD_ID),
        { body: commands }
      );
      console.log(`✅ Đã đăng ký thành công vào server test (${env.DEV_GUILD_ID})!`);
    } else {
      await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), {
        body: commands,
      });
      console.log("✅ Đã đăng ký Global Slash Commands thành công!");
    }
  } catch (error) {
    console.error("❌ Lỗi đăng ký lệnh:", error);
    process.exit(1);
  }
}

deploy();
