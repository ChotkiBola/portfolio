// Instagram izoh va DM'larga avtomatik javob beruvchi webhook.
// Meta shu manzilga xabar yuboradi: https://<sayt>/api/ig-webhook
//
// Vercel sozlamalaridagi o'zgaruvchilar (Settings → Environment Variables):
//   IG_VERIFY_TOKEN  - o'zingiz o'ylab topgan maxfiy so'z, Meta'dagi "Verify token" bilan bir xil
//   IG_APP_SECRET    - Meta ilovasining App Secret'i: Настройки приложения → Основное (imzoni tekshirish uchun)
//   IG_ACCESS_TOKEN  - konfiguratsiyadan olingan tizim tokeni (muddati tugamaydi)
//   IG_API_HOST      - ixtiyoriy, standart: graph.facebook.com
//   IG_API_VERSION   - ixtiyoriy, standart: v25.0

import crypto from 'node:crypto';
import { log, igPost, igGet, sendMessage, sendGate, deliver, isRateLimited } from './_lib/ig.js';
import { FAQ, matchFaq, aiReply, aiEnabled } from './_lib/faq.js';
import { matchRule, pick, ruleByName, isReadyWord, defaultGatedRule, QUEUED_REPLY } from './_lib/rules.js';

function validSignature(raw, header) {
  const secret = process.env.IG_APP_SECRET;
  if (!secret || !header) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Izoh: ochiq javob + shaxsiy xabar (har bir izohga Instagram faqat bitta shaxsiy javob ruxsat beradi).
async function handleComment(igId, c) {
  if (!c?.id || !c.text) return;
  if (c.from?.id === igId) return; // o'zimizning javoblarimiz
  const rule = matchRule(c.text);
  log('comment', { user: c.from?.username, rule: rule?.name ?? null, text: rule ? undefined : String(c.text).slice(0, 40) });
  if (!rule) return;
  // Izohga shaxsiy javobda obunani tekshirib bo'lmaydi: odam hali yozishmagan.
  // Shuning uchun obuna sharti bo'lsa, avval tugma yuboramiz; tugmani bosganda tekshiramiz.
  const dm = rule.followersOnly
    ? await sendGate(igId, { comment_id: c.id }, { ...rule, gateText: rule.commentText })
    : await sendMessage(igId, { comment_id: c.id }, rule.dm);
  // DM yetib bormasa, "yubordim" deb yolg'on yozmaymiz: o'zi DM'ga yozishini so'raymiz.
  // Limit tugagan bo'lsa, odamni DM'ga yozishga undamaymiz (u ham javobsiz qoladi): /api/ig-retry keyinroq o'zi yuboradi.
  const limited = !dm.ok && isRateLimited(dm);
  const text = dm.ok
    ? pick(rule.publicReplies)
    : limited
      ? rule.queuedReply || QUEUED_REPLY
      : rule.dmFailedReply || "DM'ga yozing, linkni yuboraman 📩";
  log('comment_result', { dm: dm.ok, limited, error: dm.ok ? undefined : dm.json?.error?.message });
  await igPost(`/${c.id}/replies`, { message: text });
}

// DM: kalit so'z → link; savol → tayyor javob; boshqasi → Groq AI (Osmon haqida bo'lsagina javob beradi).
async function handleMessage(igId, m) {
  const msg = m.message;
  if (!msg || msg.is_echo) return;
  if (m.sender?.id === igId) return;
  const to = { id: m.sender.id };
  const payload = msg.quick_reply?.payload || m.postback?.payload || '';
  if (payload.startsWith('FAQ:')) {
    const f = FAQ[payload.slice(4)];
    log('dm', { faq: payload.slice(4), button: true });
    if (f) await sendMessage(igId, to, f.text);
    return;
  }
  const text = msg.text || '';
  let rule = null;
  if (payload.startsWith('CHECK:')) rule = ruleByName(payload.slice(6));
  else if (text) rule = matchRule(text) || (isReadyWord(text) ? defaultGatedRule() : null);
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Faqat kalit so'z ("osmon", "osmon kerak") yoki tugma: linkni beramiz.
  if (rule && (payload || words <= 2)) {
    log('dm', { rule: rule.name, button: Boolean(payload) });
    await deliver(igId, m.sender.id, rule);
    return;
  }
  if (!text.trim()) {
    log('dm', { rule: null, text: msg.attachments ? '[attachment]' : '' });
    return;
  }
  const faq = matchFaq(text);
  // AI bor bo'lsa: suhbat tarixini ko'rib, aynan savolga javob beradi (linkni qayta tashlamaydi).
  if (aiEnabled()) {
    const ai = await aiReply(await history(igId, m.sender.id, text));
    log('dm', { rule: rule?.name ?? null, faq, ai: ai ? ai.relevant : 'error', provider: ai?.provider, text: ai?.relevant ? undefined : text.slice(0, 40) });
    if (ai?.relevant) return void (await sendMessage(igId, to, ai.reply));
    if (ai) return; // AI "bu Osmon haqida emas" dedi: jim turamiz
  }
  // AI yo'q yoki ishlamadi: tayyor javoblar
  if (faq) {
    log('dm', { faq });
    await sendMessage(igId, to, FAQ[faq].text);
  } else if (rule) {
    await deliver(igId, m.sender.id, rule);
  }
}

// Shu odam bilan oxirgi xabarlar (eskidan yangiga). Olib bo'lmasa, faqat hozirgi xabar.
async function history(igId, igsid, text) {
  const r = await igGet(`/${igId}/conversations?platform=instagram&user_id=${igsid}&fields=messages.limit(8){message,from}`);
  const data = r.ok ? r.json.data?.[0]?.messages?.data || [] : [];
  if (!r.ok) log('history_error', { error: r.json?.error?.message });
  const h = data
    .slice()
    .reverse()
    .map((x) => ({ role: x.from?.id === igId ? 'assistant' : 'user', content: x.message || '' }))
    .filter((x) => x.content);
  const last = h[h.length - 1];
  if (!last || last.role !== 'user' || last.content !== text) h.push({ role: 'user', content: text });
  return h;
}

export async function GET(request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  if (mode === 'subscribe') {
    const ok = url.searchParams.get('hub.verify_token') === process.env.IG_VERIFY_TOKEN;
    log('verify', { ok });
    return ok
      ? new Response(url.searchParams.get('hub.challenge'), { status: 200 })
      : new Response('Forbidden', { status: 403 });
  }
  // Holat tekshiruvi: maxfiy qiymatlarni ko'rsatmaydi, faqat bor-yo'qligini.
  return Response.json({
    ok: true,
    verifyToken: Boolean(process.env.IG_VERIFY_TOKEN),
    appSecret: Boolean(process.env.IG_APP_SECRET),
    accessToken: Boolean(process.env.IG_ACCESS_TOKEN),
    openai: Boolean(process.env.OPENAI_API_KEY),
    groq: Boolean(process.env.GROQ_API_KEY),
  });
}

export async function POST(request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'))) {
    log('bad_signature');
    return new Response('Bad signature', { status: 401 });
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  const entries = Array.isArray(body) ? body.flatMap((b) => b.entry || []) : body.entry || [];
  for (const entry of entries) {
    const igId = entry.id;
    try {
      for (const ch of entry.changes || []) if (ch.field === 'comments') await handleComment(igId, ch.value);
      if (entry.field === 'comments') await handleComment(igId, entry.value);
      for (const m of entry.messaging || []) await handleMessage(igId, m);
    } catch (e) {
      log('handler_error', { message: e.message });
    }
  }
  // Meta 200 olmasa qayta-qayta yuboradi, shuning uchun har doim 200 qaytaramiz.
  return new Response('EVENT_RECEIVED', { status: 200 });
}
