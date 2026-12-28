const KEY = "erp.v1";
// [품목명, 기초수량, 분류, 단가, 단위, 안전재고, 창고번호]
const SAMPLES = [
  ["목재 파렛트 1100×1100", 420, "파렛트·용기", 14000, "EA", 100, 0],
  ["플라스틱 파렛트 1100×1100", 180, "파렛트·용기", 38000, "EA", 50, 1],
  ["접이식 물류박스 50L", 35, "파렛트·용기", 9500, "EA", 60, 2],
  ["택배박스 2호", 3200, "포장자재", 320, "EA", 1000, 0],
  ["택배박스 4호", 650, "포장자재", 610, "EA", 800, 0],
  ["OPP 박스테이프", 96, "포장자재", 42000, "BOX", 30, 1],
  ["스트레치 필름 500mm", 24, "포장자재", 7800, "ROLL", 40, 1],
  ["에어캡 완충재 50cm", 58, "포장자재", 11000, "ROLL", 20, 2],
  ["PP 밴딩끈 15mm", 0, "포장자재", 18000, "ROLL", 10, 2],
  ["감열 송장 라벨 100×150", 75, "라벨·소모품", 6500, "ROLL", 50, 0],
  ["바코드 프린터 리본", 8, "라벨·소모품", 4800, "ROLL", 15, 0],
  ["핸디 바코드 스캐너", 26, "하역·장비", 185000, "EA", 5, 1],
  ["핸드 파렛트 트럭 2.5톤", 7, "하역·장비", 320000, "EA", 3, 2],
  ["안전모", 64, "안전용품", 8900, "EA", 30, 1],
  ["반사 안전조끼", 0, "안전용품", 3500, "EA", 40, 0]
];
const WAREHOUSES = ["인천 1센터", "이천 2센터", "부산 항만센터"];
const UNITS = ["EA", "BOX", "PK", "SET", "ROLL"];
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n = v => Math.round(v).toLocaleString();
const won = v => `${n(v)}원`;
const today = () => new Date().toLocaleDateString("sv-SE");
let db, filter = { q: "", category: "", state: "" };

function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").textContent = "", 3000);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { toast("저장하지 못했습니다. 브라우저 저장 공간을 확인하세요."); return false; }
}

// 다른 탭에서 저장한 최신 데이터를 다시 읽기
function sync() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) db = saved;
  } catch {}
}
// 백업 파일 검증: 형식, 중복, 전표 합계와 현재고 일치 여부
function validBackup(data) {
  const text = v => typeof v === "string";
  const filled = v => text(v) && v.trim() !== "";
  const whole = v => Number.isSafeInteger(v) && v >= 0;
  const unique = list => new Set(list).size === list.length;
  if (!Array.isArray(data?.items) || !Array.isArray(data?.tx)) return false;
  const { items, tx } = data;
  return items.every(i => i && text(i.code) && /^P-\d+$/.test(i.code) && filled(i.name) && filled(i.category) && filled(i.wh)
      && UNITS.includes(i.unit) && typeof i.active === "boolean" && [i.qty, i.cost, i.safety].every(whole))
    && unique(items.map(i => i.code)) && unique(items.map(i => i.name))
    && tx.every(t => t && text(t.no) && /^[\w-]+$/.test(t.no) && text(t.date) && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.date <= today()
      && ["입고", "출고", "조정", "기초"].includes(t.type) && items.some(i => i.code === t.code) && text(t.partner) && text(t.note)
      && Number.isSafeInteger(t.qty) && whole(t.price) && whole(t.after))
    && unique(tx.map(t => t.no))
    && items.every(i => tx.reduce((sum, t) => sum + (t.code === i.code ? t.qty : 0), 0) === i.qty);
}
const find = code => db.items.find(i => i.code === code);
const lastDate = () => db.tx.reduce((d, t) => t.date > d ? t.date : d, "");
const nextCode = () => `P-${String(1 + Math.max(0, ...db.items.map(i => +i.code.slice(2) || 0))).padStart(4, "0")}`;
const state = i => !i.active ? ["off", "사용중지"] : i.qty === 0 ? ["out", "품절"] : i.qty <= i.safety ? ["low", "부족"] : ["", "정상"];
const tag = i => `<span class="tag ${state(i)[0]}">${state(i)[1]}</span>`;

