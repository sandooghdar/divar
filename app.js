'use strict';
const $=s=>document.querySelector(s);
const FA='۰۱۲۳۴۵۶۷۸۹', AR='٠١٢٣٤٥٦٧٨٩';
const toEn=s=>String(s).replace(/[۰-۹]/g,d=>FA.indexOf(d)).replace(/[٠-٩]/g,d=>AR.indexOf(d));
const faNum=n=>Number(n||0).toLocaleString('fa-IR');
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

/* ---------- تنظیمات JSONBin (ذخیره‌سازی ابری آگهی‌ها) ---------- */
const JSONBIN_KEY='$2a$10$hczkBlMuKNZWA7/Cz7kGe.pbNzs2dCC/.F5i.QYiDOE1MJe57jnJW'; // کلید Master یا Access از jsonbin.io
const JSONBIN_BIN='6b1bc1ee9ae09061bba726a4';   // شناسهٔ Bin که ساختارش {"ads":[],"settings":{}} است
const JSONBIN_MODE='master';           // 'master' برای Master Key، 'access' برای Access Key
const JSONBIN_URL='https://api.jsonbin.io/v3/b/'+JSONBIN_BIN;
const STORAGE_OK=!!JSONBIN_KEY&&!!JSONBIN_BIN&&!JSONBIN_KEY.startsWith('__')&&!JSONBIN_BIN.startsWith('__');
const binHeader=()=>JSONBIN_MODE==='access'?{'X-Access-Key':JSONBIN_KEY}:{'X-Master-Key':JSONBIN_KEY};

const CATS=[
  {id:'all',label:'همه',icon:'i-grid'},
  {id:'vehicles',label:'خودرو',icon:'i-car'},
  {id:'estate',label:'املاک',icon:'i-home'},
  {id:'digital',label:'کالای دیجیتال',icon:'i-device'},
  {id:'business',label:'کسب‌وکار',icon:'i-store'},
  {id:'jobs',label:'استخدام',icon:'i-brief'},
  {id:'needs',label:'نیازمندها',icon:'i-search'},
  {id:'barter',label:'معاوضه',icon:'i-swap'},
  {id:'other',label:'متفرقه',icon:'i-box'},
];
const catOf=id=>CATS.find(c=>c.id===id)||CATS[CATS.length-1];
/* ایموجی پیش‌فرض هر دسته برای آگهی‌های بدون عکس */
const CAT_EMOJI={vehicles:'🚗',estate:'🏡',digital:'📱',business:'🏪',jobs:'💼',needs:'🔎',barter:'🔄',other:'📦'};
const emojiOf=a=>CAT_EMOJI[a.cat]||'📦';

const DAY=864e5, now=Date.now();
const SAMPLE=[
  {id:'s1',cat:'vehicles',title:'پژو ۲۰۶ مدل ۹۸',price:'۴۵۰٬۰۰۰٬۰۰۰ تومان',phone:'۰۹۱۲۱۱۱۱۱۱۱',desc:'بی‌رنگ، بیمهٔ کامل، لاستیک نو. معاینه فنی دارد.',views:1240,created:now-2*DAY,badge:'urgent',sample:true},
  {id:'s2',cat:'estate',title:'آپارتمان ۸۰ متری، خواب دو',price:'رهن ۵۰۰ میلیون / اجاره ۱۵ میلیون',phone:'۰۹۱۲۲۲۲۲۲۲۲',desc:'طبقهٔ سوم، آسانسور، پارکینگ، نورگیری عالی.',views:870,created:now-4*DAY,badge:'',sample:true},
  {id:'s3',cat:'digital',title:'آیفون ۱۴ پرو ۲۵۶ گیگ',price:'۶۵٬۰۰۰٬۰۰۰ تومان',phone:'۰۹۱۲۳۳۳۳۳۳۳',desc:'در حد نو، همراه جعبه و شارژر. سلامت باتری ۹۸٪.',views:2130,created:now-DAY,badge:'urgent',sample:true},
  {id:'s4',cat:'jobs',title:'استخدام منشی فروشگاه',price:'توافقی',phone:'۰۹۱۲۴۴۴۴۴۴۴',desc:'تمام وقت، منطقهٔ مرکزی، دارای بیمه.',views:540,created:now-6*DAY,badge:'',sample:true},
  {id:'s5',cat:'business',title:'کافهٔ دنج با موقعیت عالی',price:'۸۰۰٬۰۰۰٬۰۰۰ تومان',phone:'۰۹۱۲۵۵۵۵۵۵۵',desc:'در حال فعالیت، مشتری ثابت، تحویل فوری.',views:390,created:now-9*DAY,badge:'',sample:true},
  {id:'s6',cat:'other',title:'دوچرخهٔ کوهستان سایز ۲۶',price:'۱۲٬۰۰۰٬۰۰۰ تومان',phone:'۰۹۱۲۶۶۶۶۶۶۶',desc:'کم‌استفاده و سالم، همراه کلاه و قفل.',views:150,created:now-12*DAY,badge:'',sample:true},
  {id:'s7',cat:'needs',title:'دنبال یک باغچهٔ کوچک برای اجاره',price:'توافقی',phone:'۰۹۱۲۷۷۷۷۷۷۷',desc:'برای کاشت سبزی و صیفی، حوالی روستا، حتی نیم‌پر.',views:75,created:now-3*DAY,badge:'',sample:true},
  {id:'s8',cat:'barter',title:'معاوضه گوسفند با فصل گندم',price:'معاوضه',phone:'۰۹۱۲۸۸۸۸۸۸۸۸',desc:'دو رأس گوسفند در برابر کمک در برداشت گندم.',views:60,created:now-5*DAY,badge:'',sample:true},
];

