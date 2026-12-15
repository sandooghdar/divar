/* آزمون‌های Worker دیوار شهر — D1 و KV ساختگی درون حافظه */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from './index.mjs';

/* ---------- ساختگی D1 ---------- */
function fakeD1() {
  const tables = { ads: [], images: [] };
  const exec = async () => ({});
  const batch = async (stmts) => { for (const s of stmts) await s.run(); return stmts.map(() => ({ success: true })); };
  const prepare = (sql) => ({
    bind(...params) { this.params = params; return this; },
    async first() {
      if (/FROM ads WHERE id = \?/.test(sql)) {
        return tables.ads.find((row) => row.id === this.params[0]) || null;
      }
      if (/FROM images WHERE id = \?/.test(sql)) {
        return tables.images.find((row) => row.id === this.params[0]) || null;
      }
      return null;
    },
    async all() {
      let rows = [...tables.ads];
      if (/WHERE status = \?/.test(sql)) rows = rows.filter((row) => row.status === this.params[0]);
      if (/ORDER BY created DESC/.test(sql)) rows.sort((a, b) => b.created - a.created);
      return { results: rows };
    },
    async run() {
      if (/INSERT INTO ads/.test(sql)) {
        const [id, status, cat, created, views, data] = this.params;
        const existing = tables.ads.findIndex((row) => row.id === id);
        const row = { id, status, cat, created, views, data };
        if (existing >= 0) tables.ads[existing] = row; else tables.ads.push(row);
      }
      if (/INSERT INTO images/.test(sql)) {
        tables.images.push({ id: this.params[0], mime: this.params[1], bytes: this.params[2], created: this.params[3] });
      }
      if (/DELETE FROM ads/.test(sql)) {
        tables.ads = tables.ads.filter((row) => row.id !== this.params[0]);
      }
      if (/DELETE FROM images/.test(sql)) {
        tables.images = tables.images.filter((row) => row.id !== this.params[0]);
      }
      return { success: true };
    }
  });
  return { exec, batch, prepare, _tables: tables };
}

/* ---------- ساختگی KV ---------- */
function fakeKV() {
  const store = new Map();
  return {
    async get(key) { return store.get(key) ?? null; },
    async put(key, value, options) { store.set(key, value); },
    _store: store
  };
}

const ENV = () => ({
  DB: fakeD1(),
  KV: fakeKV(),
  ADMIN_PASSWORD: 'test-password-123',
  ALLOWED_ORIGINS: 'https://sandooghdar.github.io'
});

const REQ = (path, options = {}) => new Request('https://divar.test' + path, options);

function authed(method, path, body, token, env) {
  return REQ(path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, Origin: 'https://sandooghdar.github.io' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function login(env) {
  const res = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password-123' })
  }), env);
  const data = await res.json();
  return data.token;
}

const SAMPLE_AD = {
  title: 'پراید ۱۳۹۵ دوگانه‌سوز',
  cat: 'vehicles',
  price: '۲۵۰ میلیون تومان',
  phone: '09123456789',
  desc: 'بیمه کامل، موتور سالم',
  type: 'sale',
  location: 'مرکز شهر'
};

test('health پاسخ می‌دهد', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/health'), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
});

test('ثبت آگهی در D1 و خواندن فهرست', async () => {
  const env = ENV();
  const post = await handleRequest(REQ('/api/ads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  assert.equal(post.status, 201);
  const created = (await post.json()).ad;
  assert.equal(created.status, 'pending');

  const list = await handleRequest(REQ('/api/ads?status=pending'), env);
  const ads = (await list.json()).ads;
  assert.equal(ads.length, 1);
  assert.equal(ads[0].title, SAMPLE_AD.title);
});

test('آگهی در وضعیت پیش‌فرض تاییدشده نمایش داده نمی‌شود', async () => {
  const env = ENV();
  await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  const list = await handleRequest(REQ('/api/ads'), env);
  assert.equal((await list.json()).ads.length, 0);
});

test('آگهی بی‌عنوان رد می‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...SAMPLE_AD, title: '' })
  }), env);
  assert.equal(res.status, 400);
});