// 모든 수량 변경은 전표로만 처리 (입고 단가는 이동평균법 반영)
function post(type, item, qty, price, partner, note, date = today()) {
  if (type === "입고" && qty > 0) item.cost = Math.round((item.qty * item.cost + qty * price) / (item.qty + qty));
  const delta = type === "출고" ? -qty : qty;
  item.qty += delta;
  const prefix = { "입고": "IN", "출고": "OUT", "조정": "ADJ", "기초": "OP" }[type];
  db.tx.push({ no: `${prefix}-${date.replace(/-/g, "")}-${String(db.tx.length + 1).padStart(4, "0")}`, date, type, code: item.code, qty: delta, price, partner, note, after: item.qty });
}
function addItem(data, qty) {
  const item = { code: nextCode(), active: true, qty: 0, ...data };
  db.items.push(item);
  if (qty) post("기초", item, qty, item.cost, "", "기초재고");
  return item;
}

function sampleData() {
  db = { items: [], tx: [] };
  SAMPLES.forEach(([name, qty, category, cost, unit, safety, wh]) =>
    addItem({ name, category, unit, wh: WAREHOUSES[wh], cost, safety }, qty));
  [["입고", "택배박스 2호", 500, "(예시) 대한포장"], ["출고", "목재 파렛트 1100×1100", 60, "(예시) 수도권 배송팀"], ["출고", "감열 송장 라벨 100×150", 10, "(예시) 출고작업반"]]
    .forEach(([type, name, qty, partner]) => {
      const item = db.items.find(i => i.name === name);
      post(type, item, qty, item.cost, partner, "예시 전표");
    });
}
// 이전 버전(products) 데이터 이관
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) return db = saved;
    const old = JSON.parse(localStorage.getItem("products"));
    if (old) {
      db = { items: [], tx: [] };
      Object.entries(old).forEach(([name, p]) => addItem({ name, category: p.category || "미분류", unit: "EA", wh: p.location || WAREHOUSES[0], cost: p.price || 0, safety: p.safety ?? 5 }, p.quantity));
    } else sampleData();
    save();
  } catch {
    sampleData();
    toast("저장 데이터를 읽지 못해 예시 데이터를 표시합니다.");
  }
}

const NUMERIC = ["수량", "단가", "잔량", "현재고", "안전재고", "평균단가", "재고금액"];
const align = h => NUMERIC.includes(h) ? ' class="num"' : "";
const table = (heads, rows, cls = "") => rows.length
  ? `<div class="scroll"><table class="rows ${cls}"><thead><tr>${heads.map(h => `<th${align(h)}>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td data-label="${heads[i]}"${align(heads[i])}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
  : "<p>표시할 데이터가 없습니다.</p>";
const head = (title, buttons = "") => `<div class="head"><h1>${title}</h1><div>${buttons}</div></div>`;
const button = (action, text, cls = "", code = "") => `<button type="button" class="${cls}" data-action="${action}" data-code="${esc(code)}">${text}</button>`;
const txTable = list => table(["전표번호", "일자", "구분", "품목", "수량", "단가", "잔량", "거래처/부서", "비고", "상세"],
  list.map(t => [t.no, t.date, t.type, esc(find(t.code)?.name ?? t.code), (t.qty > 0 ? "+" : "") + n(t.qty), won(t.price), n(t.after), esc(t.partner || "-"), esc(t.note || "-"), `<button type="button" data-action="more" aria-expanded="false">상세</button>`]), "tx");

function filtered() {
  return db.items.filter(i => `${i.code} ${i.name} ${i.wh}`.toLowerCase().includes(filter.q.toLowerCase())
    && (!filter.category || i.category === filter.category) && (!filter.state || state(i)[1] === filter.state));
}
const ledgerList = () => db.tx.filter(t => (!filter.from || t.date >= filter.from) && (!filter.to || t.date <= filter.to)
  && (!filter.code || t.code === filter.code) && (!filter.type || t.type === filter.type));
