import { REST, Routes } from "discord.js";
import { env } from "./config/env";
import { chotBaoDanhCommand } from "./commands/chot-bao-danh";
import { demoDongNguoiCommand } from "./commands/demo-dong-nguoi";
import { guiBangHosoCommand } from "./commands/gui-bang-hoso";
import { hosoCommand } from "./commands/hoso";
import { moBangChienCommand } from "./commands/mo-bang-chien";
import { nhacBaoDanhCommand } from "./commands/nhac-bao-danh";
import { setupBangCommand } from "./commands/setup-bang";
import { tuyenScrimCommand } from "./commands/tuyen-scrim";
import { taoScrimCommand } from "./commands/tao-scrim";

const commands = [
  hosoCommand.toJSON(),
  setupBangCommand.toJSON(),
  guiBangHosoCommand.toJSON(),
  taoScrimCommand.toJSON(),
  tuyenScrimCommand.toJSON(),
  moBangChienCommand.toJSON(),
  chotBaoDanhCommand.toJSON(),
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