function load(k,f){try{const v=JSON.parse(localStorage.getItem(k));return v==null?f:v}catch(e){return f}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}

let userAds=load('ds_ads',[]);
let extraViews=load('ds_views',{});
let seenAds=load('ds_seen',[]); /* بازدید یکتا: هر مرورگر برای هر آگهی فقط یک بار شمرده می‌شود */
let favs=load('ds_favs',[]);   /* علاقه‌مندی‌های همین مرورگر */
const state={cat:'all',q:'',list:[],idx:0,timer:null,counted:false,fav:false};

let remoteAds=null;   // آگهی‌های دریافتی از JSONBin
let remoteSettings={}; // تنظیمات سایت از JSONBin
let myPending=[];     // آگهی‌های در انتظار تایید که همین مرورگر ثبت کرده
let outbox=load('ds_outbox',[]);   // آگهی‌هایی که به‌خاطر قطعی اینترنت به سرور نرسیده‌اند و دوباره ارسال می‌شوند
let storageFailed=false;
const isPublic=a=>!a.status||a.status==='approved';
/* آدرس نهایی عکس آگهی: در حالت ورکر از /api/images/:id ، در حالت قدیمی خود رشته */
function resolveImg(a){
  if(a.imageId&&window.DivarApi&&DivarApi.isConfigured())return DivarApi.imageUrl(a.imageId);
  return a.image||'';
}   // آگهی بدون وضعیت = تاییدشده
const allAds=()=>{
  if(STORAGE_OK)return [...(remoteAds||userAds)].filter(isPublic).sort((a,b)=>b.created-a.created);
  return [...userAds,...SAMPLE].sort((a,b)=>b.created-a.created);
};
const visibleAds=()=>[...allAds(),...myPending].sort((a,b)=>b.created-a.created);
const viewsOf=a=>(a.views||0)+(extraViews[a.id]||0);
const isFav=id=>favs.includes(id);
function toggleFav(id){
  if(favs.includes(id))favs=favs.filter(x=>x!==id);
  else favs.push(id);
  save('ds_favs',favs);
}

function timeAgo(t){
  const d=Math.floor((Date.now()-t)/DAY);
  if(d<=0)return 'امروز';
  if(d===1)return 'دیروز';
  if(d<7)return faNum(d)+' روز پیش';
  if(d<30)return faNum(Math.round(d/7))+' هفته پیش';
  return faNum(Math.round(d/30))+' ماه پیش';
}
function badgeHtml(a){
  let h='';
  if(a.status==='pending')h+='<span class="badge soft"><svg class="icon"><use href="#i-clock"/></svg>در انتظار تایید</span>';
  if(a.badge==='urgent')h+='<span class="badge gold"><svg class="icon"><use href="#i-bolt"/></svg>فوری</span>';
  if(a.badge==='new')h+='<span class="badge teal">جدید</span>';
  if(a.cat==='needs')h+='<span class="badge soft"><svg class="icon"><use href="#i-search"/></svg>دنبالش هستم</span>';
  if(a.type==='give')h+='<span class="badge teal">رایگان</span>';
  if(a.type==='loan')h+='<span class="badge soft">امانت</span>';
  if(a.type==='exchange')h+='<span class="badge gold">معاوضه</span>';
  if(a.type==='need')h+='<span class="badge soft">نیاز</span>';
  if(activeSeller(a))h+='<span class="badge teal"><svg class="icon"><use href="#i-check"/></svg>فروشندهٔ فعال</span>';
  if(a.sample)h+='<span class="badge soft">نمونه</span>';
  return h;
}
/* فروشندهٔ فعال: کسی که دو آگهی تاییدشده یا بیشتر با همین شماره دارد */
function activeSeller(a){
  if(a.sample||!a.phone)return false;
  const p=toEn(a.phone);
  return allAds().filter(x=>!x.sample&&toEn(x.phone||'')===p).length>=2;
}

