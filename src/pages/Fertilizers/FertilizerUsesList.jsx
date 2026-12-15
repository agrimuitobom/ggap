// src/pages/Fertilizers/FertilizerUsesList.jsx
import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { moveToTrash } from '../../services/trashService';
import { useAuth } from '../../contexts/AuthContext';
import { useOrganization } from '../../contexts/OrganizationContext';
import { firestoreLogger } from '../../utils/logger';
import { usePeriod } from '../../hooks/usePeriod';
import { periodWhere } from '../../utils/periodQuery';
import PeriodSelect from '../../components/common/PeriodSelect';
import toast from 'react-hot-toast';
import { findRecordsWithWrongApplier, repairAppliers } from '../../services/applierRepairService';
import { confirmDialog } from '../../components/common/ConfirmDialog';

const FertilizerUsesList = () => {
  const navigate = useNavigate();
  const { currentOrganization } = useOrganization();
  // 表示期間（全件を毎回読まないように、既定は直近3か月）
  const [period, setPeriod] = usePeriod('fertilizerUses');
  const { userProfile } = useAuth();
  const [fertilizerUses, setFertilizerUses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  // 作業者が組織名のままになっている記録の件数
  const [wrongApplierCount, setWrongApplierCount] = useState(0);
  const [repairing, setRepairing] = useState(false);

  useEffect(() => {
    if (currentOrganization) {
      fetchFertilizerUses();
      checkAppliers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentOrganization, period]);

  const checkAppliers = async () => {
    if (!currentOrganization) return;
    try {
      const { items } = await findRecordsWithWrongApplier(
        currentOrganization.id,
        currentOrganization.name
      );
      setWrongApplierCount(items.length);
    } catch (err) {
      firestoreLogger.error('施用者の点検に失敗しました', { organizationId: currentOrganization?.id }, err);
    }
  };

  const handleRepairAppliers = async () => {
    if (!await confirmDialog(
      `${wrongApplierCount}件の記録の作業者を、作業日誌の担当者に置き換えます。よろしいですか？`
    )) {
      return;
    }
    try {
      setRepairing(true);
      const count = await repairAppliers(currentOrganization.id, currentOrganization.name);
      toast.success(`${count}件の作業者を修正しました`);
      await fetchFertilizerUses();
      await checkAppliers();
    } catch (err) {
      firestoreLogger.error('施用者の修正に失敗しました', { organizationId: currentOrganization?.id }, err);
      toast.error('修正中にエラーが発生しました');
    } finally {
      setRepairing(false);
    }
  };

  const fetchFertilizerUses = async () => {
    if (!currentOrganization) return;

    try {
      setLoading(true);

      firestoreLogger.debug('施肥記録の取得を開始しました', {
        organizationId: currentOrganization.id
      });

      const q = query(
        collection(db, 'fertilizerUses'),
        where('organizationId', '==', currentOrganization.id),
        ...periodWhere('date', period),
        orderBy('date', 'desc')
      );
      const querySnapshot = await getDocs(q);

      const uses = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        uses.push({
          id: doc.id,
          ...data,
          date: data.date?.toDate()
        });
      });

      firestoreLogger.debug('施肥記録を取得しました', {
        organizationId: currentOrganization.id,
        count: uses.length
      });

      setFertilizerUses(uses);
    } catch (err) {
      firestoreLogger.error('施肥記録の取得に失敗しました', {
        organizationId: currentOrganization.id
      }, err);
      setError('施肥記録の取得中にエラーが発生しました。');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (deleteConfirm !== id) {
      setDeleteConfirm(id);
      return;
    }

    try {
      await moveToTrash('fertilizerUses', id, currentOrganization.id, userProfile?.name);
      setFertilizerUses(fertilizerUses.filter(use => use.id !== id));
      setDeleteConfirm(null);
    } catch (err) {
      firestoreLogger.error('施肥記録の削除に失敗しました', { fertilizerUseId: id }, err);
      setError('施肥記録の削除中にエラーが発生しました。');
    }
  };

  const handleCancelDelete = () => {
    setDeleteConfirm(null);
  };

  if (loading) {
    return (
      <div className="container mx-auto p-4">
        <h1 className="text-2xl font-bold mb-4">施肥記録一覧</h1>
        <div className="flex justify-center items-center h-64">
          <span className="text-gray-500">データを読み込み中...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto mobile-container pb-20 md:pb-4">
      <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-6 space-y-4 md:space-y-0">
        <h1 className="mobile-form-header md:text-left">施肥記録一覧</h1>
        <Link 
          to="/fertilizer-uses/new" 
          className="mobile-btn mobile-btn-success w-full md:w-auto text-center"
        >
          新規施肥記録登録
        </Link>
      </div>
      
      {/* 作業日誌から自動作成した記録の施用者が組織名になっていた分を直す */}
      {wrongApplierCount > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded p-3 mb-4">
          <p className="font-bold text-amber-900 mb-1">
            ⚠️ 作業者が組織名のままの記録が{wrongApplierCount}件あります
          </p>
          <p className="text-sm text-amber-900 mb-3">
            作業日誌から自動作成された施肥・農薬使用記録に、施用者として組織名が
            入っていました。審査では「誰が施用したか」を問われるため、
            作業日誌の担当者に置き換えます。
          </p>
          <button
            type="button"
            onClick={handleRepairAppliers}
            disabled={repairing}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded text-sm disabled:bg-gray-300"
          >
            {repairing ? '修正中...' : '担当者名に修正する'}
          </button>
        </div>
      )}

      <PeriodSelect value={period} onChange={setPeriod} className="mb-4" />

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 mb-4 rounded">
          {error}
        </div>
      )}
      
      {fertilizerUses.length > 0 ? (
        <>
          {/* デスクトップ用テーブル */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full bg-white border border-gray-300">
              <thead>
                <tr className="bg-gray-100">
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">作業日</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">肥料名</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">圃場</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">使用量</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">施肥方法</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">作業者</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">備考</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b">操作</th>
                </tr>
              </thead>
              <tbody>
                {fertilizerUses.map((use) => (
                  <tr
                  key={use.id}
                  onClick={() => navigate(`/fertilizer-uses/edit/${use.id}`)}
                  className="border-t border-gray-200 hover:bg-gray-50 cursor-pointer">
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.date?.toLocaleDateString() || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.fertilizerName || (use.sourceType === '母液' ? '母液から施用' : '-')}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.fieldName || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.amount ? `${use.amount} ${use.unit}` : '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.method || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b">{use.appliedByName || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 border-b max-w-xs truncate" title={use.notes}>{use.notes || '-'}</td>
                    <td onClick={(e) => e.stopPropagation()} className="px-4 py-3 text-sm text-gray-900 border-b">
                      {deleteConfirm === use.id ? (
                        <div className="flex space-x-2">
                          <button 
                            onClick={() => handleDelete(use.id)} 
                            className="text-red-700 hover:text-red-900 px-2 py-1 text-sm"
                          >
                            確認
                          </button>
                          <button 
                            onClick={handleCancelDelete} 
                            className="text-gray-600 hover:text-gray-800 px-2 py-1 text-sm"
                          >
                            キャンセル
                          </button>
                        </div>
                      ) : (
                        <div className="flex space-x-2">
                          <Link 
                            to={`/fertilizer-uses/edit/${use.id}`} 
                            className="text-blue-600 hover:text-blue-800 px-2 py-1 text-sm"
                          >
                            編集
                          </Link>
                          <button 
                            onClick={() => handleDelete(use.id)} 
                            className="text-red-600 hover:text-red-800 px-2 py-1 text-sm"
                          >
                            削除
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* モバイル用カード */}
          <div className="md:hidden space-y-4">
            {fertilizerUses.map((use) => (
              <div key={use.id} className="mobile-card">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h3 className="font-semibold text-lg text-gray-900">
                      {use.fertilizerName || (use.sourceType === '母液' ? '母液から施用' : '-')}
                    </h3>
                    <p className="text-sm text-gray-600">{use.date?.toLocaleDateString() || '-'}</p>
                  </div>
                  <span className="text-sm bg-green-100 text-green-800 px-2 py-1 rounded">
                    {use.amount ? `${use.amount} ${use.unit}` : '-'}
                  </span>
                </div>
                
                <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                  <div>
                    <span className="text-gray-500">圃場：</span>
                    <span className="font-medium">{use.fieldName || '-'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">施肥方法：</span>
                    <span className="font-medium">{use.method || '-'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">作業者：</span>
                    <span className="font-medium">{use.appliedByName || '-'}</span>
                  </div>
                </div>
                
                {use.notes && (
                  <div className="mb-4">
                    <span className="text-gray-500 text-sm">備考：</span>
                    <p className="text-sm text-gray-700 mt-1">{use.notes}</p>
                  </div>
                )}
                
                <div className="flex space-x-2">
                  {deleteConfirm === use.id ? (
                    <>
                      <button 
                        onClick={() => handleDelete(use.id)} 
                        className="mobile-btn mobile-btn-danger flex-1"
                      >
                        削除確認
                      </button>
                      <button 
                        onClick={handleCancelDelete} 
                        className="mobile-btn mobile-btn-secondary flex-1"
                      >
                        キャンセル
                      </button>
                    </>
                  ) : (
                    <>
                      <Link 
                        to={`/fertilizer-uses/edit/${use.id}`} 
                        className="mobile-btn mobile-btn-primary flex-1 text-center"
                      >
                        編集
                      </Link>
                      <button 
                        onClick={() => handleDelete(use.id)} 
                        className="mobile-btn mobile-btn-danger flex-1"
                      >
                        削除
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="bg-white p-8 rounded-lg shadow text-center">
          <p className="text-gray-500 mb-4">施肥記録のデータがありません。</p>
          <Link 
            to="/fertilizer-uses/new" 
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
          >
            最初の施肥記録を登録する
          </Link>
        </div>
      )}
    </div>
  );
};

export default FertilizerUsesList;