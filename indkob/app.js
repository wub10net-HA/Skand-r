const DEFAULT_CATS=["Frugt & grønt","Mejeri","Kød & fisk","Brød","Kolonial","Frost","Drikke","Husholdning","Andet"];
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
let items=load("items",[]), offers=load("offers",[]), tombs=load("tombs",{});
const $=id=>document.getElementById(id);
const norm=s=>s.toLowerCase().trim();
const allCats=()=>[...new Set([...DEFAULT_CATS,...items.map(i=>i.cat)])];
const status=t=>$("status").textContent=t;

// Simpel kategori-gæt, så importerede varer ikke alle havner i "Andet"
const GUESS={"Frugt & grønt":/æble|banan|agurk|tomat|salat|kartof|løg|gulerod|frugt|grønt|peber|citron|appelsin|avocado/,
"Mejeri":/mælk|ost|smør|yoghurt|skyr|fløde|æg|creme/,"Kød & fisk":/kød|kylling|bøf|pølse|bacon|laks|fisk|hakket|skinke|rejer/,
"Brød":/brød|rugbrød|bolle|toast|bagel|kage/,"Frost":/frost|is$|pizza/,"Drikke":/vand|juice|cola|øl|vin|kaffe|te$|sodavand|sirup/,
"Husholdning":/toiletpapir|vaskemiddel|opvask|affaldspose|køkkenrulle|sæbe|tandpasta|shampoo/,
"Kolonial":/mel|sukker|pasta|ris|havre|müsli|konserves|olie|krydder|sauce|ketchup|bønner/};
const guessCat=n=>Object.keys(GUESS).find(c=>GUESS[c].test(norm(n)))||"Andet";

const save=(sync=true)=>{localStorage.setItem("items",JSON.stringify(items));localStorage.setItem("offers",JSON.stringify(offers));localStorage.setItem("tombs",JSON.stringify(tombs));render();if(sync)queueSync()};
// Slettede varer huskes som markeringer, så en sletning også når den anden telefon
const removeItems=pred=>{const now=Date.now();for(const i of items)if(pred(i))tombs[i.id]=now;items=items.filter(i=>!pred(i))};

const STOP=new Set(["til","med","uden","og","i","af","m","u"]);
const wordsOf=s=>norm(s).split(/[^a-zæøåéü0-9]+/).filter(Boolean);
// Ordene i varen skal findes i tilbuddets navn: korte ord (1-2 tegn) som helt ord,
// 3 tegn som ordstart, længere ord må også stå inde i et sammensat ord (skyr → skyrdrik).
// Pris pr. kg / liter / stk ud fra mængden, hvis den kendes
function unitInfo(o){
  if(!o.amount||!o.unit||o.price==null)return null;
  if(o.unit==="g")return{v:o.price/o.amount*1000,u:"kg"};
  if(o.unit==="ml")return{v:o.price/o.amount*1000,u:"l"};
  return{v:o.price/o.amount,u:"stk"};
}
const kr=n=>(Math.round(n*100)/100).toLocaleString("da-DK",{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2});
const isSale=o=>!!(o.original||o.until);
// Billigste først: pr. kg/l/stk i den enhed de fleste har, resten bagefter efter pakkepris
function pillExtra(o,el){
  const u=unitInfo(o);
  if(u){const e=document.createElement("span");e.className="unit";e.textContent=`${kr(u.v)} kr/${u.u}`;el.append(e)}
  if(o._cheapest){const e=document.createElement("span");e.className="best";e.textContent="Billigst";el.append(e)}
  if(isSale(o)){const e=document.createElement("span");e.className="sale";e.textContent="Tilbud";el.append(e)}
}
function matchOffers(item){
  const iw=wordsOf(item.name).filter(w=>!STOP.has(w));
  const today=new Date().toISOString().slice(0,10);
  const hits=offers.filter(o=>{
    if(o.until&&o.until<today)return false;
    const ow=wordsOf(o.name);
    const mt=w=>(w.length<=2?ow.includes(w):w.length===3?ow.some(x=>x.startsWith(w)):ow.some(x=>x.includes(w)));
    const need=iw.filter(w=>w.length>=3&&!/\d/.test(w));
    return need.length?need.every(mt):iw.some(mt);
  });
  const cnt={};for(const o of hits){const u=unitInfo(o);if(u)cnt[u.u]=(cnt[u.u]||0)+1}
  const main=Object.keys(cnt).sort((x,y)=>cnt[y]-cnt[x])[0];
  const key=o=>{const u=unitInfo(o),f=o.from&&o.from>today?2:0;return u&&u.u===main?[f,u.v]:[f+1,o.price??1e9]};
  hits.sort((a,b)=>{const x=key(a),y=key(b);return x[0]-y[0]||x[1]-y[1]});
  if(hits.length&&unitInfo(hits[0])?.u===main&&!(hits[0].from>today))hits[0]._cheapest=true;
  for(let i=1;i<hits.length;i++)delete hits[i]._cheapest;
  return hits;
}

