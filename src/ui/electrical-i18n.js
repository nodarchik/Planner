// Electrical plan strings: English text is the key; `ka` gives the Georgian. Language is kept in localStorage, default Georgian.
import { DEFAULT_ID, PROJECT } from '../plan/project.js';

const KEY = 'palace1-elec-lang';
export const ka = {
  'Electrical plan': 'ელექტრო გეგმა',
  '{0} — electrical plan': '{0} — ელექტრო გეგმა',
  Legend: 'პირობითი აღნიშვნები',
  Schedule: 'სპეციფიკაცია',
  Room: 'ოთახი',
  Total: 'სულ',
  Date: 'თარიღი',
  Scale: 'მასშტაბი',
  Heights: 'სიმაღლეები',
  'metres above finished floor': 'მეტრი სუფთა იატაკიდან',
  Totals: 'ჯამი',
  Socket: 'როზეტი',
  Sockets: 'როზეტები',
  'Socket, single': 'ერთმაგი როზეტი',
  'Socket, double': 'ორმაგი როზეტი',
  'Socket, IP44 (wet area / outdoor)': 'ტენგამძლე როზეტი IP44 (სველი წერტილი / გარე)',
  'TV / aerial socket': 'სატელევიზიო როზეტი',
  'Data (network) socket': 'ინტერნეტის როზეტი (LAN)',
  Switch: 'ჩამრთველი',
  Switches: 'ჩამრთველები',
  '1-gang switch': 'ერთკლავიშიანი ჩამრთველი',
  '2-gang switch': 'ორკლავიშიანი ჩამრთველი',
  '3-gang switch': 'სამკლავიშიანი ჩამრთველი',
  'Two-way switch': 'გამტარი ჩამრთველი',
  'auto (door)': 'კართან (ავტომატური)',
  Light: 'სანათი',
  Lights: 'სანათები',
  'Ceiling light': 'ჭერის სანათი',
  'Recessed downlight': 'ჩაშენებული წერტილოვანი სანათი',
  'Pendant / chandelier': 'დაკიდებული სანათი / ჭაღი',
  'LED strip': 'LED ლენტი',
  'Track light (spots)': 'ტრეკული სანათი (სპოტები)',
  'Wall light': 'კედლის სანათი (ბრა)',
  'Built-in lamp (made by an item, not editable here)':
    'ავეჯის განათება (ავეჯის ნაწილი, აქ არ რედაქტირდება)',
  'Switch to light link': 'კავშირი ჩამრთველსა და სანათს შორის',
  Select: 'არჩევა',
  Furniture: 'ავეჯი',
  Dimensions: 'ზომები',
  Undo: 'გაუქმება',
  Redo: 'გამეორება',
  Fit: 'მორგება',
  Print: 'ბეჭდვა',
  Close: 'დახურვა',
  'Esc closes': 'Esc ხურავს',
  Delete: 'წაშლა',
  Kind: 'ტიპი',
  Note: 'შენიშვნა',
  '3D plate': '3D ფირფიტა',
  '3D view': '3D ხედი',
  Controls: 'მართავს',
  // rooms by id
  'room:bed1': 'საძინებელი 1',
  'room:closet1': 'გარდერობი',
  'room:bed2': 'საბავშვო ოთახი',
  'room:bath': 'აბაზანა',
  'room:corridor': 'დერეფანი',
  'room:hall': 'ჰოლი',
  'room:kitchenArea': 'სამზარეულო',
  'room:studio': 'მისაღები + სასადილო',
  'room:office': 'კაბინეტი',
  'room:wc': 'სტუმრის საშხაპე',
  'room:balconyW': 'დასავლეთის აივანი',
  'room:balconyE': 'აღმოსავლეთის აივანი',
  // notes (lower case)
  'note:fridge': 'მაცივარი',
  'note:dishwasher': 'ჭურჭლის სარეცხი მანქანა',
  'note:coffee machine': 'ყავის აპარატი',
  'note:oven 16 a': 'ღუმელი 16 A',
  'note:gas hob ignition': 'გაზქურის ანთება',
  'note:worktop': 'სამუშაო ზედაპირი',
  'note:bar': 'ბარი',
  'note:washer': 'სარეცხი მანქანა',
  'note:dryer': 'საშრობი მანქანა',
  'note:robot vacuum': 'რობოტი მტვერსასრუტი',
  'note:towel rail': 'პირსახოცის საშრობი',
  'note:towel dryer': 'პირსახოცის საშრობი',
  'note:mirror outlet': 'სარკის როზეტი',
  'note:mirror light': 'სარკის განათება',
  'note:exhaust fan': 'გამწოვი ვენტილატორი',
  'note:sofa': 'დივანი',
  'note:desk': 'სამუშაო მაგიდა',
  'note:dining': 'სასადილო მაგიდა',
  'note:tv wall': 'ტელევიზორის კედელი',
  'note:tv wall low': 'ტელევიზორის კედელი (ქვედა)',
  'note:beauty table': 'სატუალეტო მაგიდა',
  'note:closet': 'გარდერობი',
  'note:console': 'კონსოლი',
  'note:bench bay': 'სკამის ნიშა',
  'note:router / intercom': 'როუტერი / დომოფონი',
  'note:intercom': 'დომოფონი',
  'note:shelving': 'თაროები',
  'note:balcony light': 'აივნის განათება',
  'note:pendant': 'დაკიდებული სანათი',
  'note:wall': 'კედლის სანათი',
  // not in the glossary: translated in the same plain style
  h: 'სიმ.',
  'prefix:TV': 'TV',
  'prefix:D': 'LAN',
  'Outside rooms': 'ოთახებს გარეთ',
  'Built-in lamp': 'ავეჯის განათება',
  'Door switch (auto)': 'კართან (ავტომატური)',
  'the room': 'ოთახი',
  'made by {0} · {1} lm': 'ეკუთვნის: {0} · {1} lm',
  '+ Socket': '+ როზეტი',
  '+ Switch': '+ ჩამრთველი',
  '+ Light': '+ სანათი',
  Tool: 'ინსტრუმენტი',
  'Type to add': 'დასამატებელი ტიპი',
  'Electrical plan tools': 'ელექტრო გეგმის ინსტრუმენტები',
  Language: 'ენა',
  'Click a symbol · drag to move · Delete removes · wheel zooms · drag empty space pans':
    'დააჭირეთ სიმბოლოს · გადაათრიეთ გადასაადგილებლად · Delete შლის · ბორბალი ცვლის მასშტაბს · ცარიელ ადგილზე გადათრევა ხედს ამოძრავებს',
  'Click near a wall to add a socket': 'როზეტის დასამატებლად დააჭირეთ კედელთან',
  'Click near a wall to add a switch': 'ჩამრთველის დასამატებლად დააჭირეთ კედელთან',
  'Click in a room to add a light': 'სანათის დასამატებლად დააჭირეთ ოთახში',
  'Click inside a room to place a light.': 'სანათის დასაყენებლად დააჭირეთ ოთახის შიგნით.',
  'Click within 0.40 m of a wall, clear of doors and windows.':
    'დააჭირეთ კედლიდან 0.40 მ-ში, კარებისა და ფანჯრების გარეშე.',
  'That spot is inside an opening.': 'ეს ადგილი ღიობშია.',
  'Built-in lamps belong to another item: remove them in Edit plan.':
    'ჩაშენებული ნათურები სხვა ელემენტს ეკუთვნის: წაშალეთ „Edit plan“-ში.',
  'Click a symbol to edit it. Tools: + Socket / + Switch (click within 0.40 m of a wall) / + Light (click in a room). Drag a symbol to move it. Delete removes it. Wheel zooms, drag on empty space pans.':
    'დააჭირეთ სიმბოლოს რედაქტირებისთვის. ინსტრუმენტები: + როზეტი / + ჩამრთველი (დააჭირეთ კედლიდან 0.40 მ-ში) / + სანათი (დააჭირეთ ოთახში). გადაათრიეთ სიმბოლო გადასაადგილებლად. Delete შლის. ბორბალი ცვლის მასშტაბს, ცარიელ ადგილზე გადათრევა ხედს ამოძრავებს.',
  'Placed by the door leaf. Delete sets leaf.switch to false on this opening.':
    'მოთავსებულია კარის ფრთასთან. წაშლა ამ ღიობზე leaf.switch-ს false-ზე აყენებს.',
  'Edit it in Edit plan (its owner item). It can be a target of a switch link.':
    'რედაქტირდება „Edit plan“-ში (მფლობელი ელემენტი). შეიძლება იყოს ჩამრთველთან კავშირის სამიზნე.',
  'Height (m)': 'სიმაღლე (მ)',
  Gangs: 'კლავიშების რაოდენობა',
  Ways: 'ჩართვის სქემა',
  'one-way': 'ჩვეულებრივი',
  'two-way': 'გამტარი',
  'Link lights': 'სანათების დაკავშირება',
  'Linking: click lights, Esc ends': 'დაკავშირება: დააჭირეთ სანათებს, Esc ასრულებს',
  'nothing linked': 'არაფერია დაკავშირებული',
  Symbol: 'სიმბოლო',
  Lumens: 'ლუმენი',
  Kelvin: 'კელვინი',
  'Wall light (sconce): edit it in Edit plan.': 'კედლის სანათი (ბრა): რედაქტირდება „Edit plan“-ში.',
  'h = mounting height in metres above finished floor (centre). Small figures along a wall = distance to the nearer wall end or door frame (m). Switches marked "auto (door)" sit beside the door leaf.':
    'სიმ. = სამონტაჟო სიმაღლე მეტრებში სუფთა იატაკიდან (ცენტრი). კედლის გასწვრივ მცირე რიცხვები = მანძილი უახლოესი კედლის ბოლომდე ან კარის კოლოფამდე (მ). „კართან (ავტომატური)“-ით მონიშნული ჩამრთველები კარის ფრთასთან მდებარეობს.',
  '1:50 (A3 landscape)': '1:50 (A3 ალბომური)',
  '{0} sockets · {1} switches · {2} light points':
    '{0} როზეტი · {1} ჩამრთველი · {2} განათების წერტილი',
  Single: 'ერთმაგი',
  Double: 'ორმაგი',
  IP44: 'IP44',
  TV: 'TV',
  Data: 'LAN',
  Ceiling: 'ჭერის',
  Recessed: 'ჩაშენებული წერტილოვანი',
  Pendant: 'დაკიდებული',
  LED: 'LED',
  Track: 'ტრეკული',
  Wall: 'კედლის',
  'Built-in': 'ავეჯის განათება',
  Sgl: 'ერთ.',
  Dbl: 'ორმ.',
  Sw: 'ჩამრთ.',
  Ceil: 'ჭერ.',
  Down: 'წერტ.',
  Pend: 'დაკ.',
  Strip: 'LED',
  Built: 'ავეჯ.',
  lm: 'lm',
  'Sgl/Dbl = single/double sockets, Sw = switch plates.':
    'ერთ./ორმ. = ერთმაგი/ორმაგი როზეტები, ჩამრთ. = ჩამრთველის ფირფიტები.',
  'Switches count wall plates. Lights: ceiling, recessed, pendant, strip, track and wall points; "Built-in" are lamps made inside other items (mirror bars, shelf lighting, ...).':
    'ჩამრთველები ითვლება კედლის ფირფიტებით. სანათები: ჭერის, ჩაშენებული, დაკიდებული, ლენტის, ტრეკის და კედლის წერტილები; „ავეჯის განათება“ — სხვა ელემენტებში ჩაშენებული ნათურები (სარკის განათება, თაროების განათება, ...).',
  along: 'კედლის გასწვრივ',
};
export const en = Object.fromEntries(
  Object.keys(ka).map((k) => [k, k.replace(/^(room|note|prefix):/, '')]),
);
let lang = (() => {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'ka';
  } catch (e) {
    return 'ka';
  }
})();
export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'ka';
  try {
    localStorage.setItem(KEY, lang);
  } catch (e) {
    /* storage blocked */
  }
}
export const t = (key, ...a) =>
  String((lang === 'ka' ? ka[key] : en[key]) ?? key).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const roomName = (r) =>
  (lang === 'ka' && PROJECT === DEFAULT_ID && ka[`room:${r.id}`]) || r.name || r.id;
export const tn = (note) =>
  (lang === 'ka' && ka[`note:${String(note).trim().toLowerCase()}`]) || note;