/* ---------- render ---------- */
function renderChips(){
  $('#chips').innerHTML=CATS.map(c=>
    `<button class="chip ${c.id===state.cat?'active':''}" data-cat="${c.id}"><svg class="icon"><use href="#${c.icon}"/></svg>${c.label}</button>`
  ).join('');
}
function renderStories(){
  const top=[...visibleAds()].sort((a,b)=>viewsOf(b)-viewsOf(a)).slice(0,8);
  $('#stories').innerHTML=top.map(a=>
    `<button class="story" data-id="${a.id}"><div class="story-ring"><div class="story-inner"><svg class="icon"><use href="#${catOf(a.cat).icon}"/></svg></div></div><b>${esc(a.title)}</b></button>`
  ).join('');
}
function thumbHtml(a,cls){
  const src=resolveImg(a);
  return `<div class="thumb ${cls||''}">${src
    ?`<img src="${esc(src)}" alt="" loading="lazy">`
    :`<span class="emoji">${emojiOf(a)}</span>`}
    <button class="fav-btn${isFav(a.id)?' on':''}" data-fav="${a.id}" aria-label="افزودن به علاقه‌مندی‌ها"><svg class="icon"><use href="#i-heart"/></svg></button>
  </div>`;
}
function renderGrid(){
  const q=state.q.trim();
  let list=visibleAds().filter(a=>
    (state.cat==='all'||a.cat===state.cat)&&
    (!q||(a.title+' '+a.desc+' '+catOf(a.cat).label).includes(q))
  );
  if(state.fav)list=list.filter(a=>isFav(a.id));
  $('#count').textContent=faNum(list.length)+' آگهی';
  $('#grid').innerHTML=list.length?list.map(a=>`
    <article class="card" data-id="${a.id}">
      ${thumbHtml(a)}
      <div class="cbody">
        <div class="badges">${badgeHtml(a)}</div>
        <h3>${esc(a.title)}</h3>
        ${a.location?`<div class="loc"><svg class="icon"><use href="#i-pin"/></svg>${esc(a.location)}</div>`:''}
        <div class="cmeta">${esc(a.desc)}</div>
        <div class="cprice">${esc(a.price)}</div>
        <div class="cfoot">
          <span class="stat"><svg class="icon"><use href="#i-eye"/></svg>${faNum(viewsOf(a))}</span>
          <span class="stat"><svg class="icon"><use href="#i-clock"/></svg>${timeAgo(a.created)}</span>
        </div>
      </div>
    </article>`).join(''):
    `<div class="empty"><svg class="icon"><use href="#i-search"/></svg><div>${state.fav?'هنوز چیزی به علاقه‌مندی‌ها اضافه نکرده‌ای.':'آگهی‌ای با این مشخصات پیدا نشد.'}</div></div>`;
  $('#grid').querySelectorAll('.fav-btn').forEach(b=>b.addEventListener('click',e=>{
    e.stopPropagation();
    toggleFav(b.dataset.fav);
    b.classList.toggle('on',isFav(b.dataset.fav));
    if(state.fav)renderGrid();
  }));
}


/* ---------- پربازدیدها (کاروسل) ---------- */
function renderFeatured(){
  const wrap=$('#featured');if(!wrap)return;
  const ads=visibleAds().slice().sort((x,y)=>viewsOf(y)-viewsOf(x)).slice(0,8);
  if(!ads.length){wrap.hidden=true;return}
  wrap.hidden=false;
  $('#featRow').innerHTML=ads.map(a=>`
    <article class="card feat-card" data-id="${a.id}">
      ${thumbHtml(a,'fthumb')}
      <div class="cbody">
        <div class="badges">${badgeHtml(a)}</div>
        <h3>${esc(a.title)}</h3>
        <div class="cprice">${esc(a.price)}</div>
        <div class="cfoot"><span class="stat"><svg class="icon"><use href="#i-eye"/></svg>${faNum(viewsOf(a))}</span></div>
      </div>
    </article>`).join('');
  $('#featRow').querySelectorAll('.feat-card').forEach(el=>el.addEventListener('click',e=>{
    if(e.target.closest('.fav-btn'))return;
    openStory(el.dataset.id);
  }));
  $('#featRow').querySelectorAll('.fav-btn').forEach(b=>b.addEventListener('click',e=>{
    e.stopPropagation();
    toggleFav(b.dataset.fav);
    b.classList.toggle('on',isFav(b.dataset.fav));
  }));
}
function featScroll(dir){
  const row=$('#featRow');if(!row)return;
  row.scrollBy({left:dir*(row.clientWidth*0.8),behavior:'smooth'});
}

