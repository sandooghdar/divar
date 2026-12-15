'use strict';
const $=s=>document.querySelector(s);
const FA='۰۱۲۳۴۵۶۷۸۹';
const faNum=n=>Number(n||0).toLocaleString('fa-IR');
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

/* ---------- JSONBin ---------- */
const JSONBIN_KEY='$2a$10$hczkBlMuKNZWA7/Cz7kGe.pbNzs2dCC/.F5i.QYiDOE1MJe57jnJW';
const JSONBIN_BIN='6b1bc1ee9ae09061bba726a4';
const JSONBIN_URL='https://api.jsonbin.io/v3/b/'+JSONBIN_BIN;
const CATS={vehicles:'خودرو',estate:'املاک',digital:'کالای دیجیتال',business:'کسب‌وکار',jobs:'استخدام',other:'متفرقه'};
const catOf=c=>CATS[c]||'متفرقه';
const DAY=864e5;
function timeAgo(t){const d=Math.floor((Date.now()-t)/DAY);if(d<=0)return 'امروز';if(d===1)return 'دیروز';if(d<7)return faNum(d)+' روز پیش';if(d<30)return faNum(Math.round(d/7))+' هفته پیش';return faNum(Math.round(d/30))+' ماه پیش'}

let rec={ads:[],settings:{}};
/* حالت Worker: وقتی آدرس Worker تنظیم شده باشد، همه‌چیز (آگهی‌ها، تنظیمات، عکس‌ها)
   در D1 و KV کلودفلر ذخیره می‌شود؛ در غیر این صورت مسیر قدیمی JSONBin استفاده می‌شود. */
const W=()=>!!(window.DivarApi&&DivarApi.isConfigured());
function apiErrorDetail(e){
  const status=Number(e&&e.status);
  const message=(e&&e.message)||'خطای نامشخص';
  const endpoint=W()?' — '+DivarApi.base():'';
  return (status?'HTTP '+status+': ':'')+message+endpoint;
}
async function fetchRec(){
  if(W()){
    const [adsRes,setRes]=await Promise.all([DivarApi.adminAds('all'),DivarApi.adminSettings()]);
    rec={
      ads:Array.isArray(adsRes.ads)?adsRes.ads:[],
      settings:(setRes.settings&&typeof setRes.settings==='object')?setRes.settings:{}
    };
    recCacheSave();
    return;
  }
  const rac=new AbortController();
  const rtm=setTimeout(()=>rac.abort(),15000);
  let r;
  try{r=await fetch(JSONBIN_URL+'/latest',{headers:{'X-Master-Key':JSONBIN_KEY},signal:rac.signal})}
  finally{clearTimeout(rtm)}
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  rec={
    ads:Array.isArray(d.record&&d.record.ads)?d.record.ads:[],
    settings:(d.record&&d.record.settings&&typeof d.record.settings==='object')?d.record.settings:{}
  };
  recCacheSave();
}
async function putRec(){
  if(W()){await DivarApi.saveSettings(rec.settings);return}
  const r=await fetch(JSONBIN_URL,{
    method:'PUT',
    headers:{'Content-Type':'application/json','X-Master-Key':JSONBIN_KEY},
    body:JSON.stringify({ads:rec.ads,settings:rec.settings})
  });
  if(!r.ok)throw new Error('HTTP '+r.status);
}

/* ---------- toast ---------- */
let toastTimer;
let eitaaPublishing=false;
function toast(msg){
  $('#toast').textContent=msg;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2800);
}

/* ---------- نشانگر اتصال و نسخهٔ پشتیبان پنل ----------
   در قطعیِ سرور، آخرین دادهٔ سالم از حافظهٔ مرورگر خوانده می‌شود و نوار هشدار
   بالای پنل می‌نشیند تا دادهٔ کهنه به‌جای دادهٔ واقعی و بی‌نام دیده نشود. */
function netBar(ok,msg){
  const b=$('#netBar');if(!b)return;
  if(ok){b.hidden=true;return}
  b.textContent=msg||'اتصال به سرور برقرار نیست — داده‌های زیر آخرین نسخهٔ ذخیره‌شده است و ممکن است قدیمی باشد.';
  b.hidden=false;
}
function recCache(){
  try{const c=JSON.parse(localStorage.getItem('ds_admin_rec'));return (c&&Array.isArray(c.ads))?c:null}
  catch(e){return null}
}
function recCacheSave(){
  try{localStorage.setItem('ds_admin_rec',JSON.stringify({ads:rec.ads,settings:rec.settings,at:Date.now()}))}catch(e){}
}

/* پیش‌نویس محلی تنظیمات: وقتی سرور در دسترس نیست، تنظیمات همین‌جا می‌مانند
   و با برگشتن اتصال خودکار به سرور فرستاده می‌شوند. */
