const JSONBIN_API = 'https://api.jsonbin.io/v3/b';
const EITAA_API = 'https://eitaayar.ir/api';
const MAX_BODY_BYTES = 256_000;
const MAX_IMAGE_BYTES = 2_000_000;
const LISTING_TYPES = new Set(['sale', 'give', 'loan', 'exchange']);

const DEFAULT_SETTINGS = {
  siteTitle: 'هم‌محله',
  welcomeMessage: 'آگهی‌های تأییدشدهٔ هم‌محله را ببین.',
  eitaaLink: '',
  eitaaChatId: '',
  eitaaGroupId: '',
  eitaaToChannel: false,
  eitaaToGroup: false,
  notifyNewAds: true,
  autoPostApproved: false,
  notifyMatchedNeeds: false
};

const CATEGORIES = new Set(['digital', 'home', 'hobby', 'sport', 'needs', 'exchange']);
const STATUSES = new Set(['pending', 'approved', 'rejected']);

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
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

function isAuthorized(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  return isAuthorizedPassword(supplied, env);
}

function isAuthorizedPassword(supplied, env) {
  const expected = env.ADMIN_PASSWORD;
  return typeof expected === 'string' && expected.length >= 12 &&
    constantTimeEqual(supplied, expected);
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

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateListing(value, allowStatus = true, allowLegacyCategories = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'اطلاعات آگهی معتبر نیست.');
  }
  const title = String(value.title || '').trim();
  const category = String(value.category || '');
  const location = String(value.location || '').trim();
  const price = Number(value.price);
  const listingType = String(value.listingType || 'sale');
  const description = String(value.description || '').trim();
  const phone = normalizePhone(value.phone);
  const localDelivery = value.localDelivery === true;
  const imageUrl = String(value.imageUrl || '').trim();
  if (!title || title.length > 70 || !CATEGORIES.has(category) ||
      (['needs', 'exchange'].includes(category) && !allowLegacyCategories) || !location || location.length > 40 ||
      !Number.isFinite(price) || price < 0 || !LISTING_TYPES.has(listingType) ||
      description.length > 1000 ||
      containsPreciseAddress(`${title} ${location} ${description}`) ||
      (phone && !/^(?:\+98|0098|0)?9\d{9}$/.test(phone)) ||
      (listingType !== 'sale' && price !== 0)) {
    throw new HttpError(400, 'عنوان، دسته‌بندی، محدوده یا قیمت آگهی معتبر نیست؛ نشانی دقیق را وارد نکن.');
  }
  if (imageUrl) {
    try {
      if (new URL(imageUrl).protocol !== 'https:' || imageUrl.length > 1500) throw new Error();
    } catch {
      throw new HttpError(400, 'پیوند عکس باید HTTPS معتبر و حداکثر ۱۵۰۰ نویسه باشد.');
    }
  }
  const status = allowStatus ? String(value.status || 'pending') : 'pending';
  if (!STATUSES.has(status)) throw new HttpError(400, 'وضعیت آگهی معتبر نیست.');
  return {
    id: String(value.id || crypto.randomUUID()),
    title,
    category,
    location,
    price,
    listingType,
    description,
    phone,
    localDelivery,
    imageUrl,
    symbol: String(value.symbol || '✿').slice(0, 8),
    color: /^#[0-9a-f]{6}$/i.test(String(value.color || '')) ? value.color : '#e8e4d8',
    tag: String(value.tag || 'در انتظار بررسی').slice(0, 40),
    reviewFlags: Array.isArray(value.reviewFlags)
      ? value.reviewFlags.filter((flag) => ['possible_duplicate', 'suspicious_text', 'unusual_price'].includes(flag))
      : [],
    status,
    createdAt: Number.isFinite(Number(value.createdAt)) ? Number(value.createdAt) : Date.now()
  };
}

