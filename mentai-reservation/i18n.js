/* ===========================================================
 * 日本語 / English 切り替え（予約画面・予約確認画面で共通）
 *  ・最初の言語：この端末で前回えらんだ言語 → LINEの言語 → 端末の言語
 *  ・画面右上のボタンで、いつでも切り替えられる
 *  ・文言を直したいときは、このファイルの ja / en を書き換える
 * =========================================================*/
(function () {
  var SAVE_KEY = 'mentaiLang';

  var DICT = {
    ja: {
      htmlLang: 'ja',
      langBtn: 'English',
      loading: '読み込み中...',
      loadFail: '読み込みに失敗しました。LINEアプリから開き直してください。',
      netFail: '現在、混み合っているか、通信が不安定です。少し時間をおいて、もう一度お試しください。',
      processing: '処理中...',
      back: '戻る',

      /* ---- 予約画面 ---- */
      title: '明太フランス予約',
      priceHead: '1個 {p}円（税込）',
      lblDate: '受け取り日',
      legOk: '予約できる', legOff: '予約できない', legSel: '選択中',
      calTitle: '{y}年{m}月',
      dow: ['日', '月', '火', '水', '木', '金', '土'],
      badgeFull: '完売', badgeHoliday: '休',
      lblShift: '受け取り便',
      lblQty: '個数',
      lblPickup: 'ご来店の予定時刻（目安）',
      lblName: 'お名前（カタカナ）',
      namePh: 'ヤマダ タロウ',
      nameHint: 'お店で呼びやすいよう、カタカナで入力してください（ひらがなで入れると自動でカタカナになります）',
      nameOk: '✓ カタカナで入力されています',
      nameErr: 'カタカナで入力してください（漢字・英字は使えません）。例：ヤマダ タロウ',
      lblPhone: '電話番号',
      phonePh: '09012345678',
      phoneHint: 'ハイフンなしの数字で入力してください（携帯は11桁、固定電話は10桁）',
      phoneOk: '✓ 電話番号の形式は正しいです',
      phoneErr: '電話番号が正しくありません（携帯は 090/080/070/050 から始まる11桁、固定電話は 0 から始まる10桁）',
      phoneSavedText: '電話番号：{p}',
      phoneSavedHint: '前回ご入力の電話番号です（一部を伏せて表示）。変えるときは「変更する」を押してください。',
      phoneChange: '変更する',
      submit: 'この内容で予約する',
      sending: '送信中...',
      friendAsk: 'ご予約の前に、公式アカウントの友だち追加をお願いします。',
      friendBtn: '友だち追加する',
      calFail: 'カレンダーの取得に失敗しました。LINEアプリから開き直してください。',
      noDays: '現在、予約できる日がありません。',
      selectedDate: '選択中：{d}',
      stockFail: '在庫情報の取得に失敗しました',
      stockTitle: '{d} の残り本数',
      shiftLine: '{n}（{t}〜）',
      soldOut: '完売',
      closedRemain: '受付終了（残り {n}個）',
      remain: '残り {n}個',
      limitReached: 'この日は1人様{m}本までです。すでに{c}本ご予約済みのため、これ以上ご予約いただけません。',
      alreadyHave: 'この日はすでに{c}本ご予約済みです。あと{r}本までご予約いただけます。',
      pickupAround: '{t} ごろ',
      pickupStart: '（便の開始時刻）',
      pickupNone: '指定なし（{l}までにお越しください）',
      pickupHintDefault: 'ご予約の便の開始時刻（{v}）が入っています。遅れて来店される場合は、時刻を変更してください。',
      pickupHintMain: '受け取り期限は {l} までです。期限を過ぎると自動でキャンセルとなり、商品は店頭で販売します。来店予定時刻は、予定の時刻より前なら「予約確認」から変更できます。',
      qtyPrice: '1個 {p}円 × {q}個 ＝ 合計 <b>{a}円</b>（税込）',
      qtyNote: '1人様、同じ日に全便合わせて{m}本までです（この日はあと{r}本）',
      errDate: '受け取り日を選択してください',
      errShift: '受け取り便を選択してください',
      errNameEmpty: 'お名前をカタカナで入力してください',
      errNameBad: 'お名前はカタカナで入力してください（漢字・英字は使えません）。例：ヤマダ タロウ',
      errPhoneEmpty: '電話番号を入力してください',
      errPhoneBad: '電話番号が正しくありません。ハイフンなしの数字で入力してください（携帯は11桁、固定電話は10桁）。',
      done: 'ご予約が完了しました！LINEに確認メッセージが届きます。',
      failReserve: '予約に失敗しました',
      cfTitle: 'ご予約の前にご確認ください',
      cfDateShift: '{d}　{s}',
      cfQtyAmt: '{q}個　{a}円（税込）',
      cfArrive: '来店予定：{t}',
      cfArriveAround: '{t} ごろ',
      cfNoPref: '指定なし',
      cfName: 'お名前：{n}',
      cfPayTitle: 'お会計について',
      cfPayBody: 'レジがひとつしかないため、ご予約いただいたお客様も、混雑状況やお時間によっては列に並んでいただく場合もございます。<br>そのため、ご予約いただいたお時間よりも、お受け取りが遅くなってしまう場合がございます。<br>お時間に余裕を持ってご来店ください。',
      cfLastTitle: '最終お受け取り時間',
      cfLastBody: 'ご予約商品の最終お受け取り時間は17時となります。<br>遅れる場合はご連絡いただけますようお願いいたします。<br>ご連絡がない場合はキャンセル扱いとさせていただきます。',
      cfOk: '確認しました（予約を確定する）',

      /* ---- 予約確認画面（my.html） ---- */
      myTitle: 'ご予約の確認・キャンセル',
      mySub: '明太フランス',
      newRes: '新しく予約する',
      myEmpty: '現在、ご予約はありません。',
      myFetchFail: '予約の取得に失敗しました',
      myQty: '個数：{q}個',
      myMoney: '金額：{p}円 × {q}個 ＝ <b>{a}円</b>（税込・お支払いは店頭で）',
      myArrive: '来店予定：{t}',
      myDeadline: '受け取り期限：{t}まで（過ぎると自動でキャンセルになります）',
      myName: 'お名前：{n} 様',
      myId: '予約番号：{i}',
      myHanded: 'お渡し済みです（{t}）',
      myChangeBtn: '来店予定時刻を変更する',
      myCantChange: '来店予定時刻を過ぎているため、時刻の変更はできません。',
      myLocked: '当日朝7時を過ぎているため、アプリからはキャンセルできません。お手数ですが店舗にお電話ください。',
      myCancelBtn: 'この予約をキャンセルする',
      myChangeTitle: '来店予定時刻',
      myChangeNote: '時刻を過ぎると変更できなくなります。最終お受け取り時間（17:00）を過ぎると、自動でキャンセルになります。',
      mySave: 'この時刻に変更する',
      myChanged: '来店予定時刻を変更しました。LINEに確認メッセージが届きます。',
      myChangeFail: '変更に失敗しました',
      myConfirmQ: '本当にキャンセルしますか？',
      myYes: 'はい、キャンセルする',
      myCancelled: 'キャンセルしました。LINEに確認メッセージが届きます。',
      myCancelFail: 'キャンセルに失敗しました',
      telBtn: '📞 馬場FLATに電話する',
      telHours: '受付時間 8:30〜19:00',
      telNote: '※{h}（時間外はつながりません）',
      wantsTelRe: 'お電話'
    },

    en: {
      htmlLang: 'en',
      langBtn: '日本語',
      loading: 'Loading...',
      loadFail: 'Failed to load. Please reopen this page from the LINE app.',
      netFail: 'The service is busy or your connection is unstable. Please wait a moment and try again.',
      processing: 'Processing...',
      back: 'Back',

      title: 'Mentai France Reservation',
      priceHead: '¥{p} each (tax incl.)',
      lblDate: 'Pickup date',
      legOk: 'Available', legOff: 'Unavailable', legSel: 'Selected',
      calTitle: '{mn} {y}',
      dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      badgeFull: 'Full', badgeHoliday: 'Closed',
      lblShift: 'Pickup batch',
      lblQty: 'Quantity',
      lblPickup: 'Planned arrival time (approx.)',
      lblName: 'Name',
      namePh: 'Taro Smith',
      nameHint: 'Please enter your name in English letters (or katakana) so our staff can call you easily.',
      nameOk: '✓ Looks good',
      nameErr: 'Please use English letters or katakana only (no kanji). e.g. Taro Smith',
      lblPhone: 'Phone number',
      phonePh: '09012345678',
      phoneHint: 'Japanese number: digits only, no hyphens (mobile 11 digits, landline 10). Overseas number: start with + and the country code (e.g. +14155550123).',
      phoneOk: '✓ The phone number format looks correct',
      phoneErr: 'The phone number is not valid. Japanese number: mobile 11 digits (090/080/070/050…), landline 10 digits. Overseas number: + and the country code, 8–15 digits in total.',
      phoneSavedText: 'Phone: {p}',
      phoneSavedHint: 'This is the phone number you entered last time (partly hidden). Tap "Change" to use a different one.',
      phoneChange: 'Change',
      submit: 'Reserve',
      sending: 'Sending...',
      friendAsk: 'Please add our official LINE account as a friend before reserving.',
      friendBtn: 'Add as friend',
      calFail: 'Failed to load the calendar. Please reopen this page from the LINE app.',
      noDays: 'No dates are available for booking right now.',
      selectedDate: 'Selected: {d}',
      stockFail: 'Failed to load availability.',
      stockTitle: 'Remaining on {d}',
      shiftLine: '{n} (from {t})',
      soldOut: 'Sold out',
      closedRemain: 'Closed ({n} left)',
      remain: '{n} left',
      limitReached: 'The limit is {m} per person per day. You have already reserved {c} for this date, so no more can be added.',
      alreadyHave: 'You have already reserved {c} for this date. You can reserve up to {r} more.',
      pickupAround: 'around {t}',
      pickupStart: ' (batch start time)',
      pickupNone: 'No preference (please arrive by {l})',
      pickupHintDefault: 'The start time of your batch ({v}) is selected. If you will arrive later, please change the time. ',
      pickupHintMain: 'The pickup deadline is {l}. After that, your reservation is automatically cancelled and the item is sold in store. You can change your arrival time from "My reservations" until the planned time.',
      qtyPrice: '¥{p} × {q} = Total <b>¥{a}</b> (tax incl.)',
      qtyNote: 'Up to {m} per person per day, all batches combined ({r} more available for this date)',
      errDate: 'Please select a pickup date.',
      errShift: 'Please select a pickup batch.',
      errNameEmpty: 'Please enter your name.',
      errNameBad: 'Please use English letters or katakana only (no kanji). e.g. Taro Smith',
      errPhoneEmpty: 'Please enter your phone number.',
      errPhoneBad: 'The phone number is not valid. Japanese number: digits only, no hyphens (mobile 11 digits, landline 10). Overseas number: start with + and the country code (e.g. +14155550123).',
      done: 'Your reservation is complete! A confirmation message will arrive on LINE.',
      failReserve: 'The reservation failed.',
      cfTitle: 'Please confirm before reserving',
      cfDateShift: '{d}  {s}',
      cfQtyAmt: '{q} item(s) – ¥{a} (tax incl.)',
      cfArrive: 'Arrival: {t}',
      cfArriveAround: 'around {t}',
      cfNoPref: 'No preference',
      cfName: 'Name: {n}',
      cfPayTitle: 'About payment',
      cfPayBody: 'We have only one cash register, so even customers with a reservation may have to wait in line depending on how busy we are.<br>As a result, receiving your order may take longer than your reserved time.<br>Please allow plenty of time when you visit.',
      cfLastTitle: 'Final pickup time',
      cfLastBody: 'The final pickup time for reserved items is 5:00 PM.<br>If you will be late, please contact us.<br>If we do not hear from you, your reservation will be treated as cancelled.',
      cfOk: 'I understand – Complete reservation',

      myTitle: 'My reservations / Cancel',
      mySub: 'Mentai France',
      newRes: 'Make a new reservation',
      myEmpty: 'You have no reservations right now.',
      myFetchFail: 'Failed to load your reservations.',
      myQty: 'Quantity: {q}',
      myMoney: 'Amount: ¥{p} × {q} = <b>¥{a}</b> (tax incl., pay in store)',
      myArrive: 'Arrival: {t}',
      myDeadline: 'Pickup deadline: {t} (automatically cancelled after this time)',
      myName: 'Name: {n}',
      myId: 'Reservation no.: {i}',
      myHanded: 'Already picked up ({t})',
      myChangeBtn: 'Change arrival time',
      myCantChange: 'The planned arrival time has passed, so it can no longer be changed.',
      myLocked: 'Cancellation is closed after 7:00 AM on the pickup day. Please call the store.',
      myCancelBtn: 'Cancel this reservation',
      myChangeTitle: 'Arrival time',
      myChangeNote: 'The time cannot be changed once it has passed. Reservations are automatically cancelled after the final pickup time (17:00).',
      mySave: 'Change to this time',
      myChanged: 'Your arrival time has been changed. A confirmation message will arrive on LINE.',
      myChangeFail: 'The change failed.',
      myConfirmQ: 'Are you sure you want to cancel?',
      myYes: 'Yes, cancel',
      myCancelled: 'Your reservation has been cancelled. A confirmation message will arrive on LINE.',
      myCancelFail: 'The cancellation failed.',
      telBtn: '📞 Call Baba FLAT',
      telHours: 'Open 8:30–19:00',
      telNote: '*{h} (we cannot answer outside these hours)',
      wantsTelRe: 'call the store'
    }
  };

  var MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var lang = 'ja';

  function detect() {
    try {
      var s = localStorage.getItem(SAVE_KEY);
      if (s === 'ja' || s === 'en') return s;
    } catch (e) {}
    var n = String((navigator.language || 'ja')).toLowerCase();
    return n.indexOf('ja') === 0 ? 'ja' : 'en';
  }

  function t(key, p) {
    var v = DICT[lang][key];
    if (v === undefined) v = DICT.ja[key];
    if (typeof v !== 'string') return v;
    return v.replace(/\{(\w+)\}/g, function (m, k) { return (p && p[k] !== undefined) ? p[k] : m; });
  }

  // 日付 'YYYY-MM-DD' を、いまの言語の読みやすい形に（例：12月5日（土） / Dec 5 (Sat)）
  function fmtDate(s) {
    var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
    var w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (lang === 'en') return MONTHS_EN_SHORT[m - 1] + ' ' + d + ' (' + DICT.en.dow[w] + ')';
    return m + '月' + d + '日（' + DICT.ja.dow[w] + '）';
  }

  function calTitle(y, m) {
    return lang === 'en' ? t('calTitle', { mn: MONTHS_EN[m - 1], y: y }) : t('calTitle', { y: y, m: m });
  }

  // 便の名前：'1便' → 英語では 'Batch 1'
  function shiftName(n) {
    if (lang !== 'en') return n;
    var m = /^(\d+)便$/.exec(String(n));
    return m ? 'Batch ' + m[1] : String(n);
  }

  // 静的な文言を差し替える：data-i18n（文字）／data-i18n-html（HTML）／data-i18n-ph（入力例）
  function applyStatic() {
    document.documentElement.lang = DICT[lang].htmlLang;
    var els = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < els.length; i++) els[i].textContent = t(els[i].getAttribute('data-i18n'));
    els = document.querySelectorAll('[data-i18n-html]');
    for (i = 0; i < els.length; i++) els[i].innerHTML = t(els[i].getAttribute('data-i18n-html'));
    els = document.querySelectorAll('[data-i18n-ph]');
    for (i = 0; i < els.length; i++) els[i].setAttribute('placeholder', t(els[i].getAttribute('data-i18n-ph')));
    var title = document.querySelector('title[data-i18n-title]');
    if (title) document.title = t(title.getAttribute('data-i18n-title'));
    var btn = document.getElementById('langBtn');
    if (btn) btn.textContent = t('langBtn');
  }

  function setLang(l, remember) {
    if (l !== 'ja' && l !== 'en') return;
    lang = l;
    if (remember) { try { localStorage.setItem(SAVE_KEY, l); } catch (e) {} }
    applyStatic();
    if (typeof window.onLangChange === 'function') window.onLangChange();
  }

  // LINEの言語を、まだ言語をえらんでいない人にだけ使う
  function adoptLineLanguage(lineLang) {
    var saved = null;
    try { saved = localStorage.getItem(SAVE_KEY); } catch (e) {}
    if (saved === 'ja' || saved === 'en' || !lineLang) return;
    setLang(String(lineLang).toLowerCase().indexOf('ja') === 0 ? 'ja' : 'en', false);
  }

  function toggle() { setLang(lang === 'ja' ? 'en' : 'ja', true); }

  lang = detect();

  window.I18N = {
    t: t, fmtDate: fmtDate, calTitle: calTitle, shiftName: shiftName,
    applyStatic: applyStatic, setLang: setLang, toggle: toggle, adoptLineLanguage: adoptLineLanguage,
    get lang() { return lang; }
  };
  window.t = t;

  document.addEventListener('DOMContentLoaded', function () {
    applyStatic();
    var btn = document.getElementById('langBtn');
    if (btn) btn.addEventListener('click', toggle);
  });
})();
