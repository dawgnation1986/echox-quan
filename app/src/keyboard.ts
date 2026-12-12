import { useEffect, useState } from 'react';
import { Keyboard, KeyboardEvent, TextInput } from 'react-native';

/**
 * 软键盘高度（dp）。
 * Android 开启 edge-to-edge 后窗口不再随键盘缩放，只能监听事件后自己补 padding，
 * 所以这里统一用 keyboardDidShow / keyboardDidHide 记录 endCoordinates.height。
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const onShow = (event: KeyboardEvent) => {
      const next = Math.round(event.endCoordinates.height);
      if (next > 0) {
        setHeight((prev) => (prev === next ? prev : next));
      }
    };
    const onHide = () => setHeight(0);

    const showSub = Keyboard.addListener('keyboardDidShow', onShow);
    const hideSub = Keyboard.addListener('keyboardDidHide', onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}

/** 底部安全距离：键盘弹出时贴键盘，收起时回落到系统安全区 */
export function useBottomInsetPadding(base: number): number {
  const keyboardHeight = useKeyboardHeight();
  return keyboardHeight > 0 ? keyboardHeight : base;
}

/**
 * 把当前聚焦的输入框滚动到键盘上方。
 * 用于 ScrollView 里手动处理键盘遮挡（Android edge-to-edge 不会自动滚动到焦点）。
 */
export function scrollFocusedInputAboveKeyboard({
  scrollTo,
  offsetY,
  keyboardHeight,
  screenHeight,
  gap = 18,
}: {
  scrollTo: (y: number) => void;
  offsetY: number;
  keyboardHeight: number;
  screenHeight: number;
  gap?: number;
}): void {
  if (keyboardHeight <= 0) return;
  const input = TextInput.State.currentlyFocusedInput();
  if (!input) return;
  input.measureInWindow((_x: number, y: number, _width: number, height: number) => {
    const overflow = y + height + gap - (screenHeight - keyboardHeight);
    if (overflow > 1) {
      scrollTo(Math.max(0, offsetY + overflow));
    }
  });
}
