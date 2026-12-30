// 全部の端末で最初に使う天気の地域。空なら画面で選ぶ。
// 番号は weather-areas.mjs の6けた（例：福岡地方なら "400010"）。
// 画面の「外観」→「天気の地域」で選ぶと、その端末ではそちらを優先する。
export const defaultWeatherArea = "";

// タイムラインで「空き」を数える時間帯（何時から何時まで）。
export const dayHours = [8, 22];
