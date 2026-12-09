/**
 * 馬場FLAT 明太フランス予約システム
 * ------------------------------------------------
 * スクリプトプロパティに以下を設定してください（プロジェクトの設定 → スクリプトプロパティ）
 *  CHANNEL_ACCESS_TOKEN : LINE Developersで発行したChannel access token
 *  CHANNEL_SECRET       : LINE Developersで確認したChannel secret
 *  STAFF_PIN            : 店舗のiPad（受け渡し画面）用の暗証番号（6桁の数字などを自分で決めて設定）
 */

const SS = SpreadsheetApp.getActiveSpreadsheet();
const SHEET_SHIFT = SS.getSheetByName('便設定');
const SHEET_STOCK = SS.getSheetByName('在庫');
const SHEET_RESERVE = SS.getSheetByName('予約');

const PROPS = PropertiesService.getScriptProperties();
const CHANNEL_ACCESS_TOKEN = PROPS.getProperty('CHANNEL_ACCESS_TOKEN');
const CHANNEL_SECRET = PROPS.getProperty('CHANNEL_SECRET');

// 1人（LINEアカウントまたは電話番号）が、同じ受け取り日に予約できる合計本数（全便の合計）
const MAX_PER_PERSON_PER_DAY = 3;
// 明太フランス1個の値段（税込・円）
const PRICE_PER_ITEM = 410;
// 電話でスタッフがキャンセルしたとき、お客さんのLINEにお知らせを送るか（true：送る／false：送らない）
const NOTIFY_ON_STAFF_CANCEL = true;
// 来月分の予約を受け付け始める日と時刻（毎月この日のこの時刻から）。
// 例：11/1〜11/14は11月分だけ、11/15 8:30から12月分も予約できる（1月分はまだ）。
const BOOKING_OPEN_DAY = 15;
const BOOKING_OPEN_TIME = '8:30';

// 「来店予定時刻」のルール
const PICKUP_STEP_MIN = 30;          // 選択肢の刻み（分）
const PICKUP_LAST_TIME = '17:00';    // 選べる最も遅い時刻（どの便でも）。最終受け取り時間と同じ
const NO_PICKUP_DEADLINE = '17:00';  // 最終受け取り時間（時間指定の有無にかかわらず、すべて17:00）
const PICKUP_EARLY_LIMIT = '17:00';  // （17:00に統一したため、実質使いません）
const PICKUP_LATE_DEADLINE = '17:00'; // （17:00に統一したため、実質使いません）
const AUTO_CANCEL_GRACE_MIN = 15;  // 表示は17:00まで。自動キャンセルは内部的に、この分数だけ待ってから実行（17:15）

/* =========================================================
 * doGet：LIFF側からのGETリクエスト用（CORS回避のため）
 * =======================================================*/

// 混み合いで処理が間に合わなかったとき（順番待ちの時間切れ、Googleの利用制限など）
const BUSY_MESSAGE_EN = 'It is very busy right now. Please wait a moment and try again. (Your reservation has NOT been completed.)';
const BUSY_MESSAGE = '現在、混み合っています。恐れ入りますが、少し時間をおいてから、もう一度お試しください。（ご予約は完了していません）';

// いま処理しているリクエストの言語（'ja' か 'en'）。画面から lang=en が送られてきたときだけ英語
let REQ_LANG_ = 'ja';

function isBusyError_(err) {
  const m = String(err && err.message || err);
  return /lock|too many|rate limit|quota|exceeded|timed out|timeout|service invoked/i.test(m);
}

function friendlyErrorMessage_(err) {
  if (isBusyError_(err)) return REQ_LANG_ === 'en' ? BUSY_MESSAGE_EN : BUSY_MESSAGE;
  return err && err.message ? err.message : String(err);
}

function doGet(e) {
  REQ_LANG_ = e.parameter.lang === 'en' ? 'en' : 'ja';
  const action = e.parameter.action;
  let result;
  try {
    switch (action) {
      case 'getAvailability':
        result = getAvailability(e.parameter.date, e.parameter.userId);
        break;
      case 'getCalendar':
        result = getCalendar(e.parameter.userId);
        break;
      case 'reserve':
        result = createReservation({
          userId: e.parameter.userId,
          name: e.parameter.name,
          phone: e.parameter.phone,
          reusePhone: e.parameter.reusePhone === '1',
          date: e.parameter.date,
          shift: e.parameter.shift,
          quantity: Number(e.parameter.quantity),
          pickupTime: e.parameter.pickupTime
        });
        break;
      case 'changePickup':
        result = changePickup(e.parameter.userId, e.parameter.reservationId, e.parameter.pickupTime);
        break;
      case 'staffList':
        result = staffList(e.parameter.pin, e.parameter.date);
        break;
      case 'staffListRange':
        result = staffListRange(e.parameter.pin, e.parameter.from, e.parameter.days);
        break;
      case 'staffHandover':
        result = staffHandover(e.parameter.pin, e.parameter.reservationId, e.parameter.undo === '1');
        break;
      case 'staffCancel':
        result = staffCancel(e.parameter.pin, e.parameter.reservationId);
        break;
      case 'staffHolidayMonth':
        result = staffHolidayMonth(e.parameter.pin, e.parameter.month);
        break;
      case 'staffSetHoliday':
        result = staffSetHoliday(e.parameter.pin, e.parameter.date, e.parameter.closed === '1');
        break;
      case 'staffRestore':
        result = staffRestore(e.parameter.pin, e.parameter.reservationId);
        break;
      case 'staffHoldAdd':
        result = staffHoldAdd(e.parameter.pin, e.parameter.date, e.parameter.name, e.parameter.note, e.parameter.pickup, e.parameter.phone);
        break;
      case 'staffHoldEdit':
        result = staffHoldEdit(e.parameter.pin, e.parameter.holdId, e.parameter.name, e.parameter.note, e.parameter.pickup, e.parameter.phone);
        break;
      case 'staffHoldHandover':
        result = staffHoldHandover(e.parameter.pin, e.parameter.holdId, e.parameter.undo === '1');
        break;
      case 'staffHoldDelete':
        result = staffHoldDelete(e.parameter.pin, e.parameter.holdId);
        break;
      case 'staffNote':
        result = staffNote(e.parameter.pin, e.parameter.reservationId, e.parameter.note);
        break;
      case 'cancel':
        result = cancelReservation(e.parameter.userId, e.parameter.reservationId);
        break;
      case 'myReservations':
        result = getMyReservations(e.parameter.userId);
        break;
      default:
        result = { success: false, error: 'unknown action' };
    }
  } catch (err) {
    result = { success: false, error: friendlyErrorMessage_(err), busy: isBusyError_(err) };
  }
  if (REQ_LANG_ === 'en' && result && result.error) result.error = translateErrorEn_(result.error);

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================
 * doPost：Webhook（LINE）とLIFFからのPOSTリクエスト用
 * =======================================================*/

function doPost(e) {
  const body = JSON.parse(e.postData.contents);

  // LINEのWebhook（友だち追加イベントなど）かどうかを判定
  if (body.events) {
    handleLineWebhook(body.events);
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // LIFFアプリからのAPIリクエスト
  REQ_LANG_ = body.lang === 'en' ? 'en' : 'ja';
  const action = body.action;
  let result;
  try {
    switch (action) {
      case 'getAvailability':
        result = getAvailability(body.date, body.userId);
        break;
      case 'getCalendar':
        result = getCalendar(body.userId);
        break;
      case 'reserve':
        result = createReservation(body);
        break;
      case 'changePickup':
        result = changePickup(body.userId, body.reservationId, body.pickupTime);
        break;
      case 'cancel':
        result = cancelReservation(body.userId, body.reservationId);
        break;
      case 'myReservations':
        result = getMyReservations(body.userId);
        break;
      default:
        result = { success: false, error: 'unknown action' };
    }
  } catch (err) {
    result = { success: false, error: friendlyErrorMessage_(err), busy: isBusyError_(err) };
  }
  if (REQ_LANG_ === 'en' && result && result.error) result.error = translateErrorEn_(result.error);

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================
 * LINE Webhook（友だち追加時のあいさつなど）
 * =======================================================*/

function handleLineWebhook(events) {
  events.forEach(function (event) {
    if (event.type === 'follow') {
      const userId = event.source.userId;
      pushLineMessage(userId,
        '友だち追加ありがとうございます！\n' +
        '明太フランスのご予約は下のメニューからLIFFの予約フォームを開いてお進めください。\n\n' +
        'Thank you for adding us as a friend!\n' +
        'To reserve Mentai France, please open the reservation form from the menu below. (The form can be switched to English.)'
      );
    }
  });
}

/* =========================================================
 * 便設定の読み込み
 * =======================================================*/

function getShiftSettings() {
  const values = SHEET_SHIFT.getDataRange().getValues();
  const header = values[0];
  const rows = values.slice(1);
  return rows.map(function (row) {
    const obj = {};
    header.forEach(function (h, i) { obj[h] = row[i]; });
    return obj;
    // { 便名, 上限本数, 開始時刻, 予約締切（発売時刻の何分前） }
  });
}

/* =========================================================
 * 在庫関連
 * =======================================================*/

// 指定日の在庫行を取得。なければ作成して返す
function getOrCreateStockRow(dateStr) {
  const data = SHEET_STOCK.getDataRange().getValues();
  const header = data[0];
  for (let i = 1; i < data.length; i++) {
    const cellDate = formatDate(data[i][0]);
    if (cellDate === dateStr) {
      return { rowIndex: i + 1, header: header, row: data[i] };
    }
  }
  // 新規作成：便設定の上限本数で初期化
  const shifts = getShiftSettings();
  const newRow = [dateStr];
  shifts.forEach(function (s) {
    newRow.push(s['上限本数']); // 残数
    newRow.push(s['上限本数']); // 上限
  });
  SHEET_STOCK.appendRow(newRow);
  const lastRow = SHEET_STOCK.getLastRow();
  return { rowIndex: lastRow, header: header, row: newRow };
}

function getAvailability(dateStr, userId) {
  const stock = getOrCreateStockRow(dateStr);
  const shifts = getShiftSettings();
  const now = new Date();
  const holiday = isHolidayDate(dateStr);

  const result = shifts.map(function (s, idx) {
    const remainCol = 1 + idx * 2; // B,D,F...
    const remaining = stock.row[remainCol];
    const closed = isPastDeadline(now, dateStr, s) || holiday;
    return {
      name: s['便名'],
      startTime: formatTime(s['開始時刻']),
      remaining: remaining,
      limit: s['上限本数'],
      closed: closed || remaining <= 0,
      pickupOptions: getPickupOptions(formatTime(s['開始時刻']))
    };
  });

  // この人が、この日にすでに予約している本数（全便の合計）
  const myCount = userId ? getReservedCount(dateStr, userId, '') : 0;

  return {
    success: true,
    date: dateStr,
    holiday: holiday,
    shifts: result,
    myCount: myCount,
    maxPerPerson: MAX_PER_PERSON_PER_DAY,
    price: PRICE_PER_ITEM,
    rules: {
      noPickupDeadline: NO_PICKUP_DEADLINE,
      lastPickup: PICKUP_LAST_TIME,
      earlyLimit: PICKUP_EARLY_LIMIT,
      lateDeadline: PICKUP_LATE_DEADLINE
    }
  };
}

// 締切を過ぎているか判定（日本時間で計算）
function isPastDeadline(now, dateStr, shiftSetting) {
  const timeStr = formatTime(shiftSetting['開始時刻']); // "9:30"のような文字列に整形
  const parts = timeStr.split(':');
  const hh = ('0' + Number(parts[0])).slice(-2);
  const mm = ('0' + Number(parts[1])).slice(-2);
  const shiftDateTime = new Date(dateStr + 'T' + hh + ':' + mm + ':00+09:00');

  const deadlineMinutes = Number(shiftSetting['予約締切（発売時刻の何分前）']);
  const deadline = new Date(shiftDateTime.getTime() - deadlineMinutes * 60000);

  return now > deadline;
}

// "12:30" → 750（分）
function timeToMin(str) {
  const p = String(str).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

// 750 → "12:30"
function minToTime(m) {
  return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2);
}

// 便の開始時刻から PICKUP_LAST_TIME まで、PICKUP_STEP_MIN 分刻みの「来店予定時刻」の選択肢
function getPickupOptions(startTimeStr) {
  const start = timeToMin(startTimeStr);
  const last = timeToMin(PICKUP_LAST_TIME);
  const out = [];
  for (let m = start; m <= last; m += PICKUP_STEP_MIN) out.push(minToTime(m));
  if (out.length === 0 || timeToMin(out[out.length - 1]) < last) out.push(PICKUP_LAST_TIME);
  return out;
}

// 受け取り期限（分）。この時刻を過ぎると自動でキャンセルになる
//  ・時間の指定の有無にかかわらず、すべて17:00
function getExpiryMinutes(pickup) {
  return timeToMin(NO_PICKUP_DEADLINE);
}

// 日本時間の「いま」が、0時から何分か
function nowMinutesJst(now) {
  return timeToMin(Utilities.formatDate(now, 'Asia/Tokyo', 'H:mm'));
}

// お客さんへの案内文（受け取り期限）
function expiryNotice(pickup, lang) {
  if (lang === 'en') {
    return 'Pickup deadline: by ' + minToTime(getExpiryMinutes(pickup)) + '\n' +
      '(After the deadline, your reservation is automatically cancelled and the item is sold in store.)';
  }
  return '受け取り期限：' + minToTime(getExpiryMinutes(pickup)) + 'まで\n' +
    '（期限を過ぎると自動でキャンセルとなり、商品は店頭で販売いたします）';
}

// 英語のメッセージ用：日付・便の名前
function dateEn_(dateStr) {
  const p = String(dateStr).split('-');
  const m = Number(p[1]), d = Number(p[2]);
  const w = new Date(Date.UTC(Number(p[0]), m - 1, d)).getUTCDay();
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] + ' ' + d + ' (' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w] + ')';
}
function shiftEn_(name) {
  const m = /^(\d+)便$/.exec(String(name));
  return m ? 'Batch ' + m[1] : String(name);
}

// 予約シートの行から、そのお客さんの言語（'ja' か 'en'）を読む。列が無い・空なら 'ja'
function rowLang_(header, row) {
  const c = header.indexOf('言語');
  return c >= 0 && String(row[c]) === 'en' ? 'en' : 'ja';
}

// 予約シートの列番号（1始まり）を返す。見出しが無ければ、末尾に追加する
function getOrAddReserveColumn(headerName) {
  const lastCol = SHEET_RESERVE.getLastColumn();
  const header = SHEET_RESERVE.getRange(1, 1, 1, lastCol).getValues()[0];
  const idx = header.indexOf(headerName);
  if (idx >= 0) return idx + 1;
  SHEET_RESERVE.getRange(1, lastCol + 1).setValue(headerName);
  return lastCol + 1;
}

/* =========================================================
 * カレンダー（予約できる日／できない日）
 * =======================================================*/

// 今日の時点で、予約できる最後の日（yyyy-MM-dd）を返す
//   毎月1〜14日：今月末まで ／ 毎月15日〜：来月末まで
//   nowMin：日本時間の「いま」が0時から何分か（省略すると、開始時刻を過ぎているものとして扱う）
function getLastBookableDate(todayStr, nowMin) {
  const y = Number(todayStr.slice(0, 4));
  const m = Number(todayStr.slice(5, 7));          // 1〜12
  const d = Number(todayStr.slice(8, 10));
  const opened = d > BOOKING_OPEN_DAY ||
    (d === BOOKING_OPEN_DAY && (nowMin === undefined || nowMin >= timeToMin(BOOKING_OPEN_TIME)));
  const monthsAhead = opened ? 1 : 0;
  // 対象月の末日 = 翌月の0日
  const endDay = new Date(Date.UTC(y, m - 1 + monthsAhead + 1, 0));
  return Utilities.formatDate(endDay, 'UTC', 'yyyy-MM-dd');
}

// 「◯月分のご予約は、◯月15日 8:30から受け付けます」の文面（カレンダーの下に表示する）
function bookingOpenNotice(lastDateStr) {
  const y = Number(lastDateStr.slice(0, 4));
  const m = Number(lastDateStr.slice(5, 7));
  const next = new Date(Date.UTC(y, m, 1));        // 予約できる最後の月の、翌月
  if (REQ_LANG_ === 'en') {
    const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return 'Reservations for ' + names[next.getUTCMonth()] + ' open on ' + names[m - 1] + ' ' + BOOKING_OPEN_DAY + ' at ' + BOOKING_OPEN_TIME + ' AM.';
  }
  return (next.getUTCMonth() + 1) + '月分のご予約は、' + m + '月' + BOOKING_OPEN_DAY + '日の' + BOOKING_OPEN_TIME + 'から受け付けます。';
}

// 予約画面が、日本語・英語どちらでも文を組み立てられるように、数字だけも返す
function bookingOpenParts(lastDateStr) {
  const y = Number(lastDateStr.slice(0, 4));
  const m = Number(lastDateStr.slice(5, 7));
  const next = new Date(Date.UTC(y, m, 1));
  return { nextMonth: next.getUTCMonth() + 1, openMonth: m, openDay: BOOKING_OPEN_DAY, openTime: BOOKING_OPEN_TIME };
}

// 予約できる最後の日までの、各日について、予約できるかどうかを返す
// このLINEアカウントの、いちばん新しい予約から お名前（カタカナ）と電話番号 を探す
// rdata: 予約シートの全データ（ヘッダー行つき）。見つからなければ null
function findLastProfile_(rdata, userId) {
  if (!userId || !rdata || rdata.length < 2) return null;
  const h = rdata[0];
  const uCol = h.indexOf('LINE_userId');
  const nCol = h.indexOf('お名前');
  const pCol = h.indexOf('電話番号');
  if (uCol < 0 || pCol < 0) return null;
  for (let i = rdata.length - 1; i >= 1; i--) {
    if (rdata[i][uCol] !== userId) continue;
    const phone = normalizePhoneFromSheet(rdata[i][pCol]);
    if (!phone || !isValidPhone(phone, 'en')) continue;     // 海外の番号（+から始まる）も、前回の番号として使える
    return { name: nCol >= 0 ? toKatakanaName_(rdata[i][nCol], 'en') : '', phone: phone };
  }
  return null;
}

// 電話番号を一部伏せる（例：090-••••-9096）
function maskPhone_(phone) {
  const d = String(phone || '');
  return d.length < 8 ? '' : d.slice(0, 3) + '-••••-' + d.slice(-4);
}

function getCalendar(userId) {
  const now = new Date();
  const shifts = getShiftSettings();

  // 在庫を一括で読む（日付 → 行）
  const stockData = SHEET_STOCK.getDataRange().getValues();
  const stockMap = {};
  for (let i = 1; i < stockData.length; i++) {
    stockMap[formatDate(stockData[i][0])] = stockData[i];
  }

  // この人の日別予約本数を一括で集計
  const myCounts = {};
  let profile = null;
  if (userId) {
    const rdata = SHEET_RESERVE.getDataRange().getValues();
    const lp = findLastProfile_(rdata, userId);
    if (lp) profile = { name: lp.name, phoneMasked: maskPhone_(lp.phone) };
    const h = rdata[0];
    const uCol = h.indexOf('LINE_userId');
    const dCol = h.indexOf('受け取り日');
    const qCol = h.indexOf('個数');
    const sCol = h.indexOf('ステータス');
    for (let i = 1; i < rdata.length; i++) {
      if (rdata[i][sCol] === '予約済' && rdata[i][uCol] === userId) {
        const d = formatDate(rdata[i][dCol]);
        myCounts[d] = (myCounts[d] || 0) + Number(rdata[i][qCol]);
      }
    }
  }

  const todayStr = formatDate(now);
  const todayMs = new Date(todayStr + 'T00:00:00+09:00').getTime();
  const days = [];
  const lastBookable = getLastBookableDate(todayStr, nowMinutesJst(now));
  let lastDate = todayStr;
  const holCfg = getHolidayConfig();

  for (let n = 0; n <= 400; n++) {
    const dateStr = Utilities.formatDate(new Date(todayMs + n * 86400000), 'Asia/Tokyo', 'yyyy-MM-dd');
    if (dateStr > lastBookable) break;
    lastDate = dateStr;
    const row = stockMap[dateStr];

    let anyOpen = false;
    let anyStockLeft = false;
    shifts.forEach(function (s, idx) {
      const remaining = row ? Number(row[1 + idx * 2]) : Number(s['上限本数']);
      const closed = isPastDeadline(now, dateStr, s);
      if (remaining > 0 && !closed) anyOpen = true;
      if (remaining > 0) anyStockLeft = true;
    });

    let reason = '';
    if (isHolidayDate(dateStr, holCfg)) {
      reason = 'holiday';                          // 定休日・臨時休業日
    } else if (!anyOpen) {
      reason = anyStockLeft ? 'closed' : 'full';   // closed：受付終了、full：満席（完売）
    } else if ((myCounts[dateStr] || 0) >= MAX_PER_PERSON_PER_DAY) {
      reason = 'limit';                            // この人は上限に達している
    }
    days.push({ date: dateStr, ok: reason === '', reason: reason });
  }

  return {
    success: true,
    today: todayStr,
    lastDate: lastDate,
    openNotice: bookingOpenNotice(lastDate),
    openNoticeParts: bookingOpenParts(lastDate),
    maxPerPerson: MAX_PER_PERSON_PER_DAY,
    profile: profile,   // 前回のお名前と、伏せた電話番号（なければ null）
    days: days
  };
}

// 指定日に、この人（LINEアカウントまたは電話番号が同じ）がすでに予約している本数の合計
function getReservedCount(dateStr, userId, normalizedPhone) {
  const data = SHEET_RESERVE.getDataRange().getValues();
  const header = data[0];
  const uCol = header.indexOf('LINE_userId');
  const pCol = header.indexOf('電話番号');
  const dCol = header.indexOf('受け取り日');
  const qCol = header.indexOf('個数');
  const sCol = header.indexOf('ステータス');

  let total = 0;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row[sCol] !== '予約済') continue;
    if (formatDate(row[dCol]) !== dateStr) continue;
    const sameUser = userId && row[uCol] === userId;
    const samePhone = normalizedPhone && normalizePhoneFromSheet(row[pCol]) === normalizedPhone;
    if (sameUser || samePhone) total += Number(row[qCol]);
  }
  return total;
}

