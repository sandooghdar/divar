import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.mjs';

const originalFetch = globalThis.fetch;
const secret = 'never-return-this-eitaa-token';

function setup(initial = {}) {
  let record = {
    ads: [],
    settings: {
      siteTitle: 'هم‌محله',
      welcomeMessage: '',
      eitaaLink: '',
      eitaaChatId: '',
      eitaaGroupId: '',
      eitaaToChannel: false,
      eitaaToGroup: false,
      notifyNewAds: false,
      autoPostApproved: false,
      notifyMatchedNeeds: false
    },
    ...initial
  };
  const requests = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    requests.push({ url, options });
    if (url.hostname === 'api.jsonbin.io') {
      if (options.method === 'PUT') {
        record = JSON.parse(options.body);
        return Response.json({ record });
      }
      return Response.json({ record });
    }
    if (url.hostname === 'eitaayar.ir') return Response.json({ ok: true });
    if (url.hostname === 'api.imgbb.com') {
      return Response.json({ success: true, data: { url: 'https://i.ibb.co/example/listing.webp' } });
    }
    throw new Error('Unexpected mocked request');
  };
  return {
    env: {
      ALLOWED_ORIGINS: 'https://metabolicbit-jpg.github.io',
      ADMIN_PASSWORD: 'a-secure-test-password',
      JSONBIN_BIN_ID: 'test-bin-id',
      JSONBIN_MASTER_KEY: 'test-jsonbin-secret',
      EITAA_BOT_TOKEN: secret
    },
    requests,
    getRecord: () => record
  };
}

