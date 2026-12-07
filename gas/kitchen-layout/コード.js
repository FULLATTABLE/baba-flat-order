/**
 * ② 坂下一丁目 厨房レイアウト — GitHub Pages版の同期バックエンド
 *
 * これは Google Apps Script のコードです。使い方:
 *   1) このコードを、紐付けたいスプレッドシートの「拡張機能→Apps Script」から貼り付ける
 *      (スプレッドシートに紐づく「コンテナバインドスクリプト」にすること — 下の
 *      電気容量確認表の自動生成は、紐づいたスプレッドシートに書き込む仕組みのため)
 *   2) スクリプトプロパティ「ACCESS_TOKEN」に自分だけの合言葉を設定する(第三者に推測されにくい文字列推奨)
 *   3) 「デプロイ」→「新しいデプロイ」
 *        種類の選択: 「ウェブアプリ」
 *        実行するユーザー: 「自分」
 *        アクセスできるユーザー: 「全員」
 *      → デプロイすると /exec で終わるURLが発行される(これがGAS_URL)
 *   4) floorplan.html(index.html)側の GAS_URL / GAS_TOKEN に、発行されたURLと
 *      手順2の合言葉をそれぞれ貼る
 *
 * レイアウトの生データ自体は PropertiesService(スクリプトに紐づく小さなキー/値
 * ストレージ)に保存する。それに加えて、保存されるたびに紐付けたスプレッドシートの
 * 「電気容量確認表」タブへ、現在レイアウトに置かれている機器の一覧表(ゾーン・寸法・
 * 容量kW・電源区分など)を自動で書き出す — レイアウトツールでドラッグや機器の追加/
 * 削除をするたびに、このシートが自動更新される。
 *
 * 注意:
 *  - コードを変更して再デプロイする場合は「デプロイを管理」→ 既存のデプロイの
 *    鉛筆アイコン →「新しいバージョン」を選ぶこと。「新しいデプロイ」を選ぶとURLが
 *    変わってしまい、index.html側のGAS_URLも書き換えが必要になる。
 *  - 「電気容量確認表」タブは毎回まるごと再生成されるため、手動で書き込んだ内容は
 *    次の同期で上書きされる。恒久的に残したい内容は別のタブに書くこと。
 *  - このBASE_CATALOGは floorplan.html の EQUIPMENT配列(位置を保存する39個の
 *    備品)の仕様(名称・寸法・kW等)を写したもの。floorplan.html側でこれらの備品の
 *    仕様を変更した場合は、このBASE_CATALOGも合わせて手動で更新すること(順序は
 *    index番号で対応しているため、並び順は絶対に変えないこと)。
 */

// 合言葉はコードに書かず、スクリプトプロパティ「ACCESS_TOKEN」から読む
// （プロジェクトの設定 → スクリプト プロパティ で設定。画面側の GAS_TOKEN と同じ値にする）
var ACCESS_TOKEN = PropertiesService.getScriptProperties().getProperty("ACCESS_TOKEN") || "";

var PROP_KEY = "flat_layout_state_v1";
var SHEET_NAME = "電気容量確認表";

/** スマホ/PC側が読み込むとき(GET) */
function doGet(e) {
  if (!checkToken_(e, null)) {
    return jsonOutput_({ error: "unauthorized" });
  }
  var raw = PropertiesService.getScriptProperties().getProperty(PROP_KEY);
  var data = raw ? JSON.parse(raw) : null;
  return jsonOutput_({ ok: true, data: data });
}

/** スマホ/PC側が保存するとき(POST) */
function doPost(e) {
  var body = null;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOutput_({ error: "invalid_json" });
  }
  if (!checkToken_(e, body)) {
    return jsonOutput_({ error: "unauthorized" });
  }
  if (!body || typeof body.data !== "object" || body.data === null) {
    return jsonOutput_({ error: "missing_data" });
  }
  PropertiesService.getScriptProperties().setProperty(PROP_KEY, JSON.stringify(body.data));
  try {
    rebuildCapacitySheet_(body.data);
  } catch (sheetErr) {
    // シートへの書き出しが何らかの理由で失敗しても、レイアウトの保存自体(同期の本体)は
    // 成功させる — layout/stateの保存を失わないことを優先する。原因調査用にログだけ残す
    // (Apps Scriptエディタの左側「実行」から直近の実行ログで確認できる)
    console.error("rebuildCapacitySheet_ failed: " + (sheetErr && sheetErr.stack ? sheetErr.stack : sheetErr));
  }
  return jsonOutput_({ ok: true });
}

