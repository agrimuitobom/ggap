import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ConfirmDialogHost, confirmDialog, promptDialog, inferDialogOptions } from './ConfirmDialog';

describe('inferDialogOptions', () => {
  it('1行目を見出し、残りを説明にする', () => {
    const o = inferDialogOptions('「A」を削除してもよろしいですか？\n\n※この操作は取り消せません。');
    expect(o.title).toBe('「A」を削除してもよろしいですか？');
    expect(o.message).toBe('※この操作は取り消せません。');
  });

  it('文面からボタン名と色を決める', () => {
    expect(inferDialogOptions('この記録を削除しますか？')).toMatchObject({ confirmLabel: '削除する', danger: true });
    expect(inferDialogOptions('「A」をゴミ箱へ移動しますか？')).toMatchObject({ confirmLabel: 'ゴミ箱へ移動', danger: true });
    expect(inferDialogOptions('「A」を完全に削除します。')).toMatchObject({ confirmLabel: '完全に削除する', danger: true });
    expect(inferDialogOptions('「A」を元に戻しますか？')).toMatchObject({ confirmLabel: '元に戻す', danger: false });
    expect(inferDialogOptions('このまま保存しますか？')).toMatchObject({ confirmLabel: '保存する', danger: false });
    expect(inferDialogOptions('よろしいですか？')).toMatchObject({ confirmLabel: 'OK', danger: false });
  });

  it('サンプルデータ投入の警告文に「登録」が含まれても投入ボタンにする', () => {
    const o = inferDialogOptions('サンプルデータを入れます。よろしいですか？\n\n⚠️ 既に圃場が3件登録されています。');
    expect(o.confirmLabel).toBe('サンプルを入れる');
  });

  it('個別指定が優先される', () => {
    const o = inferDialogOptions({ text: '重複をまとめます\nゴミ箱へ移します', confirmLabel: '1つにまとめる', danger: false });
    expect(o).toMatchObject({ title: '重複をまとめます', confirmLabel: '1つにまとめる', danger: false });
  });
});

describe('ConfirmDialogHost', () => {
  it('ボタンで true / false を返す', async () => {
    render(<ConfirmDialogHost />);

    let p;
    act(() => { p = confirmDialog('この記録を削除しますか？'); });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    await expect(p).resolves.toBe(true);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    act(() => { p = confirmDialog('この記録を削除しますか？'); });
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await expect(p).resolves.toBe(false);
  });

  it('Esc キーでキャンセルになる', async () => {
    render(<ConfirmDialogHost />);
    let p;
    act(() => { p = confirmDialog('よろしいですか？'); });
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    await expect(p).resolves.toBe(false);
  });

  it('入力ダイアログは入力した文字を返し、キャンセルなら null', async () => {
    render(<ConfirmDialogHost />);
    let p;
    act(() => { p = promptDialog('内容を入力してください', '初期値'); });
    const box = screen.getByRole('textbox');
    expect(box).toHaveValue('初期値');
    fireEvent.change(box, { target: { value: '個別指導を実施' } });
    fireEvent.click(screen.getByRole('button', { name: '記録する' }));
    await expect(p).resolves.toBe('個別指導を実施');

    act(() => { p = promptDialog('内容を入力してください'); });
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await expect(p).resolves.toBeNull();
  });

  it('続けて呼ばれたら順番に表示する', async () => {
    render(<ConfirmDialogHost />);
    let p1; let p2;
    act(() => { p1 = confirmDialog('1つ目を削除しますか？'); p2 = confirmDialog('2つ目を削除しますか？'); });
    expect(screen.getByText('1つ目を削除しますか？')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    await expect(p1).resolves.toBe(true);
    expect(screen.getByText('2つ目を削除しますか？')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await expect(p2).resolves.toBe(false);
  });
});
