import qrcode from 'qrcode-generator';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * 纯 JS 二维码（qrcode-generator 生成矩阵 + View 逐行绘制，不依赖原生 SVG / 图片库）。
 * 每一行把连续的深色模块合并成一个 View，减少节点数量；四周留 2 格白边（标准静区）。
 */
export function QrCode({
  value,
  size = 200,
  color = '#111827',
  background = '#ffffff',
}: {
  value: string;
  size?: number;
  color?: string;
  background?: string;
}) {
  const matrix = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(String(value || ' '));
    qr.make();
    const n = qr.getModuleCount();
    const rows: { runs: { dark: boolean; len: number }[] }[] = [];
    for (let r = 0; r < n; r += 1) {
      const runs: { dark: boolean; len: number }[] = [];
      for (let c = 0; c < n; c += 1) {
        const dark = qr.isDark(r, c);
        const last = runs[runs.length - 1];
        if (last && last.dark === dark) last.len += 1;
        else runs.push({ dark, len: 1 });
      }
      rows.push({ runs });
    }
    return rows;
  }, [value]);

  const modules = matrix.length;
  const quiet = 2;
  const cell = Math.max(1, Math.floor(size / (modules + quiet * 2)));
  const total = cell * (modules + quiet * 2);
  const pad = cell * quiet;

  return (
    <View style={[styles.box, { width: total, height: total, backgroundColor: background, padding: pad }]}>
      {matrix.map((row, ri) => (
        <View key={ri} style={{ flexDirection: 'row', height: cell }}>
          {row.runs.map((run, ci) => (
            <View
              key={ci}
              style={{
                width: run.len * cell,
                height: cell,
                backgroundColor: run.dark ? color : 'transparent',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
});