/* =========================================================
 * 予約作成
 * =======================================================*/

// お名前をカタカナに整える。ひらがなはカタカナに変換、カタカナ・長音・中点・空白のみ許可。
// カタカナにできない文字（漢字・英字など）が含まれる場合は '' を返す
function toKatakanaName_(raw, lang) {
  const t = String(raw || '').replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); })
    .replace(/\s+/g, ' ').trim();
  if (!t || t.length > 40) return '';
  if (/^[ァ-ヶー・ヽヾ ]+$/.test(t)) return t;
  // English表示のときだけ、英字（A-Z、スペース、ピリオド、アポストロフィ、ハイフン）も可
  if (lang === 'en' && /^[A-Za-z][A-Za-z .'\-]*$/.test(t)) return t;
  return '';
}

function createReservation(data) {
  const { userId, date, shift } = data;
  let phone = data.phone;
  const name = String(data.name || '');
  // 「前回の電話番号をそのまま使う」：サーバーに残っている、このLINEアカウントの前回の番号を使う
  if (data.reusePhone && !phone) {
    const lp = findLastProfile_(SHEET_RESERVE.getDataRange().getValues(), userId);
    if (!lp) return { success: false, error: '前回の電話番号が見つかりません。電話番号を入力してください。' };
    phone = lp.phone;
  }
  const quantity = Number(data.quantity);

  if (!userId || !name || !phone || !date || !shift || !quantity) {
    return { success: false, error: '入力項目が不足しています' };
  }
  // 海外の番号（+から始まる）は、英語の画面から、または前回の番号をそのまま使うときだけ受け付ける
  if (!isValidPhone(phone, (data.reusePhone || REQ_LANG_ === 'en') ? 'en' : 'ja')) {
    return { success: false, error: '電話番号が正しくありません。ハイフンなしの数字（携帯は11桁、固定電話は10桁）で入力してください。' };
  }
  const lang = REQ_LANG_;
  const kana = toKatakanaName_(name, lang);
  if (!kana) {
    return { success: false, error: 'お名前はカタカナで入力してください（例：ヤマダ タロウ）' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return { success: false, error: '受け取り日が正しくありません' };
  }
  if (Math.floor(quantity) !== quantity || quantity < 1 || quantity > MAX_PER_PERSON_PER_DAY) {
    return { success: false, error: '1回のご予約は1〜' + MAX_PER_PERSON_PER_DAY + '個までです' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000); // 同時アクセス対策

  try {
    const shifts = getShiftSettings();
    const shiftSetting = shifts.find(function (s) { return s['便名'] === shift; });
    if (!shiftSetting) {
      return { success: false, error: '便が見つかりません' };
    }

    // 来店予定時刻（任意）：決められた選択肢の中からのみ受け付ける
    const pickup = data.pickupTime ? String(data.pickupTime) : '';
    if (pickup && getPickupOptions(formatTime(shiftSetting['開始時刻'])).indexOf(pickup) < 0) {
      return { success: false, error: '来店予定時刻が正しくありません' };
    }

    const now = new Date();
    const todayStr = formatDate(now);
    const maxDateStr = getLastBookableDate(todayStr, nowMinutesJst(now));
    if (date < todayStr) {
      return { success: false, error: 'この日は予約を受け付けていません' };
    }
    if (date > maxDateStr) {
      return { success: false, error: 'この日はまだ予約できません。' + bookingOpenNotice(maxDateStr) };
    }
    if (isHolidayDate(date)) {
      return { success: false, error: 'この日は休業日のため、ご予約できません。' };
    }
    if (isPastDeadline(now, date, shiftSetting)) {
      return { success: false, error: 'この便の予約受付は締め切りました' };
    }

    // 1人（LINEアカウントまたは電話番号が同じ）につき、同じ日は全便合計で3本まで
    const normalizedPhone = normalizePhone(phone);
    const already = getReservedCount(date, userId, normalizedPhone);
    if (already + quantity > MAX_PER_PERSON_PER_DAY) {
      if (already >= MAX_PER_PERSON_PER_DAY) {
        return { success: false, error: 'この日は1人様' + MAX_PER_PERSON_PER_DAY + '本までです。すでに' + already + '本ご予約済みのため、これ以上ご予約いただけません。' };
      }
      return { success: false, error: 'この日は1人様' + MAX_PER_PERSON_PER_DAY + '本までです。すでに' + already + '本ご予約済みのため、あと' + (MAX_PER_PERSON_PER_DAY - already) + '本までご予約いただけます。' };
    }

    const stock = getOrCreateStockRow(date);
    const shiftIndex = shifts.indexOf(shiftSetting);
    const remainCol = 1 + shiftIndex * 2; // 0-indexed列（B,D,F）
    const currentRemain = stock.row[remainCol];

    if (currentRemain < quantity) {
      return { success: false, error: `申し訳ございません、${shift}は残り${currentRemain}個です` };
    }

    // 在庫を減らす
    SHEET_STOCK.getRange(stock.rowIndex, remainCol + 1).setValue(currentRemain - quantity);

    // 予約シートに記録
    // 予約番号：日時＋乱数（同じ番号が既にあれば、別の乱数で作り直す）
    const existingIds = SHEET_RESERVE.getDataRange().getValues().map(function (r) { return r[0]; });
    let reservationId;
    do {
      reservationId = 'R' + Utilities.formatDate(now, 'Asia/Tokyo', 'yyyyMMddHHmmss') + ('00' + Math.floor(Math.random() * 1000)).slice(-3);
    } while (existingIds.indexOf(reservationId) >= 0);

    SHEET_RESERVE.appendRow([
      reservationId,
      userId,
      kana,
      '',
      shift,
      quantity,
      date,
      Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss'),
      '予約済'
    ]);
    // 電話番号は先頭の0が消えないよう、文字列として保存
    const lastRow = SHEET_RESERVE.getLastRow();
    SHEET_RESERVE.getRange(lastRow, 4).setNumberFormat('@').setValue(normalizedPhone);
    // 来店予定時刻も文字列として保存（列が無ければ自動で追加）
    const pickupCol = getOrAddReserveColumn('来店予定時刻');
    SHEET_RESERVE.getRange(lastRow, pickupCol).setNumberFormat('@').setValue(pickup);
    // お客さんの言語（'ja' か 'en'）。あとで自動キャンセルなどの連絡を同じ言語で送るために残す
    const langCol = getOrAddReserveColumn('言語');
    SHEET_RESERVE.getRange(lastRow, langCol).setValue(lang);

    // 確認メッセージ送信
    if (lang === 'en') {
      pushLineMessage(userId,
        '[Reservation confirmed]\n' +
        `Pickup date: ${dateEn_(date)}\n` +
        `Batch: ${shiftEn_(shift)} (from ${formatTime(shiftSetting['開始時刻'])})\n` +
        `Quantity: ${quantity}\n` +
        `Amount: ¥${yen(PRICE_PER_ITEM)} × ${quantity} = ¥${yen(PRICE_PER_ITEM * quantity)} (tax incl.)\n` +
        '(Please pay in store when you pick up.)\n' +
        (pickup ? `Arrival: around ${pickup}\n` : '') +
        expiryNotice(pickup, 'en') + '\n' +
        `Reservation no.: ${reservationId}\n\n` +
        'To cancel or change your arrival time, please use "My reservations" in the menu.'
      );
    } else
    pushLineMessage(userId,
      '【ご予約を承りました】\n' +
      `受け取り日：${date}\n` +
      `便：${shift}（${formatTime(shiftSetting['開始時刻'])}〜）\n` +
      `個数：${quantity}個\n` +
      `金額：${yen(PRICE_PER_ITEM)}円 × ${quantity}個 ＝ ${yen(PRICE_PER_ITEM * quantity)}円（税込）\n` +
      '（お支払いは、お受け取りの際に店頭でお願いします）\n' +
      (pickup ? `来店予定：${pickup}ごろ\n` : '') +
      expiryNotice(pickup) + '\n' +
      `予約番号：${reservationId}\n\n` +
      'キャンセルや来店予定時刻の変更は、メニューの「予約確認」からお願いします。'
    );

    safeRefreshDailyView();
    return { success: true, reservationId: reservationId };

  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * キャンセル
 * =======================================================*/

function cancelReservation(userId, reservationId) {
  const data = SHEET_RESERVE.getDataRange().getValues();
  const header = data[0];
  const idCol = header.indexOf('予約ID');
  const userCol = header.indexOf('LINE_userId');
  const dateCol = header.indexOf('受け取り日');
  const shiftCol = header.indexOf('便');
  const qtyCol = header.indexOf('個数');
  const statusCol = header.indexOf('ステータス');

  for (let i = 1; i < data.length; i++) {
    if (data[i][idCol] === reservationId) {
      if (data[i][userCol] !== userId) {
        return { success: false, error: '本人の予約のみキャンセルできます' };
      }
      if (String(data[i][statusCol]).indexOf('キャンセル済') === 0) {
        return { success: false, error: 'すでにキャンセル済みです' };
      }
      const handedColC = header.indexOf('お渡し日時');
      if (handedColC >= 0 && data[i][handedColC]) {
        return { success: false, error: 'すでにお渡し済みのため、キャンセルできません' };
      }

      const date = formatDate(data[i][dateCol]);
      const today = formatDate(new Date());
      // 当日朝7時までキャンセル可
      if (date === today) {
        const nowHHmm = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'HHmm');
        if (nowHHmm > '0700') {
          return { success: false, error: '当日朝7時を過ぎているためキャンセルできません。お手数ですが店舗にお電話ください。' };
        }
      }

      // ステータス更新
      SHEET_RESERVE.getRange(i + 1, statusCol + 1).setValue('キャンセル済');

      // 在庫を戻す
      const shift = data[i][shiftCol];
      const qty = data[i][qtyCol];
      restoreStock(date, shift, qty);

      pushLineMessage(userId, REQ_LANG_ === 'en'
        ? `[Cancellation confirmed]\nReservation no.: ${reservationId}\nWe hope to see you again.`
        : `【キャンセルを承りました】\n予約番号：${reservationId}\nまたのご利用をお待ちしております。`
      );

      safeRefreshDailyView();
      return { success: true };
    }
  }
  return { success: false, error: '予約が見つかりません' };
}

function restoreStock(dateStr, shiftName, qty) {
  const stock = getOrCreateStockRow(dateStr);
  const shifts = getShiftSettings();
  const shiftIndex = shifts.findIndex(function (s) { return s['便名'] === shiftName; });
  const remainCol = 1 + shiftIndex * 2;
  const current = stock.row[remainCol];
  SHEET_STOCK.getRange(stock.rowIndex, remainCol + 1).setValue(current + qty);
}

/* =========================================================
 * マイページ（予約確認）
 * =======================================================*/

function getMyReservations(userId) {
  const data = SHEET_RESERVE.getDataRange().getValues();
  const header = data[0];
  const rows = data.slice(1);
  const now = new Date();
  const today = formatDate(now);
  const nowMin = nowMinutesJst(now);
  const shifts = getShiftSettings();

  const list = rows
    .map(function (row) {
      const obj = {};
      header.forEach(function (h, i) { obj[h] = row[i]; });
      obj['受け取り日'] = formatDate(obj['受け取り日']);
      obj['予約日時'] = obj['予約日時'] ? Utilities.formatDate(new Date(obj['予約日時']), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') : '';
      // 来店予定時刻まわり（予約確認画面で使う）
      const pickup = obj['来店予定時刻'] ? String(obj['来店予定時刻']) : '';
      obj['来店予定時刻'] = pickup;
      obj['受け取り期限'] = minToTime(getExpiryMinutes(pickup));
      const sh = shifts.find(function (x) { return x['便名'] === obj['便']; });
      obj['pickupOptions'] = sh ? getPickupOptions(formatTime(sh['開始時刻'])) : [];
      obj['noPickupDeadline'] = NO_PICKUP_DEADLINE;
      obj['単価'] = PRICE_PER_ITEM;
      obj['合計金額'] = PRICE_PER_ITEM * Number(obj['個数']);
      const limit = pickup ? timeToMin(pickup) : timeToMin(NO_PICKUP_DEADLINE);
      const handed = obj['お渡し日時'] ? String(obj['お渡し日時']) : '';
      obj['お渡し日時'] = handed;
      obj['canChangePickup'] = !handed && (obj['受け取り日'] > today || (obj['受け取り日'] === today && nowMin < limit));
      return obj;
    })
    .filter(function (r) {
      return r['LINE_userId'] === userId && r['ステータス'] === '予約済' && r['受け取り日'] >= today;
    })
    .sort(function (a, b) {
      if (a['受け取り日'] !== b['受け取り日']) return a['受け取り日'] < b['受け取り日'] ? -1 : 1;
      return String(a['便']) < String(b['便']) ? -1 : 1;
    });

  return { success: true, reservations: list };
}

/* =========================================================
 * 来店予定時刻の変更（お客さんが、予定時刻より前なら変更できる）
 * =======================================================*/

function changePickup(userId, reservationId, newPickupRaw) {
  const newPickup = newPickupRaw ? String(newPickupRaw) : '';

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const data = SHEET_RESERVE.getDataRange().getValues();
    const header = data[0];
    const idCol = header.indexOf('予約ID');
    const userCol = header.indexOf('LINE_userId');
    const dateCol = header.indexOf('受け取り日');
    const shiftCol = header.indexOf('便');
    const statusCol = header.indexOf('ステータス');
    const pickupCol = getOrAddReserveColumn('来店予定時刻');
    const oldCol = pickupCol - 1;

    for (let i = 1; i < data.length; i++) {
      if (data[i][idCol] !== reservationId) continue;

      if (data[i][userCol] !== userId) {
        return { success: false, error: '本人の予約のみ変更できます' };
      }
      if (data[i][statusCol] !== '予約済') {
        return { success: false, error: 'この予約は変更できません（キャンセル済み、または期限切れです）' };
      }
      const handedColP = header.indexOf('お渡し日時');
      if (handedColP >= 0 && data[i][handedColP]) {
        return { success: false, error: 'すでにお渡し済みのため、変更できません' };
      }

      const shifts = getShiftSettings();
      const shiftSetting = shifts.find(function (x) { return x['便名'] === data[i][shiftCol]; });
      if (!shiftSetting) return { success: false, error: '便が見つかりません' };
      if (newPickup && getPickupOptions(formatTime(shiftSetting['開始時刻'])).indexOf(newPickup) < 0) {
        return { success: false, error: '来店予定時刻が正しくありません' };
      }

      const dateStr = formatDate(data[i][dateCol]);
      const now = new Date();
      const todayStr = formatDate(now);
      const nowMin = nowMinutesJst(now);
      const oldPickup = data[i][oldCol] ? String(data[i][oldCol]) : '';

      if (dateStr < todayStr) {
        return { success: false, error: 'すでに受け取り日を過ぎています' };
      }
      if (dateStr === todayStr) {
        const oldLimit = oldPickup ? timeToMin(oldPickup) : timeToMin(NO_PICKUP_DEADLINE);
        if (nowMin >= oldLimit) {
          return { success: false, error: '来店予定時刻を過ぎているため、変更できません。お手数ですが店舗にお電話ください。' };
        }
        if (newPickup && timeToMin(newPickup) <= nowMin) {
          return { success: false, error: '現在より後の時刻を選んでください' };
        }
        if (!newPickup && nowMin >= timeToMin(NO_PICKUP_DEADLINE)) {
          return { success: false, error: NO_PICKUP_DEADLINE + 'を過ぎているため、「指定なし」には変更できません。時刻を選んでください。' };
        }
      }

      SHEET_RESERVE.getRange(i + 1, pickupCol).setNumberFormat('@').setValue(newPickup);

      const label = function (p) { return p ? p + 'ごろ' : '指定なし'; };
      const labelEn = function (p) { return p ? 'around ' + p : 'No preference'; };
      try {
        if (REQ_LANG_ === 'en') {
          pushLineMessage(userId,
            '[Arrival time changed]\n' +
            `Pickup date: ${dateEn_(dateStr)}\n` +
            `Before: ${labelEn(oldPickup)}\n` +
            `After: ${labelEn(newPickup)}\n` +
            expiryNotice(newPickup, 'en') + '\n' +
            `Reservation no.: ${reservationId}`
          );
        } else
        pushLineMessage(userId,
          '【来店予定時刻を変更しました】\n' +
          `受け取り日：${dateStr}\n` +
          `変更前：${label(oldPickup)}\n` +
          `変更後：${label(newPickup)}\n` +
          expiryNotice(newPickup) + '\n' +
          `予約番号：${reservationId}`
        );
      } catch (pe) {}

      safeRefreshDailyView();
      return { success: true };
    }
    return { success: false, error: '予約が見つかりません' };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * 受け取り期限切れの予約を、自動でキャンセルにする
 *  ・時間の指定の有無にかかわらず、17:00（表示）の15分後＝17:15を過ぎたらキャンセル
 *  10分ごとに自動で動きます（メニュー「予約管理 → 自動キャンセルを開始する」で一度だけ設定）。
 * =======================================================*/

function autoCancelExpired() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;

  const cancelled = [];
  try {
    const now = new Date();
    const todayStr = formatDate(now);
    const nowMin = nowMinutesJst(now);

    const data = SHEET_RESERVE.getDataRange().getValues();
    const header = data[0];
    const idCol = header.indexOf('予約ID');
    const userCol = header.indexOf('LINE_userId');
    const dateCol = header.indexOf('受け取り日');
    const shiftCol = header.indexOf('便');
    const qtyCol = header.indexOf('個数');
    const statusCol = header.indexOf('ステータス');
    const pickupCol = header.indexOf('来店予定時刻');
    const handedCol = header.indexOf('お渡し日時');

    for (let i = 1; i < data.length; i++) {
      if (data[i][statusCol] !== '予約済') continue;
      if (handedCol >= 0 && data[i][handedCol]) continue;   // お渡し済みはキャンセルしない
      const dateStr = formatDate(data[i][dateCol]);
      const pickup = pickupCol >= 0 && data[i][pickupCol] ? String(data[i][pickupCol]) : '';
      const expiry = getExpiryMinutes(pickup);
      const expired = dateStr < todayStr || (dateStr === todayStr && nowMin > expiry + AUTO_CANCEL_GRACE_MIN);
      if (!expired) continue;

      SHEET_RESERVE.getRange(i + 1, statusCol + 1).setValue('キャンセル済（自動）');
      cancelled.push({
        lang: rowLang_(header, data[i]),
        userId: data[i][userCol],
        id: data[i][idCol],
        date: dateStr,
        shift: data[i][shiftCol],
        qty: data[i][qtyCol],
        expiry: minToTime(expiry)
      });
    }
  } finally {
    lock.releaseLock();
  }

  // お客さんへLINEで連絡（失敗しても他の処理は続ける）
  cancelled.forEach(function (c) {
    try {
      if (c.lang === 'en') {
        pushLineMessage(c.userId,
          '[Your reservation was automatically cancelled]\n' +
          `The pickup deadline (${c.expiry}) has passed, so the following reservation has been cancelled.\n` +
          `Pickup date: ${dateEn_(c.date)}\nBatch: ${shiftEn_(c.shift)}\nQuantity: ${c.qty}\n` +
          `Reservation no.: ${c.id}\n\n` +
          'The item will be sold in store. We hope to see you again.'
        );
        return;
      }
      pushLineMessage(c.userId,
        '【ご予約を自動でキャンセルしました】\n' +
        `受け取り期限（${c.expiry}）を過ぎたため、次のご予約をキャンセルいたしました。\n` +
        `受け取り日：${c.date}\n便：${c.shift}\n個数：${c.qty}個\n` +
        `予約番号：${c.id}\n\n` +
        '商品は店頭で販売いたします。またのご利用をお待ちしております。'
      );
    } catch (e) {}
  });

  if (cancelled.length > 0) safeRefreshDailyView();
  return cancelled.length;
}

// 自動キャンセルを10分ごとに動かす設定（一度だけ実行すればOK）
function setupAutoCancelTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'autoCancelExpired') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('autoCancelExpired').timeBased().everyMinutes(10).create();
}

/* =========================================================
 * 毎日のバックアップ（万一のときに、前日の状態へ戻せるように）
 *  ・毎日の夜中に、各シートをCSVにして、ZIPファイル1つにまとめて、Googleドライブの
 *    「明太フランス予約バックアップ」フォルダに作る（最新14日分だけ残す）
 *  ・失敗したときは、オーナーのメールに知らせる
 * =======================================================*/
const BACKUP_FOLDER_NAME = '明太フランス予約バックアップ';
const BACKUP_KEEP_COUNT = 14;

function backupSpreadsheetDaily() {
  try {
    const folders = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(BACKUP_FOLDER_NAME);
    const stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd_HHmm');
    // 各シートをCSVにして、ZIP 1つにまとめて保存する
    // （スプレッドシートやExcelにすると、スプレッドシートの一覧に毎日増えてしまうため）
    const token = ScriptApp.getOAuthToken();
    const base = 'https://docs.google.com/spreadsheets/d/' + SS.getId() + '/export?format=csv&gid=';
    const blobs = [];
    SS.getSheets().forEach(function (sh) {
      if (sh.getName() === SHEET_DAILY_NAME) return;   // 日別一覧は、予約から作り直せるので入れない
      const res = UrlFetchApp.fetch(base + sh.getSheetId(), { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('「' + sh.getName() + '」の保存に失敗しました（' + res.getResponseCode() + '）');
      blobs.push(res.getBlob().setName(sh.getName() + '.csv'));
    });
    folder.createFile(Utilities.zip(blobs, SS.getName() + '_backup_' + stamp + '.zip'));

    // 古いものから消す（ごみ箱に入れる）
    const files = [];
    const it = folder.getFiles();
    while (it.hasNext()) { const f = it.next(); files.push({ f: f, t: f.getDateCreated().getTime() }); }
    files.sort(function (a, b) { return b.t - a.t; });
    files.slice(BACKUP_KEEP_COUNT).forEach(function (x) { x.f.setTrashed(true); });
  } catch (e) {
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
        '【明太フランス予約】バックアップに失敗しました',
        '毎日のバックアップに失敗しました。\n' + String(e && e.message || e));
    } catch (e2) {}
  }
}

// バックアップを毎日 午前3時ごろ動かす設定（一度だけ実行すればOK）
function setupBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupSpreadsheetDaily') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('backupSpreadsheetDaily').timeBased().everyDays(1).atHour(3).create();
  backupSpreadsheetDaily();   // 動作確認のため、いま1回作る
  SpreadsheetApp.getUi().alert('毎日のバックアップを開始しました。\nGoogleドライブの「' + BACKUP_FOLDER_NAME + '」フォルダにコピーができているか、確認してください。');
}

/* =========================================================
 * 店舗用「受け渡し」画面（iPadなど）のAPI
 *  ・暗証番号（スクリプトプロパティ STAFF_PIN）で保護
 *  ・5回続けて間違えると、5分間ロック
 *  ・お渡し済みの記録は、予約シートの「お渡し日時」列（空欄＝まだ）
 * =======================================================*/

function checkStaffPin(pin) {
  const expected = PROPS.getProperty('STAFF_PIN');
  if (!expected) {
    return { ok: false, error: 'スタッフ用の暗証番号が設定されていません（スクリプトプロパティ STAFF_PIN を設定してください）' };
  }
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('staff_fail') || 0);
  if (fails >= 5) {
    return { ok: false, locked: true, error: '暗証番号を続けて間違えたため、5分間ロックされています。しばらく待ってからお試しください。' };
  }
  if (String(pin || '') !== String(expected)) {
    cache.put('staff_fail', String(fails + 1), 300);
    return { ok: false, badPin: true, error: '暗証番号が違います' };
  }
  cache.remove('staff_fail');
  return { ok: true };
}

// その日の予約一覧（お渡し状況つき）
function staffList(pin, dateStr) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };
  const now = new Date();
  const date = dateStr ? String(dateStr) : formatDate(now);
  return buildStaffDays_([date], now)[0];
}

