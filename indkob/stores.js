// Forretninger i Nyborg. Ikon = farvet mærke med initialer (ikke de officielle logoer).
const STORES={
  netto:{name:"Netto",url:"https://netto.dk/netto-avisen/",color:"#ffcc00",fg:"#c00",txt:"N"},
  rema:{name:"Rema 1000",url:"https://www.rema1000.dk/avis",color:"#003a8f",fg:"#fff",txt:"R"},
  lidl:{name:"Lidl",url:"https://www.lidl.dk/c/tilbudsavis/s10013730",color:"#0050aa",fg:"#ffe000",txt:"L"},
  foetex:{name:"Føtex",url:"https://www.foetex.dk/foetex-avis/",color:"#0b3b8c",fg:"#fff",txt:"F"},
  bilka:{name:"Bilka",url:"https://www.bilka.dk/",color:"#e30613",fg:"#fff",txt:"B"},
  kvickly:{name:"Kvickly",url:"https://kvickly.coop.dk/",color:"#d6001c",fg:"#fff",txt:"K"},
  superbrugsen:{name:"SuperBrugsen",url:"https://superbrugsen.coop.dk/",color:"#d6001c",fg:"#fff",txt:"SB"},
  meny:{name:"Meny",url:"https://meny.dk/",color:"#b00020",fg:"#fff",txt:"M"},
  aldi:{name:"Aldi",url:"https://www.aldi.dk/",color:"#00005f",fg:"#fff",txt:"A"},
  spar:{name:"Spar",url:"https://spar.dk/",color:"#00833e",fg:"#fff",txt:"S"}
};
function storeIcon(id){
  const s=STORES[id]||{name:id,color:"#888",fg:"#fff",txt:(id||"?")[0].toUpperCase()};
  const e=document.createElement("span");
  e.className="sicon";e.title=s.name;e.textContent=s.txt;
  e.style.background=s.color;e.style.color=s.fg;return e;
}
