// スマホでは表を「カード形式」で表示するための仕組み
//
// 列が多い表（MIN_COLUMNS 列以上）に rt-stack クラスを付け、各セルに列名（data-label）を書き込む。
// 実際の見た目は index.css の「表のカード表示」で、スマホ幅のときだけ切り替える。
// カレンダーや数値の比較表など、表のまま横スクロールで見たほうがよいものは
// <table data-no-stack> を付けると対象外になる。
import { useEffect } from 'react';

export const MIN_COLUMNS = 5;
const ACTION_LABELS = ['操作', ''];

/** 見出し行から、列ごとの名前の配列を作る（colSpan も考慮） */
export const headerLabels = (table) => {
  const thead = table.tHead;
  if (!thead || thead.rows.length !== 1) return null;
  const labels = [];
  Array.from(thead.rows[0].cells).forEach((cell) => {
    const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
    const span = cell.colSpan || 1;
    for (let i = 0; i < span; i += 1) labels.push(text);
  });
  return labels;
};

const setAttr = (el, name, value) => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};

/** 1つの表に、カード表示用のクラスと列名を付ける。対象外なら false */
export const labelTable = (table) => {
  if (table.hasAttribute('data-no-stack')) return false;
  const labels = headerLabels(table);
  if (!labels || labels.length < MIN_COLUMNS) return false;

  table.classList.add('rt-stack');
  Array.from(table.tBodies).forEach((tbody) => {
    Array.from(tbody.rows).forEach((row) => {
      let col = 0;
      Array.from(row.cells).forEach((cell, idx) => {
        const span = cell.colSpan || 1;
        const label = labels[col] || '';
        if (span >= labels.length) {
          // 「データがありません」など、行全体にまたがるセル
          cell.classList.add('rt-full');
          setAttr(cell, 'data-label', '');
        } else if (idx === 0) {
          cell.classList.add('rt-title');
          setAttr(cell, 'data-label', label);
        } else if (ACTION_LABELS.includes(label) && col === labels.length - 1) {
          cell.classList.add('rt-actions');
          setAttr(cell, 'data-label', '');
        } else {
          setAttr(cell, 'data-label', label);
        }
        col += span;
      });
    });
  });
  return true;
};

/** root の中にある表を、表示や更新のたびに自動でラベル付けする */
const useStackedTables = (rootRef) => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof MutationObserver === 'undefined') return undefined;

    let frame = null;
    const run = () => {
      frame = null;
      root.querySelectorAll('table').forEach(labelTable);
    };
    const schedule = () => {
      if (frame == null) frame = window.requestAnimationFrame(run);
    };

    run();
    // 属性の変更は監視しない（自分で書き込む data-label で無限ループしないように）
    const observer = new MutationObserver(schedule);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, [rootRef]);
};

export default useStackedTables;
