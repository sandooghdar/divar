/* صفحهٔ اختصاصی آگهی — دیوار شهر
   آگهی را با ?id= از JSONBin می‌خواند؛ اگر سرور در دسترس نبود، از حافظهٔ مرورگر. */
'use strict';
const JSONBIN_KEY='$2a$10$hczkBlMuKNZWA7/Cz7kGe.pbNzs2dCC/.F5i.QYiDOE1MJe57jnJW';
const JSONBIN_BIN='6b1bc1ee9ae09061bba726a4';
const JSONBIN_URL='https://api.jsonbin.io/v3/b/'+JSONBIN_BIN;
const STORAGE_OK=!!JSONBIN_KEY&&!!JSONBIN_BIN&&!JSONBIN_KEY.startsWith('__')&&!JSONBIN_BIN.startsWith('__');
const binHeader=()=>({'X-Master-Key':JSONBIN_KEY});

const toEn=s=>String(s||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٩'.indexOf(d));
const $=s=>document.querySelector(s);
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const faNum=n=>Number(n||0).toLocaleString('fa-IR');

const CATS=[
  {id:'vehicles',label:'خودرو'},{id:'estate',label:'املاک'},{id:'digital',label:'کالای دیجیتال'},
  {id:'business',label:'کسب‌وکار'},{id:'jobs',label:'استخدام'},{id:'needs',label:'نیازمندها'},
  {id:'barter',label:'معاوضه'},{id:'other',label:'متفرقه'}
];
const catOf=id=>CATS.find(c=>c.id===id)||CATS[CATS.length-1];

function badgeHtml(a){
  let h='';
  const fresh=a.created&&Date.now()-a.created<48*3600e3;
  if(fresh)h+='<span class="badge soft">جدید</span>';
  if(a.cat==='needs')h+='<span class="badge soft">دنبالش هستم</span>';
  if(a.price==='۰'||a.price===0||/رایگان/.test(a.price||''))h+='<span class="badge teal">رایگان</span>';
  return h;
}
function timeAgo(ts){
  const s=(Date.now()-ts)/1000;
  if(s<60)return'همین حالا';
  if(s<3600)return faNum(Math.floor(s/60))+' دقیقه پیش';
  if(s<86400)return faNum(Math.floor(s/3600))+' ساعت پیش';
  return faNum(Math.floor(s/86400))+' روز پیش';
}

async function loadAds(){
  if(STORAGE_OK){
    try{
      const r=await fetch(JSONBIN_URL+'/latest',{headers:binHeader()});
      if(r.ok){const d=await r.json();return(d.record&&d.record.ads)||[]}
    }catch(e){}
  }
  try{return JSON.parse(localStorage.getItem('ds_ads')||'[]')}catch(e){return[]}
}

function render(a){
  document.title=a.title+' — دیوار شهر';
  $('#lCat').textContent=catOf(a.cat).label;
  $('#lTitle').textContent=a.title;
  $('#lPrice').textContent=a.price;
  $('#lDesc').textContent=a.desc||'';
  $('#lViews').textContent=faNum(a.views||0);
  $('#lTime').textContent=timeAgo(a.created||Date.now());
  $('#lBadges').innerHTML=badgeHtml(a);
  if(a.image){$('#lImg').src=a.image;$('#lImg').style.display='block'}
  $('#lCall').href='tel:'+toEn(a.phone);
  $('#lShare').addEventListener('click',()=>{
    const url=encodeURIComponent(location.href);
    const t=encodeURIComponent(a.title+' — '+a.price);
    window.open('https://eitaa.com/share/url?url='+url+'&text='+t,'_blank');
  });
  $('#lCard').style.display='block';
}

(async()=>{
  const id=new URLSearchParams(location.search).get('id');
  if(!id){$('#lEmpty').style.display='block';return}
  const ads=await loadAds();
  const a=ads.find(x=>x.id===id&&x.status==='approved');
  if(a)render(a);else $('#lEmpty').style.display='block';
})();
