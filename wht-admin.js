/* แท็บ "ภาษีหัก ณ ที่จ่าย" ในหน้าแอดมิน: รายการใบ 50 ทวิ รายเดือน และไฟล์สำหรับทำ ภ.ง.ด.3 */
window.Wht = (function () {
  let S, root, month = "", list = [];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const q = (sel) => root.querySelector(sel);
  const thisMonth = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
  const thDate = (s) => { const [y, m, d] = s.split("-").map(Number); return `${d}/${m}/${y + 543}`; };
  const noOf = (c) => `${c.book}/${String(c.no).padStart(4, "0")}`;
  const mask = (id) => (id && id.length === 13 ? `x-xxxx-xxxxx-${id.slice(10, 12)}-${id[12]}` : "");

  function init(o) { S = o.store; root = o.mount; month = month || thisMonth(); }
  async function open() { await load(); }

  async function load() {
    try { list = (await S.list("wht_certs", "month", month)).sort((a, b) => (a.seq || 0) - (b.seq || 0)); }
    catch (e) { console.error(e); list = null; }
    render();
  }

  function render() {
    const live = (list || []).filter((c) => !c.voided);
    const sum = (k) => live.reduce((s, c) => s + (Number(c[k]) || 0), 0);
    const [y, m] = month.split("-").map(Number);
    const monthTh = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
    root.innerHTML = `
    <section class="card">
      <div class="toolbar">
        <input type="month" id="wMonth" value="${esc(month)}" style="flex:0 1 200px">
        <button class="btn ghost small" id="wCsv">ดาวน์โหลด CSV สำหรับ ${esc(NDA_SETTINGS.whtForm)}</button>
      </div>
      ${list === null ? `<p class="hint" style="margin:0">โหลดข้อมูลไม่ได้ ตรวจสอบ Firestore Rules ว่าเป็นชุดล่าสุด</p>` : `
      <div class="sumgrid" style="margin:4px 0 14px">
        <div><span>เดือน</span><b style="font-size:16px">${esc(monthTh)}</b></div>
        <div><span>จำนวนใบ</span><b>${live.length}</b>${list.length - live.length ? `<small>ยกเลิก ${list.length - live.length}</small>` : ""}</div>
        <div><span>เงินที่จ่ายรวม</span><b>${Pay.money(sum("gross"))}</b></div>
        <div><span>ภาษีที่หักรวม</span><b>${Pay.money(sum("wht"))}</b><small>ยื่น ${esc(NDA_SETTINGS.whtForm)} ภายในวันที่ 7 ของเดือนถัดไป</small></div>
      </div>
      <div class="tablewrap"><table>
        <thead><tr><th>ลำดับ</th><th>เล่ม/เลขที่</th><th>วันที่จ่าย</th><th>ผู้ถูกหักภาษี</th><th>งาน</th><th class="num">เงินที่จ่าย</th><th class="num">ภาษี</th><th></th></tr></thead>
        <tbody>${list.length ? list.map((c) => `<tr style="${c.voided ? "opacity:.5" : ""}">
          <td>${esc(c.seq)}</td><td>${esc(noOf(c))}${c.voided ? ` <span class="tag wait">ยกเลิก</span>` : ""}</td><td>${esc(thDate(c.payDate))}</td>
          <td><b>${esc(c.payee.name)}</b><br><span class="hint" style="font-size:12px">${esc(mask(c.payee.idCard))}</span></td>
          <td>${esc(c.jobName)}${c.installments === 2 ? ` งวด ${c.inst + 1}` : ""}</td>
          <td class="num">${Pay.money(c.gross)}</td><td class="num">${Pay.money(c.wht)}</td>
          <td><a class="btn ghost small" href="wht.html?id=${encodeURIComponent(c.id)}" target="_blank" rel="noopener">เปิด</a></td></tr>`).join("")
          : `<tr><td colspan="8" class="empty">เดือนนี้ยังไม่มีใบ 50 ทวิ ใบจะออกเองเมื่อติ๊กโอนแล้วในแท็บใบงาน</td></tr>`}</tbody>
      </table></div>`}
    </section>`;
    q("#wMonth").onchange = async () => { month = q("#wMonth").value || thisMonth(); await load(); };
    q("#wCsv").onclick = csv;
  }

  function csv() {
    const live = (list || []).filter((c) => !c.voided);
    const head = ["ลำดับที่", "เลขประจำตัวผู้เสียภาษีอากร", "ชื่อผู้มีเงินได้", "ที่อยู่", "วัน เดือน ปี ที่จ่าย", "ประเภทเงินได้", "อัตราภาษีร้อยละ",
      "จำนวนเงินที่จ่ายแต่ละประเภท", "จำนวนเงินภาษีที่หักและนำส่ง", "เงื่อนไข", "เล่ม/เลขที่ 50 ทวิ", "งาน"];
    const rows = live.map((c) => [c.seq, "'" + c.payee.idCard, c.payee.name, c.payee.address, thDate(c.payDate), c.incomeDesc, c.whtRate,
      c.gross, c.wht, 1, noOf(c), c.jobName]);
    const qv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = "\ufeff" + [head, ...rows].map((r) => r.map(qv).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = `ภงด3_${month}.csv`; a.click();
  }

  return { init, open };
})();