/* ---------- نیازمندها با تطبیق ---------- */
function wordsOf(t){return String(t||'').toLocaleLowerCase('fa').replace(/[\u064B-\u065F]/g,'').split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1)}
function matchesFor(need,ads){
  const nw=new Set(wordsOf(need.title));
  if(!nw.size)return[];
  return ads.filter(a=>a.id!==need.id&&a.cat!=='needs'&&a.status!=='rejected').map(a=>{
    const aw=new Set(wordsOf(a.title+' '+a.desc));
    const hit=[...nw].filter(w=>aw.has(w)).length;
    return{a,hit};
  }).filter(x=>x.hit>0).sort((x,y)=>y.hit-x.hit).slice(0,3).map(x=>x.a);
}
function renderNeeds(){
  const wrap=$('#needsSec');if(!wrap)return;
  /* فرم نیاز همیشه دیده می‌شود؛ لیست نیازها زیر آن */
  wrap.hidden=false;
  const all=visibleAds();
  const needs=all.filter(a=>a.cat==='needs');
  $('#needsList').innerHTML=needs.length?needs.map(n=>{
    const m=matchesFor(n,all);
    return `<article class="card need-card" data-id="${n.id}">
      <div class="cbody">
        <div class="badges">${badgeHtml(n)}</div>
        <h3>${esc(n.title)}</h3>
        ${n.desc?`<div class="cmeta">${esc(n.desc)}</div>`:''}
        ${m.length?`<div class="need-matches"><b>پیشنهاد برای این نیاز:</b>${m.map(x=>`<button class="chip mini match-chip" data-id="${x.id}">${esc(x.title)}</button>`).join('')}</div>`:''}
      </div>
    </article>`;
  }).join(''):`<div class="empty small">هنوز نیازی ثبت نشده؛ اولین نفر باش!</div>`;
  $('#needsList').querySelectorAll('.need-card').forEach(el=>el.addEventListener('click',e=>{
    if(e.target.closest('.match-chip'))return;
    openStory(el.dataset.id);
  }));
  $('#needsList').querySelectorAll('.match-chip').forEach(el=>el.addEventListener('click',e=>{
    e.stopPropagation();openStory(el.dataset.id);
  }));
}

/* ---------- راهنمای اعتماد ---------- */
function renderTrust(){
  const t=$('#trustSec');if(!t)return;
  t.hidden=false;
}

/* ---------- story ---------- */
function openStory(id){
  state.list=visibleAds();
  state.idx=Math.max(0,state.list.findIndex(a=>a.id===id));
  $('#storyOv').classList.add('show');
  document.body.style.overflow='hidden';
  showStory();
}
function showStory(){
  const a=state.list[state.idx];
  if(!a)return closeStory();
  if(!seenAds.includes(a.id)){
    if(seenAds.length>800)seenAds=seenAds.slice(-400);
    seenAds.push(a.id);
    save('ds_seen',seenAds);
    extraViews[a.id]=(extraViews[a.id]||0)+1;
    save('ds_views',extraViews);
    if(window.DivarApi&&DivarApi.isConfigured()&&!a.sample){DivarApi.addView(a.id).catch(()=>{})}
    renderGrid();
  }
  $('#svCat').textContent=catOf(a.cat).label+(a.sample?' · نمونه':'');
  $('#svBadges').innerHTML=badgeHtml(a);
  const im=$('#svImg');
  const src=resolveImg(a);
  if(src){im.src=src;im.classList.add('show')}else{im.classList.remove('show');im.src=''}
  $('#svTitle').textContent=a.title;
  $('#svDesc').textContent=a.desc;
  $('#svPrice').textContent=a.price;
  $('#svStats').innerHTML=
    `<span><svg class="icon"><use href="#i-eye"/></svg>${faNum(viewsOf(a))} بازدید</span>`+
    `<span><svg class="icon"><use href="#i-clock"/></svg>${timeAgo(a.created)}</span>`;
  $('#svCall').href='tel:'+toEn(a.phone);
}
function closeStory(){
  clearTimeout(state.timer);
  $('#storyOv').classList.remove('show');
  document.body.style.overflow='';
}

/* ---------- photo ---------- */
let photoData=null;
function compressImage(src,cb){
  const img=new Image();
  img.onload=()=>{
    const make=(max,q)=>{
      const sc=Math.min(1,max/Math.max(img.width,img.height));
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.width*sc));
      c.height=Math.max(1,Math.round(img.height*sc));
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      return c.toDataURL('image/jpeg',q);
    };
    // کیفیت خوب با حجم کم: اول ۱۲۸۰px و کیفیت ۷۵٪، اگر بزرگ ماند پله‌پله فشرده‌تر
    let d=make(1280,.75);
    if(d.length>250000)d=make(1024,.62);
    if(d.length>250000)d=make(800,.55);
    if(d.length>250000)d=make(640,.48);
    cb(d);
  };
  img.src=src;
}
function setPhoto(d){
  photoData=d;
  const p=$('#photoPrev');
  if(d){p.src=d;p.classList.add('show');$('#photoDel').hidden=false}
  else{p.classList.remove('show');p.src='';$('#photoDel').hidden=true;$('#fPhoto').value=''}
}
$('#photoBtn').addEventListener('click',()=>$('#fPhoto').click());
$('#fPhoto').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>compressImage(rd.result,setPhoto);
  rd.readAsDataURL(f);
});
$('#photoDel').addEventListener('click',()=>setPhoto(null));

