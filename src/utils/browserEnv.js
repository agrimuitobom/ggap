// ブラウザ環境の判定（Googleログインの方式選択・注意表示に使う）

const IN_APP_BROWSERS = [
  { name: 'LINE', pattern: /\bLine\//i },
  { name: 'Instagram', pattern: /Instagram/i },
  { name: 'Facebook', pattern: /FBAN|FBAV|FB_IAB/i },
  { name: 'X（Twitter）', pattern: /Twitter/i },
  { name: 'Yahoo!', pattern: /YJApp/i },
];

const getUserAgent = () => (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');

/** ホーム画面に追加したアプリ（PWA）として起動しているか */
export const isStandalonePwa = () => {
  if (typeof window === 'undefined') return false;
  if (window.navigator && window.navigator.standalone === true) return true; // iOS Safari
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(display-mode: standalone)').matches;
};

/**
 * アプリ内ブラウザ（LINEなどで開いたページ）の名前を返す。該当しなければ null。
 * Googleはアプリ内ブラウザからのログインを拒否する（403 disallowed_useragent）ため、
 * 事前に案内を出すのに使う。
 */
export const detectInAppBrowser = (ua = getUserAgent(), standalone = isStandalonePwa()) => {
  const known = IN_APP_BROWSERS.find(({ pattern }) => pattern.test(ua));
  if (known) return known.name;
  // iPhone/iPad で「Safari」を名乗らない WebKit は、たいていアプリ内ブラウザ
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  if (isIOS && /AppleWebKit/i.test(ua) && !/Safari/i.test(ua) && !standalone) {
    return 'アプリ内ブラウザ';
  }
  // Android の WebView（"; wv)" を含む）
  if (/Android/i.test(ua) && /; wv\)/i.test(ua)) return 'アプリ内ブラウザ';
  return null;
};

/** LINE のアプリ内ブラウザから、外部ブラウザ（Safari/Chrome）で開き直すためのURL */
export const externalBrowserUrl = (href) => {
  const url = new URL(href);
  url.searchParams.set('openExternalBrowser', '1');
  return url.toString();
};

/**
 * Firebase Auth の authDomain を決める。
 * iPhone の Safari は別ドメインの Cookie を遮断するため、ログイン処理のドメイン（authDomain）が
 * アプリのドメインと違うとリダイレクト方式のログインが失敗する。
 * REACT_APP_AUTH_USE_HOSTING_DOMAIN=true のとき、同じプロジェクトの Firebase Hosting
 * （<projectId>.web.app / <projectId>.firebaseapp.com）で動いていれば、そのドメインを使う。
 * ※ Google Cloud の OAuth クライアントに https://<ドメイン>/__/auth/handler の登録が必要。
 */
export const resolveAuthDomain = ({ envDomain, projectId, hostname, useHostingDomain }) => {
  if (!useHostingDomain || !projectId || !hostname) return envDomain;
  const hostingDomains = [`${projectId}.web.app`, `${projectId}.firebaseapp.com`];
  return hostingDomains.includes(hostname) ? hostname : envDomain;
};
