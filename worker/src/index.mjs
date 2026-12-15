/* دیوار شهر — Worker کامل با ذخیره‌سازی D1 و KV
   - D1: آگهی‌ها (جدول ads) و عکس آگهی‌ها (جدول images)
   - KV: تنظیمات سایت و نشست‌های ورود مدیر
   - بدون وابستگی به JSONBin؛ فرانت با همان مسیرها کار می‌کند. */

const EITAA_API = 'https://eitaayar.ir/api';
const MAX_BODY_BYTES = 700_000;          // سقف بدنهٔ JSON (بایت)
const MAX_IMAGE_BYTES = 450_000;         // سقف عکس پس از فشرده‌سازی سمت کاربر
const EITAA_TIMEOUT_MS = 60_000;
const IMAGE_DOWNLOAD_TIMEOUT_MS = 15_000;
const SESSION_TTL = 60 * 60 * 12;        // ۱۲ ساعت
const LISTING_TYPES = new Set(['sale', 'give', 'loan', 'exchange', 'need']);
const STATUSES = new Set(['pending', 'approved', 'rejected']);
const CATEGORIES = new Set(['vehicles', 'estate', 'digital', 'business', 'jobs', 'needs', 'barter', 'other']);

const DEFAULT_SETTINGS = {
  siteTitle: 'دیوار شهر',
  welcomeMessage: 'به دیوار شهر خوش آمدید',
  welcome: '',
  eitaaLink: '',
  eitaaUrl: '',
  notice: '',
  relayUrl: '',
  eitaaToken: '',
  eitaaChat: '',
  eitaaChatId: '',
  eitaaGroup: '',
  eitaaGroupId: '',
  eitaaToChannel: false,
  eitaaToGroup: false,
  autoPost: false,
  imgbbKey: ''
};

const PUBLIC_SETTINGS = ['siteTitle', 'welcomeMessage', 'welcome', 'eitaaLink', 'eitaaUrl', 'notice'];

/* کلیدهای تنظیمات با دو نام (قدیمی پنل و جدید) پشتیبانی می‌شوند */
function chatIdOf(settings) {
  return String(settings.eitaaChatId || settings.eitaaChat || '').trim();
}
function groupIdOf(settings) {
  return String(settings.eitaaGroupId || settings.eitaaGroup || '').trim();
}
function toChannelOf(settings) {
  return settings.eitaaToChannel !== undefined ? !!settings.eitaaToChannel : !!chatIdOf(settings);
}
function toGroupOf(settings) {
  return settings.eitaaToGroup !== undefined ? !!settings.eitaaToGroup : !!groupIdOf(settings);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}

async function withTimeout(operation, timeoutMs, message) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await operation(controller.signal);
  } catch (error) {
    if (error && error.name === 'AbortError') throw new HttpError(504, message);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function responseJsonOrNull(response, signal) {
  try {
    return await response.json();
  } catch (error) {
    if (signal.aborted || (error && error.name === 'AbortError')) throw error;
    return null;
  }
}

/* محدودکنندهٔ نرخ ساده روی KV: هر کلید در هر بازهٔ زمانی حداکثر max بار.
   جلوی پیمایش رمز مدیریت و پُرکردن D1 با درخواست‌های بی‌رویه را می‌گیرد. */
async function rateLimit(env, key, max, windowSec) {
  if (!env.KV) return true;
  const bucket = Math.floor(Date.now() / 1000 / windowSec);
  const k = 'rl:' + key + ':' + bucket;
  const cur = parseInt((await env.KV.get(k)) || '0', 10);
  if (cur >= max) return false;
  await env.KV.put(k, String(cur + 1), { expirationTtl: windowSec + 60 });
  return true;
}
function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function withCors(response, request, env) {
  const origin = request.headers.get('Origin');
  const allowed = allowedOrigins(env);
  const headers = new Headers(response.headers);
  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(response.body, { status: response.status, headers });
}

function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(String(left));
  const b = new TextEncoder().encode(String(right));
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a[index] || 0) ^ (b[index] || 0);
  }
  return mismatch === 0;
}