/* ---------- modal ---------- */
function openModal(){
  $('#modalOv').classList.add('show');
  setTimeout(()=>$('#fTitle').focus(),50);
}
function closeModal(){$('#modalOv').classList.remove('show');setPhoto(null)}
/* ساخت آگهی از فرم (ثبت آگهی یا ثبت نیاز) و ارسال به سرور با پشتیبان آفلاین */
async function sendAd(ad,photo){
  if(window.DivarApi&&DivarApi.isConfigured()){
    myPending.unshift(ad);
    renderAll();
    toast('در حال ذخیره…');
    (async()=>{
      try{
        if(photo){
          const up=await DivarApi.uploadImage(photo);
          ad.imageId=up.id;
        }
        await DivarApi.submitAd({title:ad.title,cat:ad.cat,price:ad.price,phone:ad.phone,desc:ad.desc,type:ad.type,location:ad.location,imageId:ad.imageId||'',image:''});
        const i=myPending.indexOf(ad);if(i>-1){myPending.splice(i,1);save('ds_mypending',myPending)}
        renderGrid();
        toast('ثبت شد و پس از تایید مدیر نمایش داده می‌شود');
      }catch(e){
        /* عکس همراه آگهی در صف نگه داشته می‌شود تا در تلاش بعدی گم نشود */
        outbox.push(Object.assign({},ad,photo&&!ad.imageId?{photo}:{}));save('ds_outbox',outbox);
        toast(e&&e.status&&e.message?('ارسال نشد: '+e.message+'؛ در صف ارسال ماند'):('اینترنت قطع بود؛ در صف ارسال قرار گرفت و خودکار فرستاده می‌شود'));
      }
    })();
    return;
  }
  if(STORAGE_OK){
    (remoteAds=remoteAds||[]).unshift(ad);
    myPending.unshift(ad);
    renderAll();
    toast('در حال ذخیره…');
    saveAds().then(ok=>{
      if(ok){
        toast('ثبت شد و پس از تایید مدیر نمایش داده می‌شود');
        flushOutbox();
      }else{
        /* اینترنت قطع بود: آگهی در صف می‌ماند و با اولین اتصال خودکار ارسال می‌شود */
        outbox.push(ad);save('ds_outbox',outbox);
        toast('اینترنت قطع بود؛ در صف ارسال قرار گرفت و خودکار فرستاده می‌شود');
      }
    });
  }else{
    userAds.unshift(ad);
    save('ds_ads',userAds);
    renderAll();
    toast('آگهی ذخیره شد (حالت محلی)');
  }
}
async function submitAd(){
  const title=$('#fTitle').value.trim();
  const cat=$('#fCat').value;
  const price=$('#fPrice').value.trim()||'توافقی';
  const phone=$('#fPhone').value.trim();
  const desc=$('#fDesc').value.trim()||'بدون توضیح';
  const type=$('#fType').value||'sale';
  const location=$('#fLoc').value.trim();
  if(!title||!phone){toast('عنوان و شماره تماس الزامی است');return}
  const ad={id:'u'+Date.now(),cat,title,price,phone,desc,type,location,views:0,created:Date.now(),badge:'new'};
  if(STORAGE_OK)ad.status='pending';   // در حالت ابری، آگهی پس از تایید مدیر نمایش داده می‌شود
  const photo=photoData;
  if(photo){
    const key=(remoteSettings||{}).imgbbKey;
    if(key){
      toast('در حال آپلود عکس…');
      try{
        const fd=new FormData();
        fd.append('image',photo.split(',')[1]);
        const r=await fetch('https://api.imgbb.com/1/upload?key='+encodeURIComponent(key),{method:'POST',body:fd});
        const d=await r.json();
        if(d&&d.data&&d.data.url)ad.image=d.data.url;
        else throw new Error('upload');
      }catch(e){ad.image=photo}   // آپلود ناموفق: عکس فشرده داخل خود آگهی ذخیره می‌شود
    }else{
      ad.image=photo;             // بدون کلید imgbb: عکس فشرده داخل رکورد آگهی
    }
  }
  closeModal();
  setPhoto(null);
  ['fTitle','fPrice','fPhone','fDesc','fLoc'].forEach(i=>$('#'+i).value='');
  $('#fType').value='sale';
  sendAd(ad,photo&&ad.image===photo?photo:(ad.imageId?null:photo));
}
/* فرم «چی لازم داری؟»: یک آگهی از دستهٔ نیازمندها ثبت می‌کند */
async function submitNeed(e){
  e.preventDefault();
  const title=$('#nTitle').value.trim();
  if(!title){toast('بنویس چه چیزی لازم داری');return}
  const cat=$('#nCat').value||'needs';
  const min=$('#nMin').value.trim(),max=$('#nMax').value.trim();
  let price='توافقی';
  if(min&&max)price='بودجه: '+min+' تا '+max;
  else if(min)price='بودجه: از '+min;
  else if(max)price='بودجه: تا '+max;
  const ad={id:'n'+Date.now(),cat:'needs',title,price,phone:'',desc:min||max?('محدودهٔ قیمت دلخواه: '+[min,max].filter(Boolean).join(' تا ')):'یک نیاز محله‌ای',type:'need',location:'',views:0,created:Date.now(),badge:'new'};
  if(STORAGE_OK)ad.status='pending';
  $('#nTitle').value='';$('#nMin').value='';$('#nMax').value='';
  toast('نیازت ثبت شد؛ پس از تایید مدیر نمایش داده می‌شود');
  sendAd(ad,null);
}
async function saveAds(){
  try{
    const res=await fetch(JSONBIN_URL,{
      method:'PUT',
      headers:Object.assign({'Content-Type':'application/json'},binHeader()),
      body:JSON.stringify({ads:remoteAds||[],settings:remoteSettings||{}})
    });
    if(!res.ok)throw new Error('HTTP '+res.status);
    save('ds_ads',remoteAds);
    return true;
  }catch(e){return false}
}
/* آگهی‌های صف‌شده را دوباره به سرور می‌فرستد؛ با موفقیت صف خالی می‌شود */
async function flushOutbox(){
  if(!outbox.length)return;
  /* حالت ورکر: هر آگهی صف‌شده دوباره فرستاده می‌شود؛ عکسش اول آپلود می‌شود */
  if(window.DivarApi&&DivarApi.isConfigured()){
    const remain=[];let sent=0,lastErr='';
    for(const ad of outbox){
      try{
        let imageId=ad.imageId||'';
        if(!imageId&&ad.photo&&ad.photo.startsWith('data:')){
          try{imageId=(await DivarApi.uploadImage(ad.photo)).id}catch(e){lastErr=(e&&e.message)||''}
        }
        await DivarApi.submitAd({title:ad.title,cat:ad.cat,price:ad.price,phone:ad.phone,desc:ad.desc,type:ad.type||'sale',location:ad.location||'',imageId,image:ad.image&&ad.image.startsWith('data:')?ad.image:''});
        sent++;
      }catch(e){remain.push(ad);lastErr=(e&&e.message)||lastErr||'خطای شبکه'}
    }
    outbox=remain;save('ds_outbox',outbox);
    if(sent)toast(faNum(sent)+' آگهی از صف ارسال فرستاده شد');
    if(remain.length&&lastErr)toast('ارسال از صف ناموفق ماند: '+lastErr);
    if(!remain.length){myPending=[];save('ds_mypending',myPending);renderGrid()}
    return;
  }
  if(!STORAGE_OK)return;
  const ids=new Set((remoteAds||[]).map(a=>a.id));
  const add=outbox.filter(a=>!ids.has(a.id));
  if(!add.length){outbox=[];save('ds_outbox',outbox);return}
  remoteAds=remoteAds||[];
  remoteAds.unshift(...add);
  const ok=await saveAds();
  if(ok){outbox=[];save('ds_outbox',outbox)}
}
function applySettings(){
  const s=remoteSettings||{};
  if(s.siteTitle){
    const t=document.querySelector('.logo b');if(t)t.textContent=s.siteTitle;
    document.title=s.siteTitle+' | آگهی‌های شهر';
  }
  const n=$('#notice');
  if(n){
    if(s.notice){n.textContent=s.notice;n.hidden=false}
    else n.hidden=true;
  }
  if(s.eitaaUrl){
    const f=$('#footEitaa');if(f)f.href=s.eitaaUrl;
  }
}
async function loadAds(){
  /* حالت Worker (کلودفلر + D1/KV): منبع اصلی آگهی‌ها و تنظیمات */
  if(window.DivarApi&&DivarApi.isConfigured()){
    try{
      const [adsRes,setRes]=await Promise.all([DivarApi.listAds('approved'),DivarApi.publicSettings()]);
      remoteAds=Array.isArray(adsRes.ads)?adsRes.ads:[];
      remoteSettings=setRes.settings||{};
      userAds=remoteAds.slice();
      save('ds_ads',userAds);
      storageFailed=false;
      if(window.__dsRetry){clearTimeout(window.__dsRetry);window.__dsRetry=null}
      netBar(true);
      applySettings();
      myPending=outbox.filter(a=>!remoteAds.some(r=>r.id===a.id));
      flushOutbox();
    }catch(e){
      storageFailed=true;
      userAds=load('ds_ads',[]);
      myPending=outbox.filter(a=>!userAds.some(r=>r.id===a.id));
      toast('اتصال به سرور برقرار نشد'+(e&&e.message&&e.status?' ('+e.message+')':''));
      netBar(false,'اتصال به سرور برقرار نیست — آگهی‌های زیر نسخهٔ ذخیره‌شدهٔ قبلی مرورگر است و ممکن است قدیمی باشد. تا برگشتن اتصال خودکار دوباره تلاش می‌شود.');
    }
    renderAll();
    if(storageFailed&&!window.__dsRetry){
      window.__dsRetry=setTimeout(()=>{window.__dsRetry=null;loadAds()},20000);
    }
    return;
  }
  if(!STORAGE_OK){renderAll();return}
  try{
    const res=await fetch(JSONBIN_URL+'/latest',{headers:binHeader()});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const data=await res.json();
    const rec=data&&data.record;
    remoteAds=Array.isArray(rec&&rec.ads)?rec.ads:[];
    remoteSettings=(rec&&rec.settings&&typeof rec.settings==='object')?rec.settings:{};
    userAds=remoteAds.slice();
    save('ds_ads',userAds);
    storageFailed=false;
    if(window.__dsRetry){clearTimeout(window.__dsRetry);window.__dsRetry=null}
    netBar(true);
    applySettings();
    /* آگهی‌های صف‌شدهٔ دفعات قبل: اگر هنوز روی سرور نیستند دوباره ارسال می‌شوند */
    myPending=outbox.filter(a=>!remoteAds.some(r=>r.id===a.id));
    flushOutbox();
  }catch(e){
    storageFailed=true;
    userAds=load('ds_ads',[]);
    myPending=outbox.filter(a=>!userAds.some(r=>r.id===a.id));
    toast('اتصال به فضای ذخیره برقرار نشد');
    netBar(false,'اتصال به سرور برقرار نیست — آگهی‌های زیر نسخهٔ ذخیره‌شدهٔ قبلی مرورگر است و ممکن است قدیمی باشد.');
  }
  renderAll();
  if(storageFailed&&!window.__dsRetry){
    window.__dsRetry=setTimeout(()=>{window.__dsRetry=null;loadAds()},20000);
  }
}
function renderAll(){renderChips();renderStories();renderGrid();renderFeatured();renderNeeds();renderTrust()}

