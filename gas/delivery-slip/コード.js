/**
 * 納品書自動入力アプリ（複数店舗対応版）
 * ------------------------------------------------
 * このスクリプトは、スマホで撮影した納品書の画像をGemini APIに送り、
 * 仕入先名と税抜き合計金額を読み取って、店舗ごとの原価シートの該当セルに加算入力します。
 *
 * ■ 複数店舗対応について
 * フロントエンド（camera.html）・このバックエンド（Code.gs）は全店舗で共通の1つを使う。
 * どの店舗のデータかは、リクエストに含まれる `store`（例: 'baba' '高円寺' 等ではなく
 * 下記STORE_CONFIGSのキー）で判別する。店舗ごとの原価シートは列構成がバラバラなので
 * （場所ごとの区切り／商品カテゴリごとの区切り／区切り自体が無い、の3パターンを確認済み）、
 * STORE_CONFIGSに店舗ごとの構造を設定として持たせている。新しい店舗を追加するときは、
 * その店舗の原価シートを確認し、STORE_CONFIGSに1エントリ追加すればよい
 * （フロントエンド側の改修は不要）。
 *
 * フロントエンド側は、店舗ごとに用意した小さな入口ファイル（例: koenji.html）経由で開き、
 * そこから `camera.html?store=koenji` のようなURLへ自動的に転送する構成にしてある
 * （スタッフのホーム画面のアイコンは、この入口ファイルの方を登録する）。
 *
 * ■ 画面（フロントエンド）について
 * Google Apps ScriptのHtmlServiceで配信されるページは、Googleがラップする
 * サンドボックス化されたiframe（googleusercontent.comのオリジン）の中で動くため、
 * Androidではブラウザのカメラ権限ポリシーによって「写真を撮る」が直接カメラを
 * 起動できず、アルバム（ギャラリー）が開いてしまうことがある（2026年に入って
 * この制限が強まった、Google/Chrome側の既知の問題）。
 * そのため、画面はGitHub Pagesで配信し、このスクリプトはAPI（doPost）としてのみ使う。
 * この場合、doGetは使わず、doPostだけが呼ばれる。
 *
 * ■ 事前準備（このファイルをApps Scriptエディタに貼り付けた後）
 * 1. 「プロジェクトの設定」→「スクリプト プロパティ」に以下を追加してください
 *      GEMINI_API_KEY        : Google AI Studioで発行したGemini APIキー（全店舗共通）
 *      GEMINI_MODEL          : （任意）最優先で使いたいGeminiモデル名。未設定なら既定の候補リストを使用。
 *                               モデルが廃止された場合はここを新しいモデル名に変更する
 *      GEMINI_FALLBACK_MODELS: （任意）候補モデルのカンマ区切りリストを丸ごと上書きしたい場合に指定。
 *                               既定では軽量モデル→通常モデルの順に自動で試し、混雑（503）時は
 *                               次の候補に自動で切り替わる。無料枠は特定モデルに利用が集中すると
 *                               混雑しやすいため、頻繁に混雑エラーが出る場合は有料枠（Google Cloud
 *                               プロジェクトで課金を有効化）への切り替えも検討してください
 *                               （この用途なら月あたり数百円程度の見込み）
 *    ※ SPREADSHEET_ID はスクリプトプロパティではなく、下記STORE_CONFIGSに店舗ごとに直接記載する。
 * 2. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」で公開してください
 *      次のユーザーとして実行: 自分
 *      アクセスできるユーザー: 全員（GitHub Pagesなど外部ページから呼び出すため。
 *      「自分のみ」や「組織内のみ」にすると外部からのアクセスが失敗する）
 * 3. 発行されたURL（.../exec）を、GitHub Pages側のHTML（camera.html）の
 *    GAS_WEB_APP_URL に設定してください（全店舗で同じURL・同じファイルを使う）
 *
 * ■ 注意
 * 店舗を追加したときは、まずその店舗のスタッフに何回か試し読みしてもらい、
 * 正しい列に入力されているか必ず目で確認してから本運用に入ってください。
 */

const TIMEZONE = 'Asia/Tokyo';