function request(path, method = 'GET', body, authorization) {
  const headers = { Origin: 'https://metabolicbit-jpg.github.io' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (authorization) headers.Authorization = authorization;
  return new Request('https://worker.example' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('public endpoint returns only approved listings with CORS enabled', async () => {
  const context = setup({
    ads: [
      { id: 'a', title: 'تأییدشده', category: 'home', location: 'تهران', price: 10, status: 'approved' },
      { id: 'b', title: 'در انتظار', category: 'home', location: 'تهران', price: 20, status: 'pending' }
    ]
  });

  const response = await worker.fetch(request('/api/ads'), context.env);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://metabolicbit-jpg.github.io');
  assert.deepEqual(payload.ads.map((item) => item.id), ['a']);
});

test('admin endpoints reject requests without the configured password', async () => {
  const context = setup();
  const response = await worker.fetch(request('/api/admin/ads'), context.env);
  assert.equal(response.status, 401);
});

test('public submissions remain pending until an authenticated admin approves them', async () => {
  const context = setup();
  const submitted = await worker.fetch(request('/api/ads', 'POST', {
    title: 'دوچرخه',
    category: 'sport',
    location: 'شیراز',
    price: 100
  }), context.env);
  const created = await submitted.json();
  assert.equal(submitted.status, 201);
  assert.equal(created.ad.status, 'pending');

  const authorization = 'Bearer a-secure-test-password';
  const approved = await worker.fetch(request(
    '/api/admin/ads/' + encodeURIComponent(created.ad.id),
    'PATCH',
    { status: 'approved' },
    authorization
  ), context.env);
  assert.equal(approved.status, 200);

  const publicResponse = await worker.fetch(request('/api/ads'), context.env);
  const publicPayload = await publicResponse.json();
  assert.deepEqual(publicPayload.ads.map((item) => item.id), [created.ad.id]);
});

test('Eitaa token is used server-side and never returned in API output', async () => {
  const context = setup({
    settings: {
      siteTitle: 'هم‌محله',
      welcomeMessage: '',
      eitaaLink: '',
      eitaaChatId: '@test_channel',
      eitaaGroupId: '',
      eitaaToChannel: true,
      eitaaToGroup: false,
      notifyNewAds: false,
      autoPostApproved: false
    }
  });
  const response = await worker.fetch(request(
    '/api/admin/integrations/eitaa/test',
    'POST',
    {},
    'Bearer a-secure-test-password'
  ), context.env);

  assert.equal(response.status, 200);
  const payload = await response.text();
  assert.equal(payload.includes(secret), false);
  assert.equal(context.requests[1].url.hostname, 'eitaayar.ir');
  assert.equal(context.requests[1].url.pathname.includes(secret), true);
});

test('admin can test a specific configured Eitaa destination without exposing the token', async () => {
  const context = setup({
    settings: {
      siteTitle: 'هم‌محله',
      welcomeMessage: '',
      eitaaLink: '',
      eitaaChatId: '@test_channel',
      eitaaGroupId: '',
      eitaaToChannel: false,
      eitaaToGroup: false,
      notifyNewAds: false,
      autoPostApproved: false
    }
  });
  const response = await worker.fetch(request(
    '/api/admin/integrations/eitaa/test',
    'POST',
    { target: 'channel' },
    'Bearer a-secure-test-password'
  ), context.env);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { connected: true, destinations: 1 });
});

test('imgbb integration test uses its secret server-side and reports no credential', async () => {
  const context = setup();
  context.env.IMGBB_API_KEY = 'test-imgbb-secret';
  const response = await worker.fetch(request(
    '/api/admin/integrations/imgbb/test',
    'POST',
    {},
    'Bearer a-secure-test-password'
  ), context.env);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { connected: true });
  assert.equal(context.requests[0].url.searchParams.get('key'), 'test-imgbb-secret');
});

test('listing image URLs require HTTPS and request-only categories are rejected', async () => {
  const context = setup();
  const invalid = await worker.fetch(request('/api/ads', 'POST', {
    title: 'مورد نیاز',
    category: 'needs',
    location: 'شیراز',
    price: 0,
    imageUrl: 'http://example.com/image.jpg'
  }), context.env);
  assert.equal(invalid.status, 400);

  const invalidCategory = await worker.fetch(request('/api/ads', 'POST', {
    title: 'مورد نیاز',
    category: 'needs',
    location: 'شیراز',
    price: 0
  }), context.env);
  assert.equal(invalidCategory.status, 400);
  const legacyExchangeCategory = await worker.fetch(request('/api/ads', 'POST', {
    title: 'مورد معاوضه',
    category: 'exchange',
    location: 'شیراز',
    listingType: 'exchange',
    price: 0
  }), context.env);
  assert.equal(legacyExchangeCategory.status, 400);
});

test('legacy needs-category listings remain readable but new exact-address listings are rejected', async () => {
  const context = setup({
    ads: [{
      id: 'legacy',
      title: 'آگهی قدیمی',
      category: 'needs',
      location: 'شیراز',
      price: 0,
      status: 'approved'
    }]
  });
  const publicResponse = await worker.fetch(request('/api/ads'), context.env);
  assert.equal(publicResponse.status, 200);
  assert.equal((await publicResponse.json()).ads[0].category, 'needs');

  const address = await worker.fetch(request('/api/ads', 'POST', {
    title: 'کالای سالم',
    category: 'home',
    location: 'شیراز، خیابان نمونه، پلاک ۱۲',
    price: 10
  }), context.env);
  assert.equal(address.status, 400);
});

test('give, loan and exchange listing types require zero price', async () => {
  const context = setup();
  const created = await worker.fetch(request('/api/ads', 'POST', {
    title: 'کتاب‌های کودک',
    category: 'hobby',
    location: 'تهران، محلهٔ مرکزی',
    listingType: 'loan',
    price: 0,
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    localDelivery: true
  }), context.env);
  const payload = await created.json();
  assert.equal(created.status, 201);
  assert.equal(payload.ad.listingType, 'loan');
  assert.equal(payload.ad.phone, '09123456789');
  assert.equal(payload.ad.localDelivery, true);

  const exchange = await worker.fetch(request('/api/ads', 'POST', {
    title: 'کتاب در ازای ابزار',
    category: 'hobby',
    location: 'تهران',
    listingType: 'exchange',
    price: 0
  }), context.env);
  assert.equal(exchange.status, 201);
  assert.equal((await exchange.json()).ad.listingType, 'exchange');

  const invalidPrice = await worker.fetch(request('/api/ads', 'POST', {
    title: 'کتاب‌های کودک',
    category: 'hobby',
    location: 'تهران',
    listingType: 'give',
    price: 100
  }), context.env);
  assert.equal(invalidPrice.status, 400);
});

test('suspicious and duplicate listing flags require explicit acknowledgement before approval', async () => {
  const context = setup({
    ads: [{
      id: 'existing',
      title: 'دوچرخه کوهستان سالم',
      category: 'sport',
      location: 'شیراز',
      price: 1000,
      listingType: 'sale',
      status: 'approved'
    }, ...[1, 2, 3].map((id) => ({
      id: 'reference-' + id,
      title: 'مورد ورزشی ' + id,
      category: 'sport',
      location: 'شیراز',
      price: 1000,
      listingType: 'sale',
      status: 'approved'
    }))]
  });
  const created = await worker.fetch(request('/api/ads', 'POST', {
    title: 'دوچرخه کوهستان سالم',
    description: 'برای ارسال کد تایید بیعانه واریز کنید',
    category: 'sport',
    location: 'شیراز',
    price: 10000
  }), context.env);
  const { ad } = await created.json();
  assert.equal(created.status, 201);
  assert.deepEqual(ad.reviewFlags.sort(), ['possible_duplicate', 'suspicious_text', 'unusual_price']);

  const authorization = 'Bearer a-secure-test-password';
  const denied = await worker.fetch(request(
    '/api/admin/ads/' + encodeURIComponent(ad.id),
    'PATCH',
    { status: 'approved' },
    authorization
  ), context.env);
  assert.equal(denied.status, 409);

  const acknowledged = await worker.fetch(request(
    '/api/admin/ads/' + encodeURIComponent(ad.id),
    'PATCH',
    { status: 'approved', reviewAcknowledged: true },
    authorization
  ), context.env);
  assert.equal(acknowledged.status, 200);
});

test('listing image upload validates WebP signature and returns a hosted HTTPS URL', async () => {
  const context = setup();
  context.env.IMGBB_API_KEY = 'test-imgbb-secret';
  const form = new FormData();
  form.set('image', new Blob([
    new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
  ], { type: 'image/webp' }), 'listing.webp');
  const response = await worker.fetch(new Request('https://worker.example/api/images', {
    method: 'POST',
    headers: { Origin: 'https://metabolicbit-jpg.github.io' },
    body: form
  }), context.env);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { imageUrl: 'https://i.ibb.co/example/listing.webp' });
});

