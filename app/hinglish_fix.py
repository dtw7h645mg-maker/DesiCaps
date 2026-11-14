"""Hinglish clean-up after speech recognition (same rules as the phone apps' hinglish.js).

* spoken numbers -> digits: "pandrah sau chattis" -> "1536", "dhai hazaar" -> "2500", "do lakh" -> "2 lakh"
* Roman-Hindi words the model spells as English: "ke lie" -> "ke liye"
"""
import re

N = {'shunya': 0, 'zero': 0, 'ek': 1, 'do': 2, 'teen': 3, 'tin': 3, 'char': 4, 'chaar': 4, 'paanch': 5, 'panch': 5, 'paach': 5, 'panj': 5, 'chhe': 6, 'chhah': 6, 'chheh': 6, 'chah': 6, 'che': 6, 'saat': 7, 'sat': 7, 'aath': 8, 'ath': 8, 'nau': 9, 'das': 10, 'dus': 10, 'gyarah': 11, 'gyara': 11, 'gyaarah': 11, 'gyaara': 11, 'igyarah': 11, 'barah': 12, 'bara': 12, 'baarah': 12, 'baara': 12, 'terah': 13, 'tera': 13, 'tehra': 13, 'chaudah': 14, 'chauda': 14, 'chodah': 14, 'choda': 14, 'chaudha': 14, 'pandrah': 15, 'pandra': 15, 'pandhrah': 15, 'pandhra': 15, 'pundrah': 15, 'solah': 16, 'sola': 16, 'solha': 16, 'satrah': 17, 'satra': 17, 'sattrah': 17, 'sattra': 17, 'atharah': 18, 'athara': 18, 'attharah': 18, 'atthara': 18, 'athrah': 18, 'unnis': 19, 'unnees': 19, 'unees': 19, 'unis': 19, 'unnish': 19, 'bees': 20, 'bis': 20, 'biss': 20, 'ikkis': 21, 'ikkees': 21, 'ikis': 21, 'baais': 22, 'bais': 22, 'baees': 22, 'baaees': 22, 'teis': 23, 'teyis': 23, 'teiis': 23, 'taees': 23, 'chaubis': 24, 'chobis': 24, 'chaubees': 24, 'chaubiss': 24, 'pachchis': 25, 'pachees': 25, 'pacchis': 25, 'pachis': 25, 'pachchees': 25, 'chhabbis': 26, 'chhabbees': 26, 'chabbis': 26, 'chhabis': 26, 'sattais': 27, 'sattaees': 27, 'sataees': 27, 'sattaeis': 27, 'atthais': 28, 'athais': 28, 'atthaees': 28, 'athaees': 28, 'untis': 29, 'unatis': 29, 'untees': 29, 'unattis': 29, 'tees': 30, 'tis': 30, 'ikattis': 31, 'iktees': 31, 'ikatis': 31, 'ikattees': 31, 'battis': 32, 'battees': 32, 'batis': 32, 'taintis': 33, 'tetis': 33, 'taitees': 33, 'tentis': 33, 'taintees': 33, 'chautis': 34, 'chountees': 34, 'chauntis': 34, 'chontis': 34, 'chautees': 34, 'paintis': 35, 'pentis': 35, 'paitees': 35, 'paintees': 35, 'chhattis': 36, 'chattis': 36, 'chhattees': 36, 'chhatis': 36, 'chattees': 36, 'saintis': 37, 'sentis': 37, 'saitees': 37, 'saintees': 37, 'artis': 38, 'adtis': 38, 'adtees': 38, 'artees': 38, 'arthis': 38, 'untalis': 39, 'untaalis': 39, 'unchalis': 39, 'untalees': 39, 'chalis': 40, 'chaalis': 40, 'chalees': 40, 'chaalees': 40, 'iktalis': 41, 'iktaalis': 41, 'iktalees': 41, 'bayalis': 42, 'bayaalis': 42, 'byalis': 42, 'bayalees': 42, 'taintalis': 43, 'tetalis': 43, 'taintaalis': 43, 'tentalis': 43, 'chawalis': 44, 'chauvalis': 44, 'chavalis': 44, 'chauwalis': 44, 'paintalis': 45, 'pentalis': 45, 'paintaalis': 45, 'chhiyalis': 46, 'chhiyaalis': 46, 'chiyalis': 46, 'chhiyalees': 46, 'saintalis': 47, 'sentalis': 47, 'saintaalis': 47, 'artalis': 48, 'adtalis': 48, 'artaalis': 48, 'adtaalis': 48, 'unchas': 49, 'unanchas': 49, 'unchaas': 49, 'pachas': 50, 'pachaas': 50, 'ikyavan': 51, 'ikyawan': 51, 'ikavan': 51, 'ikyaavan': 51, 'bavan': 52, 'baawan': 52, 'bawan': 52, 'baavan': 52, 'tirpan': 53, 'trepan': 53, 'tirepan': 53, 'tirpann': 53, 'chauvan': 54, 'chauwan': 54, 'chovan': 54, 'chauvann': 54, 'pachpan': 55, 'pachpann': 55, 'chhappan': 56, 'chappan': 56, 'sattavan': 57, 'sattawan': 57, 'sataavan': 57, 'atthavan': 58, 'athawan': 58, 'atthawan': 58, 'athavan': 58, 'unsath': 59, 'unsaath': 59, 'unasath': 59, 'saath': 60, 'iksath': 61, 'iksaath': 61, 'basath': 62, 'baasath': 62, 'tirsath': 63, 'tresath': 63, 'tirsaath': 63, 'chausath': 64, 'chaunsath': 64, 'chausaath': 64, 'painsath': 65, 'pensath': 65, 'painsaath': 65, 'chhiyasath': 66, 'chhiyaasath': 66, 'chiyasath': 66, 'sadsath': 67, 'sarsath': 67, 'sarsaath': 67, 'adsath': 68, 'arsath': 68, 'arsaath': 68, 'unhattar': 69, 'unhatar': 69, 'sattar': 70, 'sattarr': 70, 'ikhattar': 71, 'ikahattar': 71, 'bahattar': 72, 'bahatar': 72, 'tihattar': 73, 'tihatar': 73, 'chauhattar': 74, 'chauhatar': 74, 'pachhattar': 75, 'pachattar': 75, 'pachahattar': 75, 'chhihattar': 76, 'chhiyattar': 76, 'satattar': 77, 'sathattar': 77, 'sathhattar': 77, 'athattar': 78, 'athhattar': 78, 'atthattar': 78, 'unasi': 79, 'unnasi': 79, 'unaasi': 79, 'assi': 80, 'asi': 80, 'assee': 80, 'ikyasi': 81, 'ikyaasi': 81, 'bayasi': 82, 'bayaasi': 82, 'tirasi': 83, 'tiraasi': 83, 'chaurasi': 84, 'chauraasi': 84, 'pachasi': 85, 'pachaasi': 85, 'chhiyasi': 86, 'chhiyaasi': 86, 'sattasi': 87, 'sataasi': 87, 'atthasi': 88, 'athasi': 88, 'atthaasi': 88, 'navasi': 89, 'nawasi': 89, 'navaasi': 89, 'nabbe': 90, 'nabe': 90, 'nabbey': 90, 'ikyanve': 91, 'ikyaanve': 91, 'banve': 92, 'baanve': 92, 'tiranve': 93, 'tiraanve': 93, 'chauranve': 94, 'chauraanve': 94, 'pachanve': 95, 'pachaanve': 95, 'chhiyanve': 96, 'chhiyaanve': 96, 'sattanve': 97, 'sattaanve': 97, 'atthanve': 98, 'athaanve': 98, 'atthaanve': 98, 'ninyanve': 99, 'ninyaanve': 99, 'ninanve': 99}
MULT = {"sau": 100, "so": 100, "hazaar": 1000, "hazar": 1000, "hajar": 1000, "hajaar": 1000, "hazzar": 1000,
        "lakh": 100000, "lac": 100000, "laakh": 100000, "lakhs": 100000, "crore": 10000000, "crores": 10000000,
        "karod": 10000000, "karor": 10000000, "caror": 10000000, "karoda": 10000000}
