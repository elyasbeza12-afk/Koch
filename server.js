
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const bot = new TelegramBot(process.env.BOT_TOKEN, {
  polling: true
});

const ADMIN_ID = String(process.env.ADMIN_ID);
const CHANNELS = ["@koch1238if", "@Ethio_tech57"];
const REWARD = 3;
const MIN_WITHDRAW = 50;
const FILE = "./database.json";

let db = { users: {}, withdrawals: [] };

if (fs.existsSync(FILE)) {
  db = JSON.parse(fs.readFileSync(FILE, "utf8"));
  db.users ||= {};
  db.withdrawals ||= [];
}

function save() {
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}

function user(id) {
  id = String(id);
  if (!db.users[id]) {
    db.users[id] = {
      balance: 0,
      referredBy: null,
      rewarded: false,
      verified: false,
      state: null
    };
    save();
  }
  return db.users[id];
}


async function joined(id) {
  for (const channel of CHANNELS) {
    try {
      const m = await bot.getChatMember(channel, id);

      const isMember =
        ["member", "administrator", "creator"].includes(m.status) ||
        (m.status === "restricted" && m.is_member);

      if (!isMember) {
        console.log("Not joined:", channel, m.status);
        return false;
      }
    } catch (error) {
      console.error(
        "Join check error:",
        channel,
        error.response?.body || error.message
      );
      return false;
    }
  }

  return true;
}


async function menu(id) {
  const u = user(id);
  const me = await bot.getMe();
  const link = `https://t.me/${me.username}?start=${id}`;

  return bot.sendMessage(id,
    `🎉 Welcome!\n\n💰 Balance: ${u.balance} Birr\n\n👥 Invite friends:\n${link}`,
    {
      reply_markup: {
        keyboard: [
          ["💰 My Balance", "👥 Invite Friends"],
          ["💳 Withdraw"]
        ],
        resize_keyboard: true
      }
    }
  );
}

bot.onText(/\/start(?:\s+(\d+))?/, async (msg, match) => {
  const id = String(msg.from.id);
  const isNew = !db.users[id];
  const u = user(id);
  const ref = match[1];

  if (isNew && ref && ref !== id && db.users[ref]) {
    u.referredBy = ref;
    save();
  }

  await bot.sendMessage(id,
    "👋 Welcome!\n\nJoin both channels to continue.",
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: "Join Channel 1", url: "https://t.me/koch1238if" }],
          [{ text: "Join Channel 2", url: "https://t.me/Ethio_tech57" }],
          [{ text: "✅ Check Membership", callback_data: "check" }]
        ]
      }
    }
  );
});

bot.on("callback_query", async q => {
  const id = String(q.from.id);
  const u = user(id);

  if (q.data === "check") {
    if (!(await joined(id))) {
      return bot.answerCallbackQuery(q.id, {
        text: "Please join both channels first!",
        show_alert: true
      });
    }

    if (!u.verified) {
      u.verified = true;

      if (u.referredBy && !u.rewarded) {
        const ref = user(u.referredBy);
        ref.balance += REWARD;
        u.rewarded = true;

        bot.sendMessage(u.referredBy,
          "🎉 New verified referral!\n💰 You earned 3 Birr."
        );
      }
      save();
    }

    await bot.answerCallbackQuery(q.id, {
      text: "Membership verified!"
    });
    return menu(id);
  }

  if (q.data.startsWith("paid_") || q.data.startsWith("reject_")) {
    if (id !== ADMIN_ID) {
      return bot.answerCallbackQuery(q.id, {
        text: "Admin only!",
        show_alert: true
      });
    }

    const [action, rawId] = q.data.split("_");
    const request = db.withdrawals.find(
      x => x.id === Number(rawId)
    );

    if (!request || request.status !== "pending") {
      return bot.answerCallbackQuery(q.id, {
        text: "Request already processed."
      });
    }

    if (action === "paid") {
      request.status = "paid";
      await bot.sendMessage(request.userId,
        `✅ Your withdrawal of ${request.amount} Birr was marked as paid.`
      );
    } else {
      request.status = "rejected";
      user(request.userId).balance += request.amount;
      await bot.sendMessage(request.userId,
        `❌ Withdrawal rejected. ${request.amount} Birr refunded to your balance.`
      );
    }

    save();
    await bot.answerCallbackQuery(q.id, {
      text: "Updated successfully."
    });
    return bot.editMessageReplyMarkup(
      { inline_keyboard: [] },
      { chat_id: q.message.chat.id, message_id: q.message.message_id }
    );
  }

  bot.answerCallbackQuery(q.id);
});

bot.on("message", async msg => {
  if (!msg.text || msg.text.startsWith("/")) return;

  const id = String(msg.from.id);
  const u = user(id);
  const text = msg.text.trim();

  if (text === "💰 My Balance") {
    return bot.sendMessage(id, `💰 Your balance: ${u.balance} Birr`);
  }

  if (text === "👥 Invite Friends") {
    const me = await bot.getMe();
    return bot.sendMessage(id,
      `🔗 Your invite link:\nhttps://t.me/${me.username}?start=${id}\n\n💰 Each verified invite earns 3 Birr.`
    );
  }

  if (text === "💳 Withdraw") {
    if (u.balance < MIN_WITHDRAW) {
      return bot.sendMessage(id,
        `Minimum withdrawal is 50 Birr.\nYour balance: ${u.balance} Birr`
      );
    }

    u.state = "amount";
    save();
    return bot.sendMessage(id,
      `Enter withdrawal amount.\nMinimum: 50 Birr\nAvailable: ${u.balance} Birr`
    );
  }

  if (u.state === "amount") {
    const amount = Number(text);

    if (!Number.isInteger(amount) ||
        amount < MIN_WITHDRAW || amount > u.balance) {
      return bot.sendMessage(id, "Invalid amount. Try again.");
    }

    u.pendingAmount = amount;
    u.state = "phone";
    save();
    return bot.sendMessage(id, "Enter your Telebirr phone number:");
  }

  if (u.state === "phone") {
    const phone = text.replace(/\s/g, "");

    if (!/^(09|07)\d{8}$/.test(phone)) {
      return bot.sendMessage(id, "Enter a valid 10-digit number.");
    }

    const amount = u.pendingAmount;
    u.balance -= amount;
    u.state = null;
    delete u.pendingAmount;

    const request = {
      id: Date.now(),
      userId: id,
      amount,
      phone,
      status: "pending"
    };

    db.withdrawals.push(request);
    save();

    await bot.sendMessage(id,
      "✅ Withdrawal request submitted!\nYour request is pending."
    );

    await bot.sendMessage(ADMIN_ID,
      `💳 NEW WITHDRAWAL\n\nUser: ${id}\nAmount: ${amount} Birr\nTelebirr: ${phone}`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "✅ Mark Paid", callback_data: `paid_${request.id}` }],
            [{ text: "❌ Reject & Refund", callback_data: `reject_${request.id}` }]
          ]
        }
      }
    );
  }
});

console.log("Bot is running!");
