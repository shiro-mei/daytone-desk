import {day, midnight} from "./model.mjs";
import {defaultWeatherArea} from "./settings.mjs";
import {offices, findArea} from "./weather-areas.mjs";

const $ = id => document.getElementById(id);
const link = $("weather"), officeSelect = $("weatherOffice"), areaSelect = $("weatherArea"), note = $("weatherNote");
const key = "desk-weather-area";
let saved = "";
try { saved = localStorage.getItem(key) || ""; } catch {}
let place = findArea(saved) || findArea(defaultWeatherArea);
let request = 0, updated = 0;

function option(value, text) {
  const el = document.createElement("option");
  el.value = value; el.textContent = text; return el;
}
function fillAreas() {
  const office = offices.find(o => o.code === officeSelect.value);
  areaSelect.replaceChildren(...(office ? office.areas.map(a => option(a.code, a.name)) : [option("", "先に都道府県を選択")]));
  areaSelect.disabled = !office;
}
officeSelect.append(option("", "選択してください"));
for (const name of ["北海道", "都府県"]) {
  const group = document.createElement("optgroup");
  group.label = name;
  group.append(...offices.filter(o => o.group === name).map(o => option(o.code, o.name)));
  officeSelect.append(group);
}
officeSelect.value = place?.office || "";
fillAreas();
if (place) areaSelect.value = place.code;

async function refresh() {
  const id = ++request;
  if (!place) {
    link.href = "#weather-area"; link.removeAttribute("target");
    link.textContent = "天気の地域を選ぶ"; link.title = "";
    note.textContent = "";
    return;
  }
  const target = place;
  link.href = target.link; link.target = "_blank";
  if (link.dataset.area !== target.code) {
    link.dataset.area = target.code; showName(target);
  }
  note.textContent = "予報を取得しています。";
  try {
    const [forecast, seen] = await Promise.all([getJson(target.forecast), observed(target.station).catch(() => ({}))]);
    const report = forecast[0], series = report.timeSeries[0], today = day();
    const index = series.timeDefines.findIndex(t => day(Date.parse(t)) === today);
    const area = series.areas.find(a => a.area.code === target.code);
    const text = area?.weathers?.[index]?.replace(/\s+/g, " ").trim();
    if (id !== request) return;
    if (!text) throw Error();
    const planned = plannedTemps(report, target.station, today);
    const max = pick(Math.max, planned.max, seen.max), min = pick(Math.min, planned.min, seen.min);
    draw(target, text, String(area.weatherCodes?.[index] || ""), max, min);
    updated = Date.now();
  } catch {
    if (id !== request) return;
    showName(target);
    note.textContent = "予報を取得できませんでした。上の地域名から気象庁のページを開けます。";
  }
}
function showName(target) {
  link.classList.remove("has-icons"); link.removeAttribute("aria-label");
  link.textContent = target.label + "の天気 ↗"; link.title = "気象庁で予報を確認";
}
async function getJson(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error();
  return response.json();
}
const pick = (choose, ...values) => { const known = values.filter(Number.isFinite); return known.length ? Math.round(choose(...known)) : null; };
// 予報の気温。9時の欄が最高、0時の欄が最低。当日の発表では0時の欄にも最高が入るため、最低として使わない。
function plannedTemps(report, station, today) {
  const series = report.timeSeries[2], temps = series?.areas.find(a => a.area.code === station)?.temps || [];
  const at = hour => { const i = series ? series.timeDefines.findIndex(t => t.startsWith(today + "T" + hour)) : -1; return i < 0 || !temps[i] ? NaN : Number(temps[i]); };
  return {max:at("09"), min:day(Date.parse(report.reportDatetime)) < today ? at("00") : NaN};
}
// 今日ここまでの実際の最高・最低気温。予報から消えたあとの分を補う。
async function observed(station) {
  const time = Date.now() - 15 * 60000, today = day();
  if (!station || day(time) !== today) return {};
  const date = today.replaceAll("-", ""), hour = Math.floor((time - midnight(time)) / 3600000 / 3) * 3;
  const data = await getJson("https://www.jma.go.jp/bosai/amedas/data/point/" + station + "/" + date + "_" + String(hour).padStart(2, "0") + ".json");
  // 0時ちょうどの値は前日分なので除く。
  const rows = Object.keys(data).filter(k => k > date + "000000").sort().map(k => data[k]);
  const last = name => rows.map(r => r[name]).filter(v => v && v[1] === 0 && Number.isFinite(v[0])).at(-1)?.[0];
  return {max:last("maxTemp"), min:last("minTemp")};
}

