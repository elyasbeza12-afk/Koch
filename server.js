
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

// BOT SETTINGS
const TOKEN = process.env.BOT_TOKEN;
const CHANNEL = process.env.CHANNEL;
const CHANNEL_LINK = process.env.CHANNEL_LINK;
const ADMIN_ID = Number(process.env.ADMIN_ID || "8269652877");
const REWARD = Number(process.env.REWARD || 1);

if (!TOKEN || !CHANNEL || !CHANNEL_LINK) {
    throw new Error("Missing BOT_TOKEN, CHANNEL or CHANNEL_LINK");
}

// DATABASE
const DB_FILE = "./database.json";

let db = {
    users: {}
};

if (fs.existsSync(DB_FILE)) {
    db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

db.users ||= {};

function saveDB() {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function getUser(id) {
    const uid = String(id);

    if (!db.users[uid]) {
        db.users[uid] = {
            balance: 0,
            referredBy: null,
            rewarded: false
        };
        saveDB();
    }

    return db.users[uid];
}

// TELEGRAM BOT
const bot = new TelegramBot(TOKEN, {
    polling: true
});

// CHECK CHANNEL JOIN
async function isJoined(userId) {
    try {
        const member = await bot.getChatMember(
            CHANNEL,
            userId
        );

        return [
            "member",
            "administrator",
            "creator"
        ].includes(member.status);

    } catch (error) {
        console.log("Join check error:", error.message);
        return false;
    }
}

// MAIN MENU
function mainMenu() {
    return {
        reply_markup: {
            inline_keyboard: [
                [
                    {
                        text: "💰 Balance",
                        callback_data: "balance"
                    }
                ],
                [
                    {
                        text: "👥 Invite Friends",
                        callback_data: "invite"
                    }
                ],
                [
                    {
                        text: "📊 Statistics",
                        callback_data: "stats"
                    }
                ]
            ]
        }
    };
}

// FORCE JOIN
async function forceJoin(chatId) {
    return bot.sendMessage(
        chatId,
        "⚠️ ቦቱን ለመጠቀም ቻናላችንን Join አድርግ።",
        {
            reply_markup: {
                inline_keyboard: [
                    [
                        {
                            text: "📢 JOIN CHANNEL",
                            url: CHANNEL_LINK
                        }
                    ],
                    [
                        {
                            text: "✅ CHECK JOIN",
                            callback_data: "check_join"
                        }
                    ]
                ]
            }
        }
    );
}

// REFERRAL REWARD
function rewardReferrer(userId) {
    const user = getUser(userId);

    if (!user.referredBy || user.rewarded) {
        return;
    }

    const referrer = db.users[String(user.referredBy)];

    if (!referrer) {
        return;
    }

    referrer.balance += REWARD;
    user.rewarded = true;

    saveDB();

    bot.sendMessage(
        user.referredBy,
        `🎉 New Referral!\n💰 ${REWARD} Points added to your balance.`
    ).catch(() => {});
}

// START COMMAND
bot.onText(/^\/start(?:\s+(.+))?$/, async (msg, match) => {
    try {
        const id = msg.from.id;

        const isNew = !db.users[String(id)];

        getUser(id);

        const refCode = match[1];

        if (isNew && refCode && refCode.startsWith("ref_")) {
            const referrerId = refCode.substring(4);

            if (
                /^\d+$/.test(referrerId) &&
                referrerId !== String(id) &&
                db.users[referrerId]
            ) {
                db.users[String(id)].referredBy = referrerId;
                saveDB();
            }
        }

        if (!(await isJoined(id))) {
            return forceJoin(msg.chat.id);
        }

        rewardReferrer(id);

        return bot.sendMessage(
            msg.chat.id,
            "🎉 Welcome to our Bot!",
            mainMenu()
        );

    } catch (error) {
        console.log("Start error:", error.message);
    }
});

// BUTTON HANDLERS
bot.on("callback_query", async (query) => {
    const id = query.from.id;
    const chatId = query.message.chat.id;

    try {
        if (query.data === "check_join") {
            if (!(await isJoined(id))) {
                await bot.answerCallbackQuery(query.id, {
                    text: "❌ Please join our channel first!",
                    show_alert: true
                });
                return;
            }

            rewardReferrer(id);

            await bot.answerCallbackQuery(query.id, {
                text: "✅ Join verified!"
            });

            return bot.sendMessage(
                chatId,
                "🎉 Join verified! Welcome.",
                mainMenu()
            );
        }

        if (!(await isJoined(id))) {
            await bot.answerCallbackQuery(query.id);
            return forceJoin(chatId);
        }

        const user = getUser(id);

        if (query.data === "balance") {
            await bot.answerCallbackQuery(query.id);

            return bot.sendMessage(
                chatId,
                `💰 YOUR BALANCE\n\n${user.balance} Points`
            );
        }

        if (query.data === "invite") {
            const me = await bot.getMe();

            const link =
                `https://t.me/${me.username}?start=ref_${id}`;

            await bot.answerCallbackQuery(query.id);

            return bot.sendMessage(
                chatId,
                `👥 INVITE FRIENDS\n\nYour Link:\n${link}\n\n🎁 Reward: ${REWARD} Points per valid referral.`
            );
        }

        if (query.data === "stats") {
            await bot.answerCallbackQuery(query.id);

            return bot.sendMessage(
                chatId,
                `📊 TOTAL USERS: ${Object.keys(db.users).length}`
            );
        }

    } catch (error) {
        console.log("Button error:", error.message);

        await bot.answerCallbackQuery(query.id).catch(() => {});
    }
});

// ADMIN PANEL
bot.onText(/^\/admin$/, async (msg) => {
    if (msg.from.id !== ADMIN_ID) {
        return;
    }

    const totalUsers = Object.keys(db.users).length;

    const totalBalance = Object.values(db.users)
        .reduce((sum, user) => sum + user.balance, 0);

    return bot.sendMessage(
        msg.chat.id,
        `👑 ADMIN PANEL\n\n👥 Total Users: ${totalUsers}\n💰 Total Balance: ${totalBalance} Points\n\n/add USER_ID AMOUNT\n/users`
    );
});

// ADD BALANCE
bot.onText(/^\/add (\d+) (\d+(?:\.\d+)?)$/, async (msg, match) => {
    if (msg.from.id !== ADMIN_ID) {
        return;
    }

    const userId = match[1];
    const amount = Number(match[2]);

    if (amount <= 0) {
        return bot.sendMessage(msg.chat.id, "Invalid amount.");
    }

    if (!db.users[userId]) {
        return bot.sendMessage(msg.chat.id, "User not found.");
    }

    db.users[userId].balance += amount;
    saveDB();

    await bot.sendMessage(
        msg.chat.id,
        `✅ ${amount} Points added successfully.`
    );

    bot.sendMessage(
        userId,
        `🎉 Admin added ${amount} Points to your balance.`
    ).catch(() => {});
});

// USER COUNT
bot.onText(/^\/users$/, async (msg) => {
    if (msg.from.id !== ADMIN_ID) {
        return;
    }

    const users = Object.keys(db.users).length;

    return bot.sendMessage(
        msg.chat.id,
        `👥 Total registered users: ${users}`
    );
});

// ERROR HANDLING
bot.on("polling_error", (error) => {
    console.log("Polling error:", error.message);
});

console.log("🤖 BOT STARTED SUCCESSFULLY!");
