// src/utils/voiceWorkLog.js
// 音声で話した作業内容（例:「今日グリーンバターの種を300粒まいた」）を
// AI に解析させ、作業日誌フォームの各項目に振り分けるための共通処理。
// - buildWorkLogPrompt: AI に渡す指示文（登録済みの圃場・資材などの候補を含む）
// - applyVoiceResult: AI の返答を検証し、フォームに反映できる値だけを適用する
// AI の返答は誤りうるため、候補にない ID や選択肢にない値は捨てる。

export const WORK_TYPES = ['播種', '定植', '除草', '施肥', '潅水', '収穫', '防除', '清掃', 'その他'];
export const SEED_UNITS = ['粒', 'g', '本', '袋', 'mL'];
export const SEED_METHODS = ['直播', '条播', '点播', '散播', '定植', 'その他'];
export const FERTILIZER_UNITS = ['kg', 'g', 'L', 'ml', '袋'];
export const FERTILIZER_METHODS = ['全面散布', '条施肥', '点滴施肥', '葉面散布', '土壌混和', '灌水施肥', 'その他'];
export const PESTICIDE_UNITS = ['L', 'ml', 'kg', 'g'];
export const PESTICIDE_METHODS = ['噴霧器散布', '動力噴霧器', 'ブームスプレーヤー', 'スピードスプレーヤー', '粉剤散布機', '土壌処理', 'その他'];
export const WEATHERS = ['晴れ', '曇り', '薄曇り', '雨', '霧'];
export const HARVEST_UNITS = ['kg', 'g', '個', '箱', '袋', 'ケース'];
export const QUALITIES = ['優', '良', '可'];

/** ローカル時刻での YYYY-MM-DD */
export const toLocalDateString = (date = new Date()) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
};

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const listLines = (items, label) => {
  if (!items || items.length === 0) return `${label}: （登録なし）`;
  return `${label}:\n${items.map(item => `- id=${item.id} : ${item.label}`).join('\n')}`;
};

/**
 * AI への指示文を作る。候補は「id と表示名」で渡し、ID で答えさせる。
 */
export const buildWorkLogPrompt = (transcript, { fields = [], users = [], seeds = [], fertilizers = [], pesticides = [] }, today = new Date(), screen = '') => {
  const todayStr = toLocalDateString(today);
  const weekday = WEEKDAYS[new Date(today).getDay()];

  return `あなたは農場の作業日誌の入力補助です。
作業者が話した内容を読み取り、作業日誌の各項目に振り分けてください。${screen ? `\n入力先の画面は「${screen}」です。この画面の記録として読み取ってください。` : ''}

# ルール
- 今日は ${todayStr}（${weekday}曜日）です。「今日」「昨日」「おととい」「3日前」などは YYYY-MM-DD に直してください。日付の言及がなければ date は空にしてください。
- 圃場・担当者・種子・肥料・農薬は、下の候補の中から最も合うものの id を答えてください。音声認識の聞き間違い（例: 似た音、ひらがな/カタカナ違い、品種名だけ）も考慮して近いものを選んでください。どれにも当てはまらなければ空にしてください。
- 作業内容(workType)は「まいた/播いた/種まき」→播種、「植えた/定植」→定植、「草取り/草刈り」→除草、「肥料をやった/追肥」→施肥、「水やり」→潅水、「収穫した/とった」→収穫、「農薬/消毒/散布」→防除、のように判断してください。
- 数量は数字（半角）にしてください。「300粒」なら seedAmount=300, seedUnit=粒。「1時間半」なら workHours=1.5。「三百」「竜（粒の聞き間違い）」のような漢数字・聞き間違いも直してください。
- 収穫の場合は、収穫量を harvestAmount、単位を harvestUnit、作物名を cropName、品質（優・良・可）を quality に入れてください。
- 話に出てこない項目は推測で埋めず、空のままにしてください。
- details には、他の項目に入らなかった補足（気づいたこと・様子など）を短くまとめてください。なければ空にしてください。

# 候補
${listLines(fields.map(f => ({ id: f.id, label: [f.name, f.currentCrop && `作付: ${f.currentCrop}`].filter(Boolean).join(' / ') })), '圃場')}

${listLines(users.map(u => ({ id: u.id, label: u.name })), '担当者')}

${listLines(seeds.map(s => ({ id: s.id, label: [s.name, s.variety].filter(Boolean).join(' / ') })), '種子・苗')}

${listLines(fertilizers.map(f => ({ id: f.id, label: f.name })), '肥料')}

${listLines(pesticides.map(p => ({ id: p.id, label: p.name })), '農薬')}

# 作業者が話した内容
「${transcript}」`;
};

const pickId = (value, items) => {
  if (!value) return '';
  return items.some(item => item.id === value) ? value : '';
};

const pickEnum = (value, options) => {
  if (!value) return '';
  const v = String(value).trim();
  return options.includes(v) ? v : '';
};

const pickNumber = (value) => {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(String(value).replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
  return Number.isFinite(n) && n > 0 ? String(n) : '';
};

const pickDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  return Number.isNaN(new Date(value).getTime()) ? '' : value;
};

