import { applyVoiceResult, buildWorkLogPrompt } from './voiceWorkLog';

const lists = {
  fields: [{ id: 'f1', name: 'ハウスA' }],
  users: [{ id: 'u1', name: '山田' }, { id: 'u2', name: '佐藤' }],
  seeds: [{ id: 's1', name: 'レタス', variety: 'グリーンバター' }],
  fertilizers: [{ id: 'z1', name: '化成8-8-8' }],
  pesticides: []
};

const base = {
  date: '2026-12-01', fieldId: 'f1', workType: '', workers: ['u1'], details: '',
  workHours: '', seedId: '', seedAmount: '', seedUnit: '粒', seedMethod: ''
};

describe('applyVoiceResult', () => {
  it('「今日グリーンバターの種を300粒まいた」の解析結果を各項目に反映する', () => {
    const { next, filled } = applyVoiceResult(base, {
      date: '2026-12-05', workType: '播種', seedId: 's1', seedAmount: 300, seedUnit: '粒'
    }, lists);
    expect(next).toMatchObject({
      date: '2026-12-05', workType: '播種', seedId: 's1', seedAmount: '300', seedUnit: '粒',
      fieldId: 'f1', workers: ['u1']
    });
    expect(filled).toEqual(expect.arrayContaining(['作業日', '作業内容', '種子・苗', '種子の使用量']));
  });

  it('候補にない ID・選択肢にない値・不正な数値や日付は捨てる', () => {
    const { next, filled } = applyVoiceResult(base, {
      date: '12月5日', fieldId: 'xxx', workType: '踊り', workerIds: ['nobody'],
      seedId: 'ghost', seedAmount: -3, seedUnit: '箱', workHours: 'abc'
    }, lists);
    expect(next).toEqual(base);
    expect(filled).toEqual([]);
  });

  it('作業内容がなくても種子が選ばれていれば播種にする', () => {
    const { next } = applyVoiceResult(base, { seedId: 's1' }, lists);
    expect(next.workType).toBe('播種');
  });

  it('詳細内容は既存の記述に追記し、担当者の重複は除く', () => {
    const { next } = applyVoiceResult({ ...base, details: '午前' }, {
      details: '発芽ムラあり', workerIds: ['u2', 'u2'], workHours: '1.5'
    }, lists);
    expect(next.details).toBe('午前\n発芽ムラあり');
    expect(next.workers).toEqual(['u2']);
    expect(next.workHours).toBe('1.5');
  });
});

describe('buildWorkLogPrompt', () => {
  it('今日の日付と候補の id・名前を含める', () => {
    const prompt = buildWorkLogPrompt('今日グリーンバターを300粒まいた', lists, new Date(2026, 11, 5));
    expect(prompt).toContain('2026-12-05（土曜日）');
    expect(prompt).toContain('id=s1 : レタス / グリーンバター');
    expect(prompt).toContain('農薬: （登録なし）');
    expect(prompt).toContain('「今日グリーンバターを300粒まいた」');
  });
});