// 複数の日を、シートを1回読むだけでまとめて返す（日付を切り替えたとき、待たずに表示するため）
// from から days 日分（最大9日）。例：from=前の日、days=3
function staffListRange(pin, fromDate, days) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };
  const now = new Date();
  const n = Math.max(1, Math.min(9, Number(days) || 1));
  const start = fromDate ? String(fromDate) : formatDate(now);
  const startMs = new Date(start + 'T00:00:00+09:00').getTime();
  const dates = [];
  for (let k = 0; k < n; k++) dates.push(Utilities.formatDate(new Date(startMs + k * 86400000), 'Asia/Tokyo', 'yyyy-MM-dd'));
  return { success: true, days: buildStaffDays_(dates, now) };
}

// 指定した日付それぞれの一覧を作る（予約シートは1回だけ読む）
function buildStaffDays_(dates, now) {
  const todayStr = formatDate(now);
  const shifts = getShiftSettings();

  // 必要な列がなければ追加（見出し行を1回だけ読む）
  const lastCol0 = SHEET_RESERVE.getLastColumn();
  const head0 = SHEET_RESERVE.getRange(1, 1, 1, lastCol0).getValues()[0];
  ['来店予定時刻', 'お渡し日時', NOTE_COLUMN].forEach(function (nm) {
    if (head0.indexOf(nm) < 0) getOrAddReserveColumn(nm);
  });

  const data = SHEET_RESERVE.getDataRange().getValues();
  const h = data[0];
  const c = function (name) { return h.indexOf(name); };
  const visitCounts = computeVisitCounts(h, data.slice(1));
  const order = shifts.map(function (s) { return s['便名']; });
  const shiftOut = shifts.map(function (s) { return { name: s['便名'], startTime: formatTime(s['開始時刻']) }; });
  const want = {};
  dates.forEach(function (d) { want[d] = []; });

  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    const st = String(r[c('ステータス')]);
    const isCancelled = st.indexOf('キャンセル済') === 0;
    if (st !== '予約済' && !isCancelled) continue;
    const d = formatDate(r[c('受け取り日')]);
    if (!want[d]) continue;
    let handed = r[c('お渡し日時')] ? r[c('お渡し日時')] : '';
    if (handed instanceof Date) handed = Utilities.formatDate(handed, 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
    want[d].push({
      id: r[c('予約ID')],
      shift: r[c('便')],
      name: r[c('お名前')],
      phone: normalizePhoneFromSheet(r[c('電話番号')]),
      qty: Number(r[c('個数')]),
      pickup: r[c('来店予定時刻')] ? String(r[c('来店予定時刻')]) : '',
      handedAt: String(handed),
      note: r[c(NOTE_COLUMN)] ? String(r[c(NOTE_COLUMN)]) : '',
      visit: visitCounts[i - 1],
      cancelled: isCancelled,
      cancelType: !isCancelled ? '' : (st.indexOf('店舗') >= 0 ? '電話' : (st.indexOf('自動') >= 0 ? '自動' : 'お客さん'))
    });
  }

  const nowStr = Utilities.formatDate(now, 'Asia/Tokyo', 'HH:mm:ss');
  return dates.map(function (date) {
    const items = want[date];
    items.sort(function (a, b) {
      const d = order.indexOf(a.shift) - order.indexOf(b.shift);
      if (d !== 0) return d;
      const ka = a.pickup ? ('0' + a.pickup).slice(-5) : '99:99';
      const kb = b.pickup ? ('0' + b.pickup).slice(-5) : '99:99';
      if (ka !== kb) return ka < kb ? -1 : 1;
      return String(a.name) < String(b.name) ? -1 : 1;
    });
    return {
      success: true,
      date: date,
      today: todayStr,
      now: nowStr,
      noPickupDeadline: NO_PICKUP_DEADLINE,
      price: PRICE_PER_ITEM,
      shifts: shiftOut,
      items: items,
      holds: listHolds(date),
      noteMax: NOTE_MAX_LENGTH
    };
  });
}