MOD = {"dedh": (1.5, "mult"), "derh": (1.5, "mult"), "dhai": (2.5, "mult"), "dhaai": (2.5, "mult"), "adhai": (2.5, "mult"),
       "saadhe": (0.5, "plus"), "sadhe": (0.5, "plus"), "saade": (0.5, "plus"), "sava": (0.25, "plus"), "sawa": (0.25, "plus"),
       "paune": (-0.25, "plus"), "pone": (-0.25, "plus")}
UNITS = set(['baje', 'class', 'crore', 'din', 'dino', 'dollar', 'dollars', 'episode', 'feet', 'followers', 'foot', 'fps', 'gb', 'ghanta', 'ghante', 'gram', 'guna', 'hafta', 'hafte', 'inch', 'k', 'kg', 'kilo', 'kilometer', 'km', 'lakh', 'likes', 'liter', 'litre', 'mahina', 'mahine', 'mb', 'meter', 'min', 'minute', 'minutes', 'no', 'number', 'part', 'percent', 'point', 'pratishat', 'rs', 'rupaiye', 'rupay', 'rupaye', 'rupee', 'rupees', 'rupiya', 'rupya', 'saal', 'sal', 'sec', 'second', 'seconds', 'step', 'steps', 'subscribers', 'tareekh', 'tarikh', 'varsh', 'views'])
AMBIG = set(['do', 'sat', 'saath', 'so', 'tin', 'bis', 'tis', 'char', 'che', 'asi', 'bara', 'tera', 'sola', 'sal', 'no', 'teen', 'bees'])
HINDI_CTX = set(['ke', 'ki', 'ka', 'is', 'us', 'kis', 'iske', 'uske', 'inke', 'unke', 'mere', 'tere', 'apne', 'aapke', 'hamare', 'tumhare', 'sabke', 'kisi', 'hai', 'hain', 'tha', 'thi', 'the', 'bhi', 'toh', 'to', 'aur', 'ye', 'yeh', 'wo', 'woh', 'kya', 'nahi', 'nahin', 'mein', 'main', 'par', 'pe', 'se', 'ko', 'jo', 'jab', 'tab', 'kuch', 'bahut', 'isi', 'usi', 'kaise', 'kyun'])
FIXES = {"lie": "liye", "lye": "liye", "liyey": "liye", "leye": "liye"}
PUNCT = re.compile(r'^([("\'“‘]*)(.*?)([)"\'”’.,!?;:…]*)$')


