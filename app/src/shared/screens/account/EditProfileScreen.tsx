import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, alignApiScheme } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { Backdrop, Btn, Empty, Field, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import { initialOf, timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function EditProfileScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser } = useAuth();

  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState('');

  const avatarUri = user?.avatar ? alignApiScheme(user.avatar) : '';

  const pickAvatar = async () => {
    if (!user) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.show('需要相册权限才能更换头像');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      exif: false,
    });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 12 * 1024 * 1024) {
      toast.show('图片太大了，请选择 12MB 以内的图片');
      return;
    }
    const mime = asset.mimeType || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const form = new FormData();
    form.append('avatar', {
      uri: asset.uri,
      name: asset.fileName || `avatar-${Date.now()}.${ext}`,
      type: mime,
    } as any);

    setUploading(true);
    try {
      const data = await Api.uploadAvatar(form);
      const avatar = alignApiScheme(data.avatar);
      setFailedAvatar('');
      applyUser({ ...user, avatar });
      toast.show('头像已更新');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '头像上传失败');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!user) return;
    if (nickname.trim().length < 2) {
      toast.show('昵称至少 2 个字');
      return;
    }
    setSaving(true);
    try {
      const data = await Api.updateMe({ nickname: nickname.trim(), bio: bio.trim() });
      applyUser(data.user);
      toast.show('资料已更新');
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败，请稍后再试');
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <View style={styles.root}>
        <Backdrop />
        <TopBar title="个人中心" onBack={() => navigation.goBack()} />
        <Empty icon="lock-closed-outline" title="登录后编辑资料" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
      </View>
    );
  }

  const metaItems = [
    { label: '账号', value: `@${user.username}` },
    { label: '用户 ID', value: String(user.id) },
    { label: '邮箱', value: user.email || '未绑定' },
    { label: '加入时间', value: user.created_at ? timeAgo(user.created_at) : '刚刚' },
  ];

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="个人中心" subtitle="完善资料，让同频的人更快认识你" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 48 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FadeIn>
          <View style={[styles.avatarCard, shadow.card]}>
            <Press onPress={pickAvatar} disabled={uploading}>
              <View style={styles.avatarWrap}>
                {avatarUri && failedAvatar !== avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={styles.avatarImage}
                    contentFit="cover"
                    transition={220}
                    cachePolicy="memory-disk"
                    recyclingKey={avatarUri}
                    onError={() => setFailedAvatar(avatarUri)}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{initialOf(user.nickname || user.username || 'Echox')}</Text>
                  </View>
                )}
                <View style={styles.avatarBadge}>
                  {uploading ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons name="camera" size={14} color={colors.white} />
                  )}
                </View>
              </View>
            </Press>
            <Text style={styles.avatarTip}>点击头像更换</Text>
            <View style={styles.coinRow}>
              <View style={styles.coinChip}>
                <Ionicons name="cash-outline" size={13} color={colors.blueDark} />
                <Text style={styles.coinChipText}>{user.coin} 回生点</Text>
              </View>
              <View style={styles.coinChip}>
                <Ionicons name="flame-outline" size={13} color="#f97316" />
                <Text style={[styles.coinChipText, { color: '#c2410c' }]}>{user.heat} 热度</Text>
              </View>
              {user.vip_level > 0 ? (
                <View style={[styles.coinChip, { backgroundColor: '#fff7ed' }]}>
                  <Ionicons name="diamond-outline" size={13} color="#d97706" />
                  <Text style={[styles.coinChipText, { color: '#b45309' }]}>{user.vip_label}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={60}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>基本资料</Text>
            <Field
              label="昵称"
              value={nickname}
              onChangeText={setNickname}
              placeholder="给自己起个好记的名字"
              maxLength={20}
            />
            <Field
              label="个人简介"
              value={bio}
              onChangeText={setBio}
              placeholder="介绍一下你的技术方向与作品风格"
              multiline
              maxLength={100}
            />
            <View style={styles.counterRow}>
              <Text style={styles.counter}>公开可见，随时可修改</Text>
              <Text style={styles.counter}>{bio.length}/100</Text>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={110}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>账号信息</Text>
            {metaItems.map((item, index) => (
              <View key={item.label}>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>{item.label}</Text>
                  <Text style={styles.metaValue} numberOfLines={1}>
                    {item.value}
                  </Text>
                </View>
                {index < metaItems.length - 1 ? <View style={styles.metaDivider} /> : null}
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={160}>
          <Btn label="保存修改" icon="checkmark-outline" onPress={save} loading={saving} style={{ marginTop: 6 }} />
        </FadeIn>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  avatarCard: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: radius.xl,
    paddingVertical: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  avatarWrap: { width: 92, height: 92 },
  avatarImage: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.softBlue },
  avatarFallback: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { fontSize: 34, fontWeight: '700', color: colors.blueDark },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.white,
  },
  avatarTip: { fontSize: 11.5, color: colors.faint, marginTop: 12, fontWeight: '600' },
  coinRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  coinChipText: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },

  section: {
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: colors.ink, marginBottom: 14, letterSpacing: 0.2 },
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  counter: { fontSize: 10.5, color: colors.faint },

  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11, gap: 16 },
  metaLabel: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  metaValue: { flex: 1, textAlign: 'right', fontSize: 12.5, color: colors.ink, fontWeight: '600' },
  metaDivider: { height: 1, backgroundColor: 'rgba(226,232,240,0.7)' },
});
