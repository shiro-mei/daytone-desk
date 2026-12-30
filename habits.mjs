import {DAY, day, midnight} from "./model.mjs";

const $ = id => document.getElementById(id);
const key = "desk-habits", limit = 12;
const validDay = d => /^\d{4}-\d\d-\d\d$/.test(d);
function read() {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list) ? list.filter(h => typeof h?.id === "string" && typeof h.name === "string").map(h => ({id:h.id, name:h.name, days:Array.isArray(h.days) ? h.days.filter(validDay) : []})) : [];
  } catch { return []; }
}
function save(list) {
  try { localStorage.setItem(key, JSON.stringify(list)); return true; }
  catch { say("端末に記録できませんでした。ブラウザの保存設定を確認してください。"); return false; }
}
const say = text => { $("habitStatus").textContent = text; };
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children); return node;
}
const lastWeek = () => Array.from({length:7}, (_, i) => day(midnight(Date.now()) - (6 - i) * DAY));
const label = date => { const [, m, d] = date.split("-").map(Number); return m + "/" + d; };
const weekday = date => "日月火水木金土"[new Date(date + "T00:00:00Z").getUTCDay()];
// 連続日数。今日がまだなら昨日までを数える。
function streak(habit) {
  const done = new Set(habit.days);
  let at = midnight(Date.now()), count = 0;
  if (!done.has(day(at))) at -= DAY;
  while (done.has(day(at))) { count++; at -= DAY; }
  return count;
}
function toggle(id, date) {
  const list = read(), habit = list.find(h => h.id === id);
  if (!habit) return;
  habit.days = habit.days.includes(date) ? habit.days.filter(d => d !== date) : [...habit.days, date].sort().slice(-800);
  if (save(list)) drawPanel();
}
function drawPanel() {
  const list = read(), today = day(), week = lastWeek();
  $("habitCount").textContent = list.length ? list.filter(h => h.days.includes(today)).length + " / " + list.length : "";
  $("editHabits").textContent = list.length ? "記録・編集" : "習慣を追加";
  if (!list.length) { $("habitRows").replaceChildren(el("p", {className:"empty", textContent:"毎日続けたいことを追加すると、ここで記録できます。"})); return; }
  $("habitRows").replaceChildren(...list.map(h => {
    const done = h.days.includes(today), run = streak(h);
    const button = el("button", {type:"button", className:"habit-chip"},
      el("span", {className:"habit-check", textContent:done ? "✓" : ""}),
      el("span", {className:"habit-body"},
        el("b", {textContent:h.name}),
        el("span", {className:"habit-dots"}, ...week.map(d => el("i", {className:h.days.includes(d) ? "on" : ""})), el("small", {textContent:run > 1 ? run + "日連続" : ""}))));
    button.setAttribute("aria-pressed", String(done));
    button.setAttribute("aria-label", h.name + "、今日は" + (done ? "記録済み" : "まだ") + (run > 1 ? "、" + run + "日連続" : ""));
    button.dataset.habit = h.id;
    button.onclick = () => { toggle(h.id, day()); $("habitRows").querySelector('[data-habit="' + CSS.escape(h.id) + '"]')?.focus(); };
    return button;
  }));
}
function drawEditor(message = "") {
  const list = read(), week = lastWeek(), today = day();
  say(message);
  $("habitEditor").replaceChildren(...list.map(h => {
    const name = el("input", {type:"text", maxLength:40, value:h.name});
    name.setAttribute("aria-label", "習慣の名前");
    name.onchange = () => {
      const text = name.value.trim(), current = read(), target = current.find(x => x.id === h.id);
      if (!text || !target) { name.value = h.name; return; }
      target.name = text;
      if (save(current)) { drawPanel(); drawEditor("名前を変えました。"); }
    };
    const remove = el("button", {type:"button", className:"smallbtn", textContent:"削除"});
    remove.setAttribute("aria-label", h.name + "を削除");
    remove.onclick = () => {
      if (!remove.dataset.armed) { remove.dataset.armed = "yes"; remove.textContent = "本当に削除"; say("「" + h.name + "」とこれまでの記録を削除します。元には戻せません。"); return; }
      if (save(read().filter(x => x.id !== h.id))) { drawPanel(); drawEditor("削除しました。"); }
    };
    const cells = week.map(date => {
      const done = h.days.includes(date);
      const cell = el("button", {type:"button", className:"habit-day"}, el("small", {textContent:date === today ? "今日" : weekday(date)}), el("span", {textContent:done ? "✓" : ""}));
      cell.setAttribute("aria-pressed", String(done));
      cell.setAttribute("aria-label", h.name + " " + label(date) + (done ? " 記録済み" : " 未記録"));
      cell.onclick = () => { toggle(h.id, date); drawEditor(); };
      return cell;
    });
    const month = h.days.filter(d => d.startsWith(today.slice(0, 7))).length;
    return el("section", {className:"habit-item"},
      el("div", {className:"habit-name"}, name, remove),
      el("div", {className:"habit-week"}, ...cells),
      el("small", {className:"habit-total", textContent:"今月 " + month + "日 ・ 連続 " + streak(h) + "日 ・ 合計 " + h.days.length + "日"}));
  }));
  $("habitForm").hidden = list.length >= limit;
}
$("habitForm").onsubmit = event => {
  event.preventDefault();
  const name = $("habitName").value.trim(), list = read();
  if (!name) { say("習慣の名前を入力してください。"); return; }
  if (list.some(h => h.name === name)) { say("同じ名前の習慣があります。"); return; }
  if (!save([...list, {id:crypto.randomUUID(), name, days:[]}])) return;
  $("habitName").value = ""; drawPanel(); drawEditor("「" + name + "」を追加しました。");
};
$("editHabits").onclick = () => { drawEditor(); $("habitDialog").showModal(); if (!read().length) $("habitName").focus(); };
$("closeHabits").onclick = () => $("habitDialog").close();
let shown = day();
const refresh = () => { if (!document.hidden && day() !== shown) { shown = day(); drawPanel(); } };
setInterval(refresh, 30000);
document.addEventListener("visibilitychange", refresh);
window.addEventListener("storage", event => { if (!event.key || event.key === key) drawPanel(); });
drawPanel();
