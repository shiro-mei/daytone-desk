import {DAY, day, midnight} from "./model.mjs";

const $ = id => document.getElementById(id);
const key = "desk-countdown", yearKey = "desk-countdown-years", limit = 30;
const at = date => Date.parse(date + "T00:00:00+09:00");
const validDate = text => /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(at(text)) && day(at(text)) === text;
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children); return node;
}
const say = text => { $("countStatus").textContent = text; };
function load(name, fallback) {
  try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; }
}
function store(name, value) {
  try { localStorage.setItem(name, JSON.stringify(value)); return true; }
  catch { say("端末に保存できませんでした。ブラウザの保存設定を確認してください。"); return false; }
}
function read() {
  const list = load(key, []);
  return Array.isArray(list) ? list.filter(x => typeof x?.id === "string" && typeof x.name === "string" && validDate(x.date)).map(x => ({id:x.id, name:x.name, date:x.date, kind:x.kind === "event" ? "event" : "deadline", yearly:x.kind === "event" && x.yearly === true})) : [];
}
const daysTo = date => Math.round((at(date) - midnight(Date.now())) / DAY);
// 毎年のイベントは次に来る日付にする。2月29日は、うるう年以外は2月28日とする。
function nextDate(item) {
  if (!item.yearly) return item.date;
  const monthDay = item.date.slice(5), year = Number(day().slice(0, 4));
  const on = y => validDate(y + "-" + monthDay) ? y + "-" + monthDay : y + "-02-28";
  return on(year) >= day() ? on(year) : on(year + 1);
}
const withDays = () => read().map(x => ({...x, next:nextDate(x)})).map(x => ({...x, left:daysTo(x.next)})).sort((a, b) => a.left - b.left || a.name.localeCompare(b.name, "ja"));
const shortDate = date => { const [y, m, d] = date.split("-").map(Number); return (y === Number(day().slice(0, 4)) ? "" : y + "/") + m + "/" + d + "（" + "日月火水木金土"[new Date(date + "T00:00:00Z").getUTCDay()] + "）"; };
// 今日を含めた残り日数と、過ぎた割合。
function years() {
  const [y, m] = day().split("-").map(Number), school = m >= 4 ? y : y - 1;
  return [{id:"year", name:y + "年", from:y + "-01-01", to:(y + 1) + "-01-01"}, {id:"school", name:school + "年度", from:school + "-04-01", to:(school + 1) + "-04-01"}]
    .map(x => ({...x, left:daysTo(x.to), percent:Math.floor(-daysTo(x.from) / ((at(x.to) - at(x.from)) / DAY) * 100)}));
}
const yearChoice = () => ({year:true, school:true, ...load(yearKey, {})});
const amount = left => left === 0 ? [el("b", {textContent:"今日"})] : left < 0 ? [el("b", {textContent:String(-left)}), "日超過"] : ["あと", el("b", {textContent:String(left)}), "日"];

