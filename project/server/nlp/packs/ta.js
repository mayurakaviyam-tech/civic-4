// Tamil rule pack (ta-IN). Same shape as en.js plus two optional hooks the engine uses:
//   extractLocation(text) -> string|null    (Tamil place names have case suffixes, so plain regexes don't fit)
//   toEnglish(text)       -> string         (English summary of a Tamil location, for officers)
// Matching is by Tamil stems/substrings: JS \b does not work for Tamil script.
// Mixed Tamil/English ("Tanglish") input falls back to the English pack in the engine.

// [Tamil, English]. Spoken variants of the same area are separate rows.
const AREAS = [
  ['அண்ணா நகர்', 'Anna Nagar'], ['டி நகர்', 'T Nagar'], ['தி நகர்', 'T Nagar'], ['தியாகராய நகர்', 'T Nagar'],
  ['அடையாறு', 'Adyar'], ['வேளச்சேரி', 'Velachery'], ['மயிலாப்பூர்', 'Mylapore'], ['தாம்பரம்', 'Tambaram'],
  ['கிண்டி', 'Guindy'], ['கோடம்பாக்கம்', 'Kodambakkam'], ['பெரம்பூர்', 'Perambur'], ['பெசன்ட் நகர்', 'Besant Nagar'],
  ['போரூர்', 'Porur'], ['சைதாப்பேட்டை', 'Saidapet'], ['எழும்பூர்', 'Egmore'], ['நுங்கம்பாக்கம்', 'Nungambakkam'],
  ['ராயப்பேட்டை', 'Royapettah'], ['திருவான்மியூர்', 'Thiruvanmiyur'], ['சோழிங்கநல்லூர்', 'Sholinganallur'],
  ['வடபழனி', 'Vadapalani'], ['அம்பத்தூர்', 'Ambattur'], ['ஆவடி', 'Avadi'], ['குரோம்பேட்டை', 'Chromepet'],
  ['பல்லாவரம்', 'Pallavaram'], ['பள்ளிக்கரணை', 'Pallikaranai'], ['மேடவாக்கம்', 'Medavakkam'], ['கொளத்தூர்', 'Kolathur'],
  ['திருவொற்றியூர்', 'Tiruvottiyur'], ['தண்டையார்பேட்டை', 'Tondiarpet'], ['வண்ணாரப்பேட்டை', 'Washermanpet'],
  ['கோயம்பேடு', 'Koyambedu'], ['அசோக் நகர்', 'Ashok Nagar'], ['கே.கே. நகர்', 'K K Nagar'], ['திருவல்லிக்கேணி', 'Triplicane'],
  ['மந்தைவெளி', 'Mandaveli'], ['ஆழ்வார்பேட்டை', 'Alwarpet'], ['நங்கநல்லூர்', 'Nanganallur'], ['பெருங்குடி', 'Perungudi'],
  ['ஆலந்தூர்', 'Alandur'], ['முகப்பேர்', 'Mogappair'], ['கீழ்ப்பாக்கம்', 'Kilpauk'], ['செம்மஞ்சேரி', 'Semmencherry'],
].sort((a, b) => b[0].length - a[0].length);

// Dropping the final virama lets "நகர்" and "நகரில்" both match the same stem.
const stem = (s) => s.replace(/்$/, '');

// Words that may follow an area name and belong to the address ("5வது தெரு", "பேருந்து நிறுத்தம்").
const TAIL_BASES = ['தெரு', 'சாலை', 'நிறுத்த', 'சந்திப்பு', 'குறுக்கு', 'பிரதான', 'மெயின்', 'ரோடு', 'பூங்கா', 'பேருந்து', 'ரயில்', 'நிலைய', 'கோயில்', 'மருத்துவமனை', 'பள்ளி'];
// Locative forms -> base form ("தெருவில்" -> "தெரு").
const LOCATIVE = {
  தெருவில்: 'தெரு', சாலையில்: 'சாலை', நிறுத்தத்தில்: 'நிறுத்தம்', சந்திப்பில்: 'சந்திப்பு', பூங்காவில்: 'பூங்கா',
  ரோட்டில்: 'ரோடு', மருத்துவமனையில்: 'மருத்துவமனை', பள்ளியில்: 'பள்ளி', கோயிலில்: 'கோயில்', நிலையத்தில்: 'நிலையம்',
  அருகில்: '', அருகே: '', எதிரில்: '', பக்கத்தில்: '',
};
const STOP = new Set(['பெரிய', 'ஒரு', 'இந்த', 'அந்த', 'உள்ள', 'மிகவும்', 'ரொம்ப', 'சின்ன', 'சிறிய', 'இருக்கிறது', 'இருக்கு']);

