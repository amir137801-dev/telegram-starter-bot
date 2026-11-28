import { InlineKeyboard, Keyboard } from "grammy";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ADMIN_ID = 279059910;
const DB_FILE = "./market-data.json";

const categories = {
  chips: "چیپس و پفک",
  snacks: "تنقلات",
  drinks: "نوشیدنی",
  dairy: "لبنیات",
  sweets: "شکلات و شیرینی",
  other: "سایر محصولات",
};

function loadDB() {
  try {
    if (existsSync(DB_FILE)) {
      return JSON.parse(readFileSync(DB_FILE, "utf8"));
    }
  } catch (e) {
    console.error("Database read error:", e);
  }
  return { products: [], orders: [] };
}

const db = loadDB();

function saveDB() {
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

const carts = new Map();
const states = new Map();

const menu = new Keyboard()
  .text("🛍 ورود به فروشگاه")
  .row()
  .text("🧺 سبد خرید")
  .text("📦 پیگیری سفارش")
  .row()
  .text("📞 ارتباط با ۱۷ مارکت")
  .resized();

function isAdmin(ctx) {
  return ctx.from?.id === ADMIN_ID;
}

function money(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان";
}

function cartFor(id) {
  if (!carts.has(id)) carts.set(id, []);
  return carts.get(id);
}

export function registerCommands(bot) {

  bot.command("start", async (ctx) => {
    await ctx.reply(
      "🛒 به فروشگاه اینترنتی ۱۷ مارکت خوش آمدید!\n\nمحصولات مورد نظرتان را انتخاب کنید و سفارش خود را ثبت کنید.",
      { reply_markup: menu }
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      "راهنمای ربات ۱۷ مارکت:\n\n" +
      "/start شروع\n" +
      "/help راهنما\n" +
      "/add افزودن محصول (مدیر)\n" +
      "/products فهرست محصولات (مدیر)\n" +
      "/orders سفارش‌ها (مدیر)\n"
    );
  });

  bot.command("add", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    states.set(ctx.from.id, "add");
    await ctx.reply(
      "اطلاعات محصول را با این قالب ارسال کنید:\n\n" +
      "دسته|نام محصول|قیمت|موجودی\n\n" +
      "مثال:\n" +
      "chips|چیپس ساده|50000|20\n\n" +
      "دسته‌ها:\n" + Object.entries(categories).map(([k,v]) => `${k} = ${v}`).join("\n")
    );
  });

  bot.command("products", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    if (!db.products.length) return ctx.reply("هنوز محصولی ثبت نشده است.");

    const text = db.products.map(p =>
      `${p.id}. ${p.name} | ${money(p.price)} | موجودی: ${p.stock}`
    ).join("\n");

    await ctx.reply("📋 محصولات ثبت‌شده:\n\n" + text);
  });

  bot.command("orders", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    if (!db.orders.length) return ctx.reply("هنوز سفارشی ثبت نشده است.");

    for (const o of db.orders.slice(-15).reverse()) {
      await ctx.reply(
        `📦 سفارش شماره ${o.id}\n` +
        `نام: ${o.name}\n` +
        `تلفن: ${o.phone}\n` +
        `مبلغ: ${money(o.total)}\n` +
        `وضعیت: ${o.status}\n\n` +
        o.items.map(i => `${i.name} × ${i.qty}`).join("\n")
      );
    }
  });

  bot.command("id", async (ctx) => {
    await ctx.reply(`شناسه شما: ${ctx.from.id}`);
  });

  bot.callbackQuery(/^cat:(.+)$/, async (ctx) => {
    const key = ctx.match[1];
    await ctx.answerCallbackQuery();

    const products = db.products.filter(p => p.category === key && p.stock > 0);

    if (!products.length) {
      return ctx.reply("در این دسته فعلاً محصول موجود نیست.");
    }

    const kb = new InlineKeyboard();

    for (const p of products) {
      kb.text(`${p.name} - ${money(p.price)}`, `product:${p.id}`).row();
    }

    await ctx.reply(`محصولات دسته ${categories[key]}:`, {
      reply_markup: kb
    });
  });

  bot.callbackQuery(/^product:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const p = db.products.find(x => x.id === id);

    await ctx.answerCallbackQuery();

    if (!p || p.stock < 1) {
      return ctx.reply("این محصول در حال حاضر موجود نیست.");
    }

    const kb = new InlineKeyboard()
      .text("➕ افزودن به سبد خرید", `buy:${p.id}`);

    await ctx.reply(
      `🛍 ${p.name}\n\nقیمت: ${money(p.price)}\nموجودی: ${p.stock}`,
      { reply_markup: kb }
    );
  });

  bot.callbackQuery(/^buy:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const p = db.products.find(x => x.id === id);

    await ctx.answerCallbackQuery();

    if (!p || p.stock < 1) {
      return ctx.reply("محصول ناموجود است.");
    }

    const cart = cartFor(ctx.from.id);
    const item = cart.find(x => x.id === id);

    if (item) item.qty++;
    else cart.push({ id, name: p.name, price: p.price, qty: 1 });

    await ctx.reply("✅ محصول به سبد خرید اضافه شد.", {
      reply_markup: menu
    });
  });

  bot.on("message:contact", async (ctx) => {
    const state = states.get(ctx.from.id);

    if (state !== "checkout") return;

    const cart = cartFor(ctx.from.id);
    if (!cart.length) return ctx.reply("سبد خرید شما خالی است.");

    const contact = ctx.message.contact;

    if (contact.user_id && contact.user_id !== ctx.from.id) {
      return ctx.reply("لطفاً شماره تماس خودتان را ارسال کنید.");
    }

    const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
    const order = {
      id: Date.now(),
      userId: ctx.from.id,
      name: ctx.from.first_name || "مشتری",
      phone: contact.phone_number,
      items: [...cart],
      total,
      status: "در انتظار تأیید",
    };

    db.orders.push(order);

    for (const item of cart) {
      const p = db.products.find(x => x.id === item.id);
      if (p) p.stock = Math.max(0, p.stock - item.qty);
    }

    saveDB();
    carts.set(ctx.from.id, []);
    states.delete(ctx.from.id);

    await ctx.reply(
      `✅ سفارش شما ثبت شد.\n\nشماره سفارش: ${order.id}\nمبلغ: ${money(total)}\n\nبرای هماهنگی با شما تماس می‌گیریم.`,
      { reply_markup: menu }
    );

    await ctx.api.sendMessage(
      ADMIN_ID,
      `🔔 سفارش جدید ۱۷ مارکت\n\n` +
      `شماره: ${order.id}\n` +
      `نام: ${order.name}\n` +
      `تلفن: ${order.phone}\n` +
      `مبلغ: ${money(total)}\n\n` +
      order.items.map(i => `${i.name} × ${i.qty}`).join("\n")
    );
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;
    const userId = ctx.from.id;

    if (states.get(userId) === "add" && isAdmin(ctx)) {
      const parts = text.split("|").map(x => x.trim());

      if (parts.length !== 4) {
        return ctx.reply("قالب اطلاعات صحیح نیست. دوباره تلاش کنید.");
      }

      const [category, name, priceText, stockText] = parts;
      const price = Number(priceText);
      const stock = Number(stockText);

      if (!categories[category] || !name || !Number.isFinite(price) ||
          price <= 0 || !Number.isInteger(stock) || stock < 0) {
        return ctx.reply("اطلاعات محصول معتبر نیست.");
      }

      db.products.push({
        id: Date.now(),
        category,
        name,
        price,
        stock,
      });

      saveDB();
      states.delete(userId);

      return ctx.reply("✅ محصول با موفقیت ثبت شد.");
    }

    if (text === "🛍 ورود به فروشگاه") {
      const kb = new InlineKeyboard();

      for (const [key, title] of Object.entries(categories)) {
        kb.text(title, `cat:${key}`).row();
      }

      return ctx.reply("یکی از دسته‌بندی‌های زیر را انتخاب کنید:", {
        reply_markup: kb
      });
    }

    if (text === "🧺 سبد خرید") {
      const cart = cartFor(userId);

      if (!cart.length) return ctx.reply("سبد خرید شما خالی است.");

      const total = cart.reduce((sum, i) => sum + i.price * i.qty, 0);

      return ctx.reply(
        "🧺 سبد خرید شما:\n\n" +
        cart.map(i => `${i.name} × ${i.qty} = ${money(i.price * i.qty)}`).join("\n") +
        `\n\nمبلغ کل: ${money(total)}`,
        {
          reply_markup: new InlineKeyboard().text("✅ ثبت سفارش", "checkout")
        }
      );
    }

    if (text === "📦 پیگیری سفارش") {
      const orders = db.orders.filter(o => o.userId === userId);

      if (!orders.length) return ctx.reply("سفارشی برای شما ثبت نشده است.");

      return ctx.reply(
        orders.map(o =>
          `شماره سفارش: ${o.id}\nوضعیت: ${o.status}\nمبلغ: ${money(o.total)}`
        ).join("\n\n")
      );
    }

    if (text === "📞 ارتباط با ۱۷ مارکت") {
      return ctx.reply("برای ارتباط با ۱۷ مارکت از طریق اینستاگرام پیام دهید:\n@seventeen_maarket");
    }
  });

  bot.callbackQuery("checkout", async (ctx) => {
    await ctx.answerCallbackQuery();

    if (!cartFor(ctx.from.id).length) {
      return ctx.reply("سبد خرید شما خالی است.");
    }

    states.set(ctx.from.id, "checkout");

    const kb = new Keyboard()
      .requestContact("📱 ارسال شماره تماس")
      .resized()
      .oneTime();

    await ctx.reply(
      "برای ثبت سفارش، لطفاً شماره تماس خود را با دکمه زیر ارسال کنید.",
      { reply_markup: kb }
    );
  });

}
