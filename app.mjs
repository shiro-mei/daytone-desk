import {ownerSetup,siteConfig} from "./config.mjs";
import {DAY,day,clock,midnight,estimate,nextEvent,dueTasks,suggestion,weekTasks,weekly} from "./model.mjs";
import {dayHours} from "./settings.mjs";
import * as G from "./google.mjs";import {memoPanel,recording,release} from "./memos.mjs";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeLink=(url,label)=>{try{let u=new URL(url);if(u.protocol!=="https:")return "";return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>'}catch{return ""}};
const paths={calendar:"M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",check:"M4 12l5 5L20 6",plus:"M12 4v16 M4 12h16",mic:"M9 6a3 3 0 016 0v6a3 3 0 01-6 0z M5 11v1a7 7 0 0014 0v-1 M12 19v3 M8 22h8",folder:"M3 7V5h7l2 3h9v12H3z"};document.querySelectorAll("[data-icon]").forEach(i=>i.innerHTML='<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[i.dataset.icon]+'"/></svg>');
const empty=()=>({events:[],tasks:[],lists:[]});let mode=(localStorage.getItem("desk-mode") || (localStorage.getItem("desk-client")?"google":"local"));
function localData(){try{return {events:[],tasks:JSON.parse(localStorage.getItem("desk-tasks")||"[]"),lists:[{id:"local",title:"この端末"}]}}catch{return empty()}}
for(const key of ["desk-show-demo","desk-demo-tasks-v1","desk-task-range","desk-event-range","desk-view-hideGraph","desk-view-hideProgress"])localStorage.removeItem(key);
const initialData=m=>m==="local"?localData():empty();
let data=initialData(mode),version=0,busy=false,writing=false,refreshed={},errors={},modal="",clientId=localStorage.getItem("desk-client")||"",googleReady=false,displayDay=day();
function changeMode(m){version++;mode=m;busy=false;
  localStorage.setItem("desk-mode",m);if(m==="local")G.forget();
  data=initialData(m);errors={};refreshed={};render()}
let undoTarget=null;const stateMsg=(s,undo=null)=>{$("feedback").textContent=s;undoTarget=undo;$("undoTask").hidden=!undo};const modalMsg=s=>{$("modalStatus").textContent=s};
function openModal(name,html){modal=name;$("dialogTitle").textContent=name;$("body").innerHTML=html;modalMsg("");if(!$("dialog").open)$("dialog").showModal()}
function closeModal(){if(recording()){modalMsg("録音を停止して保存してください。");return}if(writing){return}$("dialog").close()}
$("close").onclick=closeModal;$("dialog").oncancel=e=>{if(recording()||writing){e.preventDefault();if(recording())modalMsg("録音を停止して保存してください。")}};$("dialog").onclose=()=>{modal="";release()};
function travelKey(e){return "desk-travel-"+mode+"-"+e.id}
function travel(e){const v=localStorage.getItem(travelKey(e));return v==="off"?null:v!==null?Number(v):null}
function eventRow(e,now){const different=day(e.start)!==day(now);return (different?day(e.start).slice(5).replace("-","/")+" ":"")+(e.allDay?"終日":clock(e.start))}
const shortDate=date=>{const [,m,d]=date.split("-").map(Number);return m+"/"+d+"（"+"日月火水木金土"[new Date(date+"T00:00:00Z").getUTCDay()]+"）"};
function drawTasks(now){
  const due=dueTasks(data.tasks,now),loading=mode==="google"&&!refreshed.tasks;
  // 今日の分と期限切れは左の枠に出すので、今週の枠は明日から6日間だけにする。
  const days=weekTasks(data.tasks,now).filter(g=>g.date>day(now)),tomorrow=day(midnight(now)+DAY);
  $("tasks").innerHTML=taskRows(due.slice(0,8))+(due.length>8?'<p class="more-tasks">ほか'+(due.length-8)+'件は「一覧」で見られます。</p>':"");
  $("weekTasks").innerHTML=days.length?days.map(g=>'<p class="task-day">'+(g.date===tomorrow?"明日 ":"")+shortDate(g.date)+"</p>"+taskRows(g.tasks)).join("")
    :'<p class="empty">'+(loading?"接続後にタスクを表示します。":"明日から6日間が期限のタスクはありません。")+"</p>";
  $("addFirstTask").hidden=due.length>0||loading;
}
// 1時間の高さ（px）。
const hourHeight=46;
let timelineHTML="",timelineReady=false;
// 時間が重なる予定を横に並べるため、列の番号と列の数を決める。
function placeEvents(list){
  const placed=[];let group=[],lanes=[],groupEnd=-Infinity;
  const closeGroup=()=>{group.forEach(p=>p.count=lanes.length);group=[];lanes=[]};
  for(const item of list.sort((a,b)=>a.top-b.top||b.bottom-a.bottom)){
    if(item.top>=groupEnd){closeGroup();groupEnd=-Infinity}
    let lane=lanes.findIndex(end=>end<=item.top);
    if(lane<0)lane=lanes.push(0)-1;
    lanes[lane]=item.bottom;item.lane=lane;
    groupEnd=Math.max(groupEnd,item.bottom);group.push(item);placed.push(item);
  }
  closeGroup();return placed;
}
function drawTimeline(now,next){
  const box=$("timeline"),tabs=$("dayTabs");
  if(mode!=="google"||!refreshed.calendar){
    timelineHTML="";timelineReady=false;tabs.hidden=true;
    box.innerHTML='<p class="empty">'+(mode==="google"?"Google連携後に1週間の予定を表示します。":"Google連携で1週間の予定を表示できます。")+"</p>";return;
  }
  const start=midnight(now),HOUR=3600000,tabItems=[];
  const html=Array.from({length:7},(_,i)=>{
    const from=start+i*DAY,events=data.events.filter(x=>x.start<from+DAY&&x.end>from),timed=events.filter(x=>!x.allDay);
    // ふだんの時間帯の外に予定や現在時刻があれば、その日だけ時間軸を広げる。
    const starts=timed.map(x=>Math.floor((Math.max(x.start,from)-from)/HOUR)),ends=timed.map(x=>Math.ceil((Math.min(x.end,from+DAY)-from)/HOUR));
    if(i===0){starts.push(Math.floor((now-from)/HOUR));ends.push(Math.floor((now-from)/HOUR)+1)}
    const first=Math.min(dayHours[0],...starts),last=Math.max(dayHours[1],...ends);
    const y=t=>(t-from-first*HOUR)/HOUR*hourHeight;
    const boxes=placeEvents(timed.map(x=>{const top=y(Math.max(x.start,from));return {x,top,bottom:Math.max(top+hourHeight/2,y(Math.min(x.end,from+DAY)))}})).map(({x,top,bottom,lane,count})=>{
      const height=bottom-top-2,time=clock(x.start)+"–"+clock(x.end);
      return '<button class="event-box'+(height<36?" is-short":"")+(x.end<=now?" is-past":"")+'" data-event="'+data.events.indexOf(x)+'" aria-current="'+(x===next)+'" aria-label="'+esc(time+" "+x.title)+'" style="top:'+top.toFixed(1)+"px;height:"+height.toFixed(1)+"px;left:"+(lane/count*100).toFixed(2)+"%;width:calc("+(100/count).toFixed(2)+'% - 3px)"><span class="event-fill"><b>'+esc(x.title)+"</b><small>"+esc(time+(x.location?" · "+x.location:""))+"</small></span></button>";
    }).join("");
    const hours=Array.from({length:last-first+1},(_,h)=>'<span class="hour-line" style="top:'+h*hourHeight+'px"><time>'+(first+h)+":00</time></span>").join("");
    const allDay=events.filter(x=>x.allDay).map(x=>'<button class="all-day" data-event="'+data.events.indexOf(x)+'">'+esc(x.title)+"</button>").join("");
    tabItems.push('<button type="button" data-day="'+i+'"'+(events.length?' class="has-events"':"")+' aria-label="'+esc(shortDate(day(from))+" 予定"+events.length+"件")+'"><small>'+"日月火水木金土"[new Date(day(from)+"T00:00:00Z").getUTCDay()]+"</small><b>"+Number(day(from).slice(-2))+"</b></button>");
    return '<section class="cal-day" data-first="'+first+'"><header><p>'+(i===0?"今日 ":i===1?"明日 ":"")+shortDate(day(from))+"</p>"+(allDay?'<div class="all-days">'+allDay+"</div>":"")+'</header><div class="cal-grid" style="height:'+(last-first)*hourHeight+'px">'+hours+'<div class="event-area">'+boxes+"</div></div></section>";
  }).join("");
  // 内容が変わったときだけ描き直し、スクロール位置を保つ。
  if(html!==timelineHTML){
    const top=box.scrollTop;timelineHTML=html;box.innerHTML=html;tabs.innerHTML=tabItems.join("");tabs.hidden=false;
    const line=document.createElement("div");line.id="nowLine";box.querySelector(".cal-grid").append(line);
    box.scrollTop=top;
  }
  const first=Number(box.querySelector(".cal-day").dataset.first);
  $("nowLine").style.top=((now-start)/HOUR-first)*hourHeight+"px";
  $("nowLine").dataset.time=clock(now);
  if(!timelineReady){timelineReady=true;showDay(0,false)}
  markDay();
}
function showDay(index,smooth=true){
  const box=$("timeline"),target=box.querySelectorAll(".cal-day")[index];if(!target)return;
  // 今日は現在時刻の少し上、ほかの日は最初の予定の少し上から見せる。
  const point=index===0?$("nowLine"):target.querySelector(".event-box"),header=target.querySelector("header").offsetHeight;
  const inside=point?Math.max(0,parseFloat(point.style.top)-hourHeight*.75):0;
  box.scrollTo({top:index===0||inside>hourHeight*4?target.offsetTop+inside:target.offsetTop,behavior:smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"instant"});
}
function markDay(){
  const box=$("timeline"),days=[...box.querySelectorAll(".cal-day")];if(!days.length)return;
  const atEnd=box.scrollTop+box.clientHeight>=box.scrollHeight-4;
  let current=0;days.forEach((d,i)=>{if(d.offsetTop<=box.scrollTop+60)current=i});
  if(atEnd)current=days.length-1;
  $("dayTabs").querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(i===current)));
}
function taskRows(list,all=false){if(!list.length)return '<p class="empty">'+(mode==="google"&&!refreshed.tasks?"接続後にタスクを表示します。":"対象のタスクはありません。")+"</p>";return list.map(t=>{const i=data.tasks.indexOf(t),n=estimate(t);return '<div class="item"><button class="tick" '+(t.completed?"data-reopen":"data-task")+'="'+i+'" aria-label="'+esc(t.title+(t.completed?"の完了を取り消す":"を完了"))+'" '+(writing||busy||mode==="google"&&!G.signedIn()?"disabled":"")+'><span>'+(t.completed?"✓":"")+'</span></button><span class="taskname">'+esc(t.title)+'</span><small>'+esc([all?t.due:t.due&&t.due<day()?"期限切れ":"",n?n+"分":""].filter(Boolean).join(" · "))+'</small>'+(t.completed?'':'<button class="task-focus smallbtn" data-task-focus="'+i+'" aria-label="'+esc(t.title+"に25分集中")+'">集中</button>')+(all?'<button class="task-focus smallbtn" data-edit-task="'+i+'" aria-label="'+esc(t.title+"を編集")+'">編集</button>':"")+'</div>'}).join("")}
function updateDial(event, departure, now) {
  const started = event && event.start <= now;
  const target = started ? event.end : departure ?? event?.start;
  const remaining = event ? Math.max(0, Math.ceil((target - now) / 60000)) : 0;
  $("dialLabel").textContent = !event ? "集中タイマー" : started ? "終了まで" : departure !== null ? "出発まで" : "開始まで";
  const far = remaining >= 1440;
  $("dialValue").textContent = event ? String(far ? Math.floor(remaining / 1440) : remaining) : "25:00";
  $("dialUnit").textContent = event ? (far ? "日" : "分") : "";
  $("orbit").dataset.minutes = String(event ? remaining : 25);
  document.querySelector(".day-ruler").style.setProperty("--now",((now-midnight(now))/DAY*100)+"%");
  $("orbit").dispatchEvent(new Event("countdownchange"));
}
let shownMonth="";
// 月曜始まりの月間カレンダー。shownMonthが空のときは今月を表示し、月が変われば自動で進む。
function renderMonth(now=Date.now()) {
  const box=$("monthDays"), today=day(now), month=shownMonth||today.slice(0,7);
  if(box.dataset.drawn===today+month)return;
  const [y,m]=month.split("-").map(Number), first=Date.UTC(y,m-1,1), lead=(new Date(first).getUTCDay()+6)%7;
  const total=Math.ceil((lead+new Date(Date.UTC(y,m,0)).getUTCDate())/7)*7;
  $("monthTitle").textContent=y+"年"+m+"月";
  $("monthToday").hidden=month===today.slice(0,7);
  box.replaceChildren(...["月","火","水","木","金","土","日"].map(name=>Object.assign(document.createElement("span"),{textContent:name})),...Array.from({length:total},(_,i)=>{
    const date=new Date(first+(i-lead)*DAY).toISOString().slice(0,10), cell=document.createElement("time"), number=document.createElement("b");
    cell.dateTime=date;number.textContent=String(Number(date.slice(-2)));cell.append(number);
    if(date.slice(0,7)!==month)cell.className="is-other";
    if(date===today){cell.setAttribute("aria-current","date");cell.setAttribute("aria-label","今日 "+Number(date.slice(5,7))+"月"+number.textContent+"日");}
    return cell;
  }));
  box.dataset.drawn=today+month;
}
function moveMonth(step){
  const [y,m]=(shownMonth||day().slice(0,7)).split("-").map(Number), next=new Date(Date.UTC(y,m-1+step,1)).toISOString().slice(0,7);
  shownMonth=next===day().slice(0,7)?"":next;renderMonth();
}
$("monthPrev").onclick=()=>moveMonth(-1);
$("monthNext").onclick=()=>moveMonth(1);
$("monthToday").onclick=()=>{shownMonth="";renderMonth();};
$("addFirstTask").onclick=()=>addTask();
function render(){const now=Date.now();$("clock").textContent=clock(now);$("date").textContent=new Date(now).toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"short",timeZone:"Asia/Tokyo"});$("source").textContent=mode==="local"?"この端末のタスク":"Google · "+(busy?"更新中":!G.signedIn()?(clientId?"要接続":"未接続"):Object.keys(errors).length?"一部未更新":refreshed.tasks?"最終更新 "+clock(refreshed.tasks):"接続中");$("connect").textContent=G.signedIn()?"連携設定":"Google連携";$("add").disabled=writing||busy;
 const e=nextEvent(data.events,now),trip=e?travel(e):null,depart=e&&trip!==null?e.start-(trip+15)*60000:null,minutes=e?Math.max(0,Math.floor(((depart??e.start)-now)/60000)):null,tip=e&&day(e.start)===day(now)?suggestion(data.tasks,minutes??0,now):null;
 const upcoming=nextEvent(data.events.filter(x=>x.start>now),now);
 const departure=upcoming && travel(upcoming)!==null ? upcoming.start-(travel(upcoming)+15)*60000 : null;
 const target=departure>now?departure:upcoming?.start;
 $("orbit").dataset.nextTarget=target&&target-now<DAY?target:"";
 $("orbit").dataset.nextLabel=departure>now?"次の出発まで":"次の予定まで";
 $("orbit").dataset.completed=mode!=="google"||refreshed.tasks?String(weekly(data.tasks,now).at(-1).n):"";
 document.dispatchEvent(new Event("deskschedule"));
 renderMonth(now);
 updateDial(e,depart,now);
 $("event").innerHTML=e?'<div class="event-name"><time>'+eventRow(e,now)+'</time><span class="event-title">'+esc(e.title)+'</span></div><div class="meta">'+esc(e.location||"場所の指定なし")+'</div><div class="event-foot"><span class="accent">'+(e.start<=now?"進行中":depart!==null?clock(depart)+" 出発"+(depart<=now?" · 出発時刻を過ぎました":""):"開始 "+clock(e.start))+'</span>'+safeLink(e.meet,"会議に参加")+(e.start>now?'<button class="smallbtn" data-travel="'+data.events.indexOf(e)+'">移動設定</button>':"")+'</div>'+(tip?'<div class="tip">今できること · '+esc(tip.title)+"（"+estimate(tip)+"分）</div>":""):'<p class="empty">'+(mode==="google"&&!refreshed.calendar?"Google連携後に予定を表示します。":mode==="local"?"Google連携で次の予定を表示できます。":"1週間以内に時間指定の予定はありません。")+"</p>";
 drawTasks(now);
 drawTimeline(now,e);

 if(modal==="タスク一覧")showTasks()
}
function showTasks(){const now=Date.now(),due=dueTasks(data.tasks,now),later=data.tasks.filter(t=>!t.completed&&t.due>day(now)),done=data.tasks.filter(t=>t.completed&&day(t.completed)===day(now));openModal("タスク一覧",[["今日・期限超過・期限なし",due],["今後",later],["本日完了",done]].map(([s,l])=>'<p class="task-group">'+s+" · "+l.length+'</p>'+taskRows(l,true)).join(""))}
async function sync(){if(mode!=="google")return;if(!G.signedIn()){settings();return}if(busy||writing)return;busy=true;const v=version;render();const start=midnight(Date.now());await Promise.all([["calendar",()=>G.readCalendar(start,start+7*DAY)],["tasks",G.readTasks]].map(async([key,fn])=>{try{const result=await fn();if(v!==version)return;if(key==="calendar")data.events=result;else Object.assign(data,result);refreshed[key]=Date.now();delete errors[key]}catch(err){if(v===version)errors[key]=(key==="calendar"?"予定":"タスク")+"："+err.message}}));if(v!==version)return;busy=false;stateMsg(Object.keys(errors).length?Object.values(errors).join(" / "):"同期済み · 1週間の予定 "+data.events.length+"件 ／ 未完了タスク "+data.tasks.filter(t=>!t.completed).length+"件");render()}
async function settings(){
  if(writing || $("dialog").open && modal==="Google連携")return;
  const configuredId=await siteConfig;
  if(document.documentElement.dataset.privacy==="on")return;
  if(!ownerSetup&&!configuredId&&!clientId){
    openModal("Google連携",'<p>Google連携は提供準備中です。この端末ではタスクの追加・完了と集中タイマーを使えます。</p><button id="useLocal" class="primaryaction">この端末で使う</button>');
    $("useLocal").onclick=()=>{changeMode("local");stateMsg("");closeModal()};return;
  }
  const params=new URLSearchParams(location.search);
  const validProject=id=>/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)||/^\d{6,20}$/.test(id);
  const suggested=params.get("project")||"";
  const project=validProject(suggested)?suggested:localStorage.getItem("desk-project")||"";
  const needsSetup=!clientId;
  const link=(path,label)=>'<a data-cloud="'+path+'" href="https://console.cloud.google.com/'+path+'" rel="noopener" target="_blank">'+label+' ↗</a>';
  openModal("Google連携",`
    <p class="setup-intro">普段使っているGoogleアカウントの予定を表示し、同じアカウントのタスクを追加・完了できます。</p>
    <details id="setup" ${needsSetup?"open":""}><summary>初回のGoogle Cloud設定</summary>
    <ol class="setup-steps">
    <li><b>プロジェクトを作成</b><p>仕事用アカウントで「DAYTONE」を作成するか、使用するプロジェクトを選びます。</p>${link("projectcreate","プロジェクトを作成")}<label class="field">プロジェクトID（任意）<input id="projectId" spellcheck="false" autocapitalize="none" placeholder="例：work-desk-123456"></label><small>入力すると、下の設定リンクに反映します。</small></li>
    <li><b>2つのAPIを有効にする</b><p>それぞれの画面で同じプロジェクトを選び、「有効にする」を押します。</p><div class="inline-links">${link("apis/library/calendar-json.googleapis.com","Calendar API")}${link("apis/library/tasks.googleapis.com","Tasks API")}</div></li>
    <li><b>Googleの同意画面を設定</b><p>アプリ名を「DAYTONE」にし、連絡先を登録。個人Gmailなら「外部」を選び、テストユーザーに使用するメールアドレスを追加します。組織内だけで使うWorkspaceなら「内部」も選べます。</p>
    <div class="inline-links">${link("auth/branding","アプリ情報")}${link("auth/audience","対象・テストユーザー")}${link("auth/scopes","データアクセス")}</div>
    <small>使用するスコープ</small><code>https://www.googleapis.com/auth/calendar.readonly</code><code>https://www.googleapis.com/auth/tasks</code></li>
    <li><b>ウェブ用のクライアントIDを作成</b><p>種類は「ウェブ アプリケーション」。下のURLを「承認済みのJavaScript生成元」に登録します。</p><code id="origin"></code><button id="copyOrigin" class="smallbtn">URLをコピー</button> ${link("auth/clients","クライアント作成")}</li>
    </ol></details>
    <label class="field">ウェブ用 OAuth クライアントID<input id="cid" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
    <button class="primaryaction" id="startGoogle">Googleアカウントを接続</button>
    <details><summary>端末に保存したタスク</summary><button class="secondary" id="local">この端末のタスクを開く</button></details>`);
  const dialogBody=$("body"), status=$("modalStatus"), projectInput=$("projectId"), button=$("startGoogle");
  const isCurrent=()=>modal==="Google連携"&&dialogBody.contains(button);
  $("origin").textContent=location.origin;
  $("copyOrigin").onclick=async()=>{
    try{await navigator.clipboard.writeText(location.origin);if(isCurrent())status.textContent="生成元URLをコピーしました。"}
    catch{if(isCurrent())status.textContent="表示されたURLを長押ししてコピーしてください。"}
  };
  projectInput.value=project;
  const updateLinks=()=>{
    const id=projectInput.value.trim(),valid=validProject(id);
    projectInput.setCustomValidity(id&&!valid?"Google CloudのプロジェクトIDを確認してください。":"");
    if(valid||!id)localStorage.setItem("desk-project",id);
    dialogBody.querySelectorAll("[data-cloud]").forEach(a=>{
      const url=new URL(a.dataset.cloud,"https://console.cloud.google.com/");
      if(valid&&a.dataset.cloud!=="projectcreate")url.searchParams.set("project",id);
      a.href=url.href;
    });
  };
  updateLinks();projectInput.oninput=updateLinks;
  $("cid").value=configuredId||clientId;
  if(!ownerSetup){$("setup").hidden=true;$("cid").closest("label").hidden=true}

  G.loadGoogle().then(()=>{googleReady=true}).catch(e=>{if(isCurrent())status.textContent=e.message});
  button.onclick=async()=>{
    const id=$("cid").value.trim();
    if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)){status.textContent="作成したクライアントIDを入力してください。";return}
    if(ownerSetup)localStorage.setItem("desk-client",id);clientId=id;
    if(!googleReady){
      try{await G.loadGoogle();googleReady=true;if(isCurrent())status.textContent="もう一度「Googleアカウントを接続」を押してください。"}
      catch(e){if(isCurrent())status.textContent=e.message}return;
    }
    button.disabled=true;status.textContent="Googleの許可画面で、カレンダーの参照とタスクの管理を許可してください。";
    $("local").disabled=true;$("close").disabled=true;
    const blockCancel=e=>e.preventDefault();$("dialog").addEventListener("cancel",blockCancel);
    try{
      await G.authorize(id);
      localStorage.setItem("desk-mode","google");mode="google";version++;data=empty();errors={};refreshed={};busy=false;
      closeModal();await sync();
    }catch(e){if(isCurrent())status.textContent=e.message}
    finally{button.disabled=false;if(isCurrent())$("local").disabled=false;$("close").disabled=false;$("dialog").removeEventListener("cancel",blockCancel)}
  };
  $("local").onclick=()=>{changeMode("local");stateMsg("");closeModal()};
}
// 「1/15 LP納品」「2027/1/15 LP納品」の形を読む。年がなければ、次に来るその日付にする。
function parseTask(line){
  const match=line.normalize("NFKC").match(/^(?:(\d{4})[-\/.年])?(\d{1,2})[\/月](\d{1,2})日?\s+\S/);
  if(!match)return {title:line.slice(0,300),due:""};
  const make=y=>y+"-"+match[2].padStart(2,"0")+"-"+match[3].padStart(2,"0"),real=d=>{const t=Date.parse(d+"T00:00:00Z");return !Number.isNaN(t)&&new Date(t).toISOString().slice(0,10)===d};
  const today=day(),year=Number(today.slice(0,4));
  let due=make(match[1]||year);
  if(!match[1]&&due<today)due=make(year+1);
  return real(due)?{title:line.replace(/^\S+\s+/,"").slice(0,300),due}:null;
}
async function addTasks(){
  if(writing||busy){modalMsg("タスクを読み込み中です。少し待ってからもう一度押してください。");return}
  if(mode==="google"&&!G.signedIn()){modalMsg("Googleの接続が切れています。入力した内容をコピーしてから、「Google連携」でつなぎ直してください。");return}
  const box=$("taskLines"),list=$("list").value,lines=box.value.split("\n").map(x=>x.trim()).filter(Boolean);
  if(!lines.length){modalMsg("追加するタスクを入力してください。");return}
  if(lines.length>50){modalMsg("一度に追加できるのは50件までです。");return}
  const rows=lines.map(line=>({line,task:parseTask(line)})),wrong=rows.filter(x=>!x.task);
  if(wrong.length){modalMsg("日付を確認してください："+wrong.map(x=>x.line).join("、"));return}
  const known=new Set(data.tasks.filter(t=>!t.completed&&t.list===list).map(t=>t.title+"\n"+t.due)),todo=[];
  for(const x of rows){const k=x.task.title+"\n"+x.task.due;if(!known.has(k)){known.add(k);todo.push(x)}}
  const same=rows.length-todo.length,controls=$("form").querySelectorAll("button,input,select,textarea");
  let added=0,problem="";
  writing=true;controls.forEach(x=>x.disabled=true);$("close").disabled=true;
  try{
    if(mode==="google"){
      // Googleは新しいものを先頭に入れるため、下の行から送って書いた順に並べる。
      for(const x of [...todo].reverse()){
        modalMsg("追加しています（"+(added+1)+"／"+todo.length+"件）");
        await G.insertTask(list,{title:x.task.title,...(x.task.due?{due:x.task.due+"T00:00:00.000Z"}:{})});
        x.done=true;added++;
      }
    }else if(todo.length){storeTasks([...data.tasks,...todo.map(x=>({id:crypto.randomUUID(),title:x.task.title,notes:"",due:x.task.due,list}))]);added=todo.length}
  }catch(e){problem=e.message}
  finally{writing=false;controls.forEach(x=>x.disabled=false);$("close").disabled=false}
  const text=added+"件のタスクを追加しました。"+(same?same+"件は登録済みでした。":"");
  if(problem){
    // 追加できなかった行だけを残し、つなぎ直したあとに続きから追加できるようにする。
    box.value=todo.filter(x=>!x.done).map(x=>x.line).join("\n");
    modalMsg(text+"残り"+(todo.length-added)+"件は追加できませんでした。"+problem);
    if(added&&G.signedIn())await sync();else render();
    return;
  }
  closeModal();
  if(mode==="google")await sync();else render();
  if(!Object.keys(errors).length)stateMsg(text);
}
function addTask(){if(mode==="google"&&(!G.signedIn()||!data.lists.length)){settings();return}openModal("タスク追加",'<form id="form"><label class="field">タスク名<input required maxlength="300" id="title" placeholder="例：パンフの修正確認"></label><label class="field">リスト<select id="list">'+data.lists.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.title)+'</option>').join("")+'</select></label><label class="field">期限<input type="date" id="due"></label><label class="field">見込み時間（分）<input id="duration" type="number" min="1" max="999" step="1" placeholder="15"></label><button class="primaryaction" type="submit">追加する</button><details id="taskBulk"><summary>まとめて追加</summary><label class="field">1行に1件ずつ入力<textarea id="taskLines" rows="6" autocomplete="off" placeholder="買い物&#10;1/15 LP納品"></textarea></label><p class="note">上の「リスト」に追加します。先頭に「1/15」のように日付を書くと期限になり、書かなければ期限なしになります。</p><button type="button" class="primaryaction" id="taskBulkAdd">まとめて追加する</button></details></form>');$("due").value=day();$("taskBulkAdd").onclick=addTasks;$("form").onsubmit=async ev=>{ev.preventDefault();if(writing)return;const title=$("title").value.trim(),due=$("due").value,minutes=$("duration").value,list=$("list").value;if(!title){modalMsg("タスク名を入力してください。");return}const notes=minutes?"目安："+minutes+"分":"";writing=true;const submit=ev.target.querySelector("button");submit.disabled=true;try{if(mode==="google")await G.insertTask(list,{title,notes,...(due?{due:due+"T00:00:00.000Z"}:{})});else{const updated=[...data.tasks,{id:crypto.randomUUID(),title,notes,due,list}];localStorage.setItem("desk-tasks",JSON.stringify(updated));data.tasks=updated}writing=false;closeModal();if(mode==="google")await sync();else render();if(!Object.keys(errors).length)stateMsg("タスクを追加しました。")}catch(e){modalMsg(e.message+" 反映状態を確認してから再度操作してください。")}finally{writing=false;submit.disabled=false}}}
async function complete(t){if(!t||writing||busy||t.completed)return;writing=true;render();try{if(mode==="google")await G.finishTask(t);else{const updated=data.tasks.map(x=>x===t?{...x,completed:new Date().toISOString()}:x);localStorage.setItem("desk-tasks",JSON.stringify(updated));data.tasks=updated}writing=false;if(mode==="google")await sync();else render();if(!Object.keys(errors).length)stateMsg("完了しました。",{id:t.id,list:t.list,mode})}catch(e){stateMsg(e.message);modalMsg(e.message)}finally{writing=false;render()}}
// タスクの修正：完了の取り消し・編集・削除。Google連携中はGoogle側にも反映する。
const findTask=ref=>data.tasks.find(x=>x.id===ref.id&&x.list===ref.list);
function storeTasks(updated){localStorage.setItem("desk-tasks",JSON.stringify(updated));data.tasks=updated}
async function changeTask(t,remote,local,message,close=false){
  if(!t||writing||busy)return;
  if(mode==="google"&&!G.signedIn()){settings();return}
  writing=true;if(!close)render();
  try{
    if(mode==="google")await remote();else storeTasks(local(data.tasks));
    writing=false;if(close)closeModal();
    if(mode==="google")await sync();else render();
    if(!Object.keys(errors).length)stateMsg(message);
  }catch(e){stateMsg(e.message);modalMsg(e.message+" 反映状態を確認してから再度操作してください。")}
  finally{writing=false;render()}
}
const reopen=t=>changeTask(t,()=>G.reopenTask(t),list=>list.map(x=>x===t?{...x,completed:null}:x),"完了を取り消しました。");
const minutesNote=/目安\s*[:：]?\s*(\d{1,3})\s*分/;
function editTask(t){
  if(!t||writing||busy)return;
  if(mode==="google"&&!G.signedIn()){settings();return}
  openModal("タスクを編集",'<form id="editForm"><label class="field">タスク名<input required maxlength="300" id="editTitle"></label><label class="field">期限<input type="date" id="editDue"></label><label class="field">見込み時間（分）<input id="editMinutes" type="number" min="1" max="999" step="1"></label><button class="primaryaction" type="submit">保存する</button><button class="secondary" type="button" id="deleteTask">削除</button></form>');
  const note=t.notes||"",before=note.match(minutesNote)?.[1]||"";
  $("editTitle").value=t.title;$("editDue").value=t.due||"";$("editMinutes").value=before;
  $("editForm").onsubmit=ev=>{
    ev.preventDefault();
    const title=$("editTitle").value.trim(),due=$("editDue").value,minutes=$("editMinutes").value;
    if(!title){modalMsg("タスク名を入力してください。");return}
    const label=minutes?"目安："+minutes+"分":"";
    const notes=minutes===before?note:before?note.replace(minutesNote,label).trim():[label,note].filter(Boolean).join("\n");
    const fields={};
    if(title!==t.title)fields.title=title;
    if(notes!==note)fields.notes=notes;
    if(due!==(t.due||""))fields.due=due?due+"T00:00:00.000Z":null;
    if(!Object.keys(fields).length){closeModal();return}
    changeTask(t,()=>G.editTask(t,fields),list=>list.map(x=>x===t?{...x,title,notes,due}:x),"タスクを修正しました。",true);
  };
  $("deleteTask").onclick=ev=>{
    if(!ev.target.dataset.armed){ev.target.dataset.armed="yes";ev.target.textContent="本当に削除する";modalMsg(mode==="google"?"Googleのタスクからも削除します。元には戻せません。":"削除すると元には戻せません。");return}
    changeTask(t,()=>G.removeTask(t),list=>list.filter(x=>x!==t),"タスクを削除しました。",true);
  };
}
$("undoTask").onclick=()=>{const ref=undoTarget;if(ref&&ref.mode===mode)reopen(findTask(ref))};
function docs(e=nextEvent(data.events,Date.now())){openModal("会議資料",e?'<h3>'+esc(e.title)+'</h3><p class="note">'+eventRow(e,Date.now())+"　"+esc(e.location)+'</p><div class="data-list">'+(e.attachments?.map(a=>'<p>'+safeLink(a.url,a.title)+'</p>').join("")||"この予定に添付資料はありません。")+'</div><div class="inline-links">'+safeLink(e.meet,"会議に参加")+safeLink(e.url,"Googleカレンダーで開く")+'</div>':'<p>資料を表示する予定がありません。</p>')}
function travelForm(e){if(!e)return;openModal("移動時間",'<p>'+esc(e.title)+'</p><p class="note">到着は予定の15分前として、出発時刻を計算します。地図の経路検索は行いません。</p><form id="tripForm"><label class="field">見込み移動時間（分）<input required id="trip" type="number" min="0" max="720" step="1"></label><button class="primaryaction">保存</button><button type="button" id="noTrip" class="secondary">移動なし</button></form>');$("trip").value=travel(e)??"";$("tripForm").onsubmit=ev=>{ev.preventDefault();localStorage.setItem(travelKey(e),String(Number($("trip").value)));closeModal();render()};$("noTrip").onclick=()=>{localStorage.setItem(travelKey(e),"off");closeModal();render()}}
document.addEventListener("click",ev=>{const focusButton=ev.target.closest("[data-task-focus]");if(focusButton){const task=data.tasks[Number(focusButton.dataset.taskFocus)];if(task){if($("dialog").open)closeModal();document.dispatchEvent(new CustomEvent("desktaskfocus",{detail:task.title}))}return}const back=ev.target.closest("[data-reopen]"),edit=ev.target.closest("[data-edit-task]");if(back){reopen(data.tasks[Number(back.dataset.reopen)]);return}if(edit){editTask(data.tasks[Number(edit.dataset.editTask)]);return}const tr=ev.target.closest("[data-travel]");if(tr)travelForm(data.events[Number(tr.dataset.travel)]);const t=ev.target.closest("[data-task]"),e=ev.target.closest("[data-event]");if(t)complete(data.tasks[Number(t.dataset.task)]);if(e)docs(data.events[Number(e.dataset.event)])});
$("connect").onclick=settings;$("dayTabs").onclick=e=>{const b=e.target.closest("[data-day]");if(b)showDay(Number(b.dataset.day))};$("timeline").addEventListener("scroll",markDay,{passive:true});$("allTasks").onclick=showTasks;$("add").onclick=addTask;$("docs").onclick=()=>docs();$("voice").onclick=()=>{openModal("ボイスメモ","");memoPanel($("body"),$("modalStatus")).catch(()=>modalMsg("この端末の録音データを読み込めませんでした。"))};
function tick(){if(day()!==displayDay){displayDay=day();if(G.signedIn())sync()}render()}
render();if(new URLSearchParams(location.search).get("setup")==="google")settings();setInterval(()=>{if(!document.hidden)tick()},30000);setInterval(()=>{if(!document.hidden&&G.signedIn())sync();},300000);document.addEventListener("visibilitychange",()=>{if(!document.hidden){tick();if(G.signedIn()&&Date.now()-(refreshed.tasks||0)>60000)sync()}})

