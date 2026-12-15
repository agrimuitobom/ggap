import { labelTable, headerLabels } from './useStackedTables';

const build = (html) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.querySelector('table');
};

const WIDE = `
<table>
  <thead><tr><th>散布日</th><th>農薬名</th><th colspan="2">圃場・作物</th><th>操作</th></tr></thead>
  <tbody>
    <tr><td>12/1</td><td>A剤</td><td>第1圃場</td><td>トマト</td><td><button>編集</button></td></tr>
    <tr><td colspan="5">データがありません</td></tr>
  </tbody>
</table>`;

describe('headerLabels', () => {
  it('colSpan を展開する', () => {
    expect(headerLabels(build(WIDE))).toEqual(['散布日', '農薬名', '圃場・作物', '圃場・作物', '操作']);
  });
});

describe('labelTable', () => {
  it('列名・見出し・操作欄・全幅セルを設定する', () => {
    const table = build(WIDE);
    expect(labelTable(table)).toBe(true);
    expect(table.classList.contains('rt-stack')).toBe(true);
    const [row, empty] = table.tBodies[0].rows;
    expect(row.cells[0].classList.contains('rt-title')).toBe(true);
    expect(row.cells[1].getAttribute('data-label')).toBe('農薬名');
    expect(row.cells[3].getAttribute('data-label')).toBe('圃場・作物');
    expect(row.cells[4].classList.contains('rt-actions')).toBe(true);
    expect(row.cells[4].getAttribute('data-label')).toBe('');
    expect(empty.cells[0].classList.contains('rt-full')).toBe(true);
  });

  it('列が少ない表と data-no-stack の表は対象外', () => {
    const small = build('<table><thead><tr><th>年度</th><th>回数</th><th>種数</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr></tbody></table>');
    expect(labelTable(small)).toBe(false);
    expect(small.classList.contains('rt-stack')).toBe(false);

    const opted = build(WIDE.replace('<table>', '<table data-no-stack>'));
    expect(labelTable(opted)).toBe(false);
  });

  it('見出しの無い表は対象外', () => {
    expect(labelTable(build('<table><tbody><tr><td>1</td></tr></tbody></table>'))).toBe(false);
  });
});
