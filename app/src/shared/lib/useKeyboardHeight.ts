import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * 全局键盘跟随 Hook：所有带输入框的页面统一使用。
 * Android edge-to-edge 下 KeyboardAvoidingView 不可靠，直接用键盘高度给根容器加 paddingBottom。
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvt, (e) => setHeight(e.endCoordinates?.height || 0));
    const subHide = Keyboard.addListener(hideEvt, () => setHeight(0));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);
  return height;
}
