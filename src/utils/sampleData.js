// src/utils/sampleData.js
// 審査・デモ用のサンプルデータを組み立てる（Firestore に依存しない純粋関数）。
// 書き込みは services/sampleDataService.js が行う。
//
// 「今日」を基準に過去約6か月分の記録を作り、ダッシュボードの推移グラフや
// レポートが埋まるようにする。あわせて、アプリの警告機能を見せられるよう
// 次の状態をわざと作る:
// - 2日前に第1ハウスで PHI 7日の農薬を散布 → 収穫前日数の警告
// - 化成肥料の残りが約15% → 在庫が残り2割以下の警告
// - 殺虫剤の有効期限が20日後 → 期限間近の警告
// - EC計の校正期限切れ、井戸水の水質検査予定日超過 → 要対応
// - 要追記の作業記録2件、今日の清掃チェックが未実施
//
// すべてのドキュメントに isSample: true を付け、あとでまとめて削除できるようにする。

import { DEFAULT_CLEANING_ITEMS, isItemApplicable, toDateKey } from '../constants/cleaning';

// サンプルデータを書き込むコレクション（削除時もこの一覧をたどる）
export const SAMPLE_COLLECTIONS = [
  'workers',
  'fields',
  'seeds',
  'fertilizers',
  'pesticides',
  'workLogs',
  'seedUses',
  'fertilizerUses',
  'pesticideUses',
  'harvests',
  'shipments',
  'visitors',
  'trainings',
  'waterSources',
  'waterTests',
  'equipments',
  'equipmentChecks',
  'nutrientLogs',
  'selfAssessments',
  'recallTests',
  'cleaningItems',
  'cleaningChecks'
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const ymd = (date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;

/** 収穫ロット番号（収穫フォームと同じ「日付-圃場2文字-作物2文字-識別子」の形） */
const lotNumberFor = (date, fieldName, cropName, index) =>
  `${ymd(date)}-${fieldName.substring(0, 2)}-${cropName.substring(0, 2)}-S${pad(index)}`;

/**
 * サンプルデータを組み立てる。
 * @param {Object} options
 * @param {string} options.organizationId - 書き込み先の組織ID
 * @param {Function} options.newId - 新しいドキュメントIDを返す関数
 * @param {Date} [options.now] - 基準日時
 * @param {string} [options.createdByName] - 記録者として残す名前
 * @param {boolean} [options.includeCleaning] - 清掃項目・清掃チェックも作るか
 *   （既に清掃項目がある組織では重複を避けるため false にする）
 * @param {Array} [options.checklistItems] - 自己点検の初期項目（buildInitialItems の結果）
 * @returns {Array<{collection: string, id: string, data: Object}>}
 */
export const buildSampleData = ({
  organizationId,
  newId,
  now = new Date(),
  createdByName = '',
  includeCleaning = true,
  checklistItems = []
}) => {
  const docs = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // n日前の指定時刻（ローカル時刻）
  const daysAgo = (n, hour = 9) => {
    const d = new Date(today.getTime() - n * MS_PER_DAY);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const daysLater = (n) => daysAgo(-n);

  const add = (collection, data, id = newId()) => {
    docs.push({
      collection,
      id,
      data: {
        organizationId,
        isSample: true,
        createdAt: now,
        updatedAt: now,
        ...data
      }
    });
    return id;
  };

  // ---------- 従業員 ----------
  const workerDefs = [
    { name: '伊予 太郎', role: '研修生', department: '2年 野菜班', skills: '水耕栽培' },
    { name: '松山 花子', role: '研修生', department: '2年 野菜班', skills: '露地野菜' },
    { name: '道後 先生', role: '農場管理者', department: '農業科', skills: 'GAP指導員' }
  ];
  const workers = workerDefs.map((w) => ({
    ...w,
    id: add('workers', {
      name: w.name,
      email: '',
      phone: '',
      role: w.role,
      department: w.department,
      hireDate: daysAgo(400),
      status: '在籍',
      emergencyContact: '',
      emergencyPhone: '',
      certifications: '',
      skills: w.skills,
      notes: 'サンプルデータ'
    })
  }));
  const [taro, hanako, teacher] = workers;
  const workerSets = [[taro], [hanako], [taro, hanako], [teacher, taro]];

  // ---------- 圃場 ----------
  const fieldDefs = [
    {
      key: 'house1', name: '第1ハウス', location: 'サンプル農場 東側', area: 200,
      cultivationType: '水耕', soilType: '', substrate: 'ウレタンスポンジ', currentCrop: 'リーフレタス'
    },
    {
      key: 'house2', name: '第2ハウス', location: 'サンプル農場 西側', area: 150,
      cultivationType: '養液土耕', soilType: '壌土', substrate: 'ヤシガラ', currentCrop: 'ミニトマト'
    },
    {
      key: 'open', name: '露地畑A', location: 'サンプル農場 南側', area: 500,
      cultivationType: '土耕', soilType: '壌土', substrate: '', currentCrop: 'キャベツ'
    }
  ];
  const fields = {};
  fieldDefs.forEach(({ key, ...f }) => {
    fields[key] = { ...f, id: add('fields', { ...f, description: 'サンプルデータ' }) };
  });

  // ---------- 種子・苗 ----------
  const seedDefs = [
    { key: 'lettuce', name: 'リーフレタス', variety: 'グリーンバター', disinfectionMethod: 'なし' },
    { key: 'tomato', name: 'ミニトマト', variety: '赤系ミニ', disinfectionMethod: '温湯消毒' },
    { key: 'cabbage', name: 'キャベツ', variety: '春系', disinfectionMethod: 'なし' }
  ];
  const seeds = {};
  seedDefs.forEach(({ key, ...s }, i) => {
    seeds[key] = {
      ...s,
      id: add('seeds', {
        ...s,
        supplier: 'サンプル種苗店',
        lotNumber: `SEED-${pad(i + 1)}`,
        purchaseDate: daysAgo(180),
        notes: 'サンプルデータ'
      })
    };
  });

  // ---------- 肥料 ----------
  const fertilizers = {
    liquid: {
      name: '水耕用液肥（サンプル）', type: '複合肥料', unit: 'L',
      nitrogenContent: 10, phosphorusContent: 8, potassiumContent: 17, purchaseAmount: 20
    },
    // 使用量の合計 17kg / 購入 20kg → 残り15%で「在庫が残り2割以下」の警告が出る
    compound: {
      name: '化成肥料 8-8-8（サンプル）', type: '化成肥料', unit: 'kg',
      nitrogenContent: 8, phosphorusContent: 8, potassiumContent: 8, purchaseAmount: 20
    }
  };
  Object.values(fertilizers).forEach((f, i) => {
    f.id = add('fertilizers', {
      name: f.name,
      manufacturer: 'サンプル肥料株式会社',
      type: f.type,
      nitrogenContent: f.nitrogenContent,
      phosphorusContent: f.phosphorusContent,
      potassiumContent: f.potassiumContent,
      lotNumber: `FERT-${pad(i + 1)}`,
      purchaseDate: daysAgo(180),
      purchaseAmount: f.purchaseAmount,
      purchaseUnit: f.unit,
      supplier: 'サンプル資材店',
      notes: 'サンプルデータ'
    });
  });

  // ---------- 農薬 ----------
  const pesticides = {
    // PHI 7日・有効期限20日後 → 収穫前日数と期限間近の警告に使う
    insecticide: {
      name: 'サンプル殺虫剤A', type: '殺虫剤', formulation: '水和剤', activeIngredient: '（サンプル成分A）',
      preHarvestInterval: 7, expiryDate: daysLater(20), purchaseAmount: 500, purchaseUnit: 'ml'
    },
    fungicide: {
      name: 'サンプル殺菌剤B', type: '殺菌剤', formulation: 'フロアブル', activeIngredient: '（サンプル成分B）',
      preHarvestInterval: 1, expiryDate: daysLater(400), purchaseAmount: 1, purchaseUnit: 'L'
    }
  };
  Object.values(pesticides).forEach((p, i) => {
    p.id = add('pesticides', {
      name: p.name,
      manufacturer: 'サンプル化学株式会社',
      type: p.type,
      activeIngredient: p.activeIngredient,
      concentration: 10,
      formulation: p.formulation,
      registrationNumber: `サンプル-${pad(i + 1)}`,
      preHarvestInterval: p.preHarvestInterval,
      lotNumber: `PEST-${pad(i + 1)}`,
      purchaseDate: daysAgo(150),
      purchaseAmount: p.purchaseAmount,
      purchaseUnit: p.purchaseUnit,
      expiryDate: p.expiryDate,
      supplier: 'サンプル資材店',
      notes: 'サンプルデータ（実在の農薬ではありません）'
    });
  });

  // ---------- 作業日誌（＋施肥・播種・防除の使用記録） ----------
  const emptyWorkLog = {
    details: '',
    harvestAmount: null,
    wasteAmount: null,
    fertilizerId: null, fertilizerAmount: null, fertilizerUnit: null, fertilizerMethod: null,
    seedId: null, seedAmount: null, seedUnit: null, seedMethod: null,
    pesticideId: null, targetPest: null, dilutionRate: null, pesticideAmount: null, pesticideUnit: null,
    treatedArea: null, pesticideMethod: null, weather: null, temperature: null, windSpeed: null,
    photoUrls: [],
    isDraft: false
  };

  let logCount = 0;
  const addWorkLog = ({ day, field, workType, details = '', workHours = 1, extra = {}, isDraft = false, team }) => {
    const members = team || workerSets[logCount % workerSets.length];
    logCount += 1;
    const date = daysAgo(day);
    const workLogId = add('workLogs', {
      ...emptyWorkLog,
      date,
      fieldId: field.id,
      fieldName: field.name,
      workType,
      workers: members.map((w) => w.id),
      workerNames: members.map((w) => w.name),
      details,
      workHours: isDraft ? null : workHours,
      ...extra,
      isDraft,
      createdByUid: null,
      createdByName: members[0].name
    });
    return { workLogId, date };
  };

  const fertilize = (day, field, fert, amount, method) => {
    const { workLogId, date } = addWorkLog({
      day, field, workType: '施肥', details: `${fert.name}を施用`, workHours: 1,
      extra: { fertilizerId: fert.id, fertilizerAmount: amount, fertilizerUnit: fert.unit, fertilizerMethod: method }
    });
    add('fertilizerUses', {
      date,
      fertilizerId: fert.id,
      fertilizerName: fert.name,
      fieldId: field.id,
      fieldName: field.name,
      appliedBy: organizationId,
      appliedByName: '',
      amount,
      unit: fert.unit,
      method,
      nitrogen: fert.nitrogenContent,
      phosphorus: fert.phosphorusContent,
      potassium: fert.potassiumContent,
      notes: `作業日誌より自動作成 (作業ID: ${workLogId})`,
      workLogId
    });
  };

  const sow = (day, field, seed, amount, method) => {
    const { workLogId, date } = addWorkLog({
      day, field, workType: '播種', details: `${seed.name}（${seed.variety}）を播種`, workHours: 1.5,
      extra: { seedId: seed.id, seedAmount: amount, seedUnit: '粒', seedMethod: method }
    });
    add('seedUses', {
      date,
      seedId: seed.id,
      seedName: `${seed.name} (${seed.variety})`,
      fieldId: field.id,
      fieldName: field.name,
      plantedBy: organizationId,
      plantedByName: '',
      amount,
      unit: '粒',
      method,
      notes: `作業日誌より自動作成 (作業ID: ${workLogId})`,
      workLogId
    });
  };

  const spray = (day, field, pest, { targetPest, dilutionRate, amount, method, weather, temperature, windSpeed }) => {
    const { workLogId, date } = addWorkLog({
      day, field, workType: '防除', details: `${targetPest}の防除`, workHours: 1, team: [teacher, taro],
      extra: {
        pesticideId: pest.id, targetPest, dilutionRate, pesticideAmount: amount, pesticideUnit: 'L',
        treatedArea: field.area, pesticideMethod: method, weather, temperature, windSpeed
      }
    });
    add('pesticideUses', {
      date,
      pesticideId: pest.id,
      pesticideName: pest.name,
      fieldId: field.id,
      fieldName: field.name,
      targetPest,
      appliedBy: organizationId,
      appliedByName: '',
      dilutionRate,
      amount,
      unit: 'L',
      treatedArea: field.area,
      ppeUsed: true,
      method,
      weather,
      temperature,
      windSpeed,
      notes: `作業日誌より自動作成 (作業ID: ${workLogId})`,
      workLogId
    });
  };

  const { house1, house2, open } = fields;
  const { liquid, compound } = fertilizers;

  sow(170, house1, seeds.lettuce, 200, '点播');
  fertilize(160, open, compound, 5, '全面散布');
  addWorkLog({ day: 150, field: house2, workType: '定植', details: 'ミニトマトの苗を定植', workHours: 2 });
  fertilize(140, house1, liquid, 2, '灌水施肥');
  fertilize(120, open, compound, 4, '条施肥');
  sow(110, house1, seeds.lettuce, 200, '点播');
  fertilize(100, house2, liquid, 2, '点滴施肥');
  fertilize(80, open, compound, 4, '条施肥');
  fertilize(70, house1, liquid, 2, '灌水施肥');
  sow(60, open, seeds.cabbage, 300, '条播');
  spray(40, open, pesticides.fungicide, {
    targetPest: 'べと病', dilutionRate: 1000, amount: 100, method: '動力噴霧器',
    weather: '晴れ', temperature: 18, windSpeed: 1.5
  });
  fertilize(35, open, compound, 4, '条施肥');
  fertilize(30, house1, liquid, 2, '灌水施肥');
  sow(20, house1, seeds.lettuce, 200, '点播');
  // 2日前に PHI 7日の農薬を散布 → 第1ハウスは5日後まで収穫できない
  spray(2, house1, pesticides.insecticide, {
    targetPest: 'アブラムシ', dilutionRate: 2000, amount: 50, method: '噴霧器散布',
    weather: '曇り', temperature: 16, windSpeed: 0.8
  });

  // 日常作業（潅水・除草・清掃など）でカレンダーを埋める
  const routine = [
    { workType: '潅水', details: '朝の潅水' },
    { workType: '除草', details: '通路の草取り' },
    { workType: '清掃', details: 'ハウス内の清掃・整理整頓' },
    { workType: 'その他', details: '生育状況の観察' }
  ];
  const fieldCycle = [house1, house2, open];
  for (let day = 178, i = 0; day >= 3; day -= 3, i += 1) {
    const r = routine[i % routine.length];
    addWorkLog({ day, field: fieldCycle[i % fieldCycle.length], ...r, workHours: [0.5, 1, 1.5][i % 3] });
  }

  // クイック記録で詳細があとで必要な記録（「要追記」の表示用）
  addWorkLog({ day: 1, field: house2, workType: '施肥', details: '', isDraft: true, team: [hanako] });
  addWorkLog({ day: 0, field: open, workType: '潅水', details: '', isDraft: true, team: [taro] });

  // ---------- 収穫・出荷 ----------
  const harvests = [];
  const qualities = ['優', '良', '優', '可'];
  const addHarvest = (day, field, cropName, quantity, disposalAmount, disposalReason) => {
    const index = harvests.length + 1;
    const harvestDate = daysAgo(day, 8);
    const totalAmount = quantity + disposalAmount;
    const lotNumber = lotNumberFor(harvestDate, field.name, cropName, index);
    const id = add('harvests', {
      cropName,
      harvestDate,
      fieldId: field.id,
      fieldName: field.name,
      quantity,
      unit: 'kg',
      quality: qualities[index % qualities.length],
      lotNumber,
      disposalAmount,
      disposalReason,
      disposalRate: totalAmount > 0 ? Number(((disposalAmount / totalAmount) * 100).toFixed(1)) : 0,
      totalAmount,
      notes: '',
      createdByUid: null,
      createdByName: taro.name
    });
    harvests.push({ id, day, field, cropName, quantity, lotNumber });
    addWorkLog({
      day, field, workType: '収穫', details: `${cropName}を収穫`, workHours: 1,
      extra: { harvestAmount: quantity, wasteAmount: disposalAmount || null }
    });
  };

  // 第1ハウスの収穫は、2日前の散布より前に限る（PHI 違反の記録を作らない）
  for (let day = 177, i = 0; day >= 3; day -= 7, i += 1) {
    addHarvest(day, house1, 'リーフレタス', 8 + (i % 5) * 1.5, i % 4 === 0 ? 0.8 : 0, i % 4 === 0 ? '規格外' : '');
  }
  for (let day = 115, i = 0; day >= 5; day -= 10, i += 1) {
    addHarvest(day, house2, 'ミニトマト', 5 + (i % 4) * 2, i % 3 === 0 ? 0.5 : 0, i % 3 === 0 ? '傷・損傷' : '');
  }
  [30, 20, 10].forEach((day, i) => addHarvest(day, open, 'キャベツ', 40 + i * 10, 3, '虫害'));

  // 直近2件以外は出荷済み（ロット単位で収穫量を超えないようにする）
  const destinations = ['学校給食センター（サンプル）', '農産物直売所（サンプル）', '校内販売'];
  harvests
    .slice()
    .sort((a, b) => b.day - a.day)
    .slice(0, -2)
    .forEach((h, i) => {
      add('shipments', {
        destination: destinations[i % destinations.length],
        shipmentDate: daysAgo(Math.max(h.day - 1, 0), 10),
        harvestId: h.id,
        cropName: h.cropName,
        quantity: Number((h.quantity * 0.9).toFixed(1)),
        unit: 'kg',
        shippingMethod: '自社配送',
        status: '完了',
        lotNumber: h.lotNumber,
        notes: ''
      });
    });

  // ---------- 訪問者 ----------
  [
    { day: 90, visitorName: '審査員（サンプル）', organization: 'サンプル認証機関', position: '審査員', purpose: '検査・監査', visitAreas: ['校舎内', 'サラダナ温室', '圃場'] },
    { day: 45, visitorName: '中学生 10名（サンプル）', organization: 'サンプル中学校', position: '生徒', purpose: '見学・視察', visitAreas: ['サラダナ温室'] },
    { day: 15, visitorName: '資材業者（サンプル）', organization: 'サンプル資材店', position: '営業', purpose: '配送・集荷', visitAreas: ['校舎内'] }
  ].forEach(({ day, ...v }) => {
    add('visitors', {
      ...v,
      visitDate: daysAgo(day, 10),
      contactInfo: '',
      accompaniedBy: teacher.name,
      entryTime: '10:00',
      exitTime: '11:30',
      hygieneCompliance: true,
      safetyBriefing: true,
      notes: '手洗い・靴底消毒を実施'
    });
  });

  // ---------- 教育・訓練 ----------
  [
    { day: 160, title: 'GAPの基礎', category: 'GAP基準・認証', duration: 1.5 },
    { day: 100, title: '農薬の安全な使い方と保護具', category: '農薬・化学物質管理', duration: 1 },
    { day: 50, title: '衛生管理と手洗い', category: '食品安全・衛生管理', duration: 1 }
  ].forEach(({ day, ...t }) => {
    const participants = [taro, hanako];
    add('trainings', {
      ...t,
      trainingDate: daysAgo(day, 13),
      instructor: teacher.name,
      instructorType: 'internal',
      participants: participants.map((w) => w.id),
      participantNames: participants.map((w) => w.name),
      participantCount: participants.length,
      groupId: null,
      groupName: null,
      location: '視聴覚室',
      description: '',
      objectives: '',
      materials: '',
      evaluationMethod: '参加確認のみ',
      status: '完了',
      certificateIssued: false,
      followUpRequired: false,
      followUpDate: null,
      cost: null,
      notes: 'サンプルデータ'
    });
  });

  // ---------- 水源・水質検査 ----------
  const tapWater = add('waterSources', {
    name: '水道水', type: '水道水', usages: ['収穫物の洗浄', '器具の洗浄', '手洗い'], riskLevel: '低', riskNote: '公共水道'
  });
  const wellWater = add('waterSources', {
    name: '井戸水', type: '井戸水', usages: ['養液・灌水'], riskLevel: '中', riskNote: '年1回の水質検査を行う'
  });
  const waterTest = (sourceId, sourceName, day, nextDay) =>
    add('waterTests', {
      waterSourceId: sourceId,
      waterSourceName: sourceName,
      testDate: daysAgo(day, 0),
      testItems: ['一般細菌', '大腸菌'],
      result: '基準値以内',
      judgement: '適合',
      agency: 'サンプル検査センター',
      nextTestDate: daysAgo(nextDay, 0),
      recordedByName: createdByName
    });
  waterTest(tapWater, '水道水', 200, -165);
  // 次回予定日を15日過ぎている → 要対応に表示
  waterTest(wellWater, '井戸水', 380, 15);

  // ---------- 機器の校正・点検 ----------
  const equipmentDefs = [
    // 間隔90日で最終校正が120日前 → 要実施
    { name: 'EC計（サンプル）', type: 'EC計', intervalDays: 90, day: 120, checkType: '校正' },
    { name: 'pH計（サンプル）', type: 'pH計', intervalDays: 90, day: 30, checkType: '校正' },
    { name: '収穫用はかり（サンプル）', type: 'はかり・計量器', intervalDays: 365, day: 60, checkType: '点検' }
  ];
  equipmentDefs.forEach((e) => {
    const equipmentId = add('equipments', { name: e.name, type: e.type, intervalDays: e.intervalDays });
    add('equipmentChecks', {
      equipmentId,
      equipmentName: e.name,
      date: daysAgo(e.day, 0),
      checkType: e.checkType,
      result: '正常',
      detail: '標準液・分銅で確認',
      recordedByName: createdByName
    });
  });

  // ---------- 養液管理（第1ハウス・直近30日） ----------
  for (let day = 30, i = 0; day >= 1; day -= 2, i += 1) {
    const high = day === 14;
    add('nutrientLogs', {
      date: daysAgo(day, 0),
      fieldId: house1.id,
      fieldName: house1.name,
      plantingId: null,
      plantingLabel: '',
      treatment: '',
      targetEc: null,
      ec: high ? 2.8 : Number((1.4 + (i % 5) * 0.1).toFixed(1)),
      ph: Number((5.8 + (i % 4) * 0.1).toFixed(1)),
      waterTemp: 20 + (i % 4),
      replenishAmount: i % 3 === 0 ? 20 : null,
      adjustment: high ? '水を追加して希釈' : '',
      notes: '',
      outOfRange: high,
      createdByUid: null,
      createdByName: taro.name
    });
  }

  // ---------- 自己点検 ----------
  if (checklistItems.length > 0) {
    const items = checklistItems.map((item, i) => {
      if (i === 2) {
        return { ...item, status: '不適合', correctiveAction: '出荷記録の様式を見直し、ロット番号の記入欄を追加した', dueDate: toDateKey(daysAgo(50)) };
      }
      return { ...item, status: i % 9 === 8 ? '該当なし' : '適合' };
    });
    add('selfAssessments', {
      title: `${now.getFullYear()}年度 自己点検（サンプル）`,
      items,
      createdByName,
      startedAt: daysAgo(60),
      completedAt: daysAgo(59)
    });
  }

  // ---------- 模擬回収テスト ----------
  const recallLot = harvests.find((h) => h.day <= 100) || harvests[0];
  add('recallTests', {
    date: daysAgo(90, 0),
    lotNumber: recallLot.lotNumber,
    traceTimeMinutes: 15,
    result: '成功',
    findings: '出荷先から圃場・作業記録・使用資材まで15分でたどれた',
    recordedByName: createdByName
  });

  // ---------- 清掃チェック（昨日までの30日分。今日は未実施のまま） ----------
  if (includeCleaning) {
    const items = DEFAULT_CLEANING_ITEMS.map((item, order) => ({
      ...item,
      id: add('cleaningItems', { name: item.name, frequencyLabel: item.frequencyLabel, weekdays: item.weekdays, order })
    }));
    for (let day = 30; day >= 1; day -= 1) {
      const date = daysAgo(day);
      const dateKey = toDateKey(date);
      // ところどころ1項目だけ抜けている日を作る（紙のカレンダーらしさ）
      const applicable = items.filter((item) => isItemApplicable(item, date));
      const checked = (day % 7 === 3 ? applicable.slice(1) : applicable).map((item) => item.id);
      add(
        'cleaningChecks',
        { date: dateKey, checkedItems: checked, lastCheckedByName: workerSets[day % workerSets.length][0].name },
        `${organizationId}_${dateKey}`
      );
    }
  }

  return docs;
};