// 電話でお客さんから連絡を受けて、スタッフが予約をキャンセルにする（受け渡し画面のボタン）
//  ・今日以降の「予約済」で、まだお渡ししていないものだけ
//  ・ステータスは「キャンセル済（店舗）」。在庫は元に戻る
function staffCancel(pin, reservationId) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const handedCol = getOrAddReserveColumn('お渡し日時');   // 1始まり
    const data = SHEET_RESERVE.getDataRange().getValues();
    const h = data[0];
    const idCol = h.indexOf('予約ID');
    const userCol = h.indexOf('LINE_userId');
    const dateCol = h.indexOf('受け取り日');
    const shiftCol = h.indexOf('便');
    const qtyCol = h.indexOf('個数');
    const statusCol = h.indexOf('ステータス');

    for (let i = 1; i < data.length; i++) {
      if (data[i][idCol] !== reservationId) continue;

      if (data[i][statusCol] !== '予約済') {
        return { success: false, error: 'この予約は、すでにキャンセル済みなどで有効ではありません。画面を更新してください。' };
      }
      if (data[i][handedCol - 1]) {
        return { success: false, error: 'すでにお渡し済みの予約はキャンセルできません。先に「お渡し済みを取り消す」を押してください。' };
      }
      const date = formatDate(data[i][dateCol]);
      if (date < formatDate(new Date())) {
        return { success: false, error: '過去の日付の予約はキャンセルできません' };
      }

      SHEET_RESERVE.getRange(i + 1, statusCol + 1).setValue('キャンセル済（店舗）');
      const shift = data[i][shiftCol];
      const qty = Number(data[i][qtyCol]);
      restoreStock(date, shift, qty);

      if (NOTIFY_ON_STAFF_CANCEL && data[i][userCol]) {
        try {
          if (rowLang_(h, data[i]) === 'en') {
            pushLineMessage(data[i][userCol],
              '[Your reservation was cancelled]\n' +
              'As requested by phone, the following reservation has been cancelled.\n' +
              `Pickup date: ${dateEn_(date)}\n` +
              `Batch: ${shiftEn_(shift)}\n` +
              `Quantity: ${qty}\n` +
              `Reservation no.: ${reservationId}\n\n` +
              'We hope to see you again.'
            );
          } else
          pushLineMessage(data[i][userCol],
            '【ご予約をキャンセルしました】\n' +
            'お電話でのご連絡により、次のご予約をキャンセルいたしました。\n' +
            `受け取り日：${date}\n` +
            `便：${shift}\n` +
            `個数：${qty}個\n` +
            `予約番号：${reservationId}\n\n` +
            'またのご利用をお待ちしております。'
          );
        } catch (e) {}
      }

      safeRefreshDailyView();
      return { success: true };
    }
    return { success: false, error: '予約が見つかりません' };
  } finally {
    lock.releaseLock();
  }
}

