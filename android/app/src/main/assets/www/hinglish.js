// Hinglish clean-up after speech recognition (shared by the Android & iPhone apps; the PC apps use
// app/hinglish_fix.py with the same rules):
//  * spoken numbers -> digits: "pandrah sau chattis" -> "1536", "dhai hazaar" -> "2,500", "do lakh" -> "2 lakh"
//  * common Roman-Hindi misspellings the model picks from English: "ke lie" -> "ke liye"
(function (root) {
  "use strict";
  const N = {};
  const add = (v, ...names) => names.forEach(n => { N[n] = v; });
  add(0, "shunya", "zero");
  add(1, "ek"); add(2, "do"); add(3, "teen", "tin"); add(4, "char", "chaar"); add(5, "paanch", "panch", "paach", "panj");
  add(6, "chhe", "chhah", "chheh", "chah", "che"); add(7, "saat", "sat"); add(8, "aath", "ath"); add(9, "nau"); add(10, "das", "dus");
  add(11, "gyarah", "gyara", "gyaarah", "gyaara", "igyarah"); add(12, "barah", "bara", "baarah", "baara");
  add(13, "terah", "tera", "tehra"); add(14, "chaudah", "chauda", "chodah", "choda", "chaudha");
  add(15, "pandrah", "pandra", "pandhrah", "pandhra", "pundrah"); add(16, "solah", "sola", "solha");
  add(17, "satrah", "satra", "sattrah", "sattra"); add(18, "atharah", "athara", "attharah", "atthara", "athrah");
  add(19, "unnis", "unnees", "unees", "unis", "unnish"); add(20, "bees", "bis", "biss");
  add(21, "ikkis", "ikkees", "ikis"); add(22, "baais", "bais", "baees", "baaees"); add(23, "teis", "teyis", "teiis", "taees");
  add(24, "chaubis", "chobis", "chaubees", "chaubiss"); add(25, "pachchis", "pachees", "pacchis", "pachis", "pachchees");
  add(26, "chhabbis", "chhabbees", "chabbis", "chhabis"); add(27, "sattais", "sattaees", "sataees", "sattaeis");
  add(28, "atthais", "athais", "atthaees", "athaees"); add(29, "untis", "unatis", "untees", "unattis");
  add(30, "tees", "tis"); add(31, "ikattis", "iktees", "ikatis", "ikattees"); add(32, "battis", "battees", "batis");
  add(33, "taintis", "tetis", "taitees", "tentis", "taintees"); add(34, "chautis", "chountees", "chauntis", "chontis", "chautees");
  add(35, "paintis", "pentis", "paitees", "paintees"); add(36, "chhattis", "chattis", "chhattees", "chhatis", "chattees");
  add(37, "saintis", "sentis", "saitees", "saintees"); add(38, "artis", "adtis", "adtees", "artees", "arthis");
  add(39, "untalis", "untaalis", "unchalis", "untalees"); add(40, "chalis", "chaalis", "chalees", "chaalees");
  add(41, "iktalis", "iktaalis", "iktalees"); add(42, "bayalis", "bayaalis", "byalis", "bayalees");
  add(43, "taintalis", "tetalis", "taintaalis", "tentalis"); add(44, "chawalis", "chauvalis", "chavalis", "chauwalis");
  add(45, "paintalis", "pentalis", "paintaalis"); add(46, "chhiyalis", "chhiyaalis", "chiyalis", "chhiyalees");
  add(47, "saintalis", "sentalis", "saintaalis"); add(48, "artalis", "adtalis", "artaalis", "adtaalis");
  add(49, "unchas", "unanchas", "unchaas"); add(50, "pachas", "pachaas", "pachaas");
  add(51, "ikyavan", "ikyawan", "ikavan", "ikyaavan"); add(52, "bavan", "baawan", "bawan", "baavan");
  add(53, "tirpan", "trepan", "tirepan", "tirpann"); add(54, "chauvan", "chauwan", "chovan", "chauvann");
  add(55, "pachpan", "pachpann"); add(56, "chhappan", "chappan"); add(57, "sattavan", "sattawan", "sataavan");
  add(58, "atthavan", "athawan", "atthawan", "athavan"); add(59, "unsath", "unsaath", "unasath");
  add(60, "saath");   // also means "with" -> only used inside longer numbers
  add(61, "iksath", "iksaath"); add(62, "basath", "baasath"); add(63, "tirsath", "tresath", "tirsaath");
  add(64, "chausath", "chaunsath", "chausaath"); add(65, "painsath", "pensath", "painsaath");
  add(66, "chhiyasath", "chhiyaasath", "chiyasath"); add(67, "sadsath", "sarsath", "sarsaath");
  add(68, "adsath", "arsath", "arsaath"); add(69, "unhattar", "unhatar"); add(70, "sattar", "sattarr");
  add(71, "ikhattar", "ikahattar"); add(72, "bahattar", "bahatar"); add(73, "tihattar", "tihatar");
  add(74, "chauhattar", "chauhatar"); add(75, "pachhattar", "pachattar", "pachahattar"); add(76, "chhihattar", "chhiyattar");
  add(77, "satattar", "sathattar", "sathhattar"); add(78, "athattar", "athhattar", "atthattar"); add(79, "unasi", "unnasi", "unaasi");
  add(80, "assi", "asi", "assee"); add(81, "ikyasi", "ikyaasi"); add(82, "bayasi", "bayaasi"); add(83, "tirasi", "tiraasi");
  add(84, "chaurasi", "chauraasi"); add(85, "pachasi", "pachaasi"); add(86, "chhiyasi", "chhiyaasi");
  add(87, "sattasi", "sataasi"); add(88, "atthasi", "athasi", "atthaasi"); add(89, "navasi", "nawasi", "navaasi");
  add(90, "nabbe", "nabe", "nabbey"); add(91, "ikyanve", "ikyaanve"); add(92, "banve", "baanve"); add(93, "tiranve", "tiraanve");
  add(94, "chauranve", "chauraanve"); add(95, "pachanve", "pachaanve"); add(96, "chhiyanve", "chhiyaanve");
  add(97, "sattanve", "sattaanve"); add(98, "atthanve", "athaanve", "atthaanve"); add(99, "ninyanve", "ninyaanve", "ninanve");
  const MULT = { sau: 100, so: 100, hazaar: 1e3, hazar: 1e3, hajar: 1e3, hajaar: 1e3, hazzar: 1e3,
    lakh: 1e5, lac: 1e5, laakh: 1e5, lakhs: 1e5, crore: 1e7, crores: 1e7, karod: 1e7, karor: 1e7, caror: 1e7, karoda: 1e7 };
  const MOD = { dedh: [1.5, "mult"], derh: [1.5, "mult"], dhai: [2.5, "mult"], dhaai: [2.5, "mult"], adhai: [2.5, "mult"],
    saadhe: [0.5, "plus"], sadhe: [0.5, "plus"], saade: [0.5, "plus"], sava: [0.25, "plus"], sawa: [0.25, "plus"],
    paune: [-0.25, "plus"], pone: [-0.25, "plus"] };
  // small numbers alone stay as words ("ek baar", "do din"…) unless a unit follows
  const UNITS = new Set(["rupaye", "rupaiye", "rupay", "rupees", "rupee", "rs", "rupya", "rupiya", "percent", "pratishat",
    "saal", "sal", "varsh", "mahine", "mahina", "hafte", "hafta", "din", "dino", "ghante", "ghanta", "minute", "minutes",
    "min", "second", "seconds", "sec", "kg", "kilo", "gram", "km", "kilometer", "meter", "litre", "liter", "lakh", "crore",
    "baje", "number", "no", "point", "dollar", "dollars", "episode", "part", "class", "step", "steps", "tarikh", "tareekh",
    "followers", "subscribers", "views", "likes", "lakh", "k", "gb", "mb", "fps", "inch", "foot", "feet", "guna"]);
  const AMBIG = new Set(["do", "sat", "saath", "so", "tin", "bis", "tis", "char", "che", "asi", "bara", "tera", "sola", "sal", "no", "teen", "bees"]);

  const PUNCT = /^([("'“‘]*)(.*?)([)"'”’.,!?;:…]*)$/;
  const norm = t => t.toLowerCase().replace(/[^a-z]/g, "");

  // parse words[i..] as a number; returns {end, value, mult, maxSmall, small} or null
  function parse(words, i, text) {
    let total = 0, cur = 0, lastMult = Infinity, j = i, used = 0, hasMult = false, maxSmall = 0, pendingPlus = null, ok = -1, okVal = 0;
    const res = [];
    while (j < words.length) {
      const w = norm(text(words[j]));
      if (MOD[w] && cur === 0 && pendingPlus === null) {
        const [v, kind] = MOD[w];
        const nx = j + 1 < words.length ? norm(text(words[j + 1])) : "";
        if (kind === "mult" && MULT[nx]) { cur = v; used++; j++; continue; }
        if (kind === "plus" && N[nx] !== undefined && N[nx] > 0) { pendingPlus = v; used++; j++; continue; }
        break;
      }
      if (N[w] !== undefined) {
        let n = N[w];
        if (cur % 100 !== 0 && cur >= 1 && Number.isInteger(cur)) break;          // "do teen" = 2-3, not 5
        if (cur > 0 && cur < 100) break;
        if (pendingPlus !== null) { n += pendingPlus; pendingPlus = null; }
        cur += n; maxSmall = Math.max(maxSmall, N[w]); used++; j++;
        ok = j; okVal = total + cur; res.lastSmall = w; continue;
      }
      if (MULT[w] !== undefined) {
        if (w === "so" && cur === 0) break;                                         // English "so"
        const m = MULT[w];
        if (pendingPlus !== null) break;
        if (m === 100) { if (cur >= 100) break; cur = (cur || 1) * 100; }
        else { if (m >= lastMult) break; total += (cur || 1) * m; cur = 0; lastMult = m; }
        hasMult = true; used++; j++; ok = j; okVal = total + cur; continue;
      }
      break;
    }
    if (ok < 0) return null;
    return { end: ok, value: okVal, hasMult, maxSmall, count: ok - i };
  }

  function fmt(v) {
    if (v >= 1e7 && v % 1e5 === 0) return +(v / 1e7).toFixed(2) + " crore";
    if (v >= 1e5 && v % 1e3 === 0) return +(v / 1e5).toFixed(2) + " lakh";
    const s = String(Math.round(v * 100) / 100);
    if (v >= 1e4) {   // Indian grouping: 15,000 / 1,25,000
      const [a, b] = s.split(".");
      const last3 = a.slice(-3), rest = a.slice(0, -3);
      return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 + (b ? "." + b : "");
    }
    return s;
  }

  function numbersToDigits(words, getText, setText) {
    const out = [];
    for (let i = 0; i < words.length;) {
      // "do teen din" / "paanch chhe log" = an approximate range: 2-3 before a unit, otherwise left as words
      const w0 = norm(getText(words[i])), w1 = i + 1 < words.length ? norm(getText(words[i + 1])) : "";
      if (N[w0] !== undefined && N[w1] !== undefined && N[w0] <= 10 && N[w1] === N[w0] + 1) {
        const nx = i + 2 < words.length ? norm(getText(words[i + 2])) : "";
        if (UNITS.has(nx)) {
          const a = words[i], b = words[i + 1], trail = (getText(b).match(PUNCT) || [])[3] || "";
          const merged = Object.assign({}, a, { end: b.end });
          setText(merged, N[w0] + "-" + N[w1] + trail);
          out.push(merged);
        } else { out.push(words[i], words[i + 1]); }
        i += 2; continue;
      }
      const p = parse(words, i, getText);
      if (p) {
        const first = norm(getText(words[i])), next = i + p.count < words.length ? norm(getText(words[i + p.count])) : "";
        const single = p.count === 1;
        const accept = p.hasMult || p.count >= 2 && !(p.count === 2 && AMBIG.has(first) && !p.hasMult && p.maxSmall < 11)
          ? true
          : single ? (p.maxSmall >= 11 && !AMBIG.has(first)) || UNITS.has(next) : false;
        if (accept && !(single && !p.hasMult && p.value <= 10 && !UNITS.has(next))) {
          const a = words[i], b = words[i + p.count - 1];
          const lead = (getText(a).match(PUNCT) || [])[1] || "", trail = (getText(b).match(PUNCT) || [])[3] || "";
          const merged = Object.assign({}, a, { end: b.end });
          for (let k = i; k < i + p.count; k++) {
            if (words[k].hl && !merged.hl) merged.hl = words[k].hl;
            if (words[k].emoji && !merged.emoji) merged.emoji = words[k].emoji;
            if (words[k].brk && k === i) merged.brk = words[k].brk;
          }
          setText(merged, lead + fmt(p.value) + trail);
          out.push(merged); i += p.count; continue;
        }
      }
      out.push(words[i]); i++;
    }
    return out;
  }

  // English words the model writes for Hindi sounds — fixed only next to Hindi words
  const HINDI_CTX = new Set(["ke", "ki", "ka", "is", "us", "kis", "iske", "uske", "inke", "unke", "mere", "tere", "apne", "aapke",
    "hamare", "tumhare", "sabke", "kisi", "hai", "hain", "tha", "thi", "the", "bhi", "toh", "to", "aur", "ye", "yeh", "wo", "woh",
    "kya", "nahi", "nahin", "mein", "main", "par", "pe", "se", "ko", "jo", "jab", "tab", "kuch", "bahut", "isi", "usi", "kaise", "kyun"]);
  const FIXES = { lie: "liye", lye: "liye", liyey: "liye", leye: "liye" };

  function fixWords(words, getText, setText) {
    for (let i = 0; i < words.length; i++) {
      const t = getText(words[i]), m = t.match(PUNCT); if (!m) continue;
      const w = m[2].toLowerCase(), fix = FIXES[w];
      if (!fix) continue;
      const prev = i > 0 ? norm(getText(words[i - 1])) : "", next = i + 1 < words.length ? norm(getText(words[i + 1])) : "";
      if (HINDI_CTX.has(prev) || HINDI_CTX.has(next)) {
        const cased = m[2][0] === m[2][0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
        setText(words[i], m[1] + cased + m[3]);
      }
    }
    return words;
  }

  function clean(words, opts) {
    opts = opts || {};
    const get = opts.getText || (w => w.text), set = opts.setText || ((w, t) => { w.text = t; });
    let ws = fixWords(words, get, set);
    if (opts.numbers !== false) ws = numbersToDigits(ws, get, set);
    return ws;
  }
  root.HinglishFix = { clean, numbersToDigits, fixWords, _parse: parse, _fmt: fmt };
  if (typeof module !== "undefined") module.exports = root.HinglishFix;
})(typeof window !== "undefined" ? window : globalThis);