function ledgerPage() {
  const options = (list, value) => list.map(([v, text]) => `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(text)}</option>`).join("");
  const date = (key, label) => `<label>${label} <input type="date" data-filter="${key}" value="${esc(filter[key] || "")}"></label>`;
  return head("재고 수불부", button("csvLedger", "CSV 내보내기")) + `<section class="card"><div class="tools">${date("from", "시작일")}${date("to", "종료일")}
    <select data-filter="code" aria-label="품목">${options([["", "전체 품목"], ...db.items.map(i => [i.code, i.name])], filter.code)}</select>
    <select data-filter="type" aria-label="구분">${options([["", "전체 구분"], ...["입고", "출고", "조정", "기초"].map(t => [t, t])], filter.type)}</select>
    </div><div id="list">${listHTML("ledger")}</div></section>`;
}
function listHTML(page) {
  if (page === "ledger") return txTable(ledgerList().reverse());
  return page === "items"
    ? table(["품목번호", "품목명", "분류", "단위", "창고", "안전재고", "상태", "관리"], filtered().map(i =>
      [i.code, esc(i.name), esc(i.category), i.unit, esc(i.wh), n(i.safety), tag(i), button("item", "수정", "", i.code)]))
    : table(["품목번호", "품목명", "분류", "창고", "현재고", "안전재고", "평균단가", "재고금액", "상태"], filtered().map(i =>
      [i.code, esc(i.name), esc(i.category), esc(i.wh), `${n(i.qty)} ${i.unit}`, n(i.safety), won(i.cost), won(i.qty * i.cost), tag(i)]));
}

const STEPS = [
  ["품목 등록", "'품목 관리'에서 관리할 물품을 먼저 등록합니다. 처음 가진 수량은 '기초재고'에 입력합니다."],
  ["입고 등록", "물건이 들어오면 '입고 관리'에서 수량, 단가, 공급업체를 기록합니다."],
  ["출고 등록", "물건이 나가면 '출고 관리'에서 수량과 출고처를 기록합니다. 현재고보다 많이 출고할 수 없습니다."],
  ["재고 확인", "'대시보드'에서 발주 필요 품목을, '재고 현황'에서 품목별 수량과 금액을 확인합니다."],
  ["수량이 다를 때", "'재고 현황'의 '재고 실사 조정'에 직접 센 수량과 사유를 입력합니다."],
  ["기록 확인", "'재고 수불부'에서 모든 전표를 확인하고 CSV로 내보냅니다. 기간·품목·구분으로 조회하면 내보내는 파일에도 같은 조건이 적용됩니다. 전표는 수정·삭제할 수 없으며, 틀린 수량은 실사 조정으로 바로잡습니다. 전표 일자는 마지막 전표일부터 오늘까지만 입력할 수 있습니다."],
  ["백업과 초기화", "'설정'에서 백업·복원하거나 예시 데이터 상태로 초기화합니다."]
];
const TERMS = [
  ["ERP", "회사의 재고·회계 같은 업무를 한곳에서 관리하는 시스템"],
  ["품목 / 품목코드", "관리하는 물품의 종류 / 물품마다 자동으로 붙는 고유 번호(P-0001)"],
  ["기준 정보", "품목명, 단위, 창고처럼 업무의 바탕이 되는 정보"],
  ["입고 / 출고", "물건이 창고에 들어옴 / 창고에서 나감"],
  ["전표", "재고가 바뀐 내역 한 건. 번호 앞의 IN은 입고, OUT은 출고, ADJ는 조정, OP는 기초재고"],
  ["재고 수불부", "물건을 받고(수) 내준(불) 내역을 모은 장부"],
  ["기초재고", "품목을 등록할 때 이미 가지고 있던 수량"],
  ["현재고", "지금 남아 있는 수량"],
  ["안전재고", "떨어지지 않도록 남겨 둘 최소 수량. 이 수량 이하면 '부족'으로 표시"],
  ["발주", "공급업체에 물건을 주문하는 일"],
  ["재고 실사 조정", "실제로 센 수량에 맞춰 장부의 수량을 고치는 일"],
  ["평균단가 (이동평균법)", "입고할 때마다 1개당 평균 가격을 다시 계산하는 방식. 예: 100원짜리 10개에 200원짜리 10개가 들어오면 150원"],
  ["재고 금액", "현재고 × 평균단가"],
  ["사용중지", "삭제하지 않고 더 이상 거래하지 않는 품목으로 표시. 재고가 0일 때만 가능"],
  ["EA · BOX · PK · SET · ROLL", "개 · 상자 · 묶음 · 세트 · 두루마리"],
  ["CSV", "엑셀에서 열 수 있는 표 형식 파일"]
];

