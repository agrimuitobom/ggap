// src/contexts/AuthContext.js
import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile
} from 'firebase/auth';
import { auth, db, googleProvider, firebaseConfig } from '../services/firebase';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { authLogger } from '../utils/logger';
import { isStandalonePwa } from '../utils/browserEnv';
import LoadingScreen from '../components/common/LoadingScreen';

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  // リダイレクト方式のGoogleログインから戻ってきたときのエラー（ログイン画面で表示）
  const [redirectError, setRedirectError] = useState(null);

  async function signup(email, password, name) {
    try {
      authLogger.info('サインアップ開始', { email, name });
      
      // Firebase Authenticationでユーザー作成
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      authLogger.info('認証ユーザー作成成功', { uid: userCredential.user.uid });
      
      try {
        // ユーザープロフィールを更新
        await updateProfile(userCredential.user, {
          displayName: name
        });
        authLogger.info('ユーザープロフィール更新成功');
        
        // Firestoreにユーザー情報を保存
        const userData = {
          name,
          email,
          role: 'user',
          createdAt: serverTimestamp()
        };
        
        authLogger.info('Firestoreにユーザーデータを保存', userData);
        await setDoc(doc(db, 'users', userCredential.user.uid), userData);
        authLogger.info('Firestoreへのユーザーデータ保存成功');
        
        // ユーザープロフィールをセット
        setUserProfile(userData);
        
        return userCredential;
      } catch (profileError) {
        authLogger.error('ユーザープロフィールまたはFirestore保存エラー', {}, profileError);
        // エラーが発生しても認証自体は成功しているので、ユーザークレデンシャルを返す
        return userCredential;
      }
    } catch (error) {
      authLogger.error('サインアップエラー', {}, error);
      throw error;
    }
  }

  function login(email, password) {
    return signInWithEmailAndPassword(auth, email, password);
  }

  // ポップアップが使えない環境では、ページ遷移（リダイレクト）方式に切り替える
  const POPUP_UNAVAILABLE = [
    'auth/popup-blocked',
    'auth/operation-not-supported-in-this-environment',
    'auth/web-storage-unsupported'
  ];

  /**
   * Googleログイン。
   * - 通常はポップアップ方式（ページが切り替わらず、パソコンでも快適）
   * - ホーム画面に追加したアプリ（PWA）で、ログイン処理が同じドメインで動く設定のときは
   *   最初からリダイレクト方式（iPhoneのPWAはポップアップから戻れないことがあるため）
   * - ポップアップがブロックされた・使えない場合はリダイレクト方式でやり直す
   * リダイレクト方式のときはページが移動するため null を返す（結果は戻ってきた後に反映）。
   */
  async function loginWithGoogle() {
    const sameOriginAuth = firebaseConfig.authDomain === window.location.hostname;
    try {
      authLogger.info('Googleログイン開始');
      if (isStandalonePwa() && sameOriginAuth) {
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      const result = await signInWithPopup(auth, googleProvider);
      authLogger.info('Googleログイン成功', { uid: result.user.uid });
      return result;
    } catch (error) {
      if (POPUP_UNAVAILABLE.includes(error.code)) {
        authLogger.info('ポップアップが使えないためリダイレクト方式に切り替え', { code: error.code });
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      authLogger.error('Googleログインエラー', {}, error);
      throw error;
    }
  }

  function logout() {
    return signOut(auth);
  }

  function resetPassword(email) {
    return sendPasswordResetEmail(auth, email);
  }

  async function fetchUserProfile(user) {
    if (!user) return null;
    
    try {
      const docRef = doc(db, 'users', user.uid);
      const docSnap = await getDoc(docRef);
      
      if (docSnap.exists()) {
        authLogger.info('ユーザープロフィール取得成功', docSnap.data());
        return docSnap.data();
      } else {
        authLogger.info('ユーザープロフィールが見つかりません。自動作成を試みます', { uid: user.uid });
        // ユーザープロフィールが見つからない場合、自動的に作成
        try {
          const newUserData = {
            name: user.displayName || user.email.split('@')[0],
            email: user.email,
            role: 'user',
            createdAt: serverTimestamp(),
            autoCreated: true
          };
          
          await setDoc(docRef, newUserData);
          authLogger.info('ユーザープロフィールを自動作成しました', { uid: user.uid });
          return newUserData;
        } catch (createError) {
          authLogger.error('ユーザープロフィール自動作成エラー', { uid: user.uid }, createError);
          return null;
        }
      }
    } catch (error) {
      authLogger.error('ユーザープロフィール取得エラー', {}, error);
      return null;
    }
  }

  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      authLogger.error('Googleログイン（リダイレクト）エラー', { code: error.code }, error);
      setRedirectError(error);
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      authLogger.info('認証状態変更', { status: user ? 'ログイン' : 'ログアウト', email: user?.email });
      setCurrentUser(user);
      
      if (user) {
        const profile = await fetchUserProfile(user);
        setUserProfile(profile);
      } else {
        setUserProfile(null);
      }
      
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const value = {
    currentUser,
    userProfile,
    signup,
    login,
    loginWithGoogle,
    redirectError,
    clearRedirectError: () => setRedirectError(null),
    logout,
    resetPassword
  };

  return (
    <AuthContext.Provider value={value}>
      {loading ? <LoadingScreen fullScreen /> : children}
    </AuthContext.Provider>
  );
}
