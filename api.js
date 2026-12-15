/* لایهٔ ارتباط با Worker دیوار شهر
   آدرس Worker از api-config.js (DIVAR_API_CONFIG.baseUrl) یا حافظهٔ مرورگر
   (کلید ds_api_base که پنل مدیریت ست می‌کند) خوانده می‌شود. */
'use strict';

const DivarApi = (() => {
  function base() {
    const config = window.DIVAR_API_CONFIG || {};
    const configured = String(config.baseUrl || '').replace(/\/+$/, '');
    try {
      const hostname = String(location.hostname || '');
      /* Pages پراکسی را هم‌مبدأ ارائه می‌کند؛ GitHub Pages باید از پراکسی تنظیم‌شده استفاده کند. */
      if (hostname.endsWith('.pages.dev')) return location.origin;
      if (hostname.endsWith('.github.io') && configured) return configured;
    } catch (e) { /* غیرمرورگر */ }
    const stored = localStorage.getItem('ds_api_base');
    if (stored) return stored.replace(/\/+$/, '');
    return configured;
  }
  function isConfigured() { return !!base(); }

  /* مهلت پیش‌فرض هر درخواست: ۱۲ ثانیه. بدون این، وقتی فیلتر لحظه‌ای درگیر است
     مرورگر چند دقیقه معلق می‌ماند و ورود به پنل «دیر» به نظر می‌رسد. */
  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = sessionStorage.getItem('ds_token');
    if (token && path.startsWith('/api/admin')) headers.Authorization = 'Bearer ' + token;
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), options.timeout || 12000);
    let res;
    try {
      res = await fetch(base() + path, { ...options, headers, signal: ac.signal });
    } catch (e) {
      clearTimeout(tm);
      const reason = String((e && e.message) || e || 'خطای نامشخص');
      const message = e && e.name === 'AbortError'
        ? 'مهلت اتصال به سرور تمام شد'
        : 'خطای شبکه یا مرورگر: ' + reason;
      const err = new Error(message);
      err.status = 0;
      err.cause = e;
      throw err;
    }
    clearTimeout(tm);
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401 && token) sessionStorage.removeItem('ds_token');
    if (!res.ok) {
      const err = new Error((data && data.error) || ('خطای ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function imageUrl(id) { return base() + '/api/images/' + id; }

  /* آدرس نهایی عکس: imageId → Worker، رشتهٔ دیگر → خودش */
  function resolveImage(ad) {
    if (ad.imageId && isConfigured()) return imageUrl(ad.imageId);
    return ad.image || '';
  }

  return {
    base, isConfigured, request, imageUrl, resolveImage,
    health: () => request('/api/health'),
    listAds: (status) => request('/api/ads' + (status ? '?status=' + status : '')),
    getAd: (id) => request('/api/ads/' + encodeURIComponent(id)),
    submitAd: (ad) => request('/api/ads', { method: 'POST', body: JSON.stringify(ad) }),
    addView: (id) => request('/api/ads/' + encodeURIComponent(id) + '/view', { method: 'POST' }),
    uploadImage: (dataUrl) => request('/api/upload', { method: 'POST', body: JSON.stringify({ data: dataUrl }), timeout: 30000 }),
    publicSettings: () => request('/api/settings'),
    adminAuth: (password) => request('/api/admin/auth', { method: 'POST', body: JSON.stringify({ password }) }),
    changePassword: (oldPassword, newPassword) => request('/api/admin/password', { method: 'POST', body: JSON.stringify({ oldPassword, newPassword }) }),
    adminAds: (status) => request('/api/admin/ads' + (status ? '?status=' + status : '')),
    patchAd: (id, patch) => request('/api/admin/ads/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(patch) }),
    deleteAd: (id) => request('/api/admin/ads/' + encodeURIComponent(id), { method: 'DELETE' }),
    adminSettings: () => request('/api/admin/settings'),
    saveSettings: (settings) => request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settings) }),
    publish: (id, target) => request('/api/admin/publish', { method: 'POST', body: JSON.stringify({ id, target }), timeout: 90000 }),
    testEitaa: (target, chatId) => request('/api/admin/test-eitaa', { method: 'POST', body: JSON.stringify({ target: target || 'channel', chatId: chatId || '' }), timeout: 90000 })
  };
})();
window.DivarApi = DivarApi;
