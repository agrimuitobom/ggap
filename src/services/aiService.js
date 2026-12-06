// src/services/aiService.js
// 話した作業内容を Gemini で解析し、作業日誌の項目に振り分ける。
//
// 呼び出し方は2通り:
// 1. REACT_APP_GEMINI_API_KEY がある場合: Google AI Studio の API キーで Gemini API を直接呼ぶ。
//    請求先（課金）をつないでいない別の Google Cloud プロジェクトでキーを作れば、
//    Gemini API の無料枠の範囲で使える（上限を超えると止まるだけで請求は発生しない）。
//    キーはアプリの中に含まれて見えてしまうため、必ず課金なしのプロジェクトのキーを使い、
//    Google Cloud コンソールで「ウェブサイトの制限」と「Generative Language API のみ」に絞ること。
// 2. キーがない場合: Firebase AI Logic（このプロジェクトの Gemini Developer API）を使う。
//    プロジェクトが Blaze プランだと有料扱いになる。
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai';
import { app } from './firebase';
import {
  WORK_TYPES, SEED_UNITS, SEED_METHODS, FERTILIZER_UNITS, FERTILIZER_METHODS,
  PESTICIDE_UNITS, PESTICIDE_METHODS, WEATHERS, HARVEST_UNITS, QUALITIES, buildWorkLogPrompt
} from '../utils/voiceWorkLog';

// モデル名は環境変数で差し替え可能（モデルの提供終了に備える）
const MODEL_NAME = process.env.REACT_APP_GEMINI_MODEL || 'gemini-3.5-flash';
const API_KEY = process.env.REACT_APP_GEMINI_API_KEY;
// 返事がないまま待ち続けないよう、一定時間で打ち切る
const TIMEOUT_MS = 30000;

const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });

// 返答の形（JSON Schema）。すべて任意項目で、話に出てこなければ省略させる。
const workLogJsonSchema = {
  type: 'object',
  properties: {
    date: str('作業日 YYYY-MM-DD'),
    fieldId: str('圃場の id'),
    workType: oneOf(WORK_TYPES, '作業内容'),
    workerIds: { type: 'array', items: { type: 'string' }, description: '担当者の id の配列' },
    workHours: num('作業時間（時間）'),
    harvestAmount: num('収穫量'),
    wasteAmount: num('廃棄量'),
    seedId: str('種子・苗の id'),
    seedAmount: num('種子の使用量'),
    seedUnit: oneOf(SEED_UNITS, '種子の単位'),
    seedMethod: oneOf(SEED_METHODS, '播種方法'),
    fertilizerId: str('肥料の id'),
    fertilizerAmount: num('肥料の使用量'),
    fertilizerUnit: oneOf(FERTILIZER_UNITS, '肥料の単位'),
    fertilizerMethod: oneOf(FERTILIZER_METHODS, '施肥方法'),
    pesticideId: str('農薬の id'),
    targetPest: str('対象病害虫'),
    dilutionRate: num('希釈倍率（1000倍なら1000）'),
    pesticideAmount: num('散布量'),
    pesticideUnit: oneOf(PESTICIDE_UNITS, '散布量の単位'),
    pesticideMethod: oneOf(PESTICIDE_METHODS, '散布方法'),
    weather: oneOf(WEATHERS, '天候'),
    cropName: str('収穫した作物名'),
    harvestUnit: oneOf(HARVEST_UNITS, '収穫量の単位'),
    quality: oneOf(QUALITIES, '収穫物の品質'),
    details: str('他の項目に入らなかった補足')
  }
};

const generationConfig = {
  responseMimeType: 'application/json',
  responseJsonSchema: workLogJsonSchema,
  temperature: 0
};

// 1. AI Studio の API キーで直接呼ぶ
const generateWithApiKey = async (prompt) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL_NAME)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig
        }),
        signal: controller.signal
      }
    );
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('timeout');
    throw err;
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(`${res.status} ${data?.error?.status || ''} ${data?.error?.message || ''}`);
    e.status = res.status;
    throw e;
  }
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if (!text) throw new Error('empty response');
  return text;
};

// 2. Firebase AI Logic で呼ぶ
let firebaseModel = null;
const generateWithFirebase = async (prompt) => {
  if (!firebaseModel) {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    firebaseModel = getGenerativeModel(ai, { model: MODEL_NAME, generationConfig }, { timeout: TIMEOUT_MS });
  }
  const result = await firebaseModel.generateContent(prompt);
  return result.response.text();
};

/**
 * 話した内容を解析し、作業日誌の項目（ID は候補のもの）を返す。
 * screen には入力先の画面名（例: 播種・定植記録）を渡すと解釈の手がかりになる。
 * 返り値は未検証なので、applyVoiceResult で検証してから使うこと。
 */
export const parseWorkLogFromSpeech = async (transcript, candidates, screen = '') => {
  const prompt = buildWorkLogPrompt(transcript, candidates, new Date(), screen);
  // どちらの経路で呼んだか（キーの値は出さない）
  console.info(`[音声入力] ${API_KEY ? 'APIキーで直接' : 'Firebase AI Logic'} / モデル: ${MODEL_NAME}`);
  const text = API_KEY ? await generateWithApiKey(prompt) : await generateWithFirebase(prompt);
  return JSON.parse(text);
};

/** AI 呼び出しのエラーを利用者向けの文に直す */
export const describeAiError = (err) => {
  const message = String(err?.message || '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return '通信できないため解析できません。電波のある場所で試してください';
  }
  if (/timeout|timed out|DEADLINE/i.test(message)) {
    return 'AIの返事が時間内に来ませんでした。もう一度試してください';
  }
  if (/quota|429|RESOURCE_EXHAUSTED|rate/i.test(message)) {
    return 'AIの無料利用枠の上限に達しました。しばらく待ってから試してください';
  }
  if (/API key|API_KEY|PERMISSION_DENIED|403|referer/i.test(message)) {
    return 'AIのAPIキーが使えません。キーの設定や制限を確認してください';
  }
  if (/api-not-enabled|not been used|SERVICE_DISABLED|firebasevertexai|firebaseml/i.test(message)) {
    return 'AI機能が有効になっていません。Firebaseコンソールで「AI Logic」を有効にしてください';
  }
  if (/not found|404/i.test(message) && /model/i.test(message)) {
    return 'AIモデルが見つかりません。モデル名の設定を確認してください';
  }
  return 'AIでの解析に失敗しました。もう一度試すか、手入力してください';
};
