import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Empty, TopBar } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';
import { loadWorkspaceName } from '../store';
import { readWorkspaceFile, workspaceFileUri } from '../fs';
import { formatBytes } from '../tools';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type FileRoute = RouteProp<RootStackParamList, 'AgentFile'>;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;

/** 工作空间文件预览：文本按等宽字体展示，图片直接看 */
export function AgentFileScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<FileRoute>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const path = route.params?.path || '';
  const [workspace, setWorkspace] = useState('');
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [size, setSize] = useState(0);
  const [message, setMessage] = useState('');
  const [imageUri, setImageUri] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const ws = await loadWorkspaceName();
      if (!alive) return;
      setWorkspace(ws);
      if (IMAGE_EXT.test(path)) {
        const uri = workspaceFileUri(ws, path);
        if (uri) {
          setImageUri(uri);
          setLoading(false);
          return;
        }
      }
      const res = readWorkspaceFile(ws, path, 20000);
      if (!alive) return;
      setSize(res.size);
      if (res.ok) {
        setText(res.text);
        setMessage('');
      } else {
        setMessage(res.message || '无法预览');
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [path]);

  const fileName = path.split('/').pop() || path;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar
        title={fileName || '文件预览'}
        subtitle={workspace ? `工作空间 ${workspace} · ${path}` : path}
        onBack={() => navigation.goBack()}
      />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={t.accent} />
          <Text style={[styles.loadingText, { color: t.faint }]}>读取文件中…</Text>
        </View>
      ) : imageUri ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 30 }}>
          <View style={[styles.imageWrap, { backgroundColor: t.card, borderRadius: t.radius.card, borderColor: t.line }]}>
            <Image source={{ uri: imageUri }} style={styles.image} contentFit="contain" />
          </View>
          <Text style={[styles.metaText, { color: t.faint }]}>EchoxDownload/Agent/user/{workspace}/{path}</Text>
        </ScrollView>
      ) : message ? (
        <Empty icon="document-text-outline" title="暂不支持预览" desc={message} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.metaBar, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.control }]}>
            <Ionicons name="document-text-outline" size={15} color={t.accent} />
            <Text style={[styles.metaText, { color: t.muted, flex: 1 }]} numberOfLines={1}>
              EchoxDownload/Agent/user/{workspace}/{path}
            </Text>
            <Text style={[styles.metaText, { color: t.faint }]}>{formatBytes(size)}</Text>
          </View>
          <View style={[styles.codeBox, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card }]}>
            <Text style={[styles.codeText, { color: t.text }]} selectable>
              {text}
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingText: { fontSize: 12 },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 10,
  },
  metaText: { fontSize: 10.5 },
  codeBox: { borderWidth: StyleSheet.hairlineWidth, padding: 13 },
  codeText: { fontSize: 12, lineHeight: 19, fontFamily: mono },
  imageWrap: { borderWidth: StyleSheet.hairlineWidth, padding: 10, alignItems: 'center' },
  image: { width: '100%', height: 320 },
});
