import { detectInAppBrowser, externalBrowserUrl, resolveAuthDomain } from './browserEnv';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const IPHONE_LINE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0';
const IPHONE_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const ANDROID_WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0';

describe('detectInAppBrowser', () => {
  it('通常のブラウザは null', () => {
    expect(detectInAppBrowser(IPHONE_SAFARI, false)).toBeNull();
    expect(detectInAppBrowser(IPHONE_CHROME, false)).toBeNull();
    expect(detectInAppBrowser(ANDROID_CHROME, false)).toBeNull();
  });

  it('LINE・Instagram を判定する', () => {
    expect(detectInAppBrowser(IPHONE_LINE, false)).toBe('LINE');
    expect(detectInAppBrowser(INSTAGRAM, false)).toBe('Instagram');
  });

  it('Safari を名乗らない iOS の WebView と Android WebView を判定する', () => {
    expect(detectInAppBrowser(IPHONE_WEBVIEW, false)).toBe('アプリ内ブラウザ');
    expect(detectInAppBrowser(ANDROID_WEBVIEW, false)).toBe('アプリ内ブラウザ');
  });

  it('ホーム画面のアプリとして起動中なら iOS の WebView 扱いにしない', () => {
    expect(detectInAppBrowser(IPHONE_WEBVIEW, true)).toBeNull();
  });
});

describe('externalBrowserUrl', () => {
  it('openExternalBrowser=1 を付ける', () => {
    expect(externalBrowserUrl('https://example.web.app/login'))
      .toBe('https://example.web.app/login?openExternalBrowser=1');
    expect(externalBrowserUrl('https://example.web.app/login?a=1'))
      .toBe('https://example.web.app/login?a=1&openExternalBrowser=1');
  });
});

describe('resolveAuthDomain', () => {
  const base = { envDomain: 'demo.firebaseapp.com', projectId: 'demo' };

  it('設定がオフなら環境変数のまま', () => {
    expect(resolveAuthDomain({ ...base, hostname: 'demo.web.app', useHostingDomain: false }))
      .toBe('demo.firebaseapp.com');
  });

  it('オンで同じプロジェクトの Hosting 上なら、そのドメインを使う', () => {
    expect(resolveAuthDomain({ ...base, hostname: 'demo.web.app', useHostingDomain: true }))
      .toBe('demo.web.app');
  });

  it('ローカル開発や別ドメインでは環境変数のまま', () => {
    expect(resolveAuthDomain({ ...base, hostname: 'localhost', useHostingDomain: true }))
      .toBe('demo.firebaseapp.com');
    expect(resolveAuthDomain({ ...base, hostname: 'other.web.app', useHostingDomain: true }))
      .toBe('demo.firebaseapp.com');
  });
});