const pages = {
  help: () => head("도움말") + `<div class="cols"><section class="card"><h2>사용 방법</h2><ol class="steps">${STEPS.map(([k, v]) => `<li><b>${k}</b><br>${v}</li>`).join("")}</ol></section>
    <section class="card"><h2>용어 풀이</h2><dl>${TERMS.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section></div>`,
  dash() {
    const active = db.items.filter(i => i.active);
    const short = active.filter(i => i.qty <= i.safety).sort((a, b) => a.qty - b.qty);
    const count = type => db.tx.filter(t => t.date === today() && t.type === type).length;
    const sums = {};
    db.items.forEach(i => sums[i.category] = (sums[i.category] || 0) + i.qty * i.cost);
    const max = Math.max(1, ...Object.values(sums));
    const kpis = [["사용 품목", n(active.length)], ["재고 금액", won(Object.values(sums).reduce((a, b) => a + b, 0))], ["부족·품절", n(short.length)], ["오늘 입고", `${count("입고")}건`], ["오늘 출고", `${count("출고")}건`]];
    return head("대시보드") + `<div class="kpis">${kpis.map(([k, v]) => `<div class="card"><span>${k}</span><b>${v}</b></div>`).join("")}</div>
    <div class="cols"><section class="card"><h2>발주 필요 품목</h2>${table(["품목", "현재고", "안전재고", "상태", "처리"], short.map(i => [esc(i.name), n(i.qty), n(i.safety), tag(i), button("receive", "입고", "", i.code)]))}</section>
    <section class="card"><h2>분류별 재고 금액</h2>${Object.entries(sums).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="bar"><span>${esc(c)}</span><span><i style="width:${v / max * 100}%"></i></span><span>${won(v)}</span></div>`).join("")}</section></div>
    <section class="card"><h2>최근 전표</h2>${txTable(db.tx.slice(-8).reverse())}</section>`;
  },
  stock: () => listPage("stock", "재고 현황", button("csvStock", "CSV 내보내기") + " " + button("adjust", "재고 실사 조정", "primary")),
  items: () => listPage("items", "품목 관리", button("item", "+ 품목 등록", "primary")),
  in: () => head("입고 관리", button("receive", "+ 입고 등록", "primary")) + `<section class="card">${txTable(db.tx.filter(t => t.type === "입고").reverse())}</section>`,
  out: () => head("출고 관리", button("issue", "+ 출고 등록", "primary")) + `<section class="card">${txTable(db.tx.filter(t => t.type === "출고").reverse())}</section>`,
  ledger: ledgerPage,
  settings: () => head("설정") + `<section class="card"><h2>데이터 백업</h2><p>데이터는 이 브라우저에만 저장됩니다. 정기적으로 백업하세요.</p>${button("backup", "백업 파일 저장")} ${button("restore", "백업 복원")}</section>
    <section class="card"><h2>초기화</h2><p>모든 변경 내용을 지우고 예시 품목 15개 상태로 되돌립니다.</p>${button("reset", "모든 데이터 초기화", "danger")}</section>`
};
function listPage(page, title, buttons) {
  const options = (list, value, all) => [["", all], ...list.map(x => [x, x])].map(([v, t]) => `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(t)}</option>`).join("");
  return head(title, buttons) + `<section class="card"><div class="tools">
    <input type="search" data-filter="q" value="${esc(filter.q)}" placeholder="품목번호·품목명·창고 검색" aria-label="검색">
    <select data-filter="category" aria-label="분류">${options([...new Set(db.items.map(i => i.category))], filter.category, "전체 분류")}</select>
    <select data-filter="state" aria-label="상태">${options(["정상", "부족", "품절", "사용중지"], filter.state, "전체 상태")}</select>
    </div><div id="list">${listHTML(page)}</div></section>`;
}
const page = () => pages[location.hash.slice(1)] ? location.hash.slice(1) : "dash";
function render() {
  $("view").innerHTML = pages[page()]();
  document.querySelectorAll("nav a").forEach(a => a.hash === `#${page()}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
}