function localSet(){
  try{return JSON.parse(localStorage.getItem('ds_admin_set')||'{}')}catch(e){return{}}
}
function localSetSave(s){
  try{localStorage.setItem('ds_admin_set',JSON.stringify(s||{}))}catch(e){}
}
/* فیلدهای خالی سرور را از پیش‌نویس محلی پر می‌کند؛ مقدار سرور هیچ‌وقت بازنویسی نمی‌شود */
function mergeLocalIntoRec(){
  const d=localSet();let changed=false;
  for(const k of ['siteTitle','eitaaUrl','welcome','eitaaToken','eitaaChatId','eitaaGroupId','relayUrl','imgbbKey']){
    if(d[k]&&!String(rec.settings[k]||'').trim()){rec.settings[k]=d[k];changed=true}
  }
  for(const k of ['eitaaToChannel','eitaaToGroup','autoPost']){
    if(d[k]!==undefined&&rec.settings[k]===undefined){rec.settings[k]=d[k];changed=true}
  }
  return changed;
}

/* ---------- password --------- */
const DEFAULT_PASS='divar1405';
async function sha(s){
  const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function tryLogin(p){
  if(W()){
    try{
      const r=await DivarApi.adminAuth(p);
      if(r&&r.token){sessionStorage.setItem('ds_token',r.token);return true}
      return false;
    }catch(e){
      /* خطای شبکه/مهلت اتصال را بالا می‌فرستیم تا پیام درست نشان داده شود، نه «رمز درست نیست» */
      if(e&&e.status===0)throw e;
      return false;
    }
  }
  const h=await sha(p);
  let target;
  try{
    await fetchRec();
    target=rec.settings.passHash||await sha(DEFAULT_PASS);
  }catch(e){
    target=await sha(DEFAULT_PASS);   // بدون اتصال: فقط رمز پیش‌فرض
  }
  return h===target;
}

/* ---------- status helpers ---------- */
const stOf=a=>a.status||'approved';
const ST_LABEL={pending:'در انتظار تایید',approved:'تاییدشده',rejected:'ردشده'};
const ST_CLASS={pending:'st-pending',approved:'st-approved',rejected:'st-rejected'};

/* ---------- render ---------- */
let filter='all',catFilter='all';
function adImg(a){
  if(window.DivarApi&&DivarApi.isConfigured())return DivarApi.resolveImage(a);
  return a.image||'';
}
function adRow(a){
  const st=stOf(a);
  let acts='';
  if(st!=='approved')acts+=`<button class="btn btn-primary btn-sm" data-act="approve" data-id="${a.id}">تایید</button>`;
  if(st!=='rejected')acts+=`<button class="btn btn-ghost btn-sm" data-act="reject" data-id="${a.id}">رد</button>`;
  if(st==='approved')acts+=`<button class="btn btn-ghost btn-sm" data-act="send" data-id="${a.id}">ارسال به ایتا</button>`;
  acts+=`<button class="btn btn-ghost btn-sm" data-act="edit" data-id="${a.id}">ویرایش</button>`;
  acts+=`<button class="btn btn-danger btn-sm" data-act="del" data-id="${a.id}">حذف</button>`;
  const img=adImg(a);
  return `<div class="adrow${img?'':' noimg'}">
    ${img?`<img class="ad-thumb" src="${esc(img)}" alt="" loading="lazy">`:''}
    <div class="ad-main">
      <div class="ad-top"><span class="ad-title">${esc(a.title)}</span><span class="status ${ST_CLASS[st]}">${ST_LABEL[st]}</span></div>
      <div class="ad-meta">
        <span>${esc(catOf(a.cat))}</span><span>${esc(a.price||'')}</span>
        <span>${timeAgo(a.created)}</span>
        <span dir="ltr">${esc(a.phone||'')}</span>
      </div>
      <div class="ad-desc">${esc(a.desc||'')}</div>
    </div>
    <div class="ad-actions">${acts}</div>
  </div>`;
}
function renderDash(){
  const ads=rec.ads;
  $('#kTotal').textContent=faNum(ads.length);
  $('#kPend').textContent=faNum(ads.filter(a=>stOf(a)==='pending').length);
  $('#kOk').textContent=faNum(ads.filter(a=>stOf(a)==='approved').length);
  $('#kRej').textContent=faNum(ads.filter(a=>stOf(a)==='rejected').length);
  const pend=ads.filter(a=>stOf(a)==='pending').sort((a,b)=>b.created-a.created).slice(0,5);
  $('#dashPend').innerHTML=pend.length?pend.map(a=>`
    <div class="adrow">
      <div class="ad-main">
        <div class="ad-title">${esc(a.title)}</div>
        <div class="ad-meta"><span>${esc(catOf(a.cat))}</span><span>${timeAgo(a.created)}</span></div>
      </div>
      <div class="ad-actions">
        <button class="btn btn-primary btn-sm" data-act="approve" data-id="${a.id}">تایید</button>
        <button class="btn btn-danger btn-sm" data-act="del" data-id="${a.id}">حذف</button>
      </div>
    </div>`).join(''):'<div class="empty">آگهی در انتظار تاییدی نیست.</div>';
}
function renderAds(){
  const q=($('#adq').value||'').trim();
  let list=rec.ads.filter(a=>filter==='all'||stOf(a)===filter);
  if(catFilter!=='all')list=list.filter(a=>a.cat===catFilter);
  if(q)list=list.filter(a=>(a.title+' '+a.desc+' '+catOf(a.cat)).includes(q));
  list.sort((a,b)=>b.created-a.created);
  if(list.length){$('#adList').innerHTML=list.map(adRow).join('');return}
  /* حالت خالی: دلیلش را روشن بگوییم، نه فقط یک صفحهٔ بی‌خبر */
  const nb=$('#netBar');
  const offline=nb&&!nb.hidden;
  $('#adList').innerHTML='<div class="empty">'+
    (offline
      ?'فهرست آگهی‌ها خالی نشان داده می‌شود چون اتصال به سرور برقرار نیست و نسخهٔ ذخیره‌شده‌ای هم در این مرورگر نیست. با برگشتن اتصال، تایمر خودکار دوباره می‌خواند.'
      :'آگهی‌ای با این فیلتر پیدا نشد.')+
    '</div>';
}
function renderSettings(){
  const d=localSet();
  try{$('#sApiBase').value=localStorage.getItem('ds_api_base')||d.apiBase||''}catch(e){}
  $('#sTitle').value=rec.settings.siteTitle||d.siteTitle||'';
  $('#sEitaa').value=rec.settings.eitaaUrl||d.eitaaUrl||'';
  $('#sWelcome').value=rec.settings.welcome||d.welcome||'';
  $('#sEitaaToken').value=rec.settings.eitaaToken||d.eitaaToken||'';
  $('#sEitaaChat').value=rec.settings.eitaaChatId||d.eitaaChatId||'';
  $('#sEitaaGroup').value=rec.settings.eitaaGroupId||d.eitaaGroupId||'';
  $('#sToChannel').checked=rec.settings.eitaaToChannel!==undefined?!!rec.settings.eitaaToChannel:(d.eitaaToChannel!==undefined?!!d.eitaaToChannel:!!(rec.settings.eitaaChatId||d.eitaaChatId||'').trim());
  $('#sToGroup').checked=rec.settings.eitaaToGroup!==undefined?!!rec.settings.eitaaToGroup:!!d.eitaaToGroup;
  $('#sRelay').value=rec.settings.relayUrl||d.relayUrl||'';
  $('#sImgbb').value=rec.settings.imgbbKey||d.imgbbKey||'';
  $('#sAutoPost').checked=rec.settings.autoPost!==undefined?!!rec.settings.autoPost:!!d.autoPost;
}

/* ---------- actions ---------- */
const byId=id=>rec.ads.find(a=>a.id===id);
async function mutate(fn,msg,ad){
  try{
    fn();
    if(W()){
      if(ad)await DivarApi.patchAd(ad.id,ad);
      await putRec();
    }else{
      await putRec();
    }
    toast(msg);
    renderDash();renderAds();
  }catch(e){toast('ذخیره نشد؛ اتصال را بررسی کن')}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=byId(b.dataset.id);if(!a)return;
  const act=b.dataset.act;
  if(act==='send'){
    if(eitaaPublishing)return;
    eitaaPublishing=true;
    b.disabled=true;
    try{
      toast('در حال ارسال به ایتا…');
      if(W()){
        await DivarApi.publish(a.id);
        toast('آگهی در ایتا منتشر شد');
      }else{
        const r=await eitaaSend(adText(a),adImg(a));
        toast(r.ok?(r.unconfirmed?'ارسال شد (تأیید تحویل از سرور ممکن نیست)؛ کانال را ببینید':'آگهی در ایتا منتشر شد'):'ارسال نشد: '+r.reason);
      }
    }catch(e){toast('ارسال نشد: '+(e&&e.message?e.message:'اتصال را بررسی کن'))}
    finally{eitaaPublishing=false;b.disabled=false}
    return;
  }
  if(act==='approve'){
    a.status='approved';
    try{
      if(W())await DivarApi.patchAd(a.id,{status:'approved'});
      else await putRec();
      toast('آگهی تایید شد');
      renderDash();renderAds();
      if(rec.settings.autoPost){
        toast('در حال انتشار در ایتا…');
        eitaaPublishing=true;
        try{
          if(W()){
            await DivarApi.publish(a.id);
            toast('آگهی در ایتا منتشر شد');
          }else{
            const r=await eitaaSend(adText(a),adImg(a));
            toast(r.ok?'آگهی در ایتا منتشر شد':'انتشار در ایتا ناموفق: '+r.reason);
          }
        }finally{eitaaPublishing=false}
      }
    }catch(e){toast('ذخیره نشد؛ اتصال را بررسی کن')}
  }
  if(act==='reject')mutate(()=>{a.status='rejected'},'آگهی رد شد',a);
  if(act==='del'){
    if(confirm('این آگهی برای همیشه حذف شود؟')){
      if(W()){
        try{
          await DivarApi.deleteAd(a.id);
          rec.ads=rec.ads.filter(x=>x.id!==a.id);
          toast('آگهی حذف شد');
          renderDash();renderAds();
        }catch(e){toast('حذف نشد؛ اتصال را بررسی کن')}
      }else{
        mutate(()=>{rec.ads=rec.ads.filter(x=>x.id!==a.id)},'آگهی حذف شد');
      }
    }
  }
  if(act==='edit')openEdit(a);
});

