// src/services/organizationService.js
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  arrayUnion,
  arrayRemove
} from 'firebase/firestore';
import { db } from './firebase';
import { firestoreLogger } from '../utils/logger';

/**
 * 新しい組織を作成
 * @param {string} userId - 作成者のユーザーID
 * @param {string} name - 組織名
 * @param {string} description - 組織の説明（オプション）
 * @returns {Promise<string>} 作成された組織のID
 */
/**
 * 招待のメールアドレスの表記をそろえる（前後の空白を除き、小文字にする）。
 * Firebase Authentication はログイン中のアドレスを小文字で扱うため、
 * 招待を大文字まじりで保存すると「招待一覧」の検索に一致しなくなる。
 */
export const normalizeInviteEmail = (email) => (email || '').trim().toLowerCase();

export const createOrganization = async (userId, name, description = '') => {
  try {
    const orgRef = doc(collection(db, 'organizations'));
    const orgData = {
      name,
      description,
      ownerId: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(orgRef, orgData);

    // 作成者をメンバーとして追加（管理者権限）
    await addMemberToOrganization(orgRef.id, userId, 'admin');

    return orgRef.id;
  } catch (error) {
    firestoreLogger.error('Error creating organization', {}, error);
    throw error;
  }
};

/**
 * ユーザーが所属する組織一覧を取得
 * @param {string} userId - ユーザーID
 * @returns {Promise<Array>} 組織一覧
 */
export const getUserOrganizations = async (userId) => {
  try {
    // ユーザー情報から組織IDリストを取得
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) {
      return [];
    }

    const userData = userDoc.data();
    const orgIds = userData.organizations || [];

    if (orgIds.length === 0) {
      return [];
    }

    const organizations = [];

    for (const orgId of orgIds) {
      try {
        // メンバーシップ情報を取得
        const membershipDoc = await getDoc(doc(db, 'organizationMembers', `${userId}_${orgId}`));

        if (!membershipDoc.exists()) {
          continue;
        }

        const memberData = membershipDoc.data();

        // 組織情報を取得
        const orgDoc = await getDoc(doc(db, 'organizations', orgId));

        if (orgDoc.exists()) {
          organizations.push({
            id: orgDoc.id,
            ...orgDoc.data(),
            role: memberData.role,
            joinedAt: memberData.joinedAt
          });
        }
      } catch (err) {
        firestoreLogger.warn('Failed to fetch organization', { organizationId: orgId, error: err?.message });
      }
    }

    return organizations;
  } catch (error) {
    firestoreLogger.error('Error fetching user organizations', {}, error);
    throw error;
  }
};

/**
 * 組織の詳細情報を取得
 * @param {string} organizationId - 組織ID
 * @returns {Promise<Object>} 組織情報
 */
export const getOrganization = async (organizationId) => {
  try {
    const orgDoc = await getDoc(doc(db, 'organizations', organizationId));

    if (!orgDoc.exists()) {
      throw new Error('Organization not found');
    }

    return {
      id: orgDoc.id,
      ...orgDoc.data()
    };
  } catch (error) {
    firestoreLogger.error('Error fetching organization', {}, error);
    throw error;
  }
};

/**
 * 組織情報を更新
 * @param {string} organizationId - 組織ID
 * @param {Object} updates - 更新内容
 */