// キャンセルになった予約を、元に戻す（受け渡し画面の「キャンセル済」タブ）
//  ・今日以降の日付で、在庫と「1人3本まで」に空きがあるときだけ
//  ・今日の予約は、受け取り期限を過ぎていなければ戻せる（過ぎていると、すぐ自動キャンセルになるため）
function staffRestore(pin, reservationId) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const data = SHEET_RESERVE.getDataRange().getValues();
    const h = data[0];
    const idCol = h.indexOf('予約ID');
    const userCol = h.indexOf('LINE_userId');
    const phoneCol = h.indexOf('電話番号');
    const dateCol = h.indexOf('受け取り日');
    const shiftCol = h.indexOf('便');
    const qtyCol = h.indexOf('個数');
    const statusCol = h.indexOf('ステータス');
    const pickupCol = h.indexOf('来店予定時刻');

    for (let i = 1; i < data.length; i++) {
      if (data[i][idCol] !== reservationId) continue;
      if (String(data[i][statusCol]).indexOf('キャンセル済') !== 0) {
        return { success: false, error: 'この予約は、キャンセル済みではありません。画面を更新してください。' };
      }
      const now = new Date();
      const date = formatDate(data[i][dateCol]);
      const todayStr = formatDate(now);
      if (date < todayStr) {
        return { success: false, error: '過ぎた日の予約は元に戻せません' };
      }
      const pickup = pickupCol >= 0 && data[i][pickupCol] ? String(data[i][pickupCol]) : '';
      if (date === todayStr && nowMinutesJst(now) > getExpiryMinutes(pickup)) {
        return { success: false, error: '受け取り期限（' + minToTime(getExpiryMinutes(pickup)) + '）を過ぎているため、元に戻せません。' };
      }
      const shift = data[i][shiftCol];
      const qty = Number(data[i][qtyCol]);

      // 1人3本までのルール（この人が、いま有効な予約を何本持っているか）
      const already = getReservedCount(date, data[i][userCol], normalizePhoneFromSheet(data[i][phoneCol]));
      if (already + qty > MAX_PER_PERSON_PER_DAY) {
        return { success: false, error: 'このお客さんは、この日すでに' + already + '本ご予約済みのため、元に戻すと' + MAX_PER_PERSON_PER_DAY + '本を超えます。' };
      }

      // 在庫
      const shifts = getShiftSettings();
      const shiftIndex = shifts.findIndex(function (s) { return s['便名'] === shift; });
      if (shiftIndex < 0) return { success: false, error: '便が見つかりません' };
      const stock = getOrCreateStockRow(date);
      const remainCol = 1 + shiftIndex * 2;
      const remain = Number(stock.row[remainCol]);
      if (remain < qty) {
        return { success: false, error: shift + 'の在庫が足りないため、元に戻せません（残り' + remain + '本、必要' + qty + '本）。' };
      }
      SHEET_STOCK.getRange(stock.rowIndex, remainCol + 1).setValue(remain - qty);
      SHEET_RESERVE.getRange(i + 1, statusCol + 1).setValue('予約済');

      if (NOTIFY_ON_STAFF_CANCEL && data[i][userCol]) {
        try {
          if (rowLang_(h, data[i]) === 'en') {
            pushLineMessage(data[i][userCol],
              '[Your reservation was restored]\n' +
              'The cancellation was reversed and the following reservation is active again.\n' +
              `Pickup date: ${dateEn_(date)}\n` +
              `Batch: ${shiftEn_(shift)}\n` +
              `Quantity: ${qty}\n` +
              `Reservation no.: ${reservationId}`
            );
          } else
          pushLineMessage(data[i][userCol],
            '【ご予約を元に戻しました】\n' +
            'キャンセルを取り消し、次のご予約を有効にしました。\n' +
            `受け取り日：${date}\n` +
            `便：${shift}\n` +
            `個数：${qty}個\n` +
            `予約番号：${reservationId}`
          );
        } catch (e) {}
      }

      safeRefreshDailyView();
      return { success: true };
    }
    return { success: false, error: '予約が見つかりません' };
  } finally {
    lock.releaseLock();
  }
}

// ---- 来店回数（リピーターの判定）----------------------------------
// 同じ人（LINEアカウント、または電話番号が同じ）の予約を、受け取り日が早い順に数える。
// キャンセル済みは数えない。同じ日に何便予約しても、その日は1回と数える。
// 戻り値：rows と同じ並びの配列（キャンセル済みの行は 0）
function computeVisitCounts(header, rows) {
  const uCol = header.indexOf('LINE_userId');
  const pCol = header.indexOf('電話番号');
  const dCol = header.indexOf('受け取り日');
  const sCol = header.indexOf('ステータス');

  const keysOf = function (r) {
    const keys = [];
    if (uCol >= 0 && r[uCol]) keys.push('u:' + r[uCol]);
    const ph = pCol >= 0 ? normalizePhoneFromSheet(r[pCol]) : '';
    if (ph) keys.push('p:' + ph);
    return keys;
  };
  const isValid = function (r) {
    return String(r[sCol]).indexOf('キャンセル済') !== 0 && r[dCol] !== '' && r[dCol] !== null;
  };

  const datesByKey = {};
  rows.forEach(function (r) {
    if (!isValid(r)) return;
    const d = formatDate(r[dCol]);
    keysOf(r).forEach(function (k) {
      if (!datesByKey[k]) datesByKey[k] = {};
      datesByKey[k][d] = true;
    });
  });

  return rows.map(function (r) {
    if (!isValid(r)) return 0;
    const d = formatDate(r[dCol]);
    const set = {};
    keysOf(r).forEach(function (k) {
      Object.keys(datesByKey[k] || {}).forEach(function (x) { if (x <= d) set[x] = true; });
    });
    return Math.max(1, Object.keys(set).length);
  });
}

function visitLabel(n) {
  return n >= 2 ? n + '回目' : (n === 1 ? '初回' : '');
}

// 予約シートの「来店回数」列に、いまの数え方を書き込む（予約が増えたり、キャンセルされたりしたとき）
function writeVisitCounts(rdata, counts) {
  if (rdata.length < 2) return;
  const col = getOrAddReserveColumn(VISIT_COLUMN);   // 1始まり
  const values = counts.map(function (n) { return [n > 0 ? n : '']; });
  SHEET_RESERVE.getRange(2, col, values.length, 1).setValues(values);
}

// メニューから：来店回数をすべて数え直す
function recountVisits() {
  const rdata = SHEET_RESERVE.getDataRange().getValues();
  const counts = computeVisitCounts(rdata[0], rdata.slice(1));
  writeVisitCounts(rdata, counts);
  try { refreshDailyView(); } catch (e) {}
  SpreadsheetApp.getActiveSpreadsheet().toast('来店回数を数え直しました', '予約管理', 5);
}

// 電話などで受けた「ほかのパンの取り置き」のメモを書き込む（空にすると削除）
function staffNote(pin, reservationId, note) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };

  let text = String(note === undefined || note === null ? '' : note);
  text = text.replace(/\r?\n/g, ' / ').replace(/\s+/g, ' ').trim();
  if (text.length > NOTE_MAX_LENGTH) {
    return { success: false, error: 'メモは' + NOTE_MAX_LENGTH + '文字以内で入力してください（いま' + text.length + '文字）' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const noteCol = getOrAddReserveColumn(NOTE_COLUMN);   // 1始まり
    const data = SHEET_RESERVE.getDataRange().getValues();
    const h = data[0];
    const idCol = h.indexOf('予約ID');
    const dateCol = h.indexOf('受け取り日');
    const statusCol = h.indexOf('ステータス');

    for (let i = 1; i < data.length; i++) {
      if (data[i][idCol] !== reservationId) continue;
      if (data[i][statusCol] !== '予約済') {
        return { success: false, error: 'この予約は有効ではありません（キャンセル済みなど）。画面を更新してください。' };
      }
      if (formatDate(data[i][dateCol]) < formatDate(new Date())) {
        return { success: false, error: '過去の日付の予約にはメモを書けません' };
      }
      SHEET_RESERVE.getRange(i + 1, noteCol).setNumberFormat('@').setValue(text);
      safeRefreshDailyView();
      return { success: true, note: text };
    }
    return { success: false, error: '予約が見つかりません' };
  } finally {
    lock.releaseLock();
  }
}

// お渡し済みにする（undo=true のときは、未渡しに戻す）
function staffHandover(pin, reservationId, undo) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const handedCol = getOrAddReserveColumn('お渡し日時');   // 1始まり
    const data = SHEET_RESERVE.getDataRange().getValues();
    const h = data[0];
    const idCol = h.indexOf('予約ID');
    const dateCol = h.indexOf('受け取り日');
    const statusCol = h.indexOf('ステータス');

    for (let i = 1; i < data.length; i++) {
      if (data[i][idCol] !== reservationId) continue;

      if (data[i][statusCol] !== '予約済') {
        return { success: false, error: 'この予約は有効ではありません（キャンセル済みなど）。画面を更新してください。' };
      }
      const now = new Date();
      if (formatDate(data[i][dateCol]) !== formatDate(now)) {
        return { success: false, error: '受け取り日が今日ではない予約は、お渡し済みの操作ができません' };
      }

      const current = data[i][handedCol - 1] ? String(data[i][handedCol - 1]) : '';
      if (undo) {
        if (!current) return { success: false, error: 'この予約は、まだお渡し済みになっていません' };
        SHEET_RESERVE.getRange(i + 1, handedCol).setNumberFormat('@').setValue('');
        safeRefreshDailyView();
        return { success: true, handedAt: '' };
      }
      if (current) {
        return { success: false, error: 'すでにお渡し済みです（' + current + '）。画面を更新してください。' };
      }
      const stamp = Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
      SHEET_RESERVE.getRange(i + 1, handedCol).setNumberFormat('@').setValue(stamp);
      safeRefreshDailyView();
      return { success: true, handedAt: stamp };
    }
    return { success: false, error: '予約が見つかりません' };
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * ユーティリティ
 * =======================================================*/