/* ---------- share / toast / theme ---------- */
/* ارسال مستقیم به ایتایار بدون CORS (سرور ایرانی؛ درخواست ساده از اینترنت ایران رد می‌شود) */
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
/* گرفتن عکس آگهی به‌صورت Blob؛ با مهلت ۷ ثانیه: اگر imgbb کند یا فیلتر بود، منتظرش نمی‌مانیم */
async function fetchBlob(url){
  try{
    const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),7000);
    const r=await fetch(url,{mode:'cors',signal:ac.signal});
    clearTimeout(tm);
    if(!r.ok)return null;
    return await r.blob();
  }catch(e){return null}
}
/* ارسال عکس با متد sendFile (multipart؛ درخواست ساده بدون پیش‌درخواست) */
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
/* مقصدها: کانال و/یا گروه (سازگار با تنظیمات قدیمی) */
function eitaaTargets(s){
  const t=[];
  const toC=s.eitaaToChannel!==undefined?!!s.eitaaToChannel:!!(s.eitaaChatId||'').trim();
  const toG=s.eitaaToGroup!==undefined?!!s.eitaaToGroup:!!(s.eitaaGroupId||'').trim();
  if(toC&&(s.eitaaChatId||'').trim())t.push((s.eitaaChatId||'').trim());
  if(toG&&(s.eitaaGroupId||'').trim())t.push((s.eitaaGroupId||'').trim());
  return t;
}
async function eitaaSendOne(chatId,text,photoUrl){
  const s=remoteSettings||{};
  if(photoUrl&&s.eitaaToken){
    const blob=await fetchBlob(photoUrl);
    if(blob&&await noCorsSendFile(s.eitaaToken,chatId,text,blob))return true;
  }
  if(s.relayUrl){
    try{
      const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),7000);
      const r=await fetch(s.relayUrl.replace(/\/+$/,'')+'/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text}),signal:ac.signal});
      clearTimeout(tm);
      const d=await r.json().catch(()=>null);
      if(r.ok&&d&&d.ok===true)return true;
    }catch(e){/* رله پاسخ نداد */}
  }
  if(s.eitaaToken){
    const sent=await noCorsSend(s.eitaaToken,chatId,text);
    if(sent)return true;
  }
  if(s.eitaaToken){
    try{
      const r=await fetch('https://eitaayar.ir/api/'+encodeURIComponent(s.eitaaToken)+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text})});
      const d=await r.json().catch(()=>null);
      if(r.ok&&d&&d.ok===true)return true;
    }catch(e){}
  }
  return false;
}
async function shareAd(a){
  const s=remoteSettings||{};
  const link=listingUrl(a.id);
  const text='📢 '+a.title+'\n💰 '+a.price+'\n\n'+a.desc+'\n\n🔗 مشاهده و تماس:\n'+link;
  const targets=eitaaTargets(s);
  if(targets.length){
    toast('در حال ارسال به ایتا…');
    let okAny=false;
    for(const c of targets){if(await eitaaSendOne(c,text,a.image))okAny=true}
    if(okAny){toast('آگهی به کانال/گروه ارسال شد');return}
    toast('ارسال خودکار ممکن نشد؛ پنجرهٔ اشتراک باز شد');
  }
  shareEitaa(a.title+' — '+a.price);
}
/* لینک یکتای هر آگهی: صفحهٔ اختصاصی listing.html */
function listingUrl(id){
  return location.origin+location.pathname.replace(/[^/]*$/,'')+'listing.html?id='+encodeURIComponent(id);
}
function shareEitaa(text){
  const url=encodeURIComponent(location.href);
  const t=encodeURIComponent(text||'آگهی‌های «دیوار شهر» را ببین');
  window.open('https://eitaa.com/share/url?url='+url+'&text='+t,'_blank');
}
let toastTimer;
function toast(msg){
  $('#toastMsg').textContent=msg;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2600);
}
/* نوار وضعیت اتصال: در قطعیِ سرور به‌جای دادهٔ بی‌نام، هشدار واضحِ «نسخهٔ قدیمی» بالا صفحه می‌نشیند */
function netBar(ok,msg){
  let b=$('#netBar');
  if(!b){
    b=document.createElement('div');
    b.id='netBar';b.className='netbar';b.hidden=true;
    document.body.prepend(b);
  }
  if(ok){b.hidden=true;return}
  b.textContent=msg||'اتصال به سرور برقرار نیست — داده‌های نمایش‌داده‌شده ممکن است قدیمی باشند.';
  b.hidden=false;
}
function applyTheme(t){
  document.documentElement.dataset.theme=t;
  const ic=t==='light'?'#i-moon':'#i-sun';
  $('#themeBtn use').setAttribute('href',ic);
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=t==='light'?'#f6f4ee':'#10160f';
  try{localStorage.setItem('ds_theme',t)}catch(e){}
}