test('public need requests stay pending until admin approval and public responses omit private fields', async () => {
  const context = setup();
  const submitted = await worker.fetch(request('/api/needs', 'POST', {
    title: 'دوچرخه شهری',
    category: 'sport',
    location: 'شیراز',
    maxPrice: 5000000,
    phone: 'must-not-be-saved'
  }), context.env);
  const created = await submitted.json();
  assert.equal(submitted.status, 201);
  assert.equal(created.need.status, 'pending');
  assert.equal('phone' in created.need, false);

  const publicBeforeApproval = await worker.fetch(request('/api/needs'), context.env);
  assert.deepEqual((await publicBeforeApproval.json()).needs, []);

  const authorization = 'Bearer a-secure-test-password';
  const approved = await worker.fetch(request(
    '/api/admin/needs/' + encodeURIComponent(created.need.id),
    'PATCH',
    { status: 'approved' },
    authorization
  ), context.env);
  assert.equal(approved.status, 200);

  const publicAfterApproval = await worker.fetch(request('/api/needs'), context.env);
  const publicPayload = await publicAfterApproval.json();
  assert.deepEqual(publicPayload.needs.map((need) => need.id), [created.need.id]);
  assert.equal('phone' in publicPayload.needs[0], false);
});

test('approving a matching ad reports the match and notifies the configured Eitaa group', async () => {
  const context = setup({
    ads: [{
      id: 'ad-1',
      title: 'دوچرخهٔ شهری سالم',
      category: 'sport',
      location: 'شیراز، مرکز',
      price: 4500000,
      status: 'pending'
    }],
    needs: [{
      id: 'need-1',
      title: 'دوچرخه شهری',
      category: 'sport',
      location: 'شیراز',
      maxPrice: 5000000,
      status: 'approved'
    }],
    settings: {
      siteTitle: 'هم‌محله',
      welcomeMessage: '',
      eitaaLink: '',
      eitaaChatId: '',
      eitaaGroupId: '@admin_group',
      eitaaToChannel: false,
      eitaaToGroup: false,
      notifyNewAds: false,
      autoPostApproved: false,
      notifyMatchedNeeds: true
    }
  });
  const response = await worker.fetch(request(
    '/api/admin/ads/ad-1',
    'PATCH',
    { status: 'approved' },
    'Bearer a-secure-test-password'
  ), context.env);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.matchingNeeds, 1);
  assert.deepEqual(payload.needNotification, { sent: true });
  assert.equal(context.requests.some((entry) => entry.url.hostname === 'eitaayar.ir'), true);
});

test('enabled matched-need alerts report a missing Eitaa destination', async () => {
  const context = setup({
    ads: [{
      id: 'ad-1',
      title: 'دوچرخهٔ شهری سالم',
      category: 'sport',
      location: 'شیراز، مرکز',
      price: 4500000,
      status: 'pending'
    }],
    needs: [{
      id: 'need-1',
      title: 'دوچرخه شهری',
      category: 'sport',
      location: 'شیراز',
      maxPrice: 5000000,
      status: 'approved'
    }],
    settings: {
      siteTitle: 'هم‌محله',
      welcomeMessage: '',
      eitaaLink: '',
      eitaaChatId: '',
      eitaaGroupId: '',
      eitaaToChannel: false,
      eitaaToGroup: false,
      notifyNewAds: false,
      autoPostApproved: false,
      notifyMatchedNeeds: true
    }
  });
  const response = await worker.fetch(request(
    '/api/admin/ads/ad-1',
    'PATCH',
    { status: 'approved' },
    'Bearer a-secure-test-password'
  ), context.env);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.matchingNeeds, 1);
  assert.match(payload.needNotification.error, /شناسهٔ گروه ایتا/);
});

test('need requests reject unsupported categories and non-positive invalid budgets', async () => {
  const context = setup();
  const invalidCategory = await worker.fetch(request('/api/needs', 'POST', {
    title: 'چیزی لازم دارم',
    category: 'needs',
    location: '',
    maxPrice: 100
  }), context.env);
  assert.equal(invalidCategory.status, 400);

  const invalidBudget = await worker.fetch(request('/api/needs', 'POST', {
    title: 'دوچرخه',
    category: 'sport',
    location: '',
    maxPrice: -1
  }), context.env);
  assert.equal(invalidBudget.status, 400);
});