// 입력 창
let submit, onInput;
const field = (label, name, value = "", type = "text", extra = "") => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const select = (label, name, options, value) => `<label>${label}<select name="${name}">${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
function open(title, body, onSubmit) {
  submit = onSubmit;
  onInput = null;
  $("modalForm").innerHTML = `<h2>${title}</h2>${body}<div class="end">${button("close", "취소")}<button class="primary">저장</button></div>`;
  $("modal").showModal();
}
const whole = v => v !== "" && Number.isInteger(+v) && +v >= 0;

function itemForm(code) {
  const i = find(code) ?? { name: "", category: "", unit: "EA", wh: WAREHOUSES[0], cost: 0, safety: 5, active: true };
  open(code ? `품목 수정 · ${esc(code)}` : "품목 등록",
    field("품목명", "name", i.name, "text", "required maxlength=60") + field("분류", "category", i.category, "text", "required") +
    select("단위", "unit", UNITS.map(u => [u, u]), i.unit) + select("창고", "wh", [...new Set([...WAREHOUSES, i.wh])].map(w => [w, w]), i.wh) +
    field("안전재고", "safety", i.safety, "number", "min=0 required") +
    (code ? select("사용 여부", "active", [["1", "사용"], ["0", "사용중지"]], i.active ? "1" : "0") : field("표준단가(원)", "cost", 0, "number", "min=0 required") + field("기초재고", "qty", 0, "number", "min=0 required")),
    d => {
      const name = d.name.trim(), category = d.category.trim();
      if (!name || !category) return "품목명과 분류를 입력하세요.";
      if (db.items.some(x => x.name === name && x.code !== code)) return "같은 품목명이 있습니다.";
      if (!whole(d.safety) || (!code && (!whole(d.cost) || !whole(d.qty)))) return "숫자는 0 이상의 정수여야 합니다.";
      const data = { name, category, unit: d.unit, wh: d.wh, safety: +d.safety };
      if (code) {
        const current = find(code);
        if (!current) return "다른 탭에서 데이터가 바뀌었습니다. 창을 닫고 다시 시도하세요.";
        if (d.active === "0" && current.qty > 0) return "재고가 남은 품목은 사용중지할 수 없습니다.";
        Object.assign(current, data, { active: d.active === "1" });
      } else addItem({ ...data, cost: +d.cost }, +d.qty);
    });
}

function slip(type, code) {
  const list = db.items.filter(i => i.active);
  if (!list.length) return toast("먼저 품목을 등록하세요.");
  const adjust = type === "조정";
  open(adjust ? "재고 실사 조정" : `${type} 등록`,
    select("품목", "code", list.map(i => [i.code, `${i.code} ${i.name} (현재 ${i.qty} ${i.unit})`]), find(code)?.active ? code : list[0].code) +
    field("일자", "date", today(), "date", `required min=${lastDate()} max=${today()}`) +
    field(adjust ? "실사 수량" : "수량", "qty", "", "number", `required min=${adjust ? 0 : 1}`) +
    (type === "입고" ? field("입고 단가(원)", "price", "", "number", "required min=0") : "") +
    (adjust ? "" : field(type === "입고" ? "공급업체" : "출고처/부서", "partner", "", "text", "required")) +
    field(adjust ? "조정 사유" : "비고", "note", "", "text", adjust ? "required" : "") + `<p id="preview" aria-live="polite"></p>`,
    d => {
      const item = find(d.code), qty = +d.qty;
      if (!item?.active) return "다른 탭에서 품목이 바뀌었습니다. 창을 닫고 다시 시도하세요.";
      if (d.date < lastDate() || d.date > today()) return `전표 일자는 마지막 전표일(${lastDate() || "없음"})부터 오늘까지만 가능합니다.`;
      if (!whole(d.qty) || (!adjust && qty === 0)) return "수량을 정확히 입력하세요.";
      if (type === "입고" && !whole(d.price)) return "단가를 정확히 입력하세요.";
      if (type === "출고" && qty > item.qty) return `현재고(${item.qty})를 초과해 출고할 수 없습니다.`;
      if (adjust && qty === item.qty) return "현재고와 같아 조정할 내용이 없습니다.";
      post(type, item, adjust ? qty - item.qty : qty, type === "입고" ? +d.price : item.cost, (d.partner || "").trim(), d.note.trim(), d.date);
    });
  onInput = changed => {
    const f = $("modalForm").elements, item = find(f.code.value), v = f.qty.value;
    if (type === "입고" && changed === "code") f.price.value = item.cost;
    const after = adjust ? +v : item.qty + (type === "입고" ? +v : -v);
    $("preview").textContent = v === "" ? `현재고 ${n(item.qty)} ${item.unit}` : after < 0 ? "현재고보다 많이 출고할 수 없습니다." : `저장 후 재고: ${n(item.qty)} → ${n(after)} ${item.unit}`;
  };
  onInput("code");
}

function download(name, text, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function csv(name, rows) {
  const cell = v => `"${String(v).replace(/^[=+@]|^-(?!\d)/, "'$&").replace(/"/g, '""')}"`;
  download(`${name}_${today()}.csv`, "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n"), "text/csv");
}