const CAT_COLORS={"Frugt & grønt":"#4caf50","Mejeri":"#5aa9e6","Kød & fisk":"#e0605e","Brød":"#d9a45b","Kolonial":"#b08968","Frost":"#74c7d9","Drikke":"#9b7fd1","Husholdning":"#8a9ba8","Andet":"#7f8c8d"};
const catColor=c=>CAT_COLORS[c]||`hsl(${[...c].reduce((h,ch)=>(h*31+ch.charCodeAt(0))%360,7)} 45% 55%)`;
const EMPTY='<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46" fill="var(--tint)"/><path d="M24 40h48l-5 28a5 5 0 0 1-5 4.2H34a5 5 0 0 1-5-4.2z" fill="var(--green2)"/><path d="M34 40a14 14 0 0 1 28 0" fill="none" stroke="var(--green2)" stroke-width="5" stroke-linecap="round"/><path d="M38 50v12M48 50v12M58 50v12" stroke="var(--amber)" stroke-width="4" stroke-linecap="round"/></svg>';

function render(){
  $("cats").innerHTML=allCats().map(c=>`<option value="${c.replace(/"/g,"&quot;")}">`).join("");
  const done=items.filter(i=>i.done).length;
  $("progText").textContent=`${done} af ${items.length} købt`;
  $("progBar").style.width=items.length?Math.round(done/items.length*100)+"%":"0%";
  const list=$("list");list.textContent="";
  if(!items.length){list.innerHTML=`<div class="empty">${EMPTY}<strong>Listen er tom</strong>Skriv en vare ovenfor, eller importér en liste fra en fil eller en note.</div>`;return}
  for(const c of allCats()){
    const its=items.filter(i=>i.cat===c);if(!its.length)continue;
    const s=document.createElement("section");s.className="cat";s.style.setProperty("--c",catColor(c));
    const h=document.createElement("h2");
    const dot=document.createElement("span");dot.className="dot";
    const cnt=document.createElement("span");cnt.className="cnt";cnt.textContent=`${its.filter(i=>i.done).length}/${its.length}`;
    h.append(dot,c,cnt);s.append(h);
    for(const i of its.sort((a,b)=>a.done-b.done)){
      const d=document.createElement("div");d.className="item"+(i.done?" done":"");
      const cb=document.createElement("input");cb.type="checkbox";cb.checked=i.done;cb.id="i"+i.id;
      cb.onchange=()=>{i.done=cb.checked;i.u=Date.now();save()};
      const l=document.createElement("label");l.htmlFor=cb.id;l.append(i.name);
      for(const o of matchOffers(i).slice(0,3)){
        const r=document.createElement("small");r.className="offer";
        r.append(storeIcon(o.store));
        const nm=document.createElement("span");nm.textContent=STORES[o.store]?.name||o.store;r.append(nm);
        if(o.price!=null){const p=document.createElement("b");p.textContent=`${kr(o.price)} kr`;r.append(p)}
        pillExtra(o,r);
        if(o.original){const x=document.createElement("s");x.textContent=o.original;r.append(x)}
        if(o.from||o.until){const u=document.createElement("em");u.textContent=(o.from&&o.from>new Date().toISOString().slice(0,10)?"fra "+o.from+" ":"")+(o.until?"til "+o.until:"");r.append(u)}
        l.append(r);
      }
      const x=document.createElement("button");x.className="del";x.textContent="✕";x.setAttribute("aria-label","Slet "+i.name);
      x.onclick=()=>{removeItems(j=>j===i);save()};
      d.append(cb,l,x);s.append(d);
    }
    list.append(s);
  }
}

