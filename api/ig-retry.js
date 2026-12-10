// Instagram limiti tugaganda javobsiz qolganlarga qayta yuborish.
// GitHub Actions har 15 daqiqada chaqiradi (.github/workflows/ig-retry.yml).
//
// 1) Izohlar: oxirgi postlardagi izohlar ichidan bizning oxirgi javobimiz "Navbat ko'p..." yoki
//    "Sizga DM yoza olmadik..." bo'lganlariga DM'ni qayta yuboradi. Yetib borsa, izoh ostiga
//    "DM'ga yubordim" yoziladi va izoh qayta tekshirilmaydi.
// 2) Direct: oxirgi suhbatlarda odamning eng oxirgi xabari kalit so'z bo'lsa va biz javob bermagan
//    bo'lsak, linkni yuboradi (Instagram faqat 24 soat ichida javob berishga ruxsat beradi).
//
// Kirish: GitHub OIDC tokeni (maxfiy kalit kerak emas) yoki ?key=<IG_VERIFY_TOKEN>.
// Limit yana tugasa, darhol to'xtaydi va keyingi safar davom etadi.

import crypto from 'node:crypto';
import { log, igPost, igGet, sendMessage, sendGate, deliver, isRateLimited } from './_lib/ig.js';
import { matchRule, pick, isReadyWord, defaultGatedRule, RULES, QUEUED_REPLY } from './_lib/rules.js';

export const maxDuration = 60;

const DAY = 24 * 60 * 60 * 1000;
const REPO = 'ChotkiBola/portfolio';
const AUD = 'ig-retry';

const b64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// GitHub Actions'ning OIDC tokenini tekshiradi: faqat shu repodagi workflow chaqira oladi.
async function fromGithub(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const head = JSON.parse(b64url(parts[0]));
    const body = JSON.parse(b64url(parts[1]));
    if (head.alg !== 'RS256') return false;
    const jwks = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', {
      signal: AbortSignal.timeout(8000),
    }).then((r) => r.json());
    const jwk = (jwks.keys || []).find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, b64url(parts[2]));
    const now = Date.now() / 1000;
    return (
      ok &&
      body.iss === 'https://token.actions.githubusercontent.com' &&
      (body.aud === AUD || (Array.isArray(body.aud) && body.aud.includes(AUD))) &&
      body.repository === REPO &&
      body.exp > now &&
      (body.nbf || 0) <= now + 60
    );
  } catch {
    return false;
  }
}

// Bizning javobimiz "hali DM ketmadi" degan matnmi?
const PENDING = new Set([QUEUED_REPLY, ...RULES.flatMap((r) => [r.queuedReply, r.dmFailedReply]).filter(Boolean)]);

export async function GET(request) {
  const url = new URL(request.url);
  const key = (process.env.IG_VERIFY_TOKEN || '').trim();
  const byKey = key && (url.searchParams.get('key') || '').trim() === key;
  if (!byKey && !(await fromGithub(request))) return new Response('Forbidden', { status: 403 });

  const started = Date.now();
  const igId = process.env.IG_USER_ID || '17841439662462785';
  const me = (process.env.IG_USERNAME || 'vaybbloger').toLowerCase();
  const posts = Math.min(Number(url.searchParams.get('posts')) || 3, 10);
  const max = Math.min(Number(url.searchParams.get('max')) || 25, 60);
  const out = { comments: [], dms: [], limited: false };
  let sent = 0;
  const timeUp = () => Date.now() - started > 50000;
  const isMine = (x) => x?.from?.id === igId || (x?.username || x?.from?.username || '').toLowerCase() === me;

  // ---- 1. izohlar ----
  const media = await igGet(`/${igId}/media?fields=id,timestamp&limit=${posts}`);
  if (!media.ok) {
    out.limited = isRateLimited(media);
    out.error = media.json?.error?.message;
  } else {
    for (const m of media.json.data || []) {
      if (out.limited || sent >= max || timeUp()) break;
      if (Date.now() - new Date(m.timestamp).getTime() > 7 * DAY) continue;
      let next = `/${m.id}/comments?fields=id,text,timestamp,username,from{id,username},replies{text,timestamp,username,from{id}}&limit=50`;
      for (let page = 0; next && page < 4 && !out.limited && sent < max && !timeUp(); page++) {
        const r = next.startsWith('http') ? await raw(next) : await igGet(next);
        if (!r.ok) {
          out.limited = isRateLimited(r);
          out.comments.push({ post: m.id, error: r.json?.error?.message });
          break;
        }
        next = r.json.paging?.next || null;
        for (const c of r.json.data || []) {
          if (out.limited || sent >= max || timeUp()) break;
          if (isMine(c)) continue;
          const rule = matchRule(c.text);
          if (!rule) continue;
          if (Date.now() - new Date(c.timestamp).getTime() > 7 * DAY) continue;
          const mine = (c.replies?.data || []).filter(isMine).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
          const last = mine[mine.length - 1];
          if (!last || !PENDING.has(last.text)) continue;
          const user = c.from?.username || c.username;
          const dm = rule.followersOnly
            ? await sendGate(igId, { comment_id: c.id }, { ...rule, gateText: rule.commentText })
            : await sendMessage(igId, { comment_id: c.id }, rule.dm);
          sent++;
          if (dm.ok) {
            await igPost(`/${c.id}/replies`, { message: pick(rule.publicReplies) });
            out.comments.push({ user, ok: true });
          } else if (isRateLimited(dm)) {
            out.limited = true;
            out.comments.push({ user, ok: false, limited: true });
          } else {
            // Boshqa sabab (yopiq akkaunt va h.k.): qayta urinmaymiz, o'zi DM'ga yozishini so'raymiz.
            await igPost(`/${c.id}/replies`, { message: rule.lateReply || "DM'ga yozing, linkni yuboraman 📩" });
            out.comments.push({ user, ok: false, error: dm.json?.error?.message });
          }
        }
      }
    }
  }

  // ---- 2. Direct ----
  if (!out.limited && sent < max && !timeUp()) {
    const conv = await igGet(
      `/${igId}/conversations?platform=instagram&fields=updated_time,messages.limit(2){message,from,created_time}&limit=40`
    );
    if (!conv.ok) {
      out.limited = isRateLimited(conv);
      out.dmError = conv.json?.error?.message;
    } else {
      for (const cv of conv.json.data || []) {
        if (out.limited || sent >= max || timeUp()) break;
        const msg = cv.messages?.data?.[0];
        if (!msg || !msg.from?.id || msg.from.id === igId) continue; // oxirgi xabar bizniki: javob berilgan
        if (Date.now() - new Date(msg.created_time).getTime() > DAY) continue; // 24 soatdan eski: yozib bo'lmaydi
        const text = msg.message || '';
        const rule = matchRule(text) || (isReadyWord(text) ? defaultGatedRule() : null);
        if (!rule) continue;
        const r = await deliver(igId, msg.from.id, rule);
        sent++;
        if (!r.ok && isRateLimited(r)) out.limited = true;
        out.dms.push({ user: msg.from.username, ok: r.ok, error: r.ok ? undefined : r.json?.error?.message });
      }
    }
  }

  log('retry', { sent, limited: out.limited, comments: out.comments.length, dms: out.dms.length });
  return Response.json({ ok: true, sent, ...out });
}

async function raw(u) {
  const res = await fetch(u, {
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${process.env.IG_ACCESS_TOKEN}` },
  }).catch(() => null);
  if (!res) return { ok: false, json: {} };
  return { ok: res.ok, json: await res.json().catch(() => ({})) };
}
