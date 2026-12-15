// src/services/cleaningService.js
// 清掃チェック機能のデータアクセス。
// - cleaningItems: 清掃項目マスタ（項目名・頻度・実施曜日）
// - cleaningChecks: 日付ごとのチェック記録（チェック済み項目IDの配列）
//   問題があった項目には itemNotes[項目ID] = { text, byName, updatedAt } でメモを残せる
//
// 「その日付にチェックを入れたら全てにチェックが入る」を実現するため、
// 日付ドキュメントに checkedItems 配列を持たせ、一括設定・個別トグルの
// 両方を効率よく扱えるようにしている。
import {
  collection,
  query,
  where,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
  deleteField
} from 'firebase/firestore';
import { db } from './firebase';
import { moveToTrash } from './trashService';
import { firestoreLogger } from '../utils/logger';

// 標準清掃項目・曜日・日付キーの定義は Firebase に依存しない constants/cleaning.js に置き、
// 既存の呼び出し元のためにここから再エクスポートする
import { DEFAULT_CLEANING_ITEMS, WEEKDAY_LABELS, toDateKey, isItemApplicable } from '../constants/cleaning';

export { DEFAULT_CLEANING_ITEMS, WEEKDAY_LABELS, toDateKey, isItemApplicable };

/** 清掃項目一覧を取得（order順） */
export const getCleaningItems = async (organizationId) => {
  const itemsQuery = query(
    collection(db, 'cleaningItems'),
    where('organizationId', '==', organizationId)
  );
  const snapshot = await getDocs(itemsQuery);
  const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return items;
};

/** 標準清掃項目をまとめて登録 */
export const seedDefaultCleaningItems = async (organizationId) => {
  const created = [];
  for (let i = 0; i < DEFAULT_CLEANING_ITEMS.length; i++) {
    const item = DEFAULT_CLEANING_ITEMS[i];
    const data = {
      organizationId,
      name: item.name,
      frequencyLabel: item.frequencyLabel,
      weekdays: item.weekdays,
      order: i,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, 'cleaningItems'), data);
    created.push({ id: ref.id, ...data });
  }
  firestoreLogger.info('標準清掃項目を登録しました', { organizationId, count: created.length });
  return created;
};

/** 清掃項目を保存（新規 or 更新） */
export const saveCleaningItem = async (organizationId, itemId, data) => {
  const payload = {
    organizationId,
    name: data.name.trim(),
    frequencyLabel: data.frequencyLabel || '',
    weekdays: data.weekdays || [],
    order: data.order ?? 0,
    updatedAt: serverTimestamp()
  };
  if (itemId) {
    await updateDoc(doc(db, 'cleaningItems', itemId), payload);
    return { id: itemId, ...payload };
  }
  payload.createdAt = serverTimestamp();
  const ref = await addDoc(collection(db, 'cleaningItems'), payload);
  return { id: ref.id, ...payload };
};

/** 清掃項目を削除 */
export const deleteCleaningItem = async (itemId, organizationId, deletedByName) => {
  // すぐには消さず、ゴミ箱へ移して一定期間戻せるようにする
  await moveToTrash('cleaningItems', itemId, organizationId, deletedByName);
};

/** 指定日のチェック記録を取得（なければ空配列）
 * ドキュメントIDで直接読むと、その日の記録がまだ無いときにセキュリティルールが
 * organizationId を確認できず permission-denied になる。そのためクエリで取得する
 * （等価条件のみなので複合インデックスは不要）。 */
export const getDayCheck = async (organizationId, dateKey) => {
  const record = await getDayRecord(organizationId, dateKey);
  return record.checkedItems;
};

/** 指定日のチェック記録とメモを取得 → { checkedItems: [...], itemNotes: { itemId: {text, byName} } } */
export const getDayRecord = async (organizationId, dateKey) => {
  const snapshot = await getDocs(query(
    collection(db, 'cleaningChecks'),
    where('organizationId', '==', organizationId),
    where('date', '==', dateKey)
  ));
  const data = snapshot.empty ? {} : snapshot.docs[0].data();
  return { checkedItems: data.checkedItems || [], itemNotes: data.itemNotes || {} };
};

const dayRef = (organizationId, dateKey) => doc(db, 'cleaningChecks', `${organizationId}_${dateKey}`);

/** 指定日のチェック済み項目を保存（配列をそのまま設定）。メモ（itemNotes）は残す */
export const setDayCheck = async (organizationId, dateKey, checkedItems, checkedByName = '') => {
  await setDoc(dayRef(organizationId, dateKey), {
    organizationId,
    date: dateKey,
    checkedItems,
    lastCheckedByName: checkedByName,
    updatedAt: serverTimestamp()
  }, { merge: true });
};

/** 項目ごとの問題・対応メモを保存。空文字なら削除 */
export const setItemNote = async (organizationId, dateKey, itemId, text, byName = '') => {
  const trimmed = (text || '').trim();
  await setDoc(dayRef(organizationId, dateKey), {
    organizationId,
    date: dateKey,
    itemNotes: {
      [itemId]: trimmed
        ? { text: trimmed, byName, updatedAt: serverTimestamp() }
        : deleteField()
    },
    updatedAt: serverTimestamp()
  }, { merge: true });
};

/** 月間のチェック記録とメモを取得 → { checks: { dateKey: [itemId...] }, notes: { dateKey: { itemId: {...} } } }
 * 清掃チェックは1日1件と少量のため、組織IDのみで取得して
 * 日付範囲はクライアント側で絞り込む（複合インデックス不要）。 */
export const getMonthRecords = async (organizationId, startKey, endKey) => {
  const checksQuery = query(
    collection(db, 'cleaningChecks'),
    where('organizationId', '==', organizationId)
  );
  const snapshot = await getDocs(checksQuery);
  const checks = {};
  const notes = {};
  snapshot.forEach((d) => {
    const data = d.data();
    if (data.date && data.date >= startKey && data.date <= endKey) {
      checks[data.date] = data.checkedItems || [];
      if (data.itemNotes && Object.keys(data.itemNotes).length > 0) notes[data.date] = data.itemNotes;
    }
  });
  return { checks, notes };
};

/** 月間のチェック記録を取得 → { dateKey: [itemId, ...] } */
export const getMonthChecks = async (organizationId, startKey, endKey) => {
  const { checks } = await getMonthRecords(organizationId, startKey, endKey);
  return checks;
};
