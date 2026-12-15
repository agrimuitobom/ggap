// 確認ダイアログ（window.confirm / window.prompt の置き換え）
//
// 使い方:
//   if (!(await confirmDialog('この記録を削除しますか？'))) return;
//   const note = await promptDialog('内容を入力してください', '初期値'); // キャンセル時は null
//
// 文字列を渡すと、1行目を見出し、2行目以降を説明として表示し、
// 文面からボタン名（「削除する」など）と色（削除系は赤）を自動で決める。
// オブジェクト { title, message, confirmLabel, cancelLabel, danger } で個別に指定もできる。
import React, { useCallback, useEffect, useRef, useState } from 'react';

const LABEL_RULES = [
  [/完全に削除/, '完全に削除する', true],
  [/ゴミ箱/, 'ゴミ箱へ移動', true],
  [/削除/, '削除する', true],
  [/上書き/, '上書きして復元', true],
  [/取り消/, '取り消す', true],
  [/解除/, '解除する', true],
  [/元に戻/, '元に戻す', false],
  [/復元/, '復元する', false],
  [/まとめ/, 'まとめる', false],
  [/保存/, '保存する', false],
  [/取り込/, '取り込む', false],
  [/置き換/, '置き換える', false],
  [/振り分/, '振り分ける', false],
  [/入れます/, 'サンプルを入れる', false],
  [/登録/, '登録する', false],
];

/** 文字列（またはオプション）から、ダイアログの表示内容を決める */
export const inferDialogOptions = (input) => {
  const opts = typeof input === 'string' ? { text: input } : { ...input };
  let { title, message } = opts;
  if (opts.text != null) {
    const lines = String(opts.text).split('\n');
    title = title ?? lines[0];
    message = message ?? lines.slice(1).join('\n').trim();
  }
  const source = `${title || ''}\n${message || ''}`;
  const rule = LABEL_RULES.find(([pattern]) => pattern.test(source));
  return {
    title: title || '確認',
    message: message || '',
    confirmLabel: opts.confirmLabel || (rule ? rule[1] : 'OK'),
    cancelLabel: opts.cancelLabel || 'キャンセル',
    danger: opts.danger ?? (rule ? rule[2] : false),
    input: opts.input || null,
  };
};

let enqueue = null;

const open = (options) => {
  if (!enqueue) {
    // 画面にダイアログが用意されていない場合（テストなど）はブラウザ標準のものを使う
    const text = [options.title, options.message].filter(Boolean).join('\n\n');
    if (options.input) return Promise.resolve(window.prompt(text, options.input.defaultValue));
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => enqueue({ ...options, resolve }));
};

/** はい／いいえの確認。OKなら true */
export const confirmDialog = (input) => open(inferDialogOptions(input));

/** 文字の入力。入力された文字列、キャンセルなら null */
export const promptDialog = (input, defaultValue = '') => {
  const base = inferDialogOptions(input);
  return open({
    ...base,
    confirmLabel: typeof input === 'object' && input.confirmLabel ? input.confirmLabel : '記録する',
    danger: false,
    input: { defaultValue },
  });
};

/** App に1つだけ置く。confirmDialog / promptDialog の表示を受け持つ */
export const ConfirmDialogHost = () => {
  const [queue, setQueue] = useState([]);
  const [value, setValue] = useState('');
  const current = queue[0];
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);
  const inputRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    enqueue = (item) => setQueue((q) => [...q, item]);
    return () => { enqueue = null; };
  }, []);

  const close = useCallback((result) => {
    setQueue((q) => {
      if (q[0]) q[0].resolve(result);
      return q.slice(1);
    });
  }, []);

  // 開いたとき：入力欄を初期化し、フォーカスを移す（削除系は誤操作防止で「キャンセル」に）
  useEffect(() => {
    if (!current) return undefined;
    returnFocusRef.current = returnFocusRef.current || document.activeElement;
    setValue(current.input ? current.input.defaultValue || '' : '');
    const t = setTimeout(() => {
      if (current.input) inputRef.current?.focus();
      else if (current.danger) cancelRef.current?.focus();
      else confirmRef.current?.focus();
    }, 0);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
  }, [current]);

  // すべて閉じたら、開く前の場所にフォーカスを戻す
  useEffect(() => {
    if (!current && returnFocusRef.current) {
      const el = returnFocusRef.current;
      returnFocusRef.current = null;
      if (el && typeof el.focus === 'function' && document.contains(el)) el.focus();
    }
  }, [current]);

  if (!current) return null;

  const cancel = () => close(current.input ? null : false);
  const accept = () => close(current.input ? value : true);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if (e.key === 'Tab') {
      // ダイアログの外へフォーカスが出ないようにする
      const focusables = [inputRef.current, cancelRef.current, confirmRef.current].filter(Boolean);
      const idx = focusables.indexOf(document.activeElement);
      const next = e.shiftKey
        ? focusables[(idx - 1 + focusables.length) % focusables.length]
        : focusables[(idx + 1) % focusables.length];
      e.preventDefault();
      next.focus();
    }
  };

  const confirmClass = current.danger
    ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-600'
    : 'bg-green-700 hover:bg-green-800 focus-visible:ring-green-700';

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}
      onKeyDown={onKeyDown}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={current.message ? 'confirm-dialog-message' : undefined}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${current.danger ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-700'}`}
            aria-hidden="true"
          >
            {current.danger ? (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-dialog-title" className="text-base font-bold text-gray-900 break-words">
              {current.title}
            </h2>
            {current.message && (
              <p id="confirm-dialog-message" className="mt-2 whitespace-pre-line break-words text-sm text-gray-600">
                {current.message}
              </p>
            )}
          </div>
        </div>

        {current.input && (
          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={3}
            aria-label={current.title}
            className="mt-4 block w-full rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-green-600 focus:outline-none focus:ring-2 focus:ring-green-600/30"
          />
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            className="rounded-lg border border-gray-300 bg-white px-4 py-3 text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 sm:py-2"
          >
            {current.cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={accept}
            className={`rounded-lg px-4 py-3 text-base font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:py-2 ${confirmClass}`}
          >
            {current.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialogHost;
