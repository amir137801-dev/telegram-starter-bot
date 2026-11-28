const https = require("https");
const fs = require("fs");

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN || process.env.TOKEN;
const ADMIN = 279059910;

if (!TOKEN) {
    console.error("BOT TOKEN NOT FOUND");
    process.exit(1);
}

const API = `https://api.telegram.org/bot${TOKEN}`;

const DB = "market_data.json";

let data = {
    products: [],
    orders: [],
    nextId: 1
};

if (fs.existsSync(DB)) {
    try {
        data = JSON.parse(fs.readFileSync(DB, "utf8"));
    } catch (e) {
        console.log("Database loading error");
    }
}

function save() {
    fs.writeFileSync(DB, JSON.stringify(data, null, 2));
}

const carts = {};
const states = {};

const categories = [
    "چیپس و پفک",
    "تنقلات",
    "نوشیدنی",
    "لبنیات",
    "شکلات و شیرینی",
    "سایر محصولات"
];

async function api(method, body = {}) {
    const response = await fetch(`${API}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    return response.json();
}

async function message(chat, text, keyboard = null) {
    const body = {
        chat_id: chat,
        text,
        reply_markup: keyboard || { remove_keyboard: true }
    };

    return api("sendMessage", body);
}

function mainMenu() {
    return {
        keyboard: [
            ["🛍 ورود به فروشگاه"],
            ["🧺 سبد خرید", "📦 سفارش‌های من"],
            ["📞 ارتباط با ۱۷ مارکت"]
        ],
        resize_keyboard: true
    };
}

function categoryMenu() {
    return {
        inline_keyboard: categories.map((c, i) => [{
            text: c,
            callback_data: `cat_${i}`
        }])
    };
}

async function start(chat, name) {
    await message(
        chat,
        `سلام ${name} عزیز 🌹

به فروشگاه اینترنتی ۱۷ مارکت خوش آمدید.

خرید آسان، سریع و مطمئن از ۱۷ مارکت 🛍`,
        mainMenu()
    );
}

async function showProducts(chat, category) {
    const products = data.products.filter(p => p.category === category);

    if (!products.length) {
        return message(chat, "فعلاً محصولی در این دسته ثبت نشده است.");
    }

    for (const p of products) {
        let text =
            `🛍 ${p.name}\n` +
            `💰 قیمت: ${p.price.toLocaleString("fa-IR")} تومان\n` +
            `📦 موجودی: ${p.stock}`;

        const keyboard = {
            inline_keyboard: [[
                { text: "➕ افزودن به سبد خرید", callback_data: `add_${p.id}` }
            ]]
        };

        if (p.photo) {
            await api("sendPhoto", {
                chat_id: chat,
                photo: p.photo,
                caption: text,
                reply_markup: keyboard
            });
        } else {
            await message(chat, text, keyboard);
        }
    }
}

async function showCart(chat) {
    const cart = carts[chat] || {};

    const items = Object.entries(cart)
        .filter(([id, qty]) => qty > 0);

    if (!items.length) {
        return message(chat, "🧺 سبد خرید شما خالی است.");
    }

    let total = 0;
    let text = "🧺 سبد خرید شما:\n\n";

    for (const [id, qty] of items) {
        const p = data.products.find(x => x.id == id);

        if (!p) continue;

        const sum = p.price * qty;
        total += sum;

        text += `${p.name}\n`;
        text += `${qty} عدد × ${p.price.toLocaleString("fa-IR")} تومان\n\n`;
    }

    text += `💰 مبلغ کل: ${total.toLocaleString("fa-IR")} تومان`;

    return message(chat, text, {
        inline_keyboard: [
            [{ text: "✅ ثبت سفارش", callback_data: "checkout" }],
            [{ text: "🗑 خالی کردن سبد", callback_data: "clear" }]
        ]
    });
}

async function checkout(chat) {
    const cart = carts[chat] || {};

    if (!Object.values(cart).some(x => x > 0)) {
        return message(chat, "سبد خرید شما خالی است.");
    }

    states[chat] = "phone";

    return message(chat,
        "برای ثبت سفارش، لطفاً شماره تماس خود را ارسال کنید.",
        {
            keyboard: [[{
                text: "📱 ارسال شماره تماس",
                request_contact: true
            }]],
            resize_keyboard: true,
            one_time_keyboard: true
        }
    );
}

async function registerOrder(chat, contact, name) {
    const cart = carts[chat] || {};
    const items = [];
    let total = 0;

    for (const [id, qty] of Object.entries(cart)) {
        const p = data.products.find(x => x.id == id);

        if (!p || qty <= 0) continue;

        if (p.stock < qty) {
            return message(chat, `موجودی ${p.name} کافی نیست.`);
        }

        items.push({
            name: p.name,
            qty,
            price: p.price
        });

        total += p.price * qty;
    }

    if (!items.length) return;

    const order = {
        id: Date.now(),
        customer: name,
        phone: contact,
        chat,
        items,
        total,
        status: "در انتظار تأیید",
        date: new Date().toLocaleString("fa-IR")
    };

    data.orders.push(order);

    for (const item of items) {
        const p = data.products.find(x => x.name === item.name);
        if (p) p.stock -= item.qty;
    }

    save();

    carts[chat] = {};
    states[chat] = null;

    let adminText =
        `🔔 سفارش جدید ۱۷ مارکت\n\n` +
        `شماره سفارش: ${order.id}\n` +
        `مشتری: ${name}\n` +
        `تلفن: ${contact}\n\n`;

    for (const item of items) {
        adminText += `${item.name} × ${item.qty}\n`;
    }

    adminText += `\nمبلغ: ${total.toLocaleString("fa-IR")} تومان`;

    await message(ADMIN, adminText, {
        inline_keyboard: [[
            { text: "✅ تأیید سفارش", callback_data: `approve_${order.id}` },
            { text: "❌ رد سفارش", callback_data: `reject_${order.id}` }
        ]]
    });

    return message(chat,
        `✅ سفارش شما با موفقیت ثبت شد.

شماره سفارش: ${order.id}

مبلغ سفارش: ${total.toLocaleString("fa-IR")} تومان

سفارش شما در انتظار تأیید فروشگاه است.

از خرید شما سپاسگزاریم ❤️`,
        mainMenu()
    );
}

async function handleCallback(q) {
    const chat = q.message.chat.id;
    const user = q.from.id;
    const action = q.data;

    await api("answerCallbackQuery", {
        callback_query_id: q.id
    });

    if (action.startsWith("cat_")) {
        const index = Number(action.split("_")[1]);
        if (categories[index]) {
            return showProducts(chat, categories[index]);
        }
    }

    if (action.startsWith("add_")) {
        const id = Number(action.split("_")[1]);
        const p = data.products.find(x => x.id === id);

        if (!p || p.stock <= 0) {
            return message(chat, "این محصول موجود نیست.");
        }

        carts[chat] ||= {};
        const current = carts[chat][id] || 0;

        if (current >= p.stock) {
            return message(chat, "بیشتر از موجودی فروشگاه نمی‌توانید سفارش دهید.");
        }

        carts[chat][id] = current + 1;

        return message(chat, `✅ ${p.name} به سبد خرید اضافه شد.`);
    }

    if (action === "checkout") return checkout(chat);

    if (action === "clear") {
        carts[chat] = {};
        return message(chat, "سبد خرید خالی شد.", mainMenu());
    }

    if (user !== ADMIN) return;

    if (action.startsWith("approve_") || action.startsWith("reject_")) {
        const parts = action.split("_");
        const status = parts[0] === "approve" ? "تأیید شده" : "رد شده";
        const id = Number(parts[1]);

        const order = data.orders.find(o => o.id === id);

        if (!order) return message(chat, "سفارش پیدا نشد.");

        if (order.status !== "در انتظار تأیید") {
            return message(chat, "این سفارش قبلاً تعیین تکلیف شده است.");
        }

        order.status = status;

        if (status === "رد شده") {
            for (const item of order.items) {
                const p = data.products.find(x => x.name === item.name);
                if (p) p.stock += item.qty;
            }
        }

        save();

        await message(order.chat,
            `وضعیت سفارش ${id}: ${status}`);

        return message(chat, `وضعیت سفارش به ${status} تغییر کرد.`);
    }
}

async function handleMessage(m) {
    const chat = m.chat.id;
    const text = m.text || "";
    const user = m.from.id;
    const name = m.from.first_name || "مشتری";

    if (m.contact && states[chat] === "phone") {
        if (m.contact.user_id && m.contact.user_id !== user) {
            return message(chat, "لطفاً شماره تماس خودتان را ارسال کنید.");
        }

        return registerOrder(
            chat,
            m.contact.phone_number,
            name
        );
    }

    if (text === "/start") return start(chat, name);

    if (text === "/help") {
        return message(chat,
            "راهنمای ربات ۱۷ مارکت:\n" +
            "/start شروع\n" +
            "/help راهنما\n" +
            "/id شناسه کاربری\n" +
            "/add افزودن محصول (مدیر)\n" +
            "/products مشاهده محصولات (مدیر)\n" +
            "/orders مشاهده سفارش‌ها (مدیر)",
            mainMenu()
        );
    }

    if (text === "/id") {
        return message(chat, `شناسه شما: ${user}`);
    }

    if (user === ADMIN) {
        if (text === "/products") {
            let result = "📦 محصولات فروشگاه:\n\n";

            for (const p of data.products) {
                result += `${p.id} - ${p.name} | ${p.price} تومان | موجودی: ${p.stock}\n`;
            }

            return message(chat, result || "محصولی ثبت نشده است.");
        }

        if (text === "/orders") {
            let result = "📦 سفارش‌ها:\n\n";

            for (const o of data.orders) {
                result +=
                    `سفارش ${o.id}\n` +
                    `${o.customer} | ${o.phone}\n` +
                    `${o.total} تومان\n` +
                    `وضعیت: ${o.status}\n\n`;
            }

            return message(chat, result);
        }

        if (text.startsWith("/add")) {
            states[chat] = "add";
            return message(chat,
                "اطلاعات محصول را در یک پیام به این شکل ارسال کنید:\n\n" +
                "دسته|نام محصول|قیمت|موجودی|لینک عکس\n\n" +
                "مثال:\n" +
                "چیپس و پفک|چیپس ساده|50000|20|");
        }

        if (states[chat] === "add") {
            const parts = text.split("|").map(x => x.trim());

            if (parts.length < 4) {
                return message(chat, "اطلاعات ناقص است.");
            }

            const [category, productName, priceText, stockText, photo] = parts;

            const price = Number(priceText);
            const stock = Number(stockText);

            if (!categories.includes(category) ||
                !productName ||
                !Number.isSafeInteger(price) ||
                price <= 0 ||
                !Number.isSafeInteger(stock) ||
                stock < 0) {
                return message(chat, "اطلاعات یا دسته‌بندی معتبر نیست.");
            }

            data.products.push({
                id: data.nextId++,
                category,
                name: productName,
                price,
                stock,
                photo: photo || ""
            });

            states[chat] = null;
            save();

            return message(chat, "✅ محصول با موفقیت ثبت شد.");
        }
    }

    if (text === "🛍 ورود به فروشگاه") {
        return message(chat, "لطفاً دسته‌بندی موردنظر را انتخاب کنید:", categoryMenu());
    }

    if (text === "🧺 سبد خرید") return showCart(chat);

    if (text === "📦 سفارش‌های من") {
        const orders = data.orders.filter(o => o.chat === chat);

        if (!orders.length) {
            return message(chat, "هنوز سفارشی ثبت نکرده‌اید.");
        }

        let result = "📦 سفارش‌های شما:\n\n";

        for (const o of orders) {
            result += `شماره: ${o.id}\nوضعیت: ${o.status}\nمبلغ: ${o.total} تومان\n\n`;
        }

        return message(chat, result);
    }

    if (text === "📞 ارتباط با ۱۷ مارکت") {
        return message(chat, "برای ارتباط با ۱۷ مارکت از طریق آیدی زیر پیام دهید:\n@seventeen_maarket");
    }

    if (states[chat] === "phone") {
        return message(chat, "لطفاً از دکمه ارسال شماره تماس استفاده کنید.");
    }

    if (user !== ADMIN) {
        return message(chat, "برای استفاده از فروشگاه از منوی پایین استفاده کنید.", mainMenu());
    }
}

async function main() {
    await api("deleteWebhook", { drop_pending_updates: true });

    console.log("17 MARKET BOT STARTED");

    let offset = 0;

    while (true) {
        try {
            const result = await api("getUpdates", {
                offset,
                timeout: 30,
                allowed_updates: ["message", "callback_query"]
            });

            if (!result.ok) throw new Error(result.description);

            for (const update of result.result) {
                offset = update.update_id + 1;

                if (update.message) await handleMessage(update.message);
                if (update.callback_query) await handleCallback(update.callback_query);
            }
        } catch (error) {
            console.error(error.message);
            await new Promise(resolve => setTimeout(resolve, 3000));
        }
    }
}

main();
