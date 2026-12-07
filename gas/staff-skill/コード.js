/**
 * シフト自動作成アプリ - 6.6 スタッフ技能登録LIFFフォーム バックエンド
 * ------------------------------------------------------------
 * このスクリプトは「シフト自動化_マスタ&データ_MVP」スプレッドシートに
 * 束縛して使うことを想定しています（スプレッドシートを開き、
 * 拡張機能 → Apps Script でこのファイルを貼り付けてください）。
 *
 * 対象シート: 店舗マスタ / スタッフマスタ / 技能マスタ / スタッフ技能 / 設定 / 実行ログ
 * 要件定義書 6.6・6.7・5.3 を参照。
 *
 * デプロイ手順の概要は同梱の README を参照してください。
 */

// ==== シート名 ====
const SHEET_NAMES = {
  SETTINGS: '設定',
  STORES: '店舗マスタ',
  STAFF: 'スタッフマスタ',
  SKILLS: '技能マスタ',
  STAFF_SKILLS: 'スタッフ技能',
  LOG: '実行ログ',
};

// ==== 権限ロール ====
const ROLE = {
  STAFF: 'スタッフ',
  MANAGER: '店舗責任者',
  ADMIN: '全体管理者',
};

// ==============================================================
// エントリーポイント
// ==============================================================

function doGet(e) {
  return _json({ ok: true, message: 'シフトアプリ スタッフ技能API is running' });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('リクエストボディがありません');
    }
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    let result;

    switch (action) {
      case 'init':
        result = initForManager(body.lineUserId);
        break;
      case 'getManagerContext':
        result = getManagerContext(body.lineUserId);
        break;
      case 'listStaff':
        result = listStaffForManager(body.lineUserId);
        break;
      case 'getStaffDetail':
        result = getStaffDetail(body.lineUserId, body.staffId);
        break;
      case 'saveStaff':
        result = saveStaff(body.lineUserId, body.staffId, body.data);
        break;
      default:
        throw new Error('不明なaction: ' + action);
    }
    return _json({ ok: true, data: result });
  } catch (err) {
    _notifyError('スタッフ技能API', err);
    return _json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ==============================================================
// シート読み書き共通ヘルパー
// ==============================================================

/**
 * このスクリプトが束縛されているスプレッドシートを返す。
 * (Web Appとして実行された場合でも、束縛スクリプトなら
 *  getActiveSpreadsheet() で正しく取得できる)
 */
function _ss() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * シートを「ヘッダー行の1列目の値」で自動検出して読み込む。
 * 備考行(note)が付いているシート/付いていないシートが混在していても
 * 行番号をハードコードせずに済むようにするための共通処理。
 *
 * 戻り値: {
 *   sheet,            // Sheetオブジェクト
 *   headers,          // ヘッダー配列
 *   headerRowNum,     // ヘッダー行のシート上の行番号(1-indexed)
 *   items: [{ values: [...], rowNum: <シート上の行番号> }, ...] // データ行
 * }
 */
function _readTable(sheetName, expectedFirstHeader) {
  const sheet = _ss().getSheetByName(sheetName);
  if (!sheet) throw new Error('シートが見つかりません: ' + sheetName);

  const values = sheet.getDataRange().getValues();
  let headerRowIndex = -1; // 0-indexed
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === expectedFirstHeader) {
      headerRowIndex = i;
      break;
    }
  }
  if (headerRowIndex === -1) {
    throw new Error('シート「' + sheetName + '」でヘッダー行(' + expectedFirstHeader + ')が見つかりません');
  }

  const headers = values[headerRowIndex];
  const items = [];
  for (let i = headerRowIndex + 1; i < values.length; i++) {
    const row = values[i];
    if (row.join('') === '') continue; // 空行はスキップ
    items.push({ values: row, rowNum: i + 1 }); // 1-indexed のシート行番号
  }

  return { sheet, headers, headerRowNum: headerRowIndex + 1, items };
}

function _toObject(headers, values) {
  const obj = {};
  headers.forEach((h, i) => {
    obj[h] = values[i];
  });
  return obj;
}

function _colIndex(headers, name) {
  const idx = headers.indexOf(name);
  if (idx === -1) throw new Error('列が見つかりません: ' + name);
  return idx + 1; // 1-indexed
}

/**
 * _colIndexと違い、列が無くてもエラーにせず-1を返す。
 * 「あれば使う、無ければ黙ってスキップする」補助列（表示名の参考列など）に使う。
 */