/**
 * 手動テスト用。Apps Scriptエディタの関数選択ドロップダウンで
 * 「testBuildSheet」を選んで実行(▶)すれば、今保存されている最新のレイアウトから
 * 「電気容量確認表」タブを強制的に作り直せる。まだ一度も同期していない場合は
 * BASE_CATALOGの初期値だけで表が作られる。エラーが出た場合はその内容がそのまま
 * 画面に表示されるので、原因調査に使える。
 */
function testBuildSheet() {
  var raw = PropertiesService.getScriptProperties().getProperty(PROP_KEY);
  var data = raw ? JSON.parse(raw) : null;
  rebuildCapacitySheet_(data);
  return "done. raw data present: " + (!!raw);
}

/** GET は ?token=... のクエリ、POST は本文JSONの token フィールドで確認する */
function checkToken_(e, parsedBody) {
  var t = "";
  if (e && e.parameter && e.parameter.token) {
    t = e.parameter.token;
  } else if (parsedBody && parsedBody.token) {
    t = parsedBody.token;
  }
  return !!ACCESS_TOKEN && t === ACCESS_TOKEN;
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ========================================================================
// 電気容量確認表の自動生成
// ========================================================================

// floorplan.html の EQUIPMENT配列(先頭39個・位置保存の対象)の仕様を写したもの。
// 並び順はEQUIPMENT配列のindexと一致させること(途中への挿入・削除は不可)。
var BASE_CATALOG = [
  {"name": "コールドテーブル150(仕込み台・固定)", "w": 1500, "d": 600, "h": 800, "defaultZone": "A", "status": "confirmed", "util": ["power"], "kw": 0.25, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "ミキサー(愛工舎 マイティE90)", "w": 700, "d": 900, "h": 1000, "defaultZone": "A", "status": "estimate", "util": ["power"], "kw": 4.4, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "シンク", "w": 750, "d": 600, "h": 850, "defaultZone": "A", "status": "estimate", "util": ["water", "drain"], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "粉置き場(シェルフ)", "w": 900, "d": 500, "h": 1800, "defaultZone": "A", "status": "estimate", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "粉計量機", "w": 400, "d": 600, "h": 450, "defaultZone": "A", "status": "confirmed", "util": ["power"], "kw": 0.1, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "番重置き場①(仕込み場付近)", "w": 400, "d": 600, "h": 600, "defaultZone": "A", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "分割機(レオン VX701-Aタイプ・フレックスデバイダー)", "w": 1324, "d": 1790, "h": 2080, "defaultZone": "B", "status": "estimate", "util": ["power"], "kw": 0.99, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 90},
  {"name": "丸め機(レオン PR101・パンチラウンダー)", "w": 830, "d": 2046, "h": 1260, "defaultZone": "B", "status": "estimate", "util": ["power", "air"], "kw": 1.13, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 90},
  {"name": "ミニモルダー(愛工舎)", "w": 500, "d": 900, "h": 1200, "defaultZone": "B", "status": "estimate", "util": ["power"], "kw": 0.06, "kwConfirmed": true, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "ドウコン(愛工舎 ドウレック・A-DPII-3222A)", "w": 770, "d": 1190, "h": 1950, "defaultZone": "C", "status": "confirmed", "util": ["power"], "kw": 1.21, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "コールドテーブル180①(面台作業)", "w": 1800, "d": 600, "h": 800, "defaultZone": "C", "status": "confirmed", "util": ["power"], "kw": 0.25, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "リターダー", "w": 820, "d": 1210, "h": 2000, "defaultZone": "C", "status": "confirmed", "util": ["power"], "kw": 0.8, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "コールドテーブル180②(+リバースシーター)", "w": 1800, "d": 900, "h": 800, "defaultZone": "D", "status": "confirmed", "util": ["power"], "kw": 1.0, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "使用時はシーター羽根が全幅2320mmまで展開(テーブル右端から右へ520mmはみ出し)", "rot": 0},
  {"name": "6ドア縦型冷蔵庫(既存)", "w": 1800, "d": 800, "h": 1900, "defaultZone": "E", "status": "estimate", "util": ["power"], "kw": 0.5, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "オーブン(エコノ 10枚差し)①", "w": 1200, "d": 1100, "h": 1700, "defaultZone": "DOCK", "status": "estimate", "util": ["power", "water", "drain"], "kw": 15.0, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "オーブン(エコノ 10枚差し)②", "w": 1200, "d": 1100, "h": 1700, "defaultZone": "DOCK", "status": "estimate", "util": ["power", "water", "drain"], "kw": 15.0, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "番重置き場②(オーブン付近)", "w": 400, "d": 600, "h": 600, "defaultZone": "F", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "番重置き場③(オーブン付近)", "w": 400, "d": 600, "h": 600, "defaultZone": "F", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "番重洗浄機(タニコー TDWG-A4DB3・ガス式)", "w": 600, "d": 660, "h": 1390, "defaultZone": "G", "status": "confirmed", "util": ["water", "drain", "power", "gas"], "kw": 1.7, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": true, "remark": "ガスブースター内蔵の小型ドアタイプ洗浄機(電気容量削減目的で電気式から変更)。ガス消費量は都市ガス8,000kcal/h(LPG0.66kg/h)相当(合計kWには含めず)。ガス配管(給排気含む)が別途必要。ラックサイズが番重の実寸に収まるかは要メーカー確認。", "rot": 0},
  {"name": "番重置き場④(洗浄機付近)", "w": 400, "d": 600, "h": 600, "defaultZone": "G", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "番重置き場⑤(洗浄機付近)", "w": 400, "d": 600, "h": 600, "defaultZone": "G", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "分割機(オシキリ DQS2/4・2/4ポケット切替)", "w": 740, "d": 1400, "h": 1555, "defaultZone": "DOCK", "status": "confirmed", "util": ["power"], "kw": 1.9, "kwConfirmed": false, "power": "doryoku", "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "丸め機(オシキリ RVS・円筒型ラウンダ)", "w": 800, "d": 800, "h": 1521, "defaultZone": "DOCK", "status": "confirmed", "util": ["power", "air"], "kw": 0.81, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "急速凍結庫(BF-K120)", "w": 745, "d": 800, "h": 1890, "defaultZone": "E", "status": "confirmed", "util": ["power"], "kw": 1.082, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "人(通行確認用)①", "w": 500, "d": 500, "h": 1700, "defaultZone": "FREE", "status": "ref", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "人(通行確認用)②", "w": 500, "d": 500, "h": 1700, "defaultZone": "FREE", "status": "ref", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "柱①(構造・位置目安)", "w": 450, "d": 450, "h": 2300, "defaultZone": "FREE", "status": "approx", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "柱②(構造・位置目安)", "w": 450, "d": 450, "h": 2300, "defaultZone": "FREE", "status": "approx", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "天板ラック①", "w": 400, "d": 600, "h": 1700, "defaultZone": "F", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "天板ラック②", "w": 400, "d": 600, "h": 1700, "defaultZone": "F", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "作業台600×900", "w": 600, "d": 900, "h": 800, "defaultZone": "H", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "壁(50cm)", "w": 500, "d": 100, "h": 2300, "defaultZone": "DOCK", "status": "confirmed", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "壁(100cm)", "w": 1000, "d": 100, "h": 2300, "defaultZone": "DOCK", "status": "confirmed", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "", "rot": 0},
  {"name": "キューブエア①(愛工舎 CBA5.0406)", "w": 800, "d": 855, "h": 625, "defaultZone": "F", "status": "confirmed", "util": ["power"], "kw": 7.8, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "キューブエア②(愛工舎 CBA5.0406)", "w": 800, "d": 855, "h": 625, "defaultZone": "F", "status": "confirmed", "util": ["power"], "kw": 7.8, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "キューブエア③(愛工舎 CBA5.0406・仮置き場)", "w": 800, "d": 855, "h": 625, "defaultZone": "DOCK", "status": "confirmed", "util": ["power"], "kw": 7.8, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "キューブエア④(愛工舎 CBA5.0406・仮置き場)", "w": 800, "d": 855, "h": 625, "defaultZone": "DOCK", "status": "confirmed", "util": ["power"], "kw": 7.8, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "", "rot": 0},
  {"name": "デッキオーブン(コンド 6枚差し・1段/愛工舎 CO1.1212)", "w": 1500, "d": 1905, "h": 610, "defaultZone": "F", "status": "confirmed", "util": ["power"], "kw": 10.9, "kwConfirmed": true, "power": "doryoku", "powerConfirmed": true, "remark": "架台(スタンド)等の付帯品は寸法に含まれていません。消費電力10.9kWはメーカー公式ページではなく販売店ページ(型式CO1.1212)経由の数値ですが、同シリーズ2段機(17.4kW)・3段機(26.1kW)が1段あたり8.7kWで一致しており、信頼度が高いと判断のうえ確認済み扱いとしています(2026-10-21)。", "rot": 0},
  {"name": "出荷棚(配送受け渡し用)", "w": 900, "d": 500, "h": 1800, "defaultZone": "L", "status": "new", "util": [], "kw": null, "kwConfirmed": false, "power": null, "powerConfirmed": false, "remark": "配送業者が製造エリアに立ち入らずに完成品を受け取れるよう新設したゾーンL(出荷置き場)の什器。ゾーニング/異物混入防止の観点から、梱包済み商品はスタッフが製造エリア側からここまで運ぶ運用を想定(2026-10-22)。", "rot": 0}
];

var ZONE_NAME = {
  "A": "仕込み・ミキシング", "B": "分割・丸め・成形", "C": "ドウコン・面台・リターダー(西壁)",
  "D": "コールドテーブル(最遠・西壁)", "E": "冷蔵保管(東壁)", "F": "焼成",
  "G": "番重洗浄・包装前処理", "H": "包装・出荷", "I": "トイレ(配管あり・現地確認済み)",
  "J": "更衣室(ロッカー8人分・入口直結)", "K": "休憩所(4人用)", "L": "出荷置き場(配送受け渡し用)",
  "DOCK": "仮置き場(比較用・オシキリ案)", "FREE": "通路(ゾーン枠外)"
};
var STATUS_LABEL = {"confirmed": "確定", "estimate": "目安", "new": "新規", "ref": "参考", "approx": "位置目安"};
var UTIL_LABEL = {"power": "電源", "water": "給水", "drain": "排水", "gas": "ガス", "air": "エア"};
var ZONE_DISPLAY_ORDER = ["A","B","C","D","E","F","G","H","I","J","K","L","FREE","DOCK"];

/** data = doPostで受け取った cloudPayload() 形式のオブジェクト */
function rebuildCapacitySheet_(data) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return; // スタンドアロン(非コンテナバインド)スクリプトでは書き込み先がない
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  } else {
    // sh.clear()は内容・書式はクリアするが、結合セル(merge)はそのまま残ることがある。
    // 前回と今回で行数が変わると、古い結合範囲と新しく書き込む範囲が重なってエラーに
    // なることがあるため、先に全セルの結合を解除しておく
    try { sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart(); } catch (e) { /* ignore */ }
  }
  sh.clear();

  var rows = collectRows_(data); // ゾーン順に並んだ行データの配列

  var headers = ["#", "機器名", "寸法 W×D×H (mm)", "ゾーン", "状態", "設備(配管・配線)",
                 "容量(kW)", "容量の確認状況", "電源区分", "概算アンペア(A)", "備考"];
  sh.getRange(1, 1, 1, headers.length).setValues([headers])
    .setFontWeight("bold").setBackground("#2B3A4A").setFontColor("#FFFFFF");
  sh.setFrozenRows(1);

  var out = [];
  var totalKw = 0, doryokuKw = 0;
  rows.forEach(function(r){
    out.push([r.num, r.name, r.dim, r.zoneTxt, r.statusTxt, r.utilTxt,
               (r.kw === null ? "" : r.kw), r.confirmTxt, r.powerTxt, (r.amp === null ? "" : r.amp), r.remark]);
    if (r.kw !== null && r.zone !== "DOCK"){
      totalKw += r.kw;
      if (r.isDoryoku) doryokuKw += r.kw;
    }
  });
  if (out.length){
    sh.getRange(2, 1, out.length, headers.length).setValues(out);
    sh.getRange(2, 7, out.length, 1).setNumberFormat('0.00"kW"');
    sh.getRange(2, 10, out.length, 1).setNumberFormat('0.0"A"');
  }

  var totalRow = out.length + 3;
  sh.getRange(totalRow, 1, 1, 6).merge()
    .setValue("合計使用電気容量(kW) ― 仮置き場(DOCK)の機器を除く")
    .setFontWeight("bold").setHorizontalAlignment("right");
  sh.getRange(totalRow, 7).setValue(Math.round(totalKw * 100) / 100)
    .setNumberFormat('0.00"kW"').setFontWeight("bold").setBackground("#E1EAF5");

  sh.getRange(totalRow + 1, 1, 1, 6).merge()
    .setValue("　うち動力(三相200V)分の小計").setHorizontalAlignment("right");
  sh.getRange(totalRow + 1, 7).setValue(Math.round(doryokuKw * 100) / 100)
    .setNumberFormat('0.00"kW"');

  sh.getRange(totalRow + 3, 1, 1, headers.length).merge()
    .setValue("この表は厨房レイアウトツール(GitHub Pages版)から自動生成されています。手動で編集しても" +
              "次回の同期で上書きされます。最終更新: " +
              Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd HH:mm"))
    .setFontColor("#5B6B7A").setFontLine("italic").setWrap(true);

  sh.setColumnWidths(1, 1, 36);
  sh.setColumnWidth(2, 260);
  sh.setColumnWidth(3, 120);
  sh.setColumnWidth(4, 190);
  sh.setColumnWidth(6, 110);
  sh.setColumnWidth(11, 220);
}

/** EQUIPMENTのbase(index参照)とextra(フルデータ)をマージして、ゾーン順に並んだ
 *  表示用の行データ配列を作る */
function collectRows_(data) {
  var items = []; // {num, name, w, d, h, rot, zone, status, util, kw, kwConfirmed, power, powerConfirmed, remark}

  var eq = (data && data.equipment) || {};
  var baseByIndex = {};
  if (Array.isArray(eq.base)){
    eq.base.forEach(function(p){
      if (p && typeof p.i === "number") baseByIndex[p.i] = p;
    });
  }
  BASE_CATALOG.forEach(function(cat, i){
    var pos = baseByIndex[i];
    var zone = (pos && typeof pos.zone === "string") ? pos.zone : cat.defaultZone;
    items.push({
      num: i + 1, name: cat.name, w: cat.w, d: cat.d, h: cat.h,
      rot: (pos ? pos.rot : cat.rot), zone: zone, status: cat.status, util: cat.util,
      kw: cat.kw, kwConfirmed: cat.kwConfirmed, power: cat.power,
      powerConfirmed: cat.powerConfirmed, remark: cat.remark
    });
  });
  if (Array.isArray(eq.extra)){
    eq.extra.forEach(function(p, j){
      if (!p || typeof p.name !== "string") return;
      items.push({
        num: "+" + (j + 1), name: p.name, w: p.w, d: p.d, h: p.h, rot: p.rot,
        zone: p.zone, status: p.status, util: Array.isArray(p.util) ? p.util : [],
        kw: (typeof p.kw === "number" ? p.kw : null), kwConfirmed: !!p.kwConfirmed,
        power: (p.power === "doryoku" ? "doryoku" : null), powerConfirmed: !!p.powerConfirmed,
        remark: "ウェブツールで追加された機器"
      });
    });
  }

  // ゾーン順(ZONE_DISPLAY_ORDER)で並べる。未知のゾーン名は末尾に回す
  items.sort(function(a, b){
    var ia = ZONE_DISPLAY_ORDER.indexOf(a.zone); if (ia < 0) ia = 999;
    var ib = ZONE_DISPLAY_ORDER.indexOf(b.zone); if (ib < 0) ib = 999;
    return ia - ib;
  });

  return items.map(function(it){
    var isDoryoku = it.power === "doryoku";
    var dim = it.w + "×" + it.d + "×" + it.h + (it.rot === 90 ? "(90°回転)" : "");
    var zoneTxt = it.zone + "・" + (ZONE_NAME[it.zone] || it.zone);
    var statusTxt = STATUS_LABEL[it.status] || it.status || "";
    var utilTxt = (it.util && it.util.length) ? it.util.map(function(u){ return UTIL_LABEL[u] || u; }).join("・") : "—";
    var confirmTxt = (it.kw === null) ? "—" : (it.kwConfirmed ? "仕様書で確認済み" : "同クラス目安(未確認)");
    var powerTxt;
    if (isDoryoku) powerTxt = "動力(三相200V)" + (it.powerConfirmed ? "・確認済み" : "・目安(未確認)");
    else if (it.kw === null) powerTxt = "—";
    else powerTxt = "電灯(単相100V想定)";
    var amp = null;
    if (it.kw !== null){
      amp = isDoryoku
        ? Math.round((it.kw * 1000 / (Math.sqrt(3) * 200 * 0.85)) * 10) / 10
        : Math.round((it.kw * 1000 / (100 * 0.85)) * 10) / 10;
    }
    var remark = (it.zone === "DOCK") ? "仮置き場(比較用) — 合計には含めない" : it.remark;
    return {
      num: it.num, name: it.name, dim: dim, zone: it.zone, zoneTxt: zoneTxt, statusTxt: statusTxt,
      utilTxt: utilTxt, kw: it.kw, confirmTxt: confirmTxt, powerTxt: powerTxt, amp: amp,
      remark: remark, isDoryoku: isDoryoku
    };
  });
}