function extractLocation(text) {
  for (const [ta] of AREAS) {
    const s = stem(ta);
    const i = text.indexOf(s);
    if (i < 0) continue;
    const rest = text.slice(i + s.length);
    // consume the remainder of the matched word (case suffix such as "ில்"), then the address tail
    const tokens = rest.replace(/^[\p{M}\p{L}]*/u, '').split(/\s+/).filter(Boolean);
    const tail = [];
    for (let k = 0; k < Math.min(tokens.length, 5); k++) {
      const tok = tokens[k].replace(/[.,!?]+$/, '');
      if (tok.startsWith('தெரு') && /^(விளக்|விளக்கு)/.test(tokens[k + 1] || '')) break; // "தெரு விளக்கு" = streetlight, not an address
      const base = tok in LOCATIVE ? LOCATIVE[tok] : tok;
      const isTail = /^\d/.test(tok) || TAIL_BASES.some((b) => base.startsWith(b));
      if (!isTail) break;
      if (base) tail.push(base);
      if (tok in LOCATIVE) break; // a locative ends the phrase
    }
    return [ta, ...tail].join(' ');
  }
  // No known area: try the words just before a street/road word ("காந்தி தெருவில் குழி").
  const m = text.match(/((?:[\p{L}\p{M}\d]+\s+){0,2})(தெரு|சாலை)(?:வில்|யில்)?/u);
  if (m) {
    const words = m[1].trim().split(/\s+/).filter((w) => w && !STOP.has(w));
    if (words.length) return `${words.join(' ')} ${m[2]}`;
  }
  return null;
}

const TAIL_EN = { தெரு: 'Street', சாலை: 'Road', நிறுத்தம்: 'Bus Stop', சந்திப்பு: 'Junction', பூங்கா: 'Park', பிரதான: 'Main', குறுக்கு: 'Cross', ரோடு: 'Road', மெயின்: 'Main', நிலையம்: 'Station' };

function toEnglish(text) {
  let t = text;
  for (const [ta, en] of AREAS) t = t.split(ta).join(en);
  t = t.replace(/பேருந்து\s+நிறுத்தம்/g, 'Bus Stop');
  t = t.replace(/(\d+)வது/g, (_, n) => {
    const v = Number(n) % 100;
    const suffix = v >= 11 && v <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[Number(n) % 10] || 'th';
    return `${n}${suffix}`;
  });
  for (const [ta, en] of Object.entries(TAIL_EN)) t = t.split(ta).join(en);
  return t;
}

export default {
  code: 'ta',
  speechLang: 'ta-IN',

  statusPatterns: [
    /நிலை/, /என்\s?புகார்/, /எனது\s?புகார்/, /புகார்.*(என்ன ஆன|எப்படி|தீர்க்கப்பட்ட)/, /கண்காணி/,
    /\bstatus\b/i,
  ],

  categoryKeywords: {
    POTHOLE: [
      [/குழி/, 3], [/பள்ளம்/, 3], [/சாலை\s?(சேதம்|உடைந்|பழுது)/, 3], [/ரோடு\s?(சேதம்|உடைந்)/, 3],
      [/பாட்?\s?ஹோல்|போட்?\s?ஹோல்|பொத்?\s?ஹோல்|பாத்\s?ஹோல்|பொத்தோல்/, 3],
      [/\b(kuzhi|kuli|pallam)\b/i, 3], [/சாலை|ரோடு/, 1],
    ],
    GARBAGE: [
      [/குப்பை/, 3], [/கழிவு/, 3], [/அள்ளவில்லை|அகற்றவில்லை/, 3], [/கார்பேஜ்|கார்பேஜ/, 3], [/துர்நாற்றம்/, 1],
      [/\b(kuppai|kuppa)\b/i, 3],
    ],
    STREETLIGHT: [
      [/தெரு\s?விளக்கு/, 3], [/மின்\s?விளக்கு/, 3], [/ஸ்ட்ரீட்\s?லைட்/, 3], [/விளக்கு/, 2], [/எரியவில்லை|இயங்கவில்லை/, 1],
      [/இருட்டு/, 1], [/\b(vilakku|vilaku)\b/i, 3],
    ],
  },

  severity: {
    high: [/பெரிய/, /ஆபத்து|ஆபத்தான/, /விபத்து/, /மருத்துவமனை/, /பள்ளிக்கூடம்/, /(முக்கிய|பிரதான)\s?சாலை/, /நிரம்பி\s?வழி/, /ஆழமான/, /முழுவதும்\s?இருட்டு/],
    low: [/சிறிய/, /சின்ன/],
  },

  locationPrepositions: /(?:அருகில்|எதிரில்|அருகே)/i,
  extractLocation,
  toEnglish,

  gazetteer: [],
  cityPatterns: [/சென்னை/],

  // Spoken-ID support: "சி எல் ..." -> "CL", Tamil number words -> digits.
  idPrefixPatterns: [/சி\s?எல்/g],
  digitWords: {
    பூஜ்யம்: '0', சைபர்: '0', ஒன்று: '1', இரண்டு: '2', மூன்று: '3', நான்கு: '4', ஐந்து: '5', ஆறு: '6', ஏழு: '7', எட்டு: '8', ஒன்பது: '9',
  },
};
