// src/services/inventoryService.js
// 資材（肥料・農薬）の在庫推定。
// マスタに登録した購入量から使用記録の合計を引いて残量を計算する。
// 単位は kg↔g、L↔ml の換算に対応。換算できない使用記録は集計から除外し、
// その場合は「概算」フラグを立てる。

// 基準単位への換算係数（質量: g、容量: ml）
const UNIT_FACTORS = {
  kg: { base: 'mass', factor: 1000 },
  g: { base: 'mass', factor: 1 },
  t: { base: 'mass', factor: 1000000 },
  L: { base: 'volume', factor: 1000 },
  ml: { base: 'volume', factor: 1 }
};

const convert = (amount, fromUnit, toUnit) => {
  const from = UNIT_FACTORS[fromUnit];
  const to = UNIT_FACTORS[toUnit];
  if (!from || !to || from.base !== to.base) return null;
  return (amount * from.factor) / to.factor;
};

/**
 * 肥料の在庫を計算
 * @param {Object} fertilizer - 肥料マスタ（purchaseAmount, purchaseUnit）
 * @param {Array} uses - その肥料の使用記録（amount, unit）
 * @returns {{used: number, remaining: number, ratio: number, approximate: boolean}|null}
 */
export const calcFertilizerStock = (fertilizer, uses, purchases = []) => {
  const purchaseUnit = fertilizer.purchaseUnit || purchases[0]?.unit;
  if (!purchaseUnit) return null;

  // マスタに書かれた購入量（旧方式）と、買い足した購入記録を合算する
  let purchaseAmount = Number(fertilizer.purchaseAmount) || 0;
  let approximate = false;
  purchases.forEach((p) => {
    const converted = convert(Number(p.amount) || 0, p.unit || purchaseUnit, purchaseUnit);
    if (converted === null) {
      approximate = true;
      return;
    }
    purchaseAmount += converted;
  });
  if (!purchaseAmount) return null;

  let used = 0;
  uses.forEach((use) => {
    if (!use.amount) return;
    const converted = convert(Number(use.amount), use.unit || purchaseUnit, purchaseUnit);
    if (converted === null) {
      approximate = true;
      return;
    }
    used += converted;
  });

  const remaining = purchaseAmount - used;
  return {
    used,
    remaining,
    ratio: remaining / purchaseAmount,
    approximate
  };
};

/**
 * 農薬の在庫を計算（原液換算）
 * 使用記録の散布量は希釈後の液量のため、希釈倍率で割って原液量を推定する。
 * @param {Object} pesticide - 農薬マスタ（purchaseAmount, purchaseUnit）
 * @param {Array} uses - その農薬の使用記録（amount, unit, dilutionRate）
 */
export const calcPesticideStock = (pesticide, uses, purchases = []) => {
  const purchaseUnit = pesticide.purchaseUnit || purchases[0]?.unit;
  if (!purchaseUnit) return null;

  // マスタに書かれた購入量（旧方式）と、買い足した購入記録を合算する
  let purchaseAmount = Number(pesticide.purchaseAmount) || 0;
  purchases.forEach((p) => {
    const converted = convert(Number(p.amount) || 0, p.unit || purchaseUnit, purchaseUnit);
    // 単位を換算できない購入記録は合算しない
    if (converted === null) return;
    purchaseAmount += converted;
  });
  if (!purchaseAmount) return null;

  let used = 0;
  uses.forEach((use) => {
    if (!use.amount) return;
    // 希釈倍率がある場合は原液量に換算（散布量 ÷ 希釈倍率）
    const dilution = Number(use.dilutionRate);
    const rawAmount = dilution > 0 ? Number(use.amount) / dilution : Number(use.amount);

    const converted = convert(rawAmount, use.unit || purchaseUnit, purchaseUnit);
    if (converted === null) return;
    used += converted;
  });

  const remaining = purchaseAmount - used;
  return {
    used,
    remaining,
    ratio: remaining / purchaseAmount,
    // 原液換算は推定値のため常に概算扱い
    approximate: true
  };
};

/**
 * 在庫表示用のフォーマット（残量と警告レベル）
 */
export const formatStock = (stock, unit) => {
  if (!stock) return null;
  const remaining = Math.max(stock.remaining, 0);
  const display = `${Number(remaining.toFixed(2))} ${unit}`;
  let level = 'ok'; // ok | low | empty
  if (stock.remaining <= 0) level = 'empty';
  else if (stock.ratio <= 0.2) level = 'low';
  return { display, level, approximate: stock.approximate };
};

/**
 * 在庫切れ・残りわずかの資材を抽出する
 * @param {Array} materials - 資材マスタ（id, name, purchaseAmount, purchaseUnit）
 * @param {Array} uses - 使用記録
 * @param {string} idField - 使用記録側で資材を指すフィールド名（'pesticideId' など）
 * @param {Function} calcStock - calcFertilizerStock / calcPesticideStock
 * @param {Array} purchases - 購入記録（idField で資材を指す）
 * @returns {Array<{id, name, level: 'low'|'empty', display: string}>}
 */
export const findLowStock = (materials, uses, idField, calcStock, purchases = []) => {
  const groupById = (records) => {
    const grouped = {};
    records.forEach((record) => {
      const materialId = record[idField];
      if (!materialId) return;
      if (!grouped[materialId]) grouped[materialId] = [];
      grouped[materialId].push(record);
    });
    return grouped;
  };
  const usesByMaterial = groupById(uses);
  // 買い足した分（購入記録）も在庫に含める
  const purchasesByMaterial = groupById(purchases);
  return materials
    .map((material) => {
      const materialPurchases = purchasesByMaterial[material.id] || [];
      const stock = formatStock(
        calcStock(material, usesByMaterial[material.id] || [], materialPurchases),
        material.purchaseUnit || materialPurchases[0]?.unit
      );
      if (!stock || stock.level === 'ok') return null;
      return { id: material.id, name: material.name || '名称未設定', level: stock.level, display: stock.display };
    })
    .filter(Boolean);
};