const cloud = "M7 17.5h10a4 4 0 0 0 .5-8A6 6 0 0 0 6.200 9.300 4.200 4.200 0 0 0 7 17.500z", high = "M7 14h10a3.600 3.600 0 0 0 .4-7.200A5.500 5.500 0 0 0 6.800 6.400 3.800 3.800 0 0 0 7 14z";
const shapes = {
  sun:"M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M12 2v2.200M12 19.800V22M2 12h2.200M19.800 12H22M4.900 4.900l1.600 1.600M17.500 17.500l1.600 1.600M4.900 19.100l1.600-1.600M17.500 6.500l1.600-1.600",
  cloud, rain:high + "M8 17l-1 3.500M12.500 17l-1 3.500M17 17l-1 3.500",
  snow:high + "M7.500 18v.01M12 18v.01M16.500 18v.01M9.700 21v.01M14.300 21v.01",
  sleet:high + "M8 17l-1 3.500M16.500 17l-1 3.500M12 18v.01M12 21v.01",
  thunder:high + "M12.800 15.500l-2.600 3.500h3.400l-2.200 3.500", fog:"M4 8h16M6 12h12M4 16h16"
};
const words = [["sleet", /雨か雪|雪か雨|みぞれ/], ["sun", /晴/], ["cloud", /くもり|曇/], ["rain", /雨/], ["snow", /雪|ふぶ/], ["fog", /霧/]];
function icon(kind, small) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "wx" + (small ? " is-second" : "") + (kind === "snow" || kind === "sleet" ? " is-dotted" : ""));
  svg.dataset.kind = kind; path.setAttribute("d", shapes[kind]); svg.append(path); return svg;
}
// 気象庁の天気番号のうち「のち」にあたるもの。残りは「時々・一時」。
const later = code => /^.1\d$|^12[5-9]$|^22[4-9]$|^32[0-9]$|^3[67]1$|^42[0-9]$|^.81$/.test(code);
function draw(target, text, code, max, min) {
  const kinds = [...new Set(text.split(" ").map(w => words.find(([, test]) => test.test(w))?.[0]).filter(Boolean))].slice(0, /00$/.test(code) ? 1 : 2);
  const span = (className, content) => Object.assign(document.createElement("span"), {className, textContent:content});
  if (/雷/.test(text)) { const i = kinds.indexOf("rain"); if (i >= 0) kinds[i] = "thunder"; }
  const parts = [span("wx-place", target.label)];
  if (kinds.length) parts.push(icon(kinds[0])); else parts.push(span("", text.split(" ")[0]));
  if (kinds[1]) parts.push(span("wx-join", later(code) ? "→" : "/"), icon(kinds[1], true));
  const degrees = value => value === null ? "—" : value + "°";
  if (max !== null || min !== null) {
    const temps = span("wx-temps", "");
    temps.append(span("", "最高 " + degrees(max)), span("", "最低 " + degrees(min))); parts.push(temps);
  }
  link.classList.add("has-icons"); link.replaceChildren(...parts);
  const temperature = "最高 " + (max === null ? "不明" : max + "度") + "、最低 " + (min === null ? "不明" : min + "度");
  link.title = "気象庁 · " + text + " · " + temperature;
  link.setAttribute("aria-label", target.label + "の今日の天気、" + text + "、" + temperature);
  note.textContent = target.label + "：" + text + "。" + temperature + "（気象庁）";
}
function choose() {
  place = findArea(areaSelect.value);
  if (place) try { localStorage.setItem(key, place.code); } catch {}
  refresh();
}
officeSelect.onchange = () => { fillAreas(); choose(); };
areaSelect.onchange = choose;
link.addEventListener("click", event => {
  if (place) return;
  event.preventDefault();
  $("appearance").click();
  officeSelect.focus();
});
refresh();
const stale = () => { if (!document.hidden && place && Date.now() - updated > 3600000) refresh(); };
setInterval(stale, 300000);
document.addEventListener("visibilitychange", stale);