/* ---------- events ---------- */
$('#chips').addEventListener('click',e=>{
  const c=e.target.closest('.chip');if(!c)return;
  state.cat=c.dataset.cat;renderChips();renderGrid();
});
$('#stories').addEventListener('click',e=>{
  const s=e.target.closest('.story');if(s)openStory(s.dataset.id);
});
$('#grid').addEventListener('click',e=>{
  if(e.target.closest('.fav-btn'))return;
  const card=e.target.closest('.card');
  if(card)openStory(card.dataset.id);
});
$('#q').addEventListener('input',e=>{state.q=e.target.value;renderGrid()});
$('#heroSearchBtn').addEventListener('click',()=>{
  $('#listSec').scrollIntoView({behavior:'smooth',block:'start'});
});
$('#svClose').addEventListener('click',closeStory);
$('#storyScrim').addEventListener('click',closeStory);
$('#svShare').addEventListener('click',()=>{
  /* اشتراک دستی: پنجرهٔ اشتراک ایتا باز می‌شود و خود کاربر مقصد را انتخاب می‌کند؛
     انتشار خودکار در کانال فقط از پنل مدیریت انجام می‌شود تا جایی برای اسپم نباشد */
  const a=state.list[state.idx];
  if(a)shareEitaa(a.title+' — '+a.price+'\n'+listingUrl(a.id));
});
$('#shareBtn').addEventListener('click',()=>shareEitaa());
$('#featPrev').addEventListener('click',()=>featScroll(1));
$('#featNext').addEventListener('click',()=>featScroll(-1));
$('#newBtn').addEventListener('click',openModal);
$('#mCancel').addEventListener('click',closeModal);
$('#mSave').addEventListener('click',submitAd);
$('#modalOv').addEventListener('click',e=>{if(e.target.id==='modalOv')closeModal()});
$('#needForm').addEventListener('submit',submitNeed);
$('#themeBtn').addEventListener('click',()=>{
  applyTheme(document.documentElement.dataset.theme==='light'?'dark':'light');
});

