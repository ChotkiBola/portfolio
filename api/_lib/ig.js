// Instagram API yordamchi funksiyalari (webhook va eski izohlarni tekshirish uchun umumiy).
// Yangi Meta ilovalari "Unified login" ishlatadi: tizim tokeni faqat graph.facebook.com'da ishlaydi.
// Eski "Instagram login" tokenlari uchun IG_API_HOST=graph.instagram.com qo'yiladi.
export const API = () =>
  `https://${process.env.IG_API_HOST || 'graph.facebook.com'}/${process.env.IG_API_VERSION || 'v25.0'}`;

export function log(event, data = {}) {
  console.log(JSON.stringify({ event, ...data }));
}

export async function igPost(path, body) {
  const res = await fetch(`${API()}${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${process.env.IG_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) log('ig_api_error', { path, status: res.status, error: json.error?.message });
  return { ok: res.ok, json };
}

export async function igGet(path) {
  const res = await fetch(`${API()}${path}`, {
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${process.env.IG_ACCESS_TOKEN}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) log('ig_api_error', { path: path.split('?')[0], status: res.status, error: json.error?.message });
  return { ok: res.ok, json };
}

// Xabar yuborish (Unified login'da faqat akkaunt ID orqali ishlaydi; /me ishlamaydi).
export async function sendRaw(igId, recipient, message) {
  const r = await igPost(`/${igId}/messages`, { recipient, message });
  // Instagram spamga qarshi cheklov qo'ysa, link bor xabarlar o'tmaydi: o'sha xabarni linksiz qayta yuboramiz.
  if (!r.ok && isSpamBlocked(r) && /https?:\/\//.test(message?.text || '')) {
    log('spam_block_fallback', {});
    if (!(message.text || '').includes(SITE_HOST)) {
      return igPost(`/${igId}/messages`, { recipient, message: { ...message, text: withoutLinks(message.text) } });
    }
    // sayt linki: bio'dan qanday olishni tushuntiramiz + belgilangan skrinshot
    const t = await igPost(`/${igId}/messages`, { recipient, message: { ...message, text: BIO_HELP } });
    await igPost(`/${igId}/messages`, { recipient, message: { attachment: { type: 'image', payload: { url: BIO_IMG } } } });
    return t;
  }
  return r;
}

const SITE_HOST = 'portfolio-nine-tau-3q07doew23.vercel.app';
const BIO_IMG = `https://${SITE_HOST}/downloads/osmon-bio-yoriqnoma.jpg`;
const BIO_HELP =
  "Instagram hozir link yuborishni vaqtincha blokladi 🙏 Linkni profilimdan olasiz:\n\n" +
  "1. Profilimdagi «224.uz and 2 more» yozuvini bosing\n" +
  "2. Ochilgan ro'yxatdan 3-chi «Osmon» linkini bosing 👇\n\n" +
  "Telegram kanalda ham bor: @osmon_yukla";

// "Мы ограничиваем частоту ... защитить наше сообщество от спама" (kod 368 va shunga o'xshash)
export const isSpamBlocked = (r) =>
  r?.json?.error?.code === 368 || /spam|спам|ограничиваем|limit how often/i.test(r?.json?.error?.message || '');

export function withoutLinks(text) {
  return String(text)
    .replace(/👇\s*\n?\s*https?:\/\/(?!t\.me)\S+/g, "linki profilimda (bio'da) 👆")
    .replace(/(Telegram:?\s*)?https?:\/\/t\.me\/(\w+)/gi, 'Telegram: @$2')
    .replace(/https?:\/\/\S+/g, "profilimdagi linkda (bio'da) 👆");
}

// Meta so'rovlar limiti: bu holatda qayta urinish faqat limitni uzaytiradi.
export const isRateLimited = (r) => [4, 17, 32, 613].includes(r?.json?.error?.code);

export const sendMessage = (igId, recipient, text) => sendRaw(igId, recipient, { text });

// "Obuna bo'ldim" tugmasi bilan xabar. Tugma ishlamasa, oddiy matn yuboriladi.
export async function sendGate(igId, recipient, rule) {
  const withButton = await sendRaw(igId, recipient, {
    text: rule.gateText,
    quick_replies: [{ content_type: 'text', title: rule.gateButton, payload: `CHECK:${rule.name}` }],
  });
  if (withButton.ok || isRateLimited(withButton)) return withButton;
  return sendMessage(igId, recipient, `${rule.gateText}\n\nObuna bo'lgach, shu yerga "tayyor" deb yozing.`);
}


// Obunachimi? Bilib bo'lmasa (API xatosi) null qaytaradi.
export async function isFollower(igsid) {
  const r = await igGet(`/${igsid}?fields=is_user_follow_business`);
  if (!r.ok || typeof r.json.is_user_follow_business !== 'boolean') return null;
  return r.json.is_user_follow_business;
}

// Obunachiga linkni beradi, obuna bo'lmaganga avval obuna bo'lishni so'raydi.
export async function deliver(igId, igsid, rule) {
  if (rule.followersOnly) {
    const follows = await isFollower(igsid);
    log('follow_check', { rule: rule.name, follows });
    // Instagram javob bermasa, odamni bloklamaymiz: linkni beramiz.
    if (follows === false) return sendGate(igId, { id: igsid }, rule);
  }
  return sendWithHelp(igId, { id: igsid }, rule.dm);
}

// Link + ostida yordam tugmalari ("O'rnatolmadim", "Windows", "iPhone").
export async function sendWithHelp(igId, recipient, text) {
  const { HELP_BUTTONS } = await import('./faq.js');
  const r = await sendRaw(igId, recipient, { text, quick_replies: HELP_BUTTONS });
  if (r.ok || isRateLimited(r)) return r;
  return sendMessage(igId, recipient, text);
}