function toHalfWidth(str) {
  return String(str).replace(/[０-９]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
}

// ハイフン・空白を除いた半角数字の文字列にする
function normalizePhone(phone) {
  return toHalfWidth(phone).replace(/[-‐－ー―\s().]/g, '');
}

// スプレッドシートから読んだ電話番号（先頭の0が消えて数値になっている場合も含む）を揃える
function normalizePhoneFromSheet(v) {
  const raw = normalizePhone(v);
  if (raw.charAt(0) === '+') return '+' + raw.replace(/\D/g, '');   // 海外の番号は、そのまま
  let p = raw.replace(/\D/g, '');
  if (p && p.charAt(0) !== '0') p = '0' + p;
  return p;
}

// 日本の電話番号として正しいか（携帯・IP電話：070/080/090/050の11桁、固定電話：0から始まる10桁）
// lang が 'en' のときだけ、海外の番号（+と国番号から始まる、数字8〜15桁）も受け付ける
function isValidPhone(phone, lang) {
  const p = normalizePhone(phone);
  if (/^0[5789]0\d{8}$/.test(p) || /^0(?![5789]0)[1-9]\d{8}$/.test(p)) return true;
  return lang === 'en' && /^\+[1-9]\d{7,14}$/.test(p);
}

function formatDate(d) {
  if (typeof d === 'string') return d;
  return Utilities.formatDate(new Date(d), 'Asia/Tokyo', 'yyyy-MM-dd');
}

// 3桁ごとにカンマを入れる（1230 → 1,230）
function yen(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatTime(t) {
  if (typeof t === 'string') return t;
  return Utilities.formatDate(new Date(t), 'Asia/Tokyo', 'H:mm');
}

/* =========================================================
 * 日別一覧（店舗用：その日の予約状況）
 *  シート「日別一覧」のB1セルの日付を変えると、その日の予約が表示されます。
 *  B1が空欄または「=TODAY()」のときは、常に今日の予約が表示されます。
 * =======================================================*/

const SHEET_DAILY_NAME = '日別一覧';
const NOTE_COLUMN = '取り置きメモ';      // 予約シートの列名（電話で受けたほかのパンのメモ）
const NOTE_MAX_LENGTH = 200;
const VISIT_COLUMN = '来店回数';          // 予約シートの列名（この人の、何回目の受け取り日か）


// ===== 英語表示のお客さん向け：エラー文の英訳 =====
// 画面から lang=en が送られてきたときだけ使う。日本語のエラー文を英語に置きかえる。
// 新しいエラー文をお客さん向けに足したときは、ここにも英語を足す。
const ERROR_EN_EXACT = {
  '前回の電話番号が見つかりません。電話番号を入力してください。': 'We could not find your previous phone number. Please enter it again.',
  '入力項目が不足しています': 'Some required fields are missing.',
  'お名前はカタカナで入力してください（例：ヤマダ タロウ）': 'Please enter your name in English letters or katakana (e.g. Taro Smith).',
  '受け取り日が正しくありません': 'The pickup date is not valid.',
  '便が見つかりません': 'The batch was not found.',
  '来店予定時刻が正しくありません': 'The arrival time is not valid.',
  'この日は予約を受け付けていません': 'Reservations are not accepted for this date.',
  'この日は休業日のため、ご予約できません。': 'The store is closed on this date, so reservations cannot be made.',
  'この便の予約受付は締め切りました': 'Reservations for this batch are closed.',
  '本人の予約のみキャンセルできます': 'Only the person who made the reservation can cancel it.',
  'すでにキャンセル済みです': 'This reservation has already been cancelled.',
  'すでにお渡し済みのため、キャンセルできません': 'This reservation has already been picked up, so it cannot be cancelled.',
  '当日朝7時を過ぎているためキャンセルできません。お手数ですが店舗にお電話ください。': 'Cancellation is closed after 7:00 AM on the pickup day. Please call the store.',
  '予約が見つかりません': 'The reservation was not found.',
  '本人の予約のみ変更できます': 'Only the person who made the reservation can change it.',
  'この予約は変更できません（キャンセル済み、または期限切れです）': 'This reservation cannot be changed (it has been cancelled or has expired).',
  'すでにお渡し済みのため、変更できません': 'This reservation has already been picked up, so it cannot be changed.',
  'すでに受け取り日を過ぎています': 'The pickup date has already passed.',
  '来店予定時刻を過ぎているため、変更できません。お手数ですが店舗にお電話ください。': 'The planned arrival time has passed, so it can no longer be changed. Please call the store.',
  '現在より後の時刻を選んでください': 'Please choose a time later than now.'
};

function translateErrorEn_(jp) {
  const s = String(jp);
  if (ERROR_EN_EXACT[s]) return ERROR_EN_EXACT[s];
  let m;
  if (/^電話番号が正しくありません/.test(s)) return 'The phone number is not valid. Japanese numbers: digits only, no hyphens (mobile 11 digits, landline 10). Overseas numbers: start with + and the country code (e.g. +14155550123).';
  if ((m = /^1回のご予約は1〜(\d+)個までです$/.exec(s))) return 'You can reserve 1 to ' + m[1] + ' items per reservation.';
  if ((m = /^この日はまだ予約できません。(.*)$/.exec(s))) return 'This date is not open for booking yet. ' + m[1];
  if ((m = /^この日は1人様(\d+)本までです。すでに(\d+)本ご予約済みのため、これ以上ご予約いただけません。$/.exec(s))) return 'The limit is ' + m[1] + ' per person per day. You have already reserved ' + m[2] + ' for this date, so no more can be added.';
  if ((m = /^この日は1人様(\d+)本までです。すでに(\d+)本ご予約済みのため、あと(\d+)本までご予約いただけます。$/.exec(s))) return 'The limit is ' + m[1] + ' per person per day. You have already reserved ' + m[2] + ' for this date; you can reserve up to ' + m[3] + ' more.';
  if ((m = /^申し訳ございません、(.+)は残り(\d+)個です$/.exec(s))) return 'Sorry, only ' + m[2] + ' left for ' + shiftEn_(m[1]) + '.';
  if (/を過ぎているため、「指定なし」には変更できません/.test(s)) return 'It is past the deadline, so "No preference" can no longer be selected. Please choose a time.';
  if (/^[\x00-\x7F]+$/.test(s) || /^[\x20-\x7E\s（）()¥×=,.:;!?'"\-\[\]0-9A-Za-z]+$/.test(s)) return s;   // すでに英語
  return 'Something went wrong. Please try again later, or call the store.';
}

// ===== 定休日・臨時休業日 =====
const SHEET_HOLIDAY_NAME = '休業日設定';
const WEEKDAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];

function normDateStr(d) {
  if (d === '' || d === null || d === undefined) return '';
  if (d instanceof Date) return formatDate(d);
  const m = String(d).trim().replace(/\//g, '-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}

// 休業日設定シートを読む（シートが無ければ休業日なし）
// A列：第何週（1〜5、または「毎週」）／B列：曜日（月など）→ 毎月くり返す定休日
// D列：臨時休業日（ルールに関係なく休み）／H列：営業日に変更（ルール上は休みだが営業する日）
// ※D・H列は、iPadの「休業日」カレンダーをタップすると自動で書き換わる
function getHolidayConfig() {
  const sh = SS.getSheetByName(SHEET_HOLIDAY_NAME);
  const cfg = { rules: [], dates: {}, openDates: {} };
  if (!sh) return cfg;
  const vals = sh.getRange(1, 1, Math.max(sh.getLastRow(), 12), 8).getValues();
  for (let i = 1; i < vals.length; i++) {
    const wk = String(vals[i][0]).replace(/[第週\s]/g, '');
    const wd = WEEKDAY_NAMES.indexOf(String(vals[i][1]).replace(/曜日?/, '').trim());
    if (wk !== '' && wd >= 0) {
      if (wk === '毎') cfg.rules.push({ nth: 0, wd: wd });
      else if (/^[1-5]$/.test(wk)) cfg.rules.push({ nth: Number(wk), wd: wd });
    }
    const ds = normDateStr(vals[i][3]);
    if (ds) cfg.dates[ds] = true;
    const od = normDateStr(vals[i][7]);
    if (od) cfg.openDates[od] = true;
  }
  return cfg;
}

function isHolidayDate(dateStr, cfg) {
  cfg = cfg || getHolidayConfig();
  if (cfg.dates[dateStr]) return true;
  if (cfg.openDates && cfg.openDates[dateStr]) return false;   // 定休日だけど営業する日
  const p = dateStr.split('-');
  const day = Number(p[2]);
  const wd = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, day)).getUTCDay();
  const nth = Math.floor((day - 1) / 7) + 1;
  return cfg.rules.some(function (r) { return r.wd === wd && (r.nth === 0 || r.nth === nth); });
}

// 休業日設定シートを（無ければ作って）返す
function ensureHolidaySheet() {
  let sh = SS.getSheetByName(SHEET_HOLIDAY_NAME);
  if (!sh) {
    sh = SS.insertSheet(SHEET_HOLIDAY_NAME);
    sh.getRange('A1:B1').setValues([['毎月の定休日：第何週', '曜日']]);
    sh.getRange('A2:B3').setValues([[2, '月'], [4, '月']]);
    sh.getRange('D1').setValue('臨時休業日（日付）');
    sh.getRange('A1:D1').setFontWeight('bold').setBackground('#f3f3f3');
    sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 70); sh.setColumnWidth(4, 160);
  }
  // 以前あった「変則の月」の列（F）は使わなくなったので消す
  if (String(sh.getRange('F1').getValue()).indexOf('変則の月') === 0) {
    sh.getRange('F1:F20').clearContent().setBackground(null);
  }
  // 「営業日に変更」列（H）と説明（J）。古い説明がH1にあっても上書きする
  if (String(sh.getRange('H1').getValue()).indexOf('営業日に変更') !== 0) {
    sh.getRange('H1').setValue('営業日に変更（定休日だが営業する日）').setFontWeight('bold').setBackground('#f3f3f3');
    sh.setColumnWidth(8, 260);
    sh.getRange('J1').setValue('※この表は、iPadの「休業日」画面でカレンダーをタップすると自動で書き換わります。すでに入っている予約は自動ではキャンセルされません。');
  }
  return sh;
}

// メニューから：休業日設定シートを開く
function openHolidaySheet() {
  SS.setActiveSheet(ensureHolidaySheet());
}

// ---- iPad（スタッフ画面）から休業日をカレンダーで設定する ----

// 指定した月の、各日の休業状態と予約件数
function staffHolidayMonth(pin, ym) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return auth;
  ensureHolidaySheet();   // 初めて開いたときに設定シート（第2・第4月曜入り）を用意する
  return buildHolidayMonth(ym);
}

function buildHolidayMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym))) return { success: false, error: '月の指定が正しくありません' };
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  if (m < 1 || m > 12) return { success: false, error: '月の指定が正しくありません' };
  const cfg = getHolidayConfig();
  const reserved = {};
  const rdata = SHEET_RESERVE.getDataRange().getValues();
  const h = rdata[0];
  const dCol = h.indexOf('受け取り日');
  const sCol = h.indexOf('ステータス');
  for (let i = 1; i < rdata.length; i++) {
    if (rdata[i][sCol] === '予約済') {
      const d = formatDate(rdata[i][dCol]);
      if (d.slice(0, 7) === ym) reserved[d] = (reserved[d] || 0) + 1;
    }
  }
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = [];
  for (let d = 1; d <= n; d++) {
    const ds = ym + '-' + ('0' + d).slice(-2);
    days.push({ date: ds, closed: isHolidayDate(ds, cfg), reserved: reserved[ds] || 0 });
  }
  return { success: true, month: ym, today: formatDate(new Date()), days: days };
}

// その日を休業日にする（closed=true）／営業日に戻す（closed=false）
function staffSetHoliday(pin, dateStr, closed) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return auth;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) return { success: false, error: '日付が正しくありません' };
  if (dateStr < formatDate(new Date())) return { success: false, error: '過ぎた日は変更できません' };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureHolidaySheet();
    const cfg = getHolidayConfig();
    // いったん個別の指定を外した状態で、ルール上の標準が休みか営業かを調べる
    delete cfg.dates[dateStr];
    delete cfg.openDates[dateStr];
    const defaultClosed = isHolidayDate(dateStr, cfg);
    if (!!closed !== defaultClosed) {
      if (closed) cfg.dates[dateStr] = true; else cfg.openDates[dateStr] = true;
    }
    writeDateList(sh, 4, Object.keys(cfg.dates));
    writeDateList(sh, 8, Object.keys(cfg.openDates));
  } finally {
    lock.releaseLock();
  }
  return { success: true, date: dateStr, closed: !!closed };
}

function writeDateList(sh, col, list) {
  const rows = Math.max(sh.getLastRow(), 200) - 1;
  sh.getRange(2, col, rows, 1).clearContent();
  list.sort();
  if (list.length) {
    sh.getRange(2, col, list.length, 1).setNumberFormat('@').setValues(list.map(function (d) { return [d]; }));
  }
}

// スプレッドシートを開いたときに、メニューを追加して一覧を更新する
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('予約管理')
    .addItem('日別一覧を更新', 'refreshDailyView')
    .addItem('日別一覧を今日に戻す', 'resetDailyViewToToday')
    .addSeparator()
    .addItem('来店回数を数え直す', 'recountVisits')
    .addItem('期限切れの予約を、いまキャンセルする', 'autoCancelExpired')
    .addSeparator()
    .addItem('テーブルチェックの予約を取り込む', 'menuImportTableCheck')
    .addItem('いますぐバックアップを作る', 'backupSpreadsheetDaily')
    .addSeparator()
    .addSubMenu(ui.createMenu('初期設定（最初に1回だけ）')
      .addItem('自動キャンセルを開始する', 'setupAutoCancelTrigger')
      .addItem('毎日のバックアップを開始する', 'setupBackupTrigger'))
    .addToUi();
  try { refreshDailyView(); } catch (e) {}
}

// 日別一覧のB1（日付）が変更されたら、自動で一覧を更新する
function onEdit(e) {
  try {
    if (e && e.range && e.range.getSheet().getName() === SHEET_DAILY_NAME && e.range.getA1Notation() === 'B1') {
      refreshDailyView();
    }
  } catch (err) {}
}

function resetDailyViewToToday() {
  const sh = getOrCreateDailySheet();
  sh.getRange('B1').setFormula('=TODAY()');
  refreshDailyView();
}

// 予約・キャンセルのたびに呼ぶ（失敗しても予約処理には影響させない）
function safeRefreshDailyView() {
  try { refreshDailyView(); } catch (e) {}
}

function getOrCreateDailySheet() {
  let sh = SS.getSheetByName(SHEET_DAILY_NAME);
  if (!sh) {
    sh = SS.insertSheet(SHEET_DAILY_NAME, 0);
    sh.getRange('B1').setFormula('=TODAY()');
    const widths = [90, 90, 100, 130, 130, 60, 190, 120, 100, 260];
    widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  }
  return sh;
}