// ===== 店舗ごとの設定 =====
// spreadsheetId: その店舗の原価シートのスプレッドシートID
// sections     : 列のグループ分けがある店舗はグループ名の配列。グループ分けが無い（＝仕入先名の重複が
//                無く、宛先を選ばず全列から直接あいまい一致でよい）店舗は null にする
// sectionEndMarkers: 各グループの終端を示す見出し文字列（グループ分けがある店舗のみ）
// hintMatcher  : （任意）納品書の「納入先」記載からグループを自動判定するための関数。
//                場所ごとの区切り（＝納品書に書かれた宛先の文字列から判定できる）の店舗にのみ設定する。
//                商品カテゴリごとの区切りなど、納品書の記載からは判定しようがない店舗は省略してよい
//                （その場合は、初めての仕入先だけ手動で選んでもらい、以降は学習機能で自動化される）
const STORE_CONFIGS = {
  baba: {
    label: '馬場',
    spreadsheetId: '1wxnfj7VYyE4DV1BBmg1ld0C5z-8RAEyj9QdnStdMdW4',
    sections: ['馬場FLAT', 'サンド室', 'はなれ'],
    sectionEndMarkers: {
      '馬場FLAT': '馬場メモ',
      'サンド室': 'サンドメモ',
      'はなれ': 'はなれメモ'
    },
    hintMatcher: function (hint) {
      const h = String(hint || '');
      if (!h) return null;
      if (h.indexOf('サンド') !== -1) return 'サンド室';
      if (h.indexOf('はなれ') !== -1) return 'はなれ';
      if (h.indexOf('馬場') !== -1) return '馬場FLAT';
      return null;
    }
  },
  koenji: {
    label: '高円寺',
    spreadsheetId: '15onjcJDV8TdUwAk_Y5Tfq7L49FyyZVweiTQyBMDDpJ4',
    // 高円寺は場所ではなく商品カテゴリ（パン／フード／酒／備品）で列がグループ分けされている。
    // 納品書にはこのカテゴリ名は書かれていないので自動判定はできない（hintMatcherは設定しない）。
    // 初めて読み取る仕入先だけ手動でカテゴリを選んでもらい、以降は学習機能で自動選択される。
    sections: ['パン', 'フード', '酒', '備品'],
    sectionEndMarkers: {
      'パン': 'パン合計',
      'フード': 'フード合計',
      '酒': '酒合計',
      '備品': '備品合計'
    }
  },
  meguro: {
    label: '目黒',
    spreadsheetId: '1duw0oMadm92yLEySKH1OydMTER9CE6mWgwg_D7NK8hQ',
    // 目黒のシートは列のグループ分けが無く、仕入先名の重複も無いため、
    // 宛先（セクション）の選択自体が不要（sections: null で「全列から直接あいまい一致」を表す）
    sections: null
  },
  kunitachi: {
    label: '国立',
    spreadsheetId: '16ET4oPpRjKBSPEqn6onOc32vJLuFXLxz-JLAegWoPdw',
    // 国立も目黒と同様、グループ分け無し・仕入先名の重複も無い構造。
    // ただし「フード計」列は仕入先ではなく小計（合計）用の列なので、候補から除外する。
    sections: null,
    excludeHeaderNames: ['フード計']
  },
  kasumigaseki: {
    label: '霞が関',
    spreadsheetId: '1Ta_Kkb6U380xO2v6ZGcup2fjgsRR3SVuWaYW-orTt3E',
    // 霞が関は高円寺と同様、商品カテゴリ（フード／消耗品）で列がグループ分けされており、
    // 各セクションの最後に「◯◯合計」列がある。納品書にカテゴリ名の記載はないため自動判定はできない
    // （hintMatcherは設定しない。初回は手動選択→以降は学習機能で自動選択）。
    // 「日々の買い出し」列は納品書ではなく現金での買い出し精算を手入力する欄（同じ列名がフード内に2つ、
    // 消耗品内に1つ存在）で、AIによる自動マッチングの対象外にする（ユーザー確認済み）。
    sections: ['フード', '消耗品'],
    sectionEndMarkers: {
      'フード': 'フード合計',
      '消耗品': '消耗品合計'
    },
    excludeHeaderNames: ['日々の買い出し']
  }
};

function getStoreConfig_(storeKey) {
  const config = storeKey && STORE_CONFIGS[storeKey];
  if (!config) {
    throw new Error(
      '店舗が指定されていないか、不明な店舗です（store: ' + storeKey + '）。' +
      '正しいホーム画面のアイコンから開き直してください。'
    );
  }
  return config;
}

// ===== 設定値の取得（Gemini APIキーのみ。全店舗共通） =====

function getProp_(key) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v) {
    throw new Error(
      `スクリプトプロパティ「${key}」が設定されていません。` +
      'Apps Scriptエディタの「プロジェクトの設定」→「スクリプト プロパティ」から追加してください。'
    );
  }
  return v;
}

function getGeminiApiKey_() {
  return getProp_('GEMINI_API_KEY');
}

// ===== 画面表示 =====

function doGet(e) {
  // 画面はGitHub Pages側（camera.html）で配信する構成のため、
  // このURLに直接アクセスした場合は簡単な案内だけを返す。
  return ContentService.createTextOutput(
    'この納品書入力アプリはAPIとして動作しています。スマホからは、GitHub Pagesで公開しているページを開いてください。'
  );
}

/**
 * GitHub Pages側から fetch() で呼ばれるAPIの入口。
 * body（JSON文字列）: { action: 'getInitialData' | 'extractAndPreview' | 'matchEntries' | 'commitEntry' | 'commitEntries', params: {...} }
 * params には必ず店舗を表す `store`（STORE_CONFIGSのキー）を含めること。
 * CORSのプリフライトを避けるため、フロントエンド側は
 * Content-Type: text/plain;charset=utf-8 でPOSTすること（中身はJSON文字列でよい）。
 */