/* ---------- bottom nav ---------- */
function setBn(id){
  document.querySelectorAll('.bn-item').forEach(b=>b.classList.toggle('active',b.id===id));
}
$('#bnHome').addEventListener('click',()=>{
  state.cat='all';state.q='';state.fav=false;$('#q').value='';
  renderChips();renderGrid();setBn('bnHome');
  window.scrollTo({top:0,behavior:'smooth'});
});
$('#bnSearch').addEventListener('click',()=>{
  setBn('bnSearch');
  $('#q').scrollIntoView({behavior:'smooth',block:'center'});
  setTimeout(()=>$('#q').focus(),350);
});
$('#bnNew').addEventListener('click',openModal);
$('#bnFav').addEventListener('click',()=>{
  state.fav=!state.fav;
  setBn(state.fav?'bnFav':'bnHome');
  renderGrid();
  if(state.fav)$('#listSec').scrollIntoView({behavior:'smooth',block:'start'});
});
$('#bnEitaa').addEventListener('click',()=>{
  const u=(remoteSettings||{}).eitaaUrl;
  if(u)window.open(u,'_blank');else shareEitaa();
});
$('#footEitaa').addEventListener('click',e=>{
  const u=(remoteSettings||{}).eitaaUrl;
  if(!u){e.preventDefault();shareEitaa()}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeModal();closeStory()}
});

/* ---------- init ---------- */
$('#fCat').innerHTML=CATS.filter(c=>c.id!=='all').map(c=>`<option value="${c.id}">${c.label}</option>`).join('');
$('#nCat').innerHTML='<option value="needs">نیازمندها (پیش‌فرض)</option>'+CATS.filter(c=>c.id!=='all'&&c.id!=='needs').map(c=>`<option value="${c.id}">${c.label}</option>`).join('');
applyTheme(load('ds_theme','light'));
renderAll();
loadAds();