function containsPreciseAddress(value) {
  return /(?:خیابان|کوچه|بلوار|پلاک|واحد|طبقه|بن\s?بست|آدرس|نشانی|کد\s?پستی|مختصات)|-?\d{1,2}\.\d{4,}\s*[,،]\s*-?\d{1,3}\.\d{4,}/i.test(value);
}

function normalizePhone(value) {
  return String(value || '').trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\s()-]/g, '');
}

function listingReviewFlags(listing, existingAds) {
  const flags = new Set();
  const title = normalizeText(listing.title);
  const titleWords = new Set(title.split(' ').filter((word) => word.length > 1));
  for (const other of existingAds) {
    if (other.id === listing.id || other.category !== listing.category || !titleWords.size) continue;
    const otherWords = new Set(normalizeText(other.title).split(' ').filter((word) => word.length > 1));
    const intersection = [...titleWords].filter((word) => otherWords.has(word)).length;
    const similarity = intersection / Math.max(titleWords.size, otherWords.size);
    if (similarity >= 0.8) {
      flags.add('possible_duplicate');
      break;
    }
  }

  const combinedText = normalizeText(`${listing.title} ${listing.description}`);
  if (/(رمز پویا|کد تایید|کد تأیید|رمز عبور|اطلاعات کارت|بیعانه|واریز قبل از|پرداخت قبل از|لینک پرداخت|ارسال کد)/.test(combinedText)) {
    flags.add('suspicious_text');
  }

  if (listing.listingType === 'sale' && listing.price > 0) {
    const referencePrices = existingAds
      .filter((other) => other.id !== listing.id && other.category === listing.category &&
        other.listingType === 'sale' && other.status === 'approved' && other.price > 0)
      .map((other) => other.price)
      .sort((left, right) => left - right);
    if (referencePrices.length >= 4) {
      const middle = Math.floor(referencePrices.length / 2);
      const median = referencePrices.length % 2
        ? referencePrices[middle]
        : (referencePrices[middle - 1] + referencePrices[middle]) / 2;
      if (listing.price < median * 0.2 || listing.price > median * 5) flags.add('unusual_price');
    }
  }
  return [...flags];
}

function listingForReview(value, existingAds, allowStatus = true) {
  const listing = validateListing(value, allowStatus);
  listing.reviewFlags = listingReviewFlags(listing, existingAds);
  return listing;
}

function validateNeed(value, allowStatus = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'اطلاعات نیاز معتبر نیست.');
  }
  const title = String(value.title || '').trim();
  const category = String(value.category || '');
  const location = String(value.location || '').trim();
  const maxPrice = value.maxPrice === '' || value.maxPrice === null || value.maxPrice === undefined
    ? 0
    : Number(value.maxPrice);
  if (!title || title.length > 70 || !CATEGORIES.has(category) ||
      category === 'needs' || category === 'exchange' ||
      location.length > 40 || !Number.isFinite(maxPrice) || maxPrice < 0) {
    throw new HttpError(400, 'عنوان، دسته‌بندی، محدوده یا بودجهٔ نیاز معتبر نیست.');
  }
  const status = allowStatus ? String(value.status || 'pending') : 'pending';
  if (!STATUSES.has(status)) throw new HttpError(400, 'وضعیت نیاز معتبر نیست.');
  return {
    id: String(value.id || crypto.randomUUID()),
    title,
    category,
    location,
    maxPrice,
    status,
    createdAt: Number.isFinite(Number(value.createdAt)) ? Number(value.createdAt) : Date.now()
  };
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

function needsMatch(need, ad) {
  if (need.category !== ad.category) return false;
  if (need.maxPrice > 0 && ad.price > 0 && ad.price > need.maxPrice) return false;
  const requestedLocation = normalizeText(need.location);
  const listingLocation = normalizeText(ad.location);
  if (requestedLocation && listingLocation &&
      !requestedLocation.includes(listingLocation) && !listingLocation.includes(requestedLocation)) return false;
  const requestedWords = normalizeText(need.title).split(' ').filter((word) => word.length > 2);
  const listingTitle = normalizeText(ad.title);
  return requestedWords.some((word) => listingTitle.includes(word));
}

function validateSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'تنظیمات معتبر نیست.');
  }
  const eitaaLink = String(value.eitaaLink || '').trim();
  if (eitaaLink && !/^https:\/\/eitaa\.com\/[a-zA-Z0-9_./-]+$/.test(eitaaLink)) {
    throw new HttpError(400, 'نشانی ایتا باید از دامنهٔ eitaa.com باشد.');
  }
  return {
    siteTitle: String(value.siteTitle || DEFAULT_SETTINGS.siteTitle).trim().slice(0, 50),
    welcomeMessage: String(value.welcomeMessage || '').trim().slice(0, 240),
    eitaaLink,
    eitaaChatId: String(value.eitaaChatId || '').trim().slice(0, 100),
    eitaaGroupId: String(value.eitaaGroupId || '').trim().slice(0, 100),
    eitaaToChannel: value.eitaaToChannel === true,
    eitaaToGroup: value.eitaaToGroup === true,
    notifyNewAds: value.notifyNewAds === true,
    autoPostApproved: value.autoPostApproved === true,
    notifyMatchedNeeds: value.notifyMatchedNeeds === true
  };
}

function jsonbinUrl(env, latest = false) {
  if (!env.JSONBIN_BIN_ID || !env.JSONBIN_MASTER_KEY) {
    throw new HttpError(503, 'اتصال JSONBin در تنظیمات Worker کامل نشده است.');
  }
  return `${JSONBIN_API}/${encodeURIComponent(env.JSONBIN_BIN_ID)}${latest ? '/latest' : ''}`;
}

async function readStore(env) {
  const response = await fetch(jsonbinUrl(env, true), {
    headers: { 'X-Master-Key': env.JSONBIN_MASTER_KEY }
  });
  if (!response.ok) throw new HttpError(502, `خواندن JSONBin ناموفق بود (HTTP ${response.status}).`);
  const payload = await response.json();
  const record = payload.record;
  if (!record || !Array.isArray(record.ads)) {
    throw new HttpError(502, 'ساختار دادهٔ JSONBin معتبر نیست؛ رکورد باید شامل آرایهٔ ads باشد.');
  }
  return {
    ads: record.ads.map((item) => {
      const listing = validateListing(item, true, true);
      listing.reviewFlags = Array.isArray(item.reviewFlags) ? item.reviewFlags : [];
      return listing;
    }),
    needs: Array.isArray(record.needs) ? record.needs.map((item) => validateNeed(item, true)) : [],
    settings: validateSettings({ ...DEFAULT_SETTINGS, ...(record.settings || {}) })
  };
}

async function writeStore(env, store) {
  const response = await fetch(jsonbinUrl(env), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Master-Key': env.JSONBIN_MASTER_KEY
    },
    body: JSON.stringify(store)
  });
  if (!response.ok) throw new HttpError(502, `نوشتن در JSONBin ناموفق بود (HTTP ${response.status}).`);
}

function eitaaDestinations(settings) {
  const destinations = [];
  if (settings.eitaaToChannel && settings.eitaaChatId) destinations.push(settings.eitaaChatId);
  if (settings.eitaaToGroup && settings.eitaaGroupId) destinations.push(settings.eitaaGroupId);
  return [...new Set(destinations)];
}