function doPost(e) {
  let action = null;
  try {
    const body = JSON.parse(e.postData.contents);
    action = body.action;
    const params = body.params || {};

    let result;
    if (action === 'getInitialData') {
      result = getInitialData(params);
    } else if (action === 'extractAndPreview') {
      result = extractAndPreview(params);
    } else if (action === 'commitEntry') {
      result = commitEntry(params);
    } else if (action === 'commitEntries') {
      result = commitEntries(params);
    } else if (action === 'matchEntries') {
      result = matchEntries(params);
    } else {
      throw new Error('不明なaction: ' + action);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: true, result: result }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err && err.message || err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function getInitialData(params) {
  const storeConfig = getStoreConfig_(params && params.store);
  const today = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  return { today: today, sections: storeConfig.sections || [], storeLabel: storeConfig.label };
}

// ===== シート・日付まわりのユーティリティ =====

// 日付から対象月のシート名を算出する。
// 2026年以降は "yyMM"（例: 2609）、それより前は "yyyyMM"（例: 202511）の形式が使われているため、
// 両方試して見つかった方を使う。
function getSheetForDate_(ss, dateStr) {
  const d = new Date(dateStr + 'T00:00:00+09:00');
  const shortName = Utilities.formatDate(d, TIMEZONE, 'yy') + Utilities.formatDate(d, TIMEZONE, 'MM');
  const longName = Utilities.formatDate(d, TIMEZONE, 'yyyy') + Utilities.formatDate(d, TIMEZONE, 'MM');
  let sheet = ss.getSheetByName(shortName) || ss.getSheetByName(longName);
  if (!sheet) {
    throw new Error(
      `シート「${shortName}」（または「${longName}」）が見つかりません。対象月のタブがまだ作成されていない可能性があります。`
    );
  }
  return sheet;
}

function getDayRow_(dateStr) {
  const d = new Date(dateStr + 'T00:00:00+09:00');
  const day = Number(Utilities.formatDate(d, TIMEZONE, 'd'));
  return day + 1; // 1行目が見出し行、2行目が1日
}

// 見出し行から、指定セクションの列範囲（1始まりの列番号）と見出し文字列一覧を取得。
// storeConfig.sections が null の店舗（グループ分けが無い）は、B列以降すべてを1つの範囲として扱う。
function getSectionColumnRange_(sheet, storeConfig, section) {
  const lastCol = sheet.getLastColumn();
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

  if (!storeConfig.sections) {
    return {
      startCol: 2, // A列は日付なのでB列(2)から
      endCol: lastCol,
      headers: headerRow.slice(1)
    };
  }

  // 見出しセルによっては「馬場\nメモ」のように途中で改行されていることがあり、
  // 改行がスペースとして表示される場合もあるため、空白・改行をすべて除いて比較する。
  function stripWhitespace_(s) {
    return String(s || '').replace(/\s+/g, '');
  }

  function findMarkerIndex(marker) {
    const normMarker = stripWhitespace_(marker);
    for (let i = 0; i < headerRow.length; i++) {
      if (stripWhitespace_(headerRow[i]) === normMarker) return i;
    }
    return -1;
  }

  const endMarker = storeConfig.sectionEndMarkers[section];
  const endColIdx = findMarkerIndex(endMarker);
  if (endColIdx === -1) {
    throw new Error(`「${endMarker}」列が見つかりません。シートの列構成が変わっている可能性があります。`);
  }

  const sIdx = storeConfig.sections.indexOf(section);
  let startColIdx;
  if (sIdx === 0) {
    startColIdx = 1; // A列(0)は日付なので、B列(1)から開始
  } else {
    const prevEndColIdx = findMarkerIndex(storeConfig.sectionEndMarkers[storeConfig.sections[sIdx - 1]]);
    startColIdx = prevEndColIdx + 1;
  }

  return {
    startCol: startColIdx + 1, // 1始まりの列番号に変換
    endCol: endColIdx + 1,
    headers: headerRow.slice(startColIdx, endColIdx + 1)
  };
}

// storeConfig.sections が null の店舗はセクション概念自体が無いので、内部的に固定の疑似セクション名を使う
const FLAT_SECTION_ = '(all)';

// クライアントから渡されたセクション名を検証し、実際に使うセクション名を返す
// （グループ分けが無い店舗では、渡された値によらず常にFLAT_SECTION_を返す）
function resolveEffectiveSection_(storeConfig, section) {
  if (!storeConfig.sections) return FLAT_SECTION_;
  if (storeConfig.sections.indexOf(section) === -1) throw new Error('宛先（セクション）が不正です。');
  return section;
}

// ===== 仕入先名のあいまい一致 =====

function normalizeName_(s) {
  return String(s || '')
    .replace(/株式会社|（株）|\(株\)|有限会社|（有）|\(有\)/g, '')
    .replace(/[\s　]/g, '')
    .toLowerCase();
}

function findBestMatchColumn_(guessName, headers, excludeHeaderNames) {
  const norm = normalizeName_(guessName);
  const excludeSet = {};
  (excludeHeaderNames || []).forEach(function (h) { excludeSet[String(h).trim()] = true; });
  let best = { index: -1, score: 0, header: '' };
  headers.forEach(function (h, i) {
    const hn = normalizeName_(h);
    if (!hn || hn === '空き' || hn.indexOf('メモ') !== -1 || hn.indexOf('合計') !== -1) return;
    if (excludeSet[String(h).trim()]) return;
    let score = 0;
    if (hn === norm) {
      score = 100;
    } else if (norm && (hn.indexOf(norm) !== -1 || norm.indexOf(hn) !== -1)) {
      score = 70;
    } else if (norm) {
      const chars = Array.from(new Set(norm.split('')));
      const common = chars.filter(function (c) { return hn.indexOf(c) !== -1; }).length;
      score = Math.round((common / Math.max(norm.length, 1)) * 40);
    }
    if (score > best.score) best = { index: i, score: score, header: h };
  });
  return best;
}

// ===== 仕入先名の「学習」（前回スタッフが手動で選んだ列を覚えておく） =====
// AIが仕入先名をうまく読み取れず自動判定できなかった場合や、判定が間違っていて手動で
// 選び直した場合に、「AIが読み取った文字列」→「実際に選ばれた列」の対応をスクリプトプロパティに
// 保存しておく。次回、同じ（または似た）文字列が読み取られたときは、あいまい一致より先に
// この対応を優先して自動選択することで、毎回同じ仕入先を選び直す手間を減らす。
// 店舗・セクション（例: 高円寺の「パン」）ごとに別々に覚える
// （同じ仕入先名でも店舗・セクションによって列が違うため）。
function aliasKey_(storeKey, section) {
  return storeKey + '::' + section;
}

function getAliasMap_() {
  const raw = PropertiesService.getScriptProperties().getProperty('SUPPLIER_ALIASES');
  if (!raw) return {};
  try {
    return JSON.parse(raw) || {};
  } catch (e) {
    return {};
  }
}

function saveAlias_(storeKey, section, rawSupplierName, headerName) {
  const key = normalizeName_(rawSupplierName);
  if (!key || !headerName) return;
  const map = getAliasMap_();
  const ak = aliasKey_(storeKey, section);
  if (!map[ak]) map[ak] = {};
  if (map[ak][key] === headerName) return; // 変化なしなら書き込みを省略
  map[ak][key] = headerName;
  PropertiesService.getScriptProperties().setProperty('SUPPLIER_ALIASES', JSON.stringify(map));
}

// 覚えている対応があれば { index, header } を返す。無ければ null。
// （該当の列が後でシートから消えている場合は無効として扱う）
// 複数店舗対応にする前（馬場だけだった頃）に保存されたデータは、セクション名だけを
// キーにしていたため、その形式が残っていれば後方互換のフォールバックとして読む。
function lookupAlias_(storeKey, section, rawSupplierName, headers) {
  const key = normalizeName_(rawSupplierName);
  if (!key) return null;
  const map = getAliasMap_();
  const ak = aliasKey_(storeKey, section);
  let headerName = map[ak] && map[ak][key];
  if (!headerName && map[section] && typeof map[section] === 'object') {
    headerName = map[section][key]; // 旧形式（店舗をまたぐ前）へのフォールバック
  }
  if (!headerName) return null;
  const idx = headers.findIndex(function (h) { return String(h).trim() === String(headerName).trim(); });
  if (idx === -1) return null;
  return { index: idx, header: headers[idx] };
}

// ===== Gemini API 呼び出し =====

function callGemini_(images) {
  const apiKey = getGeminiApiKey_();
  // 呼び出すモデルの候補リスト。先頭から順に試し、混雑（503）等で失敗したら次の候補に切り替える。
  // 無料枠は特定モデル（特に最新のflash系）に利用が集中すると混雑しやすいため、
  // 比較的空いていることが多い軽量モデル（flash-lite系）も候補に含めてある。
  // スクリプトプロパティ GEMINI_MODEL を設定すると、それを最優先の候補として使う。
  // スクリプトプロパティ GEMINI_FALLBACK_MODELS（カンマ区切り）で候補リスト全体を上書きできる。
  const props = PropertiesService.getScriptProperties();
  const fallbackProp = props.getProperty('GEMINI_FALLBACK_MODELS');
  let models;
  if (fallbackProp) {
    models = fallbackProp.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  } else {
    // 軽量な「lite」系モデルの方が利用者が少なく空いていることが多いため先に試し、
    // 最後に通常のflashモデル（高性能だが混雑しやすい）を試す順にしてある。
    // この用途（納品書の文字・数字読み取り）は軽量モデルでも十分な精度が出る想定。
    models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  }
  const preferred = props.getProperty('GEMINI_MODEL');
  if (preferred) {
    models = [preferred].concat(models.filter(function (m) { return m !== preferred; }));
  }

  const promptText = [
    'これは食材・資材の仕入先から届いた「納品書」の写真です。1枚または複数枚渡します。',
    '画像には、1件だけの納品書が写っていることもあれば、複数件の別々の納品書（同じ仕入先の場合も、複数の異なる仕入先が混在する場合もあります）が',
    '1枚の写真の中にまとめて写っていたり、複数枚の写真に分かれて写っていたりします。',
    '写っている納品書を1件ずつ認識し、納品書ごとに1つのエントリとして entries というJSON配列で返してください（1件しか無い場合も配列に1件入れて返す）。',
    'ある1件の納品書が複数ページ・複数枚の画像にまたがっている場合（例:「1/2」「2/2」の記載や、明らかに同じ伝票番号・同じ内容の続きである場合）は、',
    'それらをまとめて1件のエントリとして扱い、合計の記載が無ければ各ページの品目金額を合計してください。',
    '一方、伝票番号・受注番号・日付などが異なる別々の納品書は、たとえ同じ仕入先であっても、それぞれ別のエントリとして分けてください。',
    '',
    '■ 重要: 金額を拾う場所を間違えないこと（最優先の注意事項）',
    '納品書の中には、品目ごとの行に「単価」「金額」という列があり、そこにも商品1点ごとの金額（例: 850円、4,395円など）が書かれています。',
    'これらは商品1点ごとの小計であり、納品書1件の合計ではありません。絶対にentriesの金額として使わないでください。',
    '金額として使ってよいのは、各納品書の一番下にある、枠で囲まれた「商品代」「税額」「合計」がまとまったサマリー欄（通常、表の下・備考欄の右側にある）の',
    '「合計」の数字だけです。品目の行にある「単価」「金額」の列の数字は無視してください。',
    '',
    '■ 重要: 見落とし防止（重なった納品書の枚数の数え方）',
    '複数枚の納品書を机の上に重ねて（一部が下の納品書に重なって隠れた状態で）撮影している場合があります。',
    'このような写真では、部分的にしか見えていない納品書も見落とさないよう、まず上記の「商品代」「税額」「合計」がまとまったサマリー欄が',
    '写真の中に何か所見えるかを数えてください。品目ごとの「金額」列の数字は数えないでください。',
    '見つけたサマリー欄の数だけentriesを作るようにしてください（例: サマリー欄が7か所見えるなら、原則としてentriesも7件になるはずです）。',
    '',
    '■ supplier_name の読み取り方',
    '納品書の発行元（右上や上部にロゴ・会社名で書かれている、実際に納品書を発行した会社）の正式名称・屋号を使ってください。',
    '商品名・ブランド名（例: よつ葉、明治などのメーカー名）を仕入先名と混同しないでください。',
    '宛先（「◯◯FLAT御中」「パンとコーヒー馬場FLAT」など）は仕入先ではなく納品先なので、supplier_nameには使わないでください。',
    '',
    '■ destination_hint の読み取り方',
    '納品書に記載されている納入先（お届け先）の名前や住所の文字列（例:「パンとコーヒー馬場FLAT」「サンド室」「はなれ」など、',
    '「御中」の直前に書かれていることが多い部分）を、見えたとおりそのまま destination_hint に入れてください。',
    'これは仕入先名（発行元）とは逆で、納品書を受け取る側（当方）の名前です。記載が無い・読み取れない場合は空文字にしてください。',
    '',
    '■ amount_tax_excluded（合計金額・税抜き・整数の円）の読み取り方',
    '前述のとおり、必ず「商品代」「税額」「合計」がまとまったサマリー欄の数字だけを使い、品目ごとの「金額」列の数字は使わないでください。',
    '次の優先順位で判断してください。',
    '1. 「消費税込み」「税込み表示」等の記載がある場合 → 記載の合計金額は税込みなので、記載されている税率（8%や10%など「◯%対象」の表記があればそれを使う。無ければ軽減税率8%を食品、10%をそれ以外と推定）で税抜きに逆算する',
    '2. 「消費税は別途、請求時に加算」「税額は請求時に計算」等、納品書の時点では消費税を計算していない旨の記載がある場合 → 記載されている合計金額はすでに税抜き（税抜きの商品代）なので、そのまま使う（逆算しない）',
    '3. どちらの記載も無いが、「商品代」「税額」の欄が0または空欄で「合計」欄にのみ金額があり、「8%対象」「10%対象」のような税率区分の注記がある場合 → 消費税の計算がまだされていない納品書（税抜き）である可能性が高いので、税抜き金額としてそのまま使う。ただしtax_noteにその旨を明記する',
    '4. 上記のいずれにも当てはまらない場合は、内容から妥当な税率を推定して税抜きに逆算する',
    '',
    '■ amount_tax_included（参考表示用・税込みの金額）の読み取り方',
    'スタッフが確認画面で納品書の記載と見比べやすいよう、税込みの金額も参考として返してください。',
    '上のamount_tax_excludedの判定ですでに税込み表示だった場合（優先順位1）は、納品書に記載されている合計金額をそのままamount_tax_includedに使ってください（逆算前の元の数字）。',
    'すでに税抜き表示だった場合（優先順位2・3・4）は、amount_tax_excludedに、判定に使った税率を掛け戻して算出してください。',
    '',
    '■ entries の各エントリに含めるJSON項目（納品書1件につき1エントリ）',
    '- supplier_name: 仕入先（発行元）の会社名・屋号',
    '- delivery_date: 納品日が分かれば YYYY-MM-DD 形式、不明なら省略',
    '- destination_hint: 納入先（お届け先）として記載されている文字列。読み取り方は上記の説明のとおり',
    '- amount_tax_excluded: その納品書1件の合計金額（税抜き、整数の円、カンマ・円記号なし）。実際にスプレッドシートに入力される金額',
    '- amount_tax_included: 同じ納品書1件の合計金額を税込みで（参考表示用、整数の円）。読み取り方は上記の説明のとおり',
    '- tax_note: 上記の判断根拠を短く（例:「税込み表示のため8%で逆算」「税別途請求のためそのまま使用」「税率区分の注記のみで税額欄が空欄のため税抜きと推定」など）',
    '',
    '最終的な出力は { "entries": [ {...}, {...}, ... ] } の形式にしてください。'
  ].join('\n');

  const parts = [{ text: promptText }];
  images.forEach(function (img) {
    parts.push({ inlineData: { mimeType: img.mimeType || 'image/jpeg', data: img.data } });
  });

  const payload = {
    contents: [{ parts: parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          entries: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                supplier_name: { type: 'STRING' },
                delivery_date: { type: 'STRING' },
                destination_hint: { type: 'STRING' },
                amount_tax_excluded: { type: 'NUMBER' },
                amount_tax_included: { type: 'NUMBER' },
                tax_note: { type: 'STRING' }
              },
              required: ['supplier_name', 'amount_tax_excluded']
            }
          }
        },
        required: ['entries']
      }
    }
  };

  // Geminiは「混雑中（503 UNAVAILABLE）」や「レート制限（429）」で一時的に失敗することがあるため、
  // モデルごとに数回リトライしつつ、それでもダメなら次の候補モデルに切り替えて試す。
  const attemptsPerModel = 2;
  let code, body, lastError;

  outer:
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + apiKey;

    // 「lite」系モデルは既定で最小限の思考（thinking）になっているため触らない。
    // 通常のflashモデルは既定で思考時間が長め（medium）なので、この用途には過剰なため
    // thinkingLevelをlowに下げて応答を速くする（対応していないモデルの場合はエラーになり、
    // 呼び出し側のフォールバック処理で次の候補モデルに切り替わるだけなので安全）。
    const modelPayload = payload;
    if (model.indexOf('lite') === -1) {
      modelPayload.generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    } else {
      delete modelPayload.generationConfig.thinkingConfig;
    }

    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      const res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(modelPayload),
        muteHttpExceptions: true
      });
      code = res.getResponseCode();
      body = res.getContentText();

      if (code === 200) break outer;

      const isRetryable = (code === 503 || code === 429 || code === 500);
      lastError = 'モデル「' + model + '」でエラー (' + code + '): ' + body;

      if (!isRetryable) {
        // モデル名が存在しない(404)等、リトライしても無意味なエラーは次のモデルにすぐ切り替える
        break;
      }
      if (attempt < attemptsPerModel) {
        Utilities.sleep(attempt * 2500); // 2.5秒, 5秒と待ち時間を増やしながら同じモデルで再試行
      }
    }
    // このモデルでは駄目だったので、次の候補モデルへ（あれば）
  }

  if (code !== 200) {
    throw new Error(
      'Gemini APIが混雑しているか、一時的に利用できません。候補モデル（' + models.join(', ') + '）をすべて試しましたが読み取りに失敗しました。' +
      '少し時間をおいてから、もう一度「読み取る」を押してください。（詳細: ' + lastError + '）'
    );
  }

  const json = JSON.parse(body);
  const text = json.candidates && json.candidates[0] && json.candidates[0].content &&
    json.candidates[0].content.parts && json.candidates[0].content.parts[0] &&
    json.candidates[0].content.parts[0].text;
  if (!text) {
    throw new Error('Gemini APIから読み取り結果を取得できませんでした。レスポンス: ' + body);
  }
  return JSON.parse(text);
}