function addItem(name,cat){
  name=name.trim();if(!name)return false;
  items.push({id:Date.now()+Math.random(),name,cat:(cat||"").trim()||guessCat(name),done:false,u:Date.now()});return true;
}

$("form").onsubmit=e=>{
  e.preventDefault();
  if(addItem($("name").value,$("cat").value)){$("name").value="";save();$("name").focus()}
};
$("clear").onclick=()=>{removeItems(i=>i.done);save()};
// To-trins bekræftelse (virker også hvor confirm() er blokeret)
function armed(btn,label,fn){
  const orig=btn.textContent;let t;
  btn.onclick=()=>{
    if(btn.dataset.arm){clearTimeout(t);delete btn.dataset.arm;btn.textContent=orig;fn();return}
    btn.dataset.arm="1";btn.textContent="Tryk igen for at slette";
    t=setTimeout(()=>{delete btn.dataset.arm;btn.textContent=orig},3000);
  };
}
armed($("delList"),"",()=>{if(items.length){removeItems(()=>true);save();status("Indkøbslisten er slettet.")}});
armed($("delOffers"),"",()=>{offers=[];save();status("Tilbud er slettet.")});

// Tilbud: manuelt eller via import. Format ved import: butik;vare;pris;til-dato (kun butik og vare er påkrævet)
const storeId=t=>{t=norm(String(t||""));return Object.keys(STORES).find(k=>k===t||norm(STORES[k].name)===t||t.includes(k))||null};
function addOffers(rows){
  let n=0,bad=0;
  for(const r of rows){
    const st=storeId(r[0]),name=String(r[1]??"").trim();
    if(!name&&!r[0])continue;
    if(!st||!name){bad++;continue}
    const p=parseFloat(String(r[2]??"").replace(",","."));
    const u=String(r[3]??"").trim();
    offers.push({store:st,name,price:isNaN(p)?null:p,until:/^\d{4}-\d\d-\d\d$/.test(u)?u:""});n++;
  }
  save();status(`${n} tilbud tilføjet${bad?`, ${bad} rækker sprunget over (ukendt butik/vare)`:""}.`);
}
for(const [k,s] of Object.entries(STORES)){
  const l=document.createElement("a");l.href=s.url;l.target="_blank";l.rel="noopener";
  l.append(storeIcon(k),s.name);$("avisLinks").append(l);
}
$("find").onclick=async()=>{
  try{ // medfølgende tilbud lægges til de gemte (ingen dubletter)
    const r=await fetch("offers.json",{cache:"no-store"});
    if(r.ok){const key=o=>[o.store,norm(o.name),o.from||"",o.until||""].join("|");
      const fresh=(await r.json()).filter(o=>o.store in STORES),fk=new Set(fresh.map(key));
      offers=offers.filter(o=>!fk.has(key(o)));offers.push(...fresh);
      save()}
  }catch{}
  const open=items.filter(i=>!i.done);
  const out=$("findOut");out.textContent="";
  if(!open.length){out.textContent="Der er ingen varer på listen.";$("findDlg").showModal();return}
  const hit=open.filter(i=>matchOffers(i).length),miss=open.filter(i=>!matchOffers(i).length);
  const h=document.createElement("p");
  h.textContent=hit.length?`${hit.length} af ${open.length} varer har en pris.`:"Ingen priser passer til varerne.";
  out.append(h);
  for(const i of hit){
    const t=document.createElement("strong");t.textContent=i.name;out.append(t);
    for(const o of matchOffers(i)){
      const d=document.createElement("div");d.className="offer";
      d.append(storeIcon(o.store));
      const nm=document.createElement("span");nm.textContent=STORES[o.store]?.name||o.store;d.append(nm);
      if(o.price!=null){const p=document.createElement("b");p.textContent=`${kr(o.price)} kr`;d.append(p)}
      pillExtra(o,d);
      if(o.original){const x=document.createElement("s");x.textContent=o.original;d.append(x)}
      const u=document.createElement("em");u.textContent=(o.from&&o.from>new Date().toISOString().slice(0,10)?"fra "+o.from+" ":"")+(o.until?"til "+o.until:"");d.append(u);
      out.append(d);
    }
  }
  if(miss.length){
    const p=document.createElement("p");p.textContent="Søg efter pris på resten:";out.append(p);
    for(const i of miss){
      const d=document.createElement("div");const l=document.createElement("a");
      l.href="https://www.google.com/search?q="+encodeURIComponent(i.name+" tilbud Nyborg");
      l.target="_blank";l.rel="noopener";l.textContent=i.name;d.append(l);out.append(d);
    }
  }
  status(hit.length?`${hit.length} varer med pris.`:"Ingen priser passer til listen.");
  $("findDlg").showModal();
};
$("avis").onclick=()=>$("avisDlg").showModal();
$("oStore").innerHTML=Object.entries(STORES).map(([k,s])=>`<option value="${k}">${s.name}</option>`).join("");
$("addOffer").onclick=()=>$("offerDlg").showModal();
$("offerDlg").addEventListener("close",()=>{
  if($("offerDlg").returnValue!=="ok")return;
  addOffers([[$("oStore").value,$("oName").value,$("oPrice").value,$("oUntil").value]]);
  $("oName").value=$("oPrice").value=$("oUntil").value="";
});
$("impOffers").onclick=()=>$("fileOffers").click();
$("fileOffers").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{addOffers(await fileRows(f))}catch{status("Kunne ikke læse filen.")}
};