/* edit modal */
let editId=null;
function openEdit(a){
  editId=a.id;
  $('#eTitle').value=a.title||'';$('#ePrice').value=a.price||'';
  $('#ePhone').value=a.phone||'';$('#eDesc').value=a.desc||'';
  $('#editOv').classList.add('show');
}
$('#eCancel').addEventListener('click',()=>$('#editOv').classList.remove('show'));
$('#editOv').addEventListener('click',e=>{if(e.target.id==='editOv')$('#editOv').classList.remove('show')});
$('#eSave').addEventListener('click',()=>{
  const a=byId(editId);if(!a)return;
  a.title=$('#eTitle').value.trim()||a.title;
  a.price=$('#ePrice').value.trim();
  a.phone=$('#ePhone').value.trim();
  a.desc=$('#eDesc').value.trim();
  $('#editOv').classList.remove('show');
  mutate(()=>{},'آگهی ویرایش شد',a);
});

/* tabs */
$('#tabs').addEventListener('click',e=>{
  const t=e.target.closest('.tab');if(!t)return;
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===t));
  ['dash','ads','set','keys'].forEach(id=>$('#tab-'+id).hidden=id!==t.dataset.tab);
  if(t.dataset.tab==='keys')renderVault();
});
$('#adq').addEventListener('input',renderAds);
/* آکاردئون دسته‌بندی‌ها در تب آگهی‌ها */
$('#catAccHead').addEventListener('click',()=>{
  const body=$('#catAccBody');
  body.hidden=!body.hidden;
  $('#catAcc').classList.toggle('open',!body.hidden);
});
(function buildCatChips(){
  const box=$('#catChips');
  box.innerHTML='<button class="fchip active" data-cat="all">همه</button>'+Object.entries(CATS).map(([k,v])=>`<button class="fchip" data-cat="${k}">${v}</button>`).join('');
  box.querySelectorAll('.fchip').forEach(c=>c.addEventListener('click',()=>{
    catFilter=c.dataset.cat;
    box.querySelectorAll('.fchip').forEach(x=>x.classList.toggle('active',x===c));
    renderAds();
  }));
})();
document.querySelectorAll('.fchip').forEach(c=>c.addEventListener('click',()=>{
  filter=c.dataset.f;
  document.querySelectorAll('.fchip').forEach(x=>x.classList.toggle('active',x===c));
  renderAds();
}));
/* نشست مدیر منقضی شده: پاک کن و به دروازهٔ ورود برگرد */
function backToGate(){
  sessionStorage.removeItem('ds_admin');
  sessionStorage.removeItem('ds_token');
  $('#app').hidden=true;
  $('#gate').style.display='';
}