async function readJson(request) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) throw new HttpError(413, 'درخواست بیش از اندازه بزرگ است.');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new HttpError(413, 'درخواست بیش از اندازه بزرگ است.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'بدنهٔ درخواست JSON معتبر نیست.');
  }
}

/* ---------- D1 ---------- */

/* هر دستور جداگانه با prepare اجرا می‌شود؛ exec در D1 متن را خط‌به‌خط
   می‌شکند و دستور چندخطی را ناقص می‌فرستد (خطای incomplete input). */
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ads (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  cat TEXT NOT NULL DEFAULT 'other',
  created INTEGER NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_ads_status ON ads (status, created DESC)`,
  `CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  created INTEGER NOT NULL
)`
];

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new HttpError(500, 'دیتابیس D1 به Worker متصل نیست.');
  const stmts = SCHEMA_STATEMENTS.map((sql) => env.DB.prepare(sql));
  if (typeof env.DB.batch === 'function') {
    await env.DB.batch(stmts);
  } else {
    for (const s of stmts) await s.run();
  }
  schemaReady = true;
}

function rowToAd(row) {
  let data = {};
  try { data = JSON.parse(row.data); } catch { data = {}; }
  return { ...data, id: row.id, status: row.status, views: row.views, created: row.created };
}

async function listAds(env, status) {
  await ensureSchema(env);
  let sql = 'SELECT id, status, created, views, data FROM ads';
  const params = [];
  if (status && status !== 'all') {
    sql += ' WHERE status = ?';
    params.push(status);
  }
  sql += ' ORDER BY created DESC LIMIT 500';
  const { results } = await env.DB.prepare(sql).bind(...params).all();
  return (results || []).map(rowToAd);
}

async function getAd(env, id) {
  await ensureSchema(env);
  const row = await env.DB.prepare('SELECT id, status, created, views, data FROM ads WHERE id = ?').bind(id).first();
  return row ? rowToAd(row) : null;
}

async function putAd(env, ad) {
  await ensureSchema(env);
  const { id, status, views, created, ...rest } = ad;
  await env.DB.prepare(
    `INSERT INTO ads (id, status, cat, created, views, data) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, views = excluded.views, data = excluded.data`
  ).bind(id, status, String(ad.cat || 'other'), created || Date.now(), views || 0, JSON.stringify(rest)).run();
}

async function deleteAd(env, id) {
  await ensureSchema(env);
  const ad = await getAd(env, id);
  await env.DB.prepare('DELETE FROM ads WHERE id = ?').bind(id).run();
  if (ad && ad.imageId) {
    await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(ad.imageId).run();
  }
}

/* ---------- اعتبارسنجی آگهی ---------- */

function toEnDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function normalizePhone(value) {
  return toEnDigits(value).trim().replace(/[\s()-]/g, '');
}

function normalizeText(value) {
  return String(value || '').toLocaleLowerCase('fa')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsPreciseAddress(value) {
  return /(?:خیابان|کوچه|بلوار|پلاک|واحد|طبقه|بن\s?بست|کد\s?پستی)|-?\d{1,2}\.\d{4,}\s*[,،]\s*-?\d{1,3}\.\d{4,}/i.test(value);
}

function priceToNumber(price) {
  const digits = toEnDigits(price).replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Number(digits);
}

function validateAd(value, allowStatus = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'اطلاعات آگهی معتبر نیست.');
  }
  const title = String(value.title || '').trim();
  const cat = String(value.cat || 'other');
  const price = String(value.price || '').trim();
  const phone = normalizePhone(value.phone);
  const desc = String(value.desc || '').trim();
  const type = String(value.type || 'sale');
  const location = String(value.location || '').trim();
  const imageId = String(value.imageId || '').trim();
  const image = String(value.image || '').trim();
  if (!title || title.length > 80 || !CATEGORIES.has(cat) ||
      price.length > 60 || desc.length > 1500 || location.length > 40 ||
      !LISTING_TYPES.has(type) ||
      containsPreciseAddress(`${title} ${location} ${desc}`) ||
      (phone && !/^(?:\+98|0098|0)?9\d{9}$/.test(phone)) ||
      (image && !image.startsWith('data:image/') && !/^https:\/\//.test(image)) ||
      image.length > MAX_IMAGE_BYTES + 100_000) {
    throw new HttpError(400, 'عنوان، دسته‌بندی، شماره یا متن آگهی معتبر نیست؛ نشانی دقیق پستی وارد نکن.');
  }
  if (imageId && !/^[A-Za-z0-9_-]{1,64}$/.test(imageId)) {
    throw new HttpError(400, 'شناسهٔ عکس معتبر نیست.');
  }
  const status = allowStatus ? String(value.status || 'pending') : 'pending';
  if (!STATUSES.has(status)) throw new HttpError(400, 'وضعیت آگهی معتبر نیست.');
  return {
    id: String(value.id || crypto.randomUUID()),
    title, cat, price, phone, desc, type, location,
    image: image || undefined,
    imageId: imageId || undefined,
    status,
    views: Number.isFinite(Number(value.views)) ? Number(value.views) : 0,
    created: Number.isFinite(Number(value.created)) ? Number(value.created) : Date.now()
  };
}

function reviewFlagsFor(ad, existing) {
  const flags = new Set();
  const words = new Set(normalizeText(ad.title).split(' ').filter((w) => w.length > 1));
  for (const other of existing) {
    if (flags.has('possible_duplicate') || other.id === ad.id || other.cat !== ad.cat) continue;
    const otherWords = new Set(normalizeText(other.title).split(' ').filter((w) => w.length > 1));
    const shared = [...words].filter((w) => otherWords.has(w)).length;
    if (words.size && shared / Math.max(words.size, otherWords.size) >= 0.8) {
      flags.add('possible_duplicate');
    }
  }
  const combined = normalizeText(`${ad.title} ${ad.desc}`);
  if (/(رمز پویا|کد تایید|کد تأیید|رمز عبور|اطلاعات کارت|بیعانه|واریز قبل از|پرداخت قبل از|لینک پرداخت|ارسال کد)/.test(combined)) {
    flags.add('suspicious_text');
  }
  if (ad.type === 'sale') {
    const price = priceToNumber(ad.price);
    if (price > 0) {
      const prices = existing
        .filter((o) => o.id !== ad.id && o.cat === ad.cat && o.type !== 'give' && o.status === 'approved')
        .map((o) => priceToNumber(o.price))
        .filter((p) => p > 0)
        .sort((a, b) => a - b);
      if (prices.length >= 4) {
        const mid = Math.floor(prices.length / 2);
        const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
        if (price < median * 0.2 || price > median * 5) flags.add('unusual_price');
      }
    }
  }
  return [...flags];
}

/* ---------- عکس ---------- */

function parseDataUrl(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) throw new HttpError(400, 'عکس باید Data URL معتبر با قالب image باشد.');
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const bytes = atob(match[2]);
  const array = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) array[i] = bytes.charCodeAt(i);
  if (array.byteLength > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'حجم عکس بیش از حد مجاز است؛ عکس‌ها پیش از ارسال فشرده می‌شوند.');
  }
  return { mime, bytes: array };
}

async function storeImage(env, dataUrl) {
  await ensureSchema(env);
  const { mime, bytes } = parseDataUrl(dataUrl);
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  await env.DB.prepare('INSERT INTO images (id, mime, bytes, created) VALUES (?, ?, ?, ?)')
    .bind(id, mime, bytes, Date.now()).run();
  return id;
}

/* ---------- KV: تنظیمات و نشست‌ها ---------- */

async function getSettings(env) {
  if (!env.KV) return { ...DEFAULT_SETTINGS };
  const raw = await env.KV.get('settings');
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function putSettings(env, value) {
  if (!env.KV) throw new HttpError(500, 'فضای KV به Worker متصل نیست.');
  await env.KV.put('settings', JSON.stringify(value));
}

async function createSession(env) {
  if (!env.KV) throw new HttpError(500, 'فضای KV به Worker متصل نیست.');
  const token = crypto.randomUUID().replace(/-/g, '');
  await env.KV.put('sess:' + token, '1', { expirationTtl: SESSION_TTL });
  return token;
}

async function requireAdmin(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token || !env.KV) throw new HttpError(401, 'ورود مدیر لازم است.');
  const valid = await env.KV.get('sess:' + token);
  if (!valid) throw new HttpError(401, 'نشست منقضی شده؛ دوباره وارد شو.');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/* رمز مدیریت: ابتدا ADMIN_PASSWORD محیط، سپس passHash ذخیره‌شده در تنظیمات
   (تغییر رمز از پنل)، و اگر هیچ‌کدام نباشد رمز پیش‌فرض اولیه */
const DEFAULT_ADMIN_PASSWORD = 'divar1405';
async function checkPassword(supplied, env) {
  const expected = env.ADMIN_PASSWORD;
  if (typeof expected === 'string' && expected.length >= 8) {
    return constantTimeEqual(supplied, expected);
  }
  let hash = null;
  try {
    hash = (await getSettings(env)).passHash;
  } catch (e) { /* KV در دسترس نیست */ }
  if (typeof hash === 'string' && hash.length === 64) {
    return constantTimeEqual(await sha256Hex(supplied), hash);
  }
  return constantTimeEqual(supplied, DEFAULT_ADMIN_PASSWORD);
}

/* ---------- ایتا ---------- */

/* عکس آگهی را برای آپلود مستقیم آماده می‌کند: از D1 یا از آدرس اینترنتی.
   ایتایار در sendFile خودِ فایل را در پارامتر file می‌خواهد؛ آدرس می‌گیرد
   ولی سرور ایتا (داخل ایران) به workers.dev دسترسی ندارد و عکس را جا می‌اندازد. */
async function adImageOf(env, ad) {
  if (ad.imageId) {
    const row = await env.DB.prepare('SELECT mime, bytes FROM images WHERE id = ?').bind(ad.imageId).first();
    if (row && row.bytes) {
      const mime = row.mime || 'image/jpeg';
      const ext = (String(mime).split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      return { bytes: row.bytes, mime, name: 'photo.' + ext };
    }
    throw new HttpError(404, 'عکس این آگهی در سرور پیدا نشد؛ آگهی را دوباره ذخیره و تلاش کن.');
  }
  if (ad.image && /^https:\/\//.test(ad.image)) {
    const { response, bytes } = await withTimeout(async (signal) => {
      const response = await fetch(ad.image, { signal });
      if (!response.ok) throw new HttpError(502, 'دریافت عکس آگهی ناموفق بود (HTTP ' + response.status + ')؛ ارسال انجام نشد.');
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_IMAGE_BYTES) throw new HttpError(413, 'حجم عکس آگهی بیش از حد مجاز است؛ ارسال انجام نشد.');
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_IMAGE_BYTES) throw new HttpError(413, 'حجم عکس آگهی بیش از حد مجاز است؛ ارسال انجام نشد.');
      return { response, bytes };
    }, IMAGE_DOWNLOAD_TIMEOUT_MS, 'دریافت عکس آگهی بیش از ۱۵ ثانیه طول کشید؛ ارسال انجام نشد.');
    const mime = response.headers.get('content-type') || 'image/jpeg';
    const ext = (String(mime).split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    return { bytes, mime, name: 'photo.' + ext };
  }
  return null;
}

async function eitaaSend(env, settings, chatId, text, image) {
  const token = settings.eitaaToken || env.EITAA_BOT_TOKEN;
  if (!token) throw new HttpError(400, 'توکن ایتایار تنظیم نشده است.');
  if (!chatId) throw new HttpError(400, 'شناسهٔ کانال یا گروه تنظیم نشده است.');
  const base = EITAA_API + '/' + token;
  if (image) {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', text);
    form.append('file', new File([image.bytes], image.name, { type: image.mime }));
    const { res, data } = await withTimeout(async (signal) => {
      const res = await fetch(base + '/sendFile', { method: 'POST', body: form, signal });
      return { res, data: await responseJsonOrNull(res, signal) };
    }, EITAA_TIMEOUT_MS, 'پاسخ ایتا پس از ۶۰ ثانیه دریافت نشد؛ وضعیت ارسال نامشخص است. پیش از تلاش دوباره، مقصد را بررسی کن.');
    if (!res.ok) {
      throw new HttpError(502, 'ارسال عکس به ایتا ناموفق بود (HTTP ' + res.status + '): ' + eitaaFailMessage(data));
    }
    if (!data || data.ok !== true) {
      throw new HttpError(502, 'ارسال عکس به ایتا ناموفق بود: ' + eitaaFailMessage(data));
    }
    return data;
  }
  const { res, data } = await withTimeout(async (signal) => {
    const res = await fetch(base + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal
    });
    return { res, data: await responseJsonOrNull(res, signal) };
  }, EITAA_TIMEOUT_MS, 'پاسخ ایتا پس از ۶۰ ثانیه دریافت نشد؛ وضعیت ارسال نامشخص است. پیش از تلاش دوباره، مقصد را بررسی کن.');
  if (!res.ok) {
    throw new HttpError(502, 'ارسال پیام به ایتا ناموفق بود (HTTP ' + res.status + '): ' + eitaaFailMessage(data));
  }
  if (!data || data.ok !== true) {
    throw new HttpError(502, eitaaFailMessage(data));
  }
  return data;
}

/* پیام خطای خوانا بر اساس پاسخ ایتایار؛ 401 یعنی توکن نامعتبر است */
function eitaaFailMessage(data) {
  const code = data && data.error_code;
  const desc = String((data && (data.description || data.error)) || '');
  if (code === 401 || /unauthorized/i.test(desc)) {
    return 'توکن ایتایار نامعتبر است (خطای 401). توکن باید «API Token» از سایت eitaayar.ir باشد؛ آن را بدون فاصلهٔ اضافه در متغیر EITAA_BOT_TOKEN ورکر بگذار و اگر در تنظیمات پنل توکن ذخیره شده، خالی‌اش کن.';
  }
  if (/chat not found/i.test(desc)) {
    return 'ایتا این شناسه را پیدا نکرد (chat not found). شناسهٔ کانال/گروه را با فرمت درست (@نام کانال یا شناسهٔ عددی گروه) در تنظیمات ذخیره کن.';
  }
  return 'ارسال پیام به ایتا ناموفق بود: ' + JSON.stringify(data || {});
}

function adText(a) {
  const typeLabel = { sale: 'فروش', give: 'رایگان', loan: 'امانت', exchange: 'معاوضه', need: 'نیاز' }[a.type] || '';
  const catLabel = { vehicles: 'خودرو', estate: 'املاک', digital: 'کالای دیجیتال', business: 'کسب‌وکار', jobs: 'استخدام', needs: 'نیازمندها', barter: 'معاوضه', other: 'متفرقه' }[a.cat] || a.cat;
  const lines = [
    '📢 ' + a.title,
    '🗂 ' + catLabel,
    typeLabel ? '🏷 ' + typeLabel + (a.price ? ' — ' + a.price : '') : (a.price ? '💰 ' + a.price : ''),
    a.location ? '📍 ' + a.location : '',
    '',
    a.desc || '',
    '',
    '☎️ ' + (a.phone || '—')
  ];
  return lines.filter((line) => line !== undefined).join('\n');
}

/* ---------- مسیرها ---------- */

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  try {
    /* ----- عمومی ----- */
    if (path === '/api/health' && method === 'GET') {
      /* عیب‌یابی: وضعیت واقعی بایندهای D1 و KV را می‌سنجد */
      const out = { ok: true, time: Date.now(), db: 'unknown', kv: 'unknown' };
      try {
        if (!env.DB) throw new Error('دیتابیس D1 به Worker متصل نیست.');
        await ensureSchema(env);
        out.db = 'ok';
      } catch (e) {
        out.db = 'error';
        out.dbError = String((e && e.message) || e);
      }
      try {
        if (!env.KV) throw new Error('فضای KV به Worker متصل نیست.');
        await env.KV.get('health-probe');
        out.kv = 'ok';
      } catch (e) {
        out.kv = 'error';
        out.kvError = String((e && e.message) || e);
      }
      return json(out);
    }

    if (path === '/api/ads' && method === 'GET') {
      const status = url.searchParams.get('status') || 'approved';
      const ads = await listAds(env, status);
      return json({ ads });
    }

    if (path === '/api/ads' && method === 'POST') {
      /* جلوی پُرشدن D1 با ثبت بی‌رویه: حداکثر ۲۰ ثبت در ساعت برای هر IP */
      if (!(await rateLimit(env, 'sub:' + clientIp(request), 20, 3600))) {
        throw new HttpError(429, 'تعداد ثبت آگهی زیاد است؛ یک ساعت دیگر دوباره امتحان کن.');
      }
      const body = await readJson(request);
      const existing = await listAds(env, 'all');
      const ad = validateAd(body, false);
      ad.reviewFlags = reviewFlagsFor(ad, existing);
      await putAd(env, ad);
      return json({ ad }, 201);
    }

    const adMatch = path.match(/^\/api\/ads\/([A-Za-z0-9_-]+)$/);
    if (adMatch && method === 'GET') {
      const ad = await getAd(env, adMatch[1]);
      if (!ad) throw new HttpError(404, 'آگهی پیدا نشد.');
      return json({ ad });
    }

    const viewMatch = path.match(/^\/api\/ads\/([A-Za-z0-9_-]+)\/view$/);
    if (viewMatch && method === 'POST') {
      const ad = await getAd(env, viewMatch[1]);
      if (!ad) throw new HttpError(404, 'آگهی پیدا نشد.');
      ad.views = (ad.views || 0) + 1;
      await putAd(env, ad);
      return json({ views: ad.views });
    }

    const imageMatch = path.match(/^\/api\/images\/([A-Za-z0-9_-]+)$/);
    if (imageMatch && method === 'GET') {
      await ensureSchema(env);
      const row = await env.DB.prepare('SELECT mime, bytes FROM images WHERE id = ?').bind(imageMatch[1]).first();
      if (!row) throw new HttpError(404, 'عکس پیدا نشد.');
      const bytes = row.bytes instanceof Uint8Array ? row.bytes : new Uint8Array(row.bytes);
      return new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), {
        headers: {
          'Content-Type': row.mime,
          'Cache-Control': 'public, max-age=31536000, immutable'
        }
      });
    }

    if (path === '/api/upload' && method === 'POST') {
      /* حداکثر ۳۰ آپلود عکس در ساعت برای هر IP */
      if (!(await rateLimit(env, 'up:' + clientIp(request), 30, 3600))) {
        throw new HttpError(429, 'تعداد آپلود زیاد است؛ کمی بعد دوباره امتحان کن.');
      }
      const body = await readJson(request);
      const id = await storeImage(env, body.data);
      return json({ id }, 201);
    }

    if (path === '/api/settings' && method === 'GET') {
      const settings = await getSettings(env);
      const pub = {};
      for (const key of PUBLIC_SETTINGS) pub[key] = settings[key];
      return json({ settings: pub });
    }

    /* ----- مدیر ----- */
    if (path === '/api/admin/auth' && method === 'POST') {
      /* جلوی پیمایش رمز: حداکثر ۱۰ تلاش در هر ۱۰ دقیقه برای هر IP */
      if (!(await rateLimit(env, 'auth:' + clientIp(request), 10, 600))) {
        throw new HttpError(429, 'تلاش‌های زیاد؛ ده دقیقهٔ دیگر دوباره امتحان کن.');
      }
      const body = await readJson(request);
      if (!(await checkPassword(String(body.password || ''), env))) {
        throw new HttpError(401, 'رمز مدیریت درست نیست.');
      }
      const token = await createSession(env);
      return json({ token });
    }

    if (path.startsWith('/api/admin/')) {
      await requireAdmin(request, env);

      /* تغییر رمز مدیریت از پنل (هش در تنظیمات KV ذخیره می‌شود).
         داخل گیت نشست مدیر است: تغییر رمز نباید فقط با دانستن رمز فعلی و
         بدون ورود، از بیرون قابل انجام باشد. */
      if (path === '/api/admin/password' && method === 'POST') {
        const body = await readJson(request);
        if (!(await checkPassword(String(body.oldPassword || ''), env))) {
          throw new HttpError(401, 'رمز فعلی درست نیست.');
        }
        const next = String(body.newPassword || '');
        if (next.length < 8) throw new HttpError(400, 'رمز جدید حداقل ۸ کاراکتر باشد.');
        const settings = await getSettings(env);
        settings.passHash = await sha256Hex(next);
        await putSettings(env, settings);
        return json({ ok: true });
      }

      if (path === '/api/admin/ads' && method === 'GET') {
        const status = url.searchParams.get('status') || 'all';
        const ads = await listAds(env, status);
        return json({ ads });
      }

      /* همگام‌سازی کامل فهرست آگهی‌ها از پنل (مدیریت آفلاین/قدیمی) */
      if (path === '/api/admin/ads' && method === 'PUT') {
        const body = await readJson(request);
        if (!body || !Array.isArray(body.ads)) throw new HttpError(400, 'فهرست آگهی‌ها معتبر نیست.');
        const existing = await listAds(env, 'all');
        const keep = new Set();
        for (const raw of body.ads) {
          const ad = validateAd({ ...raw, status: raw.status || 'pending' }, true);
          if (!ad.reviewFlags) ad.reviewFlags = reviewFlagsFor(ad, existing);
          await putAd(env, ad);
          keep.add(ad.id);
        }
        for (const old of existing) {
          if (!keep.has(old.id)) await deleteAd(env, old.id);
        }
        return json({ ok: true, count: keep.size });
      }

      const adminAdMatch = path.match(/^\/api\/admin\/ads\/([A-Za-z0-9_-]+)$/);
      if (adminAdMatch && method === 'PATCH') {
        const body = await readJson(request);
        const ad = await getAd(env, adminAdMatch[1]);
        if (!ad) throw new HttpError(404, 'آگهی پیدا نشد.');
        const merged = validateAd({ ...ad, ...body, id: ad.id, created: ad.created }, true);
        merged.views = ad.views;
        await putAd(env, merged);
        return json({ ad: merged });
      }
      if (adminAdMatch && method === 'DELETE') {
        await deleteAd(env, adminAdMatch[1]);
        return json({ ok: true });
      }

      if (path === '/api/admin/settings' && method === 'GET') {
        return json({ settings: await getSettings(env) });
      }
      if (path === '/api/admin/settings' && method === 'PUT') {
        const body = await readJson(request);
        if (!body || typeof body !== 'object') throw new HttpError(400, 'تنظیمات معتبر نیست.');
        const merged = { ...(await getSettings(env)), ...body };
        await putSettings(env, merged);
        return json({ settings: merged });
      }

      if (path === '/api/admin/publish' && method === 'POST') {
        const body = await readJson(request);
        const ad = await getAd(env, String(body.id || ''));
        if (!ad) throw new HttpError(404, 'آگهی پیدا نشد.');
        const settings = await getSettings(env);
        const text = adText(ad);
        const results = {};
        const targets = String(body.target || 'both');
        const image = await adImageOf(env, ad);
        const sends = [];
        if ((targets === 'channel' || targets === 'both') && toChannelOf(settings) && chatIdOf(settings)) {
          sends.push(eitaaSend(env, settings, chatIdOf(settings), text, image).then((r) => { results.channel = r; }));
        }
        if ((targets === 'group' || targets === 'both') && toGroupOf(settings) && groupIdOf(settings)) {
          sends.push(eitaaSend(env, settings, groupIdOf(settings), text, image).then((r) => { results.group = r; }));
        }
        if (!sends.length) {
          throw new HttpError(400, 'مقصدی برای انتشار تنظیم نشده است؛ شناسهٔ کانال/گروه را در تنظیمات ذخیره و تیک انتشار را بزن.');
        }
        await Promise.all(sends);
        return json({ ok: true, results });
      }

      if (path === '/api/admin/test-eitaa' && method === 'POST') {
        const body = await readJson(request);
        const settings = await getSettings(env);
        const token = settings.eitaaToken || env.EITAA_BOT_TOKEN;
        if (!token) throw new HttpError(400, 'توکن ایتایار تنظیم نشده است (متغیر EITAA_BOT_TOKEN ورکر).');
        const target = String(body.target || 'channel');
        const base = EITAA_API + '/' + token;
        /* getMe: فقط اعتبارسنجی توکن؛ پاسخ خام سرور برگردانده می‌شود */
        if (target === 'getMe') {
          const { data } = await withTimeout(async (signal) => {
            const res = await fetch(base + '/getMe', { signal });
            return { res, data: await responseJsonOrNull(res, signal) };
          }, EITAA_TIMEOUT_MS, 'دریافت پاسخ ایتا پس از ۶۰ ثانیه ناموفق شد.');
          return json({ ok: !!(data && data.ok === true), tokenSource: settings.eitaaToken ? 'settings' : 'env', data });
        }
        /* شناسهٔ مقصد بر اساس دکمهٔ آزمایش انتخاب می‌شود */
        let chatId = '';
        if (target === 'channel') chatId = chatIdOf(settings);
        else if (target === 'group') chatId = groupIdOf(settings);
        else if (target === 'groupNeg') {
          chatId = groupIdOf(settings);
          if (chatId && !chatId.startsWith('-')) chatId = '-' + chatId;
        } else if (target === 'noAt') chatId = chatIdOf(settings).replace(/^@/, '');
        else if (target === 'withAt') {
          chatId = chatIdOf(settings);
          if (chatId && !chatId.startsWith('@')) chatId = '@' + chatId;
        } else if (target === 'custom') chatId = String(body.chatId || '').trim();
        if (!chatId) throw new HttpError(400, 'شناسهٔ مقصد (' + target + ') در تنظیمات ذخیره نشده است.');
        const { res, data } = await withTimeout(async (signal) => {
          const res = await fetch(base + '/sendMessage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: 'آزمایش ارسال دیوار شهر ✅ (' + target + ')' }),
            signal
          });
          return { res, data: await responseJsonOrNull(res, signal) };
        }, EITAA_TIMEOUT_MS, 'پاسخ ایتا پس از ۶۰ ثانیه دریافت نشد؛ وضعیت ارسال نامشخص است.');
        return json({ ok: !!(data && data.ok === true), chatId, data });
      }
    }

    throw new HttpError(404, 'مسیر پیدا نشد.');
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: 'خطای داخلی سرور.' }, 500);
  }
}

export async function handleRequest(request, env, ctx) {
  const response = await route(request, env, ctx);
  return withCors(response, request, env);
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  }
};
