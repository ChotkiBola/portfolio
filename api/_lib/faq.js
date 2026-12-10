// DM'dagi savollarga tayyor javoblar (API'siz, bepul) va Groq AI orqali "aqlli" javob.
//
// Tartib: kalit so'z (rules.js) → tayyor savol-javob (shu fayl) → AI: OpenAI, ishlamasa Groq.
// AI xabar Osmon haqida emas deb topsa, bot jim turadi: shaxsiy suhbatlarga aralashmaydi.

import { log } from './ig.js';

const SITE = 'https://portfolio-nine-tau-3q07doew23.vercel.app';
const TG = 'https://t.me/osmon_yukla'; // APK shu kanalda ham bor: saytdan tushunmaganlar uchun

export const FAQ = {
  install: {
    re: /o['‘’`ʻ]?rnat|ornat|ustanov|установ|play ?protect|плей ?протект|protector|apk|yuklab ?ol(a|o)lma|yuklolma|скач|ochilma|очилма|блок|blokla/i,
    text:
      "Android'da o'rnatish 👇\n\n" +
      `1. Saytdagi "Android uchun yuklab olish" tugmasini bosing: ${SITE}\n` +
      '2. Yuklangan faylni oching. Telefon ruxsat so\'rasa, "Ruxsat berish"ni bosing.\n' +
      '3. Play Protect oynasi chiqsa: "Подробнее" → "Всё равно установить" (Install anyway).\n' +
      '4. Osmon\'ni oching va "Fonga qo\'yish"ni bosing ❄️\n\n' +
      `Saytdan tushunmasangiz, Telegram kanaldan yuklab oling: ${TG}\n` +
      "Baribir chiqmasa, qaysi qadamda to'xtaganingizni yozing 🙏",
  },
  windows: {
    re: /windows|vindovs|виндовс|kompyuter|kompyutr|komp\b|noutbuk|ноутбук|компьютер|\bpc\b/i,
    text:
      `Windows uchun 💻\n\n1. Saytda "Bepul yuklab olish" tugmasini bosing: ${SITE}\n` +
      '2. Faylni oching. Windows ogohlantirish chiqarsa: "Подробнее" → "Выполнить в любом случае".',
  },
  iphone: {
    re: /iphone|ayfon|aypon|айфон|\bios\b|apple/i,
    text: "Hozircha Osmon faqat Android va Windows uchun 🙏 iPhone versiyasi chiqsa, storisda aytaman ❄️",
  },
  setfon: {
    re: /fon(ga)? ?qo['‘’`ʻ]?y|qanday qo['‘’`ʻ]?y|wallpaper|обои|oboy|fon bo['‘’`ʻ]?lma|fonga chiqma/i,
    text:
      'Fonga qo\'yish: Osmon\'ni oching → joy va effektni tanlang → "Fonga qo\'yish" → "Set wallpaper" → ' +
      '"Home screen and lock screen" ❄️',
  },
  broken: {
    re: /ishlamay|ishlamadi|qotib|qotyapti|не работ|вылет|crash|yopilib qol/i,
    text:
      `Saytdan eng yangi versiyani yuklab, ustidan o'rnating: ${SITE}\n` +
      "Archa va qorbolalaringiz saqlanib qoladi. Keyin telefonni bir marta o'chirib yoqing. " +
      "Baribir bo'lmasa, telefoningiz modelini yozing 🙏",
  },
};

// Linkdan keyin chiqadigan tugmalar (Instagram: sarlavha 20 belgigacha)
export const HELP_BUTTONS = [
  { content_type: 'text', title: "📱 O'rnatolmadim", payload: 'FAQ:install' },
  { content_type: 'text', title: '💻 Windows', payload: 'FAQ:windows' },
  { content_type: 'text', title: '🍏 iPhone', payload: 'FAQ:iphone' },
];

export function matchFaq(text) {
  const t = String(text || '');
  for (const [name, f] of Object.entries(FAQ)) if (f.re.test(t)) return name;
  return null;
}

const SYSTEM = `Sen Instagram'dagi @vaybbloger (Anvarbek) akkauntining yordamchi botisan. Faqat O'zbek tilida (lotin), qisqa va samimiy javob berasan.

Osmon haqida faktlar:
- Osmon: bepul jonli fon ilovasi. Android telefon va Windows kompyuter uchun bor. iPhone uchun hozircha yo'q.
- Yuklab olish: ${SITE} (Android uchun "Android uchun yuklab olish", Windows uchun "Bepul yuklab olish" tugmasi).
- Android APK Telegram kanalda ham bor: ${TG}. Saytdan tushunmagan, yuklay olmagan yoki adashgan odamga shu kanalni tavsiya qil.
- Fonda qor, yomg'ir, o'rik gullari, kuzgi barglar, qo'ng'izlar, yulduz yomg'iri; joylar: Toshkent teleminorasi, Chorsu, Farg'ona, Xiva, Buxoro, Registon.
- Qorbola yasash, "Mening archam" (tilak, maqsad, rasm ilish), 31-dekabr salyuti bor.
- Android'da o'rnatish: APK'ni oching, ruxsat bering. Play Protect chiqsa "Подробнее" → "Всё равно установить".
- Fonga qo'yish: ilovada "Fonga qo'yish" → "Set wallpaper" → "Home screen and lock screen".
- Muammo bo'lsa: saytdan eng yangi versiyani ustidan o'rnatish, telefonni qayta yoqish.
- Windows: ogohlantirish chiqsa "Подробнее" → "Выполнить в любом случае".

Qoidalar:
- Senga oldingi yozishma ham beriladi. Odamning OXIRGI xabariga, aynan u so'ragan narsaga javob ber. Umumiy yo'riqnomani qayta-qayta tashlama.
- Linkni faqat odam link yoki yuklashni so'rasa VA suhbatda link hali berilmagan bo'lsa yoz. Link berilgan bo'lsa, "yuqoridagi link" deb ayt.
- Har javobni "Salom" bilan boshlama. Odamdek, qisqa (1-3 gap), samimiy yoz. Bir xil gapni takrorlama.
- Muammo aniq bo'lmasa ("bo'lmayapti", "yordam"), bitta aniqlashtiruvchi savol ber: qaysi qadamda to'xtadi, ekranda nima yozildi yoki telefon modeli qanaqa.
- "Rahmat", "zo'r" kabi gaplarga qisqa javob ber ("Arzimaydi 😊"), agar suhbat Osmon haqida bo'lgan bo'lsa.
- Agar xabar Osmon, ilova, fon, yuklab olish, o'rnatish yoki shu videoga oid bo'lmasa (shaxsiy gap, boshqa mavzu, reklama), relevant=false qil. Anvarbek o'zi javob beradi.
- Faktlarda yo'q narsani o'ylab topma. Bilmasang: "Buni Anvarbek o'zi aytadi 🙏" de.
- Faqat ${SITE} va ${TG} linklarini ishlatishing mumkin, boshqa link yozma.
- Javob 350 belgidan oshmasin.

Faqat JSON qaytar: {"relevant": true|false, "reply": "..."}`;

// AI javob: avval OpenAI (OPENAI_API_KEY), ishlamasa Groq (GROQ_API_KEY). Ikkalasi ham bo'lmasa null.
// history: [{ role: 'user'|'assistant', content }] eskidan yangiga, oxirgisi odamning hozirgi xabari.
const PROVIDERS = [
  {
    name: 'openai',
    key: () => process.env.OPENAI_API_KEY,
    url: 'https://api.openai.com/v1/chat/completions',
    models: () => [process.env.OPENAI_MODEL || 'gpt-4.1-mini'],
  },
  {
    name: 'groq',
    key: () => process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    // Model topilmasa (404), keyingisi sinaladi
    models: () => [process.env.GROQ_MODEL, 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'].filter(Boolean),
  },
];

export const aiEnabled = () => PROVIDERS.some((p) => (p.key() || '').trim());

export async function aiReply(history) {
  if (typeof history === 'string') history = [{ role: 'user', content: history }];
  const msgs = history
    .filter((m) => m.content)
    .slice(-8)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 600) }));
  const linkGiven = msgs.some((m) => m.role === 'assistant' && m.content.includes(SITE));
  const system = SYSTEM + `\n\nBu suhbatda link ${linkGiven ? 'ALLAQACHON berilgan: qayta yozma' : 'hali berilmagan'}.`;
  for (const p of PROVIDERS) {
    const key = (p.key() || '').trim();
    if (!key) continue;
    for (const model of p.models()) {
      const out = await ask(p, key, model, system, msgs);
      if (out === 'next-model') continue;
      if (out) return out;
      break; // boshqa xato: keyingi provayderga
    }
  }
  return null;
}

async function ask(p, key, model, system, msgs) {
  try {
    const res = await fetch(p.url, {
      method: 'POST',
      signal: AbortSignal.timeout(9000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        max_tokens: 300,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, ...msgs],
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      log('ai_error', { provider: p.name, model, status: res.status, error: j.error?.message });
      return res.status === 404 ? 'next-model' : null;
    }
    const out = JSON.parse(j.choices?.[0]?.message?.content || '{}');
    if (!out.relevant || typeof out.reply !== 'string' || !out.reply.trim()) return { relevant: false, provider: p.name };
    // Faqat o'z saytimiz linki qoladi; javob uzunligi cheklanadi.
    const reply = out.reply
      .replace(/https?:\/\/\S+/g, (u) => (u.startsWith(SITE) || u.startsWith(TG) ? u : SITE))
      .trim()
      .slice(0, 600);
    return { relevant: true, reply, provider: p.name };
  } catch (e) {
    log('ai_error', { provider: p.name, model, error: String(e?.message || e).slice(0, 120) });
    return null;
  }
}
