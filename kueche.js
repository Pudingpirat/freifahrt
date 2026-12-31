'use strict';
/* Schwerpunkt von Restaurants. Aus den Kartenpaketen (Eigenschaft "k", Quelle Overture Maps), sonst am Namen erkannt.
   [Name, Begriffe für die Suche, Erkennung am Namen] */
const KUECHE = {
  mc: ['McDonald’s', 'mc mcdonalds mcdonald\'s mcces mcdoof burger', /\bmc ?donald/i],
  bk: ['Burger King', 'bk burger king', /burger ?king/i],
  steak: ['Steakhaus', 'steak steakhouse grill fleisch', /steak|churrasc|asado/i],
  grill: ['Grill', 'grill bbq barbecue fleisch', /\bbbq\b|barbecue|smokehouse|grillhaus|grillrestaurant/i],
  burger: ['Burger', 'burger hamburger', /burger|five guys|hans im gl/i],
  doener: ['Döner', 'döner doener kebab kebap türkisch', /d[öo]e?ner|kebab|kebap|d[üu]r[üu]m|gem[üu]se ?keb/i],
  tuerkisch: ['Türkisch', 'türkisch ocakbasi', /ocakba|anatol|bosporus|istanbul|t[üu]rkisch|k[öo]fte/i],
  pizza: ['Pizza', 'pizza pizzeria italienisch', /pizz|domino'?s/i],
  italienisch: ['Italienisch', 'italienisch italiener pasta', /tratt?oria|ristorante|osteria|italia|\bpasta|vapiano|l'osteria|da (mario|toni|luigi|franco|gino)/i],
  griechisch: ['Griechisch', 'griechisch grieche gyros', /gyros|taverna|akropolis|athen\b|athos|\bzorbas|poseidon|mykonos|santorini|delphi|olympia|korfu|kreta\b|hellas|griech/i],
  sushi: ['Sushi, Japanisch', 'sushi japanisch japaner ramen', /sushi|ramen|japan|tokyo|\budon/i],
  chinesisch: ['Chinesisch', 'chinesisch chinese asiatisch', /china|chines|peking|mandarin|shanghai|hong ?kong|jade|gro(ss|ß)e mauer/i],
  vietnam: ['Vietnamesisch', 'vietnamesisch vietnamese pho asiatisch', /viet|\bph[oở]\b|saigon|hanoi|banh ?mi/i],
  thai: ['Thailändisch', 'thailändisch thai asiatisch', /\bthai|bangkok|siam/i],
  indisch: ['Indisch', 'indisch inder curry', /indi(a|sch|en)|tandoor|\btaj\b|maharaj|bombay|punjab|ganesha/i],
  korea: ['Koreanisch', 'koreanisch koreaner asiatisch bbq', /korea|seoul|bibimbap/i],
  asia: ['Asiatisch', 'asiatisch asia wok', /\basia|\bwok\b|mongol/i],
  mexiko: ['Mexikanisch', 'mexikanisch mexikaner tacos burrito tex-mex', /mexi|taco|burrito|enchilada|sausalitos|cantina/i],
  tapas: ['Spanisch, Tapas', 'spanisch spanier tapas', /tapas|bodega|espa[nñ]|spanisch/i],
  amerika: ['Amerikanisch', 'amerikanisch diner', /american|\bdiner\b|route 66/i],
  fisch: ['Fisch', 'fisch meeresfrüchte', /fisch(?!er)|nordsee|\bfish/i],
  haehnchen: ['Hähnchen', 'hähnchen chicken wings', /h[äa]e?hnchen|h[äa]e?ndl|chicken|\bkfc\b|wienerwald/i],
  deutsch: ['Deutsche Küche', 'deutsch gutbürgerlich schnitzel hausmannskost', /schnitzel|gasthof|gasthaus|ratskeller|wirtshaus|brauhaus|zum (goldenen|gr[üu]nen|schwarzen|wei(ss|ß)en|alten) |bauernstube|bergh[üu]tte|waldgastst|gastst[äa]tte/i],
  imbiss: ['Imbiss', 'imbiss currywurst pommes bratwurst', /imbiss|curry ?wurst|pommes|bratwurst|\bgrillstube|schnellrestaurant/i],
  arabisch: ['Orientalisch', 'orientalisch arabisch libanesisch syrisch falafel schawarma', /falafel|shawarma|schawarma|liban|beirut|damask|syri|orient|persi/i],
  afrika: ['Afrikanisch', 'afrikanisch äthiopisch', /afrik|[äa]e?thiop|eritre/i],
  balkan: ['Balkan', 'balkan kroatisch cevapcici', /balkan|kroat|dalmati|adria|cevap|split\b|dubrovnik/i],
  osteuropa: ['Osteuropäisch', 'polnisch russisch ungarisch georgisch', /georgisch|polnisch|russisch|ungar|pusz?ta/i],
  franz: ['Französisch', 'französisch flammkuchen crepes', /brasserie|cr[eê]pe|flammkuchen|fran[zc]/i],
  veggie: ['Vegetarisch, vegan', 'vegetarisch vegan salat bowl', /vegan|vegetar|veggie|\bsalat|bowl/i],
  brunch: ['Frühstück', 'frühstück brunch', /fr[üu]hst[üu]ck|brunch/i],
  buffet: ['Buffet', 'buffet all you can eat', /buffet|all you can eat/i]
};
const kuecheName = n => Object.keys(KUECHE).find(k => KUECHE[k][2].test(n || '')) || '';
const KETTE = {mc: ['M', '#c8102e', '#ffc72c'], bk: ['BK', '#8a3d12', '#fff3dc']};
const kuecheVon = p => { if (katVon(p) !== 'essen') return ''; const n = kuecheName(p.name); return KETTE[n] ? n : KUECHE[p.k] ? p.k : kuecheName(p['name:de'] || p.name) || (p.subclass === 'fast_food' ? 'imbiss' : ''); };
/* Ketten zählen auch als Burger */
const passt = (p, k) => { const v = kuecheVon(p); return v === k || k === 'burger' && !!KETTE[v]; };
const zeichen = (o, g = 30) => { const k = KETTE[o.kueche]; return k ? `<span aria-hidden="true" style="flex:none;display:grid;place-items:center;width:${g}px;height:${g}px;border-radius:${g / 4}px;background:${k[1]};color:${k[2]};font-weight:800;font-size:${g / (k[0].length > 1 ? 2.1 : 1.5)}px">${k[0]}</span>` : symbol(o.kat, g); };
