import { InlineKeyboard, Keyboard } from "grammy"

const ADMIN_ID = Number(process.env.ADMIN_ID || 0)

const products = []
const carts = new Map()
const states = new Map()

const categories = [
  "چیپس و پفک",
  "نوشیدنی",
  "شکلات و شیرینی",
  "لبنیات",
  "مواد غذایی",
  "بهداشتی",
  "قهوه و نوشیدنی گرم",
  "سایر محصولات"
]

function mainMenu() {
  return new Keyboard()
    .text("🛍 محصولات").text("🛒 سبد خرید")
    .row()
    .text("📦 ثبت سفارش").text("☎️ ارتباط با فروشگاه")
    .resized()
}

export function registerCommands(bot) {

  bot.command("start", async (ctx) => {
    await ctx.reply(
      `سلام ${ctx.from.first_name} عزیز 🌹

به فروشگاه اینترنتی 17 Market خوش آمدید.

🛒 خرید آسان
🚀 ثبت سفارش
☕ قهوه و نوشیدنی گرم

برای شروع یکی از گزینه‌های زیر را انتخاب کنید.`,
      { reply_markup: mainMenu() }
    )
  })

  bot.command("help", (ctx) =>
    ctx.reply("راهنمای ربات 17 Market\n/start شروع\n/products محصولات\n/cart سبد خرید")
  )

  bot.command("products", async (ctx) => {
    const keyboard = new InlineKeyboard()

    categories.forEach((cat, i) => {
      keyboard.text(cat, `cat_${i}`).row()
    })

    await ctx.reply("🛍 دسته‌بندی محصولات 17 Market:", {
      reply_markup: keyboard
    })
  })

  bot.hears("🛍 محصولات", async (ctx) => {
    const keyboard = new InlineKeyboard()

    categories.forEach((cat, i) => {
      keyboard.text(cat, `cat_${i}`).row()
    })

    await ctx.reply("🛍 دسته‌بندی محصولات:", {
      reply_markup: keyboard
    })
  })

  bot.callbackQuery(/^cat_(\d+)$/, async (ctx) => {
    const index = Number(ctx.match[1])
    const category = categories[index]

    if (!category) {
      return ctx.answerCallbackQuery({ text: "دسته‌بندی نامعتبر است." })
    }

    const items = products.filter(p => p.category === category)

    if (!items.length) {
      await ctx.answerCallbackQuery()
      return ctx.reply(`در حال حاضر محصولی در دسته ${category} ثبت نشده است.`)
    }

    const keyboard = new InlineKeyboard()

    items.forEach((p, i) => {
      keyboard.text(
        `${p.name} - ${p.price.toLocaleString("fa-IR")} تومان`,
        `add_${p.id}`
      ).row()
    })

    await ctx.answerCallbackQuery()

    await ctx.reply(`محصولات ${category}:`, {
      reply_markup: keyboard
    })
  })

  bot.callbackQuery(/^add_(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1])
    const product = products.find(p => p.id === id)

    if (!product) {
      return ctx.answerCallbackQuery({ text: "محصول پیدا نشد." })
    }

    const userId = ctx.from.id
    const cart = carts.get(userId) || []

    cart.push(product)
    carts.set(userId, cart)

    await ctx.answerCallbackQuery({
      text: "محصول به سبد خرید اضافه شد ✅"
    })
  })

  bot.command("cart", async (ctx) => showCart(ctx))
  bot.hears("🛒 سبد خرید", async (ctx) => showCart(ctx))

  async function showCart(ctx) {
    const cart = carts.get(ctx.from.id) || []

    if (!cart.length) {
      return ctx.reply("سبد خرید شما خالی است 🛒")
    }

    let total = 0

    const list = cart.map((p, i) => {
      total += p.price
      return `${i + 1}. ${p.name} - ${p.price.toLocaleString("fa-IR")} تومان`
    })

    await ctx.reply(
      `🛒 سبد خرید شما:\n\n${list.join("\n")}\n\n💰 مبلغ کل: ${total.toLocaleString("fa-IR")} تومان\n\nبرای ثبت سفارش روی گزینه ثبت سفارش بزنید.`,
      {
        reply_markup: new InlineKeyboard()
          .text("📦 نهایی کردن سفارش", "checkout")
          .text("🗑 پاک کردن سبد", "clear_cart")
      }
    )
  }

  bot.callbackQuery("clear_cart", async (ctx) => {
    carts.delete(ctx.from.id)
    await ctx.answerCallbackQuery({ text: "سبد خرید پاک شد." })
    await ctx.reply("سبد خرید شما خالی شد.")
  })

  bot.hears("📦 ثبت سفارش", async (ctx) => {
    const cart = carts.get(ctx.from.id) || []

    if (!cart.length) {
      return ctx.reply("ابتدا محصولی به سبد خرید اضافه کنید.")
    }

    states.set(ctx.from.id, "address")

    await ctx.reply("📍 لطفاً آدرس دقیق تحویل سفارش را ارسال کنید:")
  })

  bot.callbackQuery("checkout", async (ctx) => {
    const cart = carts.get(ctx.from.id) || []

    if (!cart.length) {
      return ctx.answerCallbackQuery({ text: "سبد خرید خالی است." })
    }

    states.set(ctx.from.id, "address")

    await ctx.answerCallbackQuery()
    await ctx.reply("📍 لطفاً آدرس دقیق تحویل سفارش را ارسال کنید:")
  })

  bot.on("message:text", async (ctx) => {
    const userId = ctx.from.id
    const state = states.get(userId)

    if (!state) return

    if (state === "address") {
      states.set(userId, "phone")

      states.set(`${userId}_address`, ctx.message.text)

      return ctx.reply("📱 لطفاً شماره تماس خود را ارسال کنید:")
    }

    if (state === "phone") {
      const cart = carts.get(userId) || []
      const address = states.get(`${userId}_address`)

      const total = cart.reduce((sum, p) => sum + p.price, 0)

      const order = cart.map(p =>
        `${p.name} - ${p.price.toLocaleString("fa-IR")} تومان`
      ).join("\n")

      const message =
        `🔔 سفارش جدید 17 Market\n\n` +
        `👤 مشتری: ${ctx.from.first_name}\n` +
        `🆔 شناسه: ${userId}\n` +
        `📱 تماس: ${ctx.message.text}\n` +
        `📍 آدرس: ${address}\n\n` +
        `🛍 محصولات:\n${order}\n\n` +
        `💰 مبلغ کل: ${total.toLocaleString("fa-IR")} تومان`

      if (ADMIN_ID) {
        await bot.api.sendMessage(ADMIN_ID, message)
      }

      states.delete(userId)
      states.delete(`${userId}_address`)
      carts.delete(userId)

      return ctx.reply(
        "✅ سفارش شما ثبت شد!\n\nاز خرید شما از 17 Market سپاسگزاریم 🌹",
        { reply_markup: mainMenu() }
      )
    }
  })

  bot.command("add", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID || !ADMIN_ID) {
      return ctx.reply("⛔ دسترسی غیرمجاز")
    }

    const data = ctx.match.split("|")

    if (data.length !== 3) {
      return ctx.reply(
        "فرمت افزودن محصول:\n/add دسته بندی|نام محصول|قیمت\n\nمثال:\n/add نوشیدنی|کوکا کولا|50000"
      )
    }

    const [category, name, priceText] = data.map(x => x.trim())
    const price = Number(priceText)

    if (!categories.includes(category) || !name || !Number.isSafeInteger(price) || price <= 0) {
      return ctx.reply("اطلاعات محصول نامعتبر است.")
    }

    products.push({
      id: Date.now(),
      category,
      name,
      price
    })

    await ctx.reply(`✅ محصول ${name} با موفقیت اضافه شد.`)
  })

  bot.command("id", (ctx) =>
    ctx.reply(`شناسه تلگرام شما:\n${ctx.from.id}`)
  )

  bot.hears("☎️ ارتباط با فروشگاه", (ctx) =>
    ctx.reply("📞 ارتباط با 17 Market\n\nاینستاگرام:\n@seventeen_maarket")
  )
}