// ===== クライアントから呼ばれる関数 =====

// ===== 日付・宛先（セクション）の自動判定 =====

function isValidDateStr_(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

// entriesの中から、最初に見つかった有効な納品日（YYYY-MM-DD）を使う。
// 複数枚重ねて撮影していて2枚目以降の納品書の情報が見えない場合、1枚目の情報が
// 他のエントリにも引き継がれているはずなので、先頭から探せば十分。
function autoDetectDate_(entries) {
  for (let i = 0; i < entries.length; i++) {
    const d = entries[i] && entries[i].delivery_date;
    if (isValidDateStr_(d)) return d;
  }
  return null;
}

/**
 * 宛先（セクション）を自動的に決める。
 * グループ分けが無い店舗（storeConfig.sections === null）は常にFLAT_SECTION_を返す。
 * グループ分けがある店舗は、次の順で試す。
 *   1. hintMatcherが設定されていれば、納品書の「納入先」記載から判定（例: 馬場の場所名）
 *   2. すでに学習済み（過去に手動で選んだ実績がある）仕入先なら、その対応から判定
 * どちらでも決まらなければ { section: null } を返し、呼び出し側は手動選択を促す。
 */
function resolveSection_(storeKey, storeConfig, sheet, entries) {
  if (!storeConfig.sections) return { section: FLAT_SECTION_, auto: true };

  if (storeConfig.hintMatcher) {
    for (let i = 0; i < entries.length; i++) {
      const m = storeConfig.hintMatcher(entries[i] && entries[i].destination_hint);
      if (m) return { section: m, auto: true };
    }
  }

  for (let s = 0; s < storeConfig.sections.length; s++) {
    const section = storeConfig.sections[s];
    let range;
    try {
      range = getSectionColumnRange_(sheet, storeConfig, section);
    } catch (e) {
      continue; // その店舗のこの月のシートに、まだこのセクションの列が無い等の場合はスキップ
    }
    for (let i = 0; i < entries.length; i++) {
      const hit = lookupAlias_(storeKey, section, entries[i] && entries[i].supplier_name, range.headers);
      if (hit) return { section: section, auto: true };
    }
  }

  return { section: null, auto: false };
}

// entries（Geminiの読み取り結果）と、対象のシート範囲から、確認用の行データを組み立てる。
// extractAndPreview・matchEntries の両方から使う共通処理。
function buildRows_(storeKey, entries, sheet, range, row, excludeHeaderNames) {
  return entries.map(function (extracted) {
    // 以前スタッフが手動で選んだ実績があれば、あいまい一致より優先してそれを使う
    const aliasHit = lookupAlias_(storeKey, range.section, extracted.supplier_name, range.headers);
    const match = aliasHit ? { index: aliasHit.index, score: 100, header: aliasHit.header } : findBestMatchColumn_(extracted.supplier_name, range.headers, excludeHeaderNames);
    let existingValue = 0;
    let matchedColLetter = null;
    let matchedHeader = null;

    if (match.index !== -1 && match.score >= 40) {
      const col = range.startCol + match.index;
      matchedColLetter = sheet.getRange(1, col).getA1Notation().replace(/\d+$/, '');
      matchedHeader = match.header;
      existingValue = Number(sheet.getRange(row, col).getValue()) || 0;
    }

    const amount = Math.round(Number(extracted.amount_tax_excluded) || 0);

    return {
      extracted: extracted,
      matchedHeader: matchedHeader,
      matchedColLetter: matchedColLetter,
      matchScore: match.score,
      existingValue: existingValue,
      isPossibleDuplicate: existingValue > 0 && existingValue === amount
    };
  });
}

function filterCandidateHeaders_(headers, excludeHeaderNames) {
  const excludeSet = {};
  (excludeHeaderNames || []).forEach(function (h) { excludeSet[String(h).trim()] = true; });
  return headers.filter(function (h) {
    if (!h || h === '空き') return false;
    const s = String(h);
    if (excludeSet[s.trim()]) return false;
    return s.indexOf('メモ') === -1 && s.indexOf('合計') === -1;
  });
}

/**
 * 画像を読み取り、確認用の情報を返す（この時点ではまだシートに書き込まない）。
 * 画像内に複数件の納品書が写っている場合は、複数件分の配列（rows）を返す。
 * params: { store: string, images: [{data, mimeType}], section?: string, dateStr?: 'yyyy-MM-dd' }
 * section・dateStrを省略（または空）にすると、納品書の記載内容から自動判定する。
 * 複数枚を重ねて撮影していて2枚目以降の宛先・日付が隠れている場合は、
 * 1枚目から読み取れた情報を他のエントリにも共通のものとして使う。
 */
function extractAndPreview(params) {
  const storeKey = params.store;
  const storeConfig = getStoreConfig_(storeKey);
  const images = params.images;
  const requestedSection = params.section || null;
  const requestedDateStr = params.dateStr || null;

  if (!images || images.length === 0) throw new Error('画像がありません。');

  const result = callGemini_(images);
  const entries = result.entries || [];
  if (entries.length === 0) throw new Error('納品書を認識できませんでした。撮り直すか、手動で入力してください。');

  // 日付: 指定が無ければ納品書の記載から自動判定。それも無理なら今日の日付を仮に使う（あとで訂正可能）。
  let dateStr = requestedDateStr;
  let dateAutoDetected = false;
  if (!dateStr) {
    const detected = autoDetectDate_(entries);
    dateStr = detected || Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
    dateAutoDetected = !!detected;
  }

  const ss = SpreadsheetApp.openById(storeConfig.spreadsheetId);
  const sheet = getSheetForDate_(ss, dateStr);

  // 宛先（セクション）: 指定が無ければ自動判定を試みる。グループ分けが無い店舗は常に自動解決される。
  let section = requestedSection;
  let sectionAutoDetected = false;
  if (storeConfig.sections) {
    if (!section) {
      const resolved = resolveSection_(storeKey, storeConfig, sheet, entries);
      if (!resolved.section) {
        // 自動判定できなかった場合は、スタッフに選んでもらう。
        // entriesはそのまま返すので、宛先が決まったらmatchEntriesで（AIを呼び直さず）続きを行える。
        return {
          needsSectionSelection: true,
          entries: entries,
          dateStr: dateStr,
          dateAutoDetected: dateAutoDetected,
          sections: storeConfig.sections
        };
      }
      section = resolved.section;
      sectionAutoDetected = true;
    }
    if (storeConfig.sections.indexOf(section) === -1) throw new Error('宛先（セクション）が不正です。');
  } else {
    section = FLAT_SECTION_;
    sectionAutoDetected = true;
  }

  const range = getSectionColumnRange_(sheet, storeConfig, section);
  range.section = section;
  const row = getDayRow_(dateStr);

  const candidateHeaders = filterCandidateHeaders_(range.headers, storeConfig.excludeHeaderNames);
  const rows = buildRows_(storeKey, entries, sheet, range, row, storeConfig.excludeHeaderNames);

  return {
    sheetName: sheet.getName(),
    row: row,
    section: section,
    sectionAutoDetected: sectionAutoDetected,
    dateStr: dateStr,
    dateAutoDetected: dateAutoDetected,
    candidateHeaders: candidateHeaders,
    entries: entries,
    rows: rows
  };
}

/**
 * extractAndPreviewが宛先を自動判定できなかった場合（needsSectionSelection:true）や、
 * 自動判定された宛先・日付をスタッフが後から選び直した場合に使う。
 * AIを呼び直さず（＝Geminiに課金・時間をかけず）、すでに読み取り済みのentriesを
 * 指定された宛先・日付でシートと突き合わせるだけの軽い処理。
 * params: { store: string, entries: [...], section?: string, dateStr: 'yyyy-MM-dd' }
 * （グループ分けが無い店舗はsectionを省略してよい）
 */
function matchEntries(params) {
  const storeKey = params.store;
  const storeConfig = getStoreConfig_(storeKey);
  const entries = params.entries || [];
  const dateStr = params.dateStr;

  if (entries.length === 0) throw new Error('読み取り結果がありません。もう一度撮影からやり直してください。');
  if (!isValidDateStr_(dateStr)) throw new Error('日付が不正です。');
  const section = resolveEffectiveSection_(storeConfig, params.section);

  const ss = SpreadsheetApp.openById(storeConfig.spreadsheetId);
  const sheet = getSheetForDate_(ss, dateStr);
  const range = getSectionColumnRange_(sheet, storeConfig, section);
  range.section = section;
  const row = getDayRow_(dateStr);

  const candidateHeaders = filterCandidateHeaders_(range.headers, storeConfig.excludeHeaderNames);
  const rows = buildRows_(storeKey, entries, sheet, range, row, storeConfig.excludeHeaderNames);

  return {
    sheetName: sheet.getName(),
    row: row,
    section: section,
    dateStr: dateStr,
    candidateHeaders: candidateHeaders,
    entries: entries,
    rows: rows
  };
}

// 既存のセルの中身（数式または数値）から、加算式の「本体」（先頭の=を除いた部分）を取り出す。
// 数式でなく手入力の数値が入っている場合は、それを最初の項として引き継ぐ。
function buildFormulaBody_(existingFormula, existingValue) {
  const f = String(existingFormula || '');
  if (f.indexOf('=') === 0) return f.substring(1);
  const v = Number(existingValue) || 0;
  return v ? String(v) : '';
}

/**
 * 確認済みの内容を実際にセルへ書き込む（既存値に加算）。
 * あとで内訳を確認できるよう、セルには合計の数値ではなく「=1200+3400+…」のような
 * 加算式として書き込む（セルを選択すると数式バーで内訳が見える）。
 * params: { store, section?, dateStr, headerName, amount, force }
 * 既存値と新しい値がまったく同じ場合、force=false なら書き込まず確認要求を返す。
 */
function commitEntry(params) {
  const storeKey = params.store;
  const storeConfig = getStoreConfig_(storeKey);
  const section = resolveEffectiveSection_(storeConfig, params.section);
  const dateStr = params.dateStr;
  const headerName = params.headerName;
  const amount = Math.round(Number(params.amount));
  const force = !!params.force;

  const ss = SpreadsheetApp.openById(storeConfig.spreadsheetId);
  const sheet = getSheetForDate_(ss, dateStr);
  const range = getSectionColumnRange_(sheet, storeConfig, section);

  const idx = range.headers.findIndex(function (h) {
    return String(h).trim() === String(headerName).trim();
  });
  if (idx === -1) throw new Error('列「' + headerName + '」が見つかりません。');

  const col = range.startCol + idx;
  const row = getDayRow_(dateStr);
  const cell = sheet.getRange(row, col);
  const existingValue = Number(cell.getValue()) || 0;

  if (existingValue > 0 && existingValue === amount && !force) {
    return { needsConfirmation: true, existingValue: existingValue, newAmount: amount };
  }

  const body = buildFormulaBody_(cell.getFormula(), existingValue);
  const newBody = body ? (body + '+' + amount) : String(amount);
  const finalValue = existingValue + amount;
  cell.setFormula('=' + newBody);

  return {
    needsConfirmation: false,
    finalValue: finalValue,
    sheetName: sheet.getName(),
    cell: cell.getA1Notation()
  };
}

/**
 * 複数行をまとめて1回のサーバー呼び出しで書き込む（速度優先版）。
 * commitEntryをスマホ側で1行ずつ順番に呼ぶと、行数ぶんだけ通信の往復が発生して遅くなるため、
 * まとめて渡して1回のシート読み書きで済ませる。
 * params: { store, section?, dateStr, entries: [{ headerName, amount, force, rawSupplierName }, ...] }
 * 戻り値: { results: [{ headerName, needsConfirmation, existingValue?, newAmount?, finalValue?, sheetName?, cell?, error? }, ...], sheetUrl }
 * （needsConfirmation:true の行は書き込まれないので、確認後にforce:trueで再度渡すこと）
 */
function commitEntries(params) {
  const storeKey = params.store;
  const storeConfig = getStoreConfig_(storeKey);
  const section = resolveEffectiveSection_(storeConfig, params.section);
  const dateStr = params.dateStr;
  const entries = params.entries || [];
  if (entries.length === 0) return { results: [] };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000); // 複数人が同時に送信しても壊れないよう、シート更新中はロックする
  try {
    const ss = SpreadsheetApp.openById(storeConfig.spreadsheetId);
    const sheet = getSheetForDate_(ss, dateStr);
    const range = getSectionColumnRange_(sheet, storeConfig, section);
    const row = getDayRow_(dateStr);
    const width = range.endCol - range.startCol + 1;
    const rowRange = sheet.getRange(row, range.startCol, 1, width);
    const rowValues = rowRange.getValues()[0];     // 対象セクションの行を1回だけまとめて読み込む（内訳確認用の計算済み値）
    const rowFormulas = rowRange.getFormulas()[0]; // 既存の数式（あれば）も読み込み、加算式に引き継ぐ

    // 書き戻す内容（数式文字列 or 数値 or 空文字）。未変更のセルはそのまま、変更したセルだけ差し替える。
    const workingCells = rowValues.map(function (v, i) { return rowFormulas[i] ? rowFormulas[i] : v; });
    const runningValue = {};  // idx -> 現在の合計値（同じ列に複数件まとめて加算する場合の途中経過）
    const runningBody = {};   // idx -> 加算式の中身（先頭の=を除いた部分）

    function getRunningValue(idx) {
      if (!(idx in runningValue)) runningValue[idx] = Number(rowValues[idx]) || 0;
      return runningValue[idx];
    }
    function getRunningBody(idx) {
      if (!(idx in runningBody)) runningBody[idx] = buildFormulaBody_(rowFormulas[idx], rowValues[idx]);
      return runningBody[idx];
    }

    const results = [];
    let changed = false;

    entries.forEach(function (entry) {
      const headerName = entry.headerName;
      const amount = Math.round(Number(entry.amount));
      const force = !!entry.force;
      const rawSupplierName = entry.rawSupplierName || '';

      const idx = range.headers.findIndex(function (h) {
        return String(h).trim() === String(headerName).trim();
      });
      if (idx === -1) {
        results.push({ headerName: headerName, error: '列「' + headerName + '」が見つかりません。' });
        return;
      }

      const existingValue = getRunningValue(idx);
      if (existingValue > 0 && existingValue === amount && !force) {
        results.push({ headerName: headerName, needsConfirmation: true, existingValue: existingValue, newAmount: amount });
        return;
      }

      // 実際に書き込んだ列をスタッフが選んだ（または確認した）結果として記憶しておく
      saveAlias_(storeKey, section, rawSupplierName, range.headers[idx]);

      const body = getRunningBody(idx);
      const newBody = body ? (body + '+' + amount) : String(amount);
      runningBody[idx] = newBody;
      runningValue[idx] = existingValue + amount;
      workingCells[idx] = '=' + newBody;
      changed = true;
      results.push({
        headerName: headerName,
        needsConfirmation: false,
        finalValue: runningValue[idx],
        sheetName: sheet.getName(),
        cell: sheet.getRange(row, range.startCol + idx).getA1Notation()
      });
    });

    if (changed) {
      rowRange.setValues([workingCells]); // 変更があった分だけまとめて1回で書き戻す（"="で始まる文字列は数式として反映される）
    }

    // 入力した箇所（その日・そのセクションの行全体）を開いた状態でスプレッドシートを開けるURL。
    // クライアント側の「スプレッドシートを開く」ボタンに使う。
    const sheetUrl = 'https://docs.google.com/spreadsheets/d/' + storeConfig.spreadsheetId +
      '/edit#gid=' + sheet.getSheetId() + '&range=' + encodeURIComponent(rowRange.getA1Notation());

    return { results: results, sheetUrl: sheetUrl };
  } finally {
    lock.releaseLock();
  }
}