$('#reloadBtn').addEventListener('click',async()=>{
  try{
    await fetchRec();
    if(mergeLocalIntoRec()){try{await putRec()}catch(e){}}
    netBar(true);renderDash();renderAds();renderSettings();toast('به‌روز شد');
  }catch(e){
    if(W()&&e&&e.status===401){backToGate();toast('نشست مدیریت منقضی شده؛ دوباره وارد شو');return}
    const detail=apiErrorDetail(e);
    netBar(false,'به‌روزرسانی ناموفق بود: '+detail);
    toast('دریافت آگهی‌ها ناموفق بود: '+detail);
  }
});

/* ---------- eitaa ---------- */
function adText(a){
  const link=location.href.replace(/admin\.html.*$/,'');
  return '📢 '+a.title+'\n💰 '+a.price+'\n\n'+a.desc+'\n\n🔗 مشاهده و تماس:\n'+link;
}
/* ارسال مستقیم به ایتایار بدون CORS:
   eitaayar.ir سرور ایرانی است و درخواستِ ساده (بدون پیش‌درخواست) از اینترنت ایران رد می‌شود؛
   مرورگر فقط پاسخ را نمی‌خواند. اگر fetch جواب داد، درخواست به سرور رسیده است. */
function noCorsSend(token,chatId,text){
  return new Promise(res=>{
    try{
      const t=setTimeout(()=>res(false),9000);
      const done=v=>{clearTimeout(t);res(v)};
      /* توکن همان‌طور که هست در مسیر می‌رود؛ کدگذاری کدون توکن (%) باعث خطای توکن در سرور می‌شد */
      const base='https://eitaayar.ir/api/'+encodeURI(token)+'/sendMessage';
      const b=new URLSearchParams({chat_id:chatId,text:String(text).slice(0,4000)});
      fetch(base,{method:'POST',mode:'no-cors',body:b})
        .then(()=>done(true))
        .catch(()=>fetch(base+'?'+b.toString(),{method:'GET',mode:'no-cors'}).then(()=>done(true)).catch(()=>done(false)));
    }catch(e){res(false)}
  });
}
/* گرفتن عکس آگهی به‌صورت Blob برای پیوست؛ با مهلت ۷ ثانیه تا imgbb کند کل ارسال را نگه ندارد */
async function fetchBlob(url){
  try{
    const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),7000);
    const r=await fetch(url,{mode:'cors',signal:ac.signal});
    clearTimeout(tm);
    if(!r.ok)return null;
    return await r.blob();
  }catch(e){return null}
}
/* ارسال عکس با متد sendFile؛ multipart درخواستِ ساده است و پیش‌درخواست نمی‌خواهد */
function noCorsSendFile(token,chatId,caption,blob){
  return new Promise(res=>{
    try{
      const t=setTimeout(()=>res(false),12000);
      const done=v=>{clearTimeout(t);res(v)};
      const fd=new FormData();
      fd.append('chat_id',chatId);
      fd.append('caption',String(caption).slice(0,1000));
      fd.append('file',blob,'ad.jpg');
      fetch('https://eitaayar.ir/api/'+encodeURI(token)+'/sendFile',{method:'POST',mode:'no-cors',body:fd})
        .then(()=>done(true)).catch(()=>done(false));
    }catch(e){res(false)}
  });
}
/* مقصدهای انتخاب‌شده: کانال و/یا گروه (سازگار با تنظیمات قدیمی که فقط کانال داشت) */
function eitaaTargets(s){
  const t=[];
  const toC=s.eitaaToChannel!==undefined?!!s.eitaaToChannel:!!(s.eitaaChatId||'').trim();
  const toG=s.eitaaToGroup!==undefined?!!s.eitaaToGroup:!!(s.eitaaGroupId||'').trim();
  if(toC&&(s.eitaaChatId||'').trim())t.push((s.eitaaChatId||'').trim());
  if(toG&&(s.eitaaGroupId||'').trim())t.push((s.eitaaGroupId||'').trim());
  return t;
}
async function eitaaSendOne(chatId,text,photoUrl){
  const s=rec.settings;
  /* عکس: فقط با پیوست واقعی (multipart)؛ اگر عکس پیوست نشد، متن آگهی از راه معمول می‌رود.
     عکسِ داخل خود آگهی (data:) به Blob تبدیل می‌شود؛ imgbb کند یا مسدود، ارسال را نگه نمی‌دارد. */
  if(photoUrl&&s.eitaaToken){
    let blob=null;
    if(photoUrl.startsWith('data:')){
      try{blob=await (await fetch(photoUrl)).blob()}catch(e){blob=null}
    }else{
      blob=await fetchBlob(photoUrl);
    }
    if(blob&&await noCorsSendFile(s.eitaaToken,chatId,text,blob))return{ok:true,unconfirmed:true};
  }
  /* ۱) رله (در صورت تعیین) با مهلت ۷ ثانیه */
  if(s.relayUrl){
    try{
      const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),7000);
      const r=await fetch(s.relayUrl.replace(/\/+$/,'').replace(/\/send$/,'')+'/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text}),signal:ac.signal});
      clearTimeout(tm);
      const d=await r.json().catch(()=>null);
      if(r.ok&&d&&d.ok===true)return{ok:true};
    }catch(e){/* رله پاسخ نداد؛ راه بعدی */}
  }
  /* ۲) مستقیم بدون CORS (سریع‌ترین راه در ایران) */
  if(s.eitaaToken){
    const sent=await noCorsSend(s.eitaaToken,chatId,text);
    if(sent)return{ok:true,unconfirmed:true};
  }
  /* ۳) مستقیم با CORS (فقط وقتی مرورگر اجازهٔ خواندن پاسخ دهد) */
  if(s.eitaaToken){
    try{
      const r=await fetch('https://eitaayar.ir/api/'+encodeURIComponent(s.eitaaToken)+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text})});
      const d=await r.json().catch(()=>null);
      if(r.ok&&d&&d.ok===true)return{ok:true};
      return{ok:false,reason:d&&d.description?d.description:'پاسخ ناموفق (کد '+r.status+')'};
    }catch(e){}
  }
  return{ok:false,reason:'اتصال به ایتایار از طریق مرورگر برقرار نشد؛ رله یا هاست ایرانی لازم است'};
}
async function eitaaSend(text,photoUrl){
  const s=rec.settings;
  const targets=eitaaTargets(s);
  if(!targets.length)return{ok:false,reason:'مقصدی انتخاب نشده؛ شناسهٔ کانال یا گروه را ذخیره و تیک انتشار را بزن'};
  let okAny=false,unconf=false;
  for(const c of targets){
    const r=await eitaaSendOne(c,text,photoUrl);
    if(r.ok){okAny=true;if(r.unconfirmed)unconf=true}
  }
  return okAny?(unconf?{ok:true,unconfirmed:true}:{ok:true}):{ok:false,reason:'اتصال به ایتایار از طریق مرورگر برقرار نشد؛ رله یا هاست ایرانی لازم است'};
}
$('#healthBtn').addEventListener('click',async()=>{
  if(!W()){toast('اول آدرس Worker را در تنظیمات بگذار و ذخیره کن');return}
  toast('در حال بررسی سرور…');
  try{
    const h=await DivarApi.health();
    if(h.db==='ok'&&h.kv==='ok'){toast('سرور سالم است؛ D1 و KV هر دو متصل‌اند');return}
    const parts=[];
    if(h.db!=='ok')parts.push('D1: '+(h.dbError||h.db));
    if(h.kv!=='ok')parts.push('KV: '+(h.kvError||h.kv));
    toast(parts.join(' | '));
  }catch(e){toast('پاسخ از سرور نرسید: '+((e&&e.message)||'خطای شبکه'))}
});
$('#testSend').addEventListener('click',async()=>{
  toast('در حال ارسال…');
  /* حالت ورکر: ارسال آزمایشی سمت سرور انجام می‌شود (توکن در متغیر EITAA_BOT_TOKEN ورکر است) */
  if(W()){
    try{
      const s=rec.settings||{};
      const toC=s.eitaaToChannel!==undefined?!!s.eitaaToChannel:!!(s.eitaaChatId||'').trim();
      const toG=s.eitaaToGroup!==undefined?!!s.eitaaToGroup:!!(s.eitaaGroupId||'').trim();
      const targets=[];
      if(toC&&(s.eitaaChatId||'').trim())targets.push('channel');
      if(toG&&(s.eitaaGroupId||'').trim())targets.push('group');
      if(!targets.length)targets.push('channel');
      const parts=[];
      for(const t of targets){
        try{const r=await DivarApi.testEitaa(t);parts.push(t==='channel'?'کانال':'گروه'+': '+(r&&r.ok?'موفق ✅':'ناموفق — '+failReason(r)))}
        catch(e){parts.push((t==='channel'?'کانال':'گروه')+': '+e.message)}
      }
      toast(parts.join(' | '));
    }catch(e){toast('ارسال نشد: '+e.message)}
    return;
  }
  const r=await eitaaSend('پیام آزمایشی از پنل مدیریت دیوار شهر ✅');
  toast(r.ok?(r.unconfirmed?'ارسال شد (تأیید تحویل از سرور ممکن نیست)؛ کانال را ببینید':'ارسال شد؛ کانال را ببینید'):'ارسال نشد: '+r.reason);
});
/* استخراج دلیل ناموفق بودن از پاسخ خام ایتایار */
function failReason(r){
  const d=r&&r.data;
  const code=d&&d.error_code,desc=String((d&&(d.description||d.error))||'');
  if(code===401||/unauthorized/i.test(desc))return 'توکن ایتایار نامعتبر است (401). توکن باید «API Token» از eitaayar.ir باشد؛ آن را در متغیر EITAA_BOT_TOKEN ورکر بگذار و کش مرورگر را پاک کن.';
  if(/chat not found/i.test(desc))return 'ایتا این شناسه را پیدا نکرد (chat not found)؛ فرمت شناسهٔ کانال/گروه را در تنظیمات چک کن.';
  if(d&&d.description)return d.description+(d.error_code?' ('+d.error_code+')':'');
  if(d)return 'پاسخ ایتا: '+JSON.stringify(d).slice(0,120);
  return 'پاسخی از سرور ایتا نرسید';
}
/* آزمایش سمت ورکر: پاسخ خام ایتایار به‌صورت توست نمایش داده می‌شود */
async function diagWorker(target,label){
  toast('در حال آزمایش '+label+'…');
  try{
    const r=await DivarApi.testEitaa(target);
    toast(r&&r.ok?label+' موفق ✅':label+' ناموفق — '+failReason(r));
  }catch(e){toast(label+' — '+e.message)}
}
/* عیب‌یابی: باز کردن مستقیم API در تب جدید؛ پاسخ خام سرور دیده می‌شود */
$('#diagToken').addEventListener('click',()=>{
  if(W()){diagWorker('getMe','بررسی توکن');return}
  const t=(rec.settings.eitaaToken||'').trim();
  if(!t){toast('اول توکن را در تنظیمات ذخیره کن');return}
  window.open('https://eitaayar.ir/api/'+t+'/getMe','_blank');
});
$('#diagSend').addEventListener('click',()=>{
  if(W()){diagWorker('channel','آزمایش کانال');return}
  const s=rec.settings,t=(s.eitaaToken||'').trim(),c=(s.eitaaChatId||'').trim();
  if(!t||!c){toast('اول توکن و شناسهٔ کانال را ذخیره کن');return}
  window.open('https://eitaayar.ir/api/'+t+'/sendMessage?chat_id='+encodeURIComponent(c)+'&text='+encodeURIComponent('آزمایش ارسال از دیوار شهر ✅'),'_blank');
});
$('#diagSendGroup').addEventListener('click',()=>{
  if(W()){diagWorker('group','آزمایش گروه');return}
  const s=rec.settings,t=(s.eitaaToken||'').trim(),c=(s.eitaaGroupId||'').trim();
  if(!t||!c){toast('اول توکن و شناسهٔ گروه را ذخیره کن');return}
  window.open('https://eitaayar.ir/api/'+t+'/sendMessage?chat_id='+encodeURIComponent(c)+'&text='+encodeURIComponent('آزمایش ارسال به گروه از دیوار شهر ✅'),'_blank');
});
/* بعضی APIها گروه را با شناسهٔ منفی می‌شناسند؛ اگر ۵ خطای دسترسی داد، این را امتحان کن */
$('#diagGroupNeg').addEventListener('click',()=>{
  if(W()){diagWorker('groupNeg','آزمایش گروه با شناسهٔ منفی');return}
  const s=rec.settings,t=(s.eitaaToken||'').trim();let c=(s.eitaaGroupId||'').trim();
  if(!t||!c){toast('اول توکن و شناسهٔ گروه را ذخیره کن');return}
  if(!c.startsWith('-'))c='-'+c;
  window.open('https://eitaayar.ir/api/'+t+'/sendMessage?chat_id='+encodeURIComponent(c)+'&text='+encodeURIComponent('آزمایش گروه با شناسهٔ منفی از دیوار شهر ✅'),'_blank');
});
/* مرحلهٔ ۳ و ۴: اگر «chat not found» گرفتی، فرمت شناسه را عوض کن؛ شایع‌ترین علت @ اضافه یا کم است */
$('#diagNoAt').addEventListener('click',()=>{
  if(W()){diagWorker('noAt','آزمایش شناسه بدون @');return}
  const s=rec.settings,t=(s.eitaaToken||'').trim(),c=(s.eitaaChatId||'').trim().replace(/^@/,'');
  if(!t||!c){toast('اول توکن و شناسهٔ کانال را ذخیره کن');return}
  window.open('https://eitaayar.ir/api/'+t+'/sendMessage?chat_id='+encodeURIComponent(c)+'&text='+encodeURIComponent('آزمایش بدون @ از دیوار شهر ✅'),'_blank');
});
$('#diagWithAt').addEventListener('click',()=>{
  if(W()){diagWorker('withAt','آزمایش شناسه با @');return}
  const s=rec.settings,t=(s.eitaaToken||'').trim();let c=(s.eitaaChatId||'').trim();
  if(!t||!c){toast('اول توکن و شناسهٔ کانال را ذخیره کن');return}
  if(!c.startsWith('@'))c='@'+c;
  window.open('https://eitaayar.ir/api/'+t+'/sendMessage?chat_id='+encodeURIComponent(c)+'&text='+encodeURIComponent('آزمایش با @ از دیوار شهر ✅'),'_blank');
});