function _colIndexOptional(headers, name) {
  const idx = headers.indexOf(name);
  return idx === -1 ? -1 : idx + 1; // 1-indexed
}

function _splitCsv(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

// ==============================================================
// 設定シート
// ==============================================================

function _getConfig() {
  const { headers, items } = _readTable(SHEET_NAMES.SETTINGS, '項目');
  const config = {};
  items.forEach((item) => {
    const obj = _toObject(headers, item.values);
    config[obj['項目']] = obj['値'];
  });
  return config;
}

// ==============================================================
// 権限まわり
// ==============================================================

/**
 * LINE_UserIDからスタッフマスタの行を検索する。見つからなければnull。
 */
function _findStaffByLineUserId(lineUserId) {
  if (!lineUserId) return null;
  const { headers, items } = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const found = items.find((item) => String(item.values[_colIndex(headers, 'LINE_UserID') - 1]).trim() === String(lineUserId).trim());
  if (!found) return null;
  return { obj: _toObject(headers, found.values), rowNum: found.rowNum, headers };
}

/**
 * 店舗責任者または全体管理者かどうかを判定し、
 * 管理対象の店舗コード一覧とあわせて返す。権限がなければ authorized:false。
 */
function getManagerContext(lineUserId) {
  const found = _findStaffByLineUserId(lineUserId);
  if (!found) return { authorized: false };

  const role = String(found.obj['権限ロール'] || '').trim();
  if (role !== ROLE.MANAGER && role !== ROLE.ADMIN) {
    return { authorized: false };
  }

  let manageStoreCodes;
  if (role === ROLE.ADMIN) {
    const { headers, items } = _readTable(SHEET_NAMES.STORES, '店舗コード');
    manageStoreCodes = items.map((item) => item.values[_colIndex(headers, '店舗コード') - 1]);
  } else {
    manageStoreCodes = _splitCsv(found.obj['管理店舗コード']);
  }

  return {
    authorized: true,
    displayName: found.obj['表示名'],
    role: role,
    manageStoreCodes: manageStoreCodes,
  };
}

function _requireManager(lineUserId) {
  const ctx = getManagerContext(lineUserId);
  if (!ctx.authorized) throw new Error('この操作を行う権限がありません');
  return ctx;
}

// ==============================================================
// 6.6-2: スタッフ一覧画面
// ==============================================================

/**
 * staffTable（既に_readTable済みのもの）とmanageStoreCodesから
 * 一覧表示用のスタッフリストを組み立てる共通ロジック。
 * listStaffForManagerとinitForManagerの両方から使う
 * （initForManager側はSTAFFシートの読み込みを1回にまとめるための共通化）。
 */
function _buildStaffList(staffTable, manageStoreCodes) {
  const skillTable = _readTable(SHEET_NAMES.STAFF_SKILLS, 'スタッフID');

  const staffIdCol = _colIndex(staffTable.headers, 'スタッフID') - 1;
  const nameCol = _colIndex(staffTable.headers, '表示名') - 1;
  const storeCol = _colIndex(staffTable.headers, '所属店舗コード') - 1;
  const activeCol = _colIndex(staffTable.headers, '有効フラグ') - 1;

  const skillStaffIdCol = _colIndex(skillTable.headers, 'スタッフID') - 1;

  const skillCountByStaffId = {};
  skillTable.items.forEach((item) => {
    const sid = item.values[skillStaffIdCol];
    skillCountByStaffId[sid] = (skillCountByStaffId[sid] || 0) + 1;
  });

  const list = staffTable.items
    .filter((item) => {
      const storeCode = String(item.values[storeCol]).trim();
      const active = String(item.values[activeCol]).trim().toUpperCase();
      return manageStoreCodes.indexOf(storeCode) !== -1 && active === 'TRUE';
    })
    .map((item) => {
      const staffId = item.values[staffIdCol];
      const skillCount = skillCountByStaffId[staffId] || 0;
      return {
        staffId: staffId,
        displayName: item.values[nameCol],
        storeCode: item.values[storeCol],
        skillCount: skillCount,
        hasNoSkills: skillCount === 0,
      };
    });

  // 技能未登録のスタッフを先頭に、それ以外は表示名で並べる
  list.sort((a, b) => {
    if (a.hasNoSkills !== b.hasNoSkills) return a.hasNoSkills ? -1 : 1;
    return String(a.displayName).localeCompare(String(b.displayName), 'ja');
  });

  return list;
}

function listStaffForManager(lineUserId) {
  const ctx = _requireManager(lineUserId);
  const staffTable = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const staffList = _buildStaffList(staffTable, ctx.manageStoreCodes);
  return { manager: ctx, staffList: staffList };
}

/**
 * 6.5.1: 画面初期表示専用。getManagerContext + listStaffForManagerを
 * 1回のリクエストにまとめたもの（フロント側の初回読み込みを高速化するため）。
 * STAFFシートの読み込みを1回で済ませる。
 */
function initForManager(lineUserId) {
  if (!lineUserId) return { authorized: false };

  // STAFFシートはここで1回だけ読み込み、権限チェックと一覧作成の両方に使い回す
  // （getManagerContext + listStaffForManagerを別々に呼ぶと同じシートを2回読むことになるため）。
  const staffTable = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const lineIdCol = _colIndex(staffTable.headers, 'LINE_UserID') - 1;
  const found = staffTable.items.find((item) => String(item.values[lineIdCol]).trim() === String(lineUserId).trim());
  if (!found) return { authorized: false };

  const foundObj = _toObject(staffTable.headers, found.values);
  const role = String(foundObj['権限ロール'] || '').trim();
  if (role !== ROLE.MANAGER && role !== ROLE.ADMIN) {
    return { authorized: false };
  }

  let manageStoreCodes;
  if (role === ROLE.ADMIN) {
    const { headers, items } = _readTable(SHEET_NAMES.STORES, '店舗コード');
    manageStoreCodes = items.map((item) => item.values[_colIndex(headers, '店舗コード') - 1]);
  } else {
    manageStoreCodes = _splitCsv(foundObj['管理店舗コード']);
  }

  const ctx = {
    authorized: true,
    displayName: foundObj['表示名'],
    role: role,
    manageStoreCodes: manageStoreCodes,
  };

  const staffList = _buildStaffList(staffTable, manageStoreCodes);

  return { authorized: true, manager: ctx, staffList: staffList };
}

// ==============================================================
// 6.6-3: スタッフ詳細・登録画面
// ==============================================================

function getStaffDetail(lineUserId, staffId) {
  if (!lineUserId) throw new Error('この操作を行う権限がありません');

  // STAFF・STORESの読み込みをそれぞれ1回にまとめる
  // （以前は_requireManager内と本体内で同じシートを2回ずつ読んでいた）。
  const staffTable = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const lineIdCol = _colIndex(staffTable.headers, 'LINE_UserID') - 1;
  const meItem = staffTable.items.find((item) => String(item.values[lineIdCol]).trim() === String(lineUserId).trim());
  if (!meItem) throw new Error('この操作を行う権限がありません');
  const meObj = _toObject(staffTable.headers, meItem.values);
  const role = String(meObj['権限ロール'] || '').trim();
  if (role !== ROLE.MANAGER && role !== ROLE.ADMIN) {
    throw new Error('この操作を行う権限がありません');
  }

  const storeTable = _readTable(SHEET_NAMES.STORES, '店舗コード');
  const storeCodeCol = _colIndex(storeTable.headers, '店舗コード') - 1;

  const manageStoreCodes = role === ROLE.ADMIN
    ? storeTable.items.map((item) => item.values[storeCodeCol])
    : _splitCsv(meObj['管理店舗コード']);

  const staffItem = staffTable.items.find((item) => item.values[_colIndex(staffTable.headers, 'スタッフID') - 1] === staffId);
  if (!staffItem) throw new Error('スタッフが見つかりません: ' + staffId);
  const staff = _toObject(staffTable.headers, staffItem.values);

  if (manageStoreCodes.indexOf(String(staff['所属店舗コード']).trim()) === -1) {
    throw new Error('このスタッフを編集する権限がありません');
  }

  const skillMasterTable = _readTable(SHEET_NAMES.SKILLS, '技能コード');
  const skillMasterList = skillMasterTable.items.map((item) => _toObject(skillMasterTable.headers, item.values));

  const staffSkillTable = _readTable(SHEET_NAMES.STAFF_SKILLS, 'スタッフID');
  const myStaffSkills = staffSkillTable.items
    .map((item) => _toObject(staffSkillTable.headers, item.values))
    .filter((row) => row['スタッフID'] === staffId);

  const positions = skillMasterList.map((sk) => {
    const mine = myStaffSkills.find((row) => row['技能コード'] === sk['技能コード']);
    return {
      skillCode: sk['技能コード'],
      skillName: sk['技能名'],
      selected: !!mine,
      level: mine ? mine['習熟レベル'] : '',
    };
  });

  const allStores = storeTable.items.map((item) => {
    const row = _toObject(storeTable.headers, item.values);
    return { code: row['店舗コード'], name: row['店舗名'] };
  });

  return {
    staffId: staff['スタッフID'],
    displayName: staff['表示名'],
    storeCode: staff['所属店舗コード'],
    joinedYm: staff['入社年月'],
    employmentType: staff['雇用形態'],
    helpStoreCodes: _splitCsv(staff['応援可能店舗コード']),
    positions: positions,
    allStores: allStores,
  };
}

// ==============================================================
// 6.6-4: 保存(差分更新)
// ==============================================================

/**
 * data: {
 *   joinedYm: '2024-04',
 *   employmentType: 'アルバイト',
 *   helpStoreCodes: ['BABA_HANARE', 'KOENJI'],
 *   positions: [{ skillCode: 'MENDAI', selected: true, level: '中級' }, ...]
 * }
 */
/**
 * 書き込み系はLockServiceで排他制御する。
 * クライアント側でリクエストがタイムアウトして再送されても、GAS側の
 * 実行はキャンセルされず裏で動き続ける。複数の書き込みが同時に
 * スプレッドシートの行削除・行追加を行うと、内部的な競合で処理が
 * 長時間「実行中」のまま止まってしまうことがあったため、ロックを取れない
 * 場合は待たずにエラーを返し、クライアント側のリトライに委ねる。
 */
function saveStaff(lineUserId, staffId, data) {
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(8000); // 最大8秒待って取得できなければ諦める
  if (!gotLock) {
    throw new Error('他の保存処理が混み合っています。少し待ってからもう一度お試しください。');
  }
  try {
    return _saveStaffLocked(lineUserId, staffId, data);
  } finally {
    lock.releaseLock();
  }
}

function _saveStaffLocked(lineUserId, staffId, data) {
  const ctx = _requireManager(lineUserId);

  const staffTable = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const staffItem = staffTable.items.find((item) => item.values[_colIndex(staffTable.headers, 'スタッフID') - 1] === staffId);
  if (!staffItem) throw new Error('スタッフが見つかりません: ' + staffId);

  const staffRow = _toObject(staffTable.headers, staffItem.values);
  if (ctx.manageStoreCodes.indexOf(String(staffRow['所属店舗コード']).trim()) === -1) {
    throw new Error('このスタッフを編集する権限がありません');
  }

  const sheet = staffTable.sheet;
  const rowNum = staffItem.rowNum;

  if (data.joinedYm !== undefined && data.joinedYm !== null && data.joinedYm !== '') {
    sheet.getRange(rowNum, _colIndex(staffTable.headers, '入社年月')).setValue(data.joinedYm);
  }
  if (data.employmentType) {
    sheet.getRange(rowNum, _colIndex(staffTable.headers, '雇用形態')).setValue(data.employmentType);
  }
  if (data.helpStoreCodes) {
    sheet.getRange(rowNum, _colIndex(staffTable.headers, '応援可能店舗コード')).setValue(data.helpStoreCodes.join(','));
  }

  _saveStaffSkills(staffId, staffRow['表示名'], data.positions || []);

  _log('スタッフ技能保存', staffId + ' を ' + ctx.displayName + ' が更新');

  return { saved: true };
}

/**
 * スタッフ技能シートを「選択されたポジション一覧」に合わせて差分更新する。
 * - 選択解除されたポジション → 行削除
 * - 選択されたままレベル変更 → レベルだけ更新
 * - 新規に選択されたポジション → 行追加
 *
 * 「表示名（参考）」列がシートにあれば、保存のたびにその人の現在の表示名を
 * 書き込む（無ければ何もしない）。スタッフIDだけだと誰の行か分かりにくい、
 * という理由で追加した、人が見るためだけの参考列。差分判定は引き続き
 * スタッフID列で行うので、この列が無くても・古い値のままでも動作に影響しない。
 */
function _saveStaffSkills(staffId, displayName, positions) {
  const table = _readTable(SHEET_NAMES.STAFF_SKILLS, 'スタッフID');
  const sheet = table.sheet;
  const staffIdCol = _colIndex(table.headers, 'スタッフID');
  const skillCodeCol = _colIndex(table.headers, '技能コード');
  const levelCol = _colIndex(table.headers, '習熟レベル');
  const nameCol = _colIndexOptional(table.headers, '表示名（参考）');

  const existing = table.items.filter((item) => item.values[staffIdCol - 1] === staffId);
  const selected = positions.filter((p) => p.selected);

  // 1) 選択解除された行を削除(行番号が大きい方から削除しないとズレる)
  const toDelete = existing.filter((item) => !selected.some((p) => p.skillCode === item.values[skillCodeCol - 1]));
  toDelete
    .sort((a, b) => b.rowNum - a.rowNum)
    .forEach((item) => sheet.deleteRow(item.rowNum));

  // 2) 既存行のレベル更新（表示名が変わっていれば参考列も更新）
  existing.forEach((item) => {
    const match = selected.find((p) => p.skillCode === item.values[skillCodeCol - 1]);
    if (match) {
      sheet.getRange(item.rowNum, levelCol).setValue(match.level || '');
      if (nameCol !== -1) {
        sheet.getRange(item.rowNum, nameCol).setValue(displayName || '');
      }
    }
  });

  // 3) 新規ポジションの追加
  const existingCodes = existing.map((item) => item.values[skillCodeCol - 1]);
  const newOnes = selected.filter((p) => existingCodes.indexOf(p.skillCode) === -1);
  newOnes.forEach((p) => {
    sheet.appendRow([staffId, p.skillCode, p.level || '', '']);
    if (nameCol !== -1) {
      sheet.getRange(sheet.getLastRow(), nameCol).setValue(displayName || '');
    }
  });
}

/**
 * 「表示名（参考）」列を後から追加した場合に、既存のスタッフ技能の行にも
 * 一括で表示名を埋めるための一回限りの手動実行用関数。
 * Apps Scriptエディタでこの関数を選んで「実行」を押すと、
 * スタッフ技能シートの全行に、スタッフマスタから引いた表示名を書き込む。
 */
function backfillStaffSkillDisplayNames() {
  const staffTable = _readTable(SHEET_NAMES.STAFF, 'スタッフID');
  const staffIdCol = _colIndex(staffTable.headers, 'スタッフID') - 1;
  const nameColInStaff = _colIndex(staffTable.headers, '表示名') - 1;
  const nameByStaffId = {};
  staffTable.items.forEach((item) => {
    nameByStaffId[item.values[staffIdCol]] = item.values[nameColInStaff];
  });

  const table = _readTable(SHEET_NAMES.STAFF_SKILLS, 'スタッフID');
  const staffIdCol2 = _colIndex(table.headers, 'スタッフID');
  const nameCol = _colIndex(table.headers, '表示名（参考）'); // 未追加ならここでエラーになる（先にE2に見出しを追加してください）

  table.items.forEach((item) => {
    const staffId = item.values[staffIdCol2 - 1];
    table.sheet.getRange(item.rowNum, nameCol).setValue(nameByStaffId[staffId] || '');
  });
}

// ==============================================================
// 6.7: 新規スタッフの自動検知（スマレジ登録フォーム連携）は
// 別途実装予定（今回は6.6のみ対応）。実装時は別ファイルに追加する想定。
// ==============================================================

// ==============================================================
// ログ・エラー通知
// ==============================================================

function _log(kind, content) {
  try {
    const sheet = _ss().getSheetByName(SHEET_NAMES.LOG);
    if (!sheet) return;
    sheet.appendRow([new Date(), kind, content]);
  } catch (e) {
    // ログ失敗は握りつぶす(本処理を止めない)
  }
}

/**
 * エラーを実行ログに記録する。LINE通知チャネルが決まったら、
 * ここから _getConfig() の LINE_CHANNEL_ACCESS_TOKEN / NOTIFY_USER_ID を使って
 * プッシュ通知を送る処理を追加する(6.5参照、現時点では未接続)。
 */
function _notifyError(context, err) {
  const message = context + ': ' + (err && err.message ? err.message : String(err));
  _log('エラー', message);
  // TODO: 6.5の通知チャネル方針が決まり次第、LINEへのプッシュ通知を実装する
  // const config = _getConfig();
  // if (config['LINE_CHANNEL_ACCESS_TOKEN'] && config['NOTIFY_USER_ID']) { ... }
}