def _norm(t):
    return re.sub(r"[^a-z]", "", (t or "").lower())


def _parse(ws, i):
    total, cur, last_mult, j = 0, 0, float("inf"), i
    has_mult, max_small, pending, ok, ok_val = False, 0, None, -1, 0
    while j < len(ws):
        w = _norm(ws[j])
        if w in MOD and cur == 0 and pending is None:
            v, kind = MOD[w]
            nx = _norm(ws[j + 1]) if j + 1 < len(ws) else ""
            if kind == "mult" and nx in MULT:
                cur = v; j += 1; continue
            if kind == "plus" and N.get(nx, 0) > 0:
                pending = v; j += 1; continue
            break
        if w in N:
            n = N[w]
            if cur >= 1 and float(cur).is_integer() and cur % 100 != 0:
                break
            if 0 < cur < 100:
                break
            if pending is not None:
                n += pending; pending = None
            cur += n; max_small = max(max_small, N[w]); j += 1; ok = j; ok_val = total + cur
            continue
        if w in MULT:
            if w == "so" and cur == 0:
                break
            m = MULT[w]
            if pending is not None:
                break
            if m == 100:
                if cur >= 100:
                    break
                cur = (cur or 1) * 100
            else:
                if m >= last_mult:
                    break
                total += (cur or 1) * m; cur = 0; last_mult = m
            has_mult = True; j += 1; ok = j; ok_val = total + cur
            continue
        break
    if ok < 0:
        return None
    return {"count": ok - i, "value": ok_val, "has_mult": has_mult, "max_small": max_small}


