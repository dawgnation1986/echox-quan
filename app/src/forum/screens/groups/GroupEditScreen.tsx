import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../../../shared/lib/api';
import { Backdrop, Btn, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type EditRoute = RouteProp<RootStackParamList, 'GroupEdit'>;

/** 群资料编辑独立页：群名称 / 群公告 / 群昵称 / 禁言分钟数（替代弹窗，符合「弹窗改成单独界面」） */
export function GroupEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<EditRoute>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { id, field, uid, title, value, hint, multiline } = route.params || ({} as any);
  const [text, setText] = useState(String(value ?? ''));
  const [saving, setSaving] = useState(false);

  const isNotice = field === 'notice';
  const isMulti = multiline ?? isNotice;

  const save = async () => {
    if (saving) return;
    const v = text.trim();
    if (field === 'name') {
      if (v.length < 2 || v.length > 30) {
        toast.show('群聊名称需 2-30 个字');
        return;
      }
    }
    if (field === 'notice' && v.length > 500) {
      toast.show('群公告最多 500 字');
      return;
    }
    if (field === 'nickname' && v.length > 20) {
      toast.show('群昵称最多 20 个字');
      return;
    }
    if (field === 'mute') {
      const n = Number(v || 0);
      if (!Number.isFinite(n) || n < 0) {
        toast.show('请输入正确的分钟数（0 表示解除禁言）');
        return;
      }
    }
    setSaving(true);
    try {
      if (field === 'name') await Api.groupUpdate(id, { name: v });
      else if (field === 'notice') await Api.groupUpdate(id, { notice: v });
      else if (field === 'nickname') await Api.groupSetNickname(id, Number(uid) || 0, v);
      else if (field === 'mute') await Api.groupMuteMember(id, Number(uid) || 0, Math.floor(Number(v || 0)));
      toast.show('已保存');
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={String(title || '编辑')}
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={save} disabled={saving} hitSlop={8}>
            <Text style={[styles.saveText, { color: saving ? t.faint : t.accent }]}>{saving ? '保存中' : '保存'}</Text>
          </Press>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.box, { backgroundColor: t.card, borderColor: t.line }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={hint || '请输入'}
            placeholderTextColor={t.faint}
            multiline={isMulti}
            autoFocus
            keyboardType={field === 'mute' ? 'number-pad' : 'default'}
            editable={!saving}
            style={[
              styles.input,
              isMulti && styles.inputMulti,
              { backgroundColor: t.sunken, color: t.text },
            ]}
          />
          {hint ? <Text style={[styles.hint, { color: t.faint }]}>{hint}</Text> : null}
        </View>
        <Btn label="保存" loading={saving} onPress={save} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  saveText: { fontSize: 14.5, fontWeight: '700' },
  box: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: 14 },
  input: { height: 46, borderRadius: 12, paddingHorizontal: 12, fontSize: 14 },
  inputMulti: { height: 140, paddingTop: 10, textAlignVertical: 'top' },
  hint: { fontSize: 11, marginTop: 8, lineHeight: 16 },
});
