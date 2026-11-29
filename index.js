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
  } catch (error) {
    console.error("Database error:", error);
  }
  return { products: [], orders: [] };
}

const db = loadDB();
const carts = new Map();
const states = new Map();

function saveDB() {
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function money(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان";
}

function isAdmin(ctx) {
  return ctx.from?.id === ADMIN_ID;
}

function getCart(id) {
  if (!carts.has(id)) carts.set(id, []);
  return carts.get(id);
}

const menu = new Keyboard()
  .text("🛍 ورود به فروشگاه")
  .row()
  .text("🧺 سبد خرید")
  .text("📦 پیگیری سفارش")
  .row()
  .text("📞 ارتباط با ۱۷ مارکت")
  .resized();

export function registerCommands(bot) {

  // شروع ربات
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "🛒 به فروشگاه اینترنتی ۱۷ مارکت خوش آمدید!\n\n" +
      "محصولات مورد نظرتان را انتخاب کنید و سفارش خود را ثبت کنید.",
      { reply_markup: menu }
    );
  });

  // راهنما
  bot.command("help", async (ctx) => {
    await ctx.reply(
      "راهنمای ربات ۱۷ مارکت:\n\n" +
      "/start شروع ربات\n" +
      "/add افزودن محصول\n" +
      "/products فهرست محصولات\n" +
      "/orders مشاهده سفارش‌ها\n" +
      "/cancel لغو عملیات جاری"
    );
  });

  // لغو عملیات
  bot.command("cancel", async (ctx) => {
    states.delete(ctx.from.id);
    await ctx.reply("عملیات لغو شد.", { reply_markup: menu });
  });

  // افزودن محصول
  bot.command("add", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    states.set(ctx.from.id, "add");

    await ctx.reply(
      "اطلاعات محصول را به این شکل ارسال کنید:\n\n" +
      "دسته|نام محصول|قیمت|موجودی\n\n" +
      "مثال:\n" +
      "chips|چیپس ساده|50000|20\n\n" +
      "دسته‌ها:\n" +
      Object.entries(categories).map(([key, value]) => `${key} = ${value}`).join("\n")
    );
  });

  // فهرست محصولات مدیر
  bot.command("products", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    if (!db.products.length) {
      return ctx.reply("هنوز محصولی ثبت نشده است.");
    }

    const result = db.products.map(p =>
      `${p.id} | ${p.name} | ${money(p.price)} | موجودی: ${p.stock}`
    ).join("\n");

    await ctx.reply("📋 محصولات:\n\n" + result);
  });

  // مشاهده سفارش‌ها
  bot.command("orders", async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply("⛔ دسترسی ندارید.");

    if (!db.orders.length) {
      return ctx.reply("هنوز سفارشی ثبت نشده است.");
    }

    for (const order of db.orders.slice(-10).reverse()) {
      await ctx.reply(
        `📦 سفارش ${order.id}\n` +
        `نام: ${order.name}\n` +
        `شماره تماس: ${order.phone}\n` +
        `مبلغ: ${money(order.total)}\n` +
        `وضعیت: ${order.status}\n\n` +
        order.items.map(i => `${i.name} × ${i.qty}`).join("\n")
      );
    }
  });

  // دسته‌بندی محصولات
  bot.callbackQuery(/^cat:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();

    const category = ctx.match[1];
    const products = db.products.filter(
      p => p.category === category && p.stock > 0
    );

    if (!products.length) {
      return ctx.reply("در این دسته فعلاً محصولی موجود نیست.");
    }

    const keyboard = new InlineKeyboard();

    for (const product of products) {
      keyboard.text(
        `${product.name} - ${money(product.price)}`,
        `product:${product.id}`
      ).row();
    }

    await ctx.reply("محصول مورد نظر را انتخاب کنید:", {
      reply_markup: keyboard
    });
  });

  // نمایش محصول
  bot.callbackQuery(/^product:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();

    const id = Number(ctx.match[1]);
    const product = db.products.find(p => p.id === id);

    if (!product || product.stock < 1) {
      return ctx.reply("این محصول موجود نیست.");
    }

    const keyboard = new InlineKeyboard()
      .text("➕ افزودن به سبد خرید", `buy:${product.id}`);

    await ctx.reply(
      `🛍 ${product.name}\n\n` +
      `قیمت: ${money(product.price)}\n` +
      `موجودی: ${product.stock}`,
      { reply_markup: keyboard }
    );
  });

  // افزودن به سبد
  bot.callbackQuery(/^buy:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();

    const id = Number(ctx.match[1]);
    const product = db.products.find(p => p.id === id);

    if (!product || product.stock < 1) {
      return ctx.reply("این محصول موجود نیست.");
    }

    const cart = getCart(ctx.from.id);
    const item = cart.find(i => i.id === id);

    if (item) {
      if (item.qty >= product.stock) {
        return ctx.reply("بیشتر از موجودی فروشگاه نمی‌توانید انتخاب کنید.");
      }
      item.qty++;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: product.price,
        qty: 1
      });
    }

    await ctx.reply("✅ به سبد خرید اضافه شد.", {
      reply_markup: menu
    });
  });

  // نمایش دسته‌ها
  bot.hears("🛍 ورود به فروشگاه", async (ctx) => {
    const keyboard = new InlineKeyboard();

    for (const [key, value] of Object.entries(categories)) {
      keyboard.text(value, `cat:${key}`).row();
    }

    await ctx.reply("یکی از دسته‌بندی‌ها را انتخاب کنید:", {
      reply_markup: keyboard
    });
  });

  // سبد خرید
  bot.hears("🧺 سبد خرید", async (ctx) => {
    const cart = getCart(ctx.from.id);

    if (!cart.length) {
      return ctx.reply("سبد خرید شما خالی است.");
    }

    const total = cart.reduce(
      (sum, item) => sum + item.price * item.qty, 0
    );

    await ctx.reply(
      "🧺 سبد خرید:\n\n" +
      cart.map(i =>
        `${i.name} × ${i.qty} = ${money(i.price * i.qty)}`
      ).join("\n") +
      `\n\n💰 مبلغ کل: ${money(total)}`,
      {
        reply_markup: new InlineKeyboard()
          .text("✅ ثبت سفارش", "checkout")
          .row()
          .text("🗑 خالی کردن سبد", "clearcart")
      }
    );
  });

  // خالی کردن سبد
  bot.callbackQuery("clearcart", async (ctx) => {
    carts.set(ctx.from.id, []);
    await ctx.answerCallbackQuery("سبد خرید خالی شد.");
    await ctx.reply("سبد خرید شما خالی شد.", {
      reply_markup: menu
    });
  });

  // شروع ثبت سفارش
  bot.callbackQuery("checkout", async (ctx) => {
    await ctx.answerCallbackQuery();

    if (!getCart(ctx.from.id).length) {
      return ctx.reply("سبد خرید خ
