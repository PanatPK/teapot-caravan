/* ที่เก็บข้อมูลแบบเดียวกันทั้ง Firestore และโหมดทดลอง (localStorage) + สูตรคำนวณค่าตอบแทน */

window.makeStore = function (db) {
  if (db) {
    const C = (c) => db.collection(c);
    return {
      demo: false,
      async get(c, id) { const d = await C(c).doc(id).get(); return d.exists ? Object.assign({ id: d.id }, d.data()) : null; },
      async list(c, field, value) {
        const q = field ? C(c).where(field, "==", value) : C(c);
        return (await q.get()).docs.map((d) => Object.assign({ id: d.id }, d.data()));
      },
      set: (c, id, data) => C(c).doc(id).set(data),
      update: (c, id, patch) => C(c).doc(id).update(patch),
      del: (c, id) => C(c).doc(id).delete(),
      // เลขรันที่ไม่ซ้ำ ใช้ transaction กันสองคนกดพร้อมกัน
      next: (key) => db.runTransaction(async (tx) => {
        const ref = C("counters").doc(key), snap = await tx.get(ref), n = (snap.exists ? snap.data().n : 0) + 1;
        tx.set(ref, { n }); return n;
      })
    };
  }
  const key = (c) => "demo_" + c;
  const read = (c) => { try { return JSON.parse(localStorage.getItem(key(c)) || "{}"); } catch { return {}; } };
  const write = (c, m) => localStorage.setItem(key(c), JSON.stringify(m));
  return {
    demo: true,
    async get(c, id) { const m = read(c); return m[id] ? Object.assign({ id }, m[id]) : null; },
    async list(c, field, value) {
      return Object.entries(read(c)).map(([id, v]) => Object.assign({ id }, v)).filter((x) => !field || x[field] === value);
    },
    async set(c, id, data) { const m = read(c); m[id] = data; write(c, m); },
    async update(c, id, patch) { const m = read(c); if (!m[id]) throw new Error("not found"); Object.assign(m[id], patch); write(c, m); },
    async del(c, id) { const m = read(c); delete m[id]; write(c, m); },
    async next(key) { const m = read("counters"); m[key] = { n: ((m[key] && m[key].n) || 0) + 1 }; write("counters", m); return m[key].n; }
  };
};

window.Pay = (function () {
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const toUTC = (s) => { const [y, m, d] = String(s).split("-").map(Number); return Date.UTC(y, m - 1, d); };

  function days(start, end) {
    if (!start || !end) return 0;
    const n = Math.round((toUTC(end) - toUTC(start)) / 86400000) + 1;
    return n > 0 ? n : 0;
  }
  function calc(a) {
    const d = days(a.start, a.end);
    const base = r2(d * (Number(a.rate) || 0));
    const extras = r2((a.extras || []).reduce((s, x) => s + (Number(x.amount) || 0), 0));
    const gross = r2(base + extras);
    const wht = r2(gross * (Number(a.whtRate) || 0) / 100);
    const net = r2(gross - wht);
    // แบ่งงวดจากยอดก่อนภาษีและภาษี เพื่อให้แต่ละงวดออกใบ 50 ทวิ ได้ตรงกับยอดที่โอนจริง
    const two = Number(a.installments) === 2;
    const instGross = two ? [r2(gross / 2), r2(gross - r2(gross / 2))] : [gross];
    const instWht = two ? [r2(wht / 2), r2(wht - r2(wht / 2))] : [wht];
    const inst = instGross.map((g, i) => r2(g - instWht[i]));
    return { days: d, base, extras, gross, wht, net, inst, instGross, instWht };
  }
  const money = (n) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dateTh = (s) => s ? new Date(toUTC(s)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }) : "";
  const range = (a, b) => a === b ? dateTh(a) : `${dateTh(a)} – ${dateTh(b)}`;
  function token(n) {
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", a = new Uint32Array(n || 24);
    crypto.getRandomValues(a); return Array.from(a, (x) => abc[x % abc.length]).join("");
  }
  // จำนวนเงินเป็นตัวอักษรไทย เช่น 1,305.50 -> หนึ่งพันสามร้อยห้าบาทห้าสิบสตางค์
  function bahtText(num) {
    const D = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"], P = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
    const readGroup = (g, higher) => {
      let out = ""; const s = String(g);
      for (let i = 0; i < s.length; i++) {
        const d = +s[i], pos = s.length - 1 - i; if (!d) continue;
        if (pos === 0 && d === 1 && (s.length > 1 || higher)) out += "เอ็ด";
        else if (pos === 1 && d === 2) out += "ยี่สิบ";
        else if (pos === 1 && d === 1) out += "สิบ";
        else out += D[d] + P[pos];
      }
      return out;
    };
    const readInt = (n) => {
      if (n === 0) return "ศูนย์";
      let s = String(n), out = "", higher = false;
      while (s.length > 6) {
        const head = s.slice(0, s.length - 6); s = s.slice(-6);
        out += readInt(+head) + "ล้าน"; higher = true;
      }
      return out + readGroup(+s, higher);
    };
    const total = Math.round((Number(num) || 0) * 100), baht = Math.floor(total / 100), satang = total % 100;
    if (!baht && !satang) return "ศูนย์บาทถ้วน";
    return (baht ? readInt(baht) + "บาท" : "") + (satang ? readGroup(satang, false) + "สตางค์" : "ถ้วน");
  }
  return { days, calc, money, dateTh, range, token, r2, bahtText, toUTC };
})();