const actions = {
  more: (code, b) => {
    const open = b.closest("tr").classList.toggle("open");
    b.textContent = open ? "접기" : "상세";
    b.setAttribute("aria-expanded", open);
  },
  item: itemForm,
  receive: code => slip("입고", code),
  issue: () => slip("출고"),
  adjust: () => slip("조정"),
  close: () => $("modal").close(),
  csvStock: () => csv("재고현황", [["품목번호", "품목명", "분류", "단위", "창고", "현재고", "안전재고", "평균단가", "재고금액"], ...filtered().map(i => [i.code, i.name, i.category, i.unit, i.wh, i.qty, i.safety, i.cost, i.qty * i.cost])]),
  csvLedger: () => csv("수불부", [["전표번호", "일자", "구분", "품목번호", "품목명", "수량", "단가", "잔량", "거래처", "비고"], ...ledgerList().map(t => [t.no, t.date, t.type, t.code, find(t.code)?.name, t.qty, t.price, t.after, t.partner, t.note])]),
  backup: () => download(`erp-backup_${today()}.json`, JSON.stringify(db), "application/json"),
  restore: () => $("restoreFile").click(),
  reset: () => {
    if (!confirm("현재 데이터를 지우고 예시 품목 15개 상태로 되돌립니다. 계속할까요?")) return;
    sampleData();
    if (save()) toast("초기 상태로 되돌렸습니다.");
    render();
  }
};

const narrow = () => matchMedia("(max-width: 959px)").matches;
function menu(show) {
  document.body.classList.toggle("closed", !show);
  document.body.classList.toggle("open", show);
  $("burger").setAttribute("aria-expanded", show);
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-action]");
  if (b) actions[b.dataset.action](b.dataset.code, b);
  if (e.target.id === "backdrop" || (narrow() && e.target.closest("nav a"))) menu(false);
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && narrow()) menu(false); });
$("burger").onclick = () => menu(document.body.classList.contains("closed"));
$("view").addEventListener("input", e => {
  if (!e.target.dataset.filter) return;
  filter[e.target.dataset.filter] = e.target.value;
  $("list").innerHTML = listHTML(page());
});
$("modalForm").oninput = e => onInput?.(e.target.name);
$("modalForm").onsubmit = e => {
  e.preventDefault();
  sync();
  const error = submit(Object.fromEntries(new FormData(e.target)));
  if (error) return toast(error);
  $("modal").close();
  if (save()) toast("저장했습니다.");
  render();
};
// 대화상자가 열려 있어도 알림이 보이도록 위치 이동
new MutationObserver(() => ($("modal").open ? $("modal") : document.body).append($("toast"))).observe($("modal"), { attributes: true });
$("restoreFile").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const before = db;
  try {
    const data = JSON.parse(await file.text());
    if (!validBackup(data)) throw new Error("format");
    if (!confirm("현재 데이터를 백업 파일 내용으로 바꿉니다. 계속할까요?")) return;
    db = data;
    render();
    if (save()) toast("복원했습니다.");
  } catch {
    db = before;
    render();
    toast("올바른 백업 파일이 아닙니다.");
  }
};
window.addEventListener("storage", e => { if (e.key === KEY) { sync(); render(); } });
window.onhashchange = () => { filter = { q: "", category: "", state: "" }; render(); scrollTo(0, 0); };

$("today").textContent = today();
menu(!narrow());
load();
render();