/* settings save */
$('#saveSet').addEventListener('click',async()=>{
  const ab=$('#sApiBase').value.trim().replace(/\/+$/,'');
  try{
    if(ab)localStorage.setItem('ds_api_base',ab);else localStorage.removeItem('ds_api_base');
  }catch(e){}
  rec.settings.siteTitle=$('#sTitle').value.trim();
  rec.settings.eitaaUrl=$('#sEitaa').value.trim();
  rec.settings.welcome=$('#sWelcome').value.trim();
  rec.settings.eitaaToken=$('#sEitaaToken').value.trim();
  rec.settings.eitaaChatId=$('#sEitaaChat').value.trim();
  rec.settings.eitaaGroupId=$('#sEitaaGroup').value.trim();
  rec.settings.eitaaToChannel=$('#sToChannel').checked;
  rec.settings.eitaaToGroup=$('#sToGroup').checked;
  rec.settings.relayUrl=$('#sRelay').value.trim();
  rec.settings.imgbbKey=$('#sImgbb').value.trim();
  rec.settings.autoPost=$('#sAutoPost').checked;
  /* اول ذخیرهٔ محلی: حتی اگر سرور در دسترس نباشد، تنظیمات از دست نمی‌روند */
  localSetSave(rec.settings);
  try{
    await putRec();
    toast('تنظیمات ذخیره شد');
  }catch(e){
    netBar(false);
    toast('تنظیمات در همین مرورگر ذخیره شد؛ ارسال به سرور نشد و با برگشتن اتصال خودکار فرستاده می‌شود');
  }
});

