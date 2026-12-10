// src/constants/cleaning.js
// 清掃チェックの標準項目と日付まわりの共通処理（Firebase に依存しない）。

// 紙の「おそうじカレンダー」に基づく標準清掃項目
// weekdays: 実施する曜日（0=日, 1=月 ... 6=土）。空配列は「毎日（曜日問わず）」。
export const DEFAULT_CLEANING_ITEMS = [
  { name: '水耕ハウスの清掃・整理整頓', frequencyLabel: '毎日', weekdays: [] },
  { name: 'トイレの清掃', frequencyLabel: '毎日', weekdays: [] },
  { name: '収穫用ハサミ・収穫トレイの洗浄', frequencyLabel: '使用後', weekdays: [] },
  { name: '作業台の清掃', frequencyLabel: '使用前後', weekdays: [] },
  { name: '資材管理室の清掃', frequencyLabel: '週1回', weekdays: [1] },
  { name: '軽トラックの車内清掃', frequencyLabel: '使用前後', weekdays: [] },
  { name: 'ねずみトラップ 確認', frequencyLabel: '週1回', weekdays: [1] },
  { name: 'ホウリバー 確認', frequencyLabel: '毎日', weekdays: [] }
];

export const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];

// ローカル時刻で YYYY-MM-DD を返す
export const toDateKey = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
};

// 項目が指定日に実施対象か（weekdays が空なら毎日対象）
export const isItemApplicable = (item, date) => {
  if (!item.weekdays || item.weekdays.length === 0) return true;
  return item.weekdays.includes(new Date(date).getDay());
};
