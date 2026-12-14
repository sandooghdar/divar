/**
 * رلهٔ ایتا برای دیوار شهر — Cloudflare Worker
 * با هر push به main، GitHub Actions این فایل را با Wrangler منتشر می‌کند.
 * توکن ایتایار فقط روی سرور Worker می‌ماند و هرگز به مرورگر نمی‌رسد.
 * مقصد پیام: کانال و/یا گروه، بر اساس متغیرهای EITAA_CHAT_ID و EITAA_GROUP_ID.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, description: 'POST only' }), { status: 405, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    const url = new URL(request.url);
    if (url.pathname !== '/send') {
      return new Response(JSON.stringify({ ok: false, description: 'Not found' }), { status: 404, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    // اجازهٔ فراخوانی فقط به صفحه‌های سایت خودت
    const origin = request.headers.get('Origin') || '';
    if (origin && !/sandooghdar\.github\.io$/.test(new URL(origin).hostname)) {
      return new Response(JSON.stringify({ ok: false, description: 'origin not allowed' }), { status: 403, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    let body;
    try { body = await request.json(); } catch (e) {
      return new Response(JSON.stringify({ ok: false, description: 'bad json' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    const text = String(body.text || '').slice(0, 4000);
    const chatId = body.chat_id || env.EITAA_CHAT_ID;
    if (!text || !chatId || !env.EITAA_TOKEN) {
      return new Response(JSON.stringify({ ok: false, description: 'text, chat_id and EITAA_TOKEN are required' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    // توکن در مسیر بدون کدگذاری % می‌رود؛ encodeURIComponent کدون توکن را خراب می‌کند
    const api = 'https://eitaayar.ir/api/' + env.EITAA_TOKEN + '/sendMessage';
    const r = await fetch(api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const d = await r.text();

    return new Response(d, { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  },
};
