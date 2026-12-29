"use strict";
/* Multi-tenant adapter: Supabase أو Neon حسب config.js. A shop is selected by ?shop=slug.
   Public keys only. Tenant authorization is enforced by RLS and RPC. */
const DB = (() => {
  const cfg=window.STORE_CONFIG||{};
  const clean=v=>String(v||"").replace(/\/+$/,"");
  /* الملف ده واحد للنسختين، والفرق الوحيد بينهم في config.js */
  const SUPA=!!cfg.supabaseUrl, HOST=SUPA?"Supabase":"Neon";
  const URL_=clean(SUPA?cfg.supabaseUrl:cfg.dataApiUrl), AUTH=clean(cfg.authUrl), API=clean(cfg.apiUrl);
  const IMAGES=SUPA?URL_+"/storage/v1/object/public/images":clean(cfg.imagesUrl), KEY=SUPA?String(cfg.supabaseKey||""):AUTH;
  const params=new URLSearchParams(location.search);
  if(params.get("token")){const q=new URLSearchParams(params),k=q.get("token");q.delete("token");history.replaceState(null,"",location.pathname+"?"+q+"#access_token="+encodeURIComponent(k)+"&type=recovery")}
  const SLUG=(params.get("shop")||"").toLowerCase();
  const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  const CLOSED=["done","cancelled"];
  const SAMPLES=[
    {id:"s1",name:"قميص كلاسيكي",price:520,oldPrice:650,category:"رجالي",sizes:["M","L","XL"],colors:["أبيض","أسود"],description:"قميص بتصميم بسيط يناسب إطلالتك اليومية."},
    {id:"s2",name:"فستان يومي",price:780,category:"حريمي",sizes:["S","M","L"],colors:["بيج","أسود"],description:"تصميم أنيق ومريح للمناسبات اليومية.",isNew:true}
  ];
  function local(){let state={settings:{},products:SAMPLES,orders:[],pass:""};try{state=JSON.parse(localStorage.getItem("demo_store"))||state}catch{}
    const priv=()=>state.priv||{notify_phone:"",notify_key:"",coupons:""},no=m=>async()=>{throw Error(m+" مش متاح في وضع التجربة")};
    const hash=async t=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t)))].map(b=>b.toString(16).padStart(2,"0")).join("");
    const api={mode:"local",
      async getPrivate(){return priv()},async customerLog(){return null},async listBlocked(){return null},async savePrivate(v){state.priv=v},async listReviews(){return []},async listRequests(){return state.requests||[]},async deleteRequest(w){state.requests=(state.requests||[]).filter(x=>!(x.product_id===w.product_id&&x.want===w.want&&x.mobile===w.mobile))},async requestStock(product_id,want,mobile){(state.requests||=[]).unshift({product_id,want,mobile})},
      async checkCoupon(c){const l=priv().coupons.split("\n").map(x=>x.split("=").map(y=>y.trim())).find(x=>x[0]===c.toUpperCase());return l?Number(l[1]):null},
      async trackOrder(n,m){return state.orders.find(o=>o.no===n&&o.customer.mobile===m)||null},
      async report(){const d=[...state.orders,...(state.archive||[])].filter(o=>o.status==="done"),q={};d.forEach(o=>o.items.forEach(i=>q[i.name]=(q[i.name]||0)+i.qty));return {periods:[{name:"كل الوقت",count:d.length,total:d.reduce((a,o)=>a+o.total-(o.fee||0),0)}],top:Object.entries(q).map(([name,qty])=>({name,qty}))}},
      testNotify:no("الإشعار"),recover:no("استرجاع كلمة السر"),
      async load(admin){return {status:{active:true},settings:normalizeSettings(state.settings),products:state.products.map(normalizeProduct).filter(p=>admin||!p.hidden)}},
      async hasAccount(){return !!state.pass},async isLoggedIn(){return sessionStorage.getItem("shop_session")===state.pass&&!!state.pass},
      async register(p){state.pass=await hash(p);sessionStorage.setItem("shop_session",state.pass)},
      async login(_,p){if(await hash(p)!==state.pass)throw Error("كلمة السر غير صحيحة");sessionStorage.setItem("shop_session",state.pass)},
      async logout(){sessionStorage.removeItem("shop_session")},async changePassword(p){await this.register(p)},
      async saveSettings(s,priv,moves){if(moves)await api.renameSections(moves);if(priv)state.priv=priv;state.settings=s;return s},async saveProduct(p){delete p.base;p.id||=newId("p");let i=state.products.findIndex(x=>x.id===p.id);if(i<0)state.products.unshift(p);else state.products[i]=p;return p},
      async renameSections(moves){for(const m of [...moves].sort((a,b)=>("sub" in a)-("sub" in b)))state.products=state.products.map(p=>p.category!==m.cat||("sub" in m&&p.subcategory!==m.sub)?p:{...p,["sub" in m?"subcategory":"category"]:m.to})},
      async deleteProduct(p){state.products=state.products.filter(x=>x.id!==p.id)},
      async cancelOrder(no,m){const o=state.orders.find(o=>o.no===no&&o.customer.mobile===m);if(!o||o.status!=="new")throw Error("مينفعش تلغي الطلب ده من هنا، تواصل مع المتجر");o.status="cancelled";o.customer={...o.customer,cancelledBy:"customer"}},
      async createOrder(items,c){const rows=items.map(x=>({...x,...state.products.find(p=>p.id===x.id)}));const o={id:newId("o"),no:(state.seq=Math.max(state.seq||1000,...state.orders.map(o=>o.no))+1),createdAt:new Date().toISOString(),status:"new",customer:c,items:rows,...orderTotals(rows,state.settings,c.gov)};const pct=c.coupon&&await api.checkCoupon(c.coupon);if(pct){o.coupon=c.coupon;o.discount=Math.round(o.sub*pct/100);o.total-=o.discount}if(c.payment==="deposit")o.customer={...c,deposit:depositAmount(state.settings,o.total)};state.orders.unshift(o);return o},
      async listOrders(closedLimit=Infinity){let n=0;return state.orders.filter(o=>!CLOSED.includes(o.status)||++n<=closedLimit)},
      async closedCounts(){const c=s=>state.orders.filter(o=>o.status===s).length;return {done:c("done"),cancelled:c("cancelled")}},async setOrderStatus(id,status){state.orders=state.orders.map(o=>o.id===id?{...o,status,doneAt:status==="done"?(o.status==="done"&&o.doneAt||Date.now()):null}:o)},async deleteOrder(id){const o=state.orders.find(x=>x.id===id);if(o?.status==="done"){const {status,createdAt,total,fee,items}=o;(state.archive||=[]).push({status,createdAt,total,fee,items})}state.orders=state.orders.filter(x=>x.id!==id)}};
    for(const k of ["register","renameSections","saveSettings","saveProduct","deleteProduct","createOrder","cancelOrder","setOrderStatus","deleteOrder","savePrivate","requestStock","deleteRequest"]){const f=api[k].bind(api);api[k]=async(...a)=>{const r=await f(...a);localStorage.setItem("demo_store",JSON.stringify(state));return r}}
    return api;
  }
  function remote(){
    const SESSION="sasa_auth_"+SLUG;
    /* Supabase: الجلسة JSON فيها access و refresh. Neon: كوكي الجلسة كنص، والدخول عن طريق دالة Neon (Safari بيمنع الكوكيز) */
    const read=()=>{const v=localStorage.getItem(SESSION);if(!SUPA)return v;try{return JSON.parse(v)}catch{return null}};
    const write=s=>{if(!s)return localStorage.removeItem(SESSION);if(SUPA)localStorage.setItem(SESSION,JSON.stringify({access:s.access_token,refresh:s.refresh_token,until:Date.now()+(s.expires_in-60)*1000}))};
    async function auth(path,body){
      const direct=path==="/token/anonymous",h=body?{"Content-Type":"application/json"}:{};
      if(!direct&&read())h["X-Session"]=read();
      let r;try{r=await fetch((direct?AUTH:API+"/auth")+path,{method:body?"POST":"GET",headers:h,body:body&&JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout?.(25000)})}catch{throw Error("تعذر الاتصال، اتأكد من النت وجرّب تاني")}
      const s=r.headers.get("x-session");if(s&&r.ok)localStorage.setItem(SESSION,s);
      const j=await r.json().catch(()=>null);
      if(!r.ok)throw Object.assign(Error(arabicError(j?.message,r.status)),{status:r.status});return j}
    let guest=null;
    async function anonymous(){if(!guest||Date.now()>guest.until){const j=await auth("/token/anonymous");guest={v:j.token,until:Date.now()+600000}}return guest.v}
    async function send(path,{method="GET",body,token,headers={},count}={}){
      /* في Neon دوال الزبون بتعدّي من الدالة علشان حدود الـ IP */
      const via=!SUPA&&path.match(/^\/rest\/v1(\/rpc\/(?:create_order|cancel_order|track_order|request_stock|add_review|check_coupon))$/);
      const h={...headers};
      if(SUPA){h.apikey=KEY;if(token)h.Authorization="Bearer "+token}
      else if(!via)h.Authorization="Bearer "+(token||await anonymous());
      if(body!==undefined&&!(body instanceof Blob)){h["Content-Type"]="application/json";body=JSON.stringify(body)}
      const url=SUPA?URL_+path:via?API+via[1]:URL_+path.replace(/^\/rest\/v1/,"");
      let r,t;
      try{r=await fetch(url,{method,headers:h,body,cache:"no-store",signal:AbortSignal.timeout?.(body instanceof Blob?90000:25000)});t=await r.text()}
      catch{throw Error("تعذر الاتصال، اتأكد من النت وجرّب تاني")}
      let j;try{j=JSON.parse(t)}catch{}
      if(!r.ok)throw Object.assign(Error(arabicError(j?.message||j?.msg||j?.error_description,r.status)),{status:r.status,code:j?.code});if(!count)return j;const total=r.headers.get("content-range")?.split("/")[1];return /^\d+$/.test(total||"")?Number(total):null;
    }
    /* رسائل الخادم بالإنجليزي تتحول لعربي مفهوم */
    function arabicError(m,status){
      if(/[\u0600-\u06FF]/.test(m||""))return m;
      if(/^invalid password/i.test(m))return "كلمة السر الحالية غلط";
      if(/invalid (login|email or password)/i.test(m))return "الإيميل أو كلمة السر غير صحيحة";
      if(/email not confirmed/i.test(m))return "الإيميل لسه متفعلش، فعّله من لوحة "+HOST;
      if(/already exists|duplicate/i.test(m))return "موجود بالفعل";
      if(/different from the old/i.test(m))return "كلمة السر الجديدة لازم تكون غير القديمة";
      if(/password/i.test(m))return "كلمة السر ضعيفة، اختار كلمة أطول";
      if(/jwt|refresh token/i.test(m)||status===401)return "الجلسة انتهت، سجّل الدخول من جديد";
      if(/row-level security/i.test(m))return "مفيش صلاحية، أو اشتراك المتجر انتهى";
      if(status===429)return "محاولات كتير، استنى شوية وجرّب تاني";
      if(status===413||/too large|maximum allowed size/i.test(m))return "الملف كبير جدًا";
      return "حصل خطأ في الخادم ("+status+")";
    }
    let jwt=null,refreshing=null;
    async function token(){const s=read();if(!s)return null;
      if(SUPA){if(Date.now()<s.until)return s.access;
        refreshing||=send("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:s.refresh}}).then(n=>{write(n);return n.access_token}).catch(e=>{if([400,401,403].includes(e.status)){write(null);return null}throw e}).finally(()=>{refreshing=null});
        return refreshing}
      if(jwt&&Date.now()<jwt.until)return jwt.v;
      try{const j=await auth("/token");jwt={v:j.token,until:Date.now()+600000};return jwt.v}catch(e){if([401,403].includes(e.status)){write(null);return null}throw e}}
    async function owner(path,opts={}){const t=await token();if(!t)throw Object.assign(Error("الجلسة انتهت، سجّل الدخول من جديد"),{expired:true});return send(path,{...opts,token:t})}
    /* السيرفر بيرجّع 1000 صف بالكتير في المرة، فبنحمّل على دفعات لحد ما يخلصوا */
    async function every(path,limit=Infinity){const out=[];while(out.length<limit){const page=await owner(`${path}&limit=${Math.min(1000,limit-out.length)}&offset=${out.length}`);out.push(...page);if(page.length<1000)break}return out}
    /* لو صف جديد وصل بين دفعتين، ممكن صف يتكرر */
    const toOrder=x=>({id:x.id,no:x.order_no,createdAt:x.created_at,status:x.status,customer:x.customer,items:x.items,sub:Number(x.sub),fee:x.fee===null?null:Number(x.fee),total:Number(x.total),discount:Number(x.discount||0),coupon:x.coupon||"",stockHeld:x.stock_held,doneAt:x.done_at});
    const ordersUrl=async q=>"/rest/v1/orders?shop_id=eq."+await shopId()+q,list=a=>"("+a.map(encodeURIComponent).join(",")+")";
    const unique=rows=>[...new Map(rows.map(x=>[x.id,x])).values()];
    async function shop(){if(!SLUG)throw Error("رابط المتجر ناقص. أضف ?shop=اسم-المتجر");const id=await send("/rest/v1/rpc/shop_id_by_slug",{method:"POST",body:{p_slug:SLUG}});if(!id)throw Error("المتجر غير موجود");return {id}}
    const CACHE="shop_cache:"+SLUG, TTL=300000; /* 5 دقايق */
    const dropCache=()=>{try{localStorage.removeItem(CACHE)}catch{}};
    let SHOP=null;const shopId=async()=> (SHOP ||= await shop()).id;
    const prefix=async()=>`${IMAGES}/${await shopId()}/`;
    async function smaller(b){const i=await createImageBitmap(b),k=Math.min(1,600/Math.max(i.width,i.height)),c=document.createElement("canvas");c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);c.getContext("2d").drawImage(i,0,0,c.width,c.height);return new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(Error("تعذر تصغير الصورة")),b.type,0.8))}
    /* محتوى الملف لازم يكون صورة فعلًا، مش مجرد اسم أو نوع */
    async function checkImage(b){
      if(b.size>5242880)throw Error("الملف كبير جدًا");
      const a=new Uint8Array(await b.slice(0,12).arrayBuffer()),has=(sig,at=0)=>sig.every((x,i)=>a[at+i]===x);
      const real=has([255,216,255])?"image/jpeg":has([137,80,78,71])?"image/png":has([82,73,70,70])&&has([87,69,66,80],8)?"image/webp":"";
      if(!real||real!==b.type)throw Error("الملف ده مش صورة JPG أو PNG أو WebP سليمة")}
    async function api(path,opts){const t=await token();if(!t)throw Error("الجلسة انتهت، سجّل الدخول من جديد");
      const r=await fetch(API+path,{...opts,headers:{...opts.headers,Authorization:"Bearer "+t}});
      if(!r.ok)throw Error(r.status===507?"مساحة صور المتجر خلصت":"تعذر رفع أو مسح الصورة ("+r.status+")");return r}
    /* Supabase: الرفع عن طريق دالة بتفحص المحتوى. لو لسه ماتنشرتش بنرفع مباشرة */
    async function supaPut(name,b){const opts={method:"POST",body:b,headers:{"Content-Type":b.type,"cache-control":"max-age=31536000"}};
      try{return await owner("/functions/v1/upload-image/"+name,opts)}catch(e){if(e.expired||(e.status&&e.status!==404))throw e}
      return owner("/storage/v1/object/images/"+name,opts)}
    const put=async(name,b)=>{await checkImage(b);return SUPA?supaPut(name,b):api("/images/"+name,{method:"PUT",body:b,headers:{"Content-Type":b.type}})};
    /* إشعارات Neon بتتبعت من الدالة، و Supabase بيبعتها من القاعدة نفسها */
    const ping=async()=>{if(SUPA)return;try{const t=await token();if(t)await fetch(API+"/notify?shop="+await shopId(),{method:"POST",keepalive:true,headers:{Authorization:"Bearer "+t}})}catch{}};
    async function upload(src,thumb){if(!src?.startsWith("data:"))return src;const b=await(await fetch(src)).blob(),name=`${await shopId()}/${newId("img")}${thumb?"_ht":""}.${({"image/png":"png","image/webp":"webp"})[b.type]||"jpg"}`;if(thumb)await put(name.replace("_ht.","_th."),await smaller(b));await put(name,b);return IMAGES+"/"+name}
    async function removeImages(urls){const pre=await prefix(),names=urls.filter(x=>x?.startsWith(pre)).map(x=>x.slice(IMAGES.length+1)/* المتجر/الملف */).flatMap(n=>n.includes("_ht.")?[n,n.replace("_ht.","_th.")]:[n]);if(!names.length)return;
      await (SUPA?owner("/storage/v1/object/images",{method:"DELETE",body:{prefixes:names}}):api("/images",{method:"DELETE",body:JSON.stringify({names}),headers:{"Content-Type":"application/json"}})).catch(()=>{})}
    async function getImage(name){const r=SUPA?await fetch(IMAGES+"/"+name):await api("/images/"+name,{method:"GET",headers:{}});if(!r.ok)throw Error("تعذر تنزيل الصورة");return r.blob()}
    /* لو ملف 2-new-features.sql لسه متشغلش، المتجر يشتغل عادي */
    const status=async t=>{try{return await send("/rest/v1/rpc/shop_status",{method:"POST",body:{p_shop_slug:SLUG},token:t})||{active:true}}catch(e){if(e.status===404)return {active:true};throw e}};
    const settings=async()=>{const sid=await shopId(),r=await owner("/rest/v1/settings?shop_id=eq."+sid+"&select=data");return r[0]?.data||{}};
    const must=async p=>{const r=await p;if(!r?.length)throw Error("مفيش صلاحية، أو اشتراك المتجر انتهى");return r};
    const view=(c,admin)=>{const {s,p,st={active:true}}=c;return {status:st,settings:normalizeSettings(s),products:p.map(x=>normalizeProduct({...x.data,id:x.id})).filter(x=>admin||!x.hidden)}};
    return {mode:"remote",
      async load(admin,fresh){
        let c=null;if(admin){dropCache();ping()}else if(!fresh)try{c=JSON.parse(localStorage.getItem(CACHE))}catch{}
        if(c&&Date.now()-c.t<TTL)SHOP={id:c.id};
        else{
          if(admin){const sid=await shopId(),[st,s,p]=await Promise.all([status(await token()),settings(),every("/rest/v1/products?shop_id=eq."+sid+"&select=id,data&order=created_at.desc,id.desc").then(unique)]);c={t:Date.now(),id:sid,s,p,st}}
          else{const r=await send("/rest/v1/rpc/shop_public",{method:"POST",body:{p_slug:SLUG}});if(!r)throw Error("المتجر غير موجود");SHOP={id:r.id};c={t:Date.now(),id:r.id,s:r.settings,p:r.products,st:{active:r.active}};if(r.active)try{localStorage.setItem(CACHE,JSON.stringify(c))}catch{dropCache()}}}
        return view(c,admin)},
      cached(){try{return view(JSON.parse(localStorage.getItem(CACHE)),false)}catch{return null}},
      async hasAccount(){return true},
      async isLoggedIn(){const t=await token();if(!t)return false;const ok=await send("/rest/v1/rpc/is_shop_admin",{method:"POST",body:{p_shop_id:await shopId()},token:t});if(ok!==true)write(null);return ok===true},
      async login(email,password){
        if(!SUPA){write(null);jwt=null;await auth("/sign-in/email",{email,password});if(!await this.isLoggedIn())throw Error("الحساب غير مخصص لإدارة هذا المتجر");return}
        const s=await send("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}});const ok=await send("/rest/v1/rpc/is_shop_admin",{method:"POST",body:{p_shop_id:await shopId()},token:s.access_token});if(ok!==true)throw Error("الحساب غير مخصص لإدارة هذا المتجر");write(s)},
      async logout(){try{if(SUPA){const t=await token();if(t)await send("/auth/v1/logout?scope=local",{method:"POST",token:t})}else await auth("/sign-out",{})}catch{}jwt=null;write(null)},
      async changePassword(password,current){
        if(!SUPA)return void await auth("/change-password",{newPassword:password,currentPassword:current||"",revokeOtherSessions:true});
        const u=await owner("/auth/v1/user");try{await send("/auth/v1/token?grant_type=password",{method:"POST",body:{email:u.email,password:current||""}})}catch{throw new Error("كلمة السر الحالية غلط")}await owner("/auth/v1/user",{method:"PUT",body:{password}});await owner("/auth/v1/logout?scope=others",{method:"POST"}).catch(()=>{})},
      /* الإعدادات والأكواد ونقل الأقسام خطوة واحدة في القاعدة: يا كله يتحفظ يا ولا حاجة */
      async saveSettings(v,priv,moves){dropCache();const sid=await shopId(),fresh=[];
        const keep=async src=>{const u=await upload(src);if(u!==src)fresh.push(u);return u};
        let next,old;
        try{next={...v,logo:await keep(v.logo),heroImage:await keep(v.heroImage)};
          old=await owner("/rest/v1/rpc/save_settings",{method:"POST",body:{p_shop:sid,p_data:next,p_private:priv||null,p_moves:moves||null}})}
        catch(e){await removeImages(fresh);if(e.status===404)throw Error("شغّل ملف 16-fixes.sql في "+HOST+" الأول");throw e}
        await removeImages([old?.logo,old?.heroImage].filter(x=>x!==next.logo&&x!==next.heroImage));return next},
      async saveProduct(p){dropCache();const sid=await shopId(),{base,...q}=p,imgs=[];
        for(const x of p.images)imgs.push(await upload(x,true));
        const n={...q,id:q.id||newId("p"),images:imgs},{id,...data}=n,fresh=imgs.filter((x,i)=>x!==p.images[i]);
        /* الدمج بيتعمل في قاعدة البيانات والمنتج مقفول، فمفيش طلب يقع بين القراءة والكتابة */
        let r;try{r=await owner("/rest/v1/rpc/save_product",{method:"POST",body:{p_shop:sid,p_id:id,p_data:data,p_base:base||null}})}
        catch(e){if(e.status)await removeImages(fresh);if(e.status===404)throw Error("شغّل ملف fixes-2.sql في "+HOST+" الأول");throw e}
        if(r.conflict){await removeImages(fresh);throw Object.assign(Error("الكمية اتغيرت وانت بتعدّل. حدّثنا الخانة بالرقم الحالي، راجعها ودوس حفظ"),{current:r.data})}
        await removeImages((r.oldImages||[]).filter(x=>!imgs.includes(x)));return {...r.data,id}},
      async deleteProduct(p){dropCache();const sid=await shopId();await must(owner("/rest/v1/products?shop_id=eq."+sid+"&id=eq."+encodeURIComponent(p.id),{method:"DELETE",headers:{Prefer:"return=representation"}}));await removeImages(p.images)},
      async renameSections(moves){const sid=await shopId();try{await owner("/rest/v1/rpc/rename_sections",{method:"POST",body:{p_shop:sid,p_moves:moves}})}catch(e){if(e.status===404)throw Error("شغّل ملف fixes-4.sql في "+HOST+" الأول");throw e}},
      async createOrder(items,customer){return send("/rest/v1/rpc/create_order",{method:"POST",body:{p_shop_slug:SLUG,p_items:items,p_customer:customer}}).then(r=>{if(r?.error)throw Object.assign(Error(r.error),{rejected:true});return r}).catch(e=>{if(e.status>=400&&e.status<500)e.rejected=true;throw e}).finally(()=>dropCache())},
      async cancelOrder(no,mobile,key){let r;try{r=await send("/rest/v1/rpc/cancel_order",{method:"POST",body:{p_shop_slug:SLUG,p_no:no,p_mobile:mobile,p_key:key||""}})}catch(e){if(e.status===404)throw Error("الإلغاء لسه مش متاح، تواصل مع المتجر");throw e}if(r?.error)throw Error(r.error);dropCache()},
      async reviews(pid){return send("/rest/v1/rpc/product_reviews",{method:"POST",body:{p_shop_slug:SLUG,p_product:pid}})},
      async addReview(pid,no,mobile,stars,comment){const ok=await send("/rest/v1/rpc/add_review",{method:"POST",body:{p_shop_slug:SLUG,p_product:pid,p_no:no,p_mobile:mobile,p_stars:stars,p_comment:comment}});if(ok===false)throw Error("التقييم متاح بعد ما تستلم طلب فيه المنتج ده");return ok},
      async listReviews(){const sid=await shopId();return owner("/rest/v1/reviews?shop_id=eq."+sid+"&select=id,product_id,name,stars,comment&order=created_at.desc&limit=200")},
      async deleteReview(id){const sid=await shopId();await must(owner("/rest/v1/reviews?shop_id=eq."+sid+"&id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{Prefer:"return=representation"}}))},
      async getPrivate(){const sid=await shopId(),r=await owner("/rest/v1/shop_private?shop_id=eq."+sid+"&select=*");return r[0]||{notify_phone:"",notify_key:"",coupons:""}},
      async savePrivate(v){const sid=await shopId();await must(owner("/rest/v1/shop_private",{method:"POST",body:{shop_id:sid,...v},headers:{Prefer:"resolution=merge-duplicates,return=representation"}}))},
      async testNotify(){const r=await owner("/rest/v1/rpc/test_notify",{method:"POST",body:{p_shop_id:await shopId()}});ping();return r},
      async requestStock(pid,want,mobile){return send("/rest/v1/rpc/request_stock",{method:"POST",body:{p_shop_slug:SLUG,p_product:pid,p_want:want,p_mobile:mobile}})},
      async listRequests(){return owner("/rest/v1/stock_requests?shop_id=eq."+await shopId()+"&select=product_id,want,mobile&order=created_at.desc&limit=200")},
      async deleteRequest(w){const sid=await shopId(),e=encodeURIComponent;await must(owner(`/rest/v1/stock_requests?shop_id=eq.${sid}&product_id=eq.${e(w.product_id)}&want=eq.${e(w.want)}&mobile=eq.${e(w.mobile)}`,{method:"DELETE",headers:{Prefer:"return=representation"}}))},
      async recover(email){const back=location.href.split("#")[0];return SUPA?send("/auth/v1/recover?redirect_to="+encodeURIComponent(back),{method:"POST",body:{email}}):auth("/request-password-reset",{email,redirectTo:back})},
      async resetPassword(token,password){return SUPA?send("/auth/v1/user",{method:"PUT",body:{password},token}):auth("/reset-password",{newPassword:password,token})},
      async latestOrder(){return owner("/rest/v1/orders?shop_id=eq."+await shopId()+"&select=id&order=created_at.desc&limit=1")},
      async countNew(){return (await owner("/rest/v1/orders?shop_id=eq."+await shopId()+"&status=eq.new&select=id")).length},
      async report(){return owner("/rest/v1/rpc/sales_report",{method:"POST",body:{p_shop_id:await shopId()}})},
      async checkCoupon(code){return send("/rest/v1/rpc/check_coupon",{method:"POST",body:{p_shop_slug:SLUG,p_code:code}})},
      async trackOrder(no,mobile){return send("/rest/v1/rpc/track_order",{method:"POST",body:{p_shop_slug:SLUG,p_no:no,p_mobile:mobile}})},
      async listBlocked(){return owner("/rest/v1/blocked_mobiles?shop_id=eq."+await shopId()+"&select=mobile&order=at.desc")},
      async setBlocked(mobile,on){const sid=await shopId();await must(owner("/rest/v1/blocked_mobiles"+(on?"":"?shop_id=eq."+sid+"&mobile=eq."+encodeURIComponent(mobile)),{method:on?"POST":"DELETE",body:on?{shop_id:sid,mobile}:undefined,headers:{Prefer:"return=representation"+(on?",resolution=merge-duplicates":"")}}))},
      async removePush(endpoint){await owner("/rest/v1/push_subs?endpoint=eq."+encodeURIComponent(endpoint),{method:"DELETE"})},
      async savePush(sub){const sid=await shopId();await must(owner("/rest/v1/push_subs",{method:"POST",body:{shop_id:sid,endpoint:sub.endpoint,sub},headers:{Prefer:"return=representation,resolution=merge-duplicates"}}))},
      async customerLog(){const sid=await shopId();return every("/rest/v1/customer_log?shop_id=eq."+sid+"&select=order_id,mobile,name,result&order=at.desc,order_id.desc")},
      /* كل الطلبات المفتوحة دايمًا، والمنتهية (اتسلمت/اتلغت) أحدث closedLimit بس */
      async listOrders(closedLimit=Infinity){const base="/rest/v1/orders?shop_id=eq."+await shopId()+"&select=*&order=created_at.desc,id.desc&status=in.";
        const [open,closed]=await Promise.all([every(base+"(new,confirmed,shipped)"),every(base+"(done,cancelled)",closedLimit)]);
        return unique([...open,...closed]).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).map(toOrder)},
      async closedCounts(){const sid=await shopId(),one=async status=>await owner(`/rest/v1/orders?shop_id=eq.${sid}&status=eq.${status}&select=id&limit=1`,{headers:{Prefer:"count=exact"},count:true})
          ??(await every(`/rest/v1/orders?shop_id=eq.${sid}&status=eq.${status}&select=id&order=id`)).length; /* لو المتصفح مش شايف العدد */
        const [done,cancelled]=await Promise.all([one("done"),one("cancelled")]);return {done,cancelled}},
      async setOrderStatus(id,status){dropCache();const r=await must(owner(await ordersUrl("&id=eq."+encodeURIComponent(id)),{method:"PATCH",body:{status},headers:{Prefer:"return=representation"}}));return toOrder(r[0])},
      async newIds(){return (await every(await ordersUrl("&status=eq.new&select=id&order=id"))).map(x=>x.id)},
      async ordersById(ids){const out=[];for(let i=0;i<ids.length;i+=100)out.push(...await owner(await ordersUrl("&select=*&id=in."+list(ids.slice(i,i+100)))));return out.map(toOrder)},
      async productsByIds(ids){return owner("/rest/v1/products?shop_id=eq."+await shopId()+"&select=id,data&id=in."+list(ids))},
      async customerRows(id){return owner("/rest/v1/customer_log?shop_id=eq."+await shopId()+"&order_id=eq."+encodeURIComponent(id)+"&select=order_id,mobile,name,result")},
      async backup(){try{return await owner("/rest/v1/rpc/backup_shop",{method:"POST",body:{p_shop:await shopId()}})}catch(e){if(e.status===404)throw Error("شغّل ملف fixes-7.sql في "+HOST+" الأول");throw e}},
      async deleteOrder(id,restock){dropCache();const sid=await shopId();try{await owner("/rest/v1/rpc/delete_order",{method:"POST",body:{p_shop:sid,p_id:id,p_restock:!!restock}})}catch(e){if(e.status===404)throw Error("شغّل ملف 16-fixes.sql في "+HOST+" الأول");throw e}},
      /* أسماء ملفات صور المتجر الحالية (بالمصغرات) */
      async imageNames(){const {settings:st,products}=await this.load(true),pre=await prefix();
        const urls=[st.logo,st.heroImage,...products.flatMap(p=>p.images||[])].filter(x=>x?.startsWith(pre));
        return [...new Set(urls.map(x=>x.slice(IMAGES.length+1)).flatMap(n=>n.includes("_ht.")?[n,n.replace("_ht.","_th.")]:[n]))]},
      getImage,
      /* files: {"المتجر/الملف": Blob}. لو المتجر اتعمل من جديد الروابط بتتحدّث للمجلد الجديد */
      async restoreImages(files){const sid=await shopId(),moved=new Map();let done=0,failed=0;
        for(const [name,blob] of Object.entries(files)){const file=name.split("/")[1]||"";if(!/^[A-Za-z0-9_.-]{1,80}$/.test(file)){failed++;continue}
          const target=sid+"/"+file;
          try{await put(target,blob);done++}catch(e){if(e.status===409||/موجود بالفعل/.test(e.message))done++;else{failed++;continue}}
          moved.set(name,IMAGES+"/"+target)}
        if(moved.size){/* المقارنة باسم المتجر/الملف، علشان الروابط القديمة من مشروع تاني تتحدّث كمان */
          const key=x=>/[0-9a-f-]{36}\/[A-Za-z0-9_.-]+$/.exec(x||"")?.[0],map=x=>moved.get(key(x))||x,hit=x=>map(x)!==x;
          for(const r of await every("/rest/v1/products?shop_id=eq."+sid+"&select=id,data&order=id"))
            if(r.data.images?.some(hit))await this.saveProduct({...r.data,id:r.id,images:r.data.images.map(map),base:r.data});
          const st=await settings();
          if(hit(st.logo)||hit(st.heroImage))await this.saveSettings({...st,logo:map(st.logo),heroImage:map(st.heroImage)})}
        return {done,failed}},
    };
  }
  return URL_&&KEY?(SLUG?remote():{mode:"remote",load:async()=>{throw Error("رابط المتجر ناقص: أضف ?shop=slug")},hasAccount:async()=>true,isLoggedIn:async()=>false,login:async()=>{throw Error("رابط المتجر ناقص: أضف ?shop=اسم-المحل")},recover:async()=>{throw Error("رابط المتجر ناقص: أضف ?shop=اسم-المحل")},resetPassword:async()=>{throw Error("رابط المتجر ناقص: أضف ?shop=اسم-المحل")}}):local();
})();
