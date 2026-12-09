
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const TOKEN = process.env.BOT_TOKEN;9099362582:AAE31xvzYr1WYDXaFQkWXWh6JxGX-nWLg7U
const CHANNEL = process.env.CHANNEL;
const CHANNEL_LINK = process.env.CHANNEL_LINK;https://t.me/koch1238if
const ADMIN_ID = Number(process.env.ADMIN_ID || 8269652877);
const REWARD = Number(process.env.REWARD || 1);

if (!TOKEN || !CHANNEL || !CHANNEL_LINK) {
  throw new Error("BOT_TOKEN, CHANNEL and CHANNEL_LINK are required!");
}

const bot = new TelegramBot(TOKEN, { polling: true });

const DB_FILE = "./database.json";

let db = { users: {}, referrals: {} };

if (fs.existsSync(DB_FILE)) {
  db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getUser(id) {
  id = String(id);

  if (!db.users[id]) {
    db.users[id] = {
      balance: 0,
      referredBy: null,
      rewarded: false
    };
    saveDB();
  }

  return db.users[id];
}

async function isJoined(id) {
  try {
    const member = await bot.getChatMember(CHANNEL, id);
    return ["member", "administrator", "creator"].includes(member.status);
  } catch (error) {
    return false;
  }
}

function mainMenu() {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: "💰 Balance", callback_data: "balance" }],
        [{ text: "👥 Invite Friends", callback_data: "invite" }],
        [{ text: "📊 Statistics", callback_data: "stats" }]
      ]
    }
  };
}

async function checkUser(id, chatId) {
  const joined = await isJoined(id);

  if (!joined) {
    return bot.sendMessage(chatId, "❗ መጀመሪያ Channel ይቀላቀሉ።", {
      reply_markup: {
        inline_keyboard: [
          [{ text: "📢 Join Channel", url: CHANNEL_LINK }],
          [{ text: "✅ Check Join", callback_data: "check_join" }]
        ]
      }
    });
  }

  const user = getUser(id);

  if (user.referredBy && !user.rewarded) {
    const referrer = db.users[String(user.referredBy)];

    if (referrer && String(user.referredBy) !== String(id)) {
      referrer.balance += REWARD;
      user.rewarded = true;
      saveDB();

      bot.sendMessage(
        user.referredBy,
        `🎉 አዲስ Referral አግኝተሃል!\n💰 ${REWARD} ነጥብ ተጨምሯል።`
      ).catch(() => {});
    }
  }

  return bot.sendMessage(chatId, "🎉 እንኳን ደህና መጡ!", mainMenu());
}

bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
  const id = msg.from.id;
  const chatId = msg.chat.id;

  getUser(id);

  const refCode = match[1];

  if (refCode && refCode.startsWith("ref_")) {
    const referrerId = refCode.replace("ref_", "");

    if (
      referrerId !== String(id) &&
      db.users[referrerId] &&
      !db.users[String(id)].referredBy
    ) {
      db.users[String(id)].referredBy = referrerId;
      saveDB();
    }
  }

  await checkUser(id, chatId);
});

bot.on("callback_query", async (query) => {
  const id = query.from.id;
  const chatId = query.message.chat.id;

  await bot.answerCallbackQuery(query.id).catch(() => {});

  if (query.data === "check_join") {
    return checkUser(id, chatId);
  }

  if (!(await isJoined(id))) {
    return checkUser(id, chatId);
  }

  const user = getUser(id);

  if (query.data === "balance") {
    return bot.sendMessage(
      chatId,
      `💰 Your Balance: ${user.balance} Points`
    );
  }

  if (query.data === "invite") {
    const me = await bot.getMe();
    const link = `https://t.me/${me.username}?start=ref_${id}`;

    return bot.sendMessage(
      chatId,
      `👥 Invite your friends!\n\n🔗 Your Link:\n${link}\n\n🎁 Reward: ${REWARD} Point per referral`
    );
  }

  if (query.data === "stats") {
    return bot.sendMessage(
      chatId,
      `👥 Total Users: ${Object.keys(db.users).length}`
    );
  }
});

bot.onText(/\/admin/, async (msg) => {
  if (msg.from.id !== ADMIN_ID) return;

  bot.sendMessage(
    msg.chat.id,
    `👑 Admin Panel\n\nUsers: ${Object.keys(db.users).length}\n\nAdd balance:\n/add USER_ID AMOUNT`
  );
});

bot.onText(/\/add (\d+) (\d+)/, async (msg, match) => {
  if (msg.from.id !== ADMIN_ID) return;

  const userId = match[1];
  const amount = Number(match[2]);

  if (!db.users[userId]) {
    return bot.sendMessage(msg.chat.id, "❌ User not found.");
  }

  db.users[userId].balance += amount;
  saveDB();

  bot.sendMessage(msg.chat.id, "✅ Balance added successfully.");

  bot.sendMessage(
    userId,
    `🎉 Admin added ${amount} points to your balance.`
  ).catch(() => {});
});

bot.on("polling_error", (error) => {
  console.log("Polling error:", error.message);
});

console.log("🤖 Telegram Bot is running...");
