/** 粗略 token 估算：中文按 1 字 ≈ 1 token，其它字符按 4 字符 ≈ 1 token，仅用于上下文用量展示与裁剪 */
export function estimateTokens(text: string): number {
  const str = String(text || '');
  if (!str) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjk += 1;
    } else {
      other += 1;
    }
  }
  return cjk + Math.ceil(other / 4);
}

export function formatTokens(value: number): string {
  const n = Math.max(0, Math.round(Number(value) || 0));
  if (n < 1000) return String(n);
  if (n < 100000) return `${(n / 1000).toFixed(1)}K`;
  return `${Math.round(n / 1000)}K`;
}