/* password change */
$('#savePass').addEventListener('click',async()=>{
  const o=$('#pOld').value,n=$('#pNew').value,n2=$('#pNew2').value;
  if(n.length<8){toast('رمز جدید حداقل ۸ کاراکتر باشد');return}
  if(n!==n2){toast('تکرار رمز با رمز جدید یکسان نیست');return}
  if(W()){
    try{
      await DivarApi.changePassword(o,n);
      toast('رمز تغییر کرد');
      ['pOld','pNew','pNew2'].forEach(i=>$('#'+i).value='');
    }catch(e){toast('تغییر رمز نشد: '+(e&&e.message?e.message:'اتصال را بررسی کن'))}
    return;
  }
  const ok=await tryLogin(o);
  if(!ok){toast('رمز فعلی درست نیست');return}
  rec.settings.passHash=await sha(n);
  try{await putRec();toast('رمز تغییر کرد');['pOld','pNew','pNew2'].forEach(i=>$('#'+i).value='')}
  catch(e){toast('ذخیره نشد؛ اتصال را بررسی کن')}
});

/* ---------- vault ---------- */
function vault(){try{return JSON.parse(localStorage.getItem('ds_vault'))||[]}catch(e){return[]}}
function vaultSave(v){try{localStorage.setItem('ds_vault',JSON.stringify(v))}catch(e){}}
let reveal={};
function renderVault(){
  const v=vault();
  $('#vaultList').innerHTML=v.length?v.map(x=>`
    <div class="vrow">
      <div class="vbody">
        <div class="vname">${esc(x.name)}</div>
        <div class="vval">${reveal[x.id]?esc(x.value):esc(x.value.slice(0,6))+'••••••••'}</div>
      </div>
      <button class="btn btn-ghost btn-sm" data-v="reveal" data-id="${x.id}">${reveal[x.id]?'مخفی':'نمایش'}</button>
      <button class="btn btn-ghost btn-sm" data-v="copy" data-id="${x.id}">کپی</button>
      <button class="btn btn-danger btn-sm" data-v="del" data-id="${x.id}">حذف</button>
    </div>`).join(''):'<div class="empty">هنوز کلیدی ذخیره نشده.</div>';
}
$('#vaultList').addEventListener('click',async e=>{
  const b=e.target.closest('[data-v]');if(!b)return;
  const v=vault(),x=v.find(y=>y.id===b.dataset.id);if(!x)return;
  const act=b.dataset.v;
  if(act==='reveal'){reveal[x.id]=!reveal[x.id];renderVault()}
  if(act==='copy'){try{await navigator.clipboard.writeText(x.value);toast('کپی شد')}catch(err){toast('کپی نشد')}}
  if(act==='del'){vaultSave(v.filter(y=>y.id!==x.id));renderVault();toast('حذف شد')}
});
$('#vAdd').addEventListener('click',()=>{
  const name=$('#vName').value.trim(),val=$('#vVal').value.trim();
  if(!name||!val){toast('نام و مقدار را وارد کنید');return}
  const v=vault();v.push({id:'k'+Date.now(),name,value:val});vaultSave(v);
  $('#vName').value='';$('#vVal').value='';renderVault();toast('ذخیره شد');
});
/* بار اول: کلیدهای JSONBin را در گاوصندوق می‌گذارد */
(function seedVault(){
  if(!localStorage.getItem('ds_vault')){
    vaultSave([
      {id:'k1',name:'JSONBin Master Key',value:JSONBIN_KEY},
      {id:'k2',name:'JSONBin Bin ID',value:JSONBIN_BIN},
    ]);
  }
})();