function refreshDailyView() {
  const sh = getOrCreateDailySheet();

  // 見るのは何日の予約か（B1。空欄なら今日）
  let b1 = sh.getRange('B1').getValue();
  if (b1 === '' || b1 === null) {
    sh.getRange('B1').setFormula('=TODAY()');
    b1 = sh.getRange('B1').getValue();
  }
  const dateStr = formatDate(b1);

  const shifts = getShiftSettings();

  // 在庫（残り本数）
  const stockData = SHEET_STOCK.getDataRange().getValues();
  let stockRow = null;
  for (let i = 1; i < stockData.length; i++) {
    if (formatDate(stockData[i][0]) === dateStr) { stockRow = stockData[i]; break; }
  }

  // その日の予約（ステータスが「予約済」のもの）
  const rdata = SHEET_RESERVE.getDataRange().getValues();
  const h = rdata[0];
  const col = function (name) { return h.indexOf(name); };
  const visitCounts = computeVisitCounts(h, rdata.slice(1));
  const list = [];
  for (let i = 1; i < rdata.length; i++) {
    const r = rdata[i];
    if (r[col('ステータス')] !== '予約済') continue;
    if (formatDate(r[col('受け取り日')]) !== dateStr) continue;
    list.push({
      visit: visitCounts[i - 1],
      id: r[col('予約ID')],
      shift: r[col('便')],
      name: r[col('お名前')],
      phone: normalizePhoneFromSheet(r[col('電話番号')]),
      qty: Number(r[col('個数')]),
      pickup: col('来店予定時刻') >= 0 ? String(r[col('来店予定時刻')] || '') : '',
      note: col(NOTE_COLUMN) >= 0 ? String(r[col(NOTE_COLUMN)] || '') : '',
      handed: col('お渡し日時') >= 0 ? String(r[col('お渡し日時')] || '') : '',
      at: r[col('予約日時')]
    });
  }
  const shiftOrder = shifts.map(function (s) { return s['便名']; });
  list.sort(function (a, b) {
    const d = shiftOrder.indexOf(a.shift) - shiftOrder.indexOf(b.shift);
    if (d !== 0) return d;
    // 同じ便の中では、来店予定時刻が早い順（未指定は最後）
    const ka = a.pickup ? ('0' + a.pickup).slice(-5) : '99:99';
    const kb = b.pickup ? ('0' + b.pickup).slice(-5) : '99:99';
    if (ka !== kb) return ka < kb ? -1 : 1;
    return String(a.at) < String(b.at) ? -1 : 1;
  });

  // ---- 表を組み立てる（7列）----
  const out = [];
  const pad = function (arr) { while (arr.length < 11) arr.push(''); return arr; };
  const styles = { titles: [], headers: [], totals: [] };   // 行番号（シート上）を記録
  const base = 2;                                           // 2行目から書き始める

  const totalQty = list.reduce(function (a, r) { return a + r.qty; }, 0);

  out.push(pad(['■ 便ごとの集計']));
  styles.titles.push(base + out.length - 1);
  out.push(pad(['便', '開始時刻', '予約本数', '残り本数', '上限本数']));
  styles.headers.push(base + out.length - 1);

  shifts.forEach(function (s, idx) {
    const name = s['便名'];
    const qty = list.filter(function (r) { return r.shift === name; }).reduce(function (a, r) { return a + r.qty; }, 0);
    const remaining = stockRow ? Number(stockRow[1 + idx * 2]) : Number(s['上限本数']);
    const limit = stockRow ? Number(stockRow[2 + idx * 2]) : Number(s['上限本数']);
    out.push(pad([name, formatTime(s['開始時刻']), qty, remaining, limit]));
  });
  out.push(pad(['合計', '', totalQty, '', '']));
  styles.totals.push(base + out.length - 1);

  out.push(pad([]));
  out.push(pad(['■ 予約一覧（' + list.length + '件）']));
  styles.titles.push(base + out.length - 1);
  out.push(pad(['便', '開始時刻', '来店予定', 'お名前', '電話番号', '個数', '予約番号', '予約日時', '受け渡し', '取り置きメモ', '来店回数']));
  styles.headers.push(base + out.length - 1);

  if (list.length === 0) {
    out.push(pad(['この日の予約はありません']));
  } else {
    list.forEach(function (r) {
      const sIdx = shiftOrder.indexOf(r.shift);
      const start = sIdx >= 0 ? formatTime(shifts[sIdx]['開始時刻']) : '';
      let at = r.at;
      if (at instanceof Date) at = Utilities.formatDate(at, 'Asia/Tokyo', 'MM/dd HH:mm');
      out.push(pad([r.shift, start, r.pickup ? r.pickup + 'ごろ' : '指定なし（' + NO_PICKUP_DEADLINE + 'まで）', r.name, r.phone, r.qty, r.id, String(at), r.handed ? '渡し済 ' + r.handed.slice(-5) : '', r.note, visitLabel(r.visit)]));
    });
  }

  // ---- 書き込み ----
  sh.getRange('A1').setValue('受け取り日').setFontWeight('bold');
  // B1は日付専用にする → ダブルクリックでミニカレンダーが出て、日付を選べる
  const dateRule = SpreadsheetApp.newDataValidation()
    .requireDate()
    .setAllowInvalid(false)
    .setHelpText('日付を選んでください（ダブルクリックでカレンダーが出ます）')
    .build();
  sh.getRange('B1').setDataValidation(dateRule)
    .setNumberFormat('yyyy-mm-dd').setFontWeight('bold').setHorizontalAlignment('left')
    .setBackground('#fff8e1');
  sh.getRange('C1').setValue('← 黄色いセルをダブルクリックするとカレンダーが出ます。日付を選ぶと、その日の予約が表示されます（今日に戻すときはメニュー「予約管理」から）')
    .setFontColor('#888888');

  const maxRows = sh.getMaxRows();
  const maxCols = sh.getMaxColumns();
  if (maxRows > 1) sh.getRange(2, 1, maxRows - 1, maxCols).clear();

  const rng = sh.getRange(base, 1, out.length, 11);
  sh.getRange(base, 2, out.length, 2).setNumberFormat('@');   // 開始時刻・来店予定は文字列
  sh.getRange(base, 5, out.length, 1).setNumberFormat('@');   // 電話番号は文字列（先頭の0を残す）
  rng.setValues(out);
  [90, 90, 100, 130, 130, 60, 190, 120, 100, 260, 80].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });

  styles.titles.forEach(function (r) { sh.getRange(r, 1, 1, 11).setFontWeight('bold').setFontSize(12); });
  styles.headers.forEach(function (r) { sh.getRange(r, 1, 1, 11).setBackground('#e8f5e9').setFontWeight('bold'); });
  styles.totals.forEach(function (r) { sh.getRange(r, 1, 1, 11).setFontWeight('bold').setBackground('#f5f5f5'); });

  // 予約シートの「来店回数」列も、いまの数え方に更新しておく（失敗しても一覧の表示には影響しない）
  try { writeVisitCounts(rdata, visitCounts); } catch (e) {}
}

/* =========================================================
 * LINE Messaging API
 * =======================================================*/

function pushLineMessage(userId, text) {
  if (String(userId).indexOf(TC_PREFIX) === 0) return;   // テーブルチェックから取り込んだ予約（LINEとつながっていない）には送らない
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + CHANNEL_ACCESS_TOKEN
    },
    payload: JSON.stringify({
      to: userId,
      messages: [{ type: 'text', text: text }]
    })
  });
}


// ---- 電話の取り置き（明太フランスを含まない予約。メモ帳としてiPadで管理する） ----
//  「電話取り置き」シートに1行ずつ記録。明太フランスの在庫・本数・1人3本のルールには関係しない。

const SHEET_HOLD_NAME = '電話取り置き';
const HOLD_HEADERS = ['取り置きID', '受け取り日', 'お名前', '電話番号', '内容', '来店予定時刻', 'お渡し日時', '登録日時', '状態'];
const HOLD_NAME_MAX = 30;

function ensureHoldSheet() {
  let sh = SS.getSheetByName(SHEET_HOLD_NAME);
  if (!sh) {
    sh = SS.insertSheet(SHEET_HOLD_NAME);
    sh.getRange(1, 1, 1, HOLD_HEADERS.length).setValues([HOLD_HEADERS]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('@');
    sh.getRange('D:D').setNumberFormat('@');
    sh.getRange('F:H').setNumberFormat('@');
    sh.setColumnWidth(5, 320);
  }
  return sh;
}

function holdCell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
  return v === undefined || v === null ? '' : String(v);
}

// 指定日の取り置き（有効なもの）を、来店予定の時間順に返す
function listHolds(dateStr) {
  const sh = SS.getSheetByName(SHEET_HOLD_NAME);
  if (!sh || sh.getLastRow() < 2) return [];
  const data = sh.getRange(2, 1, sh.getLastRow() - 1, HOLD_HEADERS.length).getValues();
  const out = [];
  data.forEach(function (r) {
    if (holdCell_(r[8]) !== '有効') return;
    if (formatDate(holdCell_(r[1])) !== dateStr) return;
    out.push({
      id: holdCell_(r[0]),
      name: holdCell_(r[2]),
      phone: normalizePhoneFromSheet(holdCell_(r[3])),
      note: holdCell_(r[4]),
      pickup: holdCell_(r[5]),
      handedAt: holdCell_(r[6])
    });
  });
  out.sort(function (a, b) {
    const ka = a.pickup ? ('0' + a.pickup).slice(-5) : '99:99';
    const kb = b.pickup ? ('0' + b.pickup).slice(-5) : '99:99';
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.name < b.name ? -1 : 1;
  });
  return out;
}

function staffHoldAdd(pin, date, name, note, pickup, phone) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };

  const today = formatDate(new Date());
  date = String(date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { success: false, error: '日付がわかりません。画面を更新してください' };
  if (date < today) return { success: false, error: '過去の日付には取り置きを追加できません' };
  const v = validateHoldFields_(name, note, pickup, phone);
  if (v.error) return { success: false, error: v.error };
  name = v.name; note = v.note; pickup = v.pickup; phone = v.phone;

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureHoldSheet();
    let id = '';
    do {
      id = 'H' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyMMddHHmmss') + Math.floor(Math.random() * 900 + 100);
    } while (findHoldRow_(sh, id));
    const now = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
    const row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, HOLD_HEADERS.length).setNumberFormat('@').setValues([[id, date, name, phone, note, pickup, '', now, '有効']]);
    return { success: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

// 取り置きの入力チェック（追加・書き直しで共通）
function validateHoldFields_(name, note, pickup, phone) {
  name = String(name || '').trim();
  note = String(note || '').trim();
  pickup = String(pickup || '').trim();
  phone = String(phone || '').replace(/[^0-9]/g, '');
  if (!name) return { error: 'お名前を入力してください' };
  if (name.length > HOLD_NAME_MAX) return { error: 'お名前は' + HOLD_NAME_MAX + '文字以内で入力してください' };
  if (!note) return { error: '取り置きの内容を入力してください' };
  if (note.length > NOTE_MAX_LENGTH) return { error: '内容は' + NOTE_MAX_LENGTH + '文字以内で入力してください（いま' + note.length + '文字）' };
  if (pickup && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(pickup)) return { error: '来店予定の時間の形式が正しくありません' };
  if (pickup) pickup = ('0' + pickup).slice(-5);
  if (phone.length > 11) return { error: '電話番号が長すぎます' };
  return { name: name, note: note, pickup: pickup, phone: phone };
}

// 取り置きの内容（お名前・内容・来店予定・電話）を書き直す。日付とお渡しの状態は変えない
function staffHoldEdit(pin, holdId, name, note, pickup, phone) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };
  const v = validateHoldFields_(name, note, pickup, phone);
  if (v.error) return { success: false, error: v.error };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureHoldSheet();
    const row = findHoldRow_(sh, holdId);
    if (!row) return { success: false, error: '取り置きが見つかりません。画面を更新してください' };
    if (holdCell_(sh.getRange(row, 9).getValue()) !== '有効') return { success: false, error: 'この取り置きはすでに削除されています。画面を更新してください' };
    if (formatDate(holdCell_(sh.getRange(row, 2).getValue())) < formatDate(new Date())) {
      return { success: false, error: '過去の日付の取り置きは書き直せません' };
    }
    sh.getRange(row, 3, 1, 4).setNumberFormat('@').setValues([[v.name, v.phone, v.note, v.pickup]]);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

// 取り置きの行を探す（見つからなければ null）
function findHoldRow_(sh, holdId) {
  if (sh.getLastRow() < 2) return null;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(holdId)) return i + 2;
  }
  return null;
}

