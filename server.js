
import asyncio
import os
import sqlite3

from aiogram import Bot, Dispatcher, types
from aiogram.filters import CommandStart, Command
from aiogram.utils.keyboard import InlineKeyboardBuilder

TOKEN = os.getenv("BOT_TOKEN")
ADMIN_ID = 8269652877

CHANNEL = "@YOUR_CHANNEL"
CHANNEL_LINK = "https://t.me/YOUR_CHANNEL"

REWARD = 1

if not TOKEN:
    raise RuntimeError("Set BOT_TOKEN environment variable")

bot = Bot(token=TOKEN)
dp = Dispatcher()

db = sqlite3.connect("bot.db")
db.execute("""
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    balance REAL DEFAULT 0,
    invited_by INTEGER,
    paid INTEGER DEFAULT 0
)
""")
db.commit()


def get_user(uid):
    return db.execute(
        "SELECT * FROM users WHERE user_id=?", (uid,)
    ).fetchone()


async def is_joined(uid):
    try:
        member = await bot.get_chat_member(CHANNEL, uid)
        return member.status not in ("left", "kicked")
    except Exception:
        return False


def menu():
    kb = InlineKeyboardBuilder()
    kb.button(text="💰 Balance", callback_data="balance")
    kb.button(text="👥 Invite Friends", callback_data="invite")
    kb.adjust(1)
    return kb.as_markup()


@dp.message(CommandStart())
async def start(message: types.Message):
    uid = message.from_user.id
    args = message.text.split()

    db.execute(
        "INSERT OR IGNORE INTO users(user_id) VALUES(?)",
        (uid,)
    )

    if len(args) > 1 and args[1].isdigit():
        ref = int(args[1])
        if ref != uid and get_user(ref):
            user = get_user(uid)
            if user[2] is None:
                db.execute(
                    "UPDATE users SET invited_by=? WHERE user_id=?",
                    (ref, uid)
                )

    db.commit()

    if not await is_joined(uid):
        kb = InlineKeyboardBuilder()
        kb.button(text="📢 Join Channel", url=CHANNEL_LINK)
        kb.button(text="✅ Check Join", callback_data="check")
        kb.adjust(1)

        await message.answer(
            "ቦቱን ለመጠቀም ቻናሉን Join አድርግ።",
            reply_markup=kb.as_markup()
        )
        return

    await message.answer(
        "Welcome! 🎉\nእንኳን ወደ Bot በደህና መጣህ።",
        reply_markup=menu()
    )


@dp.callback_query(lambda c: c.data == "check")
async def check(call: types.CallbackQuery):
    if await is_joined(call.from_user.id):
        uid = call.from_user.id
        user = get_user(uid)

        if user and user[2] and user[3] == 0:
            db.execute(
                "UPDATE users SET balance=balance+? WHERE user_id=?",
                (REWARD, user[2])
            )
            db.execute(
                "UPDATE users SET paid=1 WHERE user_id=?",
                (uid,)
            )
            db.commit()

        await call.message.edit_text(
            "✅ Join ተረጋግጧል!",
            reply_markup=menu()
        )
    else:
        await call.answer(
            "እባክህ ቻናሉን Join አድርግ!",
            show_alert=True
        )


@dp.callback_query(lambda c: c.data == "balance")
async def show_balance(call: types.CallbackQuery):
    user = get_user(call.from_user.id)
    amount = user[1] if user else 0
    await call.message.answer(
        f"💰 Your Balance: {amount} Points"
    )
    await call.answer()


@dp.callback_query(lambda c: c.data == "invite")
async def invite(call: types.CallbackQuery):
    uid = call.from_user.id
    link = f"https://t.me/{(await bot.get_me()).username}?start={uid}"

    await call.message.answer(
        f"👥 Your Referral Link:\n{link}\n\n"
        "ጓደኞችህን ጋብዝ!"
    )
    await call.answer()


@dp.message(Command("admin"))
async def admin(message: types.Message):
    if message.from_user.id != ADMIN_ID:
        return

    count = db.execute(
        "SELECT COUNT(*) FROM users"
    ).fetchone()[0]

    total = db.execute(
        "SELECT SUM(balance) FROM users"
    ).fetchone()[0] or 0

    await message.answer(
        f"👑 ADMIN PANEL\n\n"
        f"Users: {count}\n"
        f"Total Balance: {total} Points"
    )


@dp.message(Command("add"))
async def add_balance(message: types.Message):
    if message.from_user.id != ADMIN_ID:
        return

    args = message.text.split()
    if len(args) != 3:
        await message.answer("/add USER_ID AMOUNT")
        return

    try:
        uid = int(args[1])
        amount = float(args[2])
    except ValueError:
        await message.answer("Invalid input")
        return

    if amount <= 0:
        await message.answer("Amount must be positive")
        return

    if not get_user(uid):
        await message.answer("User not found")
        return

    db.execute(
        "UPDATE users SET balance=balance+? WHERE user_id=?",
        (amount, uid)
    )
    db.commit()
    await message.answer("✅ Balance updated")


async def main():
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
