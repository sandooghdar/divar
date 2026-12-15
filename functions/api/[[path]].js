/* پراکسی API دیوار شهر روی Cloudflare Pages
   سایت از pages.dev سرو می‌شود و همین تابع درخواست‌های /api/* را به Worker
   اصلی می‌فرستد. مرورگر کاربر دیگر هرگز با workers.dev حرف نمی‌زند؛ همه‌چیز
   same-origin روی همان دامنهٔ pages.dev است و فیلترینگ/چالشِ workers.dev
   دیگر به سایت و پنل مدیریت ربطی ندارد. */
export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const target = 'https://divar.play-metasats.workers.dev' + url.pathname + url.search;
  return fetch(target, request);
}
