// src/components/WorkLog/VoiceFillPanel.jsx
// 「音声でまとめて入力」パネル。作業日誌・播種・施肥・防除・収穫などの入力画面で共通に使う。
// 話した内容（例:「今日グリーンバターの種を300粒まいた」）を文字にし、
// AI（Gemini）で作業日・作業内容・種子・数量などに振り分け、onApply で各画面のフォームに反映する。
// 保存はしない。反映後に利用者が内容を確認して「登録する」を押す。
// 音声認識に対応していないブラウザでも、文字で入力して同じように解析できる。
import React, { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getRecognition } from '../common/VoiceInput';
import { parseWorkLogFromSpeech, describeAiError } from '../../services/aiService';
import { uiLogger } from '../../utils/logger';

/**
 * @param {object} candidates 候補（fields, users, seeds, fertilizers, pesticides のうち画面にあるもの）
 * @param {string} screen 画面名（AIへの手がかり）
 * @param {string} example 話し方の例
 * @param {(result: object) => string[]} onApply AIの返答をフォームに反映し、反映した項目名を返す
 */
const VoiceFillPanel = ({ candidates, screen = '', example, onApply }) => {
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [filled, setFilled] = useState(null);
  const recognitionRef = useRef(null);

  const speechSupported = typeof window !== 'undefined' &&
    !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  const analyze = async (text) => {
    const input = (text || '').trim();
    if (!input) {
      toast.error('話した内容がありません');
      return;
    }
    setAnalyzing(true);
    setFilled(null);
    try {
      const result = await parseWorkLogFromSpeech(input, candidates, screen);
      const filledLabels = onApply(result) || [];
      setFilled(filledLabels);
      if (filledLabels.length > 0) {
        toast.success('入力しました。内容を確認してください');
      } else {
        toast('入力できる項目が見つかりませんでした。言い方を変えて試してください');
      }
    } catch (err) {
      uiLogger.error('音声入力のAI解析に失敗', { transcript: input }, err);
      toast.error(describeAiError(err), { duration: 6000 });
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const recognition = getRecognition();
    if (!recognition) return;
    recognitionRef.current = recognition;

    let heard = '';
    recognition.onresult = (event) => {
      heard = event.results[0][0].transcript;
      setTranscript(heard);
    };
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        toast.error('マイクの使用が許可されていません');
      } else if (event.error === 'no-speech') {
        toast.error('声が聞き取れませんでした');
      }
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      // 話し終わったらそのまま解析する
      if (heard) analyze(heard);
    };

    setFilled(null);
    setListening(true);
    recognition.start();
  };

  return (
    <div className="mb-4 rounded-lg border border-green-300 bg-green-50 p-4">
      <p className="font-bold text-green-800 mb-1">🎤 話してまとめて入力</p>
      <p className="text-xs text-gray-600 mb-3">
        例: {example || '「今日グリーンバターの種を300粒まいた」「昨日ハウスAで1時間草取りした」'}
      </p>

      <div className="flex gap-2 mb-2">
        {speechSupported && (
          <button
            type="button"
            onClick={toggleListening}
            disabled={analyzing}
            className={`flex-1 py-3 rounded-lg font-bold text-white disabled:opacity-50 ${
              listening ? 'bg-red-600 animate-pulse' : 'bg-green-600 hover:bg-green-700'
            }`}
          >
            {listening ? '● 聞いています（タップで終了）' : '🎤 話す'}
          </button>
        )}
      </div>

      <div className="flex gap-2 items-start">
        <textarea
          className="flex-1 border rounded py-2 px-3 text-gray-700 text-sm"
          rows="2"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={speechSupported ? '聞き取った内容がここに出ます（直して再解析もできます）' : 'ここに作業内容を書いてください'}
        />
        <button
          type="button"
          onClick={() => analyze(transcript)}
          disabled={analyzing || listening || !transcript.trim()}
          className="shrink-0 px-3 py-2 rounded bg-blue-600 text-white text-sm disabled:opacity-50"
        >
          {analyzing ? '解析中…' : '入力'}
        </button>
      </div>

      {analyzing && <p className="text-sm text-gray-600 mt-2">AIが項目に振り分けています…</p>}
      {filled && filled.length > 0 && (
        <p className="text-sm text-green-800 mt-2">
          ✅ 入力した項目: {filled.join('、')}<br />
          <span className="text-xs text-gray-600">下の内容を確認・修正してから保存してください。</span>
        </p>
      )}
    </div>
  );
};

export default VoiceFillPanel;