test('آدرس دقیق پستی رد می‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...SAMPLE_AD, desc: 'خیابان فردوسی پلاک ۱۲' })
  }), env);
  assert.equal(res.status, 400);
});

test('پرچم آگهی مشکوک (درخواست رمز/کارت) ثبت می‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...SAMPLE_AD, desc: 'برای هماهنگی اطلاعات کارت را بفرستید' })
  }), env);
  const ad = (await res.json()).ad;
  assert.ok(ad.reviewFlags.includes('suspicious_text'));
});

test('پرچم قیمت غیرعادی با حداقل ۴ آگهی مرجع', async () => {
  const env = ENV();
  for (let i = 0; i < 4; i += 1) {
    await handleRequest(REQ('/api/ads', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...SAMPLE_AD, title: 'پراید مدل ' + i, price: '۱۰۰ میلیون تومان' })
    }), env);
    /* تایید دستی برای مرجع قیمت */
    const list = await handleRequest(REQ('/api/admin/ads?status=pending'), {
      ...env, KV: env.KV
    }).catch(() => null);
    void list;
  }
  const token = await login(env);
  const pending = await handleRequest(authed('GET', '/api/admin/ads?status=all', undefined, token, env), env);
  const ads = (await pending.json()).ads;
  for (const ad of ads.filter((a) => a.status === 'pending')) {
    await handleRequest(authed('PATCH', '/api/admin/ads/' + ad.id, { status: 'approved' }, token, env), env);
  }
  const res = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...SAMPLE_AD, title: 'پراید بی‌قیمت', price: '۵ میلیون تومان' })
  }), env);
  const ad = (await res.json()).ad;
  assert.ok(ad.reviewFlags.includes('unusual_price'));
});

test('پرچم آگهی تکراری با شباهت عنوان', async () => {
  const env = ENV();
  await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  const res = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...SAMPLE_AD, phone: '09121112222' })
  }), env);
  const ad = (await res.json()).ad;
  assert.ok(ad.reviewFlags.includes('possible_duplicate'));
});

test('ورود مدیر توکن می‌دهد و رمز غلط رد می‌شود', async () => {
  const env = ENV();
  const bad = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' })
  }), env);
  assert.equal(bad.status, 401);
  const token = await login(env);
  assert.ok(token.length >= 16);
});

test('مسیرهای مدیر بدون توکن ۴۰۱ می‌دهند', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/admin/ads'), env);
  assert.equal(res.status, 401);
});

test('تایید آگهی توسط مدیر آن را عمومی می‌کند', async () => {
  const env = ENV();
  const token = await login(env);
  const post = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  const { ad } = await post.json();
  await handleRequest(authed('PATCH', '/api/admin/ads/' + ad.id, { status: 'approved' }, token, env), env);
  const list = await handleRequest(REQ('/api/ads'), env);
  const ads = (await list.json()).ads;
  assert.equal(ads.length, 1);
  assert.equal(ads[0].status, 'approved');
});

test('حذف آگهی توسط مدیر', async () => {
  const env = ENV();
  const token = await login(env);
  const post = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  const { ad } = await post.json();
  const del = await handleRequest(authed('DELETE', '/api/admin/ads/' + ad.id, undefined, token, env), env);
  assert.equal(del.status, 200);
  const list = await handleRequest(REQ('/api/ads?status=all'), env);
  assert.equal((await list.json()).ads.length, 0);
});

test('بازدید آگهی شمرده می‌شود', async () => {
  const env = ENV();
  const post = await handleRequest(REQ('/api/ads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(SAMPLE_AD)
  }), env);
  const { ad } = await post.json();
  await handleRequest(REQ('/api/ads/' + ad.id + '/view', { method: 'POST' }), env);
  const single = await handleRequest(REQ('/api/ads/' + ad.id), env);
  assert.equal((await single.json()).ad.views, 1);
});