async function sendEitaa(env, chatId, text) {
  if (!env.EITAA_BOT_TOKEN) throw new HttpError(503, 'توکن ایتا در تنظیمات Worker ثبت نشده است.');
  const response = await fetch(`${EITAA_API}/${encodeURIComponent(env.EITAA_BOT_TOKEN)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new HttpError(502, `ارسال پیام ایتا ناموفق بود (HTTP ${response.status}).`);
  }
  return true;
}

async function sendToDestinations(env, destinations, text) {
  if (!destinations.length) throw new HttpError(400, 'شناسهٔ مقصد ایتا یا گزینه‌های ارسال تنظیم نشده‌اند.');
  const results = await Promise.allSettled(destinations.map((chatId) => sendEitaa(env, chatId, text)));
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length) {
    throw new HttpError(502, `${destinations.length - failed.length} مقصد از ${destinations.length} مقصد دریافت پیام را تأیید کرد.`);
  }
  return { sent: results.length };
}

async function testImgbb(env) {
  if (!env.IMGBB_API_KEY) throw new HttpError(503, 'کلید imgbb در تنظیمات Worker ثبت نشده است.');
  const body = new URLSearchParams({
    image: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0y8AAAAASUVORK5CYII=',
    expiration: '60'
  });
  const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`, {
    method: 'POST',
    body
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success !== true) {
    throw new HttpError(502, `آزمایش imgbb ناموفق بود (HTTP ${response.status}).`);
  }
  return { connected: true };
}

async function uploadListingImage(request, env) {
  if (!env.IMGBB_API_KEY) throw new HttpError(503, 'بارگذاری عکس تا تنظیم کلید imgbb در Worker غیرفعال است.');
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_IMAGE_BYTES + 16_384) throw new HttpError(413, 'حجم عکس بیش از ۲ مگابایت است.');
  const form = await request.formData();
  const file = form.get('image');
  if (!(file instanceof File) || file.type !== 'image/webp' || file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new HttpError(400, 'فقط عکس WebP معتبر با حجم حداکثر ۲ مگابایت پذیرفته می‌شود.');
  }
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (signature.length < 12 ||
      String.fromCharCode(...signature.slice(0, 4)) !== 'RIFF' ||
      String.fromCharCode(...signature.slice(8, 12)) !== 'WEBP') {
    throw new HttpError(400, 'محتوای فایل با قالب عکس WebP مطابقت ندارد.');
  }
  const imageForm = new FormData();
  imageForm.set('image', file, 'listing.webp');
  const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`, {
    method: 'POST',
    body: imageForm
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success !== true || !payload.data || typeof payload.data.url !== 'string') {
    throw new HttpError(502, `بارگذاری عکس ناموفق بود (HTTP ${response.status}).`);
  }
  return { imageUrl: payload.data.url };
}

function listingMessage(item) {
  const typeLabel = { sale: 'فروشی', give: 'رایگان', loan: 'امانت', exchange: 'معاوضه' }[item.listingType] || 'فروشی';
  return `${item.title} (${typeLabel})\n${item.location} · ${item.price ? `${item.price} تومان` : 'بدون هزینه'}\n${item.tag}`;
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (path === '/api/health' && method === 'GET') return json({ ok: true });

  if (path === '/api/ads' && method === 'GET') {
    const store = await readStore(env);
    return json({ ads: store.ads.filter((item) => item.status === 'approved') });
  }

  if (path === '/api/site' && method === 'GET') {
    const store = await readStore(env);
    return json({
      siteTitle: store.settings.siteTitle,
      welcomeMessage: store.settings.welcomeMessage,
      eitaaLink: store.settings.eitaaLink
    });
  }

  if (path === '/api/ads' && method === 'POST') {
    const value = await readJson(request);
    const store = await readStore(env);
    const ad = listingForReview({
      ...value,
      id: crypto.randomUUID(),
      status: 'pending',
      tag: 'در انتظار بررسی'
    }, store.ads, false);
    store.ads.unshift(ad);
    await writeStore(env, store);
    let notification = { sent: false };
    if (store.settings.notifyNewAds) {
      try {
        if (!store.settings.eitaaGroupId) {
          throw new HttpError(400, 'شناسهٔ گروه ایتا برای اطلاع‌رسانی تنظیم نشده است.');
        }
        await sendEitaa(env, store.settings.eitaaGroupId, `آگهی تازه برای بررسی:\n${listingMessage(ad)}`);
        notification = { sent: true };
      } catch (error) {
        notification = { sent: false, error: error.message };
      }
    }
    return json({ ad, notification }, 201);
  }

  if (path === '/api/images' && method === 'POST') {
    return json(await uploadListingImage(request, env), 201);
  }

  if (path === '/api/needs' && method === 'GET') {
    const store = await readStore(env);
    return json({
      needs: store.needs.filter((item) => item.status === 'approved'),
      ads: store.ads.filter((item) => item.status === 'approved')
    });
  }

  if (path === '/api/needs' && method === 'POST') {
    const need = validateNeed(await readJson(request));
    const store = await readStore(env);
    store.needs.unshift(need);
    await writeStore(env, store);
    return json({ need }, 201);
  }

  if (path.startsWith('/api/admin/')) {
    if (path === '/api/admin/auth' && method === 'POST') {
      const body = await readJson(request);
      if (!isAuthorizedPassword(String(body.password || ''), env)) {
        throw new HttpError(401, 'رمز مدیریت درست نیست.');
      }
      return json({ authenticated: true });
    }
    if (!isAuthorized(request, env)) throw new HttpError(401, 'برای مدیریت باید وارد شوی.');

    if (path === '/api/admin/integrations/status' && method === 'GET') {
      return json({
        jsonbinConfigured: Boolean(env.JSONBIN_BIN_ID && env.JSONBIN_MASTER_KEY),
        eitaaConfigured: Boolean(env.EITAA_BOT_TOKEN),
        imgbbConfigured: Boolean(env.IMGBB_API_KEY),
        adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD)
      });
    }

    if (path === '/api/admin/integrations/jsonbin/test' && method === 'POST') {
      await readStore(env);
      return json({ connected: true });
    }

    if (path === '/api/admin/integrations/eitaa/test' && method === 'POST') {
      const store = await readStore(env);
      const body = await readJson(request);
      let destinations;
      if (body.target === 'channel') destinations = store.settings.eitaaChatId ? [store.settings.eitaaChatId] : [];
      else if (body.target === 'group') destinations = store.settings.eitaaGroupId ? [store.settings.eitaaGroupId] : [];
      else if (!body.target || body.target === 'selected') destinations = eitaaDestinations(store.settings);
      else throw new HttpError(400, 'مقصد آزمایش ایتا معتبر نیست.');
      const result = await sendToDestinations(env, destinations, 'پیام آزمایشی اتصال ایتا از پنل هم‌محله');
      return json({ connected: true, destinations: result.sent });
    }

    if (path === '/api/admin/integrations/imgbb/test' && method === 'POST') {
      await readJson(request);
      return json(await testImgbb(env));
    }

    if (path === '/api/admin/settings' && method === 'GET') {
      const store = await readStore(env);
      return json({ settings: store.settings });
    }

    if (path === '/api/admin/settings' && method === 'PUT') {
      const store = await readStore(env);
      store.settings = validateSettings(await readJson(request));
      await writeStore(env, store);
      return json({ settings: store.settings });
    }

    if (path === '/api/admin/ads' && method === 'GET') {
      const store = await readStore(env);
      return json({ ads: store.ads });
    }

    if (path === '/api/admin/needs' && method === 'GET') {
      const store = await readStore(env);
      return json({ needs: store.needs });
    }

    if (path === '/api/admin/needs' && method === 'POST') {
      const need = validateNeed(await readJson(request), true);
      const store = await readStore(env);
      store.needs.unshift(need);
      await writeStore(env, store);
      return json({ need }, 201);
    }

    const needMatch = path.match(/^\/api\/admin\/needs\/([^/]+)$/);
    if (needMatch && (method === 'PATCH' || method === 'DELETE')) {
      const id = decodeURIComponent(needMatch[1]);
      const store = await readStore(env);
      const index = store.needs.findIndex((item) => item.id === id);
      if (index < 0) throw new HttpError(404, 'نیاز پیدا نشد.');
      if (method === 'DELETE') {
        store.needs.splice(index, 1);
        await writeStore(env, store);
        return json({ deleted: true });
      }
      const updated = validateNeed({ ...store.needs[index], ...(await readJson(request)), id }, true);
      store.needs[index] = updated;
      await writeStore(env, store);
      return json({ need: updated });
    }

    if (path === '/api/admin/ads' && method === 'POST') {
      const value = await readJson(request);
      const store = await readStore(env);
      const ad = listingForReview({ ...value, status: 'pending', tag: 'در انتظار بررسی' }, store.ads);
      store.ads.unshift(ad);
      await writeStore(env, store);
      return json({ ad }, 201);
    }

    const publishMatch = path.match(/^\/api\/admin\/ads\/([^/]+)\/publish$/);
    if (publishMatch && method === 'POST') {
      const store = await readStore(env);
      const ad = store.ads.find((item) => item.id === decodeURIComponent(publishMatch[1]));
      if (!ad) throw new HttpError(404, 'آگهی پیدا نشد.');
      const result = await sendToDestinations(env, eitaaDestinations(store.settings), listingMessage(ad));
      return json({ published: true, destinations: result.sent });
    }

    const adMatch = path.match(/^\/api\/admin\/ads\/([^/]+)$/);
    if (adMatch && (method === 'PATCH' || method === 'DELETE')) {
      const id = decodeURIComponent(adMatch[1]);
      const store = await readStore(env);
      const index = store.ads.findIndex((item) => item.id === id);
      if (index < 0) throw new HttpError(404, 'آگهی پیدا نشد.');
      if (method === 'DELETE') {
        store.ads.splice(index, 1);
        await writeStore(env, store);
        return json({ deleted: true });
      }
      const previousStatus = store.ads[index].status;
      const changes = await readJson(request);
      const updated = listingForReview({
        ...store.ads[index],
        ...changes,
        id
      }, store.ads);
      if (updated.status === 'approved' && updated.reviewFlags.length &&
          changes.reviewAcknowledged !== true) {
        throw new HttpError(409, 'برای انتشار، هشدارهای آگهی را بررسی و تأیید کن.');
      }
      store.ads[index] = updated;
      await writeStore(env, store);
      let publication = null;
      let needNotification = null;
      let matchingNeeds = [];
      if (previousStatus !== 'approved' && updated.status === 'approved') {
        matchingNeeds = store.needs.filter((need) => need.status === 'approved' && needsMatch(need, updated));
        if (matchingNeeds.length && store.settings.notifyMatchedNeeds) {
          if (!store.settings.eitaaGroupId) {
            needNotification = { sent: false, error: 'برای اعلان تطبیق نیاز، شناسهٔ گروه ایتا را در تنظیمات وارد کن.' };
          } else {
            try {
              await sendEitaa(
                env,
                store.settings.eitaaGroupId,
                `یک آگهی تازه با ${matchingNeeds.length} نیاز ثبت‌شده در هم‌محله تطبیق دارد:\n${listingMessage(updated)}\nبرای دیدن نیازهای مرتبط، پنل را بررسی کن.`
              );
              needNotification = { sent: true };
            } catch (error) {
              needNotification = { sent: false, error: error.message };
            }
          }
        }
      }
      if (previousStatus !== 'approved' && updated.status === 'approved' && store.settings.autoPostApproved) {
        try {
          publication = await sendToDestinations(env, eitaaDestinations(store.settings), listingMessage(updated));
        } catch (error) {
          publication = { error: error.message };
        }
      }
      return json({ ad: updated, publication, matchingNeeds: matchingNeeds.length, needNotification });
    }
  }

  throw new HttpError(404, 'مسیر پیدا نشد.');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && !allowedOrigins(env).includes(origin)) {
      return json({ error: 'این مبدأ اجازهٔ دسترسی ندارد.' }, 403);
    }
    try {
      return withCors(await handle(request, env), request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'خطای داخلی سرویس.';
      if (!(error instanceof HttpError)) console.error('Unexpected Worker error:', error.name);
      return withCors(json({ error: message }, status), request, env);
    }
  }
};
