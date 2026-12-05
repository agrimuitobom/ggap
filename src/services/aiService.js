// src/services/aiService.js
// Firebase AI Logic（Gemini Developer API）で、話した作業内容を作業日誌の項目に振り分ける。
// Cloud Functions を使わず、無料の Spark プランのまま利用できる。
// API キーはアプリに埋め込まず Firebase 側で管理される。
// 使う前に Firebase コンソールで「AI Logic」を有効にし、Gemini Developer API を選ぶ必要がある。
import { getAI, getGenerativeModel, GoogleAIBackend, Schema } from 'firebase/ai';
import { app } from './firebase';
import {
  WORK_TYPES, SEED_UNITS, SEED_METHODS, FERTILIZER_UNITS, FERTILIZER_METHODS,
  PESTICIDE_UNITS, PESTICIDE_METHODS, WEATHERS, buildWorkLogPrompt
} from '../utils/voiceWorkLog';

// モデル名は環境変数で差し替え可能（モデルの提供終了に備える）
const MODEL_NAME = process.env.REACT_APP_GEMINI_MODEL || 'gemini-3.5-flash';

const str = (description) => Schema.string({ description });
const num = (description) => Schema.number({ description });
const oneOf = (values, description) => Schema.enumString({ enum: values, description });

const workLogSchema = Schema.object({
  properties: {
    date: str('作業日 YYYY-MM-DD'),
    fieldId: str('圃場の id'),
    workType: oneOf(WORK_TYPES, '作業内容'),
    workerIds: Schema.array({ items: Schema.string(), description: '担当者の id の配列' }),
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
    details: str('他の項目に入らなかった補足')
  },
  optionalProperties: [
    'date', 'fieldId', 'workType', 'workerIds', 'workHours', 'harvestAmount', 'wasteAmount',
    'seedId', 'seedAmount', 'seedUnit', 'seedMethod',
    'fertilizerId', 'fertilizerAmount', 'fertilizerUnit', 'fertilizerMethod',
    'pesticideId', 'targetPest', 'dilutionRate', 'pesticideAmount', 'pesticideUnit', 'pesticideMethod',
    'weather', 'details'
  ]
});

let model = null;
const getModel = () => {
  if (!model) {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    model = getGenerativeModel(ai, {
      model: MODEL_NAME,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: workLogSchema,
        temperature: 0
      }
    });
  }
  return model;
};

/**
 * 話した内容を解析し、作業日誌の項目（ID は候補のもの）を返す。
 * 返り値は未検証なので、applyVoiceResult で検証してから使うこと。
 */
export const parseWorkLogFromSpeech = async (transcript, candidates) => {
  const prompt = buildWorkLogPrompt(transcript, candidates);
  const result = await getModel().generateContent(prompt);
  const text = result.response.text();
  return JSON.parse(text);
};

/** AI 呼び出しのエラーを利用者向けの文に直す */
export const describeAiError = (err) => {
  const message = String(err?.message || '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return '通信できないため解析できません。電波のある場所で試してください';
  }
  if (/api-not-enabled|not been used|SERVICE_DISABLED|firebasevertexai|firebaseml/i.test(message)) {
    return 'AI機能が有効になっていません。Firebaseコンソールで「AI Logic」を有効にしてください';
  }
  if (/quota|429|RESOURCE_EXHAUSTED|rate/i.test(message)) {
    return 'AIの無料利用枠の上限に達しました。しばらく待ってから試してください';
  }
  if (/not found|404/i.test(message) && /model/i.test(message)) {
    return 'AIモデルが見つかりません。モデル名の設定を確認してください';
  }
  return 'AIでの解析に失敗しました。もう一度試すか、手入力してください';
};
