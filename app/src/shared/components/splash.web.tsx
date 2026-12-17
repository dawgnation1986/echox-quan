/**
 * Web 版开屏替身：网页的开屏在 scripts/web-loading.html 里做，
 * 这里返回空组件，避免把 logo 图片打进 web 包（会白占几百 KB）。
 */
export const SPLASH_TOTAL_MS = 0;

export function SplashOverlay() {
  return null;
}