// Import
const loadScript=src=>new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=rej;document.head.append(s)});
function importLines(lines){
  let n=0;
  for(let l of lines){l=l.replace(/^[\s\-*•\d.)\[\]x☐✓]+/i,"").trim();if(l&&addItem(l))n++}
  save();status(`${n} varer importeret.`);
}
$("imp").onclick=()=>$("file").click();
async function fileRows(f){
  const ext=f.name.split(".").pop().toLowerCase();
  if(ext==="docx"){
    if(!window.mammoth)await loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js");
    return (await mammoth.extractRawText({arrayBuffer:await f.arrayBuffer()})).value.split(/\r?\n/).map(l=>l.split(/[;\t]/));
  }
  if(ext==="xlsx"||ext==="xls"){
    if(!window.XLSX)await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    const wb=XLSX.read(await f.arrayBuffer(),{cellDates:false});
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1});
  }
  return (await f.text()).split(/\r?\n/).map(l=>/[;\t]/.test(l)?l.split(/[;\t]/):l.split(","));
}
$("file").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{importRows(await fileRows(f))}catch{status("Kunne ikke læse filen.")}
};
// Række: første kolonne = vare, anden (valgfri) = kategori
function importRows(rows){
  let n=0;
  for(const r of rows){
    const name=String(r[0]??"").replace(/^[\s\-*•\d.)]+/,"").trim();
    if(!name||/^(vare|varer|item|navn)$/i.test(name))continue;
    if(addItem(name,r[1]!=null?String(r[1]):""))n++;
  }
  save();status(`${n} varer importeret.`);
}
$("pasteBtn").onclick=()=>$("dlg").showModal();
$("dlg").addEventListener("close",()=>{if($("dlg").returnValue==="ok"){importLines($("paste").value.split(/\r?\n/));$("paste").value=""}});

