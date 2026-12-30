// 公開したファイルを取り直して開き直す。ホーム画面のアプリには再読み込みボタンがないため。
export const version = "2026.12.30-11";
const $ = id => document.getElementById(id);
$("appVersion").textContent = "バージョン " + version;
$("updateApp").onclick = async () => {
  const button = $("updateApp"), status = $("updateStatus");
  button.disabled = true; status.textContent = "最新版を確認しています。";
  try {
    const base = new URL("./", location.href).href;
    const files = performance.getEntriesByType("resource").map(entry => entry.name.split(/[?#]/)[0]).filter(url => url.startsWith(base));
    const page = location.href.split("#")[0];
    const results = await Promise.all([...new Set([page, ...files])].map(url => fetch(url, {cache:"reload"})));
    if (results.some(response => !response.ok)) throw Error();
    location.reload();
  } catch {
    button.disabled = false; status.textContent = "更新できませんでした。通信を確認して、もう一度押してください。";
  }
};
