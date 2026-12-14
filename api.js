/* لایهٔ ارتباط با Worker دیوار شهر
   آدرس Worker از api-config.js (DIVAR_API_CONFIG.baseUrl) یا حافظهٔ مرورگر
   (کلید ds_api_base که پنل مدیریت ست می‌کند) خوانده می‌شود. */
'use strict';

const DivarApi = (() => {
  function base() {
    const stored = localStorage.getItem('ds_api_base');
    if (stored) return stored.replace(/\/+$/, '');
    const config = window.DIVAR_API_CONFIG || {};
    return String(config.baseUrl || '').replace(/\/+$/, '');
  }
  function isConfigured() { return !!base(); }

  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = sessionStorage.getItem('ds_token');
    if (token && path.startsWith('/api/admin')) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base() + path, { ...options, headers });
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
    uploadImage: (dataUrl) => request('/api/upload', { method: 'POST', body: JSON.stringify({ data: dataUrl }) }),
    publicSettings: () => request('/api/settings'),
    adminAuth: (password) => request('/api/admin/auth', { method: 'POST', body: JSON.stringify({ password }) }),
    changePassword: (oldPassword, newPassword) => request('/api/admin/password', { method: 'POST', body: JSON.stringify({ oldPassword, newPassword }) }),
    adminAds: (status) => request('/api/admin/ads' + (status ? '?status=' + status : '')),
    patchAd: (id, patch) => request('/api/admin/ads/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(patch) }),
    deleteAd: (id) => request('/api/admin/ads/' + encodeURIComponent(id), { method: 'DELETE' }),
    adminSettings: () => request('/api/admin/settings'),
    saveSettings: (settings) => request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settings) }),
    publish: (id, target) => request('/api/admin/publish', { method: 'POST', body: JSON.stringify({ id, target }) }),
    testEitaa: (target, chatId) => request('/api/admin/test-eitaa', { method: 'POST', body: JSON.stringify({ target: target || 'channel', chatId: chatId || '' }) })
  };
})();
window.DivarApi = DivarApi;
