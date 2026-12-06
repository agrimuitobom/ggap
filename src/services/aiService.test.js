jest.mock('./firebase', () => ({ app: {} }));
jest.mock('firebase/ai', () => ({}));

describe('parseWorkLogFromSpeech（APIキーで直接呼ぶ場合）', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env.REACT_APP_GEMINI_API_KEY = 'test-key';
  });
  afterEach(() => {
    delete process.env.REACT_APP_GEMINI_API_KEY;
    delete global.fetch;
  });

  it('Gemini API にキーと JSON Schema を付けて送り、返答の JSON を返す', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"workType":"播種","seedAmount":300}' }] } }] })
    });
    const { parseWorkLogFromSpeech } = require('./aiService');
    const result = await parseWorkLogFromSpeech('300粒まいた', { seeds: [] });

    expect(result).toEqual({ workType: '播種', seedAmount: 300 });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('generativelanguage.googleapis.com/v1beta/models/');
    expect(options.headers['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(options.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema.properties.workType.enum).toContain('播種');
    expect(body.contents[0].parts[0].text).toContain('300粒まいた');
  });

  it('上限超過は利用者向けの文に直す', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false, status: 429,
      json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } })
    });
    const { parseWorkLogFromSpeech, describeAiError } = require('./aiService');
    const err = await parseWorkLogFromSpeech('x', {}).catch(e => e);
    expect(describeAiError(err)).toContain('無料利用枠の上限');
  });
});
