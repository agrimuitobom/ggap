// src/services/sampleDataService.js
// 審査・デモ用のサンプルデータを組織に書き込む／まとめて削除する。
// データの中身は utils/sampleData.js で組み立てる。
import { collection, doc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { buildInitialItems } from './selfAssessmentService';
import { buildSampleData, SAMPLE_COLLECTIONS } from '../utils/sampleData';
import { firestoreLogger } from '../utils/logger';

// 1回のバッチ書き込みの上限は500件。余裕をもって分割する
const BATCH_SIZE = 400;

const getOrgDocs = (collectionName, organizationId) =>
  getDocs(query(collection(db, collectionName), where('organizationId', '==', organizationId)));

/**
 * 組織の状態を調べる（ボタンを押す前の確認用）
 * @returns {Promise<{hasSample: boolean, realFieldCount: number}>}
 *   hasSample: サンプルデータが既に入っているか
 *   realFieldCount: サンプル以外の圃場の数（本番の組織かどうかの目安）
 */
export const getSampleDataStatus = async (organizationId) => {
  const snapshot = await getOrgDocs('fields', organizationId);
  const fields = snapshot.docs.map((d) => d.data());
  return {
    hasSample: fields.some((f) => f.isSample),
    realFieldCount: fields.filter((f) => !f.isSample).length
  };
};

const commitInChunks = async (operations) => {
  for (let i = 0; i < operations.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    operations.slice(i, i + BATCH_SIZE).forEach((apply) => apply(batch));
    await batch.commit();
  }
};

/**
 * サンプルデータを書き込む
 * @returns {Promise<number>} 書き込んだ件数
 */
export const insertSampleData = async (organizationId, createdByName = '') => {
  // 清掃項目が既にある組織では、項目が重複しないよう清掃のサンプルを作らない
  const cleaningSnapshot = await getOrgDocs('cleaningItems', organizationId);

  const docs = buildSampleData({
    organizationId,
    newId: () => doc(collection(db, 'workLogs')).id,
    createdByName,
    includeCleaning: cleaningSnapshot.empty,
    checklistItems: buildInitialItems()
  });

  await commitInChunks(
    docs.map(({ collection: name, id, data }) => (batch) => batch.set(doc(db, name, id), data))
  );
  firestoreLogger.info('サンプルデータを登録しました', { organizationId, count: docs.length });
  return docs.length;
};

/**
 * isSample の付いたデータだけを削除する（自分で入力した記録は残る）
 * @returns {Promise<number>} 削除した件数
 */
export const deleteSampleData = async (organizationId) => {
  const snapshots = await Promise.all(SAMPLE_COLLECTIONS.map((name) => getOrgDocs(name, organizationId)));
  const refs = snapshots.flatMap((snapshot) =>
    snapshot.docs.filter((d) => d.data().isSample).map((d) => d.ref)
  );
  await commitInChunks(refs.map((ref) => (batch) => batch.delete(ref)));
  firestoreLogger.info('サンプルデータを削除しました', { organizationId, count: refs.length });
  return refs.length;
};