// 追加・修正したカードが見える位置まで動かす。
function reveal(id) { const card = [...$("countCards").children].find(x => x.dataset.id === id); if (card && hiddenCards().some(x => x.card === card)) { showCard(card); markMore(); } }
function drawPanel() {
  const choice = yearChoice(), items = withDays().filter(x => x.left >= 0 || x.kind === "deadline");
  const cards = items.map(x => {
    const card = el("button", {type:"button", className:"count-card" + (x.left <= 3 ? " is-near" : "")},
      el("span", {className:"count-name", textContent:x.name}),
      el("span", {className:"count-days"}, ...amount(x.left)),
      el("small", {textContent:(x.kind === "deadline" ? "締切 " : "") + shortDate(x.next)}));
    card.dataset.id = x.id; card.onclick = () => open(x.id);
    return card;
  });
  const yearBox = el("div", {className:"count-years"});
  for (const y of years()) if (choice[y.id]) {
    const bar = el("span", {className:"count-bar"}, el("i"));
    bar.firstChild.style.width = y.percent + "%";
    yearBox.append(el("div", {className:"count-card is-year"}, el("span", {className:"count-name", textContent:y.name}), el("span", {className:"count-days"}, "残り", el("b", {textContent:String(y.left)}), "日"), bar, el("small", {textContent:y.percent + "% 経過"})));
  }
  if (!items.length) cards.unshift(el("p", {className:"empty", textContent:"締切やイベントを追加すると、残り日数が出ます。"}));
  // 今年・年度を左端に置き、締切とイベントをその右に並べる。
  if (yearBox.children.length) cards.unshift(yearBox);
  $("countCards").replaceChildren(...cards);
  $("countTotal").textContent = items.length ? items.length + "件" : "";
  markMore();
}
// 枠からはみ出して見えないカードの枚数を出す。半分以上隠れていれば「見えない」とする。
function hiddenCards() {
  const box = $("countCards").getBoundingClientRect();
  return [...$("countCards").querySelectorAll(".count-card")].map(card => {
    const c = card.getBoundingClientRect();
    return {card, after:c.left + c.width / 2 > box.right || c.top + c.height / 2 > box.bottom, before:c.left + c.width / 2 < box.left || c.top + c.height / 2 < box.top};
  }).filter(x => x.after || x.before);
}
function markMore() {
  const hidden = hiddenCards(), after = hidden.some(x => x.after), button = $("countMore");
  button.hidden = !hidden.length;
  button.textContent = after ? "ほか" + hidden.length + "枚 ›" : "‹ 先頭へ";
}
function showCard(card) {
  const box = $("countCards"), b = box.getBoundingClientRect(), c = card.getBoundingClientRect();
  box.scrollTo({left:box.scrollLeft + c.left - b.left, top:box.scrollTop + c.top - b.top});
}
$("countMore").onclick = () => {
  const next = hiddenCards().find(x => x.after);
  if (next) showCard(next.card); else $("countCards").scrollTo({left:0, top:0});
  markMore();
};
$("countCards").addEventListener("scroll", markMore, {passive:true});
new ResizeObserver(markMore).observe($("countCards"));
let editing = "";
function setForm(item) {
  editing = item?.id || "";
  $("countFormTitle").textContent = item ? "「" + item.name + "」を修正" : "新しく追加";
  $("countName").value = item?.name || ""; $("countDate").value = item?.date || "";
  $("countKind").value = item?.kind || "deadline"; $("countYearly").checked = Boolean(item?.yearly);
  $("countSave").textContent = item ? "保存" : "追加"; $("countCancel").hidden = !item;
  $("countYearlyWrap").hidden = $("countKind").value !== "event";
}
function drawList(message = "") {
  const choice = yearChoice();
  say(message);
  $("countYear").checked = choice.year; $("countSchool").checked = choice.school;
  $("countList").replaceChildren(...withDays().map(x => {
    const edit = el("button", {type:"button", className:"smallbtn", textContent:"編集"}), remove = el("button", {type:"button", className:"smallbtn", textContent:"削除"});
    edit.setAttribute("aria-label", x.name + "を編集"); remove.setAttribute("aria-label", x.name + "を削除");
    edit.onclick = () => { setForm(x); say(""); $("countName").focus(); };
    remove.onclick = () => {
      if (!remove.dataset.armed) { remove.dataset.armed = "yes"; remove.textContent = "本当に削除"; say("「" + x.name + "」を削除します。元には戻せません。"); return; }
      if (store(key, read().filter(y => y.id !== x.id))) { if (editing === x.id) setForm(); drawPanel(); drawList("削除しました。"); }
    };
    const state = x.left < 0 ? (x.kind === "deadline" ? -x.left + "日超過" : "終了") : x.left === 0 ? "今日" : "あと" + x.left + "日";
    return el("div", {className:"count-row"}, el("span", {className:"count-info"}, el("b", {textContent:x.name}), el("small", {textContent:(x.kind === "deadline" ? "締切" : x.yearly ? "イベント・毎年" : "イベント") + " ・ " + shortDate(x.next) + " ・ " + state})), edit, remove);
  }));
}
function open(id) {
  setForm(read().find(x => x.id === id)); drawList();
  $("countDialog").showModal();
  if (!read().length) $("countName").focus();
}
$("countForm").onsubmit = event => {
  event.preventDefault();
  const name = $("countName").value.trim(), date = $("countDate").value, kind = $("countKind").value, yearly = kind === "event" && $("countYearly").checked;
  if (!name) { say("名前を入力してください。"); return; }
  if (!validDate(date)) { say("日付を選んでください。"); return; }
  const list = read(), found = list.find(x => x.id === editing);
  if (!found && list.length >= limit) { say("登録できるのは" + limit + "件までです。終わったものを削除してください。"); return; }
  if (found) Object.assign(found, {name, date, kind, yearly}); else list.push({id:crypto.randomUUID(), name, date, kind, yearly});
  if (!store(key, list)) return;
  setForm(); drawPanel(); reveal(found ? found.id : list.at(-1).id); drawList(found ? "修正しました。" : "「" + name + "」を追加しました。");
};
// 「2027/3/10 修学旅行」「2027-01-15 締切 LP納品」の形を1行ずつ読む。
function parseLine(line) {
  const match = line.normalize("NFKC").match(/^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?\s+(.+)$/);
  if (!match) return null;
  // 名前は入力された文字のまま残す。
  const date = match[1] + "-" + match[2].padStart(2, "0") + "-" + match[3].padStart(2, "0"), rest = line.replace(/^\S+\s+/, "");
  const deadline = /^締切\s+/.test(rest), name = rest.replace(/^締切\s+/, "").trim().slice(0, 60);
  return validDate(date) && name ? {name, date, kind:deadline ? "deadline" : "event", yearly:false} : null;
}
$("countBulkAdd").onclick = () => {
  const lines = $("countLines").value.split("\n").map(x => x.trim()).filter(Boolean), list = read(), rest = [];
  let added = 0, same = 0, full = false;
  if (!lines.length) { say("追加する内容を入力してください。"); return; }
  for (const line of lines) {
    const item = parseLine(line);
    if (!item) { rest.push(line); continue; }
    if (list.some(x => x.name === item.name && x.date === item.date)) { same++; continue; }
    if (list.length >= limit) { full = true; rest.push(line); continue; }
    list.push({id:crypto.randomUUID(), ...item}); added++;
  }
  if (added && !store(key, list)) return;
  // 追加できなかった行だけを残し、その場で直せるようにする。
  $("countLines").value = rest.join("\n");
  if (added) { drawPanel(); reveal(list.slice(-added).sort((a, b) => a.date.localeCompare(b.date))[0].id); }
  drawList([added + "件を追加しました。", same ? same + "件は登録済みでした。" : "", rest.length ? rest.length + "件は追加できませんでした。" + (full ? "登録は" + limit + "件までです。" : "日付と名前を確認してください。") : ""].join(""));
  if (!rest.length) $("countBulk").open = false;
};
$("countKind").onchange = () => { $("countYearlyWrap").hidden = $("countKind").value !== "event"; };
$("countCancel").onclick = () => { setForm(); say(""); };
for (const [id, name] of [["countYear", "year"], ["countSchool", "school"]]) $(id).onchange = event => { if (store(yearKey, {...yearChoice(), [name]:event.target.checked})) drawPanel(); };
$("editCount").onclick = () => open();
$("closeCount").onclick = () => $("countDialog").close();
let shown = day();
const refresh = () => { if (!document.hidden && day() !== shown) { shown = day(); drawPanel(); } };
setInterval(refresh, 30000);
document.addEventListener("visibilitychange", refresh);
window.addEventListener("storage", event => { if (!event.key || event.key === key || event.key === yearKey) drawPanel(); });
drawPanel();