export const updateOrganization = async (organizationId, updates) => {
  try {
    await updateDoc(doc(db, 'organizations', organizationId), {
      ...updates,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    firestoreLogger.error('Error updating organization', {}, error);
    throw error;
  }
};

/**
 * 組織を削除
 * @param {string} organizationId - 組織ID
 */
export const deleteOrganization = async (organizationId) => {
  try {
    // メンバー情報を削除
    const membersQuery = query(
      collection(db, 'organizationMembers'),
      where('organizationId', '==', organizationId)
    );
    const membersSnapshot = await getDocs(membersQuery);

    for (const memberDoc of membersSnapshot.docs) {
      await deleteDoc(memberDoc.ref);
    }

    // 招待情報を削除
    const invitationsQuery = query(
      collection(db, 'organizationInvitations'),
      where('organizationId', '==', organizationId)
    );
    const invitationsSnapshot = await getDocs(invitationsQuery);

    for (const inviteDoc of invitationsSnapshot.docs) {
      await deleteDoc(inviteDoc.ref);
    }

    // 組織を削除
    await deleteDoc(doc(db, 'organizations', organizationId));
  } catch (error) {
    firestoreLogger.error('Error deleting organization', {}, error);
    throw error;
  }
};

/**
 * 組織にメンバーを追加
 * @param {string} organizationId - 組織ID
 * @param {string} userId - ユーザーID
 * @param {string} role - 役割（admin, member, viewer）
 */
export const addMemberToOrganization = async (organizationId, userId, role = 'member', invitationId = null) => {
  try {
    // ドキュメントIDを userId_organizationId の形式にする
    const memberRef = doc(db, 'organizationMembers', `${userId}_${organizationId}`);
    const memberData = {
      organizationId,
      userId,
      role,
      joinedAt: serverTimestamp()
    };
    // 招待を承認して自分で加入するときは、どの招待によるものかを残す
    // （セキュリティルールがその招待を確かめてから加入を許可する）
    if (invitationId) memberData.invitationId = invitationId;
    await setDoc(memberRef, memberData);

    // ユーザーの所属組織リストを更新
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, {
      organizations: arrayUnion(organizationId),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    firestoreLogger.error('Error adding member to organization', {}, error);
    throw error;
  }
};

/**
 * 組織からメンバーを削除
 * @param {string} organizationId - 組織ID
 * @param {string} userId - ユーザーID
 */
export const removeMemberFromOrganization = async (organizationId, userId) => {
  try {
    // メンバーシップを直接削除
    const memberRef = doc(db, 'organizationMembers', `${userId}_${organizationId}`);
    await deleteDoc(memberRef);

    // ユーザーの所属組織リストを更新。他人のプロフィールはセキュリティルールで
    // 書き込めないため失敗しうるが、所属の判定はメンバーシップ側で行うので無視してよい
    try {
      await updateDoc(doc(db, 'users', userId), {
        organizations: arrayRemove(organizationId),
        updatedAt: serverTimestamp()
      });
    } catch (profileError) {
      firestoreLogger.warn('所属組織リストの更新をスキップ', { userId, error: profileError?.message });
    }
  } catch (error) {
    firestoreLogger.error('Error removing member from organization', {}, error);
    throw error;
  }
};

/**
 * 組織のメンバー一覧を取得
 * @param {string} organizationId - 組織ID
 * @returns {Promise<Array>} メンバー一覧
 */
export const getOrganizationMembers = async (organizationId) => {
  try {
    const membersQuery = query(
      collection(db, 'organizationMembers'),
      where('organizationId', '==', organizationId)
    );

    const snapshot = await getDocs(membersQuery);
    const members = [];

    for (const memberDoc of snapshot.docs) {
      const memberData = memberDoc.data();
      const userDoc = await getDoc(doc(db, 'users', memberData.userId));

      if (userDoc.exists()) {
        members.push({
          id: memberDoc.id,
          userId: memberData.userId,
          role: memberData.role,
          joinedAt: memberData.joinedAt,
          user: userDoc.data()
        });
      }
    }

    return members;
  } catch (error) {
    firestoreLogger.error('Error fetching organization members', {}, error);
    throw error;
  }
};

/**
 * メンバーの役割を更新
 * @param {string} organizationId - 組織ID
 * @param {string} userId - ユーザーID
 * @param {string} newRole - 新しい役割
 */
export const updateMemberRole = async (organizationId, userId, newRole) => {
  try {
    // メンバーシップを直接更新
    const memberRef = doc(db, 'organizationMembers', `${userId}_${organizationId}`);
    await updateDoc(memberRef, {
      role: newRole,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    firestoreLogger.error('Error updating member role', {}, error);
    throw error;
  }
};

/**
 * ユーザーの組織における役割を取得
 * @param {string} organizationId - 組織ID
 * @param {string} userId - ユーザーID
 * @returns {Promise<string|null>} 役割（admin, member, viewer）またはnull
 */
export const getUserRoleInOrganization = async (organizationId, userId) => {
  try {
    // ドキュメントIDを直接指定して取得
    const membershipDoc = await getDoc(doc(db, 'organizationMembers', `${userId}_${organizationId}`));

    if (!membershipDoc.exists()) {
      return null;
    }

    return membershipDoc.data().role;
  } catch (error) {
    firestoreLogger.error('Error fetching user role', {}, error);
    throw error;
  }
};

/**
 * メンバーを招待（招待リンクまたはメールアドレス）
 * @param {string} organizationId - 組織ID
 * @param {string} email - 招待するメールアドレス
 * @param {string} role - 付与する役割
 * @param {string} invitedBy - 招待者のユーザーID
 * @param {string} organizationName - 組織名（招待された人はまだ組織を読めないため、招待に写しておく）
 * @returns {Promise<string>} 招待ID
 */
export const inviteMemberToOrganization = async (organizationId, email, role, invitedBy, organizationName = '') => {
  try {
    const inviteRef = doc(collection(db, 'organizationInvitations'));
    await setDoc(inviteRef, {
      organizationId,
      organizationName,
      email: normalizeInviteEmail(email),
      role,
      invitedBy,
      status: 'pending',
      createdAt: serverTimestamp(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7日間有効
    });

    return inviteRef.id;
  } catch (error) {
    firestoreLogger.error('Error inviting member', {}, error);
    throw error;
  }
};

/**
 * 組織に出ている招待の一覧を取得（管理者用）
 * メールは送信されないため、管理者が「誰宛に招待を出したか」を
 * 確認できないと、招待が届かない理由が分からなくなる。
 * @param {string} organizationId - 組織ID
 */
export const getOrganizationInvitations = async (organizationId, organizationName = '') => {
  try {
    const invitationsQuery = query(
      collection(db, 'organizationInvitations'),
      where('organizationId', '==', organizationId)
    );
    const snapshot = await getDocs(invitationsQuery);
    const invitations = snapshot.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((inv) => inv.status === 'pending');

    // 招待の照合はメールアドレスの完全一致で行う。過去に大文字や空白が
    // 混ざったまま保存された招待は相手の画面に出ないため、ここでそろえる。
    for (const inv of invitations) {
      const patch = {};
      const normalized = (inv.email || '').trim().toLowerCase();
      if (normalized && normalized !== inv.email) {
        patch.email = normalized;
      }
      // 組織名の写しが無い招待は、相手の画面で組織名を出せないため補う
      if (!inv.organizationName && organizationName) {
        patch.organizationName = organizationName;
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(doc(db, 'organizationInvitations', inv.id), patch);
        Object.assign(inv, patch);
      }
    }

    return invitations;
  } catch (error) {
    firestoreLogger.error('Error fetching organization invitations', {}, error);
    throw error;
  }
};

/**
 * 招待を取り消す（管理者用）
 * @param {string} invitationId - 招待ID
 */
export const cancelInvitation = async (invitationId) => {
  await deleteDoc(doc(db, 'organizationInvitations', invitationId));
};

/**
 * 招待を承認してメンバーに加入
 * @param {string} invitationId - 招待ID
 * @param {string} userId - ユーザーID
 */
export const acceptInvitation = async (invitationId, userId) => {
  try {
    const inviteDoc = await getDoc(doc(db, 'organizationInvitations', invitationId));

    if (!inviteDoc.exists()) {
      throw new Error('Invitation not found');
    }

    const inviteData = inviteDoc.data();

    if (inviteData.status !== 'pending') {
      throw new Error('Invitation is no longer pending');
    }

    // 有効期限チェック
    if (inviteData.expiresAt.toDate() < new Date()) {
      throw new Error('Invitation expired');
    }

    // メンバーとして追加（加入の根拠として招待IDを付ける）
    await addMemberToOrganization(inviteData.organizationId, userId, inviteData.role, invitationId);

    // 招待を承認済みにマーク
    await updateDoc(doc(db, 'organizationInvitations', invitationId), {
      status: 'accepted',
      acceptedBy: userId,
      acceptedAt: serverTimestamp()
    });
  } catch (error) {
    firestoreLogger.error('Error accepting invitation', {}, error);
    throw error;
  }
};

/**
 * ユーザーへの招待一覧を取得
 * @param {string} email - メールアドレス
 * @returns {Promise<Array>} 招待一覧
 */
export const getUserInvitations = async (email) => {
  try {
    const invitationsQuery = query(
      collection(db, 'organizationInvitations'),
      where('email', '==', normalizeInviteEmail(email)),
      where('status', '==', 'pending')
    );

    const snapshot = await getDocs(invitationsQuery);
    const invitations = [];

    for (const inviteDoc of snapshot.docs) {
      const inviteData = inviteDoc.data();

      // 有効期限チェック（期限が入っていない古い招待は有効として扱う）
      if (inviteData.expiresAt?.toDate && inviteData.expiresAt.toDate() < new Date()) {
        continue;
      }

      // 招待された人はまだメンバーではないため、セキュリティルールにより組織を読めない。
      // 読めないとき（ほとんどの場合）は、招待に写しておいた組織名で表示する。
      // ここで例外を投げると招待一覧ごと空になるので、1件ずつ受け止める。
      let organization = {
        id: inviteData.organizationId,
        name: inviteData.organizationName || '（組織名は参加後に表示されます）'
      };
      try {
        const orgDoc = await getDoc(doc(db, 'organizations', inviteData.organizationId));
        if (orgDoc.exists()) organization = { id: orgDoc.id, ...orgDoc.data() };
      } catch (orgError) {
        // permission-denied は想定どおり（参加前）
      }

      invitations.push({
        id: inviteDoc.id,
        ...inviteData,
        organization
      });
    }

    return invitations;
  } catch (error) {
    firestoreLogger.error('Error fetching user invitations', {}, error);
    throw error;
  }
};

/**
 * 既存データを組織に移行
 * @param {string} userId - ユーザーID
 * @param {string} organizationId - 組織ID
 * @param {Array<string>} collections - 移行するコレクション名のリスト
 */
export const migrateUserDataToOrganization = async (userId, organizationId, collections) => {
  try {
    for (const collectionName of collections) {
      const dataQuery = query(
        collection(db, collectionName),
        where('userId', '==', userId)
      );

      const snapshot = await getDocs(dataQuery);

      for (const dataDoc of snapshot.docs) {
        await updateDoc(dataDoc.ref, {
          organizationId,
          migratedAt: serverTimestamp()
        });
      }
    }
  } catch (error) {
    firestoreLogger.error('Error migrating user data to organization', {}, error);
    throw error;
  }
};