// ---- Fælles liste (synk via Cloudflare Worker) ----
const syncCfg=()=>({url:(localStorage.getItem("syncUrl")||"").replace(/\/+$/,""),code:localStorage.getItem("syncCode")||""});
let syncTimer=null,syncBusy=false,syncAgain=false;
const syncMsg=t=>{$("syncState").textContent=t};
function toDoc(){
  const live=items.map(i=>({id:i.id,name:i.name,cat:i.cat,done:!!i.done,u:i.u||0}));
  const dead=Object.entries(tombs).map(([id,u])=>({id:isNaN(+id)?id:+id,name:"",cat:"",done:false,u,del:true}));
  return [...live,...dead];
}
function mergeIn(remote){
  const m=new Map();
  for(const it of [...toDoc(),...remote]){
    const cur=m.get(it.id),u=it.u||0,cu=cur?cur.u||0:-1;
    if(!cur||u>cu||(u===cu&&it.del&&!cur.del))m.set(it.id,it);
  }
  const cutoff=Date.now()-30*864e5,all=[...m.values()];
  items=all.filter(i=>!i.del).map(i=>({id:i.id,name:i.name,cat:i.cat,done:!!i.done,u:i.u||0}));
  tombs={};for(const i of all)if(i.del&&(i.u||0)>=cutoff)tombs[i.id]=i.u;
  return all;
}
async function syncNow(){
  const {url,code}=syncCfg();
  if(!url||!code){syncMsg("Ikke slået til");return}
  if(syncBusy){syncAgain=true;return}
  syncBusy=true;
  try{
    const q=`${url}/list?code=${encodeURIComponent(code)}`;
    const g=await fetch(q);if(!g.ok)throw new Error(g.status===400?"Ugyldig kode":"Fejl "+g.status);
    const before=JSON.stringify([items,tombs]);
    mergeIn((await g.json()).items||[]);
    const p=await fetch(q,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:toDoc()})});
    if(!p.ok)throw new Error("Fejl "+p.status);
    if(JSON.stringify([items,tombs])!==before)save(false);
    syncMsg("Synkroniseret "+new Date().toLocaleTimeString("da-DK",{hour:"2-digit",minute:"2-digit"}));
  }catch(e){syncMsg("Offline – prøver igen ("+(e.message||"fejl")+")")}
  finally{syncBusy=false;if(syncAgain){syncAgain=false;queueSync()}}
}
function queueSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncNow,800)}
const randCode=()=>{const c="abcdefghjkmnpqrstuvwxyz23456789";const b=crypto.getRandomValues(new Uint8Array(12));return [...b].map(x=>c[x%c.length]).join("")};
$("syncBtn").onclick=()=>{const c=syncCfg();$("syncUrl").value=c.url;$("syncCode").value=c.code;$("syncDlg").showModal()};
$("syncNew").onclick=()=>{$("syncCode").value=randCode()};
$("syncOff").onclick=()=>{localStorage.removeItem("syncCode");localStorage.removeItem("syncUrl");$("syncDlg").close();syncMsg("Ikke slået til")};
$("syncDlg").addEventListener("close",()=>{
  if($("syncDlg").returnValue!=="ok")return;
  localStorage.setItem("syncUrl",$("syncUrl").value.trim());
  localStorage.setItem("syncCode",$("syncCode").value.trim());
  syncNow();
});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncNow()});
setInterval(()=>{if(!document.hidden)syncNow()},20000);
syncNow();

render();
if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