/* ---------- theme ---------- */
function applyTheme(t){
  document.documentElement.dataset.theme=t;
  $('#themeIc').parentElement.innerHTML=t==='light'
    ?'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'
    :'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>';
  try{localStorage.setItem('ds_admin_theme',t)}catch(e){}
}
$('#themeBtn').addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='light'?'dark':'light'));

/* ---------- login / init ---------- */
async function enter(){
  try{
    await fetchRec();
    /* اگر تنظیماتی آفلاین ذخیره شده بود و روی سرور خالی بود، حالا خودکار برود */
    if(mergeLocalIntoRec()){try{await putRec()}catch(e){}}
    netBar(true);
  }catch(e){
    if(W()&&e&&e.status===401){
      /* نشست Worker منقضی شده؛ دوباره به دروازهٔ ورود */
      sessionStorage.removeItem('ds_admin');
      sessionStorage.removeItem('ds_token');
      $('#gate').style.display='';
      return;
    }
    if(!rec.ads.length){
      const c=recCache();
      if(c)rec={ads:c.ads,settings:c.settings||{}};
    }
    netBar(false,'اتصال به سرور برقرار نشد ('+apiErrorDetail(e)+') — داده‌های زیر آخرین نسخهٔ ذخیره‌شده است و ممکن است قدیمی باشد.');
    toast('اتصال به سرور برقرار نشد ('+apiErrorDetail(e)+')؛ تنظیمات و داده‌ها آفلاین نگه داشته می‌شوند');
  }
  $('#gate').style.display='none';
  $('#app').hidden=false;
  renderDash();renderAds();renderSettings();
  /* تازه‌سازی خودکار هر ۳۰ ثانیه تا آگهی‌های تازه بدون رفرش دستی ظاهر شوند */
  if(!window.__dsAutoRefresh){
    window.__dsAutoRefresh=setInterval(async()=>{
      if(document.hidden||eitaaPublishing)return;
      try{
        await fetchRec();
        if(mergeLocalIntoRec()){try{await putRec()}catch(e){}}
        netBar(true);
        renderDash();renderAds();
      }catch(e){
        if(eitaaPublishing)return;
        if(W()&&e&&e.status===401){backToGate();toast('نشست مدیریت منقضی شده؛ دوباره وارد شو');return}
        netBar(false,'اتصال به سرور برقرار نیست ('+apiErrorDetail(e)+') — داده‌های فعلی آخرین نسخهٔ ذخیره‌شده است؛ تایمر بعدی دوباره تلاش می‌کند.');
      }
    },30000);
  }
}
$('#loginBtn').addEventListener('click',async()=>{
  const p=$('#pass').value;
  $('#gateErr').textContent='';
  $('#loginBtn').textContent='در حال بررسی…';
  let ok=false,err='';
  try{ok=await tryLogin(p)}
  catch(e){err=(e&&e.message)||'خطای شبکه'}
  $('#loginBtn').textContent='ورود';
  if(ok){sessionStorage.setItem('ds_admin','1');enter()}
  else $('#gateErr').textContent=err||'رمز درست نیست';
});
$('#pass').addEventListener('keydown',e=>{if(e.key==='Enter')$('#loginBtn').click()});
$('#logoutBtn').addEventListener('click',()=>{
  sessionStorage.removeItem('ds_admin');
  location.reload();
});

applyTheme(localStorage.getItem('ds_admin_theme')||'dark');
if(sessionStorage.getItem('ds_admin'))enter();

