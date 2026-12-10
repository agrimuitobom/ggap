import { buildSampleData, SAMPLE_COLLECTIONS } from './sampleData';
import { findFieldsInPhi, classifyPesticideExpiry, buildMonthlyTrend } from '../pages/Dashboard/dashboardUtils';
import { calcFertilizerStock, formatStock } from '../services/inventoryService';
import { findOverdueEquipments, findOverdueWaterTests } from './complianceChecks';

const NOW = new Date(2026, 11, 10, 12, 0, 0);
const ORG = 'org-demo';

const build = (options = {}) => {
  let n = 0;
  return buildSampleData({
    organizationId: ORG,
    newId: () => `id${(n += 1)}`,
    now: NOW,
    createdByName: '管理者',
    checklistItems: [
      { key: 'a-0', category: 'a', text: '項目1', status: '', correctiveAction: '', dueDate: '' },
      { key: 'a-1', category: 'a', text: '項目2', status: '', correctiveAction: '', dueDate: '' },
      { key: 'a-2', category: 'a', text: '項目3', status: '', correctiveAction: '', dueDate: '' }
    ],
    ...options
  });
};

const byCollection = (docs, name) =>
  docs.filter((d) => d.collection === name).map((d) => ({ id: d.id, ...d.data }));

describe('buildSampleData', () => {
  const docs = build();

  test('すべてのドキュメントに組織IDとサンプルの印が付き、IDが重複しない', () => {
    docs.forEach((d) => {
      expect(d.data.organizationId).toBe(ORG);
      expect(d.data.isSample).toBe(true);
      expect(SAMPLE_COLLECTIONS).toContain(d.collection);
    });
    const keys = docs.map((d) => `${d.collection}/${d.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('記録が参照する圃場・資材・従業員はすべてサンプル内に存在する', () => {
    const ids = (name) => new Set(byCollection(docs, name).map((d) => d.id));
    const fieldIds = ids('fields');
    const workerIds = ids('workers');
    byCollection(docs, 'workLogs').forEach((log) => {
      expect(fieldIds.has(log.fieldId)).toBe(true);
      log.workers.forEach((w) => expect(workerIds.has(w)).toBe(true));
    });
    const pesticideIds = ids('pesticides');
    byCollection(docs, 'pesticideUses').forEach((use) => expect(pesticideIds.has(use.pesticideId)).toBe(true));
    const fertilizerIds = ids('fertilizers');
    byCollection(docs, 'fertilizerUses').forEach((use) => expect(fertilizerIds.has(use.fertilizerId)).toBe(true));
    const harvestIds = ids('harvests');
    byCollection(docs, 'shipments').forEach((s) => expect(harvestIds.has(s.harvestId)).toBe(true));
  });

  test('第1ハウスが収穫前日数（PHI）の期間中になる', () => {
    const result = findFieldsInPhi(byCollection(docs, 'pesticideUses'), byCollection(docs, 'pesticides'), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].fieldName).toBe('第1ハウス');
  });

  test('PHI 期間中の圃場で収穫した記録は作らない', () => {
    const house1 = byCollection(docs, 'fields').find((f) => f.name === '第1ハウス');
    const spray = byCollection(docs, 'pesticideUses').find((u) => u.fieldId === house1.id);
    byCollection(docs, 'harvests')
      .filter((h) => h.fieldId === house1.id)
      .forEach((h) => expect(h.harvestDate.getTime()).toBeLessThan(spray.date.getTime()));
  });

  test('化成肥料が「残り2割以下」、殺虫剤が「期限間近」になる', () => {
    const fertilizers = byCollection(docs, 'fertilizers');
    const uses = byCollection(docs, 'fertilizerUses');
    const compound = fertilizers.find((f) => f.name.startsWith('化成肥料'));
    const stock = calcFertilizerStock(compound, uses.filter((u) => u.fertilizerId === compound.id));
    expect(formatStock(stock, compound.purchaseUnit).level).toBe('low');

    const { expired, expiring } = classifyPesticideExpiry(byCollection(docs, 'pesticides'), NOW);
    expect(expired).toHaveLength(0);
    expect(expiring.map((p) => p.name)).toEqual(['サンプル殺虫剤A']);
  });

  test('EC計の校正と井戸水の水質検査が期限切れになる', () => {
    const overdue = findOverdueEquipments(byCollection(docs, 'equipments'), byCollection(docs, 'equipmentChecks'), NOW);
    expect(overdue.map((e) => e.type)).toEqual(['EC計']);
    const water = findOverdueWaterTests(byCollection(docs, 'waterTests'), NOW);
    expect(water.map((t) => t.waterSourceName)).toEqual(['井戸水']);
  });

  test('ロットごとの出荷量が収穫量を超えない', () => {
    const harvests = byCollection(docs, 'harvests');
    byCollection(docs, 'shipments').forEach((s) => {
      const h = harvests.find((x) => x.id === s.harvestId);
      expect(s.lotNumber).toBe(h.lotNumber);
      expect(s.quantity).toBeLessThanOrEqual(h.quantity);
    });
  });

  test('直近6か月の推移グラフがすべての月で埋まる', () => {
    const toRecords = (list, dateKey) => list.map((r) => ({ ...r, date: r[dateKey] }));
    const { unit, rows } = buildMonthlyTrend(
      toRecords(byCollection(docs, 'harvests'), 'harvestDate'),
      toRecords(byCollection(docs, 'shipments'), 'shipmentDate'),
      NOW
    );
    expect(unit).toBe('kg');
    rows.forEach((row) => expect(row.harvest).toBeGreaterThan(0));
  });

  test('今日の清掃チェックは作らず、昨日まで30日分を作る', () => {
    const checks = byCollection(docs, 'cleaningChecks');
    expect(checks).toHaveLength(30);
    expect(checks.map((c) => c.date)).not.toContain('2026-12-10');
    checks.forEach((c) => expect(c.id).toBe(`${ORG}_${c.date}`));
  });

  test('includeCleaning: false では清掃項目・チェックを作らない', () => {
    const withoutCleaning = build({ includeCleaning: false });
    expect(byCollection(withoutCleaning, 'cleaningItems')).toHaveLength(0);
    expect(byCollection(withoutCleaning, 'cleaningChecks')).toHaveLength(0);
  });

  test('要追記の作業記録が2件ある', () => {
    expect(byCollection(docs, 'workLogs').filter((l) => l.isDraft)).toHaveLength(2);
  });
});