const pickText = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * AI の返答を検証してフォームの値に反映する。
 * 空の項目は上書きしない（前回の圃場・担当者などの初期値を残す）。
 * @returns {{ next: object, filled: string[] }} filled は反映した項目名（表示用）
 */
export const applyVoiceResult = (prev, result, { fields = [], users = [], seeds = [], fertilizers = [], pesticides = [] }) => {
  const r = result || {};
  const next = { ...prev };
  const filled = [];
  const filledKeys = [];

  const set = (key, value, label) => {
    if (value === '' || value === undefined) return;
    next[key] = value;
    filled.push(label);
    filledKeys.push(key);
  };

  set('date', pickDate(r.date), '作業日');
  set('fieldId', pickId(r.fieldId, fields), '圃場');
  set('workType', pickEnum(r.workType, WORK_TYPES), '作業内容');

  const workerIds = Array.isArray(r.workerIds)
    ? [...new Set(r.workerIds.filter(id => users.some(u => u.id === id)))]
    : [];
  if (workerIds.length > 0) set('workers', workerIds, '担当者');

  set('workHours', pickNumber(r.workHours), '作業時間');
  set('harvestAmount', pickNumber(r.harvestAmount), '収穫量');
  set('wasteAmount', pickNumber(r.wasteAmount), '廃棄量');

  // 播種
  set('seedId', pickId(r.seedId, seeds), '種子・苗');
  set('seedAmount', pickNumber(r.seedAmount), '種子の使用量');
  set('seedUnit', pickEnum(r.seedUnit, SEED_UNITS), '種子の単位');
  set('seedMethod', pickEnum(r.seedMethod, SEED_METHODS), '播種方法');

  // 施肥
  set('fertilizerId', pickId(r.fertilizerId, fertilizers), '肥料');
  set('fertilizerAmount', pickNumber(r.fertilizerAmount), '肥料の使用量');
  set('fertilizerUnit', pickEnum(r.fertilizerUnit, FERTILIZER_UNITS), '肥料の単位');
  set('fertilizerMethod', pickEnum(r.fertilizerMethod, FERTILIZER_METHODS), '施肥方法');

  // 防除
  set('pesticideId', pickId(r.pesticideId, pesticides), '農薬');
  set('targetPest', pickText(r.targetPest), '対象病害虫');
  set('dilutionRate', pickNumber(r.dilutionRate), '希釈倍率');
  set('pesticideAmount', pickNumber(r.pesticideAmount), '散布量');
  set('pesticideUnit', pickEnum(r.pesticideUnit, PESTICIDE_UNITS), '散布量の単位');
  set('pesticideMethod', pickEnum(r.pesticideMethod, PESTICIDE_METHODS), '散布方法');
  set('weather', pickEnum(r.weather, WEATHERS), '天候');

  // 収穫
  set('cropName', pickText(r.cropName), '作物名');
  set('harvestUnit', pickEnum(r.harvestUnit, HARVEST_UNITS), '収穫量の単位');
  set('quality', pickEnum(r.quality, QUALITIES), '品質');

  // 詳細内容は既存の記述に追記する
  const details = pickText(r.details);
  if (details) {
    next.details = prev.details ? `${prev.details}\n${details}` : details;
    filled.push('詳細内容');
    filledKeys.push('details');
  }

  // 資材は選ばれたが作業内容が空なら、資材から作業内容を補う
  if (!next.workType) {
    if (next.seedId && next.seedId !== prev.seedId) set('workType', '播種', '作業内容');
    else if (next.fertilizerId && next.fertilizerId !== prev.fertilizerId) set('workType', '施肥', '作業内容');
    else if (next.pesticideId && next.pesticideId !== prev.pesticideId) set('workType', '防除', '作業内容');
  }

  return { next, filled, filledKeys };
};

/**
 * 作業日誌以外のフォーム用。作業日誌の項目名とフォームの項目名の対応表（keyMap）を使い、
 * そのフォームにある項目だけを反映する。
 * @param {object} keyMap { 作業日誌の項目名: フォームの項目名 } 例: { seedAmount: 'amount', details: 'notes' }
 * @param {object} labels 表示名を画面に合わせて変える場合の上書き { 作業日誌の項目名: 表示名 }
 */
export const applyVoiceResultTo = (prev, result, candidates, keyMap, labels = {}) => {
  const base = {};
  Object.entries(keyMap).forEach(([workLogKey, formKey]) => {
    base[workLogKey] = prev[formKey] ?? '';
  });
  const { next, filled: allLabels, filledKeys } = applyVoiceResult(base, result, candidates);
  const out = { ...prev };
  const filled = [];
  const labelOf = { ...(keyMap.details === 'notes' ? { details: '備考' } : {}), ...labels };
  filledKeys.forEach((key, i) => {
    if (!(key in keyMap)) return;
    out[keyMap[key]] = next[key];
    filled.push(labelOf[key] || allLabels[i]);
  });
  return { next: out, filled };
};