function staffHoldHandover(pin, holdId, undo) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureHoldSheet();
    const row = findHoldRow_(sh, holdId);
    if (!row) return { success: false, error: '取り置きが見つかりません。画面を更新してください' };
    if (holdCell_(sh.getRange(row, 9).getValue()) !== '有効') return { success: false, error: 'この取り置きはすでに削除されています。画面を更新してください' };
    if (formatDate(holdCell_(sh.getRange(row, 2).getValue())) !== formatDate(new Date())) {
      return { success: false, error: 'お渡しの操作は、今日の取り置きだけでできます' };
    }
    const cell = sh.getRange(row, 7);
    if (undo) {
      cell.setValue('');
    } else {
      if (holdCell_(cell.getValue())) return { success: false, error: 'すでにお渡し済みです。画面を更新してください' };
      cell.setNumberFormat('@').setValue(Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm'));
    }
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

// 取り置きを消す（シートには「削除済」として残るので、必要なら手で戻せる）
function staffHoldDelete(pin, holdId) {
  const auth = checkStaffPin(pin);
  if (!auth.ok) return { success: false, error: auth.error, badPin: !!auth.badPin, locked: !!auth.locked };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureHoldSheet();
    const row = findHoldRow_(sh, holdId);
    if (!row) return { success: false, error: '取り置きが見つかりません。画面を更新してください' };
    if (holdCell_(sh.getRange(row, 7).getValue())) return { success: false, error: 'お渡し済みの取り置きは消せません。先にお渡し済みを取り消してください' };
    sh.getRange(row, 9).setValue('削除済');
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}


// ---- テーブルチェックの予約の取り込み ---------------------------------
//  使い方：テーブルチェックの「CSV」で書き出したファイルを、スプレッドシートに
//  「ファイル → インポート → アップロード → 新しいシートを挿入」で入れる（何日分でも、1日1ファイルずつ）。
//  そのあとメニュー「予約管理 → テーブルチェックの予約を取り込む」を実行する。
//  ・取り込んだ予約は、LINEにはつながらない予約として入る（キャンセルなどのLINE通知は行かない）
//  ・その日の新システムの在庫（残り）は、すべて0にする（二重に売らないため）
//  ・同じ予約を2回取り込んでも、重複しない（予約IDで判定）
//  ・キャンセル済みの予約は取り込まない

const TC_PREFIX = 'TC_';

// 取り込み前のシートか（A1が「予約」で、2行目あたりに「予約ID」の見出しがある）
function isTableCheckSheet_(sh) {
  if (sh.getName().indexOf('取込済_') === 0) return false;
  const last = Math.min(sh.getLastRow(), 4), cols = sh.getLastColumn();
  if (last < 2 || cols < 10) return false;
  const top = sh.getRange(1, 1, last, Math.min(cols, 12)).getValues();
  for (let i = 0; i < top.length; i++) {
    if (top[i].indexOf('予約ID') >= 0 && top[i].indexOf('予約時間') >= 0) return true;
  }
  return false;
}

function tcCellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
  return v === undefined || v === null ? '' : String(v);
}

// 取り込み用の読み取り（シートの中身 → 予約のリスト）。シートには触らない。
// 17時以降・遅れての受け取りをにおわせるメモの目印（取り込み時に、メモの先頭につける）
const TC_LATE_FLAG = '【遅れて受け取りの可能性・自動キャンセル表示になっても取り置き】';
const TC_LATE_RE = /(1[89]|2[0-3])\s*(時|[:：])|17\s*(時|[:：])\s*(\d+\s*分?)?\s*(以降|を?過ぎ|すぎ|頃|ごろ|-|－|〜|~|から)|遅れ|夕方|仕事(終わり|帰り|後)/;

function parseTableCheckValues(values, shifts) {
  let hi = -1;
  for (let i = 0; i < Math.min(values.length, 5); i++) {
    if (values[i].indexOf('予約ID') >= 0) { hi = i; break; }
  }
  if (hi < 0) return { records: [], skipped: [], errors: ['見出し行（予約ID）が見つかりません'] };
  const h = values[hi];
  const c = function (n) { return h.indexOf(n); };
  // 読み仮名の列（「氏 (あ·ア·A)」「名 (あ·ア·A)」。漢字の列は除く）
  const findKanaCol = function (lead) {
    for (let k = 0; k < h.length; k++) {
      const t = String(h[k]);
      if (t.indexOf(lead + ' (') === 0 && t.indexOf('漢字') < 0) return k;
    }
    return -1;
  };
  const kanaSeiCol = findKanaCol('氏'), kanaMeiCol = findKanaCol('名');
  const need = ['予約ID', '予約時間', '名前', '電話', '注文', 'ステータス'];
  const miss = need.filter(function (n) { return c(n) < 0; });
  if (miss.length) return { records: [], skipped: [], errors: ['必要な列がありません：' + miss.join('、')] };

  const shiftByTime = {};
  shifts.forEach(function (s) {
    const t = formatTime(s['開始時刻']).replace(/^0/, '');
    shiftByTime[t] = s['便名'];
  });

  const records = [], skipped = [], errors = [];
  for (let i = hi + 1; i < values.length; i++) {
    const r = values[i];
    const id = tcCellText_(r[c('予約ID')]).trim();
    if (!id) continue;
    const status = tcCellText_(r[c('ステータス')]).trim();
    if (status.indexOf('キャンセル') >= 0 || status.indexOf('ノーショー') >= 0 || status.indexOf('無断') >= 0) {
      skipped.push({ id: id, reason: status });
      continue;
    }
    const when = tcCellText_(r[c('予約時間')]).trim();
    const m = when.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
    if (!m) { errors.push(id + '：予約時間が読めません（' + when + '）'); continue; }
    const date = m[1] + '-' + m[2] + '-' + m[3];
    const tm = Number(m[4]) + ':' + m[5];
    const shift = shiftByTime[tm];
    if (!shift) { errors.push(id + '：' + date + ' ' + tm + ' に合う便がありません'); continue; }
    let qty = 0;
    const order = tcCellText_(r[c('注文')]);
    const re = /(\d+)\s*[×x]/g;
    let mm;
    while ((mm = re.exec(order)) !== null) qty += Number(mm[1]);
    if (!qty) { errors.push(id + '：注文の本数が読めません（' + order + '）'); continue; }

    const kj = (c('氏 (漢字)') >= 0 ? tcCellText_(r[c('氏 (漢字)')]).trim() : '') + (c('名 (漢字)') >= 0 ? tcCellText_(r[c('名 (漢字)')]).trim() : '');
    // お名前：読み仮名（氏・名）をカタカナにして使う。カタカナにできない（漢字や英字が混ざる）ときは、漢字のお名前
    const kanaName = toKatakanaName_(
      (kanaSeiCol >= 0 ? tcCellText_(r[kanaSeiCol]).trim() : '') + ' ' + (kanaMeiCol >= 0 ? tcCellText_(r[kanaMeiCol]).trim() : ''));
    const plain = tcCellText_(r[c('名前')]).trim();
    const name = kanaName || toKatakanaName_(plain) || kj || plain;   // 読み仮名 → ひらがなのお名前 → 漢字
    const phone = normalizePhoneFromSheet(tcCellText_(r[c('電話')]));

    // お客さんが予約のときに書いたメッセージ（定型の「質問・回答」の行は除く）
    let memo = '';
    if (c('予約メモ') >= 0) {
      memo = tcCellText_(r[c('予約メモ')])
        .replace(/質問\d+[:：][\s\S]*?回答\d+[:：][^\n]*/g, '')   // 定型の「質問N: … 回答N: …」は除く
        .replace(/お客様による変更[^\n]*/g, '')                    // システムが付ける「お客様による変更 (日時)」は除く
        .split(/\r?\n/)
        .filter(function (ln) { return ln.trim(); })
        .join(' ').trim();
    }
    if (memo) {
      // 17時以降・遅れての受け取りの可能性があるメモには、目印をつける
      const flag = TC_LATE_RE.test(memo) ? TC_LATE_FLAG : '';
      memo = flag + ('お客さんより：' + memo).slice(0, NOTE_MAX_LENGTH - flag.length);
    }

    const created = c('作成日') >= 0 ? tcCellText_(r[c('作成日')]).trim() : '';
    records.push({ id: id, date: date, shift: shift, qty: qty, name: name, phone: phone, memo: memo, created: created });
  }
  return { records: records, skipped: skipped, errors: errors };
}

// 予約シートに書き込む。同じ予約IDは飛ばす。その日の在庫（残り）は0にする。
function writeTableCheckRecords(records) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const shifts = getShiftSettings();
    const pickupCol = getOrAddReserveColumn('来店予定時刻');
    const noteCol = getOrAddReserveColumn(NOTE_COLUMN);
    const lastCol = SHEET_RESERVE.getLastColumn();
    const h = SHEET_RESERVE.getRange(1, 1, 1, lastCol).getValues()[0];
    const col = function (n) { return h.indexOf(n); };
    const existing = {};
    const allVals = SHEET_RESERVE.getDataRange().getValues();
    allVals.forEach(function (r, ri) { existing[String(r[col('予約ID')])] = ri + 1; });   // 予約ID → 行番号

    const rows = [], perDate = {}, dup = [];
    let updated = 0;
    records.forEach(function (x) {
      const rid = 'TC-' + x.id;
      if (existing[rid]) {
        dup.push(x.id);
        // すでに取り込み済み：お名前（カタカナ化）と、お客さんのメモを新しい内容にそろえる
        // ・お渡し済み・キャンセル済の行は触らない
        // ・メモは、空か「お客さんより：」で始まるもの（スタッフが書き足していないもの）だけ更新
        const ri = existing[rid] - 1;
        const row = allVals[ri];
        if (!row || typeof existing[rid] !== 'number') return;
        if (row[col('ステータス')] !== '予約済') return;
        let changed = false;
        if (x.name && String(row[col('お名前')]) !== x.name) {
          SHEET_RESERVE.getRange(ri + 1, col('お名前') + 1).setValue(x.name); changed = true;
        }
        const oldMemo = String(row[noteCol - 1] || '');
        if (x.memo && oldMemo !== x.memo && (oldMemo === '' || oldMemo.indexOf('お客さんより：') === 0 || oldMemo.indexOf(TC_LATE_FLAG) === 0)) {
          SHEET_RESERVE.getRange(ri + 1, noteCol).setValue(x.memo); changed = true;
        }
        if (changed) updated++;
        return;
      }
      existing[rid] = true;
      const row = new Array(lastCol).fill('');
      row[col('予約ID')] = rid;
      row[col('LINE_userId')] = TC_PREFIX + x.id;
      row[col('お名前')] = x.name;
      row[col('電話番号')] = x.phone;
      row[col('便')] = x.shift;
      row[col('個数')] = x.qty;
      row[col('受け取り日')] = x.date;
      row[col('予約日時')] = x.created ? x.created.replace(/-/g, '/') + (x.created.length <= 16 ? ':00' : '') : Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');
      row[col('ステータス')] = '予約済';
      row[pickupCol - 1] = '';
      row[noteCol - 1] = x.memo;
      rows.push(row);
      if (!perDate[x.date]) perDate[x.date] = {};
      perDate[x.date][x.shift] = (perDate[x.date][x.shift] || 0) + x.qty;
    });

    if (rows.length) {
      const start = SHEET_RESERVE.getLastRow() + 1;
      SHEET_RESERVE.getRange(start, col('電話番号') + 1, rows.length, 1).setNumberFormat('@');
      SHEET_RESERVE.getRange(start, pickupCol, rows.length, 1).setNumberFormat('@');
      SHEET_RESERVE.getRange(start, 1, rows.length, lastCol).setValues(rows);
    }
    // 在庫：取り込んだ日は、新システムの残りをすべて0にする
    Object.keys(perDate).forEach(function (d) {
      const st = getOrCreateStockRow(d);
      shifts.forEach(function (s, idx) { SHEET_STOCK.getRange(st.rowIndex, 1 + idx * 2 + 1).setValue(0); });
    });
    return { added: rows.length, duplicates: dup, updated: updated, perDate: perDate };
  } finally {
    lock.releaseLock();
  }
}

function menuImportTableCheck() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = ss.getSheets().filter(isTableCheckSheet_);
  if (!sheets.length) {
    ui.alert('取り込むシートが見つかりません',
      'テーブルチェックのCSVを、先にスプレッドシートに入れてください。\n「ファイル → インポート → アップロード」で、場所は「新しいシートを挿入」を選びます。', ui.ButtonSet.OK);
    return;
  }
  const ok = ui.alert('テーブルチェックの予約を取り込みますか？',
    sheets.length + ' シートを取り込みます。\n・取り込んだ日の、新システムの残り枠は0にします\n・キャンセル済みの予約は取り込みません\n・同じ予約を2回取り込んでも、重複しません（お名前・お客さんのメモだけ最新にそろえます）', ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;

  const shifts = getShiftSettings();
  const msgs = [];
  let total = 0;
  sheets.forEach(function (sh) {
    const parsed = parseTableCheckValues(sh.getDataRange().getValues(), shifts);
    if (parsed.errors.length && !parsed.records.length) {
      msgs.push('【' + sh.getName() + '】取り込めません：' + parsed.errors.join(' / '));
      return;
    }
    const w = writeTableCheckRecords(parsed.records);
    total += w.added;
    const dates = Object.keys(w.perDate).sort().map(function (d) {
      const o = w.perDate[d];
      return d + '（' + Object.keys(o).map(function (k) { return k + o[k] + '本'; }).join('・') + '）';
    });
    msgs.push('【' + sh.getName() + '】' + w.added + '件を取り込み。' + (dates.length ? dates.join('、') : '') +
      (w.duplicates.length ? '\n  すでに取り込み済み：' + w.duplicates.length + '件（うちお名前・メモを更新：' + (w.updated || 0) + '件）' : '') +
      (parsed.skipped.length ? '\n  キャンセル済みで飛ばした：' + parsed.skipped.length + '件' : '') +
      (parsed.errors.length ? '\n  読めずに飛ばした：' + parsed.errors.join(' / ') : ''));
    if (!parsed.errors.length) sh.setName('取込済_' + sh.getName());
  });
  safeRefreshDailyView();
  ui.alert('取り込みが終わりました（合計 ' + total + ' 件）', msgs.join('\n\n') + '\n\n※読めずに飛ばしたものがあるシートは、名前を変えずに残してあります。', ui.ButtonSet.OK);
}