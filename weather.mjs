import {day} from "./model.mjs";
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
    link.dataset.area = target.code;
    link.textContent = target.label + "の天気 ↗"; link.title = "気象庁で予報を確認";
  }
  note.textContent = "予報を取得しています。";
  try {
    const response = await fetch(target.forecast, {signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw Error();
    const series = (await response.json())[0].timeSeries[0];
    const index = series.timeDefines.findIndex(t => day(Date.parse(t)) === day());
    const text = series.areas.find(a => a.area.code === target.code)?.weathers?.[index];
    if (id !== request) return;
    if (!text) throw Error();
    link.textContent = target.label + "　" + text.trim().split(/\s+/)[0];
    link.title = "気象庁予報 · " + text.replace(/\s+/g, " ");
    note.textContent = target.label + "：" + text.replace(/\s+/g, " ") + "（気象庁）";
    updated = Date.now();
  } catch {
    if (id !== request) return;
    link.textContent = target.label + "の天気 ↗"; link.title = "気象庁で予報を確認";
    note.textContent = "予報を取得できませんでした。上の地域名から気象庁のページを開けます。";
  }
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