def _fmt(v):
    def num(x):
        x = round(x, 2)
        return str(int(x)) if float(x).is_integer() else str(x)
    if v >= 1e7 and v % 1e5 == 0:
        return num(v / 1e7) + " crore"
    if v >= 1e5 and v % 1e3 == 0:
        return num(v / 1e5) + " lakh"
    s = num(v)
    if v >= 1e4:
        a, _, b = s.partition(".")
        last3, rest = a[-3:], a[:-3]
        rest = re.sub(r"\B(?=(\d{2})+(?!\d))", ",", rest)
        return rest + "," + last3 + ("." + b if b else "")
    return s


def numbers_to_digits(words):
    texts = [w.get("text", "") for w in words]
    out, i = [], 0
    while i < len(words):
        w0 = _norm(texts[i]); w1 = _norm(texts[i + 1]) if i + 1 < len(words) else ""
        if w0 in N and w1 in N and N[w0] <= 10 and N[w1] == N[w0] + 1:
            nx = _norm(texts[i + 2]) if i + 2 < len(words) else ""
            if nx in UNITS:
                m = dict(words[i]); m["end"] = words[i + 1]["end"]
                trail = (PUNCT.match(texts[i + 1]) or [None, "", "", ""])[3] if PUNCT.match(texts[i + 1]) else ""
                m["text"] = "%d-%d%s" % (N[w0], N[w1], trail)
                out.append(m)
            else:
                out += [words[i], words[i + 1]]
            i += 2
            continue
        p = _parse(texts, i)
        if p:
            first = w0
            nxt = _norm(texts[i + p["count"]]) if i + p["count"] < len(words) else ""
            single = p["count"] == 1
            if p["has_mult"] or (p["count"] >= 2 and not (p["count"] == 2 and first in AMBIG and p["max_small"] < 11)):
                accept = True
            elif single:
                accept = (p["max_small"] >= 11 and first not in AMBIG) or nxt in UNITS
            else:
                accept = False
            if accept and not (single and not p["has_mult"] and p["value"] <= 10 and nxt not in UNITS):
                a, b = words[i], words[i + p["count"] - 1]
                ma, mb = PUNCT.match(a.get("text", "")), PUNCT.match(b.get("text", ""))
                m = dict(a); m["end"] = b["end"]
                for k in range(i, i + p["count"]):
                    for key in ("hl", "emoji"):
                        if words[k].get(key) and not m.get(key):
                            m[key] = words[k][key]
                m["text"] = (ma.group(1) if ma else "") + _fmt(p["value"]) + (mb.group(3) if mb else "")
                out.append(m)
                i += p["count"]
                continue
        out.append(words[i]); i += 1
    return out


def fix_words(words):
    for i, w in enumerate(words):
        m = PUNCT.match(w.get("text", ""))
        if not m or not m.group(2):
            continue
        fix = FIXES.get(m.group(2).lower())
        if not fix:
            continue
        prev = _norm(words[i - 1].get("text", "")) if i > 0 else ""
        nxt = _norm(words[i + 1].get("text", "")) if i + 1 < len(words) else ""
        if prev in HINDI_CTX or nxt in HINDI_CTX:
            cased = fix[0].upper() + fix[1:] if m.group(2)[0].isupper() else fix
            w["text"] = m.group(1) + cased + m.group(3)
    return words


def clean(words, numbers=True):
    words = fix_words(words)
    return numbers_to_digits(words) if numbers else words