test('آپلود و سرو عکس در D1', async () => {
  const env = ENV();
  /* پیکسل PNG یک‌در یک */
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const up = await handleRequest(REQ('/api/upload', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: png })
  }), env);
  assert.equal(up.status, 201);
  const { id } = await up.json();
  const img = await handleRequest(REQ('/api/images/' + id), env);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('Content-Type'), 'image/png');
  const buf = new Uint8Array(await img.arrayBuffer());
  assert.equal(buf[0], 0x89); /* امضای PNG */
});

test('عکس غیر معتبر رد می‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/upload', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: 'data:text/html;base64,PGI+' })
  }), env);
  assert.equal(res.status, 400);
});

test('تنظیمات در KV ذخیره و فقط فیلدهای عمومی بیرون می‌دهند', async () => {
  const env = ENV();
  const token = await login(env);
  await handleRequest(authed('PUT', '/api/admin/settings', { siteTitle: 'دیوار شهر', eitaaToken: 'secret' }, token, env), env);
  const pub = await handleRequest(REQ('/api/settings'), env);
  const { settings } = await pub.json();
  assert.equal(settings.siteTitle, 'دیوار شهر');
  assert.equal(settings.eitaaToken, undefined);
});

test('مهلت ایتا برای انتشار متن و عکس با خطای روشن پاسخ می‌دهد', async () => {
  for (const withImage of [false, true]) {
    const env = ENV();
    const token = await login(env);
    await handleRequest(authed('PUT', '/api/admin/settings', {
      eitaaToken: 'test-token',
      eitaaChatId: '@test-channel',
      eitaaToChannel: true
    }, token, env), env);
    if (withImage) {
      env.DB._tables.images.push({ id: 'test-image', mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) });
    }
    const post = await handleRequest(REQ('/api/ads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...SAMPLE_AD, ...(withImage ? { imageId: 'test-image' } : {}) })
    }), env);
    const { ad } = await post.json();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      assert.match(String(url), withImage ? /\/sendFile$/ : /\/sendMessage$/);
      assert.ok(options.signal);
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    };
    try {
      const res = await handleRequest(authed('POST', '/api/admin/publish', { id: ad.id }, token, env), env);
      assert.equal(res.status, 504);
      assert.match((await res.json()).error, /وضعیت ارسال نامشخص است/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test('CORS برای مبدأ مجاز ست می‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/health', {
    headers: { Origin: 'https://sandooghdar.github.io' }
  }), env);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://sandooghdar.github.io');
});

test('CORS برای مبدأ ناشناس ست نمی‌شود', async () => {
  const env = ENV();
  const res = await handleRequest(REQ('/api/health', {
    headers: { Origin: 'https://evil.example' }
  }), env);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

test('تغییر رمز مدیریت از پنل و ورود با رمز جدید', async () => {
  const env = ENV();
  const token = await login(env);
  const badOld = await handleRequest(authed('POST', '/api/admin/password', { oldPassword: 'wrong-pass', newPassword: 'new-pass-12345' }, token), env);
  assert.equal(badOld.status, 401);
  const ok = await handleRequest(authed('POST', '/api/admin/password', { oldPassword: 'test-password-123', newPassword: 'new-pass-12345' }, token), env);
  assert.equal(ok.status, 200);
  /* رمز محیط حذف می‌شود تا فقط passHash ذخیره‌شده ملاک باشد */
  delete env.ADMIN_PASSWORD;
  const withNew = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'new-pass-12345' })
  }), env);
  assert.equal(withNew.status, 200);
  const data = await withNew.json();
  assert.ok(data.token);
  const withOld = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password-123' })
  }), env);
  assert.equal(withOld.status, 401);
});

test('ورود با رمز پیش‌فرض وقتی نه ADMIN_PASSWORD باشد نه passHash', async () => {
  const env = ENV();
  delete env.ADMIN_PASSWORD;
  const res = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'divar1405' })
  }), env);
  assert.equal(res.status, 200);
  const wrong = await handleRequest(REQ('/api/admin/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'not-the-pass' })
  }), env);
  assert.equal(wrong.status, 401);
});
