// src/pages/Organizations/SampleDataPanel.jsx
// 組織設定の「サンプルデータ」欄（管理者のみ表示）。
// 審査・デモ用の組織に、過去6か月分の記録をまとめて入れる／まとめて消す。
import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { useOrganization } from '../../contexts/OrganizationContext';
import { useAuth } from '../../contexts/AuthContext';
import { getSampleDataStatus, insertSampleData, deleteSampleData } from '../../services/sampleDataService';
import { firestoreLogger } from '../../utils/logger';
import { confirmDialog } from '../../components/common/ConfirmDialog';

const SampleDataPanel = () => {
  const { currentOrganization } = useOrganization();
  const { userProfile } = useAuth();
  const [busy, setBusy] = useState(''); // '' | 'insert' | 'delete'

  const orgName = currentOrganization?.name || 'この組織';

  const handleInsert = async () => {
    if (!currentOrganization || busy) return;
    setBusy('insert');
    try {
      const { hasSample, realFieldCount } = await getSampleDataStatus(currentOrganization.id);
      if (hasSample) {
        toast.error('この組織には既にサンプルデータが入っています。入れ直すときは先に削除してください');
        return;
      }
      const warning = realFieldCount > 0
        ? `\n\n⚠️ この組織には既に圃場が${realFieldCount}件登録されています。本番の記録にサンプルが混ざります。審査用の組織に切り替えてから実行することをおすすめします。`
        : '';
      if (!await confirmDialog(`「${orgName}」にサンプルデータ（過去6か月分の記録）を入れます。よろしいですか？${warning}`)) {
        return;
      }
      const count = await insertSampleData(currentOrganization.id, userProfile?.name || '');
      toast.success(`サンプルデータを${count}件入れました`);
    } catch (error) {
      firestoreLogger.error('サンプルデータの登録エラー', { organizationId: currentOrganization?.id }, error);
      toast.error('サンプルデータを入れられませんでした: ' + error.message);
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async () => {
    if (!currentOrganization || busy) return;
    if (!await confirmDialog(`「${orgName}」のサンプルデータをすべて削除します。自分で入力した記録は残ります。よろしいですか？`)) {
      return;
    }
    setBusy('delete');
    try {
      const count = await deleteSampleData(currentOrganization.id);
      toast.success(count > 0 ? `サンプルデータを${count}件削除しました` : 'サンプルデータはありませんでした');
    } catch (error) {
      firestoreLogger.error('サンプルデータの削除エラー', { organizationId: currentOrganization?.id }, error);
      toast.error('サンプルデータを削除できませんでした: ' + error.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="bg-white rounded-lg shadow mb-6">
      <div className="px-6 py-4 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-800">サンプルデータ（審査・デモ用）</h2>
      </div>
      <div className="p-6 space-y-4">
        <p className="text-sm text-gray-600">
          従業員・圃場・資材と、過去6か月分の作業日誌・収穫・出荷・清掃チェックなどの記録をまとめて入れます。
          収穫前日数（PHI）・在庫不足・農薬の期限・機器の校正期限などの警告も確認できる内容です。
        </p>
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-3">
          本番の農場の組織には入れないでください。「組織の切り替え」で審査用の組織を作り、切り替えてから実行してください。
          サンプルデータには印が付いているので、「削除」で自分が入力した記録を残したまま消せます。
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleInsert}
            disabled={!!busy}
            className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white py-2 px-4 rounded transition duration-300"
          >
            {busy === 'insert' ? '入れています…' : 'サンプルデータを入れる'}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!!busy}
            className="bg-white hover:bg-red-50 disabled:opacity-50 text-red-600 border border-red-300 py-2 px-4 rounded transition duration-300"
          >
            {busy === 'delete' ? '削除しています…' : 'サンプルデータを削除'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SampleDataPanel;
