import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Site } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type EditorState = { id?: number; name: string; url: string; description: string };

export function WebsitesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [list, setList] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.websites();
      setList(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!editor) return;
    if (!editor.name.trim()) return toast.show('请填写网站名称');
    if (!editor.url.trim()) return toast.show('请填写网站地址');
    setSaving(true);
    try {
      await Api.saveWebsite({
        id: editor.id,
        name: editor.name.trim(),
        url: editor.url.trim(),
        description: editor.description.trim(),
      });
      setEditor(null);
      await load();
      toast.show('已保存');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const open = async (site: Site) => {
    try {
      await Api.clickWebsite(site.id);
    } catch {
      // 忽略统计失败
    }
    Linking.openURL(site.url).catch(() => toast.show('无法打开该地址'));
  };

  const remove = (site: Site) => {
    Alert.alert('删除网站', `确定删除「${site.name}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.deleteWebsite(site.id);
            await load();
            toast.show('已删除');
          } catch {
            toast.show('删除失败');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="我的网站"
        subtitle={user ? `${list.length} 个站点` : undefined}
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <Press onPress={() => setEditor({ name: '', url: '', description: '' })} hitSlop={8}>
              <View style={styles.addBtn}>
                <Ionicons name="add" size={19} color={colors.blueDark} />
              </View>
            </Press>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        {!user ? (
          <Empty icon="lock-closed-outline" title="登录后管理你的网站" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载网站" />
        ) : list.length === 0 ? (
          <Empty
            icon="globe-outline"
            title="还没有添加网站"
            desc="把你的博客、作品集或产品页放进来，方便访客直达"
            actionLabel="添加网站"
            onAction={() => setEditor({ name: '', url: '', description: '' })}
          />
        ) : (
          <FadeIn>
            {list.map((site) => (
              <View key={site.id} style={[styles.card, shadow.card]}>
                <View style={styles.iconBox}>
                  {site.icon ? (
                    <Image source={{ uri: site.icon }} style={styles.icon} contentFit="cover" />
                  ) : (
                    <Text style={styles.iconLetter}>{site.name.slice(0, 1).toUpperCase()}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {site.name}
                  </Text>
                  <Text style={styles.url} numberOfLines={1}>
                    {site.url.replace(/^https?:\/\//, '')}
                  </Text>
                  <Text style={styles.desc} numberOfLines={1}>
                    {site.description || '暂无描述'}
                  </Text>
                </View>
                <View style={styles.side}>
                  <Press onPress={() => open(site)} hitSlop={6}>
                    <View style={styles.goBtn}>
                      <Text style={styles.goText}>访问</Text>
                    </View>
                  </Press>
                  <View style={styles.sideRow}>
                    <Press onPress={() => setEditor({ id: site.id, name: site.name, url: site.url, description: site.description })} hitSlop={6}>
                      <Ionicons name="create-outline" size={16} color={colors.faint} />
                    </Press>
                    <Press onPress={() => remove(site)} hitSlop={6}>
                      <Ionicons name="trash-outline" size={16} color={colors.faint} />
                    </Press>
                  </View>
                </View>
              </View>
            ))}
            <Text style={styles.clicksHint}>累计访问：{list.reduce((sum, item) => sum + item.clicks, 0)} 次</Text>
          </FadeIn>
        )}
      </ScrollView>

      <Modal visible={!!editor} transparent animationType="slide" onRequestClose={() => setEditor(null)}>
        <View style={styles.modalMask}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{editor?.id ? '编辑网站' : '添加网站'}</Text>
              <Press onPress={() => setEditor(null)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </Press>
            </View>
            <Text style={styles.label}>网站名称</Text>
            <TextInput
              value={editor?.name ?? ''}
              onChangeText={(text) => setEditor((prev) => (prev ? { ...prev, name: text } : prev))}
              placeholder="例如：我的博客"
              placeholderTextColor={colors.faint}
              style={styles.input}
              maxLength={40}
            />
            <Text style={styles.label}>网站地址</Text>
            <TextInput
              value={editor?.url ?? ''}
              onChangeText={(text) => setEditor((prev) => (prev ? { ...prev, url: text } : prev))}
              placeholder="https://example.com"
              placeholderTextColor={colors.faint}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="url"
            />
            <Text style={styles.label}>一句话描述</Text>
            <TextInput
              value={editor?.description ?? ''}
              onChangeText={(text) => setEditor((prev) => (prev ? { ...prev, description: text } : prev))}
              placeholder="介绍这个站点"
              placeholderTextColor={colors.faint}
              style={styles.input}
              maxLength={80}
            />
            <Btn label="保存" onPress={save} loading={saving} style={{ marginTop: 20 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  icon: { width: 44, height: 44 },
  iconLetter: { fontSize: 17, fontWeight: '800', color: colors.blueDark },
  name: { fontSize: 14, fontWeight: '800', color: colors.ink },
  url: { fontSize: 10.5, color: colors.blueDark, marginTop: 3, fontWeight: '600' },
  desc: { fontSize: 10.5, color: colors.faint, marginTop: 3 },
  side: { alignItems: 'flex-end', gap: 8 },
  goBtn: { backgroundColor: colors.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  goText: { fontSize: 10.5, fontWeight: '700', color: colors.white },
  sideRow: { flexDirection: 'row', gap: 12 },
  clicksHint: { textAlign: 'center', fontSize: 10.5, color: colors.faint, marginTop: 6 },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 34 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  sheetTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 14, marginBottom: 7 },
  input: {
    backgroundColor: '#f7faff',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: colors.ink,
  },
});
