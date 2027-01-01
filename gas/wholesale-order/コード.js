// ============================================================
// 【このファイルについて】
// FLAT発注システム（メインGASプロジェクト）の コード.gs 完全版です。
//
// ★2026/08 追加の変更点:
//   0. 個別単価マスタに「卸価格個別設定」列（G列）を新規挿入。
//      新: A配送店舗/B店舗名/C商品ID/D商品名/E備考/
//          F卸価格(自動計算)/G卸価格個別設定/H特別価格/I特別価格期限/
//          J新価格（改定後）/K改定日/L通知済み/M最大発注数
//      （F2セルのARRAYFORMULAが「G列に値があればG列優先、なければ
//        通常商品マスタから自動反映」という式に変更。F列へは直接書き込まない。
//        applyPriceRevisionsも新価格の反映先をF列からG列に変更済み）
//      → getProducts / setupInvoiceDropdowns / clearExpiredSpecialPrices /
//        generatePriceRevisionNotices / applyPriceRevisions の列参照
//        インデックスをすべて修正済み。セットアップ関数
//        setupWholesalePriceOverrideColumnを1度実行すると列挿入・数式設定を行う。
//
// ★2026/07 今回の変更点:
//   1. 個別単価マスタの列レイアウト変更に対応
//      新: A配送店舗 / B店舗名 / C商品ID / D商品名 / E備考 /
//          F卸価格 / G特別価格 / H特別価格期限 / I新価格（改定後） / J改定日
//      （備考がE列に移動し、卸価格以降が1列ずつ右にずれ、
//        I・J列が新規追加された）
//      → getProducts / setupInvoiceDropdowns / clearExpiredSpecialPrices
//        の列参照インデックスをすべて修正済み
//   2. 店舗マスタF列「自動ID確認」は未使用のため削除し、
//      同じF列位置を「LINE送信先ID」として再利用（店舗ごとのLINEグループID/
//      ユーザーIDを自動保存する用途）
//   3. doPost に「ID登録 (店舗コード)」コマンドを追加。
//      店舗のLINEグループでこれを送信すると、そのグループIDを
//      店舗マスタのF列に自動保存する
//   4. 価格改定案内の自動生成機能（generatePriceRevisionNotices）を追加。
//      個別単価マスタのI列（新価格）が入力されている行を店舗ごとに集計し、
//      店舗別にPDFを生成、お知らせ欄への掲載、LINE送信先が登録されていれば
//      その店舗のグループへ一言通知、まで自動で行う
//   5. 改定日到来後に新価格を正式反映する applyPriceRevisions を追加
//      （安全のため、まずは手動実行を想定。慣れたら日次トリガー化してください）
//
// スプレッドシートID: 1Ab0MNXM3ZWub7fRVTT6l6ZHp0ZxL4So5T2EzMcTk2Gg
// ============================================================

const INVOICE_SS_ID = "1J_T_iAzZTO-vOxc2x1lqJaqtPMHSVPWGGjv_qgHkWh4";

const SALES_FILE_IDS = [
  "108fNxpE2517Y6ZQQpv5sJnA0fNgzcUBwax3SEBOzkag",
  "13GPG5_AAV-cSXFxErTW3-PYufw1ELmgCFAazrGxpL28"
];

// ★2026/11/01新規追加（項目56）: 馬場→目黒への自社卸コストを記録する「目黒_原価」ファイル。
//   馬場・高円寺の売上推移ファイル（SALES_FILE_IDS）と同じく、毎月25日の自動タブ作成
//   （SALES_TAB_AUTOCREATE_CONFIG）・月末の数式→数値固定化（_freezeMeguroGenkaWholesaleColumns）
//   の対象に追加した。
const MEGURO_GENKA_FILE_ID = "1duw0oMadm92yLEySKH1OydMTER9CE6mWgwg_D7NK8hQ";

// ★2026/10/31新規追加（項目51）: IMPORTRANGEの「参照先ファイルが新しくなるたびに
//   毎月1回、人の手で『アクセスを許可』を押さないといけない」問題への対応。
//   従来はSALES_FILE_IDS（馬場・高円寺の売上推移ファイル）が、毎月まるごと新しく
//   作られるアーカイブファイル（makeCopy()の戻り値、ファイルIDが毎月変わる）を直接
//   IMPORTRANGEで参照していたため、毎月アーカイブが切り替わるたびに新しいファイルIDが
//   登場し、Google側の一時許可が必要になっていた（夜間・早朝に他のスタッフが売上を
//   確認する際、許可がまだ済んでいないと#REF!になってしまうという実害が出ていた）。
//   対応として、ファイルIDが変わらない固定の集計専用ファイル（SALES_SUMMARY_FILE_ID）を
//   1つ用意し、毎月の末日リセット時にGASが直接その月の日別売上合計（馬場・高円寺）を
//   書き込む方式に変更した。IMPORTRANGEの参照先がこの固定ファイルになるため、最初に
//   1回だけ許可すれば、以降は二度と許可が不要になる。
//   ★セットアップは2026-10-31に完了済み（初回セットアップ用のsetupSalesSummaryFile()は
//   役目を終えたため2026-10-31に削除。万一ファイルの作り直しが必要な場合は、その削除箇所の
//   コメントに手順を残してある）。この定数が空のままだと、関連の自動反映処理はすべて安全に
//   スキップされます（既存の挙動には一切影響しません）。
const SALES_SUMMARY_FILE_ID = "1khMHnJ0HLH4SNf1q7AOqyROqp9W1Qn0qLOzW1JGAyjU"; // ★2026/10/31セットアップ完了済み。このIDは変更しないでください。
const SALES_SUMMARY_TRIGGER_HANDLER = "_onSalesArchiveEdited";
const SALES_SUMMARY_TRIGGER_RETENTION_MONTHS = 2; // この月数より古いアーカイブに設置された自動反映トリガーは、トリガーの増えすぎ防止のため自動削除する
const MAIN_SS_ID = "1Ab0MNXM3ZWub7fRVTT6l6ZHp0ZxL4So5T2EzMcTk2Gg"; // このGASプロジェクトが紐づくメインシステムのスプレッドシートID（店舗マスタ等はここにある）。アーカイブファイル側に設置したトリガーから実行された際にgetActiveSpreadsheet()が確実に機能するとは限らないため、明示的にIDで開く用。
const LIFF_ID = "2010516972-5xgmSHys"; // ★2026/11/12追加: index.html側のLIFF_IDと同じ値。sendOrderConfirmationToShop()で「次回の発注はこちら」ボタンのURLを組み立てるために使用。

const WEEKLY_SHEET_NAME = "週次配送まとめ";
const WEEKLY_DAY_LABELS = ["月", "火", "水", "木", "金", "土", "日"];
const DAY_MAP = { "日":0, "月":1, "火":2, "水":3, "木":4, "金":5, "土":6 };
const INVOICE_HISTORY_SHEET_NAME = "発注履歴";

function _getConfig(ss) {
  // ★2026/09/16追加: この関数はdoGetの「すべての」リクエストで無条件に呼ばれるため、
  //   ここがキャッシュされていないと、getHistory/getProducts側に個別キャッシュを追加しても
  //   「キャッシュが効いているはずなのに毎回同じくらい時間がかかる」原因になっていた。
  //   設定内容はほぼ変更されないのでキャッシュ化し、システム設定シート編集時はonEditで
  //   即座に無効化する。
  const cache    = CacheService.getScriptCache();
  const version  = _getCacheVersion("CONFIG_CACHE_VERSION");
  const cacheKey = "config_v" + version;
  const cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch(e) {} }

  const sheet = ss.getSheetByName("システム設定");
  if (!sheet) { console.error("「システム設定」シートが見つかりません"); return {}; }
  const data = sheet.getDataRange().getValues();
  const config = {};
  data.forEach(row => {
    const key = String(row[0] || "").trim();
    const val = String(row[1] || "").trim();
    if (key) config[key] = val;
  });

  try { cache.put(cacheKey, JSON.stringify(config), 1800); }
  catch(e) { console.error("設定キャッシュ保存エラー: " + e.toString()); }
  return config;
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheetName = e.range.getSheet().getName();
    if (sheetName === "個別単価マスタ" || sheetName.includes("個別単価")) {
      _bumpCacheVersion("PRODUCTS_CACHE_VERSION");
      console.log("商品キャッシュを無効化しました（単価マスタ編集検知）");
    } else if (sheetName === "休業ルール") {
      _bumpCacheVersion("BLOCKED_DATES_CACHE_VERSION");
      console.log("休業日キャッシュを無効化しました（休業ルール編集検知）");
    } else if (sheetName === "店舗マスタ" || sheetName.includes("店舗マスタ")) {
      // ★2026/09/16追加: _resolveShopInfoの店舗情報キャッシュもこのバージョンキーを共用しているため、
      //   ここで一緒に無効化される。
      _bumpCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");
      console.log("店舗別曜日キャッシュを無効化しました（店舗マスタ編集検知）");
    } else if (sheetName === "システム設定") {
      // ★2026/09/16追加
      _bumpCacheVersion("CONFIG_CACHE_VERSION");
      console.log("設定キャッシュを無効化しました（システム設定編集検知）");
    } else if (sheetName === "お知らせ") {
      // ★2026/09/16追加
      _bumpCacheVersion("ANNOUNCEMENTS_CACHE_VERSION");
      console.log("お知らせキャッシュを無効化しました（お知らせ編集検知）");
    }
  } catch(err) { console.error("onEdit キャッシュ制御エラー: " + err.toString()); }
}

// ★2026/11/28新規追加: 「お知らせ」のLINE一斉送信（sendAnnouncementsToLine）を、
//   GASエディタから関数を選んで実行しなくても、スプレッドシート上部の独自メニューから
//   ワンクリックで実行できるようにする。このシンプルトリガーはスプレッドシートを
//   開くたびに自動実行され、メニューを再構築する（手動での図形描画・スクリプト割り当ては不要）。
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu("お知らせ管理")
      .addItem("LINE一斉送信を実行", "sendAnnouncementsToLine")
      .addToUi();
  } catch(err) { console.error("onOpen メニュー作成エラー: " + err.toString()); }
}

function _bumpCacheVersion(key) {
  const props = PropertiesService.getScriptProperties();
  const current = Number(props.getProperty(key) || "0");
  props.setProperty(key, String(current + 1));
}

function _getCacheVersion(key) {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty(key) || "0";
}

function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const action = params.action || "";
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);

  if (action === "getProducts") {
    const shopCode = String(params.shopCode || "").trim();
    const shopInfo = _resolveShopInfo(ss, shopCode);
    if (!shopInfo) {
      return _jsonResponse({ status: "error", message: "店舗コードに対応する店舗が見つかりません。" });
    }

    const deliveryDateParam = String(params.deliveryDate || "").trim();
    const cache       = CacheService.getScriptCache();
    const version      = _getCacheVersion("PRODUCTS_CACHE_VERSION");
    const productsKey  = "products_v" + version + "_" + shopCode + "_" + (deliveryDateParam || "default");
    let products = null;
    let nextPriceRevisionDate = ""; // ★新規追加: 未適用の改定日のうち最も早いもの（フロントの「改定日をまたぐ発注のブロック」に使用）
    const cachedRaw = cache.get(productsKey);
    if (cachedRaw) {
      try {
        const cachedObj = JSON.parse(cachedRaw);
        products = cachedObj.products;
        nextPriceRevisionDate = cachedObj.nextPriceRevisionDate || "";
      } catch(e) { products = null; }
    }

    if (!products) {
      const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
      const priceData  = priceSheet ? priceSheet.getDataRange().getValues() : [];
      products = [];
      nextPriceRevisionDate = "";
      const imageMap = _getProductImageMap(ss);

      const baseDate = deliveryDateParam
        ? new Date(deliveryDateParam + "T00:00:00")
        : new Date();
      baseDate.setHours(0, 0, 0, 0);

      // ★2026/08 列レイアウト変更対応: A配送店舗/B店舗名/C商品ID/D商品名/E備考/
      //   F卸価格(自動計算・G列を優先参照)/G卸価格個別設定/H特別価格/I特別価格期限/
      //   J新価格/K改定日/L通知済み/M最大発注数
      //   ※F列はスプレッドシート側の数式が計算した「表示値」を読むだけなので、
      //     G列（個別設定）の反映有無を意識してコード側で分岐する必要はない
     for (let j = 1; j < priceData.length; j++) {
        const rowShopName     = String(priceData[j][1] || "").trim();
        const rowItemCode     = String(priceData[j][2] || "").trim();
        const rowItemName     = String(priceData[j][3] || "").trim();
        const rowDesc         = String(priceData[j][4] || "").trim();
        const rowPrice        = priceData[j][5];
        const rowSpecialPrice = priceData[j][7];
        const rowExpiry       = priceData[j][8];
        const rowNewPrice     = priceData[j][9];  // J列
        const rowRevisionDate = priceData[j][10]; // K列

        if (rowShopName === shopInfo.shopName && rowPrice !== "") {
          const expiryDate = rowExpiry instanceof Date ? rowExpiry : (rowExpiry ? new Date(rowExpiry) : null);
          if (expiryDate) expiryDate.setHours(0, 0, 0, 0);

          // ★新規追加: 改定日(K列)が納品日(baseDate)以前なら、
          //   まだapplyPriceRevisionsが実行されていなくても、
          //   その納品日については新価格(J列)を基準価格として扱う
          let effectiveBasePrice = Number(rowPrice);
          if (rowNewPrice !== "" && rowNewPrice !== null && rowNewPrice !== undefined && rowRevisionDate) {
            const revisionDateObj = rowRevisionDate instanceof Date ? rowRevisionDate : new Date(String(rowRevisionDate));
            revisionDateObj.setHours(0, 0, 0, 0);
            if (revisionDateObj <= baseDate) {
              effectiveBasePrice = Number(rowNewPrice);
            }
            // ★新規追加: この店舗でまだ確定していない改定日のうち、最も早いものを記録
            //   （baseDateとの前後に関わらず記録する。selectedDatesが改定日をまたぐかどうかは
            //     フロント側で判定するため、ここでは「未適用の改定日」を漏れなく候補に入れる）
            const revisionDateStr = Utilities.formatDate(revisionDateObj, "Asia/Tokyo", "yyyy-MM-dd");
            if (!nextPriceRevisionDate || revisionDateStr < nextPriceRevisionDate) {
              nextPriceRevisionDate = revisionDateStr;
            }
          }

          const isSpecialValid = rowSpecialPrice !== "" && rowSpecialPrice !== null && rowSpecialPrice !== undefined
            && (!expiryDate || expiryDate >= baseDate);
          const priceExTax = isSpecialValid ? Number(rowSpecialPrice) : effectiveBasePrice;
          const priceInTax = Math.floor(priceExTax * 1.08);

          // ★新規追加: M列（最大発注数）。空欄なら上限なし(null)
          const rowMaxQty = priceData[j][12];
          const maxQty = (rowMaxQty !== "" && rowMaxQty !== null && rowMaxQty !== undefined)
            ? Number(rowMaxQty) : null;

          products.push({
            code: rowItemCode, name: rowItemName, priceExTax, priceInTax,
            // ★2026/09/28修正: 以前は備考が空欄の場合に「卸専用商品」という代替文言を
            //   ここで補っていたが、発注画面側で備考を商品名の下に復元表示するにあたり、
            //   ユーザーの希望は「実際に備考が入力されている商品だけ表示し、空欄の商品には
            //   何も表示しない」ことだったため、ここでの代替文言は廃止し、備考（E列）を
            //   そのまま（空欄なら空欄のまま）渡すようにした。
            desc: rowDesc,
            imageUrl: imageMap[rowItemCode] || "",
            maxQty
          });
        }
      }

      try { cache.put(productsKey, JSON.stringify({ products, nextPriceRevisionDate }), 300); }
      catch(e) { console.error("商品キャッシュ保存エラー: " + e.toString()); }
    }

    const blockedDates = _getBlockedDates(ss, shopInfo.deliveryBase);
    const weekdayWarnDates = _getShopWeekdayBlockedDates(shopCode, shopInfo.allowedDays);
    const announcements = _getActiveAnnouncements(ss, shopCode, shopInfo.deliveryBase);

    const receivedUserId = String(params.userId || "").trim();
    const adminIds = [];
    Object.keys(config).forEach(key => {
      if (key.startsWith("ADMIN_USER_ID") && config[key]) adminIds.push(config[key]);
    });
    const isAdmin = adminIds.includes(receivedUserId);

    return _jsonResponse({ status: "success", products, shopName: shopInfo.shopName, blockedDates, weekdayWarnDates, isAdmin, announcements, nextPriceRevisionDate });
  }

  if (action === "submitOrder") {
    return _handleSubmitOrderWithIdempotency(ss, config, params);
  }

  if (action === "cancelOrder") {
    const orderId  = String(params.orderId || "").trim();
    const shopCode = String(params.shopCode || "").trim();
    const requestUserId = String(params.userId || "").trim();
    if (!orderId) {
      return _jsonResponse({ status: "error", message: "注文IDが指定されていません。" });
    }

    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) {
      return _jsonResponse({ status: "error", message: "注文履歴シートが見つかりません。" });
    }

    const data = historySheet.getDataRange().getValues();
    let targetDeliveryDateStr = "";
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === orderId) {
        const rawD = data[i][5];
        targetDeliveryDateStr = rawD instanceof Date
          ? Utilities.formatDate(rawD, "JST", "yyyy-MM-dd")
          : String(rawD || "").trim();
        break;
      }
    }

    if (!targetDeliveryDateStr) {
      return _jsonResponse({ status: "error", message: "該当する注文が見つかりませんでした。" });
    }

    const cancelAdminIds = [];
    Object.keys(config).forEach(key => {
      if (key.startsWith("ADMIN_USER_ID") && config[key]) cancelAdminIds.push(config[key]);
    });
    const isAdminOperator = cancelAdminIds.includes(requestUserId);

    if (!_isCancelAllowed(targetDeliveryDateStr, isAdminOperator)) {
      const deadlineMsg = isAdminOperator ? "（納品日の前日 18:00 まで）" : "（納品日の3日前 18:00 まで）";
      return _jsonResponse({ status: "error", message: "キャンセル期限を過ぎています。" + deadlineMsg });
    }

    let cancelledCount = 0;
    let shopName       = "";
    let deliveryDate   = targetDeliveryDateStr;

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() !== orderId) continue;
      if (String(data[i][14]).trim() === "キャンセル") {
        return _jsonResponse({ status: "error", message: "この注文はすでにキャンセル済みです。" });
      }
      historySheet.getRange(i + 1, 15).setValue("キャンセル");
      cancelledCount++;
      if (!shopName) shopName = String(data[i][3] || "").trim();
    }

    if (cancelledCount === 0) {
      return _jsonResponse({ status: "error", message: "該当する注文が見つかりませんでした。" });
    }

    // ★2026/09/16追加: キャンセル成功時も注文履歴タブの表示キャッシュを無効化する（submitOrder側と同様）。
    _bumpCacheVersion("HISTORY_CACHE_VERSION");

    try { _updateInvoiceHistoryStatus(orderId, "キャンセル"); }
    catch(e) { console.error("発注履歴タブのステータス更新エラー: " + e.toString()); }

    const shopInfo     = _resolveShopInfo(ss, shopCode);
    const deliveryBase = shopInfo ? shopInfo.deliveryBase : "baba";

    // ★変更: キャンセル対象の商品明細を先にまとめて取得し、グループ通知にも使う
    let cancelItems = [];
    try {
      const histSheet = ss.getSheetByName("注文履歴");
      if (histSheet) {
        const histData = histSheet.getDataRange().getValues();
        for (let i = 1; i < histData.length; i++) {
          if (String(histData[i][0]).trim() === orderId) {
            cancelItems.push({ productName: String(histData[i][7] || "").trim(), quantity: Number(histData[i][9] || 0) });
          }
        }
      }
    } catch(e) { console.error("キャンセル明細集計エラー: " + e.toString()); }

    // ★2026/08/19修正: _sendLineMessageが失敗時に例外を投げるようになったため、
    //   ここでキャッチしないとキャンセル処理の残り（カレンダー削除・納品書削除等）が
    //   実行されず、レスポンスも返らなくなってしまう。他箇所と同様にtry/catch+_notifyErrorで囲む。
    try { sendCancelNotification(config, shopName, deliveryBase, deliveryDate, orderId, cancelItems); }
    catch(e) { console.error("キャンセル通知エラー: " + e.toString()); _notifyError(config, "キャンセル通知", e.toString(), orderId, shopName); }

    // ★2026/11/12追加（item59）: 発注確認通知と同様、店舗自身のLINEグループへの
    //   キャンセル確認もサーバー側送信に変更（詳細はsendOrderConfirmationToShopのコメント参照）。
    try { sendCancelConfirmationToShop(config, shopInfo, shopName, deliveryDate, orderId, cancelItems); }
    catch(e) { console.error("店舗宛キャンセル確認通知エラー: " + e.toString()); _notifyError(config, "店舗宛キャンセル確認通知", e.toString(), orderId, shopName); }

    try { _deleteCalendarEvent(orderId, deliveryBase); }
    catch(e) { console.error("カレンダー削除エラー: " + e.toString()); _notifyError(config, "カレンダー削除", e.toString(), orderId, shopName); }

    try {
      if (cancelItems.length > 0) writeToInvoiceSheet(ss, shopName, deliveryDate, cancelItems, -1, null);
    } catch(e) { console.error("納品書削除エラー: " + e.toString()); _notifyError(config, "納品書削除（キャンセル時）", e.toString(), orderId, shopName); }

    try { removeFromWeeklySummary(ss, orderId); }
    catch(e) { console.error("週次まとめ削除エラー: " + e.toString()); _notifyError(config, "週次まとめ削除", e.toString(), orderId, shopName); }

    return _jsonResponse({
      status: "success", orderId, shopName, deliveryDate
    });
  }

  if (action === "printInvoices") {
    const deliveryBase = String(params.base || "").trim();
    if (deliveryBase !== "baba" && deliveryBase !== "kouenji") {
      return _jsonResponse({ status: "error", message: "拠点指定が不正です。" });
    }
    try {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dateStr = Utilities.formatDate(tomorrow, "Asia/Tokyo", "yyyy-MM-dd");
      const result  = _printInvoicesForBase(deliveryBase, dateStr);
      return _jsonResponse(result);
    } catch(err) {
      console.error("printInvoicesエラー: " + err.toString());
      return _jsonResponse({ status: "error", message: err.toString() });
    }
  }

  if (action === "getHistory") {
    const shopCode = String(params.shopCode || "").trim();
    const shopInfo = _resolveShopInfo(ss, shopCode);
    if (!shopInfo) {
      return _jsonResponse({ status: "error", message: "店舗コードに対応する店舗が見つかりません。" });
    }

    // ★2026/09/16追加: 注文履歴タブの読み込みが遅いという報告への対応。
    //   「注文履歴」シートはアーカイブ・削除の仕組みが一切なく運用開始以来ずっと蓄積し続けており、
    //   かつgetProductsと違ってこれまでキャッシュが一切なかったため、タブを開くたびに毎回シート全体を
    //   読み込んでJSで走査していた。データ量が増えるほど遅くなる上に、キャッシュがないので
    //   何度タブを開閉しても同じ重い処理を毎回やり直していた。ここでgetProductsと同じ
    //   CacheService方式のキャッシュを追加し（店舗ごと・5分間）、発注・キャンセルが起きた
    //   タイミングでバージョンを上げてキャッシュを即座に無効化することで、鮮度は保ちつつ
    //   同じ店舗が短時間に何度もタブを開閉しても高速に返せるようにする。
    const cache = CacheService.getScriptCache();
    const historyVersion = _getCacheVersion("HISTORY_CACHE_VERSION");
    const historyKey = "history_v" + historyVersion + "_" + shopCode;
    const cachedHistoryRaw = cache.get(historyKey);
    if (cachedHistoryRaw) {
      return ContentService.createTextOutput(cachedHistoryRaw).setMimeType(ContentService.MimeType.JSON);
    }

    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) {
      return _jsonResponse({ status: "error", message: "注文履歴シートが見つかりません。" });
    }

    const data    = historySheet.getDataRange().getValues();
    const byOrder = {};

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (String(row[4] || "").trim() !== shopCode) continue;

      const orderId     = String(row[0]  || "");
      const rawDate5    = row[5];
      const delivDate   = rawDate5 instanceof Date
        ? Utilities.formatDate(rawDate5, "JST", "yyyy-MM-dd")
        : String(rawDate5 || "").trim();
      const productName = String(row[7]  || "").trim();
      const quantity    = Number(row[9]  || 0);
      const price       = Number(row[8]  || 0);
      const notes       = String(row[13] || "").trim();
      const status      = String(row[14] || "").trim();

      const orderDate    = row[1] instanceof Date ? row[1] : new Date(row[1]);
      const orderDateStr = Utilities.formatDate(orderDate, "JST", "yyyy-MM-dd");

      if (!delivDate || !productName || !orderId) continue;

      if (!byOrder[orderId]) {
        byOrder[orderId] = { orderId, deliveryDate: delivDate, items: [], notes, status, orderDateStr };
      }
      if (status === "キャンセル") byOrder[orderId].status = "キャンセル";
      byOrder[orderId].items.push({ name: productName, quantity, price });
    }

    const history = Object.values(byOrder).sort((a, b) => {
      if (b.deliveryDate !== a.deliveryDate) return b.deliveryDate.localeCompare(a.deliveryDate);
      return b.orderDateStr.localeCompare(a.orderDateStr);
    });

    const historyResponseObj = { status: "success", shopName: shopInfo.shopName, history };
    try { cache.put(historyKey, JSON.stringify(historyResponseObj), 300); }
    catch(e) { console.error("注文履歴キャッシュ保存エラー: " + e.toString()); }

    return _jsonResponse(historyResponseObj);
  }

  // ★2026/09/18追加: 発注カレンダーの「発注済み」マーク（項目21）専用の軽量版エンドポイント。
  //   従来、発注タブを開くたびに`refreshOrderedDates()`が`getHistory`をそのまま呼んでいたが、
  //   `getHistory`は商品明細・単価・備考まで含む「注文履歴タブ表示用のフル情報」を毎回組み立てて
  //   返す作りのため、カレンダーに印を付けるためだけに使うには不要に重く、レスポンスも大きい。
  //   発注タブを開くたびに`getProducts`と同時に発生するこの重いリクエストが、発注タブの表示が
  //   遅くなった・まれにタイムアウトするという体感速度低下の一因と考えられる。
  //   ここでは「配送日」と「キャンセルかどうか」だけを組み立てて返す軽量版を用意し、
  //   レスポンスサイズとJSでの組み立てコストを削減する（「注文履歴」シート自体を読む部分の
  //   コストはgetHistoryと同じだが、キャッシュは別キー・同じ有効期限とバージョンで共有する）。
  if (action === "getOrderedDates") {
    const shopCode = String(params.shopCode || "").trim();
    const shopInfo = _resolveShopInfo(ss, shopCode);
    if (!shopInfo) {
      return _jsonResponse({ status: "error", message: "店舗コードに対応する店舗が見つかりません。" });
    }

    const cache = CacheService.getScriptCache();
    const historyVersion = _getCacheVersion("HISTORY_CACHE_VERSION");
    const orderedDatesKey = "orderedDates_v" + historyVersion + "_" + shopCode;
    const cachedRaw = cache.get(orderedDatesKey);
    if (cachedRaw) {
      return ContentService.createTextOutput(cachedRaw).setMimeType(ContentService.MimeType.JSON);
    }

    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) {
      return _jsonResponse({ status: "error", message: "注文履歴シートが見つかりません。" });
    }

    const data = historySheet.getDataRange().getValues();
    // ★2026/11/14追加: orderId -> { deliveryDate, cancelled, merchExTax }
    //   merchExTaxは「配送料」行を除いた商品だけの税抜小計（＝既存注文の実質的な注文額）。
    //   このシート読み取り自体は従来のdateSet組み立てと全く同じループ・同じ1回の
    //   getDataRange().getValues()を使い回しており、追加のSheets API呼び出しは発生しない
    //   （row[7]商品名／row[8]単価／row[9]数量は元々data配列に含まれていたが未使用だった列）。
    const orderStatusByOrderId = {};

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (String(row[4] || "").trim() !== shopCode) continue;

      const orderId      = String(row[0] || "");
      const rawDate5      = row[5];
      const delivDate     = rawDate5 instanceof Date
        ? Utilities.formatDate(rawDate5, "JST", "yyyy-MM-dd")
        : String(rawDate5 || "").trim();
      const status        = String(row[14] || "").trim();
      const productName   = String(row[7]  || "").trim();
      const price         = Number(row[8]  || 0);
      const quantity      = Number(row[9]  || 0);
      if (!delivDate || !orderId) continue;

      if (!orderStatusByOrderId[orderId]) {
        orderStatusByOrderId[orderId] = { deliveryDate: delivDate, cancelled: false, merchExTax: 0 };
      }
      if (status === "キャンセル") orderStatusByOrderId[orderId].cancelled = true;
      // ★「配送料」行自体は商品ではないため、既存注文額の合算対象から除外する
      //   （過去に配送料が付いた注文を今回の判定に含めると、配送料ぶんまで「既存の注文額」に
      //   混ざり込んでしまい、本来の商品合計額より多く見積もってしまうため）。
      if (productName && productName !== "配送料") {
        orderStatusByOrderId[orderId].merchExTax += price * quantity;
      }
    }

    const dateSet = new Set();
    // ★2026/11/14追加: 配送日ごとに「既にキャンセルされていない注文」の商品小計（税抜・配送料除く）を
    //   合算したもの。追加注文時の配送料判定（クライアント側）で、同じ配送日の既存注文額と
    //   合算して5,000円判定できるようにするための値。
    const existingTotalsByDate = {};
    Object.values(orderStatusByOrderId).forEach(o => {
      if (o.cancelled) return;
      dateSet.add(o.deliveryDate);
      existingTotalsByDate[o.deliveryDate] = (existingTotalsByDate[o.deliveryDate] || 0) + o.merchExTax;
    });

    const orderedDatesResponseObj = { status: "success", dates: Array.from(dateSet), existingTotalsByDate };
    try { cache.put(orderedDatesKey, JSON.stringify(orderedDatesResponseObj), 300); }
    catch(e) { console.error("発注済み日付キャッシュ保存エラー: " + e.toString()); }

    return _jsonResponse(orderedDatesResponseObj);
  }

  if (action === "notifyLineFailure") {
    const shopCode = String(params.shopCode || "").trim();
    const orderId  = String(params.orderId  || "").trim();
    const context  = String(params.context  || "").trim();
    const errorMsg = String(params.errorMsg || "不明なエラー").trim();

    const shopInfo = _resolveShopInfo(ss, shopCode);
    const shopName = shopInfo ? shopInfo.shopName : (shopCode || "不明な店舗");

    _notifyError(config, `LIFFグループ通知失敗（${context || "不明"}）`, errorMsg, orderId, shopName);
    return _jsonResponse({ status: "success" });
  }
if (action === "notifyShopGroup") {
    const groupId = String(params.groupId || "").trim();
    const message = String(params.message || "").trim();
    if (!groupId || !message) {
      return _jsonResponse({ status: "error", message: "groupIdまたはmessageが指定されていません。" });
    }
    try {
      _sendLineMessage(config, groupId, message);
      return _jsonResponse({ status: "success" });
    } catch(e) {
      return _jsonResponse({ status: "error", message: e.toString() });
    }
  }
  if (action === "getProductCodeList") {
    const requestUserId = String(params.userId || "").trim();
    if (!_isPhotoUploadAllowed(config, requestUserId)) {
      return _jsonResponse({ status: "error", message: "このLINEアカウントには写真登録の権限がありません。管理者にご連絡ください。" });
    }

    const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
    const priceData  = priceSheet ? priceSheet.getDataRange().getValues() : [];
    const imageMap   = _getProductImageMap(ss);

    const seen = {};
    const list = [];
    for (let j = 1; j < priceData.length; j++) {
      const code = String(priceData[j][2] || "").trim();
      const name = String(priceData[j][3] || "").trim();
      if (!code || seen[code]) continue;
      seen[code] = true;
      list.push({ code, name, imageUrl: imageMap[code] || "" });
    }
    list.sort((a, b) => a.code.localeCompare(b.code));

    return _jsonResponse({ status: "success", products: list });
  }

  return _jsonResponse({ status: "error", message: "無効なアクションです。" });
}

// ★2026/09/15追加: 発注の二重送信（同じ注文が複数回登録される不具合）対策。
//   フロント側の自動リトライ（sendDataToGas）は、通信エラーや応答タイムアウトが起きると
//   同じ注文データを最大3回まで再送する。しかしApps Script Web Appはクライアント側が
//   タイムアウトして諦めた後もサーバー側の処理を最後まで継続する仕様のため、
//   「クライアントからは失敗に見えたが実はサーバー側では成功していた」注文に対して
//   リトライが行われると、注文履歴・カレンダー・納品書・LINE通知がすべて重複してしまう。
//   対策として、フロント側は発注1回の試行につき一意なrequestId（リトライ中も同じ値を使い回す）を
//   発行してリクエストに含めるようにし（index.html.txt側で対応済み）、ここではその
//   requestIdごとに「一度処理した結果」をCacheServiceで10分間保持し、同じrequestIdの
//   リクエストが再度届いても新たに注文を作らず、前回とまったく同じ結果を返すだけにする。
//   LockServiceで同時実行を直列化することで、ほぼ同時に2つのリトライが届いた場合の
//   競合（両方が「まだキャッシュされていない」と判定して二重処理してしまう）も防ぐ。
//   requestIdが送られてこない場合（古いキャッシュされたクライアント等）は、
//   従来通り重複対策なしでそのまま処理する。
function _handleSubmitOrderWithIdempotency(ss, config, params) {
  const requestId = String(params.requestId || "").trim();

  // ★2026/10/14修正（重大）: 以前はここでロック取得に失敗した場合（tryLockが25秒
  //   待っても取得できなかった場合）でも、"gotLock=false"のまま保護なしで
  //   そのまま_processSubmitOrder（→writeToInvoiceSheet）を呼び出していた。さらに
  //   requestIdが送られてこない古いクライアントのリクエストは、そもそもロックの
  //   取得自体を一切試みていなかった。
  //   writeToInvoiceSheet内の「現在値を読む→数量を足す→書き込む」という加算処理は
  //   アトミックではないため、ほぼ同時に別の注文（または混雑時の処理）が同じ納品書
  //   タブの同じセルへ書き込みを行うと、片方の加算がもう片方に読み上書きされて消えて
  //   しまう（＝典型的なlost update）。2026年10月、ブルックリンバーガー様が同じ納品日に
  //   2回に分けて注文した際、2回目の注文の数量・配送料ぶんが納品書に一切反映されない
  //   不具合が発生しており、この保護なしの書き込みが原因だったと判明した。
  //   対応: ロックが取得できない場合（＝混雑等で25秒以内に他の処理が終わらなかった場合）は、
  //   危険な状態で処理を続行せず、お客様へ「混み合っているので少し待って再試行してください」
  //   という明確なエラーを返す（フロント側はrequestIdを使い回して自動的に再試行する設計のため、
  //   これにより安全に再試行される）。この保護は、requestIdの有無にかかわらず全ての注文に
  //   等しく適用する（旧クライアント起因のrequestIdなしリクエストも、これまで保護が一切
  //   無かったため同様に対象にする）。
  const lock = LockService.getScriptLock();
  let gotLock = false;
  try { gotLock = lock.tryLock(25000); } catch(e) { gotLock = false; }

  if (!gotLock) {
    console.error("submitOrder: ロック取得に失敗したため処理を中断しました（混雑のため）: requestId=" + (requestId || "(なし)"));
    return _jsonResponse({ status: "error", message: "ただいま混み合っております。少し時間をおいて再度お試しください。" });
  }

  try {
    if (!requestId) {
      return _processSubmitOrder(ss, config, params);
    }

    const cache = CacheService.getScriptCache();
    const cacheKey = "submitOrderResult_" + requestId;

    const cachedRaw = cache.get(cacheKey);
    if (cachedRaw) {
      console.log("submitOrder重複検知: 同一requestIdの結果をキャッシュから返却しました（新規登録はスキップ）: " + requestId);
      return ContentService.createTextOutput(cachedRaw).setMimeType(ContentService.MimeType.JSON);
    }

    const responseOutput = _processSubmitOrder(ss, config, params);

    try {
      const responseText = responseOutput.getContent();
      let parsed = null;
      try { parsed = JSON.parse(responseText); } catch(e2) { parsed = null; }
      if (parsed && parsed.status === "success") {
        cache.put(cacheKey, responseText, 600); // 10分間保持。通常のリトライはこの間に収まる想定
      }
    } catch(e) { console.error("submitOrder結果キャッシュ保存エラー: " + e.toString()); }

    return responseOutput;
  } finally {
    try { lock.releaseLock(); } catch(e) {}
  }
}

// ★2026/09/15追加: 元々doGetのsubmitOrderアクション内に直接書かれていた処理をそのまま関数化したもの（ロジックは無変更）
function _processSubmitOrder(ss, config, params) {
    const shopCode     = String(params.shopCode || "").trim();
    const shopInfo     = _resolveShopInfo(ss, shopCode);
    const shopName     = shopInfo ? shopInfo.shopName : "不明な店舗";
    const deliveryBase = shopInfo ? shopInfo.deliveryBase : "baba";
    const userId       = params.userId;
    const notes        = params.notes;

    let orders;
    try { orders = JSON.parse(params.orders || "[]"); }
    catch (e) { return _jsonResponse({ status: "error", message: "注文データの形式が不正です。" }); }
    if (!Array.isArray(orders) || orders.length === 0) {
      return _jsonResponse({ status: "error", message: "注文データがありません。" });
    }
    if (orders.length > 7) {
      return _jsonResponse({ status: "error", message: "一度にまとめて発注できるのは最大7日分までです。" });
    }

    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) {
      return _jsonResponse({ status: "error", message: "注文履歴シートが見つかりません。" });
    }

    const batchId = "ORD-" + Utilities.formatDate(new Date(), "JST", "yyyyMMdd-HHmmss");
    const results = [];

    // ★2026/09/18修正: 週次まとめの再構築（rebuildWeeklySummary）は「注文履歴」全件と
    //   「店舗マスタ」を毎回スキャンしてシートを丸ごと書き直す重い処理。以前はこのforEachの
    //   1日分（date-line）ごとに addToWeeklySummary → rebuildWeeklySummary を呼んでいたため、
    //   複数日まとめて発注された場合（最大7日分）は同じ重い再構築を7回連続で実行していた。
    //   結果を変えずに済む（何回呼んでも最終的な表示内容は同じ）ので、対象期間内の日付が
    //   1つでもあれば、ループの外でまとめて1回だけ呼ぶように変更し、無駄な繰り返しをなくす。
    let needsWeeklySummaryRebuild = false;

    orders.forEach((order, idx) => {
      const deliveryDate = order.deliveryDate;
      const items        = order.items || [];
      if (!deliveryDate || items.length === 0) return;

      const orderId    = orders.length > 1 ? `${batchId}-${idx + 1}` : batchId;
      const totalExTax = items.reduce((sum, item) => sum + Number(item.subtotal), 0);
      const totalTax   = Math.floor(totalExTax * 0.08);
      const totalInTax = totalExTax + totalTax;

      const historyRows = [];
      items.forEach((item, index) => {
        const isLast = (index === items.length - 1);
        const row = [
          orderId, new Date(), userId, shopName, shopCode, deliveryDate,
          item.productId, item.productName, item.price, item.quantity,
          Number(item.subtotal),
          isLast ? totalTax   : "",
          isLast ? totalInTax : "",
          notes, "未処理"
        ];
        historySheet.appendRow(row);
        historyRows.push(row);
      });

      try { _appendRowsToInvoiceHistory(historyRows); }
      catch(e) { console.error("発注履歴タブへの転記エラー: " + e.toString()); _notifyError(config, "発注履歴タブ転記", e.toString(), orderId, shopName); }
      try { addToCalendar(shopName, deliveryBase, deliveryDate, items, orderId); }
      catch(e) { console.error("カレンダーエラー: " + e.toString()); _notifyError(config, "カレンダー登録", e.toString(), orderId, shopName); }
      try { writeToInvoiceSheet(ss, shopName, deliveryDate, items, 1, notes); }
      catch(e) { console.error("納品書転記エラー: " + e.toString()); _notifyError(config, "納品書転記", e.toString(), orderId, shopName); }

      try {
        const targetDates = _getWeeklyTargetDates();
        if (targetDates.some(d => d.dateStr === deliveryDate)) needsWeeklySummaryRebuild = true;
      } catch(e) { console.error("週次まとめ対象判定エラー: " + e.toString()); _notifyError(config, "週次まとめ対象判定", e.toString(), orderId, shopName); }

      results.push({ orderId, deliveryDate, items, totalInTax });
    });

    if (results.length === 0) {
      return _jsonResponse({ status: "error", message: "有効な注文データがありませんでした。" });
    }

    if (needsWeeklySummaryRebuild) {
      try { rebuildWeeklySummary(); }
      catch(e) { console.error("週次まとめ再構築エラー: " + e.toString()); _notifyError(config, "週次まとめ再構築", e.toString(), batchId, shopName); }
    }

    try { sendToSummaryGroup(config, shopName, deliveryBase, results, notes); }
    catch(e) { console.error("グループ通知エラー: " + e.toString()); _notifyError(config, "グループ通知", e.toString(), batchId, shopName); }

    // ★2026/11/12追加（item59）: 店舗自身のLINEグループへの発注確認を、お客様の端末状態に
    //   依存しないサーバー側送信に変更（詳細はsendOrderConfirmationToShopのコメント参照）。
    try { sendOrderConfirmationToShop(config, shopInfo, results, notes); }
    catch(e) { console.error("店舗宛発注確認通知エラー: " + e.toString()); _notifyError(config, "店舗宛発注確認通知", e.toString(), batchId, shopName); }

    // ★2026/09/16追加: 注文履歴タブの表示キャッシュ（HISTORY_CACHE_VERSION）を、
    //   新規注文が入るたびに無効化する。これをしないと、キャッシュのTTL（5分）が切れるまで
    //   注文履歴タブに直近の新しい注文が反映されない。
    _bumpCacheVersion("HISTORY_CACHE_VERSION");

   return _jsonResponse({
  status: "success", batchId, shopName,
  orders: results.map(r => ({ orderId: r.orderId, deliveryDate: r.deliveryDate, totalInTax: r.totalInTax }))
});
}

function _getBlockedDates(ss, deliveryBase) {
  const cache    = CacheService.getScriptCache();
  const version  = _getCacheVersion("BLOCKED_DATES_CACHE_VERSION");
  const cacheKey = "blockedDates_v" + version + "_" + deliveryBase;

  const cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch(e) {} }

  try {
    const ruleSheet = ss.getSheetByName("休業ルール");
    if (!ruleSheet) return [];

    const rules   = ruleSheet.getDataRange().getValues();
    const blocked = new Set();

    const rangeStart = new Date();
    rangeStart.setHours(0, 0, 0, 0);
    const rangeEnd = new Date(rangeStart);
    rangeEnd.setMonth(rangeEnd.getMonth() + 13);

    function toStr(d) {
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    }

    for (let i = 1; i < rules.length; i++) {
      const ruleBase = String(rules[i][0] || "").trim();
      const ruleType = String(rules[i][1] || "").trim();
      if (ruleBase !== deliveryBase) continue;

      if (ruleType === "定休日") {
        const ruleDay   = String(rules[i][2] || "").trim();
        const ruleWeeks = String(rules[i][3] || "").trim();
        const targetDow = DAY_MAP[ruleDay];
        if (targetDow === undefined) continue;

        const weeks = ruleWeeks === "" ? [1,2,3,4,5] : ruleWeeks.split(",").map(w => parseInt(w.trim())).filter(w => !isNaN(w));

        const cur = new Date(rangeStart);
        while (cur <= rangeEnd) {
          if (cur.getDay() === targetDow) {
            const weekNum = Math.ceil(cur.getDate() / 7);
            if (weeks.includes(weekNum)) {
              const next = new Date(cur);
              next.setDate(next.getDate() + 1);
              blocked.add(toStr(next));
            }
          }
          cur.setDate(cur.getDate() + 1);
        }
      }

      if (ruleType === "特別休業") {
        const rawStart = rules[i][4];
        const rawEnd   = rules[i][5];
        if (!rawStart) continue;

        const dateStart = rawStart instanceof Date ? new Date(rawStart) : new Date(String(rawStart).trim());
        const dateEnd   = (rawEnd && rawEnd !== "")
          ? (rawEnd instanceof Date ? new Date(rawEnd) : new Date(String(rawEnd).trim()))
          : new Date(dateStart);

        dateStart.setHours(0, 0, 0, 0);
        dateEnd.setHours(0, 0, 0, 0);

        const blockFrom = new Date(dateStart);
        blockFrom.setDate(blockFrom.getDate() + 1);
        const blockTo = new Date(dateEnd);
        blockTo.setDate(blockTo.getDate() + 1);

        const cur = new Date(blockFrom);
        while (cur <= blockTo) { blocked.add(toStr(cur)); cur.setDate(cur.getDate() + 1); }
      }
    }

    const result = Array.from(blocked).sort();
    try { cache.put(cacheKey, JSON.stringify(result), 1800); } catch(e) { console.error("キャッシュ保存エラー: " + e.toString()); }
    return result;
  } catch(e) {
    console.error("_getBlockedDates エラー: " + e.toString());
    return [];
  }
}

function _getShopWeekdayBlockedDates(shopCode, allowedDaysRaw) {
  if (!allowedDaysRaw) return [];

  const cache    = CacheService.getScriptCache();
  const version  = _getCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");
  const cacheKey = "shopWeekday_v" + version + "_" + shopCode;

  const cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch(e) {} }

  try {
    const allowedDows = allowedDaysRaw.split(",").map(s => s.trim()).map(s => DAY_MAP[s]).filter(n => n !== undefined);
    if (allowedDows.length === 0) return [];

    const rangeStart = new Date();
    rangeStart.setHours(0, 0, 0, 0);
    const rangeEnd = new Date(rangeStart);
    rangeEnd.setMonth(rangeEnd.getMonth() + 13);

    function toStr(d) {
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    }

    const blocked = [];
    const cur = new Date(rangeStart);
    while (cur <= rangeEnd) {
      if (!allowedDows.includes(cur.getDay())) blocked.push(toStr(cur));
      cur.setDate(cur.getDate() + 1);
    }

    try { cache.put(cacheKey, JSON.stringify(blocked), 1800); } catch(e) { console.error("店舗別曜日キャッシュ保存エラー: " + e.toString()); }
    return blocked;
  } catch(e) {
    console.error("_getShopWeekdayBlockedDates エラー: " + e.toString());
    return [];
  }
}

function _getProductImageMap(ss) {
  const map = {};
  try {
    const sheet = ss.getSheetByName("商品画像マスタ");
    if (!sheet) return map;
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const code = String(data[i][0] || "").trim();
      const url  = String(data[i][2] || "").trim();
      if (code && url) map[code] = url;
    }
  } catch(e) { console.error("_getProductImageMap エラー: " + e.toString()); }
  return map;
}

function createProductImageMasterSheet() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  let   sheet = ss.getSheetByName("商品画像マスタ");
  if (sheet) { _safeAlert("「商品画像マスタ」シートはすでに存在します。"); return; }

  sheet = ss.insertSheet("商品画像マスタ");
  const rows = [
    ["商品コード", "商品名（自動表示・編集不要）", "画像URL", "備考（任意）"],
    ["", "", "（例）https://drive.google.com/uc?export=view&id=xxxxxxxx", ""],
  ];
  sheet.getRange(1, 1, rows.length, 4).setValues(rows);
  sheet.getRange(1, 1, 1, 4).setFontWeight("bold").setBackground("#f3f4f6");
  sheet.setColumnWidth(1, 150);
  sheet.setColumnWidth(2, 200);
  sheet.setColumnWidth(3, 420);
  sheet.setColumnWidth(4, 250);

  _safeAlert(
    "「商品画像マスタ」シートを作成しました！\n\n" +
    "商品コード列に「個別単価マスタ」と同じ商品コードを入れてください。商品名は自動で表示されます。\n" +
    "画像URL列に写真のリンクを入れてください。\n" +
    "（商品コードは店舗ごとではなく、1商品につき1回だけ登録すればOKです）\n\n" +
    "未登録の商品は、今まで通り絵文字アイコンのままです。"
  );
}

function syncProductPhotosFromDrive() {
  const FOLDER_NAME = "商品写真";
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!folders.hasNext()) {
    _safeAlert(`「${FOLDER_NAME}」という名前のフォルダがGoogleドライブに見つかりません。\n先にこの名前でフォルダを作成し、写真を入れてから再実行してください。`);
    return;
  }
  const folder = folders.next();

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const imageSheet = ss.getSheetByName("商品画像マスタ");
  if (!imageSheet) {
    _safeAlert("「商品画像マスタ」シートが見つかりません。先に createProductImageMasterSheet を実行してください。");
    return;
  }

  const data = imageSheet.getDataRange().getValues();
  const codeRowMap = {};
  for (let i = 1; i < data.length; i++) {
    const code = String(data[i][0] || "").trim();
    if (code) codeRowMap[code] = i + 1;
  }

  const files = folder.getFiles();
  let addedCount = 0, updatedCount = 0, skippedCount = 0;
  const skippedNames = [];

  while (files.hasNext()) {
    const file = files.next();
    if (file.getMimeType().indexOf("image/") !== 0) continue;

    const fileName    = file.getName();
    const productCode = fileName.replace(/\.[^.]+$/, "").trim();
    if (!productCode) continue;

    if (!codeRowMap[productCode] && !_isKnownProductCode(ss, productCode)) {
      skippedCount++;
      skippedNames.push(fileName);
      continue;
    }

    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
    catch(e) { console.error(`共有設定エラー: ${fileName} / ${e.toString()}`); }

    const fileId      = file.getId();
    const croppedUrl  = `https://lh3.googleusercontent.com/d/${fileId}=w300-h300-c`;
    const productName = _getProductNameByCode(ss, productCode);

    if (codeRowMap[productCode]) {
      imageSheet.getRange(codeRowMap[productCode], 2, 1, 3).setValues([[productName, croppedUrl, fileName]]);
      updatedCount++;
    } else {
      const lastRow = imageSheet.getLastRow();
      imageSheet.getRange(lastRow + 1, 1, 1, 4).setValues([[productCode, productName, croppedUrl, fileName]]);
      codeRowMap[productCode] = lastRow + 1;
      addedCount++;
    }
  }

  let msg = `商品写真の同期が完了しました。\n\n新規登録: ${addedCount}件\n更新: ${updatedCount}件`;
  if (skippedCount > 0) {
    msg += `\n\n⚠️ 商品コードとして認識できずスキップしたファイル（${skippedCount}件）:\n` + skippedNames.join("\n") +
      `\n\nファイル名が「個別単価マスタ」の商品コードと完全に一致しているか確認してください。`;
  }
  _safeAlert(msg);
  console.log(msg);
}

function _getProductNameByCode(ss, code) {
  const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
  if (!priceSheet) return "";
  const data = priceSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][2] || "").trim() === code) return String(data[i][3] || "").trim();
  }
  return "";
}

function _isKnownProductCode(ss, code) {
  const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
  if (!priceSheet) return true;
  const data = priceSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][2] || "").trim() === code) return true;
  }
  return false;
}

// ★店舗マスタ列（★2026/11/12変更・項目61）: A店舗コード/B配送店舗/C店舗名/D発注用URL/
//   E〜K納品可能曜日（月〜日の7列、チェックボックス）/L LINE送信先ID/M印刷モード（チェックボックス。
//   OFF＝今まで通り「今月分まるごと」印刷、ON＝その店舗だけ単日印刷モードにする）。
//   以前はE列が「月,火,金,土」のようなカンマ区切りテキスト1列、F列がLINE送信先ID、
//   G列が印刷モード（"SINGLE_DAY"という文字列）だったが、ユーザー要望によりE列を
//   チェックボックス7列（E〜K）に置き換え、押し出された形でF→L、G→Mへ移動した。
//   下のallowedDays/lineTargetは、新しい列位置から読み取った値を「以前と全く同じ形式の
//   文字列」に組み立て直しているため、_getShopWeekdayBlockedDates等の呼び出し側は
//   一切変更不要になっている。
const _SHOP_MASTER_DAY_CHECKBOX_LABELS = ["月", "火", "水", "木", "金", "土", "日"]; // E〜K列の並び順

// ★2026/11/13追加: 店舗マスタのL列（LINE送信先ID）に、本来は空欄にすべきところへ
//   「なし」等のプレースホルダー文言が人の手で入力されているケースがある
//   （HOTEL1899・目黒FLAT・霞が関の3店舗で確認）。これをそのままlineTargetとして
//   使ってしまうと、LINEの送信先IDとして無効なため送信APIが毎回エラーを返し、
//   注文・キャンセルのたびに店舗宛通知処理でエラーが発生し続けてしまう。
//   LINEのグループ/ユーザー/複数人トークのIDは必ずC/U/Rのいずれかで始まる32桁の
//   16進文字列なので、その形式に一致しない文字列は「実質空欄（LINE未登録）」として
//   扱うことで、呼び出し側が元々持っている「if (!shopInfo.lineTarget) return;」と
//   いう空欄スキップ処理がそのまま正しく機能するようにする。
function _isValidLineTargetId(raw) {
  return /^[CUR][0-9a-f]{32}$/.test(String(raw || "").trim());
}
function _normalizeLineTargetId(raw) {
  const v = String(raw || "").trim();
  return _isValidLineTargetId(v) ? v : "";
}
function _resolveShopInfo(ss, shopCode) {
  if (!shopCode) return null;

  // ★2026/09/16追加: getProducts/getHistory/cancelOrder等ほぼ全アクションから無条件で
  //   呼ばれる関数のため、無キャッシュだと店舗マスタシートを毎回フル読み込みしてしまい、
  //   他の処理をキャッシュしても体感速度が改善しない原因になっていた。
  //   店舗マスタの内容が変わるのは稀なので、店舗別曜日キャッシュと同じバージョンキー
  //   （SHOP_WEEKDAY_CACHE_VERSION、店舗マスタ編集時にonEditで自動的に上がる）でキャッシュする。
  const cache    = CacheService.getScriptCache();
  const version  = _getCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");
  const cacheKey = "shopInfo_v" + version + "_" + shopCode;
  const cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch(e) {} }

  const masterSheet = _getSheet(ss, "店舗マスタ", "店舗マスタ");
  if (!masterSheet) return null;
  const masterData = masterSheet.getDataRange().getValues();
  for (let i = 1; i < masterData.length; i++) {
    if (String(masterData[i][0]).trim() === shopCode) {
      // E〜K列（idx4〜10）のチェックボックスから、以前と同じ「月,火,...」形式の文字列を組み立てる。
      const checkedDays = _SHOP_MASTER_DAY_CHECKBOX_LABELS.filter((label, idx) => masterData[i][4 + idx] === true);
      const info = {
        shopCode:     masterData[i][0],
        deliveryBase: String(masterData[i][1] || "baba").trim(),
        shopName:     String(masterData[i][2] || "").trim(),
        allowedDays:  checkedDays.join(","),
        lineTarget:   _normalizeLineTargetId(masterData[i][11]) // ★2026/11/12変更: L列（旧F列から移動）。"なし"等の無効値は空欄扱い（★2026/11/13）
      };
      try { cache.put(cacheKey, JSON.stringify(info), 1800); }
      catch(e) { console.error("店舗情報キャッシュ保存エラー: " + e.toString()); }
      return info;
    }
  }
  return null;
}

function _getActiveAnnouncements(ss, shopCode, deliveryBase) {
  // ★2026/09/16追加: getProductsのたびに無条件でお知らせシートをフル読み込みしていたため、
  //   他の処理をキャッシュしても体感速度が改善しない原因の一つになっていた。
  //   結果は「今日の日付」に依存するのでキー自体に日付を含めてキャッシュし、
  //   お知らせシート編集時はonEditでANNOUNCEMENTS_CACHE_VERSIONを上げて即座に無効化する。
  const cache     = CacheService.getScriptCache();
  const annVersion = _getCacheVersion("ANNOUNCEMENTS_CACHE_VERSION");
  const todayStr   = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const cacheKey   = "announcements_v" + annVersion + "_" + todayStr + "_" + deliveryBase + "_" + shopCode;
  const cachedAnn  = cache.get(cacheKey);
  if (cachedAnn) { try { return JSON.parse(cachedAnn); } catch(e) {} }

  const sheet = ss.getSheetByName("お知らせ");
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  const result = [];

  for (let i = 1; i < data.length; i++) {
    const enabled = String(data[i][0] || "").trim().toUpperCase() === "TRUE";
    if (!enabled) continue;

    const rawStart    = data[i][1];
    const rawEnd      = data[i][2];
    const targetBase  = String(data[i][3] || "").trim();
    const targetShops = String(data[i][4] || "").trim();
    const message     = String(data[i][5] || "").trim();
    const linkUrl      = String(data[i][6] || "").trim();
    const linkLabelRaw = String(data[i][7] || "").trim();
    if (!message) continue;

    const startStr = rawStart instanceof Date ? Utilities.formatDate(rawStart, "Asia/Tokyo", "yyyy-MM-dd") : String(rawStart || "").trim();
    const endStr = rawEnd instanceof Date ? Utilities.formatDate(rawEnd, "Asia/Tokyo", "yyyy-MM-dd") : String(rawEnd || "").trim();

    if (startStr && todayStr < startStr) continue;
    if (endStr   && todayStr > endStr)   continue;
    if (targetBase && targetBase !== deliveryBase) continue;

    if (targetShops) {
      const shopList = targetShops.split(",").map(s => s.trim());
      if (!shopList.includes(shopCode)) continue;
    }

    const item = { id: "ann-" + (i + 1), message };
    if (linkUrl) { item.linkUrl = linkUrl; item.linkLabel = linkLabelRaw || "詳しくはこちら"; }
    result.push(item);
  }

  try { cache.put(cacheKey, JSON.stringify(result), 1800); }
  catch(e) { console.error("お知らせキャッシュ保存エラー: " + e.toString()); }
  return result;
}

// ============================================================
//  ★2026/11/27新規追加: 「お知らせ」シートの内容を、LINE登録済みの
//  卸先グループへも一斉送信できるようにする機能（年末年始の案内等、
//  価格改定以外の自由な文面をLINEにも流したいという要望への対応）。
//
//  「お知らせ」シートのI列「LINE一斉送信」にチェックを入れ、J列「LINE送信結果」が
//  空欄の行だけが対象（送信後はJ列に結果が自動記録され、二重送信を防止する。
//  再送したい場合はJ列を手動で空にしてから再実行する）。
//  対象拠点・対象店舗コードの絞り込みは、発注画面表示用の_getActiveAnnouncementsと
//  同じ考え方（空欄=全対象、入力があれば完全一致）。ただし開始日・終了日による
//  期間の絞り込みは行わない（LINE送信はボタンを押した時点での能動的な一回限りの
//  操作のため、表示用の期間設定とは独立させている）。「有効」列がFALSEの行は、
//  アプリ内表示と同様にLINE送信の対象からも除外する。
// ============================================================
function sendAnnouncementsToLine() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    _safeAlert("他の処理が実行中のため中断しました（ロック取得失敗）。時間をおいて再実行してください。");
    return;
  }
  try {
    return _sendAnnouncementsToLineCore();
  } finally {
    lock.releaseLock();
  }
}

function _sendAnnouncementsToLineCore() {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);

  const sheet = ss.getSheetByName("お知らせ");
  if (!sheet) { _safeAlert("「お知らせ」シートが見つかりません。"); return; }

  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { _safeAlert("店舗マスタが見つかりません。"); return; }

  const data       = sheet.getDataRange().getValues();
  const masterData = masterSheet.getDataRange().getValues();

  if (data.length < 1 || data[0].length < 10) {
    _safeAlert("「お知らせ」シートにLINE一斉送信用の列（I列・J列）が見つかりません。先に addLineBroadcastColumnsToAnnouncements_20261127() を1度実行してください。");
    return;
  }

  const shops = [];
  for (let i = 1; i < masterData.length; i++) {
    const shopCode = String(masterData[i][0] || "").trim();
    if (!shopCode) continue;
    shops.push({
      shopCode,
      deliveryBase: String(masterData[i][1] || "baba").trim(),
      shopName:     String(masterData[i][2] || "").trim(),
      lineTarget:   _normalizeLineTargetId(masterData[i][11]) // L列（店舗マスタのLINE送信先ID）
    });
  }

  let targetRowCount    = 0;
  let totalSent         = 0;
  let totalSkippedNoLine = 0;
  let totalFailed        = 0;
  const rowSummaries = [];

  for (let i = 1; i < data.length; i++) {
    const enabled      = String(data[i][0] || "").trim().toUpperCase() === "TRUE";
    const requestLine   = data[i][8] === true;  // I列: LINE一斉送信（チェックボックス）
    const alreadySent  = String(data[i][9] || "").trim(); // J列: LINE送信結果（既に値があればスキップ）
    if (!enabled || !requestLine || alreadySent) continue;

    const message = String(data[i][5] || "").trim();
    if (!message) continue;

    targetRowCount++;

    const targetBase   = String(data[i][3] || "").trim();
    const targetShops  = String(data[i][4] || "").trim();
    const linkUrl       = String(data[i][6] || "").trim();
    const linkLabelRaw  = String(data[i][7] || "").trim();

    let lineText = message;
    if (linkUrl) lineText += `\n\n${linkLabelRaw || "詳しくはこちら"}:\n${linkUrl}`;

    const targetShopList = targetShops
      ? targetShops.split(",").map(s => s.trim()).filter(s => s)
      : null;

    let sentCount = 0, skippedCount = 0, failedCount = 0;

    shops.forEach(shop => {
      if (targetBase && shop.deliveryBase !== targetBase) return;
      if (targetShopList && !targetShopList.includes(shop.shopCode)) return;
      if (!shop.lineTarget) { skippedCount++; return; }
      try {
        _sendLineMessage(config, shop.lineTarget, lineText);
        sentCount++;
      } catch(err) {
        console.error(`お知らせLINE一斉送信エラー: ${shop.shopName} / ${err.toString()}`);
        failedCount++;
      }
    });

    const resultText = `送信完了: ${Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd HH:mm")}（成功${sentCount}件／LINE未登録${skippedCount}件／失敗${failedCount}件）`;
    sheet.getRange(i + 1, 10).setValue(resultText); // J列

    totalSent          += sentCount;
    totalSkippedNoLine += skippedCount;
    totalFailed        += failedCount;
    rowSummaries.push(`${i + 1}行目「${message.slice(0, 20)}${message.length > 20 ? "…" : ""}」: ${resultText}`);
  }

  if (targetRowCount === 0) {
    _safeAlert(
      "LINE送信対象の行が見つかりませんでした。\n\n" +
      "対象になるのは「有効」と「LINE一斉送信」の両方にチェックが入っていて、まだ「LINE送信結果」が空欄の行だけです。" +
      "再送したい場合は、該当行のJ列（LINE送信結果）を空にしてから、もう一度実行してください。"
    );
    return;
  }

  let msg = `お知らせのLINE一斉送信が完了しました。\n\n対象行数: ${targetRowCount}件\n送信成功: 合計${totalSent}件\nLINE未登録でスキップ: 合計${totalSkippedNoLine}件`;
  if (totalFailed > 0) msg += `\n送信失敗: 合計${totalFailed}件（実行ログを確認してください）`;
  msg += `\n\n` + rowSummaries.join("\n");
  _safeAlert(msg);
  console.log(msg);
}

function createAnnouncementsSheet() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  let   sheet = ss.getSheetByName("お知らせ");
  if (sheet) { _safeAlert("「お知らせ」シートはすでに存在します。"); return; }

  sheet = ss.insertSheet("お知らせ");
  const rows = [
    ["有効", "開始日", "終了日", "対象拠点(空欄=全拠点)", "対象店舗コード(空欄=全店舗、カンマ区切り)", "本文", "リンクURL(任意)", "リンク文言(任意、空欄なら「詳しくはこちら」)", "LINE一斉送信", "LINE送信結果（自動入力）"],
    ["FALSE", "", "", "", "", "（例）7月より一部商品の価格を改定しました。詳しくは価格表をご確認ください。", "", "", "FALSE", ""]
  ];
  sheet.getRange(1, 1, rows.length, 10).setValues(rows);
  sheet.getRange(1, 1, 1, 10).setFontWeight("bold").setBackground("#f3f4f6");
  sheet.setColumnWidth(1, 60);
  sheet.setColumnWidth(2, 100);
  sheet.setColumnWidth(3, 100);
  sheet.setColumnWidth(4, 150);
  sheet.setColumnWidth(5, 220);
  sheet.setColumnWidth(6, 400);
  sheet.setColumnWidth(7, 250);
  sheet.setColumnWidth(8, 200);
  sheet.setColumnWidth(9, 120);
  sheet.setColumnWidth(10, 320);
  sheet.getRange(2, 9, 1, 1).insertCheckboxes();

  _safeAlert(
    "「お知らせ」シートを作成しました！\n有効をTRUEにして、本文を入力すると発注画面に表示されます。\nリンクURL列にURLを入れると、お知らせにリンクボタンが付きます。\n\n" +
    "I列「LINE一斉送信」にもチェックを入れてsendAnnouncementsToLine()を実行すると、LINE登録済みの店舗グループへも同じ内容を一斉送信できます（J列に送信結果が自動記録されます）。"
  );
}

// ★2026/11/27新規追加: 既にある「お知らせ」シートに、LINE一斉送信用の列
//   （I列「LINE一斉送信」・J列「LINE送信結果」）を追加するための1回限りの
//   手動実行専用関数。本番の「お知らせ」シートはcreateAnnouncementsSheetより前から
//   存在しているため、この関数を1度だけ実行して列を追加する必要がある。
function addLineBroadcastColumnsToAnnouncements_20261127() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("お知らせ");
  if (!sheet) { _safeAlert("「お知らせ」シートが見つかりません。"); return; }

  const existingHeader = String(sheet.getRange(1, 9).getValue() || "").trim();
  if (existingHeader === "LINE一斉送信") {
    _safeAlert("すでにLINE一斉送信用の列が追加済みのようです。処理を中断しました（二重実行防止）。");
    return;
  }

  sheet.getRange(1, 9).setValue("LINE一斉送信").setFontWeight("bold").setBackground("#f3f4f6");
  sheet.getRange(1, 10).setValue("LINE送信結果（自動入力）").setFontWeight("bold").setBackground("#f3f4f6");
  sheet.setColumnWidth(9, 120);
  sheet.setColumnWidth(10, 320);

  const lastRow = Math.max(sheet.getLastRow(), 20); // 今後しばらく行を追加してもチェックボックスが続くよう、ある程度余裕を持たせておく
  if (lastRow >= 2) {
    sheet.getRange(2, 9, lastRow - 1, 1).insertCheckboxes();
  }

  _safeAlert(
    "「お知らせ」シートにLINE一斉送信用の列を追加しました。\n\n" +
    "I列「LINE一斉送信」にチェックを入れた行（かつ「有効」もTRUEの行）だけが、次に sendAnnouncementsToLine() を実行したときにLINE登録済みの店舗へ一斉送信されます。\n" +
    "送信結果はJ列に自動で記録され、一度送信された行は再実行しても重複送信されません（再送したい場合はJ列を手動で空にしてください）。"
  );
}

function createPriceNoticeTemplateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const SHEET_NAME = "価格改定案内";
  if (ss.getSheetByName(SHEET_NAME)) { _safeAlert(`「${SHEET_NAME}」タブはすでに存在します。`); return; }

  const sheet = ss.insertSheet(SHEET_NAME);
  sheet.setColumnWidths(1, 6, 130);

  function mergedText(row, text, opts = {}) {
    const range = sheet.getRange(row, 1, 1, 6);
    range.merge();
    range.setValue(text);
    range.setWrap(true);
    if (opts.align)  range.setHorizontalAlignment(opts.align);
    if (opts.bold)   range.setFontWeight("bold");
    if (opts.size)   range.setFontSize(opts.size);
    if (opts.color)  range.setFontColor(opts.color);
    sheet.setRowHeight(row, opts.height || 24);
  }

  mergedText(1, "2026年◯月◯日", { align: "right" });
  mergedText(3, "お取引先様各位");
  mergedText(5, "FLAT Bakery", { align: "right", bold: true });
  mergedText(7, "卸価格改定のお知らせ", { align: "center", bold: true, size: 18, height: 32 });
  mergedText(9,
    "平素より格別のご愛顧を賜り、誠にありがとうございます。このたび、原材料費および物流費の高騰に伴い、誠に恐縮ではございますが、下記の通り卸価格を改定させていただくこととなりました。何卒ご理解賜りますようお願い申し上げます。",
    { height: 60 });
  mergedText(11, "【改定日】", { bold: true });
  mergedText(12, "2026年◯月◯日 納品分より");
  mergedText(14, "【新価格一覧】", { bold: true });

  const headerRow = 16;
  sheet.getRange(headerRow, 2, 1, 4).setValues([["商品名", "現行価格（税抜）", "新価格（税抜）", "差額"]]);
  sheet.getRange(headerRow, 2, 1, 4).setFontWeight("bold").setBackground("#f3e8d8").setHorizontalAlignment("center");

  const sampleRows = [
    ["（例）角食FLAT 1本", 380, 420, "=D17-C17"],
    ["", "", "", ""], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""],
  ];
  sheet.getRange(headerRow + 1, 2, sampleRows.length, 4).setValues(sampleRows);
  sheet.getRange(headerRow, 2, sampleRows.length + 1, 4).setBorder(true, true, true, true, true, true);
  sheet.getRange(headerRow + 1, 3, sampleRows.length, 2).setNumberFormat("¥#,##0");

  const noteRow = headerRow + sampleRows.length + 2;
  mergedText(noteRow, "ご不明な点がございましたら、担当者までお気軽にお問い合わせください。今後とも変わらぬご愛顧のほど、よろしくお願いいたします。", { height: 40 });
  mergedText(noteRow + 2, "FLAT Bakery（馬場／高円寺）　担当：中島", { align: "right" });

  sheet.setFrozenRows(0);

  _safeAlert(
    `「${SHEET_NAME}」タブを作成しました！\n\n` +
    `内容を自由に書き換えて、準備ができたら exportPriceNoticeToPdf 関数を実行すると、` +
    `PDF化してGoogleドライブに保存し、共有リンクを表示します。\n\n` +
    `★店舗ごとに自動生成したい場合は、この手動タブではなく generatePriceRevisionNotices() を使ってください。`
  );
}

function exportPriceNoticeToPdf() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const SHEET_NAME = "価格改定案内";
  const sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    _safeAlert(`「${SHEET_NAME}」タブが見つかりません。先に createPriceNoticeTemplateSheet を実行してください。`);
    return;
  }

  try {
    const EXPORT_RANGE = "A1:F40";
    const blob = _exportSheetAsPdf(ss, sheet, EXPORT_RANGE);
    const timestamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyyMMdd-HHmm");
    blob.setName(`${SHEET_NAME}_${timestamp}.pdf`);

    const FOLDER_NAME = "お知らせPDF";
    const folders = DriveApp.getFoldersByName(FOLDER_NAME);
    const folder  = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);

    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const url = file.getUrl();
    _safeAlert(
      `PDFを作成しました！\n\n` +
      `このURLを「お知らせ」シートのリンクURL列に貼り付けてください:\n\n${url}\n\n` +
      `※実行するたびに新しいファイル（新しいURL）が作られます。\n` +
      `　過去のお知らせに使ったURLは古いPDFのままリンクし続けるので、` +
      `内容を更新したら「お知らせ」シート側のURLも貼り直してください。`
    );
    console.log(`価格改定案内PDF作成: ${url}`);
  } catch(err) {
    console.error("価格改定案内PDF作成エラー: " + err.toString());
    _safeAlert("PDF作成に失敗しました: " + err.toString());
  }
}

function _isCancelAllowed(deliveryDateStr, isAdmin) {
  const parts = String(deliveryDateStr).split("-");
  if (parts.length !== 3) return false;
  const deliveryDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const deadline = new Date(deliveryDate);
  deadline.setDate(deadline.getDate() - (isAdmin ? 1 : 3));
  deadline.setHours(18, 0, 0, 0);
  return new Date() <= deadline;
}

function _resolveGroupId(config, deliveryBase) {
  if (deliveryBase === "kouenji") return config["GROUP_ID_KOUENJI"] || "";
  if (deliveryBase === "baba")    return config["GROUP_ID_BABA"]    || "";
  if (deliveryBase === "test")    return config["TEST_GROUP_ID"]    || "";
  console.error("未知のdeliveryBaseです（グループ通知をスキップしました）: " + deliveryBase);
  return "";
}

function _getSheet(ss, exactName, keyword) {
  const byName = ss.getSheetByName(exactName);
  if (byName) return byName;
  return ss.getSheets().find(s => s.getName().includes(keyword)) || null;
}

function _safeAlert(message) {
  try { SpreadsheetApp.getUi().alert(message); }
  catch(e) { console.log("[alert代替ログ] " + message); }
}

function _jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function _getDayLabel(dateStr) {
  const days = ["（日）", "（月）", "（火）", "（水）", "（木）", "（金）", "（土）"];
  const d = new Date(dateStr + "T00:00:00");
  return days[d.getDay()];
}

// ★変更: 先頭で action=uploadProductPhoto を判定し、写真アップロード
// 処理へ振り分ける。actionパラメータが無い場合（＝LINEからの通常の
// Webhook呼び出し）は従来通りの処理を行う。
function doPost(e) {
  const postParams = e && e.parameter ? e.parameter : {};
  if (postParams.action === "uploadProductPhoto") {
    return _handleUploadProductPhoto(e);
  }

  const events = JSON.parse(e.postData.contents).events;
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);

  events.forEach(event => {
    if (event.source.type === "group") {
      const groupId = event.source.groupId;
      _setConfigValue(ss, "GROUP_ID_LATEST", groupId, "直近Webhookで取得したグループID（新規グループ用）");
    }
    if (event.source.type === "user" && event.message && event.message.text === "MYID") {
      const userId     = event.source.userId;
      const LINE_TOKEN = config["LINE_TOKEN"] || "";
      _setConfigValue(ss, "USER_ID_LATEST", userId, "直近「MYID」送信で取得したUserID（新規管理者登録用）");
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
        method:  "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
        payload: JSON.stringify({
          replyToken: event.replyToken,
          messages: [{ type: "text", text: `✅ UserID を取得しました！\n${userId}\n\n「システム設定」シートのUSER_ID_LATESTに保存しました。` }]
        })
      });
    }

    // ★変更: 「ID登録」単体なら店舗名の自動判定→確認方式、
    //   「ID登録 (店舗コード)」「ID登録強制 (店舗コード)」は従来通りの直接指定方式
    if (event.message && event.message.type === "text") {
      const text = String(event.message.text || "").trim();
      if (text === "ID登録") {
        _handleShopIdAutoDetect(ss, config, event);
      } else if (text.startsWith("ID登録")) {
        _handleShopIdRegistration(ss, config, event);
      } else if (text === "はい" || text === "はい。") {
        _handleShopIdConfirmation(ss, config, event);
      }
    }
  });
}

// event.source.type が "group" ならgroupId、"room"ならroomId、
// "user"ならuserIdを、指定された店舗コードの行（店舗マスタF列）に保存する
function _handleShopIdRegistration(ss, config, event) {
  const LINE_TOKEN = config["LINE_TOKEN"] || "";
  const text = String(event.message.text || "").trim();
  const isForce = text.startsWith("ID登録強制");
  const shopCode = text.replace(/^ID登録強制/, "").replace(/^ID登録/, "").trim();

  function reply(msg) {
    if (!LINE_TOKEN || !event.replyToken) return;
    try {
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
        method:  "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
        payload: JSON.stringify({ replyToken: event.replyToken, messages: [{ type: "text", text: msg }] })
      });
    } catch(e) { console.error("ID登録返信エラー: " + e.toString()); }
  }

  if (!shopCode) {
    reply("店舗コードが指定されていません。\n例:「ID登録 no」のように、半角スペースの後に店舗コードを入力してください。\n（グループ名からの自動判定を使いたい場合は「ID登録」とだけ送ってください）");
    return;
  }

  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { reply("店舗マスタが見つかりませんでした。"); return; }

  const data = masterSheet.getDataRange().getValues();
  let targetRow = -1;
  let shopName  = "";
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === shopCode) {
      targetRow = i + 1;
      shopName  = String(data[i][2] || "").trim();
      break;
    }
  }

  if (targetRow === -1) {
    reply(`店舗コード「${shopCode}」が店舗マスタに見つかりませんでした。スペルを確認してください。`);
    return;
  }

  let targetId = "";
  if (event.source.type === "group")      targetId = event.source.groupId;
  else if (event.source.type === "room")  targetId = event.source.roomId;
  else if (event.source.type === "user")  targetId = event.source.userId;

  if (!targetId) {
    reply("送信元のIDを取得できませんでした。");
    return;
  }

  // ★新規追加: 既に別のIDが登録済みなら、上書きせず警告する（誤爆防止）
  // ★2026/11/12変更（項目61）: LINE送信先ID列が旧F列（idx5）から新L列（idx11）へ移動したため追従。
  // ★2026/11/13変更: 「なし」等の無効なプレースホルダー文言は「既に登録済み」と誤認しないよう、
  //   有効なLINE ID形式かどうかを判定してから比較する（HOTEL1899等で発覚）。
  const existingId = _normalizeLineTargetId(data[targetRow - 1][11]);
  if (existingId && existingId !== targetId && !isForce) {
    reply(`⚠️「${shopName || shopCode}」には既に別のLINE送信先が登録されています。\n本当にこのトークで上書きする場合は「ID登録強制 ${shopCode}」と送ってください。`);
    return;
  }

  masterSheet.getRange(targetRow, 12).setValue(targetId); // L列（★2026/11/12変更: 旧F列から移動）
  // ★2026/11/24追加: この書き込みはスクリプトからのsetValue()のため、手動編集時のみ発火する
  //   onEdit(店舗マスタ編集検知)は発火しない。そのままだと_resolveShopInfoの店舗情報キャッシュ
  //   （最大30分）が更新されず、登録直後に届いた注文で「店舗自身のLINEグループへの注文確認」が
  //   古いキャッシュ（LINE送信先ID空欄）を参照してしまい、無言でスキップされるバグがあったため、
  //   ここで明示的にキャッシュを無効化する。
  _bumpCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");
  reply(`✅ 「${shopName || shopCode}」のLINE送信先として、このトークを登録しました。`);
  console.log(`ID登録: ${shopCode} (${shopName}) → ${targetId}`);
}

function _setConfigValue(ss, key, value, description) {
  const sheet = ss.getSheetByName("システム設定");
  if (!sheet) { console.error("「システム設定」シートが見つかりません"); return; }
  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === key) { sheet.getRange(i + 1, 2).setValue(value); return; }
  }
  const lastRow = sheet.getLastRow();
  sheet.getRange(lastRow + 1, 1, 1, 3).setValues([[key, value, description || ""]]);
}

function _notifyError(config, location, errorMsg, orderId, shopName) {
  const LINE_TOKEN = config["LINE_TOKEN"] || "";
  if (!LINE_TOKEN) return;

  // ★2026/09/07修正: 以前はNOTIFY_USER_IDとADMIN_USER_ID_2だけをハードコードしていたため、
  //   ADMIN_USER_ID_1（イサム）は含まれておらず、ADMIN_USER_ID_3以降を追加しても
  //   ここには自動反映されなかった。getProducts等の管理者判定と同じく、
  //   「ADMIN_USER_ID」で始まるキーを全て動的に拾うようにし、今後IDを増やしても
  //   コード変更なしで全員にエラー通知が届くようにする。
  const recipients = [config["NOTIFY_USER_ID"] || ""];
  Object.keys(config).forEach(key => {
    if (key.startsWith("ADMIN_USER_ID") && config[key]) recipients.push(config[key]);
  });
  const uniqueRecipients = recipients.filter(id => id).filter((id, idx, arr) => arr.indexOf(id) === idx);
  if (uniqueRecipients.length === 0) return;

  const msg = `🚨【システムエラー通知】\n店舗: ${shopName || "不明"}\n発注番号: ${orderId || "不明"}\nエラー箇所: ${location}\nエラー内容: ${errorMsg}`;

  uniqueRecipients.forEach(userId => {
    try {
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
        method:  "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
        payload: JSON.stringify({ to: userId, messages: [{ type: "text", text: msg }] })
      });
    } catch(e) { console.error("エラー通知の送信に失敗: " + e.toString()); }
  });
}

function _incrementLineCount(ss, config, count = 1) {
  const sheet = ss.getSheetByName("システム設定");
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === "LINE_COUNT") {
      const current = Number(data[i][1] || 0);
      const updated = current + count;
      sheet.getRange(i + 1, 2).setValue(updated);
      _checkLineCountWarning(current, updated, config);
      return;
    }
  }
}

function _checkLineCountWarning(previousCount, updatedCount, config) {
  const LINE_TOKEN    = config["LINE_TOKEN"]     || "";
  const ADMIN_USER_ID = config["NOTIFY_USER_ID"] || "";
  if (!LINE_TOKEN || !ADMIN_USER_ID) return;

  const LIMIT           = 5000;
  const remainingBefore = LIMIT - previousCount;
  const remainingAfter  = LIMIT - updatedCount;

  const thresholds = [
    { value: 500, msg: `⚠️【LINE送信数警告】\n今月の残り送信数が500通を切りました。\n現在: ${updatedCount}通 / ${LIMIT}通` },
    { value: 200, msg: `🚨【LINE送信数警告】\n今月の残り送信数が200通を切りました！\n現在: ${updatedCount}通 / ${LIMIT}通` },
    { value: 50,  msg: `🆘【LINE送信数 残りわずか】\n今月の残り送信数が50通を切りました！\n現在: ${updatedCount}通 / ${LIMIT}通` }
  ];

  thresholds.forEach(t => {
    if (remainingBefore > t.value && remainingAfter <= t.value) {
      try {
        UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
          method:  "post",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
          payload: JSON.stringify({ to: ADMIN_USER_ID, messages: [{ type: "text", text: t.msg }] })
        });
      } catch(e) { console.error("警告通知送信エラー: " + e.toString()); }
    }
  });
}

function resetMonthlyLineCount() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("システム設定");
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === "LINE_COUNT") {
      sheet.getRange(i + 1, 2).setValue(0);
      console.log("月間LINE送信カウントをリセットしました");
      return;
    }
  }
}

function debugSendToGroup() {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);
  const LINE_TOKEN = config["LINE_TOKEN"]      || "";
  const TEST_GROUP = config["GROUP_ID_BABA"]   || "";
  try {
    const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
      method:  "post",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
      payload: JSON.stringify({ to: TEST_GROUP, messages: [{ type: "text", text: "【デバッグ】テスト送信です" }] })
    });
    console.log("テキスト送信結果: " + res.getResponseCode() + " / " + res.getContentText());
  } catch(e) { console.error("テキスト送信エラー: " + e.toString()); }
}

function sendToSummaryGroup(config, shopName, deliveryBase, results, notes) {
  const groupId = _resolveGroupId(config, deliveryBase);
  if (!groupId) return;

  let msg = `発注店舗: ${shopName}様\n`;
  if (results.length > 1) msg += `（${results.length}日分まとめてのご注文です）\n`;

  results.forEach(r => {
    msg += `\n■ 納品希望日: ${r.deliveryDate}${_getDayLabel(r.deliveryDate)}\n`;
    r.items.forEach(item => { msg += `・${item.productName} × ${item.quantity}個\n`; });
  });

  if (notes) msg += `\n備考: ${notes}`;
  _sendLineMessage(config, groupId, msg);
}

function sendCancelNotification(config, shopName, deliveryBase, deliveryDate, orderId, items) {
  const groupId = _resolveGroupId(config, deliveryBase);
  if (!groupId) return;

  let msg = `【⚠️ 注文キャンセルの連絡】\n店舗: ${shopName}様\n納品希望日: ${deliveryDate}${_getDayLabel(deliveryDate)}\n発注番号: ${orderId}\n`;
  if (items && items.length > 0) {
    items.forEach(item => { msg += `・${item.productName} × ${item.quantity}個\n`; });
  }
  msg += `\n上記の注文がキャンセルされました。`;
  _sendLineMessage(config, groupId, msg);
}

// ★2026/11/12追加（item59）: ヘンリー原宿店で「注文自体はサーバーに正常に記録されたが、
//   店舗への発注確認返信もエラー通知も一切届かない」というサイレント障害が発生した。
//   原因は、発注確認の返信が従来LIFF（お客様のスマホ上のJS・liff.sendMessages）経由でのみ
//   行われており、お客様側の実行環境（アプリのバックグラウンド化・通信切断等）に完全に
//   依存していたため。お客様の端末側の状態に関係なく確実に届くよう、注文を受け付けた
//   サーバー（GAS）自身が、店舗自身のLINEグループ（shopInfo.lineTarget）へ直接返信する。
//   見た目は従来お客様の端末から送っていたFlexメッセージ（カード形式）とほぼ同じものを再現。
//   呼び出し元で try/catch + _notifyError で囲むことを前提とし、この関数自体はエラーを
//   握りつぶさずそのまま投げる（sendToSummaryGroup等、他の送信系関数と同じ方針）。
function sendOrderConfirmationToShop(config, shopInfo, results, notes) {
  if (!shopInfo || !shopInfo.lineTarget) return;
  const DAYS_JP  = ["（日）","（月）","（火）","（水）","（木）","（金）","（土）"];
  const orderUrl = `https://liff.line.me/${LIFF_ID}?shop=${encodeURIComponent(shopInfo.shopCode)}`;

  const dateBlocks = [];
  results.forEach(r => {
    const d = new Date(r.deliveryDate + "T00:00:00");
    dateBlocks.push({
      type: "text", text: `📅 ${r.deliveryDate}${DAYS_JP[d.getDay()]}`,
      size: "sm", weight: "bold", color: "#92400e", margin: "md"
    });
    (r.items || []).forEach(item => {
      dateBlocks.push({
        type: "box", layout: "baseline", margin: "xs",
        contents: [
          { type: "text", text: `・${item.productName}`, size: "xs", color: "#333333", flex: 4, wrap: true },
          { type: "text", text: `× ${item.quantity}個`, size: "xs", color: "#333333", flex: 2, align: "end" },
          { type: "text", text: `¥${Number(item.subtotal || 0).toLocaleString()}`, size: "xs", color: "#666666", flex: 2, align: "end" }
        ]
      });
    });
    // ★r.totalInTaxは_processSubmitOrder側で同じitems配列から計算済みの値なので、
    //   ここで再計算せずそのまま使うことで、表示金額のズレを防ぐ。
    dateBlocks.push({
      type: "box", layout: "baseline", margin: "sm",
      contents: [
        { type: "text", text: "この日の税込合計", size: "xs", color: "#888888", flex: 3 },
        { type: "text", text: `¥${Number(r.totalInTax || 0).toLocaleString()}`, size: "xs", color: "#b45309", flex: 3, align: "end", weight: "bold" }
      ]
    });
  });

  if (notes) {
    dateBlocks.push({ type: "text", text: `備考: ${notes}`, size: "xs", color: "#888888", margin: "md", wrap: true });
  }

  const grandInTax = results.reduce((sum, r) => sum + Number(r.totalInTax || 0), 0);
  const totalSummaryBlock = results.length === 1 ? [
    { type: "separator", margin: "md" },
    {
      type: "box", layout: "baseline", margin: "md",
      contents: [
        { type: "text", text: "税込合計", size: "sm", color: "#333333", flex: 3, weight: "bold" },
        { type: "text", text: `¥${grandInTax.toLocaleString()}`, size: "sm", color: "#b45309", flex: 3, align: "end", weight: "bold" }
      ]
    }
  ] : [];

  const contents = {
    type: "bubble",
    styles: { header: { backgroundColor: "#92400e" } },
    header: { type: "box", layout: "vertical", contents: [
      { type: "text", text: "🍞 ご注文ありがとうございます", color: "#ffffff", size: "sm", weight: "bold" }
    ]},
    body: {
      type: "box", layout: "vertical", spacing: "sm",
      contents: [
        { type: "box", layout: "baseline", contents: [
          { type: "text", text: "店舗名", size: "xs", color: "#888888", flex: 2 },
          { type: "text", text: `${shopInfo.shopName}様`, size: "sm", color: "#333333", flex: 5, weight: "bold", wrap: true }
        ]},
        { type: "separator", margin: "md" },
        ...dateBlocks,
        ...totalSummaryBlock
      ]
    },
    footer: { type: "box", layout: "vertical", contents: [
      { type: "button", style: "primary", color: "#b45309", height: "sm",
        action: { type: "uri", label: "📋 次回の発注はこちら", uri: orderUrl } }
    ]}
  };

  const altText = `【ご注文ありがとうございます】${shopInfo.shopName}様 / ${results.length}日分`;
  _sendLineFlexMessage(config, shopInfo.lineTarget, altText, contents);
}

// ★2026/11/12追加（item59）: キャンセル確認も同様の理由でサーバー側から店舗グループへ直接送信する。
//   文言はこれまでLIFF側から送っていたキャンセル確認メッセージと同じにしている。
function sendCancelConfirmationToShop(config, shopInfo, shopName, deliveryDate, orderId, items) {
  if (!shopInfo || !shopInfo.lineTarget) return;
  let msg = `【注文キャンセルのご連絡】\n店舗: ${shopName}様\n納品希望日: ${deliveryDate}${_getDayLabel(deliveryDate)}\n発注番号: ${orderId}\n`;
  if (items && items.length > 0) { items.forEach(item => { msg += `・${item.productName} × ${item.quantity}個\n`; }); }
  msg += `\n上記の注文をキャンセルしました。`;
  _sendLineMessage(config, shopInfo.lineTarget, msg);
}

// ★2026/09/06修正: 換算比率が逆だった（枚切りとホールを取り違えていた）ため訂正。
//   sendDailySummary（明後日分の納品まとめ）向け「必要食パン本数」の換算。
//   ・「ミニ角食」を含む商品名は対象外（0）
//   ・「角食」を含み、かつ「枚切り」を含む商品名（例:「角食8枚切り」）→ 1個あたり1/3本
//     （1本を3等分してスライスにしているため、3個の注文で1本分になる）
//   ・「角食」を含み、かつ「1本」を含む商品名（例:「角食1本」）→ 1個あたりそのまま1本
//   ・上記以外（角食を含まない商品や、ミニ角食）は対象外（0）
//   ※商品名の表記ゆれ（店舗ごとに多少違う可能性）に対応するため、完全一致ではなく部分一致で判定する。
function _calcBreadLoafUnits(productName, qty) {
  const name = String(productName || "");
  if (name.includes("ミニ")) return 0;
  if (!name.includes("角食")) return 0;
  if (name.includes("枚切り")) return qty * (1 / 3);
  if (name.includes("1本")) return qty * 1;
  return 0;
}

function sendDailySummary() {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);
  const GROUP_IDS  = { baba: config["GROUP_ID_BABA"] || "", kouenji: config["GROUP_ID_KOUENJI"] || "" };

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 2);
  const targetStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth()+1).padStart(2,"0")}-${String(tomorrow.getDate()).padStart(2,"0")}`;
  const dayLabel  = _getDayLabel(targetStr);

  const historySheet = ss.getSheetByName("注文履歴");
  const masterSheet  = _getSheet(ss, "店舗マスタ", "店舗マスタ");
  if (!historySheet || !masterSheet) return;

  const historyData = historySheet.getDataRange().getValues();
  const masterData  = masterSheet.getDataRange().getValues();

  const deliveryBaseMap = {};
  for (let i = 1; i < masterData.length; i++) {
    const code = String(masterData[i][0]).trim();
    const base = String(masterData[i][1] || "baba").trim();
    if (code) deliveryBaseMap[code] = base;
  }

  const summaries = { baba: {}, kouenji: {} };

  for (let i = 1; i < historyData.length; i++) {
    const row    = historyData[i];
    const status = String(row[14] || "").trim();
    if (status === "キャンセル") continue;

    const rawDate5    = row[5];
    const delivDate   = rawDate5 instanceof Date ? Utilities.formatDate(rawDate5, "JST", "yyyy-MM-dd") : String(rawDate5 || "").trim();
    const shopName    = String(row[3] || "").trim();
    const shopCode    = String(row[4] || "").trim();
    const productName = String(row[7] || "").trim();
    const quantity    = Number(row[9] || 0);

    if (delivDate !== targetStr || !shopName || !productName || quantity <= 0) continue;

    const base = deliveryBaseMap[shopCode] || "baba";
    if (base !== "baba" && base !== "kouenji") continue;
    if (!summaries[base][shopName]) summaries[base][shopName] = {};
    summaries[base][shopName][productName] = (summaries[base][shopName][productName] || 0) + quantity;
  }

  ["baba", "kouenji"].forEach(base => {
    const shops     = summaries[base];
    const groupId   = GROUP_IDS[base];
    const shopCount = Object.keys(shops).length;

    // ★2026/11/04追加（項目58）: 毎朝の「明後日分の納品まとめ」は他の投稿（個別の発注確認・
    //   キャンセル通知等）と見た目が同じで、LINEグループを遡って探す際に見つけにくいとの
    //   ユーザー要望。リッチメッセージ化（白地のカード風デザイン）も検討したが、実装の複雑化・
    //   通知プレビューで代替テキストしか見えなくなる・文字のコピーがしづらくなるといった
    //   デメリットがあるため、これまで通りの通常のテキスト投稿のまま、メッセージの上下に
    //   目立つ装飾枠（絵文字＋罫線）を付けて視覚的に差別化する方式を採用。
    const DECOR_LINE = "🍞━━━━━━━━━━━━🍞";

    if (shopCount === 0) {
      // ★2026/08/19修正: _sendLineMessageが例外を投げるようになったため、
      //   baba/kouenjiのforEach内でtry/catchせずに投げっぱなしにすると、
      //   片方が失敗した時点でもう片方の送信が実行されなくなる。個別に囲んで独立させる。
      try { _sendLineMessage(config, groupId, `${DECOR_LINE}\n【${targetStr}${dayLabel}の納品まとめ】\n\n該当する注文はありません。\n${DECOR_LINE}`); }
      catch(e) { console.error(`${base}グループへの送信エラー: ` + e.toString()); _notifyError(config, `納品まとめ送信（${base}）`, e.toString(), "", ""); }
      return;
    }

    let msg            = `${DECOR_LINE}\n【${targetStr}${dayLabel}の納品まとめ】\n`;
    let totalShops     = 0;
    let totalItems     = 0;
    let breadLoafUnits = 0; // ★2026/09/05復元: 必要食パン本数（斤換算）の合計

    Object.keys(shops).forEach(shopName => {
      msg += `\n■ ${shopName}様\n`;
      totalShops++;
      Object.keys(shops[shopName]).forEach(productName => {
        const qty = shops[shopName][productName];
        msg += `・${productName} × ${qty}個\n`;
        totalItems += qty;
        breadLoafUnits += _calcBreadLoafUnits(productName, qty);
      });
    });

    msg += `\n合計 ${totalShops}店舗 / ${totalItems}個`;
    // ★2026/09/05復元・09/06比率修正: 以前あった「必要食パン本数」の表示。
    //   ミニ角食は対象外。「角食◯枚切り」は1/3本、「角食1本」は1本として換算し合計する。
    //   1/3本の端数が絡むと浮動小数点誤差で汚い小数（例: 4.333333333333334）になるため、
    //   表示時のみ小数第2位に丸める（内部の合計値自体は丸めない）。
    if (breadLoafUnits > 0) {
      const breadLoafUnitsDisplay = Math.round(breadLoafUnits * 100) / 100;
      msg += `\n必要食パン本数: ${breadLoafUnitsDisplay}本`;
    }
    msg += `\n${DECOR_LINE}`;
    try {
      _sendLineMessage(config, groupId, msg);
      console.log(`${base}グループへ送信完了。${totalShops}店舗 / ${totalItems}個`);
    } catch(e) {
      console.error(`${base}グループへの送信エラー: ` + e.toString());
      _notifyError(config, `納品まとめ送信（${base}）`, e.toString(), "", "");
    }
  });
}

// ★2026/08/19修正: 以前はUrlFetchApp.fetch()の失敗（LINE側が4xx/5xxを返すケース）を
//   この関数内で握りつぶしてconsole.errorに出すだけで、呼び出し元には一切伝えていなかった。
//   そのため notifyShopGroup・sendToSummaryGroup・sendCancelNotification・
//   generatePriceRevisionNotices など、呼び出し側で try/catch して失敗を検知・報告する
//   設計になっていた箇所が軒並み「実際には失敗しているのに常に成功したものとして扱われる」
//   状態になっていた。muteHttpExceptions:trueにしてレスポンスコードを見て、
//   2xx以外なら例外を投げるように修正（呼び出し元のtry/catchが機能するようにする）。
function _sendLineMessage(config, groupId, text) {
  _sendLineMessages(config, groupId, [{ type: "text", text }]);
}

// ★2026/11/12追加: ヘンリー原宿店の発注確認サイレント障害（item59）対応で、
//   店舗グループ宛の発注確認をFlexメッセージ（カード形式）でサーバー側から送れるようにするため、
//   _sendLineMessageの中身を「messages配列を送る」版として分離した。
//   _sendLineMessage(text専用)は後方互換のためそのまま残し、内部でこちらを呼ぶだけにしている。
function _sendLineMessages(config, groupId, messages) {
  const LINE_TOKEN = config["LINE_TOKEN"] || "";
  if (!LINE_TOKEN || !groupId) {
    const msg = "LINE_TOKEN または groupId が未設定です";
    console.error(msg);
    throw new Error(msg);
  }
  const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
    method:  "post",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
    payload: JSON.stringify({ to: groupId, messages: messages }),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    const errBody = res.getContentText();
    const msg = `LINE送信失敗（HTTP ${code}）: ${errBody}`;
    console.error(msg);
    throw new Error(msg);
  }
  // ★送信人数カウントの失敗は本体の送信成功を無効にしない（別途catchする）
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const memberCount = _getGroupMemberCount(LINE_TOKEN, groupId);
    _incrementLineCount(ss, config, memberCount);
  } catch (err) { console.error("送信人数カウント処理エラー: " + err.toString()); }
}

// ★2026/11/12追加: Flex（カード形式）メッセージを1件送るための薄いラッパー。
function _sendLineFlexMessage(config, groupId, altText, contents) {
  _sendLineMessages(config, groupId, [{ type: "flex", altText, contents }]);
}

function _getGroupMemberCount(lineToken, groupId) {
  try {
    const res = UrlFetchApp.fetch(`https://api.line.me/v2/bot/group/${groupId}/members/count`, {
      method:  "get",
      headers: { "Authorization": "Bearer " + lineToken },
      muteHttpExceptions: true
    });
    const data  = JSON.parse(res.getContentText());
    const count = Number(data.count);
    if (!count || count < 1) return 1;
    return count;
  } catch (err) { console.error("グループ人数取得エラー: " + err.toString()); return 1; }
}

function _analyzeInvoiceSheet(sheet) {
  const data = sheet.getDataRange().getDisplayValues();
  const dateRowPattern = /\d+月\d+日/;
  let firstDateRowIdx = -1;
  let dateColIdx      = -1;

  for (let i = 0; i < data.length - 1; i++) {
    for (let c = 0; c < data[i].length; c++) {
      const v1 = String(data[i][c]     || "").trim();
      const v2 = String(data[i + 1][c] || "").trim();
      if (dateRowPattern.test(v1) && dateRowPattern.test(v2)) { firstDateRowIdx = i; dateColIdx = c; break; }
    }
    if (firstDateRowIdx !== -1) break;
  }

  if (firstDateRowIdx === -1) return null;

  const headerRowIdx = firstDateRowIdx - 2;
  const priceRowIdx  = firstDateRowIdx - 1;
  if (headerRowIdx < 0) return null;

  const headerRow = data[headerRowIdx];

  let blankCol       = -1;
  let deliveryFeeCol = -1;
  let totalCol       = -1;
  let taxCol         = -1;
  let notesCol       = -1;
  const productCols  = [];

  for (let c = dateColIdx + 1; c < headerRow.length; c++) {
    const val = String(headerRow[c] || "").trim();
    if (val === "配送料")            { deliveryFeeCol = c; }
    else if (val === "合計")         { totalCol       = c; }
    else if (val === "税込み" || val === "税込") { taxCol = c; }
    else if (val === "備考")         { notesCol       = c; }
    else if (val !== "" )            { productCols.push({ col: c, name: val }); }
    else if (val === "" && deliveryFeeCol === -1 && totalCol === -1 && blankCol === -1 && productCols.length > 0) { blankCol = c; }
  }

  return { headerRowIdx, priceRowIdx, dateColIdx, firstDateRowIdx, productCols, blankCol, deliveryFeeCol, totalCol, taxCol, notesCol };
}

function _rebuildInvoiceLayout(sheet, shopName, shopItems) {
  const layout = _analyzeInvoiceSheet(sheet);
  if (!layout) { console.log("レイアウト解析失敗（日付行未検出）: " + shopName); return null; }

  const { headerRowIdx, priceRowIdx, dateColIdx, firstDateRowIdx } = layout;
  const headerRowNum = headerRowIdx + 1;
  const priceRowNum  = priceRowIdx  + 1;
  const dateColNum   = dateColIdx   + 1;

  const lastRow      = sheet.getLastRow();
  const dataStartRow = firstDateRowIdx + 1;
  const lastCol       = sheet.getLastColumn();
  const startCol      = dateColNum + 1;

  // ★2026/08/19修正: 下でデータ行全体をclearContent()する前に、前回の_rebuildInvoiceLayoutで
  //   設定した「合計・税込み自動計算（編集不可）」の保護範囲を先に解除しておく。
  //   これをしないと、スクリプト自身が編集者から外された保護範囲に対してclearContent()を
  //   実行することになり、"保護されているセルを編集しようとしています"という例外で
  //   処理全体が失敗する（元々は_protectFormulaColumnsの冒頭・関数の一番最後で解除していたが、
  //   それだと今回追加したデータ行の退避・書き戻し処理より後になってしまうため、ここに前倒し）。
  try {
    sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => {
      if (p.getDescription() === "合計・税込み自動計算（編集不可）") p.remove();
    });
  } catch(err) { console.error(`既存保護解除エラー: ${shopName} / ${err.toString()}`); }

  // ★2026/08/19修正: 商品構成が変わってレイアウトを再構築する際、
  //   従来はヘッダー・単価行だけ書き換えて、既存の日付ごとの数量データ（dataStartRow以降）は
  //   古い列位置のまま放置していた。新しい商品列が増えて配送料・合計・税込みの列が
  //   右にずれると、古い列のデータが新しいレイアウトでは別の意味の列に紛れ込み、
  //   合計計算が破綻する（例: 旧データが新「配送料」列に残り、単価2000円と掛け合わさって
  //   桁違いの金額になる）。ここで商品名／「配送料」／「備考」をキーに既存データを
  //   退避しておき、新しいレイアウト確定後に対応する列へ書き戻す。
  // ★2026/10/20修正（パフォーマンス改善・第2弾）: 以前はこの退避処理が商品列ごとに個別の
  //   getRange().getValues()呼び出しを行っており（商品数＋配送料＋備考の分だけ個別にSheets APIを
  //   呼び出していた）、これも店舗ごとのAPI呼び出し回数を押し上げていた（項目37で対処した
  //   合計・税込み列の書き込みとは別の箇所）。日付列より右側の既存データ範囲全体を1回の
  //   getValues()でまとめて読み込み、メモリ上で列ごとに切り出す方式に変更。退避する内容・
  //   商品名／配送料／備考ごとの対応関係は従来と完全に同一で、読み取り方法のみを変更。
  let savedData = null;
  if (dataStartRow <= lastRow && lastCol >= startCol) {
    const rowCount = lastRow - dataStartRow + 1;
    const oldSpanWidth = lastCol - startCol + 1;
    const oldValues = sheet.getRange(dataStartRow, startCol, rowCount, oldSpanWidth).getValues();
    savedData = { rows: rowCount, byName: {}, deliveryFee: null, notes: null };
    layout.productCols.forEach(pc => {
      const idx = pc.col - (startCol - 1); // startCol起点での0始まりインデックスに変換
      if (idx >= 0 && idx < oldSpanWidth) {
        savedData.byName[pc.name] = oldValues.map(row => [row[idx]]);
      }
    });
    if (layout.deliveryFeeCol !== -1) {
      const idx = layout.deliveryFeeCol - (startCol - 1);
      if (idx >= 0 && idx < oldSpanWidth) savedData.deliveryFee = oldValues.map(row => [row[idx]]);
    }
    if (layout.notesCol !== -1) {
      const idx = layout.notesCol - (startCol - 1);
      if (idx >= 0 && idx < oldSpanWidth) savedData.notes = oldValues.map(row => [row[idx]]);
    }
  }

  if (lastCol >= startCol) {
    sheet.getRange(headerRowNum, startCol, 1, lastCol - startCol + 1).clearContent().clearDataValidations();
    sheet.getRange(priceRowNum,  startCol, 1, lastCol - startCol + 1).clearContent();
    // ★2026/08/19修正: データ行もクリアしてから、退避データを正しい列へ書き戻す
    //   （書き戻し漏れがあった場合に古いデータが誤った列に残ってしまうのを防ぐため）
    if (lastRow >= dataStartRow) {
      sheet.getRange(dataStartRow, startCol, lastRow - dataStartRow + 1, lastCol - startCol + 1).clearContent();
    }
  }

  // ★2026/10/20修正（パフォーマンス改善・第2弾）: ヘッダー行・単価行への書き込みを、
  //   商品ごとの個別setValue()呼び出し（および配送料・合計・税込み・備考の見出し書き込み、
  //   あわせて1店舗あたり最大十数回の個別呼び出し）から、メモリ上で1行分の配列を組み立てて
  //   最後にsetValues()でまとめて書き込む方式に変更。書き込む内容・対象セルは従来と完全に
  //   同一（挙動は変えず、書き込み方法のみを変更）。
  let col = startCol;
  const productColNums = [];
  const productColInfo = []; // ★新規追加: データ書き戻し用に列番号と商品名の対応を保持
  const headerRowValues = [];
  const priceRowValues  = [];

  shopItems.forEach(item => {
    productColNums.push(col);
    productColInfo.push({ col, name: item.name });
    headerRowValues.push(item.name);
    priceRowValues.push(item.price);
    col++;
  });

  const blankColNum = col;
  headerRowValues.push("");
  priceRowValues.push("");
  col++;

  const deliveryFeeColNum = col;
  headerRowValues.push("配送料");
  priceRowValues.push(2000);
  col++;

  const totalColNum = col;
  headerRowValues.push("合計");
  priceRowValues.push("");
  col++;

  const taxColNum = col;
  headerRowValues.push("税込み");
  priceRowValues.push("");
  col++;

  const notesColNum = col;
  headerRowValues.push("備考");
  priceRowValues.push("");

  sheet.getRange(headerRowNum, startCol, 1, headerRowValues.length).setValues([headerRowValues]);
  sheet.getRange(priceRowNum,  startCol, 1, priceRowValues.length).setValues([priceRowValues]);

  if (productColNums.length > 0) {
    const shopItemNames = shopItems.map(item => item.name);
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(shopItemNames, true).setAllowInvalid(false).build();
    sheet.getRange(headerRowNum, productColNums[0], 1, productColNums.length).setDataValidation(rule);
  }

  // ★2026/08/19修正: 退避しておいた既存データを、商品名／配送料／備考をキーに新しい列へ書き戻す。
  //   今回のリストに存在しなくなった商品（販売終了）のデータは引き継ぎ先がないため破棄される。
  // ★2026/10/20修正（パフォーマンス改善・第2弾）: 書き戻しも、商品・配送料・備考ごとの個別
  //   setValues()呼び出しから、新しいレイアウトの該当範囲全体（日付列の右隣〜「備考」列まで）を
  //   1回のsetValues()でまとめて書き込む方式に変更。「合計」「税込み」列の部分はこの時点では
  //   空文字のプレースホルダーを書き込むだけで、このすぐ後の数式書き込み（setFormulas、項目37で
  //   一括化済み）で必ず上書きされるため、この一括書き込みに含めても最終的な値には影響しない。
  //   書き戻す内容・対応関係は従来と完全に同一。
  if (savedData) {
    const restoreWidth = notesColNum - startCol + 1;
    const restoreMatrix = [];
    for (let i = 0; i < savedData.rows; i++) {
      restoreMatrix.push(new Array(restoreWidth).fill(""));
    }
    productColInfo.forEach(({ col, name }) => {
      if (savedData.byName[name]) {
        const idx = col - startCol;
        savedData.byName[name].forEach((rowArr, i) => { restoreMatrix[i][idx] = rowArr[0]; });
      }
    });
    if (savedData.deliveryFee) {
      const idx = deliveryFeeColNum - startCol;
      savedData.deliveryFee.forEach((rowArr, i) => { restoreMatrix[i][idx] = rowArr[0]; });
    }
    if (savedData.notes) {
      const idx = notesColNum - startCol;
      savedData.notes.forEach((rowArr, i) => { restoreMatrix[i][idx] = rowArr[0]; });
    }
    sheet.getRange(dataStartRow, startCol, savedData.rows, restoreWidth).setValues(restoreMatrix);
  }

  if (dataStartRow <= lastRow) {
    const rowCount = lastRow - dataStartRow + 1;

    // ★2026/10/20修正（重大・パフォーマンス）: 以前はこのループ内で日付行1行ごとに
    //   sheet.getRange(r, totalColNum).setFormula(...) / sheet.getRange(r, taxColNum).setFormula(...)
    //   という形で、行数（約45〜46行、TOTAL_SUMMARY_ROW_OFFSET=45基準）×2回、個別に
    //   Sheets APIへの呼び出しを行っていた。店舗数が40〜50店舗規模まで増えた結果、
    //   setupInvoiceDropdowns（および同じコアロジックを呼ぶmonthlyInvoiceReset）が
    //   1回の実行でこの個別呼び出しを合計で数千回行うことになり、2026年10月、個人（非Workspace）
    //   Googleアカウントの実行時間上限である6分（360秒）を超えて「タイムアウト」になる
    //   不具合が発生した（実行ログで店舗数の多い回ほど途中で処理が切れることを確認済み）。
    //   対応: 行ごとの個別setFormula呼び出しをやめ、各行の数式文字列をいったんJS配列に
    //   組み立てておき、最後に列ごと1回のsetFormulas（2次元配列）でまとめて書き込む方式に
    //   変更する。これにより1店舗あたりのAPI呼び出し回数が「行数×2回」から「2回
    //   （合計列・税込み列それぞれ1回ずつ）」に減り、_updateSummarySheetReferencesが既に
    //   採用している書き込み方式と同じパターンになる。生成される数式の内容・対象セルは
    //   以前の実装と完全に同一（挙動は変えず、書き込み方法のみ変更）。
    const totalFormulas = [];
    const taxFormulas   = [];
    const totalColLetter = _colToLetter(totalColNum);

    for (let r = dataStartRow; r <= lastRow; r++) {
      let formulaParts = [];
      productColNums.forEach(c => {
        const colLetter = _colToLetter(c);
        formulaParts.push(`${colLetter}${priceRowNum}*${colLetter}${r}`);
      });
      const blankColLetter = _colToLetter(blankColNum);
      formulaParts.push(`${blankColLetter}${priceRowNum}*${blankColLetter}${r}`);

      const feeColLetter = _colToLetter(deliveryFeeColNum);
      formulaParts.push(`${feeColLetter}${priceRowNum}*${feeColLetter}${r}`);

      const totalFormula = "=" + (formulaParts.length > 0 ? formulaParts.join("+") : "0");
      totalFormulas.push([totalFormula]);
      taxFormulas.push([`=ROUNDDOWN(${totalColLetter}${r}*1.08, 0)`]);
    }

    sheet.getRange(dataStartRow, totalColNum, rowCount, 1).setFormulas(totalFormulas);
    sheet.getRange(dataStartRow, taxColNum,   rowCount, 1).setFormulas(taxFormulas);

    sheet.getRange(dataStartRow, totalColNum, rowCount, 1).setNumberFormat("¥#,##0");
    sheet.getRange(dataStartRow, taxColNum,   rowCount, 1).setNumberFormat("¥#,##0");

    _protectFormulaColumns(sheet, dataStartRow, rowCount, totalColNum, taxColNum, shopName);
  }

  console.log(`レイアウト再構築完了: ${shopName} / 商品${productColNums.length}列 + 空欄 + 配送料 + 合計 + 税込み + 備考`);

  return { headerRowNum, priceRowNum, dateColNum, dataStartRow, lastRow, productColNums, deliveryFeeColNum, totalColNum, taxColNum, notesColNum };
}

function _colToLetter(col) {
  let letter = "";
  while (col > 0) {
    const rem = (col - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    col = Math.floor((col - rem - 1) / 26);
  }
  return letter;
}

function _protectFormulaColumns(sheet, dataStartRow, rowCount, totalColNum, taxColNum, shopName) {
  try {
    const existingProtections = sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE);
    existingProtections.forEach(p => { if (p.getDescription() === "合計・税込み自動計算（編集不可）") p.remove(); });

    const range = sheet.getRangeList([
      sheet.getRange(dataStartRow, totalColNum, rowCount, 1).getA1Notation(),
      sheet.getRange(dataStartRow, taxColNum,   rowCount, 1).getA1Notation()
    ]);

    range.getRanges().forEach(r => {
      const protection = r.protect();
      protection.setDescription("合計・税込み自動計算（編集不可）");
      protection.removeEditors(protection.getEditors());
      if (protection.canDomainEdit()) protection.setDomainEdit(false);
    });
  } catch(err) { console.error(`保護設定エラー: ${shopName} / ${err.toString()}`); }
}

// ★2026/10/25追加（項目39）: 納品書の「単日印刷」モードで、対象の配送日に対応する行番号
//   （1始まり）を調べるための補助関数。writeToInvoiceSheet内で日付の行を探しているのと
//   同じロジック（日付ラベルの文字列一致）を、読み取り専用の用途向けに切り出したもの
//   （writeToInvoiceSheet自体は変更していない）。見つからない場合は-1を返す。
function _findInvoiceDateRow(sheet, layout, deliveryDateStr) {
  const parts     = deliveryDateStr.split("-");
  const month     = parseInt(parts[1]);
  const day       = parseInt(parts[2]);
  const dateLabel = `${month}月${day}日`;

  const data = sheet.getDataRange().getDisplayValues();

  for (let i = layout.firstDateRowIdx; i < data.length; i++) {
    const cellVal = String(data[i][layout.dateColIdx] || "").trim();
    if (cellVal.includes(dateLabel)) return i + 1;
  }
  return -1;
}

function writeToInvoiceSheet(ss, shopName, deliveryDate, items, multiplier, notes) {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const sheet     = invoiceSs.getSheetByName(shopName);
  // ★2026/09/18修正: 以前はここで見つからない場合に console.log だけして黙って return していた。
  //   この関数は _processSubmitOrder 側で try/catch されており、例外をthrowすれば
  //   既存の _notifyError（LINE通知）が自動的に飛ぶ仕組みになっているのに、
  //   console.log は実行ログを開かない限り誰の目にも触れないため、
  //   「納品書に数量が反映されない」という不具合が長期間気づかれない原因になっていた。
  //   検出できなかった具体的な理由をthrowで例外化し、必ず管理者へLINE通知が飛ぶようにする。
  if (!sheet) {
    console.log("納品書タブが見つかりません: " + shopName);
    throw new Error(`納品書タブ「${shopName}」が見つかりません。`);
  }

  const layout = _analyzeInvoiceSheet(sheet);
  if (!layout) {
    console.log("日付行が見つかりません: " + shopName);
    throw new Error(`納品書タブ「${shopName}」の日付行が見つかりません（レイアウト解析に失敗しました）。`);
  }

  const parts     = deliveryDate.split("-");
  const month     = parseInt(parts[1]);
  const day       = parseInt(parts[2]);
  const dateLabel = `${month}月${day}日`;

  const data = sheet.getDataRange().getDisplayValues();

  let targetRow = -1;
  for (let i = layout.firstDateRowIdx; i < data.length; i++) {
    const cellVal = String(data[i][layout.dateColIdx] || "").trim();
    if (cellVal.includes(dateLabel)) { targetRow = i + 1; break; }
  }

  if (targetRow === -1) {
    console.log("納品日の行が見つかりません: " + deliveryDate + " / " + dateLabel);
    throw new Error(`納品書タブ「${shopName}」に${dateLabel}（${deliveryDate}）の行が見つかりません。`);
  }

  const missingProducts = [];
  items.forEach(item => {
    const productName = String(item.productName || "").trim();
    const quantity     = Number(item.quantity || 0);

    let targetColIdx = null;
    if (productName === "配送料" && layout.deliveryFeeCol !== -1) {
      targetColIdx = layout.deliveryFeeCol;
    } else {
      const matched = layout.productCols.find(pc => pc.name === productName);
      if (matched) targetColIdx = matched.col;
    }

    if (targetColIdx === null) {
      console.log("商品列（または配送料列）が見つかりません: " + productName);
      missingProducts.push(productName);
      return;
    }

    const targetCol  = targetColIdx + 1;
    const cell        = sheet.getRange(targetRow, targetCol);
    const currentVal  = Number(cell.getValue() || 0);
    const newVal      = Math.max(0, currentVal + quantity * multiplier);
    cell.setValue(newVal);
    console.log(`納品書転記: ${shopName} / ${dateLabel} / ${productName} / ${currentVal} → ${newVal}`);
  });

  if (layout.notesCol !== -1) {
    const notesColNum = layout.notesCol + 1;
    if (multiplier === 1) {
      if (notes) {
        const existing = String(sheet.getRange(targetRow, notesColNum).getValue() || "").trim();
        const newNote  = existing ? (existing + " / " + notes) : notes;
        sheet.getRange(targetRow, notesColNum).setValue(newNote);
      }
    } else if (multiplier === -1) {
      sheet.getRange(targetRow, notesColNum).clearContent();
    }
  }

  // ★2026/09/18修正: 商品列（または配送料列）が見つからなかった商品があれば、
  //   備考欄の更新まで済ませた上で、最後にまとめて例外化する（他の商品の転記は活かす）。
  if (missingProducts.length > 0) {
    throw new Error(`納品書タブ「${shopName}」の${dateLabel}行に商品列（または配送料列）が見つかりません: ${missingProducts.join("、")}`);
  }
}

function _deleteCalendarEvent(orderId, deliveryBase) {
  const CALENDAR_IDS = {
    baba:    "5f06e7f651ed3c2da43b08383bb79ee1316bb53994c122f9e640a06a9dbc0bde@group.calendar.google.com",
    kouenji: "2a2b48117dd8540e759cf5ee773246898d31deb7cb930c8ddcb396b762a9c729@group.calendar.google.com",
    test:    ""
  };

  const ss           = SpreadsheetApp.getActiveSpreadsheet();
  const historySheet = ss.getSheetByName("注文履歴");
  if (!historySheet) return;

  const data = historySheet.getDataRange().getValues();
  let eventId = "";

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === orderId) { eventId = String(data[i][15] || "").trim(); break; }
  }

  if (!eventId) { console.log("カレンダーイベントIDが見つかりません: " + orderId); return; }

  const calendarId = CALENDAR_IDS[deliveryBase];
  if (!calendarId) { console.error("未知のdeliveryBase、またはカレンダー未設定のためスキップしました: " + deliveryBase); return; }

  try {
    const calendar   = CalendarApp.getCalendarById(calendarId);
    if (!calendar) return;

    const event = calendar.getEventById(eventId);
    if (event) { event.deleteEvent(); console.log("カレンダーイベントを削除しました: " + eventId); }
    else { console.log("イベントが見つかりませんでした: " + eventId); }
  } catch(err) { console.error("カレンダーイベント削除失敗: " + err.toString()); }
}

function addToCalendar(shopName, deliveryBase, deliveryDate, items, orderId) {
  const CALENDAR_IDS = {
    baba:    "5f06e7f651ed3c2da43b08383bb79ee1316bb53994c122f9e640a06a9dbc0bde@group.calendar.google.com",
    kouenji: "2a2b48117dd8540e759cf5ee773246898d31deb7cb930c8ddcb396b762a9c729@group.calendar.google.com",
    test:    ""
  };

  const calendarId = CALENDAR_IDS[deliveryBase];
  if (!calendarId) { console.error("未知のdeliveryBase、またはカレンダー未設定のためスキップしました: " + deliveryBase); return; }

  try {
    const calendar   = CalendarApp.getCalendarById(calendarId);
    if (!calendar) { console.error("カレンダーが見つかりません: " + calendarId); return; }

    const parts = deliveryDate.split("-");
    const date  = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const title = `【納品】${shopName}様`;

    let description = `【注文内容】\n`;
    items.forEach(item => { description += `・${item.productName} × ${item.quantity}個\n`; });

    const event   = calendar.createAllDayEvent(title, date, { description: description });
    const eventId = event.getId();
    console.log(`カレンダーに追加しました: ${title} / ${deliveryDate} / eventId: ${eventId}`);

    if (orderId) {
      const ss           = SpreadsheetApp.getActiveSpreadsheet();
      const historySheet = ss.getSheetByName("注文履歴");
      if (historySheet) {
        const data = historySheet.getDataRange().getValues();
        for (let i = 1; i < data.length; i++) {
          if (String(data[i][0]).trim() === orderId) { historySheet.getRange(i + 1, 16).setValue(eventId); break; }
        }
      }
    }
  } catch (err) { console.error("カレンダーへの書き込みに失敗しました: " + err.toString()); }
}

// ★2026/08 列レイアウト変更対応: 卸価格=F(idx5、G列個別設定を優先反映済みの表示値)/特別価格=H(idx7)/特別価格期限=I(idx8)
// ★2026/10/14新規追加（重大）: 以前はsetupInvoiceDropdowns()自体に排他制御がなく、
//   管理者が手動実行（個別単価マスタの価格・商品を更新した後など、随時実行される
//   運用になっている）した際に、ちょうど同じタイミングでお客様の注文処理
//   （_handleSubmitOrderWithIdempotency→writeToInvoiceSheet）が走っていると、
//   両者が同じ納品書タブの同じ範囲へほぼ同時に書き込みを行い、注文側の書き込みが
//   setupInvoiceDropdowns側の「クリア→復元」に踏みつぶされて消えてしまう
//   （2026年10月、トロワデュアン様で月の途中・月末と無関係な日付に注文数が
//   ポツポツと消えている実例を確認。month-endの競合〈monthlyInvoiceReset、
//   こちらは別途対応済み〉とは別の、同じ種類の競合だったと判明）。
//   対応: この公開関数（手動実行・他コードからの呼び出し共通の入口）に
//   LockService排他制御を追加し、注文処理と同じ排他制御（スクリプトロック）を
//   共有することで、両者が確実に直列化されるようにする。実処理そのものは
//   _setupInvoiceDropdownsCore()に分離し、monthlyInvoiceReset()（既にそれ自身が
//   同じロックを保持している）はロックの二重取得を避けるため、こちらの
//   _setupInvoiceDropdownsCore()を直接呼び出す。
//
// ★2026/11/01新規追加（項目55・パフォーマンス改善第3弾）: 店舗数が増えるにつれ、
//   新商品を1つ追加しただけのときでも毎回全店舗（現在55店舗）ぶんSheets APIを
//   叩いて納品書タブをフルで作り直しており、数分かかる・スプレッドシート自体が
//   重くなる、との指摘（ユーザーより「前回との差分だけ処理してほしい」）。
//   対応: 各店舗の「個別単価マスタから計算した商品構成（商品名＋実効価格のリスト。
//   特別価格・期限切れ判定まで織り込み済みの最終的な中身）」のハッシュ値を
//   スクリプトプロパティ（INVOICE_ITEMS_SIG_<店舗名>）に保存しておき、手動実行
//   （ボタン・setupInvoiceDropdowns）では前回保存したハッシュと一致する店舗は
//   レイアウト再構築そのものをスキップする。新商品を1〜2店舗だけに追加した
//   通常のケースでは、処理対象が55店舗→数店舗に減り、実行時間も大幅に短縮される
//   想定。月次リセット（monthlyInvoiceReset）は新しい月の納品書ファイルを前提に
//   全店舗を無条件で作り直す必要があるため、こちらは従来通りキャッシュを無視して
//   全店舗を処理する（_setupInvoiceDropdownsCore()を引数なしで呼ぶ）。どちらの
//   経路で処理されても、実際にレイアウトを作り直した店舗のハッシュは都度
//   更新されるため、キャッシュは常に「今スプレッドシート上にある実際のレイアウト」
//   と一致した状態を保つ。
const INVOICE_ITEMS_SIGNATURE_PROP_PREFIX = "INVOICE_ITEMS_SIG_";

function _computeShopItemsSignature(shopItems) {
  const raw    = shopItems.map(item => `${item.name}\t${item.price}`).join("\n");
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  return digest.map(b => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, "0")).join("");
}

function setupInvoiceDropdowns() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("ロック取得に失敗したためsetupInvoiceDropdownsを中断しました（別の処理が実行中の可能性があります）。時間をおいて再実行してください。");
    return { successCount: 0, skipCount: 0, unchangedSkipCount: 0 };
  }
  try {
    return _setupInvoiceDropdownsCore({ skipUnchanged: true });
  } finally {
    lock.releaseLock();
  }
}

// ★2026/11/01新規追加: 上記の「差分のみ処理」キャッシュを無視して、全店舗を
//   強制的にフルで作り直したい場合に手動実行する（通常は不要。何らかの理由で
//   キャッシュと実際のレイアウトがズレてしまった疑いがある場合の保険用）。
function setupInvoiceDropdownsForceAll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("ロック取得に失敗したためsetupInvoiceDropdownsForceAllを中断しました（別の処理が実行中の可能性があります）。時間をおいて再実行してください。");
    return { successCount: 0, skipCount: 0, unchangedSkipCount: 0 };
  }
  try {
    return _setupInvoiceDropdownsCore({ skipUnchanged: false });
  } finally {
    lock.releaseLock();
  }
}

function _setupInvoiceDropdownsCore(options) {
  const skipUnchanged = !!(options && options.skipUnchanged);
  // ★2027/01/01追加: 月次リセットの後半（continueMonthlyInvoiceReset）が、店舗の途中で区切って
  //   続きから再開するための指定。指定しなければ、これまで通り全店舗を1回で処理する。
  const startIndex  = (options && options.startIndex) || 1;
  const shouldStop  = (options && options.shouldStop) || null;
  const onShopStart = (options && options.onShopStart) || null;

  const ss          = SpreadsheetApp.getActiveSpreadsheet();
  const masterSheet = ss.getSheetByName("店舗マスタ");
  const priceSheet  = _getSheet(ss, "個別単価マスタ", "個別単価");

  if (!masterSheet || !priceSheet) { console.error("店舗マスタまたは個別単価マスタが見つかりません"); return { successCount: 0, skipCount: 0, unchangedSkipCount: 0, nextIndex: null }; }

  const priceData   = priceSheet.getDataRange().getValues();
  const masterData  = masterSheet.getDataRange().getValues();
  const invoiceSs   = SpreadsheetApp.openById(INVOICE_SS_ID);
  const scriptProps = PropertiesService.getScriptProperties();
  // ★2026/11/01追加: ループ内で店舗ごとにgetProperty()を個別に呼ぶ（最大55回のAPI呼び出し）
  //   代わりに、全プロパティを1回のgetProperties()でまとめて読み込んでおく（書き込みは
  //   実際に変更があった店舗分だけなので、こちらは従来通り個別setPropertyのままでよい）。
  const existingSignatures = scriptProps.getProperties();

  const todayStr   = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const todayParts = todayStr.split("-");
  const today      = new Date(parseInt(todayParts[0]), parseInt(todayParts[1]) - 1, parseInt(todayParts[2]));

  // ★2026/09/27追加: この納品書ファイルが今現在表している「今月」を1回だけ取得し、
  //   後段の「今月合計」表示の更新に使う（_rebuildInvoiceLayoutが商品列などの
  //   レイアウトを組み直すたびに、備考列より右の表示は一旦クリアされるため、
  //   ここで毎回書き直す）。
  const activeYm = _getInvoiceActiveYearMonth(invoiceSs);
  if (!activeYm) console.error("「一覧」!B1から今月の年月を取得できませんでした。今月合計の表示更新はスキップします。");

  let successCount       = 0;
  let skipCount          = 0;
  let unchangedSkipCount = 0;

  for (let i = startIndex; i < masterData.length; i++) {
    const shopName = String(masterData[i][2] || "").trim();
    if (!shopName) continue;

    if (shouldStop && shouldStop()) {
      console.log(`時間で区切りました: 次は ${shopName} から（${successCount}店舗設定済み）`);
      return { successCount, skipCount, unchangedSkipCount, nextIndex: i };
    }
    if (onShopStart) onShopStart(i);

    const sheet = invoiceSs.getSheetByName(shopName);
    if (!sheet) { console.log(`タブが見つかりません: ${shopName}`); skipCount++; continue; }

    const shopItems = [];
    for (let r = 1; r < priceData.length; r++) {
      const rowShop = String(priceData[r][1] || "").trim();
      if (rowShop !== shopName) continue;

      const productName  = String(priceData[r][3] || "").trim();
      const normalPrice  = priceData[r][5];  // F列（自動計算・G列個別設定を優先反映済みの表示値）
      const specialPrice = priceData[r][7];  // H列
      const expiry       = priceData[r][8];  // I列
      if (!productName) continue;

      const expiryDate = expiry instanceof Date ? expiry : (expiry ? new Date(expiry) : null);
      if (expiryDate) expiryDate.setHours(0, 0, 0, 0);

      const isSpecial      = specialPrice !== "" && specialPrice !== null && specialPrice !== undefined && (!expiryDate || expiryDate > today);
      const effectivePrice = isSpecial ? specialPrice : normalPrice;

      shopItems.push({ name: productName, price: effectivePrice });
    }

    if (shopItems.length === 0) { console.log(`商品なし: ${shopName}`); skipCount++; continue; }

    // ★2026/11/01新規追加: 前回このレイアウトを作り直した時点の商品構成と
    //   ハッシュが完全一致する場合は、手動実行（ボタン）時に限りこの店舗を
    //   丸ごとスキップする（Sheets APIを一切呼ばないため、処理コストはほぼゼロ）。
    const propKey   = INVOICE_ITEMS_SIGNATURE_PROP_PREFIX + shopName;
    const signature = _computeShopItemsSignature(shopItems);

    if (skipUnchanged && existingSignatures[propKey] === signature) {
      unchangedSkipCount++;
      continue;
    }

    const result = _rebuildInvoiceLayout(sheet, shopName, shopItems);
    if (!result) { console.log(`スキップ（レイアウト解析失敗）: ${shopName}`); skipCount++; continue; }

    try { _updateSummarySheetReferences(invoiceSs, shopName, result); }
    catch(err) { console.error(`一覧シート参照更新エラー: ${shopName} / ${err.toString()}`); }

    // ★2026/09/27追加: _rebuildInvoiceLayoutで備考列より右の表示が一旦
    //   クリアされているため、「今月合計」表示をここで書き直す。
    if (activeYm) {
      try { _writeMonthlyTotalSummary(sheet, shopName, result, activeYm.year, activeYm.month); }
      catch(err) { console.error(`今月合計表示エラー: ${shopName} / ${err.toString()}`); }
    }

    // ★2026/11/01新規追加: 実際にレイアウトを作り直した直後にハッシュを更新する
    //   （monthlyInvoiceReset経由で全店舗処理した場合もここを通るため、月次リセット後は
    //   全店舗ぶんのハッシュが「現在のレイアウト」と一致した状態に揃う）。
    scriptProps.setProperty(propKey, signature);

    console.log(`✅ 設定完了: ${shopName} / ${shopItems.length}商品`);
    successCount++;
  }

  console.log(`完了: ${successCount}店舗設定 / ${skipCount}店舗スキップ（タブなし・商品なし等）` +
    (skipUnchanged ? ` / ${unchangedSkipCount}店舗スキップ（前回から変更なし）` : ""));
  return { successCount, skipCount, unchangedSkipCount, nextIndex: null };
}

function _copySharing(sourceFile, destFile) {
  try {
    sourceFile.getEditors().forEach(user => { destFile.addEditor(user.getEmail()); });
    sourceFile.getViewers().forEach(user => { destFile.addViewer(user.getEmail()); });
  } catch(err) { console.error("共有設定コピーエラー: " + err.toString()); }
}

function _updateSummarySheetReferences(invoiceSs, shopName, layoutResult) {
  const summarySheet = invoiceSs.getSheetByName("一覧");
  if (!summarySheet) { console.log("「一覧」シートが見つかりません"); return; }

  const headerRow = summarySheet.getRange(2, 1, 1, summarySheet.getLastColumn()).getValues()[0];
  let targetCol = -1;
  for (let c = 0; c < headerRow.length; c++) {
    if (String(headerRow[c] || "").trim() === shopName) { targetCol = c + 1; break; }
  }

  if (targetCol === -1) { console.log(`一覧シート: 店舗名が一致しないためスキップ: ${shopName}`); return; }

  const lastRow = summarySheet.getLastRow();
  const dataRowCount = lastRow - 2;

  const taxColLetter = _colToLetter(layoutResult.taxColNum);
  const formulas = [];
  for (let i = 0; i < dataRowCount; i++) {
    const invoiceRow = layoutResult.dataStartRow + i;
    if (invoiceRow > layoutResult.lastRow) formulas.push([""]);
    else formulas.push([`='${shopName}'!${taxColLetter}${invoiceRow}`]);
  }

  summarySheet.getRange(3, targetCol, dataRowCount, 1).setFormulas(formulas);
  console.log(`一覧シート参照更新: ${shopName} → 列${targetCol} / 税込み列${taxColLetter}`);
}

// ★2026/12/01新規追加（ユーザー依頼）: 「【毎日入力】目黒FLAT」タブの手書き入力欄
//   （B16:S46＝角食1本〜その他材料の18商品列×1〜31日分）をすべて0にリセットする。
//   T列（合計(6掛け)）・U列（税込み）は数式のため対象外（B:Sが0になれば自動的に
//   0へ再計算される）。monthlyInvoiceReset()からのみ呼ばれる想定（新しい月の
//   ライブファイルに対して1回だけ実行する）。
function _clearMeguroFlatManualEntryTab(invoiceSs) {
  try {
    const sheet = invoiceSs.getSheetByName("【毎日入力】目黒FLAT");
    if (!sheet) { console.log("「【毎日入力】目黒FLAT」タブが見つからないため、手書き入力欄のクリアをスキップしました。"); return; }

    const range   = sheet.getRange("B16:S46");
    const numRows = range.getNumRows();
    const numCols = range.getNumColumns();
    const zeros   = Array.from({ length: numRows }, () => Array(numCols).fill(0));
    range.setValues(zeros);

    console.log("「【毎日入力】目黒FLAT」タブの手書き入力欄（B16:S46）をすべて0にリセットしました。");
  } catch(err) {
    console.error("目黒FLAT手書き入力欄クリアエラー: " + err.toString());
  }
}

function monthlyInvoiceReset() {
  const now    = new Date();
  const jstStr = Utilities.formatDate(now, "Asia/Tokyo", "yyyy-MM-dd");
  const parts  = jstStr.split("-");
  const year   = parseInt(parts[0]);
  const month  = parseInt(parts[1]);
  const day    = parseInt(parts[2]);

  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const isLastDay      = (day === lastDayOfMonth);

  if (!isLastDay) { console.log("月末ではないためスキップ: " + jstStr + " (末日=" + lastDayOfMonth + "日)"); return; }

  console.log("月末処理開始: " + jstStr);

  // ★2026/10/14新規追加（重大）: この関数は全店舗の納品書タブを「退避→クリア→
  //   書き戻し→レイアウト再構築」という複数ステップで横断的に書き換えるが、
  //   これまでLockServiceによる排他制御が一切なかった。Apps Scriptの時間主導
  //   トリガーが（ごく稀に）同じ時刻の実行を重複発火させる既知の挙動や、自動実行中に
  //   管理者が手動で同じ関数（またはsetupInvoiceDropdowns等）を再実行してしまった場合、
  //   2つの実行が同じ店舗タブへほぼ同時に書き込みを行い、片方の「クリア」がもう片方の
  //   「書き戻し」を踏みつぶす形で競合する。これにより、同一注文内の一部の日付だけ
  //   数量が消える・誤った商品列に書き込まれる、といった不整合が発生していたことが
  //   2026年10月の調査で判明した（例: ヘンリー原宿様の4日分まとめ注文のうち2日分だけが
  //   消える、ヒュバマトカ様の数量が別の商品列に紛れ込む等）。同種の「複数店舗の納品書
  //   タブを横断的に書き換える」処理であるrepairCrossMonthInvoiceReferences()・
  //   backfillMissingCrossMonthOrders()は既にLockServiceで同時実行を防いでいるため、
  //   それらと同じパターンをこの関数にも適用し、重複実行そのものを防ぐ。
  //   lockは関数の最後（finally）で必ず解放する。
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("ロック取得に失敗したため月次リセットを中断しました（別の実行がすでに処理中の可能性があります）。時間をおいて再実行してください。");
    try {
      const ssForNotify     = SpreadsheetApp.getActiveSpreadsheet();
      const configForNotify = _getConfig(ssForNotify);
      _notifyError(configForNotify, "月次リセット（ロック取得失敗）", "別の実行がすでに処理中のため、月次リセット（monthlyInvoiceReset）をスキップしました。納品書が来月分に切り替わっていない可能性があるため、手動での確認・再実行が必要です。", "", "");
    } catch(e) { console.error("月次リセット・ロック取得失敗の通知エラー: " + e.toString()); }
    return;
  }

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear  = month === 12 ? year + 1 : year;

  const monthStr     = String(month).padStart(2, "0");
  const nextMonthStr = String(nextMonth).padStart(2, "0");

  try {
    const invoiceFile = DriveApp.getFileById(INVOICE_SS_ID);
    const invoiceSs   = SpreadsheetApp.openById(INVOICE_SS_ID);

    const archiveName = `納品書${String(year).slice(2)}${monthStr}`;

    // ★2027/01/01追加: 切り替えが済んだ後にもう一度実行してしまうと、来月分の中身が
    //   「今月のアーカイブ」として複製され、来月の先行注文まで動いてしまう。ファイル名が
    //   すでに来月分になっていたら、何もせずに終わる（後半だけ再開したいときは
    //   continueMonthlyInvoiceReset を実行する）。
    if (invoiceFile.getName() === `納品書${String(nextYear).slice(2)}${nextMonthStr}`) {
      console.log("すでに来月分へ切り替え済みのため、月次リセットを中止しました: " + invoiceFile.getName());
      return;
    }

    const archiveFile = invoiceFile.makeCopy(archiveName);
    console.log(`アーカイブ作成: ${archiveName}`);

    _copySharing(invoiceFile, archiveFile);
    console.log(`共有設定をアーカイブにコピーしました`);

    const newFileName = `納品書${String(nextYear).slice(2)}${nextMonthStr}`;
    invoiceFile.setName(newFileName);
    console.log(`ファイル名変更: ${newFileName}`);

    // ★2026/12/01新規追加（ユーザー依頼）: 「【毎日入力】目黒FLAT」タブ（店舗マスタに
    //   登録されていない目黒FLAT専用の手書き日次入力タブ。通常の店舗タブとは別レイアウト
    //   のため、上記・下記の店舗マスタ横断クリア処理の対象に元々含まれていない）は、
    //   アーカイブ（makeCopy）には今回の月の内容としてそのまま残る一方、ライブ側
    //   （invoiceFile＝この直後に来月のファイルとして使われ続ける）はこれまで一切
    //   クリアされておらず、前月の手書き数量がそのまま来月にも残り続けていた
    //   （2026-12-01、ユーザーが実際の画面で気づいて報告）。新しい月になったら
    //   この手書き入力欄をゼロにリセットしてほしいとの依頼を受けて追加。
    try { _clearMeguroFlatManualEntryTab(invoiceSs); }
    catch(err) { console.error("目黒FLAT手書き入力欄クリアエラー（呼び出し元）: " + err.toString()); }

    const listSheet = invoiceSs.getSheetByName("一覧");

    // ★2026/09/27修正（重大・順序入れ替え）: 以前はここで「一覧」!B1を今月→来月へ
    //   更新してから、各店舗タブの「今回終了する月の行だけクリアする」処理を行っていた。
    //   しかし「一覧」!B1は各店舗タブの日付列（='一覧'!B<n>）が参照するカスケード式
    //   （B3=B1、B4=B3+1、B5=B4+1…）の起点であるため、B1を更新した瞬間に、
    //   全店舗タブで「どの物理行が何月何日に見えるか」が一斉にズレる（今月だった
    //   はずの行が来月表示に、来月分の先行受付バッファだったはずの行がさらに1ヶ月
    //   先の表示にズレる）。このズレが起きた「後」に「今回終了する月（${month}月）に
    //   該当する行だけクリア」という判定を日付の表示値で行っていたため、実際には
    //   判定の時点でその月の表示を持つ行が1件も存在せず、クリア対象が常に0件に
    //   なっていた（＝月末リセットのたびに、終了する月の数量が一件もクリアされずに
    //   残り続け、しかも本来「来月分」のはずの先行受付データは実際には表示上さらに
    //   1ヶ月分ズレて見えてしまう、という不具合が眠っていた。Googleドライブ上の
    //   実データで「一覧」!B1がDate型の生値であり、B3=B1／B4=B3+1という生きた
    //   カスケード式であることを確認して判明）。
    //   対応: 店舗タブのクリア処理を先に行い（この時点では「一覧」!B1はまだ今月の
    //   ままなので、日付の表示値は正しく「今月」「来月」を区別できる）、
    //   「一覧」!B1の更新（＝日付カスケードのシフト）はその後に回す。
    //
    //   ★2026/09/27追加・重要（第2の不具合）: 上記の順序入れ替えだけでは、実は
    //   まだ不十分だった。「来月分」の行（既にお客様から頂いている来月初旬の
    //   先行注文）は、クリアせずそのまま残す作りだったが、その行はB1シフト後、
    //   物理的には同じ行のまま、表示される日付が「今回終了する月の日数」ぶん
    //   さらに先へズレる（例: 9月〈30日〉の場合、シフト前に「10月1日」を表示して
    //   いた行は、シフト後は「10月1日から30日後＝10月31日」を表示するようになる。
    //   一覧!B1を起点に全行が生きた数式で連動しているため）。放置すると、頂いて
    //   いた来月初旬の注文が誤った日付の下に迷子になり、しかも翌々月の月次リセット
    //   で「10月31日」が今度は「今回終了する月」の一部として巻き添えでクリアされて
    //   しまう（データが静かに消える）。
    //   対応: 「来月」ラベルが付いている行（＝先行受付バッファに実際に入っている
    //   注文データ）を、B1シフト「前」に日付（何日か）ごと退避し、その行は
    //   （通常のクリア対象と同様に）空にしておく。B1シフト「後」に、退避した
    //   日付から正しい新しい行番号（dataStartRow + (日 - 1)。＝シフト後は
    //   dataStartRowが来月1日になるため）を計算し、そこへ数量・配送料・備考を
    //   書き戻す。これにより、行の中身が「たまたま今どこにあるか」ではなく
    //   「実際にどのカレンダー日付の注文か」に正しく追従するようになる。
    const ss          = SpreadsheetApp.getActiveSpreadsheet();
    const masterSheet = ss.getSheetByName("店舗マスタ");
    let   clearedCount = 0;
    const shopMigrations = []; // { shopName, sheet, dataStartRow, notesColNum, rows: [{day, cellValues:{colNum:value}, notesValue}] }

    if (!masterSheet) {
      console.error("店舗マスタが見つからないため、店舗タブのクリア処理をスキップしました。");
    } else {
      const masterData = masterSheet.getDataRange().getValues();
      const nextMonthLabelPattern = new RegExp(`^${nextMonth}月(\\d+)日`);

      for (let i = 1; i < masterData.length; i++) {
        const shopName = String(masterData[i][2] || "").trim();
        if (!shopName) continue;

        const sheet = invoiceSs.getSheetByName(shopName);
        if (!sheet) continue;

        const layout = _analyzeInvoiceSheet(sheet);
        if (!layout) { console.log(`日付行検出失敗: ${shopName}`); continue; }

        const lastRow      = sheet.getLastRow();
        const dataStartRow = layout.firstDateRowIdx + 1;
        if (dataStartRow > lastRow) continue;

        const rowCount = lastRow - dataStartRow + 1;

        // ★2026/09/07修正: 発注は最大7日先まで受け付けているため、月末の時点で
        //   すでに来月1日〜7日分の注文データが書き込まれていることがある。
        //   以前は日付に関係なく dataStartRow〜lastRow を丸ごとクリアしていたため、
        //   その来月分の事前注文データまで消えてしまい、月初の納品書が「注文数ゼロ」の
        //   まま印刷される不具合が起きていた（3日目以降は月次リセット後の新規注文が
        //   積み上がって自然に正しく見えていただけ）。ここでは日付列を見て、今回
        //   「終了する月」（= year/month）に該当する行だけをクリア対象にし、
        //   来月分の行はそのまま残す。
        //   ★2026/09/24追記: その後の調査で、実際の発注可能日数は7日ではなく
        //   14日（index.html.txtのmaxDate、CROSS_MONTH_ORDER_LOOKAHEAD_DAYS参照）
        //   だったことが判明。ただしこのクリア処理自体は日付ラベルの月部分
        //   （`^${month}月\d+日`）で判定しており日数に依存しないため、この
        //   コメントの「7日」という数字が古いだけで、動作自体に問題はない。
        //   ★2026/09/27追記: このクリア判定は、この時点ではまだ「一覧」!B1を
        //   更新していない（＝日付カスケードがまだシフトしていない）状態で行う
        //   必要がある（上記の関数冒頭コメント参照）。
        //   ★2026/09/27追記（第2の不具合対応）: 「来月分」の行は、以前は
        //   「そのまま残す」だけだったが、今回からは「日付ごとに退避してから
        //   クリアし、B1シフト後に正しい行へ書き戻す」方式に変更した
        //   （nextMonthDayMatchで判定）。
        const dateDisplayValues = sheet.getRange(dataStartRow, layout.dateColIdx + 1, rowCount, 1).getDisplayValues();
        const monthLabelPattern = new RegExp(`^${month}月\\d+日`);
        const isEndingMonthRow  = dateDisplayValues.map(row => monthLabelPattern.test(String(row[0] || "").trim()));
        const nextMonthDayMatch = dateDisplayValues.map(row => {
          const v = String(row[0] || "").trim();
          const m = v.match(nextMonthLabelPattern);
          return m ? parseInt(m[1], 10) : null;
        });

        const clearCols = layout.productCols.map(pc => pc.col + 1);
        if (layout.deliveryFeeCol !== -1) clearCols.push(layout.deliveryFeeCol + 1);
        const notesColNum = layout.notesCol !== -1 ? layout.notesCol + 1 : -1;

        const migrationRows = {}; // idx -> { day, cellValues: {colNum: value}, notesValue }

        clearCols.forEach(colNum => {
          const range     = sheet.getRange(dataStartRow, colNum, rowCount, 1);
          const values    = range.getValues();
          let   changed   = false;
          const newValues = values.map((row, idx) => {
            const day  = nextMonthDayMatch[idx];
            const cell = row[0];
            if (day !== null && cell !== "" && cell !== null && Number(cell) !== 0) {
              if (!migrationRows[idx]) migrationRows[idx] = { day, cellValues: {}, notesValue: null };
              migrationRows[idx].cellValues[colNum] = cell;
            }
            const shouldClear = isEndingMonthRow[idx] || day !== null;
            if (!shouldClear) return row;
            if (cell !== "" && cell !== null) { changed = true; return [""]; }
            return row;
          });
          if (changed) range.setValues(newValues);
        });

        if (notesColNum !== -1) {
          const notesRange   = sheet.getRange(dataStartRow, notesColNum, rowCount, 1);
          const notesValues  = notesRange.getValues();
          let   notesChanged = false;
          const newNotes = notesValues.map((row, idx) => {
            const day  = nextMonthDayMatch[idx];
            const cell = row[0];
            if (day !== null && cell !== "" && cell !== null) {
              if (!migrationRows[idx]) migrationRows[idx] = { day, cellValues: {}, notesValue: null };
              migrationRows[idx].notesValue = cell;
            }
            const shouldClear = isEndingMonthRow[idx] || day !== null;
            if (!shouldClear) return row;
            if (cell !== "" && cell !== null) { notesChanged = true; return [""]; }
            return row;
          });
          if (notesChanged) notesRange.setValues(newNotes);
          console.log(`備考クリア: ${shopName}`);
        }

        const migrationList = Object.values(migrationRows);
        if (migrationList.length > 0) {
          shopMigrations.push({ shopName, sheet, dataStartRow, notesColNum, rows: migrationList });
          console.log(`来月分先行受付データを退避: ${shopName} / ${migrationList.length}行`);
        }

        clearedCount++;
        console.log(`リセット完了: ${shopName}`);
      }
    }

    console.log(`月次リセット完了: ${clearedCount}店舗処理しました`);

    // ★2026/09/27修正: 店舗タブのクリア処理がすべて終わった「後」に、初めて
    //   「一覧」!B1を来月へ更新する（＝日付カスケードを来月起点にシフトする）。
    if (listSheet) {
      listSheet.getRange("B1").setValue(`${nextYear}/${nextMonth}`);
      console.log(`一覧B1更新: ${nextYear}/${nextMonth}`);
      try { _adjustSummarySheetRowCount(listSheet, nextYear, nextMonth); }
      catch(err) { console.error("一覧シート行数調整エラー: " + err.toString()); }
      // 行の表示切替（_syncInvoiceRowVisibility）は、後半の処理（_runMonthlyResetStep）で行う。
    }

    // ★2026/09/27追加（第2の不具合対応）: B1シフト後、退避しておいた「来月分」の
    //   データを、正しい新しい行（dataStartRow + (日-1)。シフト後はdataStartRowが
    //   来月1日になる）へ書き戻す。既存値への加算方式（writeToInvoiceSheetと同じ
    //   考え方）にし、万一すでに何か書き込まれていても上書きで消してしまわないように
    //   している。CROSS_MONTH_ORDER_LOOKAHEAD_DAYS（現在14日）はどの月の日数
    //   （最小28日）よりも小さいため、書き戻し先の行は必ず「来月の中」に収まる
    //   （翌々月まではみ出すことはない）。
    let migratedRowCount = 0;
    shopMigrations.forEach(({ shopName, sheet, dataStartRow, notesColNum, rows }) => {
      try {
        rows.forEach(({ day, cellValues, notesValue }) => {
          const newRow = dataStartRow + day - 1;
          Object.keys(cellValues).forEach(colNumStr => {
            const colNum = parseInt(colNumStr, 10);
            const cell = sheet.getRange(newRow, colNum);
            const current = Number(cell.getValue() || 0);
            cell.setValue(current + Number(cellValues[colNumStr] || 0));
          });
          if (notesColNum !== -1 && notesValue) {
            const notesCell = sheet.getRange(newRow, notesColNum);
            const existingNote = String(notesCell.getValue() || "").trim();
            notesCell.setValue(existingNote ? (existingNote + " / " + notesValue) : notesValue);
          }
          migratedRowCount++;
          console.log(`来月分先行受付データを書き戻し: ${shopName} / ${nextMonth}月${day}日 → 行${newRow}`);
        });
      } catch(err) {
        console.error(`来月分先行受付データの書き戻しエラー: ${shopName} / ${err.toString()}`);
      }
    });
    console.log(`来月分先行受付データの書き戻し完了: ${migratedRowCount}行`);

    const archiveId = archiveFile.getId();
    console.log(`アーカイブID: ${archiveId}`);

    // ★2026/11/30変更（項目68）: 以前はここで_updateImportRangeを呼び、
    //   SALES_FILE_IDS（馬場・高円寺の月別売上推移）の数式中のIMPORTRANGE参照先を
    //   新しいアーカイブIDへ直接書き換えていた。しかしGoogleスプレッドシートの仕様上、
    //   IMPORTRANGEは「一度も参照したことのない新しいファイルID」に対して必ず手動の
    //   「アクセスを許可」操作が必要で、スクリプトからは許可できない。そのため月次
    //   リセット直後の数時間、対象タブが#REF!エラーになり、「月末に売上の合計が
    //   消える」という症状になっていた（2026/11/30に馬場・高円寺両ファイルの
    //   実セルで#REF!を確認・原因特定）。
    //   _updateImportRange自体は削除せず残してある（手動での一時的な復旧・確認用）が、
    //   月次リセットからの自動呼び出しはやめ、代わりに後続の
    //   _pushSalesSummaryForArchiveCore内で_pinSalesTrackingToSummaryFileを呼び、
    //   SALES_FILE_IDSの対象セルを、項目57のELSE側と同じ「SALES_SUMMARY_FILE_ID
    //   （固定ID・既に認証済み）を参照するIMPORTRANGE数式」へ即座に切り替えるようにした。
    //   これによりIMPORTRANGEの新規認証が一切不要になり、翌日を待たずに即座に正しい
    //   金額が表示される。値への固定化ではなく生きた数式のままにしているため、後から
    //   アーカイブを手修正した場合もSALES_SUMMARY_FILE_ID経由で自動的に反映され続ける
    //   （ユーザーからの明示的な要望により、値の固定化方式から変更）。
    // _updateImportRange(archiveId, year, month); // ← 2026/11/30廃止（上記参照）

    resetMonthlyLineCount();

    // ★2027/01/01変更: ここから先（売上集計への反映・商品と単価と「今月合計」の更新・
    //   行の表示切替・発注履歴の仕分け）は、1回の実行では6分の上限に収まらず、2026/12/31は
    //   360.9秒で打ち切られていた（店舗マスタの後ろのほうの店舗で「今月合計」の範囲が前の月の
    //   日数のまま残り、発注履歴の仕分けにも届いていなかった）。残りは進み具合を記録しながら、
    //   数分ずつに分けて continueMonthlyInvoiceReset が続きから実行する。
    _startMonthlyResetContinuation(archiveId, year, month, nextYear, nextMonth);

  } catch(err) {
    console.error("月次リセットエラー: " + err.toString());
    _notifyMonthlyReset("月次リセット（前半）", err.toString());
  }
  finally {
    lock.releaseLock();
  }
}

// ============================================================
// ★2027/01/01新規追加: 月次リセットの後半を、数分ずつに分けて実行する仕組み
//
//   前半（monthlyInvoiceReset）: アーカイブ作成・数量のクリア・来月の先行注文の移動まで。
//     途中で止めると注文が失われかねない部分なので、必ず1回の実行で終わらせる（実測 約2分半）。
//   後半（continueMonthlyInvoiceReset）: 下の MONTHLY_RESET_STEPS を上から順に実行する。
//     進み具合をスクリプトプロパティに記録し、1回の実行が MONTHLY_RESET_SLICE_MS を超えたら
//     区切って、1分後に続きから再開する。すべて終わると記録とトリガーは自動で消える。
//
//   ・実行の最初に「見張り」のトリガーを先に予約しておくため、途中で強制終了されても
//     数分後に自動で再開する。
//   ・同じ場所で MONTHLY_RESET_MAX_ATTEMPTS 回続けて止まったときは、そこを飛ばして先へ進み、
//     最後に管理者へLINEで知らせる。
//   ・手動で再開したいときは、GASエディタで continueMonthlyInvoiceReset を実行する
//     （未完了の記録がなければ何もしない）。
// ============================================================
const MONTHLY_RESET_STATE_KEY    = "MONTHLY_RESET_STATE";
const MONTHLY_RESET_HANDLER      = "continueMonthlyInvoiceReset";
const MONTHLY_RESET_SLICE_MS     = 3.5 * 60 * 1000; // これを超えたら、次の店舗・次の処理へ進まずに区切る
const MONTHLY_RESET_NEXT_MS      = 60 * 1000;       // 区切ったあと、次に再開するまでの時間
const MONTHLY_RESET_WATCHDOG_MS  = 8 * 60 * 1000;   // 途中で強制終了されたときに再開するまでの時間（6分より長くする）
const MONTHLY_RESET_MAX_ATTEMPTS = 3;
const MONTHLY_RESET_STEPS = ["visibility", "sales", "meguro", "layout", "visibilityFinal", "history"];

function _startMonthlyResetContinuation(archiveId, year, month, nextYear, nextMonth) {
  const state = { archiveId, year, month, nextYear, nextMonth, step: 0, shopIndex: 1, attempts: 0, problems: [] };
  _saveMonthlyResetState(state);
  _scheduleMonthlyResetContinuation(MONTHLY_RESET_NEXT_MS);
  console.log("月次リセットの前半が完了しました。残りの処理は約1分後から、数回に分けて自動で実行します。");
}

function _saveMonthlyResetState(state) {
  PropertiesService.getScriptProperties().setProperty(MONTHLY_RESET_STATE_KEY, JSON.stringify(state));
}

function _clearMonthlyResetTriggers() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === MONTHLY_RESET_HANDLER)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function _scheduleMonthlyResetContinuation(delayMs) {
  _clearMonthlyResetTriggers();
  ScriptApp.newTrigger(MONTHLY_RESET_HANDLER).timeBased().after(delayMs).create();
}

function _notifyMonthlyReset(location, message) {
  try { _notifyError(_getConfig(SpreadsheetApp.openById(MAIN_SS_ID)), location, message); }
  catch(e) { console.error("月次リセットの通知エラー: " + e.toString()); }
}

// 月次リセットの後半を、続きから実行する（トリガーから自動実行。手動で実行してもよい）。
function continueMonthlyInvoiceReset() {
  const startedAt = Date.now();
  const props     = PropertiesService.getScriptProperties();

  if (!props.getProperty(MONTHLY_RESET_STATE_KEY)) {
    console.log("月次リセットの未完了の処理はありません。");
    _clearMonthlyResetTriggers();
    return;
  }

  // この実行が途中で強制終了されても再開できるよう、先に見張りのトリガーを予約しておく。
  _scheduleMonthlyResetContinuation(MONTHLY_RESET_WATCHDOG_MS);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("ほかの処理が実行中のため、少し待ってから再開します。");
    _scheduleMonthlyResetContinuation(MONTHLY_RESET_NEXT_MS);
    return;
  }

  try {
    // 記録は、ロックを取ってから読む（ほかの実行が進めた分を、二重に処理しないため）。
    const raw = props.getProperty(MONTHLY_RESET_STATE_KEY);
    if (!raw) { _clearMonthlyResetTriggers(); return; }
    const state = JSON.parse(raw);

    while (state.step < MONTHLY_RESET_STEPS.length) {
      if (Date.now() - startedAt > MONTHLY_RESET_SLICE_MS) break;

      const stepName = MONTHLY_RESET_STEPS[state.step];

      if (state.attempts >= MONTHLY_RESET_MAX_ATTEMPTS) {
        if (stepName === "layout") {
          state.problems.push(`商品・単価の更新: 店舗マスタ${state.shopIndex + 1}行目の店舗で${state.attempts}回止まったため飛ばしました`);
          state.shopIndex++;
        } else {
          state.problems.push(`${stepName}: ${state.attempts}回止まったため飛ばしました`);
          state.step++;
        }
        state.attempts = 0;
        _saveMonthlyResetState(state);
        continue;
      }

      // 始める前に回数を記録する（強制終了されると、回数だけが残る）。
      state.attempts++;
      _saveMonthlyResetState(state);

      let finished = true;
      try {
        finished = _runMonthlyResetStep(stepName, state, startedAt);
        // シートへの書き込みエラーは遅れて出ることがあるため、ここで確定させる。
        SpreadsheetApp.flush();
      } catch(err) {
        console.error(`月次リセット後半エラー: ${stepName} / ${err.toString()}`);
        state.problems.push(`${stepName}: ${err.toString()}`);
        if (stepName === "layout") { state.shopIndex++; finished = false; } // 問題の店舗だけ飛ばして続ける
      }

      state.attempts = 0;
      if (finished) { state.step++; console.log(`月次リセット後半: ${stepName} 完了`); }
      _saveMonthlyResetState(state);
    }

    if (state.step < MONTHLY_RESET_STEPS.length) {
      _scheduleMonthlyResetContinuation(MONTHLY_RESET_NEXT_MS);
      console.log(`いったん区切りました。次は ${MONTHLY_RESET_STEPS[state.step]} から再開します。`);
      return;
    }

    props.deleteProperty(MONTHLY_RESET_STATE_KEY);
    _clearMonthlyResetTriggers();
    console.log(`月次リセットがすべて完了しました（${state.nextYear}年${state.nextMonth}月分へ切り替え済み）。`);
    if (state.problems.length > 0) _notifyMonthlyReset("月次リセット（後半）", state.problems.join("\n"));
  } finally {
    lock.releaseLock();
  }
}

// 後半の処理を1つ実行する。最後まで終わったらtrue、時間で区切ったらfalseを返す。
// どれも、途中から・もう一度実行しても結果が変わらない処理だけを置くこと。
function _runMonthlyResetStep(stepName, state, startedAt) {
  const { archiveId, year, month, nextYear, nextMonth } = state;

  switch (stepName) {
    // 来月分の行を表示し、その先の先行受付の行を隠す。商品・単価の更新のあとにもう一度行うのは、
    // 月末日の行が隠れたままになった不具合（2026/10/30、項目50）への二重の対策。
    case "visibility":
    case "visibilityFinal":
      _syncInvoiceRowVisibility(SpreadsheetApp.openById(INVOICE_SS_ID), nextYear, nextMonth);
      return true;

    // 日別売上集計ファイル（固定ID）への反映と、アーカイブを手修正したときの自動反映トリガー。
    case "sales":
      if (!SALES_SUMMARY_FILE_ID) { console.log("SALES_SUMMARY_FILE_ID未設定のため、日別売上集計ファイルへの反映をスキップしました。"); return true; }
      _pushSalesSummaryForArchiveCore(archiveId, year, month);
      _installSalesArchiveTrigger(archiveId);
      _pruneOldSalesArchiveTriggers(nextYear, nextMonth);
      return true;

    // 「目黒_原価」ファイルのL・M列の固定化。
    case "meguro":
      _freezeMeguroGenkaWholesaleColumns(archiveId, year, month);
      return true;

    // 全店舗の商品名・単価・「今月合計」を来月用に更新する。店舗ごとに区切れる。
    case "layout": {
      const result = _setupInvoiceDropdownsCore({
        startIndex:     state.shopIndex,
        shouldStop:     () => Date.now() - startedAt > MONTHLY_RESET_SLICE_MS,
        onShopStart:    index => {
          if (index !== state.shopIndex) { state.shopIndex = index; state.attempts = 1; _saveMonthlyResetState(state); }
        }
      });
      console.log(`商品名・単価の更新: ${result.successCount}店舗設定 / ${result.skipCount}店舗スキップ`);
      if (result.nextIndex !== null) { state.shopIndex = result.nextIndex; return false; }
      return true;
    }

    // 「発注履歴」タブの仕分け（アーカイブには終わった月だけ、ライブには来月分だけを残す）。
    case "history": {
      const archivedMonthStr  = `${year}-${String(month).padStart(2, "0")}`;
      const nextMonthFullStr  = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;

      const archiveLogSheet = SpreadsheetApp.openById(archiveId).getSheetByName(INVOICE_HISTORY_SHEET_NAME);
      if (archiveLogSheet) _filterInvoiceHistorySheetByMonth(archiveLogSheet, archivedMonthStr, true);

      const liveLogSheet = SpreadsheetApp.openById(INVOICE_SS_ID).getSheetByName(INVOICE_HISTORY_SHEET_NAME);
      if (liveLogSheet) _filterInvoiceHistorySheetByMonth(liveLogSheet, nextMonthFullStr, true);

      console.log(`発注履歴タブを月次仕分けしました（アーカイブ: ${archivedMonthStr}分のみ保持 / ライブ: ${nextMonthFullStr}分のみ保持）`);
      return true;
    }
  }
  throw new Error("不明な処理です: " + stepName);
}

// ★2026/09/24新規追加: 発注アプリ（index.html.txt）側で「今日から何日先まで
//   発注可能か」を決めている値（maxDate = 今日 + この日数）と、必ず同じ値に
//   揃えておく必要がある定数。index.html.txt側の当該箇所（"15日以降はご注文
//   できません"のあたり）を変更した場合は、必ずこちらも合わせて変更すること。
//   この値がズレると、「一覧」シート・各店舗タブの日付バッファ（後述）が
//   実際の発注可能期間より短くなり、月末が近づくにつれて「来月分の日付の行が
//   見つからない」という納品書転記エラーが再発する。
const CROSS_MONTH_ORDER_LOOKAHEAD_DAYS = 14;

// ★2026/09/28新規追加: 各店舗タブの「今月合計」表示（_writeMonthlyTotalSummary参照）を
//   書き込む予約行の、dataStartRow（今月1日の行）からのオフセット。
//   月の最大日数（31日）＋CROSS_MONTH_ORDER_LOOKAHEAD_DAYS（14日）＝45日目までは
//   どの月でも実際の注文データが入りうるため、その1行先（＝46日目相当）を
//   「絶対に実データが来ない予約行」として今月合計の表示専用に使う。
const TOTAL_SUMMARY_ROW_OFFSET = 45;

function _adjustSummarySheetRowCount(listSheet, year, month) {
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  // ★2026/09/24修正: 以前は「今月の日数ちょうど」（2+lastDayOfMonth）だけを
  //   確保していたが、これだと月末が近づいたときに、最大14日先まで受付可能な
  //   発注可能期間のうち「来月」にあたる日付の分の余裕が足りなくなる
  //   （詳細はCROSS_MONTH_ORDER_LOOKAHEAD_DAYS定義部のコメント、および
  //   下のrepairCrossMonthInvoiceReferences()のコメントを参照）。
  //   発注可能な最大日数（CROSS_MONTH_ORDER_LOOKAHEAD_DAYS）ぶんの余裕を
  //   常に確保しておくことで、月をまたぐどの注文日についても、行が
  //   見つからないという事態が起きないようにする。
  const targetLastRow  = 2 + lastDayOfMonth + CROSS_MONTH_ORDER_LOOKAHEAD_DAYS;
  const currentLastRow = listSheet.getLastRow();

  // ★2026/09/24修正: 以前は月が31日→30日/28日等に短くなるタイミングで、
  //   「一覧」シートの行数を月の日数ちょうどに合わせるため、余った行を
  //   deleteRowsで物理削除していた。しかし各店舗の納品書タブの日付列（'一覧'!B<行>
  //   を参照する数式）は、常に「31日分＋発注可能日数ぶんの余裕」の行数を前提に
  //   作られており、月末近くの先行注文（翌月の日付）は、この「一覧」側の余剰行
  //   （B33など、=前の行+1で翌月へ自然に繰り越る）が存在して初めて書き込み先の
  //   行が見つかる仕組みになっていた。deleteRowsで一覧側の行を削除すると、参照
  //   していた店舗タブ側の日付セルの数式が#REF!エラーになって完全に壊れ、後で
  //   （翌月分などで）行を挿入し直しても自動的には復旧しない
  //   （Googleスプレッドシートの仕様上、削除された参照先は二度と繋がり直らない）。
  //   これが「月をまたぐ注文をすると納品書転記エラーが送られてくる」不具合の
  //   根本原因だった（全店舗タブでほぼ同時に発生していたことを確認済み）。
  //   そのため、行数は「増やす」方向のみ許可し、「減らす」方向の削除は
  //   一切行わないように変更する。日数の少ない月では「一覧」シートの下部に
  //   翌月の日付が数行分見えることがあるが実害はなく、むしろ翌月分の
  //   先行注文の目安として自然に機能する。
  if (currentLastRow < targetLastRow) {
    const addCount = targetLastRow - currentLastRow;
    listSheet.insertRowsAfter(currentLastRow, addCount);
    console.log(`一覧シート行数調整: ${addCount}行追加（${currentLastRow}→${targetLastRow}）`);
  } else {
    console.log(`一覧シート行数調整: 削除は行いません（現在${currentLastRow}行 / 今月に必要な行数${targetLastRow}行）`);
  }
}

// ★2026/09/27新規追加: 「一覧」!B1（例:「2026/9」）から、現在この納品書ファイルが
//   表す「今月」の年・月を読み取る。CROSS_MONTH_ORDER_LOOKAHEAD_DAYSぶんの
//   バッファ行（来月分の先行受付）を、今月の納品書の見た目（画面表示・PDF印刷）から
//   除外するために、「今月」がどこまでかを判定する基準として使う。
function _getInvoiceActiveYearMonth(invoiceSs) {
  const listSheet = invoiceSs.getSheetByName("一覧");
  if (!listSheet) return null;
  const rawValue = listSheet.getRange("B1").getValue();

  // ★2026/09/27追加: 「一覧」!B1へは`${year}/${month}`という文字列（例:「2026/9」）を
  //   setValueしているだけでセル書式を明示的に文字列指定していないため、
  //   Googleスプレッドシート側が日付として自動認識し、実際にはDate型で
  //   保存されている可能性がある（このファイル内の他の日付列読み取り箇所と
  //   同様の注意点）。その場合String()化すると"/"を含まない形式になり
  //   parseに失敗するため、Date型の場合は月・年をDateオブジェクトから
  //   直接取得する。
  if (rawValue instanceof Date) {
    const year  = rawValue.getFullYear();
    const month = rawValue.getMonth() + 1;
    if (!year || !month) return null;
    return { year, month };
  }

  const raw   = String(rawValue || "").trim(); // 例:「2026/9」
  const parts = raw.split("/");
  if (parts.length < 2) return null;
  const year  = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (!year || !month) return null;
  return { year, month };
}

// ★2026/09/27新規追加: 「月をまたぐ注文で納品書転記エラーが出る」不具合
//   （CROSS_MONTH_ORDER_LOOKAHEAD_DAYS＝14日分のバッファ拡張、上記
//   _adjustSummarySheetRowCountおよび下のrepairCrossMonthInvoiceReferences参照）
//   の対応により、各店舗タブの日付列は常に「今月分＋来月分14日ぶんの先行受付
//   バッファ」の行を持つようになった。これにより月をまたぐ注文はエラーなく
//   受け付けられるようになったが、副作用として、来月分の行にも実際に数量が
//   書き込まれるため、今月の納品書タブ（画面表示・自動印刷されるPDFの両方）に
//   来月分の注文まで一緒に表示されてしまう、という新たな問題が生じていた
//   （ユーザー報告: 「9月の納品書に10月の注文を受けた分も表示されてしまってます」）。
//
//   この関数は、各店舗タブについて「今月分の日付行（dataStartRow～
//   dataStartRow+今月の日数-1）」だけを表示状態にし、それより先（来月分の
//   先行受付バッファ）を非表示（hideRows）にする。データ自体は数式・数量
//   ともに一切変更しないため、月をまたぐ注文の受付・書き込みには影響しない。
//   非表示にした行も、_analyzeInvoiceSheetやwriteToInvoiceSheetの行検索は
//   getDisplayValues()等でセルの値そのものを見ており、非表示状態を見て
//   いないため、正常に動作を続ける。
//
//   呼び出しタイミング:
//   1. repairCrossMonthInvoiceReferences()の最後（今すぐ・手動実行時に、
//      現在すでに見えてしまっている来月分バッファ行を非表示に戻す）。
//   2. monthlyInvoiceReset()内、「一覧」!B1を来月に更新した直後（月が
//      切り替わるたびに、これまで非表示だった来月分の行が「今月」として
//      表示に切り替わり、さらにその先（再来月分）の新しいバッファが
//      非表示になるよう、毎月自動的に維持される）。
//
//   ★2026/09/28追加: (a) 来月分バッファ行のうち「今月合計」予約行
//   （dataStartRow + TOTAL_SUMMARY_ROW_OFFSET）だけは表示状態にする。
//   これにより印刷・画面表示のどちらでも、月末行のすぐ下にバッファ行を
//   挟まず「今月合計」が続いて見える。 (b) 「一覧」タブ自身にも来月分の
//   日付カスケード行がずっと見えてしまっている、というユーザー指摘を
//   受け、店舗タブと同じ考え方で「一覧」タブ側の来月分行も非表示にする。
// ★2026/10/25追加: 「今月分の行だけ表示・来月分バッファと予約行より先は非表示」という
//   1店舗タブぶんの表示切替ロジックを、_syncInvoiceRowVisibility（全店舗を横断するループ）
//   から1店舗専用の処理として切り出したもの。ロジック自体は元のループ本体から一切変更しておらず、
//   切り出しただけ（挙動は完全に同一）。項目39（納品書の「単日印刷」モード）で、印刷後に
//   印刷した1店舗タブだけ元の表示状態へ戻す目的で再利用するために新設した。
function _restoreInvoiceSheetRowVisibility(sheet, layout, year, month) {
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const dataStartRow   = layout.firstDateRowIdx + 1;
  const lastRow        = sheet.getLastRow();
  if (dataStartRow > lastRow) return;

  // ★2026/10/25追加（単日印刷モードのさらなる絞り込みに伴う修正）: 単日印刷モードでは
  //   商品見出し行・単価行（headerRowIdx・priceRowIdx、dataStartRowの直前2行）も一時的に
  //   非表示にするようになったため、印刷後の復元時にこの2行も必ず表示状態へ戻す。
  //   通常（月次リセット等）の呼び出しではこの2行はそもそも非表示にされないため、
  //   ここでのshowRowsは実質的に何もしない（安全かつ無害）。
  const headerRowNum = layout.headerRowIdx + 1;
  if (headerRowNum >= 1 && headerRowNum <= lastRow) {
    sheet.showRows(headerRowNum, Math.min(2, lastRow - headerRowNum + 1));
  }

  // 今月分の行（dataStartRow ～ dataStartRow+今月の日数-1）は必ず表示する
  // （前回は来月扱いで非表示だった行が、月が切り替わって今月分になった
  //   ケースをカバーするため、明示的にshowRowsする）。
  const thisMonthRowCount = Math.min(lastDayOfMonth, lastRow - dataStartRow + 1);
  if (thisMonthRowCount > 0) sheet.showRows(dataStartRow, thisMonthRowCount);

  // 来月分の先行受付バッファ ～「今月合計」予約行の直前までは非表示にする。
  const bufferStartRow = dataStartRow + lastDayOfMonth;
  const totalsRow       = dataStartRow + TOTAL_SUMMARY_ROW_OFFSET;

  if (bufferStartRow < totalsRow && bufferStartRow <= lastRow) {
    const hideCount = Math.min(totalsRow - bufferStartRow, lastRow - bufferStartRow + 1);
    if (hideCount > 0) sheet.hideRows(bufferStartRow, hideCount);
  }

  // 「今月合計」予約行自体は表示する。
  if (totalsRow <= lastRow) sheet.showRows(totalsRow, 1);

  // 予約行より先（通常は存在しないはずだが、念のため）は非表示にする。
  if (totalsRow + 1 <= lastRow) sheet.hideRows(totalsRow + 1, lastRow - totalsRow);
}

function _syncInvoiceRowVisibility(invoiceSs, year, month) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { console.error("店舗マスタが見つかりません（行の表示切替をスキップしました）"); return; }

  // ★2026/10/25修正: 下の「一覧」タブ処理ブロックで使うため、この関数自身の
  //   スコープにも保持しておく（_restoreInvoiceSheetRowVisibilityへの切り出しの際、
  //   こちらの宣言を誤って削除してしまい、「一覧」タブ側がReferenceErrorで
  //   毎回失敗していたのを修正）。
  const lastDayOfMonth = new Date(year, month, 0).getDate();

  const masterData     = masterSheet.getDataRange().getValues();
  let syncedCount = 0;

  for (let i = 1; i < masterData.length; i++) {
    const shopName = String(masterData[i][2] || "").trim();
    if (!shopName) continue;

    try {
      const sheet = invoiceSs.getSheetByName(shopName);
      if (!sheet) continue;

      const layout = _analyzeInvoiceSheet(sheet);
      if (!layout) continue;

      _restoreInvoiceSheetRowVisibility(sheet, layout, year, month);
      syncedCount++;
    } catch(err) {
      console.error(`行の表示切替エラー（この店舗のみスキップ）: ${shopName} / ${err.toString()}`);
    }
  }
  console.log(`来月分バッファ行の表示切替: ${syncedCount}店舗処理しました（${year}年${month}月分と今月合計行を表示・それ以外を非表示）`);

  // ★2026/09/28追加: 「一覧」タブ自身の来月分カスケード行も非表示にする。
  //   「一覧」タブは日付が3行目（B3=B1＝今月1日）から1日ずつ連続して
  //   始まる固定レイアウトのため、店舗タブのようにレイアウト解析は不要。
  try {
    const listSheet = invoiceSs.getSheetByName("一覧");
    if (listSheet) {
      const LIST_DATE_START_ROW = 3;
      const listLastRow = listSheet.getLastRow();
      const listThisMonthRowCount = Math.min(lastDayOfMonth, listLastRow - LIST_DATE_START_ROW + 1);
      if (listThisMonthRowCount > 0) listSheet.showRows(LIST_DATE_START_ROW, listThisMonthRowCount);

      const listBufferStartRow = LIST_DATE_START_ROW + lastDayOfMonth;
      if (listBufferStartRow <= listLastRow) {
        listSheet.hideRows(listBufferStartRow, listLastRow - listBufferStartRow + 1);
      }
      console.log(`「一覧」タブの来月分バッファ行を非表示にしました（${year}年${month}月分まで表示）。`);
    }
  } catch(err) {
    console.error("「一覧」タブの行表示切替エラー: " + err.toString());
  }
}

// ★2026/09/27新規追加・2026/09/28設計変更: 各店舗タブの「今月最終日」の行に
//   下線を引き、その下（今月合計の予約行）に今月分の小計（税抜）・税込み合計を
//   SUM数式で自動集計して表示する。ユーザー要望「月末の行に下線を引いて、
//   その下に合計（税抜き）と税込みの現時点でのその月の合計を表示してほしい」
//   への対応。
//
//   ★設計変更の経緯（2026/09/28）: 初版は「備考」列より右側に新しい3列
//   （ラベル・小計・税込み合計）を追加する方式だったが、この納品書シートは
//   そのまま印刷（PDF化）に使われており、右に列を追加すると印刷範囲が広がって
//   既存の内容（各商品欄など）が縮小されてしまう、とのユーザー指摘を受けて
//   設計を変更した。新しい列は一切追加せず、既存の「日付」「合計」「税込み」
//   列だけを使う。
//
//   ★設計上の注意（重要）: 新しい「行」も追加していない（理由は従来通り。
//   repairCrossMonthInvoiceReferencesの行番号計算・_updateSummarySheetReferences
//   の1対1連番対応など、日付行が1日ずつ連続していることを前提にした仕組みが
//   複数あるため）。代わりに、どの月・どれだけ発注可能日数が伸びても実際の
//   注文データが絶対に来ない「予約行」（dataStartRow + TOTAL_SUMMARY_ROW_OFFSET。
//   最大の月の日数31日＋発注可能日数14日＝45日目までしか実データは来ないため、
//   その1行先を予約行とする）を使い、そこの「日付」列に「今月合計」ラベル、
//   「合計」「税込み」列に今月分のSUM数式を書き込む。月末の行そのものには
//   下線だけを引く。月が変わるたびに月末行の位置はずれるが、毎月
//   `setupInvoiceDropdowns`／`repairCrossMonthInvoiceReferences`実行時に本関数が
//   再度呼ばれ、下線・予約行の内容とも最新化されるため、古い月の表示が
//   残り続けることはない。
function _writeMonthlyTotalSummary(sheet, shopName, info, year, month) {
  const { dataStartRow, dateColNum, totalColNum, taxColNum, notesColNum } = info;
  if (totalColNum === -1 && taxColNum === -1) return; // 合計・税込み列がどちらもなければ何もしない

  // 既存の列のうち、実在する最も右の列（備考列がないレイアウトも考慮）。
  const rightMostExisting = Math.max(dateColNum, totalColNum, taxColNum, notesColNum);

  // ★2026/09/28追加: 旧設計（備考列より右の3列）の残骸が残っていれば削除し、
  //   印刷範囲を元の幅に戻す（この処理は毎回実行されるが、削除対象が無ければ
  //   何もしない）。
  const lastColSheet = sheet.getLastColumn();
  if (lastColSheet > rightMostExisting) {
    sheet.deleteColumns(rightMostExisting + 1, lastColSheet - rightMostExisting);
    console.log(`旧・今月合計列（備考列より右）を削除しました: ${shopName}`);
  }

  const lastDayOfMonth   = new Date(year, month, 0).getDate();
  let   lastRowSheet     = sheet.getLastRow();
  const thisMonthRowCount = Math.min(lastDayOfMonth, Math.max(0, lastRowSheet - dataStartRow + 1));
  // ★2026/09/28修正: 保護解除より前にこの早期returnを判定する（まだ今月分の
  //   行が1行も無い場合は何も書き込まない＝保護を解除する必要自体がないため。
  //   解除だけして再設定せずreturnしてしまうと、そのタブが保護されないまま
  //   残ってしまう）。
  if (thisMonthRowCount <= 0) return; // まだ今月分の行が1行も無ければ何もしない

  // ★2026/09/28追加（重要）: _rebuildInvoiceLayoutの末尾で_protectFormulaColumnsが
  //   「合計・税込み自動計算（編集不可）」という保護（dataStartRow〜lastRowの
  //   合計・税込み列、編集者を全員解除）を設定している。今回の設計変更で、
  //   月末行の下線（合計・税込み列を含む範囲）や予約行（totalsRow）の合計・
  //   税込みセルへの書き込みが、この保護範囲そのものに対して行われることに
  //   なったため、対策なしではこのスクリプト自身の書き込みが「保護されている
  //   セルを編集しようとしています」で失敗する（_rebuildInvoiceLayout冒頭の
  //   2026/08/19の修正コメント参照・同種の問題）。ここで書き込み前に一旦
  //   保護を解除し、関数の最後で同じ保護を再設定する。
  try {
    sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => {
      if (p.getDescription() === "合計・税込み自動計算（編集不可）") p.remove();
    });
  } catch(err) { console.error(`今月合計表示: 既存保護解除エラー: ${shopName} / ${err.toString()}`); }

  const lastDayRowNum = dataStartRow + thisMonthRowCount - 1;
  const totalsRow      = dataStartRow + TOTAL_SUMMARY_ROW_OFFSET;

  // 予約行がまだ物理的に存在しない場合は行を追加しておく（repairCrossMonth
  // InvoiceReferencesで通常は既に確保されているはずだが、念のための保険）。
  if (sheet.getMaxRows() < totalsRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), totalsRow - sheet.getMaxRows());
  }
  lastRowSheet = sheet.getLastRow();

  // 月末行の下線: 月の日数は28〜31日で変わるため、月末行の物理位置は
  // dataStartRow+27〜dataStartRow+30の範囲でずれうる。対象になりうる範囲の
  // 下線を一旦すべて解除してから、今回の月末行にだけ引き直す
  // （clearContent()は罫線までは消さないため、この解除ステップが必要）。
  const borderClearStartRow = dataStartRow + 27;
  const borderClearRowCount = Math.min(4, Math.max(0, sheet.getMaxRows() - borderClearStartRow + 1));
  if (borderClearRowCount > 0) {
    sheet.getRange(borderClearStartRow, dateColNum, borderClearRowCount, rightMostExisting - dateColNum + 1)
      .setBorder(null, null, false, null, null, null);
  }
  sheet.getRange(lastDayRowNum, dateColNum, 1, rightMostExisting - dateColNum + 1)
    .setBorder(null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // 予約行（今月合計の表示位置）: 日付列はラベルで上書きし、商品・配送料・
  // 備考の各列は空欄にしておく（本来ここに実データが入ることはないが、念のため）。
  sheet.getRange(totalsRow, dateColNum, 1, rightMostExisting - dateColNum + 1).clearContent();
  sheet.getRange(totalsRow, dateColNum).setValue("今月合計").setFontWeight("bold");

  if (totalColNum !== -1) {
    const totalColLetter = _colToLetter(totalColNum);
    sheet.getRange(totalsRow, totalColNum)
      .setFormula(`=SUM(${totalColLetter}${dataStartRow}:${totalColLetter}${lastDayRowNum})`)
      .setNumberFormat("¥#,##0")
      .setFontWeight("bold");
  }
  if (taxColNum !== -1) {
    const taxColLetter = _colToLetter(taxColNum);
    sheet.getRange(totalsRow, taxColNum)
      .setFormula(`=SUM(${taxColLetter}${dataStartRow}:${taxColLetter}${lastDayRowNum})`)
      .setNumberFormat("¥#,##0")
      .setFontWeight("bold");
  }

  // ★2026/09/28追加: 関数冒頭で解除した「合計・税込み自動計算（編集不可）」保護を、
  //   書き込み完了後に再設定する（_rebuildInvoiceLayoutが通常設定する範囲・内容と
  //   同じ。dataStartRow〜lastRowSheet全体を対象とすることで、予約行の合計・税込み
  //   セルも他の日付行と同様に編集不可になる）。
  // ★2026/09/28追加: lastRowSheetは関数冒頭付近（totalsRowへの書き込み前）に
  //   取得したgetLastRow()の値のため、まだtotalsRowに何も書き込まれていない
  //   初回実行時（この予約行機能自体が初めて動く回）は、lastRowSheetが
  //   totalsRowより小さいままになっている可能性がある（getLastRow()は実際に
  //   データが入っている範囲までしか反映しないため）。保護範囲が予約行の
  //   合計・税込みセルを含み損ねないよう、totalsRowとの大きい方を使う。
  const protectUpToRow = Math.max(lastRowSheet, totalsRow);
  if (protectUpToRow >= dataStartRow && totalColNum !== -1 && taxColNum !== -1) {
    try {
      _protectFormulaColumns(sheet, dataStartRow, protectUpToRow - dataStartRow + 1, totalColNum, taxColNum, shopName);
    } catch(err) { console.error(`今月合計表示: 保護再設定エラー: ${shopName} / ${err.toString()}`); }
  }

  console.log(`今月合計表示: ${shopName} / 月末行${lastDayRowNum}に下線・予約行${totalsRow}に合計を表示（${year}年${month}月・${thisMonthRowCount}日分）`);
}

// ★2026/09/24新規追加: 過去に_adjustSummarySheetRowCountがdeleteRowsで
//   「一覧」シートの行を削除してしまったことにより、各店舗の納品書タブの
//   日付列に発生してしまった#REF!エラーを修復するための関数。
//
//   【2026/09/24 改修の経緯】最初のバージョンは「日付列のうち#REF!になっている
//   1行だけを直す」というものだったが、実際にユーザーが実行・反映した後で
//   Googleドライブ上のファイルを直接確認したところ、#REF!の1行は直っていても、
//   その先（10月2日・3日…と、発注アプリの発注可能期間である
//   CROSS_MONTH_ORDER_LOOKAHEAD_DAYS＝14日先まで）の日付に対応する行が、
//   そもそも一度も数式が入ったことのない「空欄」のまま存在していないことが
//   判明した（セルの表示形式だけは日付用に設定済みだったため、過去に7日分
//   程度までの拡張は想定されていたと考えられるが、実際に数式が入っていたのは
//   月末側の1行分のみだった）。このため、9月20日〜24日に実際に入った
//   10月2日〜7日納品の注文（Raw Suger Roast・代々木上原No,・3deux1・
//   ヒュバマトカ・ブリッヂの各タブ）が、納品書タブへの転記に失敗していたことを
//   確認した。そこでこの関数を「#REF!を直すだけ」から「発注可能期間である
//   14日分ぶんの日付行を、足りなければ数式ごと新規に用意する」機能まで含む
//   ように拡張した。
//
//   修復・拡張内容:
//   1. 「一覧」シートが「今月の日数＋CROSS_MONTH_ORDER_LOOKAHEAD_DAYS日分」に
//      満たない場合、不足分の行を追加し、B列に日付カスケード（=直前行+1）を
//      その分だけ伸ばす。
//   2. 各店舗の納品書タブを走査し、日付列を「今月の日数＋
//      CROSS_MONTH_ORDER_LOOKAHEAD_DAYS日分」の長さまで確認する。行が
//      足りなければ追加し、数式が空・#REF!・想定外の場合は、1つ上の行の
//      数式（='一覧'!B<n>）を手がかりに正しい参照（='一覧'!B<n+1>）へ
//      書き直す（1行ずつ連鎖的に処理するため、連続して空・破損している
//      行にも対応できる）。書式（表示形式）は、検出に使った2行目
//      （dataStartRow行、必ず健全）の表示形式をコピーする。
//   3. 実行後、すでに納品書タブへの転記に失敗していた過去の注文
//      （2026/09/24時点で判明分: Raw Suger Roast 10/2、代々木上原No, 10/2・
//      10/6、3deux1 10/2・10/3、ヒュバマトカ 10/3・10/4、ブリッヂ 10/2・
//      10/5・10/7）については、行を用意しただけでは数量は反映されない
//      （元の注文処理は既にエラー終了しているため）。これらは
//      backfillMissingCrossMonthOrders()で別途バックフィルする。
//
//   実行後、実行ログ（表示 > 実行数）で「修復:」「拡張:」という行が出た
//   店舗タブは実際に変更が入ったということなので、内容に問題ないか
//   確認してください。月をまたぐ発注が続く限り、月末近くに再実行しても
//   安全です（すでに正しい行は変更されません）。
function repairCrossMonthInvoiceReferences() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { console.log("ロック取得に失敗したため処理を中断しました。時間をおいて再実行してください。"); return; }

  try {
    const ss        = SpreadsheetApp.getActiveSpreadsheet();
    const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
    const listSheet = invoiceSs.getSheetByName("一覧");
    if (!listSheet) { console.error("「一覧」シートが見つかりません。処理を中断しました。"); return; }

    // 実行時点の「今月」を基準に、必要な行数を動的に計算する
    // （_adjustSummarySheetRowCountと同じ考え方）。
    const nowJstStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
    const nowParts  = nowJstStr.split("-");
    const nowYear   = parseInt(nowParts[0], 10);
    const nowMonth  = parseInt(nowParts[1], 10);
    const lastDayOfThisMonth = new Date(nowYear, nowMonth, 0).getDate();

    // --- 1. 「一覧」シート側: 今月の日数＋発注可能日数ぶんの行とB列の日付カスケードを確保する ---
    const NEEDED_ROW = 2 + lastDayOfThisMonth + CROSS_MONTH_ORDER_LOOKAHEAD_DAYS;
    const beforeLastRow = listSheet.getLastRow();
    if (beforeLastRow < NEEDED_ROW) {
      listSheet.insertRowsAfter(beforeLastRow, NEEDED_ROW - beforeLastRow);
      console.log(`「一覧」シートに${NEEDED_ROW - beforeLastRow}行追加しました（${beforeLastRow}→${NEEDED_ROW}）`);
    }

    let listRestoredCount = 0;
    for (let r = 4; r <= NEEDED_ROW; r++) {
      const cell = listSheet.getRange(r, 2); // B列
      const currentFormula = String(cell.getFormula() || "").trim();
      if (currentFormula !== "") continue; // 既に何か入っていれば触らない

      const aboveCell = listSheet.getRange(r - 1, 2);
      const aboveFormula = String(aboveCell.getFormula() || "").trim();
      if (!/^=B\d+\+1$/.test(aboveFormula) && !aboveFormula.startsWith("=B")) {
        console.log(`「一覧」!B${r}の復元をスキップ（直前行の数式パターン不明: ${aboveFormula}）`);
        continue;
      }
      cell.setFormula(`=B${r - 1}+1`);
      cell.setNumberFormat(aboveCell.getNumberFormat());
      listRestoredCount++;
      console.log(`「一覧」!B${r} を復元しました（=B${r - 1}+1）`);
    }
    console.log(`「一覧」シートB列の復元・拡張: ${listRestoredCount}行（必要行数: ${NEEDED_ROW}）`);

    // --- 2. 各店舗の納品書タブ側: 日付列を発注可能日数ぶんまで修復・拡張する ---
    const masterSheet = ss.getSheetByName("店舗マスタ");
    if (!masterSheet) { console.error("店舗マスタが見つかりません。「一覧」側の修復のみ実施しました。"); return; }

    const masterData = masterSheet.getDataRange().getValues();
    let fixedCount = 0;
    const fixedDetails = [];
    let skippedShops = [];
    let errorShops = [];

    for (let i = 1; i < masterData.length; i++) {
      const shopName = String(masterData[i][2] || "").trim();
      if (!shopName) continue;

      // ★2026/09/24修正: 店舗数が多いため（50店舗弱）、1店舗のタブが想定外の
      //   構造でエラーを起こしても、そこで処理全体が止まって残りの店舗が
      //   未修復のまま終わってしまわないよう、店舗ごとにtry/catchで囲み、
      //   1店舗のエラーは記録した上でスキップして次の店舗へ進むようにする。
      try {
        const sheet = invoiceSs.getSheetByName(shopName);
        if (!sheet) continue;

        const layout = _analyzeInvoiceSheet(sheet);
        if (!layout) { console.log(`レイアウト解析失敗のためスキップ: ${shopName}`); continue; }

        const dataStartRow = layout.firstDateRowIdx + 1;
        const dateColNum   = layout.dateColIdx + 1;

        // この店舗タブで最終的に必要な行番号（dataStartRow=今月1日の行、
        // という前提で、今月の日数＋発注可能日数ぶん先まで）。
        // ★2026/09/28修正: 「今月合計」予約行（dataStartRow+TOTAL_SUMMARY_ROW_OFFSET）
        //   分も常に確保する。TOTAL_SUMMARY_ROW_OFFSET（45）は月の最大日数(31)＋
        //   発注可能日数(14)より必ず大きいため、この行があれば従来必要だった
        //   行数も自動的に満たされる。
        const neededShopRow = dataStartRow + Math.max(
          (lastDayOfThisMonth - 1) + CROSS_MONTH_ORDER_LOOKAHEAD_DAYS,
          TOTAL_SUMMARY_ROW_OFFSET
        );

        let lastRowSheet = sheet.getLastRow();
        if (lastRowSheet < neededShopRow) {
          sheet.insertRowsAfter(lastRowSheet, neededShopRow - lastRowSheet);
          console.log(`${shopName}: タブに${neededShopRow - lastRowSheet}行追加しました（${lastRowSheet}→${neededShopRow}）`);
          lastRowSheet = neededShopRow;
        }

        if (dataStartRow + 1 > lastRowSheet) continue;

        // ★2026/09/28修正: neededShopRow（＝dataStartRow+TOTAL_SUMMARY_ROW_OFFSET）は
        //   「今月合計」の予約行そのものを含むようになったため、この日付カスケード
        //   復元ループの対象範囲からは予約行を除外する（予約行の日付列は
        //   _writeMonthlyTotalSummaryが「今月合計」という文字列で管理するもので
        //   あり、='一覧'!B<n>という日付カスケード数式の対象ではないため）。
        const dateRepairLastRow = neededShopRow - 1;

        // ★2026/09/24修正: 以前はここで1行ずつgetDisplayValue()/getFormula()を
        //   呼んでいたため、店舗数（約45店舗）×1店舗あたりの行数ぶん、大量の
        //   スプレッドシートAPI往復が発生し、実際にユーザーが実行したところ
        //   処理の途中でGASの実行時間上限に達して停止してしまう結果になった。
        //   1店舗につき数式をまとめ読み込み（getFormulas）で取得し、書式（表示
        //   形式）はdataStartRow行（必ず健全）から1回だけ読み込むことで、
        //   往復回数を大幅に減らし、全店舗・全拡張行を1回の実行で処理しきれる
        //   ようにする。
        const rowCount = Math.max(0, dateRepairLastRow - dataStartRow); // dataStartRow+1 〜 dateRepairLastRow の行数（予約行を除く）

        // ★2026/09/28修正: rowCount<=0（通常起こらないが念のため）でも
        //   _writeMonthlyTotalSummaryの呼び出しまでスキップしてしまわないよう、
        //   以前のcontinueではなくif分岐に変更。
        if (rowCount > 0) {
        const range    = sheet.getRange(dataStartRow + 1, dateColNum, rowCount, 1);
        const formulas = range.getFormulas();
        const canonicalNumberFormat = sheet.getRange(dataStartRow, dateColNum).getNumberFormat();

        // dataStartRow行自体の数式（='一覧'!B3のはず）を基準値として使う。
        // _analyzeInvoiceSheetがこの行を「日付行の1行目」として検出している
        // 時点で、この行の表示値は必ず健全（＝日付として認識できる形）である
        // ことが保証されているため、数式もここから素直にパースできる想定。
        let baseFormula = String(sheet.getRange(dataStartRow, dateColNum).getFormula() || "").trim();
        let baseMatch   = baseFormula.match(/^='一覧'!B(\d+)$/);
        if (!baseMatch) {
          console.log(`修復・拡張スキップ（1行目の数式パターン不明のため基準を特定できません）: ${shopName} / 数式: 「${baseFormula}」`);
          skippedShops.push(`${shopName}(基準行)`);
        } else {
        let baselineNum = parseInt(baseMatch[1], 10); // dataStartRow行が指す一覧のB列番号

        for (let idx = 0; idx < rowCount; idx++) {
          const r = dataStartRow + 1 + idx; // このセルの実際の行番号
          const currentFormula = String(formulas[idx][0] || "").trim();
          const match = currentFormula.match(/^='一覧'!B(\d+)$/);

          // 既に正しい連番パターンで参照できていれば、何もせずこの行の番号を
          // 次の基準値として引き継ぐ（連鎖的に処理するため、途中に複数行
          // まとめて空・破損していても正しく復元できる）。
          if (match && parseInt(match[1], 10) === baselineNum + 1) {
            baselineNum = parseInt(match[1], 10);
            continue;
          }

          const targetRow  = baselineNum + 1;
          const newFormula = `='一覧'!B${targetRow}`;
          const cell       = sheet.getRange(r, dateColNum);
          cell.setFormula(newFormula);
          cell.setNumberFormat(canonicalNumberFormat);
          baselineNum = targetRow;
          fixedCount++;
          fixedDetails.push(`${shopName}(行${r}→一覧!B${targetRow})`);
          console.log(`修復・拡張: ${shopName} 行${r} → ='一覧'!B${targetRow}`);
        }
        } // baseMatch有り
        } // rowCount > 0

        // ★2026/09/27追加: 今月最終日の行に「今月合計」（小計・税込み合計）を
        //   表示・更新する。
        try {
          _writeMonthlyTotalSummary(sheet, shopName, {
            dataStartRow,
            dateColNum,
            totalColNum: layout.totalCol !== -1 ? layout.totalCol + 1 : -1,
            taxColNum:   layout.taxCol   !== -1 ? layout.taxCol   + 1 : -1,
            notesColNum: layout.notesCol !== -1 ? layout.notesCol + 1 : -1,
          }, nowYear, nowMonth);
        } catch(totalErr) {
          console.error(`今月合計表示エラー（この店舗のみスキップ）: ${shopName} / ${totalErr.toString()}`);
        }
      } catch(shopErr) {
        console.error(`店舗タブ修復エラー（この店舗のみスキップして続行します）: ${shopName} / ${shopErr.toString()}`);
        errorShops.push(`${shopName}(${shopErr.toString()})`);
      }
    }

    console.log(`修復・拡張完了: ${fixedCount}件`);
    if (fixedDetails.length > 0) console.log("修復・拡張した店舗: " + fixedDetails.join(" / "));
    if (skippedShops.length > 0) console.log("スキップした店舗（要目視確認）: " + skippedShops.join(" / "));
    if (errorShops.length > 0) console.log("エラーが発生した店舗（要目視確認）: " + errorShops.join(" / "));

    // ★2026/09/27追加: バッファ行の拡張・修復が終わったタイミングで、
    //   来月分の先行受付バッファ行を非表示に戻す（今月分だけが見える状態に揃える）。
    try {
      _syncInvoiceRowVisibility(invoiceSs, nowYear, nowMonth);
    } catch(err) {
      console.error("行の表示切替エラー（repairCrossMonthInvoiceReferences）: " + err.toString());
    }

  } catch(err) {
    console.error("repairCrossMonthInvoiceReferencesエラー: " + err.toString());
  } finally {
    lock.releaseLock();
  }
}

// ★2026/09/24新規追加: repairCrossMonthInvoiceReferences()で日付行そのものを
//   直しても、それより前に「行が見つからない」エラーで転記に失敗していた
//   過去の注文の数量は、自動では反映されない（すでにエラー終了した処理は
//   やり直されないため）。この関数は、「注文履歴」を対象期間で読み直し、
//   キャンセルされていない注文をorderId単位でグループ化し、それぞれについて
//   writeToInvoiceSheetをもう一度呼び直すことで、転記漏れを埋め合わせる
//   ための1回限りの手動復旧ツール。
//
//   ★安全上の注意: この関数は「対象期間内の注文をもう一度書き込む」ため、
//   すでに正常に転記済みの注文に対して実行すると、数量が二重に加算されて
//   しまう（writeToInvoiceSheetは「現在値＋今回の数量」を書き込む仕組みの
//   ため）。そのため、指定するstartDateStr〜endDateStrは、必ず
//   「今回のバグで転記が失敗していたことが分かっている期間」に絞って
//   指定すること。2026/09/24時点で判明している範囲は2026-10-01〜
//   2026-10-08だが、念のため repairCrossMonthInvoiceReferences() 実行後の
//   各店舗タブを見て、まだ数量が0のままになっている日付だけを対象に
//   絞ることを推奨する。
function backfillMissingCrossMonthOrders(startDateStr, endDateStr) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { console.log("ロック取得に失敗したため処理を中断しました。時間をおいて再実行してください。"); return; }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const config = _getConfig(ss);
    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) { console.error("注文履歴シートが見つかりません。"); return; }

    const data = historySheet.getDataRange().getValues();
    if (data.length < 2) { console.log("注文履歴にデータがありません。"); return; }

    // orderId単位でグループ化する（1つのorderIdは必ず1つの納品日に対応する
    // 前提。_processSubmitOrderの採番ロジックと同じ）。
    const groups = {}; // orderId -> { shopName, deliveryDate, notes, items: [] }
    for (let i = 1; i < data.length; i++) {
      const row          = data[i];
      const orderId       = String(row[0] || "").trim();
      const shopName      = String(row[3] || "").trim();
      // ★2026/09/24修正: 「注文履歴」の納品日列（F列）は、appendRow時は文字列
      //   ("yyyy-MM-dd")で書き込んでいても、スプレッドシート側で日付型に
      //   自動変換されてしまっている場合がある（このファイル内の他の読み取り
      //   箇所（getHistory・getOrderedDates・_filterInvoiceHistorySheetByMonth等）
      //   はすべてこれを想定してinstanceof Dateチェックを行っている）。ここで
      //   単純にString(row[5])としてしまうと、Dateオブジェクトの場合
      //   "Thu Oct 02 2026 00:00:00 GMT+0900..."のような文字列になり、
      //   startDateStr/endDateStrとの文字列比較（yyyy-MM-dd前提）が正しく
      //   機能せず、対象の注文が静かに（エラーも出ずに）バックフィル対象から
      //   漏れてしまう。他の読み取り箇所と同じガードを入れる。
      const rawDeliveryDate = row[5];
      const deliveryDate = rawDeliveryDate instanceof Date
        ? Utilities.formatDate(rawDeliveryDate, "JST", "yyyy-MM-dd")
        : String(rawDeliveryDate || "").trim();
      const productId     = row[6];
      const productName   = String(row[7] || "").trim();
      const price         = row[8];
      const quantity      = row[9];
      const notes         = row[13];
      const status        = String(row[14] || "").trim();

      if (!orderId || !deliveryDate) continue;
      if (deliveryDate < startDateStr || deliveryDate > endDateStr) continue;
      if (status === "キャンセル") continue; // キャンセル済みは対象外

      if (!groups[orderId]) groups[orderId] = { shopName, deliveryDate, notes, items: [] };
      groups[orderId].items.push({ productId, productName, price, quantity, subtotal: Number(price) * Number(quantity) });
    }

    const orderIds = Object.keys(groups);
    console.log(`バックフィル対象: ${startDateStr}〜${endDateStr} / ${orderIds.length}件の注文（orderId単位）`);

    let successCount = 0;
    const errorDetails = [];

    orderIds.forEach(orderId => {
      const g = groups[orderId];
      try {
        writeToInvoiceSheet(ss, g.shopName, g.deliveryDate, g.items, 1, null);
        successCount++;
        console.log(`バックフィル成功: ${orderId} / ${g.shopName} / ${g.deliveryDate}`);
      } catch(e) {
        console.error(`バックフィル失敗（まだ行が見つからない可能性）: ${orderId} / ${g.shopName} / ${g.deliveryDate} / ${e.toString()}`);
        errorDetails.push(`${orderId}(${g.shopName}/${g.deliveryDate}): ${e.toString()}`);
        try { _notifyError(config, "月またぎ注文バックフィル", e.toString(), orderId, g.shopName); } catch(e2) {}
      }
    });

    console.log(`バックフィル完了: 成功${successCount}件 / 失敗${errorDetails.length}件`);
    if (errorDetails.length > 0) console.log("失敗した注文（要確認）: " + errorDetails.join(" / "));

  } catch(err) {
    console.error("backfillMissingCrossMonthOrdersエラー: " + err.toString());
  } finally {
    lock.releaseLock();
  }
}

// ★2026/09/24新規追加: 「月またぎ注文の転記漏れ」が起きた場合は、
//   backfillMissingCrossMonthOrders(startDateStr, endDateStr)を
//   スクリプトエディタから引数付きで直接呼び出すこと。
//   （2026-10-01〜10-08の実際の事故分はbackfillKnownMissingOctoberOrders()という
//   引数なしラッパーで対応済みだったため、2026/10/31に整理のため削除）

function _updateImportRange(newId, year, month) {
  const monthStr = String(month).padStart(2, "0");
  const tabName  = `${String(year).slice(2)}${monthStr}`;

  SALES_FILE_IDS.forEach(fileId => {
    try {
      const ss    = SpreadsheetApp.openById(fileId);
      const sheet = ss.getSheetByName(tabName);
      if (!sheet) { console.log(`タブが見つかりません: ${tabName} / ${fileId}`); return; }

      const formulas    = sheet.getDataRange().getFormulas();
      let   updateCount = 0;

      for (let r = 0; r < formulas.length; r++) {
        for (let c = 0; c < formulas[r].length; c++) {
          const formula = formulas[r][c];
          if (formula && formula.toUpperCase().includes("IMPORTRANGE") && formula.includes(INVOICE_SS_ID)) {
            sheet.getRange(r + 1, c + 1).setFormula(formula.replace(INVOICE_SS_ID, newId));
            updateCount++;
            console.log(`IMPORTRANGE更新: 行${r+1} 列${c+1}`);
          }
        }
      }
      console.log(`${fileId} / ${tabName}: ${updateCount}件更新`);
    } catch(err) { console.error(`IMPORTRANGE更新エラー: ${fileId} / ${err.toString()}`); }
  });
}
// ★上記_updateImportRangeは2026/11/30時点でmonthlyInvoiceResetからの自動呼び出しを
//   やめている（理由は呼び出し元のコメント参照）。関数自体は手動復旧用に残してある。

// ★2026/11/30新規追加（項目68）: SALES_FILE_IDS（馬場_月別売上推移2026／
//   高円寺_月別売上推移）それぞれの「納品書合計」列の、レガシーテンプレート上の
//   固定位置。馬場はV列（22列目）、高円寺はW列（23列目）。どちらも1行目が見出しで、
//   2行目が1日目（2026/11/30に両ファイルの実セルを直接確認して特定）。
//   summaryColLetterは、SALES_SUMMARY_FILE_ID側の対応列（A＝馬場合計／B＝高円寺合計。
//   _pushSalesSummaryForArchiveCoreの書き込み先と対応）。
const SALES_TRACKING_PIN_CONFIG = [
  { fileId: SALES_FILE_IDS[0], label: "馬場",   targetCol: 22, summaryColLetter: "A", expectHeader: "納品書" }, // V列「納品書\n合計」
  { fileId: SALES_FILE_IDS[1], label: "高円寺", targetCol: 23, summaryColLetter: "B", expectHeader: "パン卸" }  // W列「パン卸」
];

// ★2026/11/30変更（項目68・ユーザーからの追加要望を受けて再設計）: 当初は確定済みの
//   babaValues・kouenjiValuesを「値」としてそのまま書き込む固定化方式（setValues）に
//   していたが、ユーザーから「古い（アーカイブ化された）納品書ファイル側の数量も
//   後から修正される可能性があるので、値の固定化ではなく参照のままにしておいてほしい」
//   との要望があり、方式を変更した。
//   新方式: SALES_FILE_IDSの対象セルに、項目57がすでに導入している「過去月は
//   SALES_SUMMARY_FILE_ID（固定ID・恒久的に認証済み）をIMPORTRANGEで参照する」という
//   ELSE側の数式と全く同じ形を、月次リセットのタイミングで即座に（TODAY()の日付が
//   変わるのを待たずに）直接書き込む。SALES_SUMMARY_FILE_IDは馬場・高円寺どちらの
//   ファイルでも項目57ですでに参照許可済みのIDのため、新規のIMPORTRANGE認証は
//   発生しない。かつ、これは静的な値ではなく生きた数式（IMPORTRANGE）なので、後から
//   アーカイブを手修正して_onSalesArchiveEdited経由でSALES_SUMMARY_FILE_IDが
//   更新されれば、ここも自動的に追従する（値の固定化ではこの追従が起きなかった）。
//   ★対象タブに何の数式が入っていたか（項目57の二分岐つき数式か、昔ながらの
//   単純なIMPORTRANGEか）に関わらず、アンカーセルの数式を上書きするだけで安全に
//   置き換えられるため、来月以降のタブがどちらの形で複製されていても同じように機能する。
function _pinSalesTrackingToSummaryFile(archiveId, year, month, babaValues, kouenjiValues) {
  const monthStr   = String(month).padStart(2, "0");
  const tabName    = `${String(year).slice(2)}${monthStr}`;
  const valuesList = [babaValues, kouenjiValues]; // SALES_TRACKING_PIN_CONFIGと同じ並び（馬場→高円寺）
  const anchorRow  = 2; // 1行目が見出し、2行目が1日目

  SALES_TRACKING_PIN_CONFIG.forEach((cfg, i) => {
    const values = valuesList[i];
    try {
      if (!values || values.length === 0) { console.log(`[${cfg.label}] 確定値が空のため、数式の切り替えをスキップしました。`); return; }

      const ss    = SpreadsheetApp.openById(cfg.fileId);
      const sheet = ss.getSheetByName(tabName);
      if (!sheet) { console.log(`[${cfg.label}] 「${tabName}」タブが見つからないため、数式の切り替えをスキップしました。`); return; }

      // ★2027/01/01追加: 2612タブから売上推移ファイルの列の並びが変わり、以前「納品書合計」だった
      //   列が「入金者」「入金日」になっていた。そのまま書くと見出しを壊す（実際には保護で
      //   エラーになり、_onSalesArchiveEditedが「失敗」になっていた）ため、1行目の見出しが
      //   想定と違うタブには書き込まない。新しい並びのタブは、卸の列がアーカイブの「一覧」を
      //   直接参照しているので、ここで数式を切り替えなくても正しく表示される。
      const header = String(sheet.getRange(1, cfg.targetCol).getDisplayValue() || "").replace(/\s/g, "");
      if (header.indexOf(cfg.expectHeader) === -1) {
        console.log(`[${cfg.label}] 「${tabName}」タブは列の並びが違うため、数式の切り替えをスキップしました（見出し: 「${header}」）。`);
        return;
      }

      const lastRow  = anchorRow + values.length - 1; // 例: 2行目開始・30日分なら31行目まで
      const formula  = `=IFERROR(IMPORTRANGE("${SALES_SUMMARY_FILE_ID}", "${tabName}!${cfg.summaryColLetter}3:${cfg.summaryColLetter}${2 + values.length}"), "#REF!")`;
      sheet.getRange(anchorRow, cfg.targetCol).setFormula(formula);
      console.log(`[${cfg.label}] 「${tabName}」タブの列${cfg.targetCol}を、SALES_SUMMARY_FILE_ID参照の数式（行${anchorRow}〜${lastRow}）へ切り替えました。`);
    } catch(err) {
      console.error(`[${cfg.label}] 売上推移ファイルへの数式切り替えエラー: ${err.toString()}`);
    }
  });
}

// ============================================================
// ★2026/10/31新規追加（項目51）: 日別売上集計ファイル（固定ID）への自動反映
//   SALES_SUMMARY_FILE_ID定数の説明コメント（ファイル冒頭）を参照。
// ============================================================

// ★セットアップ用・1回限りの手動実行専用関数。実行すると「FLAT日別売上集計」という
//   新しいスプレッドシートを作成し、納品書ファイルと同じ共有設定をコピーする
//   （馬場・高円寺それぞれの売上ファイルの持ち主・編集者が、新しいファイルも
//   問題なく見られるようにするため）。実行後、実行ログに表示される新しいファイルの
//   IDを、ファイル冒頭のSALES_SUMMARY_FILE_ID定数に貼り付けて保存・再デプロイして
//   ください。このファイル自体は、以後GASが自動的に月ごとのタブ（例:
//   "2610"）を追加して日別の売上合計を書き込んでいくための専用ファイルのため、
//   手動で内容を編集しないでください。
// ★2026/10/31整理: 固定ID集計ファイル「FLAT日別売上集計」を新規作成する初回セットアップ関数
//   setupSalesSummaryFile()は役目を終えたため削除（2026-10-31完了・SALES_SUMMARY_FILE_ID設定済み）。
//   万一そのファイル自体が失われて作り直しが必要になった場合は、以下の内容で同等のファイルを
//   手動作成し、新しいファイルIDをSALES_SUMMARY_FILE_ID定数に設定・保存・再デプロイすること:
//   新規スプレッドシートを作成→シート名を「使い方」に変更→A1セルに
//   「このファイルはGASが自動生成・自動更新する、馬場・高円寺の日別売上合計の集計専用ファイルです。
//   手動で内容を編集しないでください。月次リセット時に、月ごとのタブ（例: 2610）が自動的に
//   追加されます。各タブのA列=馬場合計、B列=高円寺合計（3行目が1日、以降1日ずつ）。」と入力→
//   納品書ファイル（INVOICE_SS_ID）と同じ共有設定を手動で設定。

// 指定した日付（YYYY-MM-DD）について、全店舗タブの「税込み」列の値を、店舗マスタの
// 配送店舗（deliveryBase）ごとに合算する。アーカイブ側の「一覧」タブには、31日ある月の
// 31日目の数式がそもそも用意されていない（項目51の調査で判明した、以前からのテンプレートの
// 作り込み漏れ。GAS側の管理外の手作業エリアのため、既存の「一覧」テンプレート自体には
// 触れず、ここで直接店舗タブから計算して埋め合わせる方式にした）。archiveSs（アーカイブ
// ファイル）から直接計算するため、31日目の数量が後から手修正された場合も、次に
// _pushSalesSummaryForArchiveが呼ばれたタイミングで最新の値が反映される。
function _computeDayTotalsByBase(archiveSs, masterData, dateStr) {
  const baseMap = {};
  for (let i = 1; i < masterData.length; i++) {
    const code = String(masterData[i][0]).trim();
    const base = String(masterData[i][1] || "baba").trim();
    if (code) baseMap[code] = base;
  }

  let babaTotal = 0, kouenjiTotal = 0;
  for (let i = 1; i < masterData.length; i++) {
    const shopCode = String(masterData[i][0]).trim();
    const shopName = String(masterData[i][2] || "").trim();
    if (!shopName) continue;
    try {
      const sheet = archiveSs.getSheetByName(shopName);
      if (!sheet) continue;
      const layout = _analyzeInvoiceSheet(sheet);
      if (!layout) continue;
      // ★2027/01/01修正: 1〜30日目は「一覧」タブの税込みの金額なのに、31日目だけ税抜の「合計」列を
      //   足していた（2026/12/31の高円寺: 18,565円のところ17,190円）。税込みの列にそろえる。
      const amountCol = layout.taxCol !== -1 ? layout.taxCol : layout.totalCol;
      if (amountCol === -1) continue;
      const row = _findInvoiceDateRow(sheet, layout, dateStr);
      if (row === -1) continue;
      const val = Number(sheet.getRange(row, amountCol + 1).getValue()) || 0;
      const base = baseMap[shopCode] || "baba";
      if (base === "kouenji") kouenjiTotal += val; else babaTotal += val;
    } catch(err) {
      console.error(`日別集計（31日目フォールバック計算）エラー（この店舗のみスキップ）: ${shopName} / ${err.toString()}`);
    }
  }
  return { baba: babaTotal, kouenji: kouenjiTotal };
}

// アーカイブファイル（archiveId、例: 「納品書2610」）の「一覧」タブA列・AH列
// （馬場・高円寺それぞれの日別合計）を読み取り、SALES_SUMMARY_FILE_IDの該当月タブへ
// 書き込む。月次リセット直後（初回）と、アーカイブ編集時のトリガー（_onSalesArchiveEdited、
// 後から過去分をロス等で手修正した場合）の両方から呼ばれる共通処理。
//   ★「一覧」A3:A32・AH3:AH32は固定30行のレガシーテンプレートで、実際の月の日数が
//   30日より短い月（2月等）でも常に30行分の数式が存在するため、日数を超えた分を
//   そのまま読むと来月分の数値が紛れ込む（項目51調査で判明、今回新たに作る本処理では
//   その危険を避けるため、必ずその月の実際の日数ぶんだけに読み取り範囲を絞り込む）。
//   31日ある月は、「一覧」側に31日目の数式がそもそも存在しないため、_computeDayTotalsByBase
//   で店舗タブから直接計算して埋める。
// ★2026/10/31追記（fork検証で発見・修正）: この関数はmonthlyInvoiceReset()内からも
//   呼ばれるが、monthlyInvoiceReset()自身が処理全体を1本のLockService排他ロックで
//   保護している（2026/10/14修正・上記コメント参照）。Apps ScriptのLockServiceは
//   「再入可能」ではない単純な排他ロックのため、もしこの関数内でも独自に
//   tryLock()/releaseLock()してしまうと、releaseLock()した瞬間に外側の
//   monthlyInvoiceReset()用ロックまで一緒に解放されてしまい、月次リセットの
//   残り処理（商品名・単価更新や行の表示切替等）が無防備な状態で走ってしまう
//   （10/14に修理したはずの複数実行競合バグが再発する）。
//   そのため、ロック取得そのものは呼び出し側の責任とし、この関数は「すでに
//   ロックを取っている前提」の中身（_pushSalesSummaryForArchiveCore）と、
//   「自分でロックを取ってから中身を呼ぶ」独立入口（この関数自体）に分離した。
//   monthlyInvoiceReset()からは中身（Core）を直接呼び、すでに別経路から
//   呼ばれる_onSalesArchiveEdited・backfillOctoberSalesSummary_20261031からは
//   この関数（_pushSalesSummaryForArchive）を呼ぶことで、どちらの経路でも
//   二重ロック・ロック抜け漏れのどちらも起きないようにしている。
function _pushSalesSummaryForArchive(archiveId, year, month) {
  if (!SALES_SUMMARY_FILE_ID) { console.log("SALES_SUMMARY_FILE_ID未設定のため、日別売上集計ファイルへの反映をスキップしました。"); return; }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { console.log("ロック取得に失敗したため、日別売上集計の反映をスキップしました（別の実行が処理中の可能性があります）。"); return; }

  try {
    _pushSalesSummaryForArchiveCore(archiveId, year, month);
  } finally {
    lock.releaseLock();
  }
}

// _pushSalesSummaryForArchiveの実処理本体。呼び出し側がすでにLockServiceの
// ロックを取得済みであることを前提とする（monthlyInvoiceReset()から直接呼ぶ用）。
// 単独で呼ばないこと（ロック保護なしで実行されてしまう）。
function _pushSalesSummaryForArchiveCore(archiveId, year, month) {
  if (!SALES_SUMMARY_FILE_ID) { console.log("SALES_SUMMARY_FILE_ID未設定のため、日別売上集計ファイルへの反映をスキップしました。"); return; }

  try {
    const archiveSs    = SpreadsheetApp.openById(archiveId);
    const ichiranSheet = archiveSs.getSheetByName("一覧");
    if (!ichiranSheet) { console.error("「一覧」シートが見つかりません: " + archiveId); return; }

    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const legacyRowCount  = Math.min(30, lastDayOfMonth); // 「一覧」側の固定30行テンプレートと、実際の月の日数の小さいほう

    const babaValues    = ichiranSheet.getRange(3, 1,  legacyRowCount, 1).getValues().map(r => Number(r[0]) || 0);  // A3以降
    const kouenjiValues = ichiranSheet.getRange(3, 34, legacyRowCount, 1).getValues().map(r => Number(r[0]) || 0);  // AH3以降（AH=34列目）

    if (lastDayOfMonth === 31) {
      const mainSs      = SpreadsheetApp.openById(MAIN_SS_ID);
      const masterSheet = mainSs.getSheetByName("店舗マスタ");
      if (masterSheet) {
        const masterData = masterSheet.getDataRange().getValues();
        const dateStr31  = `${year}-${String(month).padStart(2, "0")}-31`;
        const totals31   = _computeDayTotalsByBase(archiveSs, masterData, dateStr31);
        babaValues.push(totals31.baba);
        kouenjiValues.push(totals31.kouenji);
        console.log(`31日目（「一覧」に数式が存在しない日）は店舗タブから直接計算しました: 馬場=${totals31.baba} / 高円寺=${totals31.kouenji}`);
      } else {
        console.error("店舗マスタが見つからないため、31日目の集計をスキップしました。");
      }
    }

    const summarySs = SpreadsheetApp.openById(SALES_SUMMARY_FILE_ID);
    const tabName   = `${String(year).slice(2)}${String(month).padStart(2, "0")}`;
    let   sheet     = summarySs.getSheetByName(tabName);
    if (!sheet) {
      sheet = summarySs.insertSheet(tabName);
      sheet.getRange(1, 1, 1, 2).setValues([["馬場合計", "高円寺合計"]]);
    }

    const rowCount  = babaValues.length; // その月の実際の日数ぶんだけ（来月分が紛れ込まない）
    const combined  = babaValues.map((v, i) => [v, kouenjiValues[i]]);
    sheet.getRange(3, 1, rowCount, 2).setValues(combined);

    console.log(`日別売上集計ファイルへ反映しました: ${tabName}タブ / ${rowCount}日分（馬場・高円寺）`);

    // ★2026/11/30新規追加（項目68）: SALES_SUMMARY_FILE_ID（固定ID・最重要）への反映に
    //   加えて、馬場・高円寺それぞれの「月別売上推移」ファイルの該当列も、項目57の
    //   ELSE側と同じSALES_SUMMARY_FILE_ID参照の数式へ即座に切り替える。
    //   _updateImportRangeによる数式書き換え（新しいアーカイブIDへのIMPORTRANGE
    //   参照変更）が引き起こしていた月末の#REF!問題を解消しつつ、値の固定化ではなく
    //   生きた数式のままにすることで、後からアーカイブを手修正した場合もここへ
    //   自動的に反映され続ける（値の固定化は行わない。ユーザーからの明示的な要望）。
    //   より重要な上記のSALES_SUMMARY_FILE_IDへの反映が失敗しても影響しないよう、
    //   独立したtry/catchで実行する。
    try { _pinSalesTrackingToSummaryFile(archiveId, year, month, babaValues, kouenjiValues); }
    catch(err) { console.error("売上推移ファイルへの数式切り替えエラー（呼び出し元）: " + err.toString()); }
  } catch(err) {
    console.error("日別売上集計の反映エラー: " + err.toString());
  }
}

// アーカイブファイル（archiveId）に対して、編集されたら自動的に_pushSalesSummaryForArchiveを
// 再実行するインストール型トリガーを設置する。月次リセット時（新しいアーカイブ作成直後）に
// 呼ばれる。同じファイルに重複して設置しないよう、既存トリガーの有無を確認してから設置する。
function _installSalesArchiveTrigger(archiveId) {
  if (!SALES_SUMMARY_FILE_ID) return;
  try {
    const already = ScriptApp.getProjectTriggers().some(t =>
      t.getHandlerFunction() === SALES_SUMMARY_TRIGGER_HANDLER &&
      t.getTriggerSourceId && t.getTriggerSourceId() === archiveId
    );
    if (already) { console.log("日別売上集計の自動反映トリガーは既に設置済みです: " + archiveId); return; }

    ScriptApp.newTrigger(SALES_SUMMARY_TRIGGER_HANDLER).forSpreadsheet(archiveId).onEdit().create();
    console.log("日別売上集計の自動反映トリガーを設置しました: " + archiveId);
  } catch(err) { console.error("日別売上集計トリガー設置エラー: " + archiveId + " / " + err.toString()); }
}

// SALES_SUMMARY_TRIGGER_HANDLER宛てのトリガーのうち、SALES_SUMMARY_TRIGGER_RETENTION_MONTHS
// か月より古いアーカイブに設置されたものを自動的に削除する（トリガー数が際限なく増え続ける
// のを防ぐため）。月次リセット時に毎回呼ばれる。ファイル名が「納品書YYMM」パターンに
// 一致しない場合は、誤って無関係なトリガーを消さないよう安全側で何もしない。
function _pruneOldSalesArchiveTriggers(currentYear, currentMonth) {
  try {
    const triggers           = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === SALES_SUMMARY_TRIGGER_HANDLER);
    const currentTotalMonths = currentYear * 12 + currentMonth;
    let   removedCount       = 0;

    triggers.forEach(t => {
      try {
        const sourceId = t.getTriggerSourceId ? t.getTriggerSourceId() : null;
        if (!sourceId) return; // 対象ファイルが特定できないものは安全側で触らない

        const file  = DriveApp.getFileById(sourceId);
        const match = file.getName().match(/^納品書(\d{2})(\d{2})$/);
        if (!match) return; // 命名パターンが違う場合も安全側で触らない

        const y = 2000 + parseInt(match[1], 10);
        const m = parseInt(match[2], 10);
        const totalMonths = y * 12 + m;

        if (currentTotalMonths - totalMonths > SALES_SUMMARY_TRIGGER_RETENTION_MONTHS) {
          ScriptApp.deleteTrigger(t);
          removedCount++;
          console.log(`古いアーカイブの自動反映トリガーを削除しました: ${file.getName()}`);
        }
      } catch(err) { console.error("日別売上集計トリガー整理エラー（個別・スキップ）: " + err.toString()); }
    });

    if (removedCount > 0) console.log(`日別売上集計トリガーの整理完了: ${removedCount}件削除`);
  } catch(err) { console.error("日別売上集計トリガー整理エラー: " + err.toString()); }
}

// アーカイブファイル側に設置したインストール型onEditトリガーのハンドラ本体。
// アーカイブファイル名（例:「納品書2610」）から年月を読み取り、_pushSalesSummaryForArchiveを
// 再実行する。これにより、ロス等で過去分の数量を手修正した際も、保存した瞬間に
// 日別売上集計ファイルへ自動的に反映される（ユーザー側の追加操作は一切不要）。
function _onSalesArchiveEdited(e) {
  try {
    if (!e || !e.source) { console.log("_onSalesArchiveEdited: イベント情報が取得できませんでした。"); return; }
    const name  = e.source.getName();
    const match = name.match(/^納品書(\d{2})(\d{2})$/);
    if (!match) { console.log("_onSalesArchiveEdited: ファイル名から年月を特定できませんでした: " + name); return; }

    const year  = 2000 + parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    _pushSalesSummaryForArchive(e.source.getId(), year, month);
  } catch(err) { console.error("_onSalesArchiveEdited エラー: " + err.toString()); }
}

// ★2026/10/31整理: 10月分アーカイブの初回バックフィル専用だったbackfillOctoberSalesSummary_20261031()は
//   実行完了・用済みのため削除（2026-10-31）。同様の「特定アーカイブを後から手動反映したい」
//   ケースは、下のmanualRepushSalesSummaryForOldArchive()が汎用的に対応する。

// ★2026/10/31追加（項目51追記）: SALES_SUMMARY_TRIGGER_RETENTION_MONTHS（現在2か月）より
//   古いアーカイブは、月次リセットのたびに自動反映トリガーが削除されている。そのため、
//   例えば3か月前のアーカイブを後から手修正しても、「FLAT日別売上集計」へは自動的には
//   反映されない。この関数は、そういったケースで手動から反映をやり直すための汎用関数。
//   使い方: 下のARCHIVE_NAME定数を、対象のアーカイブファイル名（例:「納品書2608」）に
//   書き換えてから、この関数を実行してください。反映に加えて、念のため自動反映トリガーも
//   再設置します（ただし再設置したトリガーも、次の月次リセット時点で改めて保持期間判定が
//   行われるため、対象が十分古い場合はまた削除される。あくまで「今すぐの反映」と「直後の
//   追加修正」をカバーするためのもので、古いアーカイブを恒久的に自動反映させ続ける仕組み
//   ではない）。
function manualRepushSalesSummaryForOldArchive() {
  const ARCHIVE_NAME = "納品書2611"; // ★2026/11/30: 項目68対応直後の11月分の再反映用に変更済み。他の月を対象にしたい場合はここを書き換えてから実行してください

  if (!SALES_SUMMARY_FILE_ID) { console.log("SALES_SUMMARY_FILE_ID未設定のため中止しました。ファイル冒頭のSALES_SUMMARY_FILE_ID定数を確認してください。"); return; }

  const match = ARCHIVE_NAME.match(/^納品書(\d{2})(\d{2})$/);
  if (!match) { console.error("アーカイブ名の形式が正しくありません（例: 納品書2608）: " + ARCHIVE_NAME); return; }
  const year  = 2000 + parseInt(match[1], 10);
  const month = parseInt(match[2], 10);

  const files = DriveApp.getFilesByName(ARCHIVE_NAME);
  if (!files.hasNext()) { console.error("アーカイブファイルが見つかりませんでした: " + ARCHIVE_NAME); return; }
  const archiveId = files.next().getId();
  if (files.hasNext()) { console.error("同名のファイルが複数見つかりました。手動でファイルIDを確認し、_pushSalesSummaryForArchive(archiveId, year, month)を直接呼び出してください: " + ARCHIVE_NAME); return; }

  _pushSalesSummaryForArchive(archiveId, year, month);
  try { _installSalesArchiveTrigger(archiveId); }
  catch(err) { console.error("トリガー再設置エラー: " + err.toString()); }

  console.log(`「${ARCHIVE_NAME}」（${year}年${month}月分）の内容を日別売上集計ファイルへ再反映しました。`);
}

// ★2026/10/31整理: 「FLAT日別売上集計」ファイルの「使い方」シートへ、manualRepushSalesSummaryForOldArchive()の
//   使いどころを追記する一回限りの関数addOldArchiveCorrectionNoteToSalesSummary_20261031()は
//   実行・追記完了・用済みのため削除（2026-10-31）。追記した備忘録自体は「FLAT日別売上集計」
//   ファイルの「使い方」シート3行目に残っている。

// ================================================================
// ★2026/10/31新規追加（項目52）: 馬場・高円寺の「月別売上推移」ファイル（SALES_FILE_IDS）で、
//   毎月25日に「来月分」のタブを前もって自動的に複製・作成し、日々の入力データだけを
//   空にする機能（目標金額等を月が始まる前に入力できるよう、当初の「月初（1日）作成」
//   から変更済み）。
//   発注システム本体（納品書・発注）とは直接関係ないが、ユーザー要望によりこのGAS
//   プロジェクト内に実装（SALES_FILE_IDSへの書き込みは_updateImportRange()で既に実績あり）。
//
//   調査でわかったこと（2026-10-31、両ファイルの「2610」タブを直接確認）:
//   - 日付（A列）・曜日（B列）は、タブ自身の名前から`CELL("sheet",A1)`で自動計算する
//     既存の仕組みがあるため、タブを複製してタブ名を変えるだけで自動的に正しくなる。
//     このコードからA1等を書き換える必要はない。
//   - ほとんどの列は「その日の実績を手入力する生データ列」（店売り・客数・PayPay等）と
//     「他の列から自動計算される数式列」（総売上・客単価・累計等）に分かれており、
//     数式列は複製すればそのまま正しく再計算されるので触ってはいけない。
//   - 一部の列は「生データだが、月次の目標値（店売り目標・パン目標等）」であり、これは
//     ユーザー判断で「前月の値をそのまま引き継ぐ」（空にしない）運用とすることが決定済み。
//   - 馬場AL列「前年総売上」・高円寺D36「昨年実績」は、前年同月タブを決め打ちで手入力する
//     作りになっており、馬場側は既にズレて誤った値を参照していた。この機会に自動計算式へ
//     修正する（1回限りの修正関数fixSalesTrackingPriorYearFormulas_20261031で対応。
//     以後は自動反映されるため、このコード側で毎月何かする必要はない）。
//   - 馬場AA列「目標差異」は、月後半の3日分だけ参照行がズレた壊れた数式が入った作りかけの
//     状態だったため、1回限りの修正関数fixBabaTargetVarianceColumn_20261031で全日程
//     正しい式に修正する（以後は複製のたびに正しい式がそのまま複製されるため対応不要）。
// ================================================================

// 自動作成の対象ファイルと設定。preserveCols（列番号）は「生データ列だが、新しい月を
// 作る際にクリアせず前月の値を引き継ぐ列」。列番号の算出: A=1,B=2,...Z=26,AA=27,AB=28...
const SALES_TAB_AUTOCREATE_CONFIG = [
  {
    fileId: SALES_FILE_IDS[0], // 馬場_月別売上推移2026
    label: "馬場",
    lastCol: 39, // A〜AM（AM=前年店売り。AL前年総売上のスピルの受け皿のため、生データ判定の対象から除外する必要がある）
    preserveCols: [8, 13, 38, 39] // H店売り目標・Mサンド目標・AL前年総売上（数式）・AMそのスピル受け皿
  },
  {
    fileId: SALES_FILE_IDS[1], // 高円寺_月別売上推移
    label: "高円寺",
    lastCol: 45, // A〜AR（メニュー別集計列まで）
    preserveCols: [3] // C目標（日別の目標値。前月の値を引き継ぐ運用）
  },
  {
    fileId: MEGURO_GENKA_FILE_ID, // 目黒_原価（項目56）
    label: "目黒原価",
    lastCol: 22, // A〜V
    preserveCols: [13] // M列＝ARRAYFORMULAのスピル受け皿（アンカーは1行目のため、2〜32行目の
                        // 数式スキャン範囲だけでは検出できず、明示的に保護する必要がある）
  }
];

// 指定シートの2〜32行目（日次データ行）について、preserveColsを除く各列を調べ、
// その列の2〜32行目のどこにも数式が1つも無い（＝純粋な手入力の生データ列である）場合に
// 限って内容をクリアする。数式が1つでも見つかった列（複製元から正しくコピーされた
// 数式が入っている）には一切触れない。これにより、列の意味をハードコードで網羅的に
// 列挙する必要がなく、ファイル構造が多少変わっても比較的安全に追従できる。
function _clearSalesTrackingNewMonthDataRows(sheet, lastCol, preserveCols) {
  const startRow = 2, numRows = 31; // 2〜32行目（31日分の固定テンプレート、他のファイルと同じ考え方）
  for (let col = 1; col <= lastCol; col++) {
    if (preserveCols.indexOf(col) !== -1) continue;
    const range    = sheet.getRange(startRow, col, numRows, 1);
    const formulas = range.getFormulas();
    const hasFormula = formulas.some(r => r[0] !== "");
    if (hasFormula) continue; // 数式列は複製時に自動で正しく再計算されるため触らない
    range.clearContent();
  }
}

// ★2026/10/31変更: 当初は「月初（1日）に今月分のタブを作る」設計だったが、月が
//   始まってからでは目標金額等の入力が間に合わないとのユーザー指摘を受け、「毎月25日に
//   “来月分”のタブを前もって作っておく」方式に変更した。テンプレート元は「今月
//   （＝25日時点でまだ進行中の月）」のタブになる（来月分がまだ存在しないのは当然のため、
//   一つ前の確定済み月ではなく、今まさに使っている今月のタブを複製するのが正しい）。
//   実行ずみ（対象タブが既に存在する）の場合は何もしないため、ユーザーが先に手動で
//   タブを作成済みでも安全（上書き・重複作成はしない）。
function createNewMonthSalesTabs() {
  const now      = new Date();
  const curYear  = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "yyyy"), 10);
  const curMonth = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "MM"), 10); // 1-indexed（今月）
  const templateTabName = String(curYear).slice(2) + String(curMonth).padStart(2, "0"); // 今月＝複製元

  // 来月の1日（JSのDateは0-indexed月なので、1-indexedの今月の値をそのまま渡すと来月になる。
  // 12月→翌年1月のロールオーバーもDateコンストラクタが自動で正しく処理する）
  const targetDate    = new Date(curYear, curMonth, 1);
  const targetTabName = String(targetDate.getFullYear()).slice(2) + String(targetDate.getMonth() + 1).padStart(2, "0");

  SALES_TAB_AUTOCREATE_CONFIG.forEach(cfg => {
    try {
      const ss = SpreadsheetApp.openById(cfg.fileId);

      if (ss.getSheetByName(targetTabName)) {
        console.log(`[${cfg.label}] 「${targetTabName}」タブは既に存在するため、新規作成をスキップしました。`);
        return;
      }

      const templateSheet = ss.getSheetByName(templateTabName);
      if (!templateSheet) {
        console.error(`[${cfg.label}] テンプレートとなる今月タブ「${templateTabName}」が見つからないため、「${targetTabName}」タブを作成できませんでした。`);
        return;
      }

      const newSheet = templateSheet.copyTo(ss);
      newSheet.setName(targetTabName);
      ss.setActiveSheet(newSheet);
      ss.moveActiveSheet(1); // 他のタブと同じ並び順（新しい月が一番左）に合わせる

      _clearSalesTrackingNewMonthDataRows(newSheet, cfg.lastCol, cfg.preserveCols);

      console.log(`[${cfg.label}] 「${templateTabName}」から「${targetTabName}」タブを複製・作成し、日次データ列をクリアしました。`);
    } catch(err) {
      console.error(`[${cfg.label}] 新しい月のタブ作成エラー: ${err.toString()}`);
    }
  });
}

function setupCreateNewMonthSalesTabsTrigger() {
  removeCreateNewMonthSalesTabsTrigger();
  ScriptApp.newTrigger("createNewMonthSalesTabs")
    .timeBased()
    .onMonthDay(25)
    .atHour(0)
    .nearMinute(20)
    .create();
  console.log("毎月25日0:20ごろに実行される「月別売上推移タブ自動作成（来月分を前もって作成）」トリガーを設定しました。");
}

function removeCreateNewMonthSalesTabsTrigger() {
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "createNewMonthSalesTabs");
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  if (triggers.length > 0) console.log(`既存の「月別売上推移タブ自動作成」トリガーを${triggers.length}件削除しました。`);
}

// ★2026/11/01新規追加（項目56）: 「目黒_原価」ファイルのL列（馬場FLAT→目黒FLATへの
//   自社卸コスト。ライブ納品書ファイルの「一覧」W列をIMPORTRANGEで参照する月非依存の
//   ARRAYFORMULA）とM列（高円寺→目黒。別ファイルを月ごとに自己ピン留めしたIMPORTRANGE）
//   は、月が終わってもそのままにしておくと、L列は翌月以降もライブの最新データへ
//   ジワジワ追従してしまい（＝過去の数値が静かに今月の数値に化ける）、月次リセット
//   （monthlyInvoiceReset）のタイミングでこの関数を呼び、終了した月のタブについて
//   両列を「現在の計算結果の値」として固定化する。
//   ・L列: 固定化済みで今後更新されないアーカイブ（archiveId）の「一覧」シートW列
//     （＝その月の最終スナップショット）から値を読み取って書き込む。目黒_原価自身の
//     現在のL列は、呼び出し時点で既にライブ側の次月データへドリフトしている可能性が
//     あるため、ソースには使わない。
//   ・M列: 自己ピン留め済みの数式のため値そのものは正しいが、将来的に数式の参照先
//     ファイル側の変更に引き込まれないよう、念のため同様に値として固定化する。
function _freezeMeguroGenkaWholesaleColumns(archiveId, year, month) {
  try {
    const genkaSs    = SpreadsheetApp.openById(MEGURO_GENKA_FILE_ID);
    const tabName    = `${String(year).slice(2)}${String(month).padStart(2, "0")}`;
    const genkaSheet = genkaSs.getSheetByName(tabName);
    if (!genkaSheet) {
      console.error(`[目黒原価] 固定化対象タブ「${tabName}」が見つからないため、L・M列の固定化をスキップしました。`);
      return;
    }

    // L列: アーカイブ（archiveId）の「一覧」シートW列から、その月の実日数ぶんだけ
    // 値として読み取り、目黒_原価のL列へ静的値として書き込む。
    try {
      const archiveSs    = SpreadsheetApp.openById(archiveId);
      const ichiranSheet = archiveSs.getSheetByName("一覧");
      if (!ichiranSheet) {
        console.error(`[目黒原価] アーカイブに「一覧」シートが見つからないため、L列の固定化をスキップしました: ${archiveId}`);
      } else {
        const lastDayOfMonth = new Date(year, month, 0).getDate();
        const rowCount       = Math.min(31, lastDayOfMonth); // 「一覧」側は最大31行（3〜33行目）、月の実日数が31未満ならそれに合わせる
        const lValues        = ichiranSheet.getRange(3, 23, rowCount, 1).getValues(); // W3以降＝値として取得（数式ではなく計算結果を固定）
        genkaSheet.getRange(2, 12, rowCount, 1).setValues(lValues); // L2以降へ静的値として書き込み
        console.log(`[目黒原価] 「${tabName}」タブのL列（馬場→目黒卸合計）を固定化しました: ${rowCount}日分`);
      }
    } catch(err) {
      console.error(`[目黒原価] L列固定化エラー: ${err.toString()}`);
    }

    // M列: 自分自身（目黒_原価）の現在値をそのまま読み取り、同じ範囲へ値として書き戻す
    // （M1がARRAYFORMULAのアンカー、M2〜M32がスピルの受け皿。先に全体を値として読み取って
    // から書き込むため、アンカーを先に消してしまってスピルが崩れる、といった問題は起きない）。
    try {
      const mRange  = genkaSheet.getRange(1, 13, 32, 1); // M1〜M32
      const mValues = mRange.getValues();
      mRange.setValues(mValues);
      console.log(`[目黒原価] 「${tabName}」タブのM列（高円寺→目黒卸合計）を固定化しました。`);
    } catch(err) {
      console.error(`[目黒原価] M列固定化エラー: ${err.toString()}`);
    }
  } catch(err) {
    console.error(`[目黒原価] L・M列固定化処理全体のエラー: ${err.toString()}`);
  }
}

// ★2026/11/01追加（項目56・1回限りの手動実行専用）: 「目黒_原価」の進行中タブ「2611」の
//   M1（高円寺→目黒の自社卸コスト。別ファイルをIMPORTRANGEで参照）は、タブ名「2611」を
//   数式の中に文字列としてハードコードしていた。この書き方のままでは、毎月25日の
//   タブ自動作成（createNewMonthSalesTabs。今回新たに目黒_原価にも対象追加）で
//   「2611」を複製して「2612」タブを作っても、複製後もM1の数式は文字列のまま
//   「2611!Y41:Y72」を参照し続けてしまい、翌月のM列が永遠に11月分を指し続ける不具合に
//   なる。CELL("sheet",A1)（＝自分が置かれているタブ自身の名前を返す）を使った
//   自己調整型の数式に変更し、複製後は自動的に複製先タブの名前（例: 2612!Y41:Y72）を
//   参照するようにする。数式全体を完全一致で比較すると、実際のセルの数式テキストの
//   細かな空白・引用符の書式が事前の調査記録と1文字でも違うだけで「想定と異なる」と
//   判定され、安全策のつもりが毎回誤って中断してしまう恐れがある。そのため、数式全体
//   ではなく、問題の核心である「2611!Y41:Y72」という部分文字列だけを置換対象とする
//   （この部分文字列が含まれていれば、IFERRORの書き方や空白の違いに関係なく確実に
//   検出・修正できる）。既にCELL("sheet",...を含む場合は修正済みとみなし何もしない。
function fixMeguroGenkaCurrentMonthMFormula_20261101() {
  const OLD_SNIPPET = '"2611!Y41:Y72"';
  const NEW_SNIPPET = 'CELL("sheet",A1)&"!Y41:Y72"';

  try {
    const genkaSs = SpreadsheetApp.openById(MEGURO_GENKA_FILE_ID);
    const sheet   = genkaSs.getSheetByName("2611");
    if (!sheet) { console.error("「2611」タブが見つかりません（目黒_原価）。"); return; }

    const m1Cell   = sheet.getRange("M1");
    const currentF = m1Cell.getFormula();

    if (currentF.indexOf('CELL("sheet"') !== -1) {
      console.log(`「2611」タブM1は既に自己調整型の数式になっているため、何もしませんでした。現在の数式: [${currentF}]`);
      return;
    }

    if (currentF.indexOf(OLD_SNIPPET) === -1) {
      console.error(`M1の現在の数式に想定の部分文字列（${OLD_SNIPPET}）が見つからないため、何もせず中断しました。現在の数式: [${currentF}]`);
      return;
    }

    const newF = currentF.split(OLD_SNIPPET).join(NEW_SNIPPET);
    m1Cell.setFormula(newF);
    console.log(`「2611」タブM1を自己調整型の数式に変更しました。変更前: [${currentF}] / 変更後: [${newF}]`);
  } catch(err) {
    console.error("fixMeguroGenkaCurrentMonthMFormula_20261101エラー: " + err.toString());
  }
}

// ★2026/12/01追加（項目68追記・1回限りの手動実行専用）: 項目68の調査中に発見した、
//   高円寺ファイルの「2612」（進行中の今月）タブW2（パン卸）が、ライブの納品書
//   ファイルではなく2か月前の古いアーカイブ「納品書2609」（9月分）を参照したままに
//   なっていた不具合を修正する。9月分は確定済みでどの行にも数字が入っているため、
//   一見エラーに見えないが、実際には「12/1〜12/24」等の行に「9月1日〜9月24日」の
//   売上が日付だけずれて表示されてしまっていた（ユーザーが実際にスプレッドシートの
//   画面で気づいて報告）。馬場側の同じセル（V2）はすでに正しくライブの納品書
//   ファイル（INVOICE_SS_ID。ファイル名は毎月変わるがIDは不変＝再認証不要）を
//   参照できているため、同じ形に合わせる。INVOICE_SS_IDへの参照権限は、項目57の
//   セットアップ（2026-11-01、馬場・高円寺どちらのファイルでも「アクセスを許可」を
//   クリック済み）の時点で高円寺ファイル側でもすでに許可済みのため、新規の
//   IMPORTRANGE認証は発生しない。
//   ★安全策: 書き換え前に、現在のW2の数式が想定している古いアーカイブID
//   （1DccJpI0GwSxhu9spCwAMxNjn4rPiK2VZbNn8ZWaoeUk＝「納品書2609」）を含んでいるか
//   確認し、含んでいない場合（すでに誰かが修正済み、またはセルの内容が想定と
//   異なる場合）は何もせず中断する。
function fixKouenjiSalesTrackingCurrentMonthLiveFormula_20261201() {
  const TARGET_TAB    = "2612";
  const STALE_ID_SNIPPET = "1DccJpI0GwSxhu9spCwAMxNjn4rPiK2VZbNn8ZWaoeUk"; // 「納品書2609」（9月分アーカイブ）

  try {
    const ss    = SpreadsheetApp.openById(SALES_FILE_IDS[1]); // 高円寺_月別売上推移
    const sheet = ss.getSheetByName(TARGET_TAB);
    if (!sheet) { console.error(`「${TARGET_TAB}」タブが見つかりません（高円寺）。`); return; }

    const w2Cell   = sheet.getRange(2, 23); // W2（パン卸）
    const currentF = w2Cell.getFormula();

    if (currentF.indexOf(STALE_ID_SNIPPET) === -1) {
      console.error(`W2の現在の数式に想定の古いアーカイブID（${STALE_ID_SNIPPET}）が含まれていないため、何もせず中断しました。現在の数式: [${currentF}]`);
      _safeAlert("想定と異なる数式が入っていたため、安全のため何もせず中断しました。実行ログを確認し、必要であれば手動で確認してください。");
      return;
    }

    const newFormula = `=IFERROR(IMPORTRANGE("${INVOICE_SS_ID}", "一覧!AH3:AH33"), "#REF!")`;
    w2Cell.setFormula(newFormula);

    console.log(`「${TARGET_TAB}」タブW2を、ライブの納品書ファイル参照の数式へ修正しました。変更前: [${currentF}] / 変更後: [${newFormula}]`);
    _safeAlert(`高円寺「${TARGET_TAB}」タブのW2（パン卸）を、ライブの納品書ファイルを参照する数式へ修正しました。\n\n反映・再計算まで数秒かかることがあります。セルを開いて、今月の実際の売上に近い金額に変わっているか確認してください。`);
  } catch(err) {
    console.error("fixKouenjiSalesTrackingCurrentMonthLiveFormula_20261201エラー: " + err.toString());
    _safeAlert("エラーが発生しました: " + err.toString());
  }
}

// ★2026/12/04追加: 列番号(1始まり)をA1記法の列文字へ変換する汎用ヘルパー
//   （例: 1→A, 26→Z, 27→AA, 49→AW, 50→AX）。下記の汎用店舗追加関数で使用。
function _colNumToLetter(n) {
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// ★2026/12/04新設（汎用版・新規店舗登録手順④の自動化）: 当初は「s」専用の
//   1回限り関数として実装したが、ユーザーより「今後も新規店舗追加のたびに使えるように
//   汎用化してほしい」との依頼を受け、店舗タブ名を渡すだけで動く汎用関数に作り直した。
//
//   背景: 新規卸先「s」（旧名称SACAI）について、新規店舗登録手順④「一覧タブの
//   ヘッダー行に新店舗名を追加」が未実施のまま残っていたことが発覚（店舗マスタ・
//   個別単価マスタ・納品書ファイル内の「s」タブ自体はすでに正しく揃っていた）。
//
//   できること・やり方:
//   ①店舗タブ自身の構造を`_analyzeInvoiceSheet`で自動解析し、「合計」列の位置と
//     1日目の行番号を自動検出する（店舗ごとに商品数が違うため、合計列はF・G・H・I・J等、
//     タブによって位置が異なる。これを人力で特定していた部分を自動化した）。
//   ②「一覧」タブの1行目を見て「高円寺」の文字を含むセル＝高円寺ブロックの合計列
//     （現状AH列）を自動検出し、そこから右へヘッダー行（2行目）が空になるまで走査して
//     ブロックの現在の最終列を自動検出する（現状AW＝MASIA）。
//   ③その右隣（現状AX）に新しい列を追加する。既存列の間に挿入すると他の数式が参照
//     している列がすべてズレて壊れるため、必ず末尾に追加する方式（これは汎用化後も
//     変えていない）。2行目はヘッダー（`='<タブ名>'!B2`という、タブ自身のB2セルを
//     参照する数式。固定の文字列ではないため、タブ側で店舗名を変えても自動的に追従する）、
//     1行目は月合計、3行目以降は日別の値を、隣の既存店舗列（現状AW）の数式パターンを
//     読み取って同じ行範囲・同じ「一覧の行＋オフセット＝店舗タブの行」の関係で複製する。
//   ④高円寺ブロックの合計列（AH列。霞が関＝AQ列だけ除外する`-AQ行`という既存の特殊な
//     形も含む）の集計範囲を、既存の数式パターンを機械的に読み取って「新しい列を含む
//     範囲」に書き換える（なぜ霞が関が除外されているか等、既存の計算ロジックの意味は
//     解釈せず、既にある数式の末尾列だけを置き換えるという安全なやり方にしている）。
//
//   ★現時点では「高円寺」ブロックへの追加のみ対応。「馬場」ブロックは高円寺ブロックの
//   手前（左）にあり、馬場側に列を増やすには高円寺ブロック全体を右にずらす必要がある。
//   その場合、売上推移ファイルへの自動反映（項目57・68）が「一覧!AH3:AH33」等、
//   GASコード側に列文字を直接文字列で埋め込んで参照しているため、列がズレると
//   静かに参照がズレて壊れる恐れがあり、今回の安全な自動検出の仕組みだけでは
//   対応しきれない。馬場ブロックへの追加を自動化したい場合は、別途そのリスクを
//   踏まえた専用の対応を検討する。
function addShopToIchiranKouenjiBlock(shopTabName) {
  try {
    const ss    = SpreadsheetApp.openById(INVOICE_SS_ID);
    const sheet = ss.getSheetByName("一覧");
    if (!sheet) { console.error("「一覧」タブが見つかりません。"); return; }

    const shopTab = ss.getSheetByName(shopTabName);
    if (!shopTab) {
      console.error(`「${shopTabName}」タブが見つからないため中断しました。`);
      _safeAlert(`納品書ファイルに「${shopTabName}」タブが見つからないため、何もせず中断しました。`);
      return;
    }

    // ①店舗タブ自身の構造を自動解析（合計列・1日目の行）
    const layout = _analyzeInvoiceSheet(shopTab);
    if (!layout || layout.totalCol === -1) {
      console.error(`「${shopTabName}」タブのレイアウト解析に失敗した（合計列が見つからない）ため中断しました。`);
      _safeAlert(`「${shopTabName}」タブの構造を自動解析できなかったため、何もせず中断しました。タブのレイアウトが他の店舗と大きく異なる可能性があります。`);
      return;
    }
    const shopTotalColLet  = _colNumToLetter(layout.totalCol + 1); // 0始まり→1始まりに変換
    const shopFirstDateRow = layout.firstDateRowIdx + 1;           // 0始まり→1始まりに変換

    // ②「一覧」側: 高円寺ブロックの合計列（AH相当）を自動検出
    const lastColOverall = sheet.getLastColumn();
    const row1Values      = sheet.getRange(1, 1, 1, lastColOverall).getValues()[0];
    let koStartCol = -1;
    for (let c = 0; c < row1Values.length; c++) {
      if (String(row1Values[c] || "").indexOf("高円寺") !== -1) { koStartCol = c + 1; break; }
    }
    if (koStartCol === -1) {
      console.error("「一覧」タブの1行目に「高円寺」を含む見出しが見つからないため中断しました。");
      _safeAlert("「一覧」タブで高円寺ブロックの位置を自動検出できなかったため、何もせず中断しました。シート構成が変わっている可能性があります。");
      return;
    }

    // ブロックの現在の最終列を検出（高円寺合計列の右から、2行目ヘッダーが空になるまで走査）
    let lastShopCol = koStartCol;
    for (let c = koStartCol + 1; c <= lastColOverall + 1; c++) {
      const hFormula = sheet.getRange(2, c).getFormula();
      const hValue   = sheet.getRange(2, c).getValue();
      if (hFormula === "" && hValue === "") break;
      lastShopCol = c;
    }
    if (lastShopCol === koStartCol) {
      console.error("高円寺ブロックに既存の店舗列が1つも見つからなかったため中断しました。");
      _safeAlert("高円寺ブロックに既存の店舗列が見つからなかったため、何もせず中断しました。");
      return;
    }

    const newCol = lastShopCol + 1;
    // ★安全策: 追加先の列が本当に空であることを確認
    if (sheet.getRange(2, newCol).getFormula() !== "" || sheet.getRange(2, newCol).getValue() !== "") {
      console.error(`追加先の列（列番号${newCol}）に既に何か入っているため中断しました。`);
      _safeAlert("追加先の列に既に何か入っていたため、安全のため何もせず中断しました（既に対応済みの可能性があります）。実行ログを確認してください。");
      return;
    }

    const newColLet      = _colNumToLetter(newCol);
    const lastShopColLet = _colNumToLetter(lastShopCol);

    // ③隣の既存店舗列（lastShopCol）の数式パターンから、データ範囲（開始行・月合計の終了行）を自動検出
    const neighborRow1Formula = sheet.getRange(1, lastShopCol).getFormula(); // 例: "=sum(AW3:AW32)"
    const rangeMatch = neighborRow1Formula.match(/^=sum\(\$?[A-Z]+\$?(\d+):\$?[A-Z]+\$?(\d+)\)$/i);
    if (!rangeMatch) {
      console.error(`隣の店舗列（${lastShopColLet}列）の1行目の数式が想定パターンと一致しないため中断しました。現在の数式: [${neighborRow1Formula}]`);
      _safeAlert("隣接する既存店舗列の数式パターンが想定と異なったため、安全のため何もせず中断しました。実行ログを確認してください。");
      return;
    }
    const dataFirstRow       = parseInt(rangeMatch[1], 10); // 例: 3
    const monthlySumLastRow  = parseInt(rangeMatch[2], 10); // 例: 32

    // 日別データの最終行を、隣の既存店舗列で実際に数式が入っている最後の行まで走査して自動検出
    let dataLastRow = dataFirstRow - 1;
    for (let r = dataFirstRow; r <= dataFirstRow + 60; r++) {
      if (sheet.getRange(r, lastShopCol).getFormula() === "") break;
      dataLastRow = r;
    }
    if (dataLastRow < dataFirstRow) {
      console.error("隣の既存店舗列に日別データの数式が1つも見つからなかったため中断しました。");
      _safeAlert("隣接する既存店舗列に日別データの数式が見つからなかったため、安全のため何もせず中断しました。");
      return;
    }

    const rowOffsetToShopTab = shopFirstDateRow - dataFirstRow; // 例: 15-3=12

    // ④新しい列へ書き込み
    sheet.getRange(1, newCol).setFormula(`=sum(${newColLet}${dataFirstRow}:${newColLet}${monthlySumLastRow})`);
    sheet.getRange(2, newCol).setFormula(`='${shopTabName}'!B2`);
    for (let r = dataFirstRow; r <= dataLastRow; r++) {
      const shopRow = r + rowOffsetToShopTab;
      sheet.getRange(r, newCol).setFormula(`='${shopTabName}'!${shopTotalColLet}${shopRow}`);
    }

    // ⑤高円寺合計列（koStartCol）の既存の数式パターンを機械的に読み取り、
    //   末尾の列文字だけを新しい列に置き換える（意味は解釈せず、既存の形をそのまま延長する）
    const tailRx = new RegExp(`^=sum\\(([A-Z]+)(\\d+):${lastShopColLet}(\\d+)\\)(-[A-Z]+\\d+)?$`, "i");
    let updatedRows = 0, skippedRows = 0;
    for (let r = 2; r <= dataLastRow; r++) {
      const current = sheet.getRange(r, koStartCol).getFormula();
      if (current === "") continue; // 元々数式が無い行（既存の34行目等）はそのまま何もしない
      const mm = current.match(tailRx);
      if (!mm) {
        console.error(`${r}行目の高円寺合計列の数式が想定パターンと一致しないためスキップしました。現在の数式: [${current}]`);
        skippedRows++;
        continue;
      }
      const newFormula = `=sum(${mm[1]}${mm[2]}:${newColLet}${mm[3]})${mm[4] || ""}`;
      sheet.getRange(r, koStartCol).setFormula(newFormula);
      updatedRows++;
    }

    console.log(`「一覧」タブの高円寺ブロックに「${shopTabName}」の列（${newColLet}列）を追加しました。高円寺合計列: ${updatedRows}行更新・${skippedRows}行スキップ。`);
    _safeAlert(`「一覧」タブの高円寺ブロックに「${shopTabName}」様の列（${newColLet}列）を追加しました。\n\n高円寺合計列は${updatedRows}行分を更新しました${skippedRows > 0 ? `（${skippedRows}行は想定と異なる数式だったためスキップ。実行ログを確認してください）` : ""}。\n\n反映・再計算まで数秒かかることがあります。「一覧」タブを開いて、${newColLet}列に金額が表示されているか、高円寺合計の列もそれを含めて増えているかを確認してください。`);
  } catch(err) {
    console.error("addShopToIchiranKouenjiBlockエラー: " + err.toString());
    _safeAlert("エラーが発生しました: " + err.toString());
  }
}

// ★2026/12/04追加（上記の汎用版を今回「s」に対して実行するための実行用ラッパー）。
//   GASエディタの関数一覧からはこちらを選んで実行する。
function addShopSToIchiran_20261204() {
  addShopToIchiranKouenjiBlock("s");
}

// ★2026/12/17追加（1回限りの手動実行専用）: MASIA様の発注画面に商品が1つも表示されない
//   不具合の修正。
//
//   調査（実データの直接確認）: 「個別単価マスタ」シートのF列（卸価格）は、本来
//   =IF(D列="","",IF(G列<>"",G列,XLOOKUP(D列,通常商品マスタ!B:B,通常商品マスタ!C:C,"")))
//   という内容の配列数式（ARRAYFORMULA、F2セルを起点に下へ自動展開）で、G列（個別価格設定）に
//   値があればそれを、無ければ通常商品マスタの価格を自動的に反映する仕組みになっている。
//   ところが実際にシートをダウンロードして確認したところ、この配列数式は79行目までしか
//   展開されておらず、80行目以降（MASIAの3商品を含む）には数式自体が存在しない空欄に
//   なっていた。原因は、80行目（店舗「s」のクロワッサン）のF列に、以前どなたかが数式ではなく
//   直接「231」という数値を手入力してしまったこと（G列にも本来の用途〈個別価格の数値〉
//   ではなく、税込み表示用の数式`=231*1.08`が入ってしまっていた）。これにより配列数式の
//   自動展開がそこでせき止められ、81行目以降がまるごと巻き添えで空欄になっていた。
//   MASIAは3商品すべてがこの空欄範囲（83・84・87行目）に入っていたため商品が1つも
//   表示されず、OVERWHELM学大前店・ヒュバマトカ・THE TUCK INN・SUNNY HOPも同様に
//   新しめの商品が1品ずつ巻き添えで表示されなくなっていた（これらの店舗は他の商品が
//   表示されているため気づきにくかっただけ）。
//   ユーザーに確認したところ、「s」のクロワッサンの231円は意図的な特別価格とのことだった
//   （通常価格の343円ではない）ため、この231円は維持しつつ、個別単価マスタの設計通り
//   G列（個別価格設定）に数値として入れ直し、F列は数式側に任せる形に揃える。
//
//   実装内容:
//   1. 80行目が想定通りの状態（B列="s"、D列="クロワッサン"、F列=231、G列に"231*1.08"を
//      含む数式）であることを確認した上で、G80を数値231（個別価格設定・税抜）に直す。
//   2. F列を、今後の行追加でも同じ問題が起きないよう、1つの配列数式（ARRAYFORMULA）に
//      頼る方式から、行ごとに独立した数式をコピーする方式に変更。これにより、将来誰かが
//      ある行のF列を誤って直接編集してしまっても、影響がその行だけにとどまり、他の行
//      （特にその後ろに追加される新しい行）が巻き添えで壊れることがなくなる。
//      対象は「店舗名」（B列）が入っている実データ行すべて（2行目から最終行まで）。
//   3. A・C・E列の配列数式（配送店舗・商品ID・備考の自動反映）は今回と無関係で正常に
//      動作しているため変更しない。
function fixWholesalePriceColumnCoverage_20261217() {
  const SHEET_NAME       = "個別単価マスタ";
  const NORMAL_SHEET_NAME = "通常商品マスタ";
  const TARGET_ROW       = 80;           // 店舗「s」・クロワッサンの行（せき止めの原因だった行）
  const TARGET_SPECIAL_PRICE = 231;      // ユーザー確認済み: 意図的な特別価格

  try {
    const ss    = SpreadsheetApp.openById(MAIN_SS_ID);
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) { console.error(`「${SHEET_NAME}」シートが見つかりません。`); return; }

    // ★安全策: 80行目が想定通りの状態かを確認してから書き込む
    const b80 = sheet.getRange(TARGET_ROW, 2).getValue();
    const d80 = sheet.getRange(TARGET_ROW, 4).getValue();
    const f80 = sheet.getRange(TARGET_ROW, 6).getValue();
    const g80Formula = sheet.getRange(TARGET_ROW, 7).getFormula();
    if (String(b80).trim() !== "s" || String(d80).trim() !== "クロワッサン" || Number(f80) !== TARGET_SPECIAL_PRICE || g80Formula.indexOf("231") === -1) {
      console.error(`${TARGET_ROW}行目が想定と異なる状態のため中断しました。B=[${b80}] D=[${d80}] F=[${f80}] Gの数式=[${g80Formula}]`);
      _safeAlert(`${TARGET_ROW}行目が想定と異なる状態だったため、安全のため何もせず中断しました。既に誰かが対応済みの可能性があります。実行ログを確認してください。`);
      return;
    }

    // 1. 80行目を正しい形に戻す（G列に個別価格を数値で設定。F列は下記2.で数式に置き換える）
    sheet.getRange(TARGET_ROW, 7).setValue(TARGET_SPECIAL_PRICE);

    // 2. 実データ行（B列に店舗名がある行）すべてのF列を、行ごとに独立した数式へ揃える
    const lastScanRow = 1000; // 現在の実データ（90行程度）に対して十分に余裕を持たせた上限
    const bValues = sheet.getRange(2, 2, lastScanRow - 1, 1).getValues(); // B2:B1000
    let lastDataRow = 1;
    for (let i = 0; i < bValues.length; i++) {
      if (String(bValues[i][0] || "").trim() !== "") lastDataRow = i + 2; // 実データ行を見つけるたびに更新（間に空白行があっても対応）
    }
    if (lastDataRow < 2) {
      console.error("実データ行が1件も見つからなかったため中断しました。");
      _safeAlert("「個別単価マスタ」に実データ行が見つからなかったため、何もせず中断しました。");
      return;
    }

    let updatedCount = 0;
    for (let r = 2; r <= lastDataRow; r++) {
      const shopName = String(sheet.getRange(r, 2).getValue() || "").trim();
      if (!shopName) continue; // 店舗名が無い空白行はスキップ
      const formula = `=IF(D${r}="", "", IF(G${r}<>"", G${r}, XLOOKUP(D${r}, '${NORMAL_SHEET_NAME}'!B:B, '${NORMAL_SHEET_NAME}'!C:C, "")))`;
      sheet.getRange(r, 6).setFormula(formula);
      updatedCount++;
    }

    // ★発注画面側のgetProductsは最大5分間キャッシュされるため、このままだと修正直後でも
    //   古い「商品0件」のキャッシュが残っていて反映が遅れる場合がある。キャッシュバージョンを
    //   更新し、即座に新しい内容を取得させる（他の既存の反映箇所と同じ既存の仕組みを利用）。
    _bumpCacheVersion("PRODUCTS_CACHE_VERSION");

    console.log(`「個別単価マスタ」のF列を${updatedCount}行分、行ごとの独立した数式に置き換えました（最終データ行: ${lastDataRow}）。80行目のG列は${TARGET_SPECIAL_PRICE}（数値）に設定しました。商品キャッシュも更新済みです。`);
    _safeAlert(`「個別単価マスタ」のF列（卸価格）を修正しました（${updatedCount}行分）。商品キャッシュも更新したので、すぐに反映されるはずです。\n\nMASIA様の発注画面を開いて、3商品（ローフ型カンパーニュ・ノアレザン・330ハーブチャバタ）が表示されるかご確認ください。OVERWHELM学大前店・ヒュバマトカ・THE TUCK INN・SUNNY HOPの最新の商品も、あわせて表示されるようになっているはずです。`);
  } catch(err) {
    console.error("fixWholesalePriceColumnCoverage_20261217エラー: " + err.toString());
    _safeAlert("エラーが発生しました: " + err.toString());
  }
}

// ★2026/11/01追加（項目56・1回限りの手動実行専用）: 「目黒_原価」の10月分タブ「2610」の
//   L・M列を今すぐ固定化する（過去分の追いつき対応）。_freezeMeguroGenkaWholesaleColumnsは
//   今後の月次リセットから自動的に効くが、10月分はその仕組みが導入される前に既に
//   月末を迎えてしまっているため、この1回限りの関数で手動で追いつかせる。
//   ・L列: 10月のアーカイブ「納品書2610」の「一覧」W列（馬場→目黒卸合計）を使う。ただし
//     このアーカイブは項目53の「一覧」31日目（33行目）数式修正より前に作成されたため、
//     W33（31日目）に数式が無く値も空のままになっている。そのため31日目だけは、
//     アーカイブ内の「【毎日入力】目黒FLAT」タブの該当行（W32='【毎日入力】目黒FLAT'!U45
//     という既存の対応関係から、W33に対応する行はU46）から直接集計値を取得する。
//   ・M列: 数式自体は「2610!Y41:Y72」で自己ピン留め済みのため値は既に正しく、固定化
//     （数式→値）だけ行えばよい。
function catchUpMeguroGenkaOctoberFreeze_20261101() {
  const OCTOBER_ARCHIVE_ID = "1Qc6mAgKWc5dcqO1RXDXSJ5O2wqmOW5ITHyNK8ONg4hs"; // 納品書2610
  const YEAR  = 2026;
  const MONTH = 10;

  try {
    const genkaSs    = SpreadsheetApp.openById(MEGURO_GENKA_FILE_ID);
    const genkaSheet = genkaSs.getSheetByName("2610");
    if (!genkaSheet) { console.error("「2610」タブが見つかりません（目黒_原価）。"); return; }

    // L列: 1〜30日目はアーカイブの「一覧」W列から、31日目だけは同アーカイブの
    // 「【毎日入力】目黒FLAT」タブから直接取得する。
    try {
      const archiveSs    = SpreadsheetApp.openById(OCTOBER_ARCHIVE_ID);
      const ichiranSheet = archiveSs.getSheetByName("一覧");
      if (!ichiranSheet) {
        console.error("10月アーカイブに「一覧」シートが見つかりません: " + OCTOBER_ARCHIVE_ID);
      } else {
        const lastDayOfMonth = new Date(YEAR, MONTH, 0).getDate(); // 31
        const lValues        = ichiranSheet.getRange(3, 23, 30, 1).getValues(); // W3〜W32（1〜30日目）

        if (lastDayOfMonth === 31) {
          const meguroShopSheet = archiveSs.getSheetByName("【毎日入力】目黒FLAT");
          if (!meguroShopSheet) {
            console.error("10月アーカイブに「【毎日入力】目黒FLAT」タブが見つからないため、31日目はスキップしました。");
          } else {
            const day31Value = meguroShopSheet.getRange(46, 21).getValue(); // U46＝31日目の合計（一覧W33に対応する行）
            lValues.push([day31Value]);
          }
        }

        genkaSheet.getRange(2, 12, lValues.length, 1).setValues(lValues); // L2以降
        console.log(`「2610」タブのL列を固定化しました: ${lValues.length}日分`);
      }
    } catch(err) {
      console.error("「2610」L列固定化エラー: " + err.toString());
    }

    // M列: 自分自身の現在値をそのまま読み取り、同じ範囲へ値として書き戻す（数式→値の固定化）。
    try {
      const mRange  = genkaSheet.getRange(1, 13, 32, 1); // M1〜M32
      const mValues = mRange.getValues();
      mRange.setValues(mValues);
      console.log("「2610」タブのM列を固定化しました。");
    } catch(err) {
      console.error("「2610」M列固定化エラー: " + err.toString());
    }
  } catch(err) {
    console.error("catchUpMeguroGenkaOctoberFreeze_20261101エラー: " + err.toString());
  }
}

// ★2026/11/01追加（項目57・1回限りの手動実行専用、STEP1）: 馬場・高円寺の「月別売上推移」
//   ファイルのV2・W2セル（納品書合計）は、月が完全に終わってアーカイブされ、「FLAT日別売上集計」
//   ファイル側にその月のタブが作られて初めて数値が入る仕組みのため、進行中の今月分は常に
//   IFERRORのフォールバック文字列「#REF!」が表示される（本物のエラーではない）。ユーザーより
//   「進行中の今月分はリアルタイムで納品書ファイルから直接反映してほしい」との要望。
//   対応方針: 今月のタブにいる間だけ、ライブの納品書ファイル（INVOICE_SS_ID。ファイル名は
//   毎月変わるがIDそのものは不変のため、毎月の再認証は発生しない）の「一覧」タブから直接・
//   リアルタイムに取得し、月が終わって「FLAT日別売上集計」側にそのタブのデータが揃った後は、
//   従来通りそちらの確定値を優先して使う（自動的に切り替わる。TEXT(TODAY(),"yymm")とタブ名を
//   比較する方式のため、来月以降のタブも複製するだけでそのまま正しく機能し続ける）。
//   ただし、ライブの納品書ファイルへのIMPORTRANGEはこの2ファイルにとって初めての参照となるため、
//   Googleスプレッドシートの仕様上、一度だけ手動で「アクセスを許可」をクリックする必要がある
//   （項目51で判明した仕様: IFERRORで包んだままだと許可バナー自体が出ない）。このSTEP1関数で
//   まず裸のIMPORTRANGE数式を設置し、ユーザーが各ファイルを開いて許可をクリック→実際の数値が
//   表示されることを確認した後、STEP2の finalizeSalesTrackingCurrentMonthRealtimeFormulas_20261101()
//   で最終的な（自動切り替え付きの）数式に差し替える。
function fixSalesTrackingCurrentMonthRealtimeFormulas_20261101() {
  const now      = new Date();
  const curYear  = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "yyyy"), 10);
  const curMonth = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "MM"), 10);
  const tabName  = String(curYear).slice(2) + String(curMonth).padStart(2, "0");

  try {
    const babaSs    = SpreadsheetApp.openById(SALES_FILE_IDS[0]);
    const babaSheet = babaSs.getSheetByName(tabName);
    if (!babaSheet) {
      console.error(`[馬場] 今月タブ「${tabName}」が見つかりません。`);
    } else {
      babaSheet.getRange("V2").setFormula(`=IMPORTRANGE("${INVOICE_SS_ID}", "一覧!A3:A33")`);
      console.log(`[馬場] 「${tabName}」タブV2へ裸のIMPORTRANGEを設置しました。ファイルを開いて「アクセスを許可」をクリックし、数値が表示されることを確認してください。`);
    }
  } catch(err) {
    console.error("[馬場] STEP1エラー: " + err.toString());
  }

  try {
    const kouenjiSs    = SpreadsheetApp.openById(SALES_FILE_IDS[1]);
    const kouenjiSheet = kouenjiSs.getSheetByName(tabName);
    if (!kouenjiSheet) {
      console.error(`[高円寺] 今月タブ「${tabName}」が見つかりません。`);
    } else {
      kouenjiSheet.getRange("W2").setFormula(`=IMPORTRANGE("${INVOICE_SS_ID}", "一覧!AH3:AH33")`);
      console.log(`[高円寺] 「${tabName}」タブW2へ裸のIMPORTRANGEを設置しました。ファイルを開いて「アクセスを許可」をクリックし、数値が表示されることを確認してください。`);
    }
  } catch(err) {
    console.error("[高円寺] STEP1エラー: " + err.toString());
  }
}

// ★2026/11/01追加（項目57・1回限りの手動実行専用、STEP2）: STEP1で許可クリック後、実際に
//   数値が表示されることを確認してから実行する。V2・W2を最終的な数式（今月のタブにいる間は
//   ライブの納品書ファイルから直接・リアルタイムに取得し、月が終わって「FLAT日別売上集計」側に
//   その月のデータが揃った後は、そちらの確定値を優先して使う、自動切り替え付きの数式）へ
//   差し替える。CELL("sheet",A1)とTEXT(TODAY(),"yymm")を使っているため、タブ名をコードや
//   数式に直接書き込む必要がなく、来月以降のタブが複製で作られても自動的にそのまま正しく
//   機能し続ける（過去の確定済みタブの数式には一切触れないため、過去分への影響はない）。
function finalizeSalesTrackingCurrentMonthRealtimeFormulas_20261101() {
  const now      = new Date();
  const curYear  = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "yyyy"), 10);
  const curMonth = parseInt(Utilities.formatDate(now, "Asia/Tokyo", "MM"), 10);
  const tabName  = String(curYear).slice(2) + String(curMonth).padStart(2, "0");

  const babaFormula =
    `=IF(CELL("sheet",A1)=TEXT(TODAY(),"yymm"), ` +
      `IFERROR(IMPORTRANGE("${INVOICE_SS_ID}", "一覧!A3:A33"), "#REF!"), ` +
      `IFERROR(IMPORTRANGE("${SALES_SUMMARY_FILE_ID}", CELL("sheet",A1)&"!A3:A33"), "#REF!"))`;

  const kouenjiFormula =
    `=IF(CELL("sheet",A1)=TEXT(TODAY(),"yymm"), ` +
      `IFERROR(IMPORTRANGE("${INVOICE_SS_ID}", "一覧!AH3:AH33"), "#REF!"), ` +
      `IFERROR(IMPORTRANGE("${SALES_SUMMARY_FILE_ID}", CELL("sheet",A1)&"!B3:B33"), "#REF!"))`;

  try {
    const babaSs    = SpreadsheetApp.openById(SALES_FILE_IDS[0]);
    const babaSheet = babaSs.getSheetByName(tabName);
    if (!babaSheet) {
      console.error(`[馬場] 今月タブ「${tabName}」が見つかりません。`);
    } else {
      babaSheet.getRange("V2").setFormula(babaFormula);
      console.log(`[馬場] 「${tabName}」タブV2を最終的な自動切り替え数式に変更しました。`);
    }
  } catch(err) {
    console.error("[馬場] STEP2エラー: " + err.toString());
  }

  try {
    const kouenjiSs    = SpreadsheetApp.openById(SALES_FILE_IDS[1]);
    const kouenjiSheet = kouenjiSs.getSheetByName(tabName);
    if (!kouenjiSheet) {
      console.error(`[高円寺] 今月タブ「${tabName}」が見つかりません。`);
    } else {
      kouenjiSheet.getRange("W2").setFormula(kouenjiFormula);
      console.log(`[高円寺] 「${tabName}」タブW2を最終的な自動切り替え数式に変更しました。`);
    }
  } catch(err) {
    console.error("[高円寺] STEP2エラー: " + err.toString());
  }
}

// ★2026/10/31整理: 以下4つの1回限りの手動実行専用関数は、いずれも実行完了・用済みのため
//   削除（2026-10-31）。経緯・修正内容はstatus.mdの項目52・53に記録済み。
//   - fixSalesTrackingPriorYearFormulas_20261031: 馬場AL2・高円寺D36の前年同月参照式を
//     自動計算式へ修正（以後は複製のたびに正しい式がそのまま複製されるため再実行不要）。
//   - fixBabaTargetVarianceColumn_20261031: 馬場「2610」AA列（目標差異）の壊れた数式を修正。
//   - catchUpNovemberSalesTabs_20261031: ユーザーがお試し手動複製した「2611」タブを、
//     新規作成時と同じクリア処理で11月分として使える状態に追いつかせた。
//   - fixIchiranRow33Formulas_20261031: ライブ納品書ファイル「一覧」タブの31日目（33行目）の
//     欠落していた数式19列分を追加（「一覧」タブ自体はmonthlyInvoiceReset()で再生成されない
//     永続タブのため、この1回の実行だけで以後も恒久的に直った状態が保たれる）。

// ★2026/08 列レイアウト変更対応: 特別価格=H(8列目)/特別価格期限=I(9列目)
function clearExpiredSpecialPrices() {
  const ss         = SpreadsheetApp.getActiveSpreadsheet();
  const priceSheet = ss.getSheetByName("個別単価マスタ") || ss.getSheets().find(s => s.getName().includes("個別単価"));
  if (!priceSheet) return;

  const data     = priceSheet.getDataRange().getValues();
  const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const tp       = todayStr.split("-");
  const today    = new Date(parseInt(tp[0]), parseInt(tp[1]) - 1, parseInt(tp[2]));

  let clearedCount = 0;

  for (let i = 1; i < data.length; i++) {
    const rowSpecialPrice = data[i][7];
    const rowExpiry       = data[i][8];
    if (!rowSpecialPrice && !rowExpiry) continue;

    const expiryDate = rowExpiry instanceof Date ? rowExpiry : (rowExpiry ? new Date(rowExpiry) : null);
    if (!expiryDate) continue;
    expiryDate.setHours(0, 0, 0, 0);

    if (expiryDate <= today) {
      priceSheet.getRange(i + 1, 8).clearContent(); // H列: 特別価格
      priceSheet.getRange(i + 1, 9).clearContent(); // I列: 特別価格期限
      clearedCount++;
      console.log(`行${i+1}: 特別価格期限切れのためクリアしました。`);
    }
  }

  console.log(`期限切れ特別価格のクリア完了。${clearedCount}件処理しました。`);
}

function createSystemConfigSheet() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  let   sheet = ss.getSheetByName("システム設定");
  if (sheet) { _safeAlert("「システム設定」シートはすでに存在します。"); return; }

  sheet = ss.insertSheet("システム設定");
  const rows = [
    ["キー",               "値",         "説明"],
    ["LINE_TOKEN",         "",           "LINE Messaging API チャンネルアクセストークン"],
    ["ADMIN_USER_ID_1",    "",           "管理者UserID（イサム）"],
    ["ADMIN_USER_ID_2",    "",           "管理者UserID（スタッフA）※不要なら空欄"],
    ["GROUP_ID_BABA",      "",           "馬場_卸共有 LINEグループID"],
    ["GROUP_ID_KOUENJI",   "",           "高円寺_卸共有 LINEグループID"],
    ["TEST_GROUP_ID",      "",           "テスト用LINEグループID（任意・テスト運用時のみ使用）"],
    ["LINE_COUNT",         "0",          "月次LINE送信カウント（月末に自動リセット）"],
    ["NOTIFY_USER_ID",     "",           "エラー通知・送信数警告の送信先UserID"],
    ["PRINT_FOLDER_ID_BABA",    "",      "馬場アカウントの納品書PDF保存先フォルダID"],
    ["PRINT_FOLDER_ID_KOUENJI", "",      "高円寺アカウントの納品書PDF保存先フォルダID"],
    ["PHOTO_UPLOAD_ALLOWED_USER_1", "",  "商品写真登録LIFFの利用を許可するLINEユーザーID（複数人なら_2,_3...と追加）"],
  ];

  sheet.getRange(1, 1, rows.length, 3).setValues(rows);
  sheet.getRange(1, 1, 1, 3).setFontWeight("bold").setBackground("#f3f4f6");
  sheet.setColumnWidth(1, 200);
  sheet.setColumnWidth(2, 350);
  sheet.setColumnWidth(3, 300);

  _safeAlert("「システム設定」シートを作成しました！B列に各値を入力してください。");
}

function _getWeeklyTargetDates() {
  const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const tp       = todayStr.split("-");
  const today    = new Date(parseInt(tp[0]), parseInt(tp[1]) - 1, parseInt(tp[2]));
  const jsToday  = today.getDay();
  const dowOrder = [1, 2, 3, 4, 5, 6, 0];

  const result = [];
  for (let i = 0; i < 7; i++) {
    const targetDow = dowOrder[i];
    let diff = (targetDow - jsToday + 7) % 7;
    if (diff > 5) diff -= 7;
    const d = new Date(today);
    d.setDate(d.getDate() + diff);
    result.push({ dateStr: Utilities.formatDate(d, "Asia/Tokyo", "yyyy-MM-dd"), dayLabel: WEEKLY_DAY_LABELS[i] });
  }
  return result;
}

function _getOrCreateWeeklySheet(ss) {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  let sheet = invoiceSs.getSheetByName(WEEKLY_SHEET_NAME);
  if (sheet) return sheet;
  sheet = invoiceSs.insertSheet(WEEKLY_SHEET_NAME);
  sheet.setFrozenRows(0);
  sheet.setColumnWidth(1, 30);
  for (let i = 2; i <= 8; i++) sheet.setColumnWidth(i, 220);
  return sheet;
}

function rebuildWeeklySummary() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = _getOrCreateWeeklySheet(ss);

  const invoiceSs     = sheet.getParent();
  const shopGidCache  = {};

  sheet.clear();

  const targetDates = _getWeeklyTargetDates();

  const historySheet = ss.getSheetByName("注文履歴");
  const masterSheet   = _getSheet(ss, "店舗マスタ", "店舗マスタ");
  if (!historySheet || !masterSheet) { console.error("注文履歴または店舗マスタが見つかりません"); return; }

  const historyData = historySheet.getDataRange().getValues();
  const masterData  = masterSheet.getDataRange().getValues();

  const baseMap = {};
  for (let i = 1; i < masterData.length; i++) {
    const code = String(masterData[i][0]).trim();
    const base = String(masterData[i][1] || "baba").trim();
    if (code) baseMap[code] = base;
  }

  const byOrder = {};
  for (let i = 1; i < historyData.length; i++) {
    const row = historyData[i];
    const status = String(row[14] || "").trim();
    if (status === "キャンセル") continue;

    const orderId    = String(row[0] || "").trim();
    const orderDate  = row[1];
    const shopName   = String(row[3] || "").trim();
    const shopCode   = String(row[4] || "").trim();
    const rawDate5   = row[5];
    const delivDate  = rawDate5 instanceof Date ? Utilities.formatDate(rawDate5, "JST", "yyyy-MM-dd") : String(rawDate5 || "").trim();
    const productName = String(row[7] || "").trim();
    const quantity     = Number(row[9] || 0);

    if (!orderId || !delivDate || !productName) continue;

    if (!byOrder[orderId]) {
      byOrder[orderId] = {
        orderId, shopName, shopCode, deliveryDate: delivDate,
        deliveryBase: baseMap[shopCode] || "baba",
        orderDate: orderDate instanceof Date ? orderDate : new Date(orderDate),
        items: []
      };
    }
    byOrder[orderId].items.push({ name: productName, quantity });
  }

  const allOrders = Object.values(byOrder);
  const baseSections = [ { key: "baba", label: "【馬場】" }, { key: "kouenji", label: "【高円寺】" } ];

  const values      = [];
  const bold        = [];
  const backgrounds = [];
  const borders     = [];
  const labelRows    = [];

  function ensureRow(r) {
    while (values.length < r) { values.push(new Array(8).fill("")); bold.push(new Array(8).fill(false)); }
  }

  let currentRow = 1;

  baseSections.forEach(section => {
    ensureRow(currentRow);
    values[currentRow - 1][0] = section.label;
    bold[currentRow - 1][0]   = true;
    labelRows.push(currentRow);
    backgrounds.push({ row: currentRow, col: 1, numRows: 1, numCols: 8, color: "#fde68a" });
    currentRow++;

    const headerRow = currentRow;
    ensureRow(headerRow);
    for (let i = 0; i < 7; i++) {
      const d = new Date(targetDates[i].dateStr + "T00:00:00");
      const label = `${Utilities.formatDate(d, "Asia/Tokyo", "M/d")}（${targetDates[i].dayLabel}）`;
      values[headerRow - 1][i + 1] = label;
      bold[headerRow - 1][i + 1]   = true;
    }
    backgrounds.push({ row: headerRow, col: 2, numRows: 1, numCols: 7, color: "#fef3c7" });
    currentRow++;

    const colRowCursors = [];
    for (let i = 0; i < 7; i++) colRowCursors.push(currentRow);

    for (let colIdx = 0; colIdx < 7; colIdx++) {
      const targetDateStr = targetDates[colIdx].dateStr;
      const colNum = colIdx + 2;

      const ordersForCell = allOrders.filter(o => o.deliveryDate === targetDateStr && o.deliveryBase === section.key);

      // ★2026/09/17追加: 同じ店舗・同じ配送日に複数回の注文（追加注文）が入っている場合、
      //   従来は注文（orderId）ごとに別々のブロックとして表示していたため、同じ店舗が
      //   何度も分かれて表示され見づらいという報告があった。ここで店舗（shopCode）単位に
      //   まとめ、同じ商品名は数量を合算して1つのブロックとして表示するように変更する。
      //   ブロックの表示順は、その店舗の最初の注文日時を基準にする（従来の並び順を維持するため）。
      const groupedByShop = {};
      ordersForCell.forEach(order => {
        const key = order.shopCode || order.shopName;
        if (!groupedByShop[key]) {
          groupedByShop[key] = { shopName: order.shopName, orderDate: order.orderDate, itemMap: {} };
        }
        if (order.orderDate < groupedByShop[key].orderDate) {
          groupedByShop[key].orderDate = order.orderDate;
        }
        order.items.forEach(item => {
          groupedByShop[key].itemMap[item.name] = (groupedByShop[key].itemMap[item.name] || 0) + item.quantity;
        });
      });

      const mergedOrdersForCell = Object.values(groupedByShop).map(g => ({
        shopName: g.shopName,
        orderDate: g.orderDate,
        items: Object.keys(g.itemMap).map(name => ({ name, quantity: g.itemMap[name] }))
      })).sort((a, b) => a.orderDate - b.orderDate);

      let r = currentRow;
      mergedOrdersForCell.forEach(order => {
        const blockStartRow = r;
        ensureRow(r);

        let shopNameCell = order.shopName;
        if (!(order.shopName in shopGidCache)) {
          const targetSheet = invoiceSs.getSheetByName(order.shopName);
          shopGidCache[order.shopName] = targetSheet ? targetSheet.getSheetId() : null;
        }
        const gid = shopGidCache[order.shopName];
        if (gid !== null) {
          const safeName = String(order.shopName).replace(/"/g, '""');
          shopNameCell = `=HYPERLINK("#gid=${gid}","${safeName}")`;
        }
        values[r - 1][colNum - 1] = shopNameCell;
        bold[r - 1][colNum - 1]   = true;
        r++;
        order.items.forEach(item => { ensureRow(r); values[r - 1][colNum - 1] = `${item.name} × ${item.quantity}`; r++; });
        const blockLength = r - blockStartRow;
        borders.push({ row: blockStartRow, col: colNum, numRows: blockLength });
        r++;
      });

      colRowCursors[colIdx] = r;
    }

    const maxRow = Math.max(...colRowCursors, currentRow + 1);
    currentRow = maxRow + 1;
  });

  const totalRows = values.length;
  if (totalRows > 0) {
    sheet.getRange(1, 1, totalRows, 8).setValues(values);
    sheet.getRange(1, 1, totalRows, 8).setFontWeights(bold.map(row => row.map(b => b ? "bold" : "normal")));
  }

  backgrounds.forEach(bg => { sheet.getRange(bg.row, bg.col, bg.numRows, bg.numCols).setBackground(bg.color); });

  baseSections.forEach((section, idx) => {
    const headerRow = labelRows[idx] + 1;
    sheet.getRange(headerRow, 2, 1, 7).setHorizontalAlignment("center");
  });

  labelRows.forEach(r => { sheet.getRange(r, 1).setFontSize(12); });

  borders.forEach(b => { sheet.getRange(b.row, b.col, b.numRows, 1).setBorder(true, true, true, true, false, false); });

  sheet.setColumnWidth(1, 30);
  for (let i = 2; i <= 8; i++) sheet.setColumnWidth(i, 220);
  sheet.setFrozenRows(0);

  console.log("週次配送まとめを再構築しました（拠点別表示・高速化版）: " + targetDates.map(d => d.dateStr).join(", "));
}

function addToWeeklySummary(ss, orderId, shopName, deliveryBase, deliveryDate, items) {
  const targetDates = _getWeeklyTargetDates();
  const isInRange = targetDates.some(d => d.dateStr === deliveryDate);
  if (!isInRange) { console.log(`週次まとめ: 表示対象期間外のためスキップ: ${deliveryDate}`); return; }
  rebuildWeeklySummary();
}

function removeFromWeeklySummary(ss, orderId) { rebuildWeeklySummary(); }
function dailyRefreshWeeklySummary() { rebuildWeeklySummary(); }

function printInvoicesBabaToday() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dateStr = Utilities.formatDate(tomorrow, "Asia/Tokyo", "yyyy-MM-dd");
  const result = _printInvoicesForBase("baba", dateStr);
  _safeAlert(result.message || JSON.stringify(result));
}

function printInvoicesKouenjiToday() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dateStr = Utilities.formatDate(tomorrow, "Asia/Tokyo", "yyyy-MM-dd");
  const result = _printInvoicesForBase("kouenji", dateStr);
  _safeAlert(result.message || JSON.stringify(result));
}

function dailyPrintInvoices() {
  // ★2026/09/07検討: 一時的に「納品日の2日前」に生成する案を試したが、
  //   まずはローカル側の.bat修正（PDF存在リトライ）だけで様子を見るためロールバック。
  //   「明日（納品日の1日前）」分を生成する従来の挙動に戻している。
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dateStr = Utilities.formatDate(tomorrow, "Asia/Tokyo", "yyyy-MM-dd");

  console.log(`自動印刷開始: ${dateStr}`);

  try { checkInvoiceTabsIntegrity(); } catch(err) { console.error("タブ整合性チェックエラー: " + err.toString()); }

  try {
    const babaResult = _printInvoicesForBase("baba", dateStr);
    console.log(`馬場完了: ${babaResult.message || JSON.stringify(babaResult)}`);
  } catch(err) { console.error("馬場PDF生成エラー: " + err.toString()); }

  try {
    const kouenjiResult = _printInvoicesForBase("kouenji", dateStr);
    console.log(`高円寺完了: ${kouenjiResult.message || JSON.stringify(kouenjiResult)}`);
  } catch(err) { console.error("高円寺PDF生成エラー: " + err.toString()); }

  console.log(`自動印刷完了: ${dateStr}`);
}

function _printInvoicesForBase(deliveryBase, targetDateStr) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dateStr = targetDateStr || Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");

  const historySheet = ss.getSheetByName("注文履歴");
  const masterSheet   = _getSheet(ss, "店舗マスタ", "店舗マスタ");
  if (!historySheet || !masterSheet) { console.error("注文履歴または店舗マスタが見つかりません"); return; }

  const historyData = historySheet.getDataRange().getValues();
  const masterData  = masterSheet.getDataRange().getValues();

  const baseMap = {};
  // ★2026/10/25追加（項目39・2026/10/25修正: システム設定の全体共通スイッチから、
  //   店舗マスタG列「印刷モード」による店舗ごとの個別設定へ変更）: 店舗名をキーに、
  //   その店舗の印刷モード（空欄＝今まで通り、"SINGLE_DAY"＝単日印刷）を引けるようにする。
  // ★2026/11/12変更（項目61）: 印刷モードが旧G列の文字列入力から新M列のチェックボックスに
  //   変わったため、ここでチェックボックスのON/OFFを以前と同じ"SINGLE_DAY"/""の文字列に
  //   組み立て直している。これにより下のsingleDayPrintMode判定（文字列比較）は変更不要。
  const printModeMap = {};
  for (let i = 1; i < masterData.length; i++) {
    const code = String(masterData[i][0]).trim();
    const base = String(masterData[i][1] || "baba").trim();
    if (code) baseMap[code] = base;

    const shopNameForMode = String(masterData[i][2] || "").trim();
    if (shopNameForMode) printModeMap[shopNameForMode] = (masterData[i][12] === true) ? "SINGLE_DAY" : "";
  }

  const shopNamesSet = new Set();
  for (let i = 1; i < historyData.length; i++) {
    const row = historyData[i];
    const status = String(row[14] || "").trim();
    if (status === "キャンセル") continue;

    const shopName  = String(row[3] || "").trim();
    const shopCode  = String(row[4] || "").trim();
    const rawDate5  = row[5];
    const delivDate = rawDate5 instanceof Date ? Utilities.formatDate(rawDate5, "JST", "yyyy-MM-dd") : String(rawDate5 || "").trim();

    if (delivDate !== dateStr) continue;
    if ((baseMap[shopCode] || "baba") !== deliveryBase) continue;
    if (shopName) shopNamesSet.add(shopName);
  }

  const shopNames = Array.from(shopNamesSet).sort();
  const baseLabel = deliveryBase === "kouenji" ? "高円寺" : "馬場";

  if (shopNames.length === 0) {
    console.log(`印刷対象なし: ${deliveryBase} / ${dateStr}`);
    return { status: "empty", message: `${dateStr} に${baseLabel}への納品予定がある店舗はありません。` };
  }

  console.log(`印刷対象店舗（${deliveryBase} / ${dateStr}）: ` + shopNames.join(", "));

  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const dateObj   = new Date(dateStr + "T00:00:00");

  const config = _getConfig(ss);
  const folder = _getOrCreatePrintFolder(config, deliveryBase, dateStr, baseLabel);

  // ★2026/09/27追加: 各店舗タブは「今月分＋来月分14日ぶんの先行受付バッファ」の
  //   行を持つ（CROSS_MONTH_ORDER_LOOKAHEAD_DAYS関連）。以前はシート全体（バッファ行
  //   込み）をそのままPDF化していたため、月末が近いと来月分の注文まで印刷される
  //   納品書に混ざって表示されてしまっていた（ユーザー報告により発覚）。
  //   ここで「一覧」!B1（＝この納品書ファイルが表す「今月」）を基準に、印刷範囲を
  //   「今月分の日付行まで」に明示的に絞り込む。バッファ行自体は_syncInvoiceRowVisibility
  //   により非表示にもしているため二重の対策になるが、非表示行がPDF出力に含まれるか
  //   どうかは環境依存の可能性があるため、範囲指定でも確実に来月分を除外する。
  const activeYm = _getInvoiceActiveYearMonth(invoiceSs);
  if (!activeYm) console.error("「一覧」!B1から今月の年月を取得できませんでした。印刷範囲の絞り込みなしで続行します。");

  // ★2026/10/25追加（項目39）: 事前に受けた先の日付分の注文まで数量が入っているため、
  //   「納品書」のはずなのに他の日の分まで一緒に印刷されて見づらい、という指摘があった。
  //   店舗マスタG列「印刷モード」にその店舗の行で SINGLE_DAY と設定しておくと、
  //   その店舗だけ当日分（targetDateStr）の行＋「今月合計」の予約行だけを残し、
  //   それ以外の日付行を印刷直前に一時的に非表示にしてからPDF化する「単日印刷」モードになる。
  //   未設定・それ以外の値の店舗は、従来通り「今月分の全日付行＋今月合計」を印刷する
  //   （デフォルトは今までの挙動のまま、何もしなければ変わらない。店舗ごとに個別設定可能
  //   ★2026/10/25修正: 当初は「システム設定」シートでの全店舗共通スイッチだったが、
  //   店舗ごとに設定を分けたいとのユーザー要望を受け、店舗マスタ側の個別列に変更した）。

  let successCount = 0;
  const failedShops = [];

  shopNames.forEach((shopName, idx) => {
    const sheet = invoiceSs.getSheetByName(shopName);
    if (!sheet) { console.log(`タブが見つかりません: ${shopName}`); failedShops.push(shopName); return; }

    sheet.getRange("B1").setValue(dateObj);
    SpreadsheetApp.flush();

    if (idx > 0) Utilities.sleep(700);

    let exportRange = null;
    let layout = null;
    let dataStartRow = null;
    let totalsRow = null;
    if (activeYm) {
      try {
        layout = _analyzeInvoiceSheet(sheet);
        if (layout) {
          dataStartRow  = layout.firstDateRowIdx + 1;
          // ★2026/09/28修正: 「今月合計」（_writeMonthlyTotalSummary）を予約行
          //   （dataStartRow+TOTAL_SUMMARY_ROW_OFFSET）に表示する設計に変更した
          //   ため、印刷範囲も月末行までではなく予約行までに広げる。予約行との
          //   間にあるバッファ行は_syncInvoiceRowVisibilityで非表示にされており、
          //   非表示行は印刷（PDFエクスポート）に含まれないため、見た目上は
          //   月末行のすぐ下に今月合計が続いて印刷される。
          totalsRow = dataStartRow + TOTAL_SUMMARY_ROW_OFFSET;
          const endRow    = Math.min(totalsRow, sheet.getMaxRows());
          // ★2026/10/25追加（実地確認で発覚・緊急対応）: 印刷範囲の右端を、その店舗の
          //   実データ列数（sheet.getLastColumn()、商品列の数に左右される）だけで決めていた
          //   ため、商品数が少ない店舗（例: TORIBA COFFEE、商品1種類のみ→実データがG列まで）
          //   では、右上の送付元情報（「パンとコーヒー 馬場FLAT」等。G列に入力され、右隣の
          //   空セルへのはみ出し表示に頼っている）が表示しきれず、PDFで途中から切れてしまう
          //   不具合が実地確認で発覚した。商品数の多い店舗（例: 六本木コーヒー晴海店、実データが
          //   J列まで→G列から3列分の余白）では問題なく表示されており、商品数が少ない店舗ほど
          //   切れやすいことを突き止めた。送付元情報の列（固定でG列）より十分右まで印刷範囲を
          //   確保するため、最低L列（12列目）までは印刷範囲に含める。
          //   ★2026/10/25再修正: 当初は余裕を見て最低M列（13列目）としていたが、右側の余白が
          //   出すぎるとの指摘を受け、formatInvoiceSenderInfoBox_20261025()で送付元情報を
          //   G1:K1〜G5:K5（G〜K列、5列ぶん）に結合＋罫線で囲む対応を行ったことに合わせて、
          //   結合範囲の右端（K列）＋安全のため1列分の余白（L列）に縮小した。
          //   ★2026/10/26再修正: L列（12列目）に縮小した後も、店舗によって列幅・フォントサイズが
          //   バラバラなため「はみ出し表示」に頼る限りは店舗ごとに必要なはみ出し量が変わってしまい、
          //   店舗によってはL列でも文字が切れる事例（東京リトル等）が見つかった。根本対応として
          //   standardizeInvoiceSenderInfoBox_20261026()で送付元情報ボックスに折り返し表示
          //   （setWrap）を設定したため、文字が右にはみ出すこと自体がなくなり、結合範囲の右端
          //   （K列＝11列目）を超えて表示されることがなくなった。はみ出し用の余白が不要になったため、
          //   印刷範囲の最低ラインもそのままK列（11列目）に縮小した。
          //   ★2026/10/26再修正その2: 上記の「結合＋折り返し」デザインがユーザーの意向と異なった
          //   ため、rebuildInvoiceSenderInfoBoxUnifiedFrame_20261026()でデザインを作り直し、
          //   折り返し表示をやめて再び「はみ出し表示」に戻した（枠線もG〜K列単体ではなく
          //   A〜H列の統一枠に変更）。はみ出し表示に戻った以上、店舗ごとの列幅・フォントサイズの
          //   違いにより必要なはみ出し量が変わる問題が再発するため、印刷範囲の右端は再度
          //   余裕を持ったM列（13列目）に戻す。
          const MIN_PRINT_RANGE_LAST_COL = 13; // M列（はみ出し表示に戻したため、再び余裕を持たせる）
          const lastCol = Math.max(sheet.getLastColumn(), MIN_PRINT_RANGE_LAST_COL);
          if (lastCol > 0 && endRow >= 1) {
            exportRange = `A1:${_colToLetter(lastCol)}${endRow}`;
          }
        }
      } catch(err) {
        console.error(`印刷範囲の計算エラー（範囲指定なしで印刷します）: ${shopName} / ${err.toString()}`);
      }
    }

    // ★2026/10/25追加（項目39）: 単日印刷モードの場合、下の「カレンダー部分」を一時的に
    //   非表示にする。非表示にした場合は、PDF化が成功しても失敗しても、finallyで必ず
    //   元の表示状態（今月分は表示・来月分バッファは非表示）へ戻す。
    //   ★2026/10/25修正: 店舗マスタG列（店舗ごとの個別設定）を参照するよう変更。
    //   ★2026/10/25再修正（ユーザー要望）: 当初は「対象日の行」と「今月合計」行だけを
    //   残す設計だったが、対象日の金額はすでに上の納品書部分（印刷用サマリーボックス）に
    //   表示されており、下のカレンダー部分には対象日の行も今月合計も一切不要とのことで、
    //   商品見出し行（headerRowNum）から今月合計の予約行（totalsRow）までを丸ごと
    //   非表示にする方式に変更した。_findInvoiceDateRowによる対象日の行の検索は、
    //   「その日のデータが本当にこのタブに存在するか」の安全確認として残してある
    //   （見つからない場合は、何か想定外の状態＝念のため今月分全体の印刷にフォールバックする）。
    const singleDayPrintMode = (printModeMap[shopName] || "").trim() === "SINGLE_DAY";
    let rowsWereHidden = false;
    if (singleDayPrintMode && layout && dataStartRow !== null && totalsRow !== null) {
      try {
        const targetRow = _findInvoiceDateRow(sheet, layout, dateStr);
        if (targetRow === -1) {
          console.error(`単日印刷モード: ${shopName}の${dateStr}に該当する行が見つからなかったため、このタブは今月分全体を印刷します。`);
        } else {
          const headerRowNum = layout.headerRowIdx + 1;
          if (totalsRow >= headerRowNum) {
            sheet.hideRows(headerRowNum, totalsRow - headerRowNum + 1);
            rowsWereHidden = true;
          }
        }
      } catch(err) {
        console.error(`単日印刷モードの行非表示でエラー（今月分全体を印刷します）: ${shopName} / ${err.toString()}`);
      }
    }

    // ★2026/10/25修正（項目39・実地確認で発覚した不具合の修正）: _exportSheetAsPdfは
    //   UrlFetchApp.fetchでスプレッドシートのPDFエクスポート専用URLを直接叩く方式のため、
    //   Apps Script側でまだ反映（コミット）されていないhideRows/showRowsの変更は
    //   このURLからは見えない。そのため上でhideRows/showRowsしてもPDFには反映されず、
    //   カレンダー部分が非表示にならないまま印刷されてしまっていた（実地確認で発覚）。
    //   PDFエクスポートの直前に明示的にflushし、行の表示状態を確実に反映させる。
    if (rowsWereHidden) SpreadsheetApp.flush();

    try {
      const blob = _exportSheetAsPdf(invoiceSs, sheet, exportRange);
      blob.setName(`${shopName}.pdf`);
      folder.createFile(blob);
      successCount++;
      console.log(`PDF生成成功: ${shopName}${rowsWereHidden ? "（単日印刷）" : ""}`);
    } catch(err) { console.error(`PDF化エラー: ${shopName} / ${err.toString()}`); failedShops.push(shopName); }
    finally {
      if (rowsWereHidden && activeYm) {
        try { _restoreInvoiceSheetRowVisibility(sheet, layout, activeYm.year, activeYm.month); }
        catch(err) { console.error(`単日印刷モード後の表示状態の復元に失敗しました: ${shopName} / ${err.toString()}`); }
      }
    }
  });

  let message = `納品書PDFを作成しました！\n\n対象: ${baseLabel} / ${dateStr}\n成功: ${successCount}店舗`;
  if (failedShops.length > 0) message += `\n失敗: ${failedShops.join(", ")}`;
  message += `\n\n保存先フォルダ:\n${folder.getUrl()}`;

  console.log(message);

  return { status: "success", message, folderUrl: folder.getUrl(), successCount, failedShops };
}

function _exportSheetAsPdf(ss, sheet, range) {
  const ssId    = ss.getId();
  const sheetId = sheet.getSheetId();
  let url = `https://docs.google.com/spreadsheets/d/${ssId}/export` +
    `?format=pdf` + `&gid=${sheetId}` + `&size=A4` + `&portrait=true` + `&fitw=true` +
    `&sheetnames=false&printtitle=false&pagenumbers=false` + `&gridlines=false` + `&fzr=false` +
    `&top_margin=0.5&bottom_margin=0.5&left_margin=0.5&right_margin=0.5`;

  if (range) url += `&range=${encodeURIComponent(range)}`;

  const token = ScriptApp.getOAuthToken();
  const maxRetries = 3;
  let delay = 1500;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const response = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
    const code = response.getResponseCode();

    if (code === 200) return response.getBlob();

    if (code === 429 && attempt < maxRetries) {
      console.log(`PDFエクスポートがレート制限(429)のため再試行します（${attempt}回目、${delay}ms待機）: ${sheet.getName()}`);
      Utilities.sleep(delay);
      delay *= 2;
      continue;
    }

    throw new Error(`PDFエクスポート失敗（HTTP ${code}）: ` + response.getContentText().slice(0, 200));
  }
}

function _getOrCreatePrintFolder(config, deliveryBase, dateStr, baseLabel) {
  const folderIdKey = deliveryBase === "kouenji" ? "PRINT_FOLDER_ID_KOUENJI" : "PRINT_FOLDER_ID_BABA";
  const rootFolderId = config[folderIdKey] || "";

  let rootFolder;
  if (rootFolderId) {
    try { rootFolder = DriveApp.getFolderById(rootFolderId); }
    catch(err) { console.error(`フォルダIDが無効です（${folderIdKey}）: ${err.toString()}。自分のドライブに代替フォルダを作成します。`); }
  }

  if (!rootFolder) {
    const FALLBACK_NAME = "納品書印刷PDF";
    const folders = DriveApp.getFoldersByName(FALLBACK_NAME);
    rootFolder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FALLBACK_NAME);
  }

  const subFolderName = `${dateStr}_${baseLabel}`;
  const subFolders = rootFolder.getFoldersByName(subFolderName);
  if (subFolders.hasNext()) return subFolders.next();
  return rootFolder.createFolder(subFolderName);
}

// ★2026/10/25追加（単日印刷モードのテスト中にユーザーが発見・緊急対応）: 納品書ファイルの
//   一部店舗タブで、上部の「印刷用サマリーボックス」内に#REF!エラーが出ているのを発見。
//   調査の結果、このサマリーボックスはcode.gs側が生成・管理している部分ではなく（検索しても
//   該当の生成ロジックは存在しない）、過去に手動で組まれたと見られるVLOOKUP数式が、備考列より
//   右にあった旧設計の列（今は削除済み。_writeMonthlyTotalSummaryのコメント参照）を今も
//   参照し続けていたために発生していたと判明。
//   影響があったのは全55タブ中、以下の3店舗のみ（他のタブは別の仕組み・別の数式を使っており
//   影響なし）。さらに、この3店舗ともに、エラーになっているセルは同じサマリーボックス内の
//   別の行（正しい「合計」「税込み」がすでに表示されている行）と完全に重複する内容だったため、
//   数式を直す（別の列を指すよう修正する）のではなく、この余分な重複行を削除するだけで対応する
//   方針とした（情報は失われず、画面・印刷のどちらもすっきりする）。
//   1回限りの手動実行専用。実行前に対象セルの内容が調査時点と一致するか確認してから削除する
//   （シート側が調査後に変更されていた場合は、安全のためそのセルはスキップしログに残す）。
function fixInvoiceSummaryBoxRefErrors_20261025() {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);

  // 各セルについて、[シート名, セルA1表記, 想定される現在の内容（数式 or 固定値）] を指定。
  // 想定と一致した場合のみ内容をクリアする（安全確認）。
  const targets = [
    { shop: "3deux1",       cell: "C10", expectValue:   "小計" },
    { shop: "3deux1",       cell: "D10", expectFormula: "=VLOOKUP(B1,'3deux1'!A15:G45,7)" },
    { shop: "3deux1",       cell: "C11", expectValue:   "税込み" },
    { shop: "3deux1",       cell: "D11", expectFormula: "=VLOOKUP(B1,'3deux1'!A15:G45,8)" },
    { shop: "ヒュバマトカ",  cell: "D15", expectFormula: "=VLOOKUP(B1,'ヒュバマトカ'!A20:K50,12)" },
    { shop: "ヒュバマトカ",  cell: "D16", expectFormula: "=VLOOKUP(B1,'ヒュバマトカ'!A20:K50,13)" },
    { shop: "THE TUCK INN", cell: "C11", expectFormula: "=VLOOKUP(B1,'THE TUCK INN'!A18:G48,8)" },
    { shop: "THE TUCK INN", cell: "E11", expectFormula: "=B11*C11" },
  ];

  const results = [];
  const sheetCache = {};

  targets.forEach(({ shop, cell, expectValue, expectFormula }) => {
    let sheet = sheetCache[shop];
    if (sheet === undefined) {
      sheet = invoiceSs.getSheetByName(shop) || null;
      sheetCache[shop] = sheet;
    }
    if (!sheet) { results.push(`${shop}!${cell}: タブが見つかりません（スキップ）`); return; }

    const range = sheet.getRange(cell);
    const currentFormula = range.getFormula();
    const currentValue   = range.getValue();

    let matches = false;
    if (expectFormula !== undefined) {
      matches = (currentFormula === expectFormula);
    } else if (expectValue !== undefined) {
      matches = (!currentFormula && String(currentValue) === expectValue);
    }

    if (!matches) {
      results.push(`${shop}!${cell}: 調査時点の内容と一致しないためスキップしました（現在の内容: formula="${currentFormula}" value="${currentValue}"）`);
      return;
    }

    range.clearContent();
    results.push(`${shop}!${cell}: クリアしました（元の内容: ${expectFormula || expectValue}）`);
  });

  const message = "#REF!修復結果（一度限りの実行）:\n\n" + results.join("\n");
  console.log(message);
  _safeAlert(message);
}

// ★2026/10/31整理: 送付元情報ボックスのデザインは項目41→45→46→47と複数回作り直されており、
//   当時の試行錯誤だったformatInvoiceSenderInfoBox_20261025()（結合＋罫線のみの初期版）と
//   standardizeInvoiceSenderInfoBox_20261026()（結合＋折り返し版。ユーザーから「美しくない」と
//   撤回された）は、いずれも最終的に下記rebuildInvoiceSenderInfoBoxUnifiedFrame_20261026()の
//   デザインに置き換えられ、実行済み・用済みのため削除（2026-10-31）。現在有効なのは
//   rebuildInvoiceSenderInfoBoxUnifiedFrame_20261026()のみ。

/**
 * 【一度限りの手動実行専用】standardizeInvoiceSenderInfoBox_20261026()のデザインを置き換える。
 *
 * 背景: 上記standardizeInvoiceSenderInfoBox_20261026()（G1:K1〜G5:K5を結合＋折り返し表示＋
 * その範囲だけの枠線）を全店舗に適用した結果、ユーザーから「美しくない」との指摘を受けた。
 * ユーザー自身がヘンリー自由が丘タブを手動編集して理想のデザインを示してくれたため、それを
 * 元に以下のデザインへ作り直す（この関数が旧関数を置き換えるものであり、旧関数は今後
 * 実行しないこと）：
 *   1. 送付元情報（5行）はG列のみに入力し、結合しない・折り返しもしない（＝はみ出し表示に戻す）。
 *      standardizeInvoiceSenderInfoBox_20261026()で結合済みの店舗は結合を解除する。
 *   2. 枠線は「送付元情報ボックス」単体（G1:K5）ではなく、価格表部分と送付元情報部分を
 *      まとめて囲む「ひとつの統一された枠」とする。左端はA列・上端は1行目で固定、右端は
 *      H列で固定、下端はその店舗の実際の内容（A〜F列）が終わる行（店舗ごとに異なるため
 *      自動検出・送付元情報の5行分は最低確保）。既存の内部の罫線（各店舗の見出し行の
 *      区切り線など）には触れず、外周のみを設定する。
 *   3. 「納品書」見出し（A1）はフォントサイズ12・太字・中央揃えに統一する（既に入っていた
 *      店舗・前回の実行で追加された店舗のどちらも、まだこのスタイルが入っていないため
 *      対象にする）。
 *
 * 安全のため、G1:K5の内容が標準の5行以外を含む店舗（前回同様に手入力の特殊な内容がある
 * 店舗）は、枠線の再構成をスキップする（見出しの設定は内容次第で別途判定）。
 * ※この関数は再実行しても安全なように作ってある（既にこのデザインになっている店舗に対しても、
 *   一度解除してから同じ内容を再設定するだけなので、重ねて実行しても結果は変わらない）。
 */
function rebuildInvoiceSenderInfoBoxUnifiedFrame_20261026() {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const sheets = invoiceSs.getSheets();

  const EXCLUDE_SHEET_NAMES = new Set([
    "週次配送まとめ", "一覧", "発注履歴", "過去データ",
    "★FLATbakery高円寺", "シート51", "シート3", "シート7", "シート6"
  ]);

  const EXPECTED_LINES = [
    "パンとコーヒー 馬場FLAT",
    "03-6205-5443",
    "169-0072",
    "東京都新宿区大久保3-10-1",
    "オレンジコート内"
  ];
  const BOX_FIRST_ROW   = 1;
  const BOX_COL         = 7;   // G列
  const BOX_WIDTH       = 5;   // G〜K列（旧デザインの結合・枠線を解除する対象範囲）
  const BOX_LAST_ROW    = BOX_FIRST_ROW + EXPECTED_LINES.length - 1; // 5行目
  const FRAME_LAST_COL  = 8;   // H列（新デザインの統一枠の右端）
  const SCAN_LAST_ROW   = 40;  // 内容の最終行を探す際の走査範囲（A〜F列、1〜40行目）
  const TITLE_TEXT       = "納品書";
  const BLANK_A1_VALUES = new Set(["", "\\", "　", " ", "　", "\n"]);

  let boxUpdatedCount = 0, boxSkippedCount = 0;
  let titleUpdatedCount = 0, titleSkippedCount = 0;
  const boxUpdatedShops = [];
  const boxSkippedDetails = [];
  const titleSkippedDetails = [];

  sheets.forEach(sheet => {
    const shopName = sheet.getName();
    if (EXCLUDE_SHEET_NAMES.has(shopName)) return;

    try {
      // --- 送付元情報の内容チェック（標準の5行以外が含まれていないか） ---
      const existing = sheet.getRange(BOX_FIRST_ROW, BOX_COL, EXPECTED_LINES.length, BOX_WIDTH).getValues();
      const flatExisting = existing.flat().map(v => String(v || "").trim()).filter(v => v !== "");
      const allowedValues = new Set(EXPECTED_LINES);
      const hasUnexpected = flatExisting.some(v => !allowedValues.has(v));

      if (hasUnexpected) {
        boxSkippedCount++;
        boxSkippedDetails.push(`${shopName}: G1:K5に標準の5行以外の内容があるため安全のため枠線の再構成をスキップ（${flatExisting.join(" / ")}）`);
      } else {
        // 既存の結合を解除（standardizeInvoiceSenderInfoBox_20261026()で結合済みのケースに対応。
        // 既に結合されていない場合は何もしない＝再実行しても安全）
        for (let i = 0; i < EXPECTED_LINES.length; i++) {
          const rowRange = sheet.getRange(BOX_FIRST_ROW + i, BOX_COL, 1, BOX_WIDTH);
          if (rowRange.isPartOfMerge()) rowRange.breakApart();
        }
        // G列のみに値を再設定し、H〜K列は空にする（結合せず・はみ出し表示に戻す）
        sheet.getRange(BOX_FIRST_ROW, BOX_COL, EXPECTED_LINES.length, 1).setValues(EXPECTED_LINES.map(l => [l]));
        sheet.getRange(BOX_FIRST_ROW, BOX_COL + 1, EXPECTED_LINES.length, BOX_WIDTH - 1).clearContent();

        // 旧デザイン（G1:K5の折り返し表示・その範囲だけの枠線）を解除
        const oldBoxRange = sheet.getRange(BOX_FIRST_ROW, BOX_COL, EXPECTED_LINES.length, BOX_WIDTH);
        oldBoxRange.setWrap(false);
        oldBoxRange.setBorder(false, false, false, false, null, null);

        // 内容の最終行を検出。
        // ★2026/10/26バグ修正: 当初はA〜F列を単純に1〜40行目まで走査していたが、この範囲には
        //   「送付元情報ボックス（上部の納品書サマリー）」だけでなく、その下にある「カレンダー
        //   部分（日付ごとの注文明細表）」まで含まれてしまっていた。カレンダー部分は日付列
        //   （A列）がほぼ毎日分埋まっているため、ほぼ全店舗で統一枠の下端がカレンダー部分の
        //   途中まで伸びてしまい、スプレッドシートを直接開くと罫線が乱れて見える不具合が
        //   発生した（3deux1タブでユーザーが発見。単日印刷モードの店舗はカレンダー部分を
        //   印刷直前に非表示にするためPDF自体は無事だったが、単日印刷モードでない店舗は
        //   この余分な罫線がそのままPDFにも印刷されてしまっていた可能性が高い。発覚後、
        //   fixInvoiceSenderInfoFrameOverreach_20261026()で既存店舗分は修正済み）。
        //   修正後は`_analyzeInvoiceSheet()`でカレンダー部分の見出し行を特定し、その手前
        //   までの範囲だけを走査することで、送付元情報ボックス本来の範囲に限定する
        //   （レイアウト検出に失敗した場合のみ、安全側として従来の1〜40行目走査にフォールバック）。
        const layoutForFrame = _analyzeInvoiceSheet(sheet);
        const scanCeilingRow = layoutForFrame
          ? Math.max(BOX_LAST_ROW, layoutForFrame.headerRowIdx) // headerRowIdxは0始まりのため、1始まりでの「見出し行の1つ手前」に相当
          : SCAN_LAST_ROW; // レイアウト検出失敗時のみ、安全側として旧ロジックにフォールバック
        const scanValues = sheet.getRange(1, 1, scanCeilingRow, 6).getValues();
        let lastContentRow = 0;
        for (let r = 0; r < scanValues.length; r++) {
          const rowHasContent = scanValues[r].some(v => String(v || "").trim() !== "");
          if (rowHasContent) lastContentRow = r + 1;
        }
        const frameLastRow = Math.max(lastContentRow, BOX_LAST_ROW);

        // 新デザイン：価格表＋送付元情報をまとめて囲む「ひとつの統一された枠」（A1:H{frameLastRow}）。
        // 既存の内部の罫線（各店舗の見出し行の区切り線など）には触れず、外周のみを設定する。
        const frameRange = sheet.getRange(BOX_FIRST_ROW, 1, frameLastRow - BOX_FIRST_ROW + 1, FRAME_LAST_COL);
        frameRange.setBorder(true, true, true, true, null, null, "black", SpreadsheetApp.BorderStyle.SOLID);

        boxUpdatedCount++;
        boxUpdatedShops.push(shopName);
      }

      // --- 「納品書」見出し（A1）：値の設定＋スタイル統一（フォントサイズ12・太字・中央揃え） ---
      const a1Range = sheet.getRange(1, 1);
      const a1Value = String(a1Range.getValue() || "");
      const a1Trimmed = a1Value.trim();
      if (a1Trimmed === TITLE_TEXT || BLANK_A1_VALUES.has(a1Value) || BLANK_A1_VALUES.has(a1Trimmed)) {
        if (a1Trimmed !== TITLE_TEXT) a1Range.setValue(TITLE_TEXT);
        a1Range.setFontSize(12).setFontWeight("bold").setHorizontalAlignment("center");
        titleUpdatedCount++;
      } else {
        titleSkippedCount++;
        titleSkippedDetails.push(`${shopName}: A1に別の内容（${a1Trimmed}）が入っているため見出し設定をスキップ`);
      }
    } catch (err) {
      boxSkippedCount++;
      boxSkippedDetails.push(`${shopName}: エラーのためスキップ（${err.toString()}）`);
    }
  });

  const message =
    `送付元情報ボックス デザイン再修正（統一枠・はみ出し表示に戻す／一度限りの実行・2026-10-26）:\n\n` +
    `【枠線の再構成】対応: ${boxUpdatedCount}店舗 / スキップ: ${boxSkippedCount}店舗\n` +
    `【「納品書」見出し】設定・スタイル適用: ${titleUpdatedCount}店舗 / スキップ: ${titleSkippedCount}店舗\n\n` +
    `対応した店舗:\n${boxUpdatedShops.join("、")}`;
  console.log(message + "\n\n枠線のスキップ詳細:\n" + boxSkippedDetails.join("\n") +
    "\n\n見出しのスキップ詳細:\n" + titleSkippedDetails.join("\n"));
  _safeAlert(message);
}

// ★2026/10/31整理: 以下2つの1回限りの手動実行専用関数は、いずれも実行完了・修正確認済みのため
//   削除（2026-10-31）。経緯・修正内容はstatus.mdの項目47・48に記録済み。
//   - fixInvoiceSenderInfoFrameOverreach_20261026: rebuildInvoiceSenderInfoBoxUnifiedFrame_20261026()の
//     下端検出バグにより、既存店舗分で統一枠がカレンダー部分まで伸びてしまっていたのを修正
//     （根本バグ自体はrebuildInvoiceSenderInfoBoxUnifiedFrame_20261026()側で修正済みのため、
//     今後同関数を実行しても正しい範囲になる＝このパッチの出番は二度とない）。
//   - fixInvoiceTotalTaxColumnPosition_20261026: 印刷用サマリーボックスの「合計」「税込み」行で、
//     金額が「計」列ではなく一つ左の「数」列に表示されてしまう、11店舗・延べ12箇所の
//     レガシー数式構造バグを修正。

/**
 * 【一度限りの手動実行専用】印刷用サマリーボックスの、実際の内容より下に離れて残っている
 * 不要な罫線（下線）を消す。
 *
 * 背景: 3deux1・ヒュバマトカの2店舗タブは、過去のレイアウト変更（備考欄より右の旧列を削除した際の名残り。
 * 項目40の#REF!修正と同じ経緯）により、ボックスの内容が実際に終わる行のすぐ下に正しい閉じ罫線がある一方、
 * さらに数行下に、空白行を挟んで昔のボックスの下端だった罫線だけが取り残されている。単日印刷でその下のカレンダー部分を
 * 丸ごと非表示にするようになったことで、このページ下端に浮いた横線が目立つようになった。
 * 全55店舗タブを機械的に調査した結果、この「内容から離れた位置に罫線だけが残っている」パターンに一致したのは
 * 3deux1・ヒュバマトカの2店舗のみ（対象行はすべて空白セルであることを確認済み）。
 *
 * 安全のため、実行時点で対象行が調査時点と同じく完全に空白の場合のみ、その行の下罫線だけを消す
 * （セルの値や他の罫線・書式には触れない）。空白でなければ安全のためスキップする。
 */
function removeStrayInvoiceSummaryBoxBorder_20261025() {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);

  // 事前調査で特定した対象: シート名・対象行・列範囲（1始まり、lastColは含む）
  const TARGETS = [
    { sheet: "3deux1",       row: 11, firstCol: 1, lastCol: 7 },  // A11:G11
    { sheet: "ヒュバマトカ", row: 16, firstCol: 1, lastCol: 11 }  // A16:K16
  ];

  let fixedCount = 0;
  let skippedCount = 0;
  const fixedDetails = [];
  const skippedDetails = [];

  TARGETS.forEach(t => {
    try {
      const sheet = invoiceSs.getSheetByName(t.sheet);
      if (!sheet) {
        skippedCount++;
        skippedDetails.push(`${t.sheet}: シートが見つからないためスキップ`);
        return;
      }
      const numCols = t.lastCol - t.firstCol + 1;
      const range = sheet.getRange(t.row, t.firstCol, 1, numCols);
      const values = range.getValues()[0];
      const allBlank = values.every(v => v === "" || v === null || v === undefined);
      if (!allBlank) {
        skippedCount++;
        skippedDetails.push(`${t.sheet}: ${t.row}行目に値が入っているため安全のためスキップ（調査時点と状態が異なります）`);
        return;
      }
      // 下罫線だけを消す（他の罫線・セルの値や書式には触れない）
      range.setBorder(null, null, false, null, null, null);
      fixedCount++;
      fixedDetails.push(`${t.sheet}: ${t.row}行目の余分な下罫線を解除しました`);
    } catch (err) {
      skippedCount++;
      skippedDetails.push(`${t.sheet}: エラーのためスキップ（${err.toString()}）`);
    }
  });

  const message = `印刷用サマリーボックスの余分な罫線の解除（一度限りの実行）:\n\n` +
    `対応: ${fixedCount}件\n${fixedDetails.join("\n")}\n\n` +
    `スキップ: ${skippedCount}件\n${skippedDetails.join("\n")}`;
  console.log(message);
  _safeAlert(message);
}

// ★2026/10/31整理: 六本木コーヒー・六本木コーヒー晴海店の商品名変更事故（楕円パン2商品）の
//   復元用関数restoreRoppongiCoffeeOvalBreadHistory_20261028()は、結局ユーザーが復元値一覧を
//   もとに手動でライブシートへ直接入力する形で対応したため、一度も実行されずに用済みとなり削除
//   （2026-10-31）。中身は当時の事故に特化したハードコードの復元データのため再利用性もない。
//   復元した内容自体の経緯はstatus.mdの項目49に記録済み。

function checkInvoiceTabsIntegrity() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);
  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { console.error("店舗マスタが見つかりません"); return; }
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);

  const masterData = masterSheet.getDataRange().getValues();
  const missingShops = [];

  for (let i = 1; i < masterData.length; i++) {
    const shopName = String(masterData[i][2] || "").trim();
    if (!shopName) continue;
    if (!invoiceSs.getSheetByName(shopName)) missingShops.push(shopName);
  }

  const props = PropertiesService.getScriptProperties();
  const prevListRaw = props.getProperty("MISSING_INVOICE_TABS") || "[]";
  let prevList = [];
  try { prevList = JSON.parse(prevListRaw); } catch(e) { prevList = []; }

  const newlyMissing = missingShops.filter(name => !prevList.includes(name));

  if (newlyMissing.length > 0) {
    const msg = `⚠️【納品書タブ不整合（新規）】\n以下の店舗のタブが新たに見つからなくなりました（タブ名変更・削除の可能性）:\n\n${newlyMissing.join("\n")}`;
    try {
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
        method: "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + (config["LINE_TOKEN"] || "") },
        payload: JSON.stringify({ to: config["NOTIFY_USER_ID"] || "", messages: [{ type: "text", text: msg }] })
      });
    } catch(err) { console.error("タブ不整合通知の送信に失敗: " + err.toString()); }
  }

  props.setProperty("MISSING_INVOICE_TABS", JSON.stringify(missingShops));
  console.log(`タブ整合性チェック完了。不整合: ${missingShops.length}件（新規: ${newlyMissing.length}件）\n${missingShops.join("\n")}`);
}

function _getOrCreateInvoiceHistorySheet(invoiceSs, headerRow) {
  let sheet = invoiceSs.getSheetByName(INVOICE_HISTORY_SHEET_NAME);
  if (!sheet) {
    sheet = invoiceSs.insertSheet(INVOICE_HISTORY_SHEET_NAME);
    if (headerRow && headerRow.length > 0) {
      sheet.getRange(1, 1, 1, headerRow.length).setValues([headerRow]);
      sheet.getRange(1, 1, 1, headerRow.length).setFontWeight("bold").setBackground("#f3f4f6");
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

function _appendRowsToInvoiceHistory(rows) {
  if (!rows || rows.length === 0) return;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const historySheet = ss.getSheetByName("注文履歴");
  const headerRow = historySheet ? historySheet.getRange(1, 1, 1, historySheet.getLastColumn()).getValues()[0] : [];

  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const sheet = _getOrCreateInvoiceHistorySheet(invoiceSs, headerRow);
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function _updateInvoiceHistoryStatus(orderId, newStatus) {
  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const sheet = invoiceSs.getSheetByName(INVOICE_HISTORY_SHEET_NAME);
  if (!sheet) return;

  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return;

  const statusColIdx = 14;
  let updated = false;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === orderId) { sheet.getRange(i + 1, statusColIdx + 1).setValue(newStatus); updated = true; }
  }
  if (updated) console.log(`発注履歴タブのステータス更新: ${orderId} → ${newStatus}`);
}

function _filterInvoiceHistorySheetByMonth(sheet, targetMonthStr, keepMatching) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const numCols = sheet.getLastColumn();
  const data = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  const deliveryDateColIdx = 5;

  const rowsToKeep = data.filter(row => {
    const rawDate = row[deliveryDateColIdx];
    const dateStr = rawDate instanceof Date ? Utilities.formatDate(rawDate, "Asia/Tokyo", "yyyy-MM-dd") : String(rawDate || "").trim().replace(/\//g, "-"); // 「2027/01/08」形式の文字列でも判定できるようにそろえる
    const monthStr = dateStr.slice(0, 7);
    const isMatch = (monthStr === targetMonthStr);
    return keepMatching ? isMatch : !isMatch;
  });

  sheet.getRange(2, 1, lastRow - 1, numCols).clearContent();
  if (rowsToKeep.length > 0) sheet.getRange(2, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);
}

// ★2026/09/18追加: 「注文履歴」シートには削除・アーカイブの仕組みが一切なく、運用開始以来
//   蓄積し続けている（2026/09時点で1200件超）。getHistory・getOrderedDates・週次まとめ・
//   日次サマリー・自動印刷など、このシートを読むほぼすべての処理が「シート全体を読み込む」
//   コストを毎回支払っており、データが増えるほど遅くなる根本原因になっている
//   （項目18〜19・24で対応した速度改善はいずれも対症療法で、この根本要因自体は未解消だった）。
//   配送日が一定期間より前の注文行を、同じスプレッドシート内の別シート「注文履歴_アーカイブ」へ
//   移すことで、「注文履歴」自体を常に直近分だけの小さいサイズに保つ。
//   ・区切り: 配送日が「今日からORDER_HISTORY_ARCHIVE_RETENTION_DAYS日より前」の行が対象。
//     発注アプリのキャンセル期限は配送日の3日前まで、週次まとめは直近7日、日次サマリーは
//     明後日分のみ、印刷も指定日のみを見ており、いずれもこの区切りより前のデータを
//     必要としないことを確認済み（唯一`backfillInvoiceHistoryToCurrentInvoiceFile`だけは
//     「注文履歴」全件を対象にしていたが、アーカイブ後は直近分のみの再転記になる想定でユーザー承認済み）。
//   ・読み取れない／壊れた納品日の行は、誤って消さないよう安全側に倒して「注文履歴」に残す。
//   ・複数回同時に走って処理が競合しないよう、LockServiceで排他制御する。
// ★2026/10/25修正: 「注文履歴」タブ（発注アプリの注文履歴タブ・getHistory等が参照する
//   ライブ側シート）の保持日数を40日→62日に変更。ユーザーから「前月の合計を確認したいが、
//   今日から数えて何日前かという区切りだと、月のどの時点かによっては前月を全部見られない」
//   という相談があり、「今月＋前月まるごと」を常にカバーできる日数として62日
//   （31日＋31日の最悪ケースでも足りる、月をまたいで最大2ヶ月分を保証する値）に変更した。
//   2026-09-18時点の実測（約1248行／約81日分→15行/日程度）から逆算すると、40日→62日化で
//   「注文履歴」の行数はおおよそ+300〜350行程度（合計で1000〜1100行程度）に増える見込みだが、
//   この程度の行数であればGoogle Sheets単体でも軽く、かつgetHistory/getProducts等は項目18〜19で
//   既にキャッシュ化済みのため、体感速度への影響はごく小さいと判断。アーカイブ先
//   （「注文履歴_アーカイブ」）には引き続き全期間分が残るため、62日より前のデータも
//   スプレッドシートを直接開けば確認可能（アプリの注文履歴タブからは62日分のみ閲覧可能）。
const ORDER_HISTORY_ARCHIVE_RETENTION_DAYS = 62;
const ORDER_HISTORY_ARCHIVE_SHEET_NAME     = "注文履歴_アーカイブ";

function archiveOldOrderHistory() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("archiveOldOrderHistory: 他の処理が実行中のため今回はスキップしました。");
    return;
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const historySheet = ss.getSheetByName("注文履歴");
    if (!historySheet) { console.error("archiveOldOrderHistory: 注文履歴シートが見つかりません"); return; }

    const lastRow = historySheet.getLastRow();
    const lastCol = historySheet.getLastColumn();
    if (lastRow < 2) { console.log("archiveOldOrderHistory: 注文履歴にデータがありません。"); return; }

    const headerRow = historySheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const data      = historySheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

    const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
    const tp       = todayStr.split("-");
    const today    = new Date(parseInt(tp[0]), parseInt(tp[1]) - 1, parseInt(tp[2]));
    const cutoff   = new Date(today);
    cutoff.setDate(cutoff.getDate() - ORDER_HISTORY_ARCHIVE_RETENTION_DAYS);

    const rowsToKeep    = [];
    const rowsToArchive = [];

    data.forEach(row => {
      const rawDate = row[5]; // F列: 納品日
      let deliveryDateStr;
      if (rawDate instanceof Date) {
        deliveryDateStr = Utilities.formatDate(rawDate, "Asia/Tokyo", "yyyy-MM-dd");
      } else {
        deliveryDateStr = String(rawDate || "").trim();
      }

      const dp = deliveryDateStr.split("-");
      if (dp.length !== 3) { rowsToKeep.push(row); return; } // 読み取れない行は安全側で残す

      const rowDate = new Date(parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2]));
      if (isNaN(rowDate.getTime()) || rowDate >= cutoff) {
        rowsToKeep.push(row);
      } else {
        rowsToArchive.push(row);
      }
    });

    if (rowsToArchive.length === 0) {
      console.log(`archiveOldOrderHistory: ${ORDER_HISTORY_ARCHIVE_RETENTION_DAYS}日より前の注文はありませんでした（対象0件）。`);
      return;
    }

    let archiveSheet = ss.getSheetByName(ORDER_HISTORY_ARCHIVE_SHEET_NAME);
    if (!archiveSheet) {
      archiveSheet = ss.insertSheet(ORDER_HISTORY_ARCHIVE_SHEET_NAME);
      archiveSheet.getRange(1, 1, 1, headerRow.length).setValues([headerRow]);
      archiveSheet.getRange(1, 1, 1, headerRow.length).setFontWeight("bold").setBackground("#f3f4f6");
    }

    archiveSheet.getRange(archiveSheet.getLastRow() + 1, 1, rowsToArchive.length, headerRow.length)
      .setValues(rowsToArchive);

    // 「注文履歴」側はデータ行をいったん全クリアしてから、残す分だけ書き戻す
    historySheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    if (rowsToKeep.length > 0) {
      historySheet.getRange(2, 1, rowsToKeep.length, headerRow.length).setValues(rowsToKeep);
    }

    console.log(
      `archiveOldOrderHistory完了: ${rowsToArchive.length}件を「${ORDER_HISTORY_ARCHIVE_SHEET_NAME}」へ移動、` +
      `「注文履歴」には${rowsToKeep.length}件を保持（配送日が${ORDER_HISTORY_ARCHIVE_RETENTION_DAYS}日より前の行が対象）。`
    );
  } catch(err) {
    console.error("archiveOldOrderHistoryエラー: " + err.toString());
    try {
      const ss     = SpreadsheetApp.getActiveSpreadsheet();
      const config = _getConfig(ss);
      _notifyError(config, "注文履歴アーカイブ", err.toString(), "", "");
    } catch(e2) { console.error("archiveOldOrderHistory通知エラー: " + e2.toString()); }
  } finally {
    lock.releaseLock();
  }
}

/**
 * 【一度限りの手動実行専用】保持日数を40日→62日に延長する前に、古い40日基準の
 * `archiveOldOrderHistory`（日次トリガーで自動実行され続けている）によって
 * 「注文履歴_アーカイブ」へ移されてしまった行のうち、新しい62日基準では
 * 本来「注文履歴」側に残っているべき分を、アーカイブから「注文履歴」へ復元する。
 *
 * 背景: 保持日数の変更（40→62日）はコード上の設定を書き換えるだけで、既にアーカイブへ
 * 移動済みの行を自動的に戻す仕組みではない。この62日化のコードを反映・再デプロイするまでの間も
 * 日次トリガーは引き続き動き続け、古い40日基準で対象行をアーカイブし続けてしまうため、
 * 62日化を反映した時点で「直近40〜62日の間」のデータが「注文履歴_アーカイブ」側に
 * 取り残された状態になる（例: トロワデュアン＝3deux1の場合、2026-10-25時点で
 * 「注文履歴_アーカイブ」に9/14納品分までが、「注文履歴」には9/17納品分以降しか
 * 残っていないことを確認済み）。この関数は、62日化のコードを反映・再デプロイした後に
 * 一度だけ手動実行し、アーカイブ側を新しい62日基準で読み直して、本来残っているべき分だけを
 * 「注文履歴」へ書き戻す。
 *
 * 安全のため: 日付が読み取れない行は誤って動かさないよう安全側でアーカイブに残す
 * （`archiveOldOrderHistory`と同じ考え方）。`archiveOldOrderHistory`と同じ
 * LockServiceで排他制御し、同時実行による競合を防ぐ。
 */
function restoreRecentlyArchivedOrderHistory_20261025() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log("restoreRecentlyArchivedOrderHistory_20261025: 他の処理が実行中のため今回はスキップしました。");
    _safeAlert("他の処理が実行中のため、今回はスキップしました。少し時間をおいて再実行してください。");
    return;
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const historySheet = ss.getSheetByName("注文履歴");
    const archiveSheet = ss.getSheetByName(ORDER_HISTORY_ARCHIVE_SHEET_NAME);
    if (!historySheet) {
      console.error("restoreRecentlyArchivedOrderHistory_20261025: 注文履歴シートが見つかりません");
      _safeAlert("「注文履歴」シートが見つかりませんでした。処理を中止しました。");
      return;
    }
    if (!archiveSheet) {
      console.log("restoreRecentlyArchivedOrderHistory_20261025: 「注文履歴_アーカイブ」シートがまだ無いため、復元対象はありません。");
      _safeAlert("「注文履歴_アーカイブ」シートがまだ無いため、復元対象はありませんでした。");
      return;
    }

    const archiveLastRow = archiveSheet.getLastRow();
    const archiveLastCol = archiveSheet.getLastColumn();
    if (archiveLastRow < 2) {
      console.log("restoreRecentlyArchivedOrderHistory_20261025: アーカイブにデータがありません。");
      _safeAlert("「注文履歴_アーカイブ」にデータがなかったため、復元対象はありませんでした。");
      return;
    }

    const headerRow = archiveSheet.getRange(1, 1, 1, archiveLastCol).getValues()[0];
    const data      = archiveSheet.getRange(2, 1, archiveLastRow - 1, archiveLastCol).getValues();

    const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
    const tp       = todayStr.split("-");
    const today    = new Date(parseInt(tp[0]), parseInt(tp[1]) - 1, parseInt(tp[2]));
    const cutoff   = new Date(today);
    cutoff.setDate(cutoff.getDate() - ORDER_HISTORY_ARCHIVE_RETENTION_DAYS);

    const rowsToRestore      = [];
    const rowsToKeepArchived = [];

    data.forEach(row => {
      const rawDate = row[5]; // F列: 納品日
      let deliveryDateStr;
      if (rawDate instanceof Date) {
        deliveryDateStr = Utilities.formatDate(rawDate, "Asia/Tokyo", "yyyy-MM-dd");
      } else {
        deliveryDateStr = String(rawDate || "").trim();
      }

      const dp = deliveryDateStr.split("-");
      if (dp.length !== 3) { rowsToKeepArchived.push(row); return; } // 読み取れない行は安全側でアーカイブに残す

      const rowDate = new Date(parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2]));
      if (!isNaN(rowDate.getTime()) && rowDate >= cutoff) {
        rowsToRestore.push(row); // 新しい62日基準では「注文履歴」側に残っているべき行
      } else {
        rowsToKeepArchived.push(row);
      }
    });

    if (rowsToRestore.length === 0) {
      console.log(`restoreRecentlyArchivedOrderHistory_20261025: 直近${ORDER_HISTORY_ARCHIVE_RETENTION_DAYS}日以内に該当する復元対象はありませんでした。`);
      _safeAlert(`復元対象（直近${ORDER_HISTORY_ARCHIVE_RETENTION_DAYS}日以内の注文）はありませんでした。`);
      return;
    }

    // 「注文履歴」側の末尾に復元分を追記（getHistory側は表示時に日付で並べ替えるため、追記順は問わない）
    const historyLastRow = historySheet.getLastRow();
    historySheet.getRange(historyLastRow + 1, 1, rowsToRestore.length, headerRow.length).setValues(rowsToRestore);

    // 「注文履歴_アーカイブ」側はデータ行をいったん全クリアしてから、引き続きアーカイブに残す分だけ書き戻す
    archiveSheet.getRange(2, 1, archiveLastRow - 1, archiveLastCol).clearContent();
    if (rowsToKeepArchived.length > 0) {
      archiveSheet.getRange(2, 1, rowsToKeepArchived.length, headerRow.length).setValues(rowsToKeepArchived);
    }

    // 復元直後に古いキャッシュが返らないよう、注文履歴タブのキャッシュを即座に無効化
    _bumpCacheVersion("HISTORY_CACHE_VERSION");

    const message =
      `注文履歴の復元（一度限りの実行）:\n\n` +
      `「注文履歴_アーカイブ」から「注文履歴」へ ${rowsToRestore.length}件 を復元しました。\n` +
      `「注文履歴_アーカイブ」には引き続き ${rowsToKeepArchived.length}件 を保持しています` +
      `（直近${ORDER_HISTORY_ARCHIVE_RETENTION_DAYS}日より前の行、および日付が読み取れなかった行）。`;
    console.log(message);
    _safeAlert(message);
  } catch(err) {
    console.error("restoreRecentlyArchivedOrderHistory_20261025エラー: " + err.toString());
    try {
      const ss     = SpreadsheetApp.getActiveSpreadsheet();
      const config = _getConfig(ss);
      _notifyError(config, "注文履歴の復元", err.toString(), "", "");
    } catch(e2) { console.error("restoreRecentlyArchivedOrderHistory_20261025通知エラー: " + e2.toString()); }
  } finally {
    lock.releaseLock();
  }
}

function backfillInvoiceHistoryToCurrentInvoiceFile() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const historySheet = ss.getSheetByName("注文履歴");
  if (!historySheet) { console.error("注文履歴シートが見つかりません"); return; }

  const data = historySheet.getDataRange().getValues();
  if (data.length < 2) { console.log("注文履歴にデータがありません"); return; }

  const headerRow = data[0];
  const rows      = data.slice(1);

  const invoiceSs = SpreadsheetApp.openById(INVOICE_SS_ID);
  const sheet = _getOrCreateInvoiceHistorySheet(invoiceSs, headerRow);

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  sheet.getRange(2, 1, rows.length, headerRow.length).setValues(rows);

  console.log(`発注履歴バックフィル完了: ${rows.length}件を納品書ファイルの「発注履歴」タブへ転記しました。`);
}

// ============================================================
//  ★スマホ写真アップロード機能（新LIFF「商品写真登録」用）
// ============================================================

function _isPhotoUploadAllowed(config, userId) {
  if (!userId) return false;
  const allowed = [];
  Object.keys(config).forEach(key => { if (key.startsWith("PHOTO_UPLOAD_ALLOWED_USER") && config[key]) allowed.push(config[key]); });
  return allowed.includes(userId);
}

function _extensionFromMime(mimeType) {
  if (mimeType === "image/png")  return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

function _getOrCreateProductPhotoFolder() {
  const FOLDER_NAME = "商品写真";
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(FOLDER_NAME);
}

function _upsertProductImageRow(ss, productCode, productName, croppedUrl, fileName) {
  const imageSheet = ss.getSheetByName("商品画像マスタ");
  if (!imageSheet) throw new Error("「商品画像マスタ」シートが見つかりません。");

  const data = imageSheet.getDataRange().getValues();
  let targetRow = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === productCode) { targetRow = i + 1; break; }
  }
  if (targetRow === -1) {
    const lastRow = imageSheet.getLastRow();
    imageSheet.getRange(lastRow + 1, 1, 1, 4).setValues([[productCode, productName, croppedUrl, fileName]]);
  } else {
    imageSheet.getRange(targetRow, 2, 1, 3).setValues([[productName, croppedUrl, fileName]]);
  }
}

function _handleUploadProductPhoto(e) {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);

  let body;
  try { body = JSON.parse(e.postData.contents); }
  catch (err) { return _jsonResponse({ status: "error", message: "リクエスト形式が不正です。" }); }

  const userId      = String(body.userId || "").trim();
  const productCode = String(body.productCode || "").trim();
  const imageBase64 = body.imageBase64 || "";
  const mimeType    = String(body.mimeType || "image/jpeg").trim();

  if (!_isPhotoUploadAllowed(config, userId)) {
    return _jsonResponse({ status: "error", message: "このLINEアカウントには写真登録の権限がありません。管理者にご連絡ください。" });
  }
  if (!productCode) return _jsonResponse({ status: "error", message: "商品コードが指定されていません。" });
  if (!imageBase64) return _jsonResponse({ status: "error", message: "画像データがありません。" });
  if (!_isKnownProductCode(ss, productCode)) {
    return _jsonResponse({ status: "error", message: `商品コード「${productCode}」は個別単価マスタに見つかりません。` });
  }

  try {
    const folder   = _getOrCreateProductPhotoFolder();
    const ext      = _extensionFromMime(mimeType);
    const fileName = `${productCode}.${ext}`;

    const existingFiles = folder.getFiles();
    while (existingFiles.hasNext()) {
      const f = existingFiles.next();
      const baseName = f.getName().replace(/\.[^.]+$/, "").trim();
      if (baseName === productCode) f.setTrashed(true);
    }

    const bytes = Utilities.base64Decode(imageBase64);
    const blob  = Utilities.newBlob(bytes, mimeType, fileName);
    const file  = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const fileId      = file.getId();
    const croppedUrl  = `https://lh3.googleusercontent.com/d/${fileId}=w300-h300-c`;
    const productName = _getProductNameByCode(ss, productCode);

    _upsertProductImageRow(ss, productCode, productName, croppedUrl, fileName);
    _bumpCacheVersion("PRODUCTS_CACHE_VERSION");

    console.log(`写真アップロード成功: ${productCode} (${userId})`);
    return _jsonResponse({ status: "success", productCode, productName, imageUrl: croppedUrl });
  } catch (err) {
    console.error("写真アップロードエラー: " + err.toString());
    return _jsonResponse({ status: "error", message: "アップロードに失敗しました: " + err.toString() });
  }
}

// ============================================================
//  ★新規追加: 価格改定案内の自動生成
//  個別単価マスタのJ列（新価格）が入力されている行を店舗ごとに集計し、
//  店舗別にPDFを生成 → お知らせ欄への掲載 → LINE送信先が登録されて
//  いればその店舗のグループへ一言通知、まで自動で行う。
//
//  ★2026/08 個別単価マスタ列: A配送店舗/B店舗名/C商品ID/D商品名/E備考/
//                    F卸価格(自動計算)/G卸価格個別設定/H特別価格/I特別価格期限/
//                    J新価格/K改定日/L通知済み/M最大発注数
// ============================================================
function generatePriceRevisionNotices() {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getConfig(ss);
  const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
  if (!priceSheet) { _safeAlert("個別単価マスタが見つかりません。"); return; }

  const data = priceSheet.getDataRange().getValues();

  // 店舗名 → 変更行の配列（★L列が空欄＝未通知の行だけを対象にする）
  const byShop = {};
  const todayForPrice = new Date();
  todayForPrice.setHours(0, 0, 0, 0);

  for (let i = 1; i < data.length; i++) {
    const newPrice = data[i][9]; // J列
    if (newPrice === "" || newPrice === null || newPrice === undefined) continue;

    const alreadyNotified = String(data[i][11] || "").trim(); // L列
    if (alreadyNotified) continue; // ★既に通知済みならスキップ

    const shopNameVal = String(data[i][1] || "").trim();
    const itemName     = String(data[i][3] || "").trim();
    const newPriceNum  = Number(newPrice);
    const rawRevisionDate = data[i][10]; // K列
    if (!shopNameVal || !itemName) continue;

    // ★修正: 「現行価格」は卸価格(F列・自動計算)を単純に使うのではなく、
    //   特別価格(H列)が今まさに有効なら、そちらを現行価格として扱う
    //   （発注画面側のgetProductsと同じロジックに揃える）
    const basePrice     = Number(data[i][5] || 0);  // F列
    const rowSpecialPrice = data[i][7]; // H列
    const rowExpiry        = data[i][8]; // I列
    const expiryDate = rowExpiry instanceof Date ? rowExpiry : (rowExpiry ? new Date(rowExpiry) : null);
    if (expiryDate) expiryDate.setHours(0, 0, 0, 0);
    const isSpecialValid = rowSpecialPrice !== "" && rowSpecialPrice !== null && rowSpecialPrice !== undefined
      && (!expiryDate || expiryDate >= todayForPrice);
    const oldPrice = isSpecialValid ? Number(rowSpecialPrice) : basePrice;

    if (!byShop[shopNameVal]) byShop[shopNameVal] = [];
    byShop[shopNameVal].push({
      itemName, oldPrice, newPrice: newPriceNum,
      revisionDateLabel: rawRevisionDate instanceof Date
        ? Utilities.formatDate(rawRevisionDate, "Asia/Tokyo", "yyyy/MM/dd")
        : String(rawRevisionDate || "").trim(),
      rowIndex: i + 1 // ★通知後にL列を埋めるためのシート行番号
    });
  }

  if (Object.keys(byShop).length === 0) {
    _safeAlert("新規に通知が必要な行が見つかりませんでした（すべて通知済み、または新価格の入力がありません）。");
    return;
  }

  const shopNames = Object.keys(byShop);
  if (shopNames.length === 0) {
    _safeAlert("個別単価マスタの「新価格（改定後）」列に入力がある行が見つかりませんでした。対象商品がありません。");
    return;
  }

  const masterSheet = ss.getSheetByName("店舗マスタ");
  const masterData  = masterSheet ? masterSheet.getDataRange().getValues() : [];
  const shopInfoByName = {};
  for (let i = 1; i < masterData.length; i++) {
    const name = String(masterData[i][2] || "").trim();
    if (!name) continue;
    shopInfoByName[name] = {
      shopCode:   String(masterData[i][0] || "").trim(),
      lineTarget: _normalizeLineTargetId(masterData[i][11]) // L列: LINE送信先ID（★2026/11/12変更: 旧F列から移動）。"なし"等の無効値は空欄扱い（★2026/11/13）
    };
  }

  const FOLDER_NAME = "価格改定案内PDF";
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  const folder  = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
  const timestamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyyMMdd-HHmm");

  const scratchSheet = _getOrCreateScratchNoticeSheet(ss);

  let successCount = 0;
  const skippedShops     = [];
  const lineSentShops    = [];
  const lineSkippedShops = [];

  shopNames.forEach(shopNameVal => {
    const info = shopInfoByName[shopNameVal];
    if (!info || !info.shopCode) { skippedShops.push(shopNameVal + "（店舗マスタに未登録）"); return; }

    const items = byShop[shopNameVal];
    _writePriceRevisionContent(scratchSheet, shopNameVal, items);
    SpreadsheetApp.flush();

    let blob;
    try {
      blob = _exportSheetAsPdf(ss, scratchSheet);
    } catch(err) {
      console.error(`価格改定PDF作成エラー: ${shopNameVal} / ${err.toString()}`);
      skippedShops.push(shopNameVal + "（PDF化失敗）");
      return;
    }
    blob.setName(`${shopNameVal}_価格改定案内_${timestamp}.pdf`);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const url = file.getUrl();

    try { _addAnnouncementForShop(ss, info.shopCode, url); }
    catch(err) { console.error(`お知らせ登録エラー: ${shopNameVal} / ${err.toString()}`); }

    // ★新規追加: 通知済みとしてK列に記録（次回以降スキップされる）
    const notifiedTimestamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd HH:mm");
    items.forEach(it => {
      priceSheet.getRange(it.rowIndex, 12).setValue(notifiedTimestamp); // L列
    });

    if (info.lineTarget) {
      // ★新規追加: LINE本文に商品ごとの現行価格→新価格・改定日を直接記載する
      //   （以前はここに明細が入っていたが、改修を重ねる中で汎用文言のみに戻ってしまっていたため復元）
      const itemLines = items.map(it => {
        const dateLabel = it.revisionDateLabel ? `（${it.revisionDateLabel}改定）` : "";
        return `・${it.itemName}: ${Number(it.oldPrice).toLocaleString()}円 → ${Number(it.newPrice).toLocaleString()}円${dateLabel}`;
      }).join("\n");
      const lineMsg =
        `【価格改定のお知らせ】\n${shopNameVal}様\n\n卸価格の一部改定についてご案内がございます。\n\n${itemLines}\n\n詳しいご案内はこちらをご確認ください。\n${url}`;
      try {
        _sendLineMessage(config, info.lineTarget, lineMsg);
        lineSentShops.push(shopNameVal);
      } catch(err) {
        console.error(`LINE送信エラー: ${shopNameVal} / ${err.toString()}`);
        lineSkippedShops.push(shopNameVal);
      }
    } else {
      lineSkippedShops.push(shopNameVal);
    }

    successCount++;
  });

  let msg = `価格改定案内の生成が完了しました。\n\n対象店舗: ${successCount}件\nLINE送信: ${lineSentShops.length}件`;
  if (lineSkippedShops.length > 0) {
    msg += `\nLINE送信先未登録のためスキップ: ${lineSkippedShops.length}件\n（${lineSkippedShops.join("、")}）`;
  }
  if (skippedShops.length > 0) {
    msg += `\n\n⚠️ 処理できなかった店舗:\n${skippedShops.join("\n")}`;
  }
  msg += `\n\n保存先フォルダ:\n${folder.getUrl()}`;
  _safeAlert(msg);
  console.log(msg);
}

function _getOrCreateScratchNoticeSheet(ss) {
  const SHEET_NAME = "価格改定案内_自動生成用";
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    throw new Error("「" + SHEET_NAME + "」タブが見つかりません。先に createPriceRevisionScratchSheet を1度実行してください。");
  }
  return sheet;
}

function _writePriceRevisionContent(sheet, shopName, items) {
  sheet.clear();

  function mergedText(row, text, opts = {}) {
    const range = sheet.getRange(row, 1, 1, 6);
    range.merge();
    range.setValue(text);
    range.setWrap(true);
    if (opts.align) range.setHorizontalAlignment(opts.align);
    if (opts.bold)  range.setFontWeight("bold");
    if (opts.size)  range.setFontSize(opts.size);
    sheet.setRowHeight(row, opts.height || 24);
  }

  const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy年M月d日");
  mergedText(1, todayStr, { align: "right" });
  mergedText(3, `${shopName}様`);
  mergedText(5, "パンとコーヒー馬場FLAT", { align: "right", bold: true });
  mergedText(7, "卸価格改定のお知らせ", { align: "center", bold: true, size: 18, height: 32 });
  mergedText(9,
    "平素より格別のご愛顧を賜り、誠にありがとうございます。このたび、原材料費および物流費の高騰に伴い、誠に恐縮ではございますが、下記の通り一部商品の卸価格を改定させていただくこととなりました。何卒ご理解賜りますようお願い申し上げます。",
    { height: 60 });
  mergedText(11, "【対象商品】", { bold: true });

  const headerRow = 13;
  sheet.getRange(headerRow, 2, 1, 4).setValues([["商品名", "現行価格（税抜）", "新価格（税抜）", "改定日"]]);
  sheet.getRange(headerRow, 2, 1, 4).setFontWeight("bold").setBackground("#f3e8d8").setHorizontalAlignment("center");

  const rows = items.map(it => [it.itemName, it.oldPrice, it.newPrice, it.revisionDateLabel || ""]);
  sheet.getRange(headerRow + 1, 2, rows.length, 4).setValues(rows);
  sheet.getRange(headerRow, 2, rows.length + 1, 4).setBorder(true, true, true, true, true, true);
  sheet.getRange(headerRow + 1, 3, rows.length, 2).setNumberFormat("¥#,##0");

  const noteRow = headerRow + rows.length + 2;
  mergedText(noteRow, "ご不明な点がございましたら、担当者までお気軽にお問い合わせください。今後とも変わらぬご愛顧のほど、よろしくお願いいたします。", { height: 40 });
  mergedText(noteRow + 2, "馬場FLAT担当：中島、大嶋　高円寺FLAT担当：中島、伊東", { align: "right" });
}

// お知らせシートに、指定した店舗コード宛の価格改定案内を1行追加する
function _addAnnouncementForShop(ss, shopCode, pdfUrl) {
  const sheet = ss.getSheetByName("お知らせ");
  if (!sheet) { console.error("「お知らせ」シートが見つかりません"); return; }
  const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const row = [
    "TRUE", todayStr, "", "", shopCode,
    "卸価格の一部改定についてご案内がございます。詳しくはリンク先をご確認ください。",
    pdfUrl, "価格改定案内を見る"
  ];
  sheet.appendRow(row);
}

// ============================================================
//  ★新規追加: 改定日が到来した「新価格」を正式な卸価格に反映する
//  手動実行も可能（実行後に対象一覧を通知します）。
//  ★2026/08変更: F列（卸価格）はG列（卸価格個別設定）を優先参照する自動計算列に
//    なったため、ここではF列ではなくG列に新価格を書き込む（F列は自動追従する）。
//  ★推奨: 下のsetupDailyApplyPriceRevisionsTriggerを1度だけ実行しておくと、
//    改定日到来分のG列反映が毎日自動で行われるようになります
//    （手動で反映し忘れると、次の価格改定案内を作った時に「現行価格」欄が
//      古い値のまま表示されてしまうため、自動化を強く推奨します）。
// ============================================================
function applyPriceRevisions() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
  if (!priceSheet) { _safeAlert("個別単価マスタが見つかりません。"); return; }

  const data = priceSheet.getDataRange().getValues();
  const todayStr = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");

  const applied = [];

  for (let i = 1; i < data.length; i++) {
    const newPrice = data[i][9]; // J列
    const revisionDateRaw = data[i][10]; // K列
    if (newPrice === "" || newPrice === null || newPrice === undefined) continue;
    if (!revisionDateRaw) continue;

    const revisionDateStr = revisionDateRaw instanceof Date
      ? Utilities.formatDate(revisionDateRaw, "Asia/Tokyo", "yyyy-MM-dd")
      : String(revisionDateRaw).trim();

    if (revisionDateStr > todayStr) continue; // まだ改定日が来ていない

    const shopName = String(data[i][1] || "").trim();
    const itemName = String(data[i][3] || "").trim();
    const oldPrice = data[i][5]; // F列（自動計算の表示値）

    // ★2026/08変更: F列は「G列(卸価格個別設定)を優先するARRAYFORMULA」の計算結果なので、
    //   直接F列に書き込むと配列展開エラーで他行のF列まで消えてしまう。
    //   新価格はG列（卸価格個別設定）へ書き込み、F列にはそこから自動反映させる。
    priceSheet.getRange(i + 1, 7).setValue(newPrice);  // G列: 卸価格個別設定へ反映
    priceSheet.getRange(i + 1, 10).clearContent();     // J列クリア
    priceSheet.getRange(i + 1, 11).clearContent();     // K列クリア
    // ★新規追加: L列（通知済み）もあわせてクリアする。
    //   クリアしないと、同じ行に次の価格改定（新しいJ・K列）を設定した際、
    //   古い通知済みフラグが残ったままになり、generatePriceRevisionNoticesが
    //   新しい改定を誤ってスキップしてしまうため。
    priceSheet.getRange(i + 1, 12).clearContent();     // L列クリア

    applied.push(`${shopName} / ${itemName}: ${oldPrice}円 → ${newPrice}円`);
  }

  if (applied.length === 0) {
    console.log("本日反映すべき価格改定はありませんでした。");
    return;
  }

  _bumpCacheVersion("PRODUCTS_CACHE_VERSION");

  const msg = `価格改定を反映しました（${applied.length}件）\n\n` + applied.join("\n");
  _safeAlert(msg);
  console.log(msg);
}

// 【初回セットアップ用】applyPriceRevisionsを毎日自動実行するトリガーを作成する
// これを1度だけ手動実行しておくと、以後は改定日到来分のF列反映を自動で行うようになります。
// （すでに同じトリガーが存在する場合は、二重登録せずにその旨を知らせて終了します）
function setupDailyApplyPriceRevisionsTrigger() {
  const FUNCTION_NAME = "applyPriceRevisions";
  const already = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === FUNCTION_NAME);
  if (already) {
    _safeAlert(`「${FUNCTION_NAME}」の日次自動実行トリガーはすでに設定されています。\n\n重複登録は避けたいので、変更したい場合はApps Scriptエディタ左側の「トリガー」画面から直接編集・削除してください。`);
    return;
  }

  ScriptApp.newTrigger(FUNCTION_NAME)
    .timeBased()
    .everyDays(1)
    .atHour(6) // 毎朝6時台に実行（発注のやり取りが本格化する前）
    .create();

  _safeAlert(
    `「${FUNCTION_NAME}」を毎朝6時台に自動実行するトリガーを作成しました。\n\n` +
    `これで改定日が到来した商品は、手動実行しなくても自動的にF列（卸価格）へ反映され、` +
    `I列・J列もクリアされるようになります。\n\n` +
    `トリガーの実行時刻や停止は、Apps Scriptエディタ左側の「トリガー」画面からいつでも変更できます。`
  );
}

// 【削除用】setupDailyApplyPriceRevisionsTriggerで作成した日次トリガーを止めたい場合に実行する
function removeDailyApplyPriceRevisionsTrigger() {
  const FUNCTION_NAME = "applyPriceRevisions";
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  if (triggers.length === 0) {
    _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーは見つかりませんでした。`);
    return;
  }
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーを削除しました（${triggers.length}件）。`);
}

// ★2026/09/05追加: 明後日分の納品まとめ（sendDailySummary）を朝5時→4時半に変更するため新設。
//   以前はApps Scriptエディタの「トリガー」画面から手動で朝5時のトリガーが設定されていたが、
//   コード側で管理する形に統一し、他の日次トリガーと同様に実行時刻をここで一元管理できるようにした。
//   実行するとsendDailySummary宛の既存トリガー（手動作成分も含む）をすべて削除してから、
//   毎朝4時半ごろ（.atHour(4).nearMinute(30)。Apps Scriptの時間主導トリガーの仕様上、
//   ぴったり4:30ではなく前後15分程度の範囲で実行される）に自動実行するトリガーを作り直す。
function setupDailySummaryTrigger() {
  const FUNCTION_NAME = "sendDailySummary";
  const existing = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  existing.forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger(FUNCTION_NAME)
    .timeBased()
    .everyDays(1)
    .atHour(4)
    .nearMinute(30) // 毎朝4時半ごろに実行（±15分程度）
    .create();

  _safeAlert(
    `「${FUNCTION_NAME}」の自動実行トリガーを、毎朝4時半ごろに実行するよう設定し直しました` +
    `（既存のトリガーが${existing.length}件あれば、それらは削除して作り直しています）。\n\n` +
    `Apps Scriptの時間主導トリガーは分単位でのピッタリの実行を保証しないため、実際には4:15〜4:45ごろの間で実行されます。`
  );
}

// 【削除用】setupDailySummaryTriggerで作成した日次トリガーを止めたい場合に実行する
function removeDailySummaryTrigger() {
  const FUNCTION_NAME = "sendDailySummary";
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  if (triggers.length === 0) {
    _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーは見つかりませんでした。`);
    return;
  }
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーを削除しました（${triggers.length}件）。`);
}

// ★2026/09/07追加: 自動印刷（dailyPrintInvoices）専用のトリガー管理関数。
//   これまでdailyPrintInvoicesにはこの手のsetup関数がなく、トリガーがApps Scriptの
//   「トリガー」画面から手動で設定されたものだったため、正確な実行時刻がコード上からは
//   分からない状態だった。他の日次トリガー（applyPriceRevisions、sendDailySummary）と
//   同様にコードで管理する形に統一する。
//   デフォルトは「日付が変わってすぐ」を想定し、毎日0時10分ごろ（.atHour(0).nearMinute(10)）に設定。
//   時刻を変えたい場合はatHour/nearMinuteの数字を書き換えてから再実行してください。
function setupDailyPrintInvoicesTrigger() {
  const FUNCTION_NAME = "dailyPrintInvoices";
  const existing = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  existing.forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger(FUNCTION_NAME)
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .nearMinute(10) // 毎日日付が変わった直後（0時過ぎ）ごろに実行（±15分程度）
    .create();

  _safeAlert(
    `「${FUNCTION_NAME}」の自動実行トリガーを、毎日0時過ぎごろに実行するよう設定し直しました` +
    `（既存のトリガーが${existing.length}件あれば、それらは削除して作り直しています）。\n\n` +
    `Apps Scriptの時間主導トリガーは分単位でのピッタリの実行を保証しないため、実際には0:00〜0:25ごろの間で実行されます。`
  );
}

// 【削除用】setupDailyPrintInvoicesTriggerで作成した日次トリガーを止めたい場合に実行する
function removeDailyPrintInvoicesTrigger() {
  const FUNCTION_NAME = "dailyPrintInvoices";
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  if (triggers.length === 0) {
    _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーは見つかりませんでした。`);
    return;
  }
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーを削除しました（${triggers.length}件）。`);
}

// ★2026/09/18追加: 注文履歴アーカイブ（archiveOldOrderHistory）専用のトリガー管理関数。
//   「注文履歴」シートが増え続けて発注アプリ全体が徐々に遅くなる問題への対応（項目25）。
//   デフォルトは毎週日曜の深夜3時ごろ（他の夜間バッチと被らない時間帯）に設定。
//   毎日実行にしたい場合はこの関数の`.onWeekDay(...)`を削除して`.everyDays(1)`に、
//   時刻を変えたい場合はatHour/nearMinuteの数字を書き換えてから再実行してください。
function setupOrderHistoryArchiveTrigger() {
  const FUNCTION_NAME = "archiveOldOrderHistory";
  const existing = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  existing.forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger(FUNCTION_NAME)
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(3)
    .nearMinute(0) // 毎週日曜の深夜3時ごろに実行（±15分程度）
    .create();

  _safeAlert(
    `「${FUNCTION_NAME}」の自動実行トリガーを、毎週日曜の深夜3時ごろに実行するよう設定しました` +
    `（既存のトリガーが${existing.length}件あれば、それらは削除して作り直しています）。\n\n` +
    `Apps Scriptの時間主導トリガーは分単位でのピッタリの実行を保証しないため、実際には2:45〜3:15ごろの間で実行されます。`
  );
}

// 【削除用】setupOrderHistoryArchiveTriggerで作成した週次トリガーを止めたい場合に実行する
function removeOrderHistoryArchiveTrigger() {
  const FUNCTION_NAME = "archiveOldOrderHistory";
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === FUNCTION_NAME);
  if (triggers.length === 0) {
    _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーは見つかりませんでした。`);
    return;
  }
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  _safeAlert(`「${FUNCTION_NAME}」の自動実行トリガーを削除しました（${triggers.length}件）。`);
}

// ★2026/09/07追加: 現在登録されている全トリガーの一覧を確認するための診断用関数。
//   Apps Scriptエディタから直接実行すると、登録されている関数名・イベント種別・トリガーIDの
//   一覧がアラートとログの両方に出る。「そもそもdailyPrintInvoices宛のトリガーが存在するか」
//   「重複登録されていないか」を確認したいときに使う。
//   ※Apps ScriptのTrigger APIの制約上、時間主導トリガーの「具体的な設定時刻（何時何分か）」
//     までは取得できない（関数名・種別・トリガーIDのみ）。正確な時刻はエディタ左側の
//     「トリガー」画面を直接見る必要がある。
function listAllTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  if (triggers.length === 0) {
    _safeAlert("現在、登録されているトリガーはありません。");
    return;
  }
  const lines = triggers.map((t, i) =>
    `${i + 1}. 関数: ${t.getHandlerFunction()} / 種別: ${t.getEventType()} / ID: ${t.getUniqueId()}`
  );
  const msg = `登録されているトリガー（${triggers.length}件）:\n\n` + lines.join("\n");
  console.log(msg);
  _safeAlert(msg + "\n\n※具体的な実行時刻はエディタ左側の「トリガー」画面で確認してください。");
}

// ============================================================
//  ★新規追加: グループ名からの店舗自動判定（「ID登録」単体で起動）
// ============================================================
function _handleShopIdAutoDetect(ss, config, event) {
  const LINE_TOKEN = config["LINE_TOKEN"] || "";
  function reply(msg) {
    if (!LINE_TOKEN || !event.replyToken) return;
    try {
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
        method:  "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
        payload: JSON.stringify({ replyToken: event.replyToken, messages: [{ type: "text", text: msg }] })
      });
    } catch(e) { console.error("ID登録(自動判定)返信エラー: " + e.toString()); }
  }

  if (event.source.type !== "group") {
    reply("店舗名からの自動判定はグループトークでのみ使えます。個別トークの場合は「ID登録 (店舗コード)」の形式で送ってください。");
    return;
  }

  const groupId   = event.source.groupId;
  const groupName = _getLineGroupName(LINE_TOKEN, groupId);
  if (!groupName) {
    reply("このグループの名前を取得できませんでした。お手数ですが「ID登録 (店舗コード)」の形式で送ってください。");
    return;
  }

  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { reply("店舗マスタが見つかりませんでした。"); return; }
  const data = masterSheet.getDataRange().getValues();

  const candidates = [];
  for (let i = 1; i < data.length; i++) {
    const shopCode = String(data[i][0] || "").trim();
    const shopName = String(data[i][2] || "").trim();
    if (!shopCode || !shopName) continue;
    if (shopName === groupName || groupName.includes(shopName) || shopName.includes(groupName)) {
      candidates.push({ shopCode, shopName });
    }
  }

  if (candidates.length === 0) {
    reply(`グループ名「${groupName}」から店舗を特定できませんでした。\nお手数ですが「ID登録 (店舗コード)」の形式で送ってください。`);
    return;
  }
  if (candidates.length > 1) {
    reply(`グループ名「${groupName}」に一致する店舗が複数見つかりました。\nお手数ですが「ID登録 (店舗コード)」の形式で送ってください。`);
    return;
  }

  const match = candidates[0];
  PropertiesService.getScriptProperties().setProperty(
    "PENDING_ID_REG_" + groupId,
    JSON.stringify({ shopCode: match.shopCode, shopName: match.shopName, timestamp: Date.now() })
  );

  reply(`このグループの店舗名は「${match.shopName}」で合っていますか？\n合っていれば「はい」と送ってください。`);
}

// 「はい」の返答を受けて、保留中だった自動判定を確定させる
function _handleShopIdConfirmation(ss, config, event) {
  if (event.source.type !== "group") return; // 個別トークでの「はい」は無視

  const groupId = event.source.groupId;
  const props   = PropertiesService.getScriptProperties();
  const key     = "PENDING_ID_REG_" + groupId;
  const raw     = props.getProperty(key);
  if (!raw) return; // 保留中の確認がなければ、ただの「はい」として無視

  let pending;
  try { pending = JSON.parse(raw); } catch(e) { props.deleteProperty(key); return; }

  const AGE_LIMIT_MS = 15 * 60 * 1000; // 15分で無効化（誤爆防止）
  if (Date.now() - pending.timestamp > AGE_LIMIT_MS) { props.deleteProperty(key); return; }

  const LINE_TOKEN = config["LINE_TOKEN"] || "";
  function reply(msg) {
    if (!LINE_TOKEN || !event.replyToken) return;
    try {
      UrlFetchApp.fetch("https://api.line.me/v2/bot/message/reply", {
        method:  "post",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + LINE_TOKEN },
        payload: JSON.stringify({ replyToken: event.replyToken, messages: [{ type: "text", text: msg }] })
      });
    } catch(e) { console.error("ID登録確認返信エラー: " + e.toString()); }
  }

  const masterSheet = ss.getSheetByName("店舗マスタ");
  if (!masterSheet) { reply("店舗マスタが見つかりませんでした。"); props.deleteProperty(key); return; }
  const data = masterSheet.getDataRange().getValues();

  let targetRow = -1;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0] || "").trim() === pending.shopCode) { targetRow = i + 1; break; }
  }
  if (targetRow === -1) {
    reply(`店舗コード「${pending.shopCode}」が見つかりませんでした。お手数ですが「ID登録 (店舗コード)」の形式で送り直してください。`);
    props.deleteProperty(key);
    return;
  }

  // ★既に別のIDが登録済みなら上書きせず警告
  // ★2026/11/12変更（項目61）: LINE送信先ID列が旧F列（idx5）から新L列（idx11）へ移動したため追従。
  // ★2026/11/13変更: 「なし」等の無効なプレースホルダー文言は「既に登録済み」と誤認しないよう、
  //   有効なLINE ID形式かどうかを判定してから比較する（HOTEL1899等で発覚）。
  const existingId = _normalizeLineTargetId(data[targetRow - 1][11]);
  if (existingId && existingId !== groupId) {
    reply(`⚠️「${pending.shopName}」には既に別のLINE送信先が登録されています。\n本当にこのトークで上書きする場合は「ID登録強制 ${pending.shopCode}」と送ってください。`);
    props.deleteProperty(key);
    return;
  }

  masterSheet.getRange(targetRow, 12).setValue(groupId); // L列（★2026/11/12変更: 旧F列から移動）
  // ★2026/11/24追加: _handleShopIdRegistrationと同じ理由で、スクリプトからのsetValue()は
  //   onEdit(店舗マスタ編集検知)を発火させないため、_resolveShopInfoの店舗情報キャッシュ
  //   （最大30分）がここで更新されないままになる。登録直後の注文で店舗自身のLINEグループへ
  //   注文確認が届かない（キャッシュ上はLINE送信先ID空欄のまま）不具合の原因だったため、
  //   ここで明示的にキャッシュを無効化する。
  _bumpCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");
  props.deleteProperty(key);
  reply(`✅ 「${pending.shopName}」のLINE送信先として、このトークを登録しました。`);
  console.log(`ID登録(自動判定確定): ${pending.shopCode} (${pending.shopName}) → ${groupId}`);
}

// LINEグループの表示名を取得する
function _getLineGroupName(lineToken, groupId) {
  try {
    const res = UrlFetchApp.fetch(`https://api.line.me/v2/bot/group/${groupId}/summary`, {
      method:  "get",
      headers: { "Authorization": "Bearer " + lineToken },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) return "";
    const data = JSON.parse(res.getContentText());
    return String(data.groupName || "").trim();
  } catch(e) {
    console.error("グループ名取得エラー: " + e.toString());
    return "";
  }
}
// 【初回セットアップ用】価格改定案内の作業用タブを事前に作成しておく
// generatePriceRevisionNoticesを初めて使う前に、1度だけ手動実行してください
// （同じ実行の中で新規作成→即PDF化すると失敗することがあるための対策）
function createPriceRevisionScratchSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const SHEET_NAME = "価格改定案内_自動生成用";
  if (ss.getSheetByName(SHEET_NAME)) {
    _safeAlert("「" + SHEET_NAME + "」タブはすでに存在します。そのままgeneratePriceRevisionNoticesを実行してください。");
    return;
  }
  const sheet = ss.insertSheet(SHEET_NAME);
  sheet.setColumnWidths(1, 6, 130);
  _safeAlert("「" + SHEET_NAME + "」タブを作成しました。続けてgeneratePriceRevisionNoticesを実行してください。");
}

// ============================================================
//  ★新規追加: 個別単価マスタのF列（卸価格）を、店舗ごとに個別編集できるようにする
//
//  【背景】
//  F2セルには「=ARRAYFORMULA(IF(D2:D=\"\", \"\", XLOOKUP(D2:D, '通常商品マスタ'!B:B,
//  '通常商品マスタ'!C:C, \"\")))」という配列数式が入っており、F列全体（F2から下）は
//  この1つの数式が計算した結果を表示しているだけで、F3やF15など個々のセルには
//  実体がない。この状態でF列の途中のセルに直接数値を入力すると、配列の展開先が
//  埋まってしまい数式ごとエラーになり、他の行のF列も巻き添えで消えてしまう。
//
//  【この関数がやること】
//  1. F列の直後（＝これまでのG列「特別価格」の手前）に新しい列を1つ挿入し、
//     「卸価格個別設定（空欄なら通常価格を自動反映）」という列を作る
//     （既にG列がこの用途になっていれば、挿入はスキップして設定のみ行う＝再実行安全）
//  2. F2のARRAYFORMULAを、新しいG列に値が入っていればそちらを優先し、
//     空欄ならこれまで通り「通常商品マスタ」の価格を自動反映する形に書き換える
//
//  【注意】この挿入により、これまでG〜L列だった特別価格・特別価格期限・新価格・
//  改定日・通知済み・最大発注数は、1列ずつ右にずれてH〜M列になる。
//  この列ズレに合わせて、getProducts / setupInvoiceDropdowns /
//  clearExpiredSpecialPrices / generatePriceRevisionNotices / applyPriceRevisions
//  の列参照インデックスは、コード側で既に修正済み（2026/08分）。
//
//  【実行後の使い方】
//  ほとんどの行はこれまで通り何もしなくてOK（通常商品マスタの価格が自動でF列に入る）。
//  特定の店舗・商品だけ卸価格を変えたい場合は、F列ではなく新しいG列
//  「卸価格個別設定」にその行の金額を直接入力する。F列は自動で追従する。
// ============================================================
function setupWholesalePriceOverrideColumn() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const priceSheet = _getSheet(ss, "個別単価マスタ", "個別単価");
  if (!priceSheet) { _safeAlert("個別単価マスタが見つかりません。"); return; }

  const OVERRIDE_COL = 7; // G列に固定
  const HEADER_TEXT = "卸価格個別設定（空欄なら通常価格を自動反映）";

  const lastCol = Math.max(priceSheet.getLastColumn(), OVERRIDE_COL + 1);
  const headerRow = priceSheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const gHeader = String(headerRow[OVERRIDE_COL - 1] || "").trim();
  const hHeader = String(headerRow[OVERRIDE_COL] || "").trim();

  // ★H列に既に「特別価格」が来ていれば、G列の挿入・列ズレは既に完了していると判断する
  //   （G列自体は空欄でも、既に手動で列だけ挿入済みのケースを想定）
  const shiftAlreadyDone = hHeader.includes("特別価格");

  if (!shiftAlreadyDone) {
    if (gHeader.includes("特別価格")) {
      // まだ挿入されていない（G列が今まで通り特別価格）→ G列の手前に新しい列を挿入
      priceSheet.insertColumnBefore(OVERRIDE_COL);
    } else {
      // 想定外の状態（列構成が既に違う等）→ 安全のため処理を止めて手動確認を促す
      _safeAlert(
        `列の状態が想定と異なるため、自動挿入を中止しました。\n\n` +
        `G列の見出し: 「${gHeader}」\n` +
        `H列の見出し: 「${hHeader}」\n\n` +
        `個別単価マスタのG〜M列が今どうなっているか確認のうえ、担当者にご相談ください。`
      );
      return;
    }
  }

  priceSheet.getRange(1, OVERRIDE_COL).setValue(HEADER_TEXT);
  priceSheet.getRange(1, OVERRIDE_COL).setFontWeight("bold").setBackground("#fde68a");
  priceSheet.setColumnWidth(OVERRIDE_COL, 220);

  const newFormula =
    `=ARRAYFORMULA(IF(D2:D="", "", IF(G2:G<>"", G2:G, XLOOKUP(D2:D, '通常商品マスタ'!B:B, '通常商品マスタ'!C:C, ""))))`;
  priceSheet.getRange("F2").setFormula(newFormula);

  _safeAlert(
    `設定が完了しました。\n\n` +
    `「${HEADER_TEXT}」（G列）を用意しました。\n\n` +
    `店舗ごとに違う卸価格にしたい行は、F列ではなくG列にその行の金額を入力してください。\n` +
    `G列が空欄の行は、これまで通り「通常商品マスタ」の価格が自動でF列に反映されます。\n\n` +
    `※F列に直接手入力するのは今後も避けてください（配列エラーで他の行が消える原因になります）。\n\n` +
    `旧G〜L列（特別価格・特別価格期限・新価格・改定日・通知済み・最大発注数）は、` +
    `この挿入により1列ずつ右へずれてH〜M列になっています。`
  );
}

// ★2026/11/12追加（項目61・1回限りの手動実行専用）: 項目60で導入した「L〜R列に曜日チェック
//   ボックス、E列はそこから自動生成される数式」という配置を、ユーザー要望によりE列そのものへ
//   移動する（曜日チェックボックスを一番左、店舗の基本情報のすぐ右に置きたいという理由）。
//   あわせて、E〜K列（7列）を曜日チェックボックスが占有することで押し出される形になる
//   旧F列（LINE送信先ID）・旧G列（印刷モード）を、それぞれL列・M列へ移動する。
//   印刷モードも、この機会にユーザー要望で「SINGLE_DAY」という文字列入力から、曜日と同じ
//   チェックボックス方式（ON=単日印刷）に変更する。
//   新しい列構成: A店舗コード/B配送店舗/C店舗名/D発注用URL/E〜K納品可能曜日（チェックボックス
//   7列・月〜日）/L LINE送信先ID/M印刷モード（チェックボックス）。
//   この関数は、項目60の`setupShopWeekdayCheckboxes_20261112`（L〜R列に曜日チェックボックスを
//   設定し、E列を数式化する処理）が既に実行済みであることを前提に、その結果（L〜R列の
//   チェック状態）をそのままE〜K列へ移し替える。あわせて、GAS側の読み取りロジック
//   （_resolveShopInfo・_handleShopIdRegistration・_handleShopIdConfirmation・単日印刷モード
//   判定・価格改定案内の送信先取得）もすべて新しい列位置に追従済み。
//   この関数の実行後、項目60の`setupShopWeekdayCheckboxes_20261112`はもう使われないため、
//   このコードから削除した（新しい列配置のままでは万一再実行すると意図しない列を
//   チェックボックス化してしまう危険があるため）。
function migrateShopMasterWeekdayAndPrintModeColumns_20261112() {
  const DAY_LABELS             = ["月", "火", "水", "木", "金", "土", "日"];
  const OLD_CHECKBOX_START_COL = 12; // L〜R列（項目60で設定済み）
  const NEW_CHECKBOX_START_COL = 5;  // E〜K列
  const OLD_LINE_TARGET_COL    = 6;  // F列
  const OLD_PRINT_MODE_COL     = 7;  // G列
  const NEW_LINE_TARGET_COL    = 12; // L列
  const NEW_PRINT_MODE_COL     = 13; // M列

  try {
    const ss    = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("店舗マスタ");
    if (!sheet) { _safeAlert("「店舗マスタ」シートが見つかりません。"); return; }

    const lastRow = sheet.getLastRow();
    if (lastRow < 2) { _safeAlert("店舗マスタにデータ行がありません。"); return; }
    const numDataRows = lastRow - 1;

    // ★冪等性チェック: 既に新E1が「月」になっていたら、二重実行による上書きを防ぐため中断する。
    const existingE1 = String(sheet.getRange(1, NEW_CHECKBOX_START_COL).getValue() || "").trim();
    if (existingE1 === DAY_LABELS[0]) {
      _safeAlert("すでに移行済みのようです（E1セルが「月」）。意図しない上書きを防ぐため、何もせず中断しました。");
      return;
    }

    // 1. 移動前に、必要なデータを全てメモリ上へ読み取っておく（この後の書き換えで消える前に確保）
    const oldCheckboxValues   = sheet.getRange(2, OLD_CHECKBOX_START_COL, numDataRows, DAY_LABELS.length).getValues();
    const oldLineTargetValues = sheet.getRange(2, OLD_LINE_TARGET_COL, numDataRows, 1).getValues();
    const oldPrintModeValues  = sheet.getRange(2, OLD_PRINT_MODE_COL, numDataRows, 1).getValues();
    const newPrintModeValues  = oldPrintModeValues.map(row => [String(row[0] || "").trim() === "SINGLE_DAY"]);

    // 2. 旧E列（項目60で設定した数式）の保護を解除する
    const oldEFormulaRangeA1 = sheet.getRange(2, 5, numDataRows, 1).getA1Notation();
    sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE)
      .filter(p => p.getRange().getA1Notation() === oldEFormulaRangeA1)
      .forEach(p => p.remove());

    // 3. E〜K列（旧E列の数式・旧F列・旧G列を含む）をクリアし、新たに曜日チェックボックスを設定する
    const newCheckboxRange = sheet.getRange(2, NEW_CHECKBOX_START_COL, numDataRows, DAY_LABELS.length);
    newCheckboxRange.clearContent().clearDataValidations();
    newCheckboxRange.insertCheckboxes();
    newCheckboxRange.setValues(oldCheckboxValues);

    const newHeaderRange = sheet.getRange(1, NEW_CHECKBOX_START_COL, 1, DAY_LABELS.length);
    newHeaderRange.setValues([DAY_LABELS]);
    newHeaderRange.setFontWeight("bold").setHorizontalAlignment("center");

    // 4. 旧L〜R列（項目60のチェックボックス）をクリアする
    sheet.getRange(1, OLD_CHECKBOX_START_COL, 1, DAY_LABELS.length).clearContent();
    sheet.getRange(2, OLD_CHECKBOX_START_COL, numDataRows, DAY_LABELS.length).clearContent().clearDataValidations();

    // 5. LINE送信先IDをL列へ、印刷モード（チェックボックス化）をM列へ、それぞれ書き込む
    sheet.getRange(2, NEW_LINE_TARGET_COL, numDataRows, 1).setValues(oldLineTargetValues);
    sheet.getRange(1, NEW_LINE_TARGET_COL).setValue("LINE送信先ID(グループID/ユーザーIDを自動保存、手入力不要)");

    const newPrintModeRange = sheet.getRange(2, NEW_PRINT_MODE_COL, numDataRows, 1);
    newPrintModeRange.insertCheckboxes();
    newPrintModeRange.setValues(newPrintModeValues);
    sheet.getRange(1, NEW_PRINT_MODE_COL).setValue("単日印刷モード（チェックでON）");

    // 6. キャッシュを明示的に無効化（スクリプトによる書き換えはonEditを発火しないため）
    _bumpCacheVersion("SHOP_WEEKDAY_CACHE_VERSION");

    _safeAlert(
      `移行が完了しました。\n\n` +
      `・E〜K列: 曜日チェックボックス（月〜日。旧L〜R列から移動）\n` +
      `・L列: LINE送信先ID（旧F列から移動。中身は変わらず自動保存のまま）\n` +
      `・M列: 単日印刷モードのチェックボックス（旧G列の「SINGLE_DAY」入力から変換）\n\n` +
      `GASコード側の読み取りロジックもすべて新しい列位置に対応済みです。`
    );

  } catch (err) {
    console.error("migrateShopMasterWeekdayAndPrintModeColumns_20261112エラー: " + err.toString());
    _safeAlert("エラーが発生しました: " + err.toString());
  }
}