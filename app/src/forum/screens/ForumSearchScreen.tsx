import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, User } from '../../shared/lib/api';
import { Avatar, Press, TopBar } from '../../shared/components/ui';
import { UserBadges } from '../../shared/components/user-badge';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { ForumApi } from '../api';
import { TopicCard } from '../components/TopicCard';
import { ForumTopic } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumSearch'>;

const HOT_KEYWORDS = ['技术', '开源', 'Expo', 'React', '作品', '求助', '效率'];

/** 论坛搜索：搜帖子与用户，空态给出热门搜索词 */
export function ForumSearchScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [topics, setTopics] = useState<ForumTopic[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);

  const runSearch = async (value?: string) => {
    const q = (value ?? keyword).trim();
    if (!q || searching) return;
    if (value !== undefined) setKeyword(value);
    setSubmitted(q);
    setSearching(true);
    try {
      const [topicData, userData] = await Promise.all([
        ForumApi.topics({ keyword: q, page: 1, per: 20 }),
        Api.searchUsers(q).catch(() => ({ list: [] as User[] })),
      ]);
      setTopics(topicData.list || []);
      setUsers(userData.list || []);
    } catch {
      setTopics([]);
      setUsers([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title="搜索" subtitle="帖子与用户" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: t.card,
              borderRadius: t.radius.control,
              borderColor: t.line,
              borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
            },
            soft ? t.cardShadow : null,
          ]}
        >
          <Ionicons name="search-outline" size={17} color={t.faint} />
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索帖子标题、内容或用户"
            placeholderTextColor={t.faint}
            style={[styles.searchInput, { color: t.text }]}
            returnKeyType="search"
            autoFocus
            onSubmitEditing={() => runSearch()}
          />
          {keyword ? (
            <Press onPress={() => setKeyword('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={t.faint} />
            </Press>
          ) : null}
          <Press onPress={() => runSearch()} hitSlop={8}>
            <Text style={[styles.searchAction, { color: t.accent }]}>搜索</Text>
          </Press>
        </View>

        {!submitted ? (
          <View style={{ marginTop: 22 }}>
            <Text style={[styles.sectionTitle, { color: t.text }]}>热门搜索</Text>
            <View style={styles.hotWrap}>
              {HOT_KEYWORDS.map((word) => (
                <Press key={word} onPress={() => runSearch(word)} hitSlop={4}>
                  <View
                    style={[
                      styles.hotChip,
                      { backgroundColor: t.card, borderRadius: 999, borderColor: t.line },
                    ]}
                  >
                    <Ionicons name="flame-outline" size={13} color={t.accent} />
                    <Text style={[styles.hotText, { color: t.body }]}>{word}</Text>
                  </View>
                </Press>
              ))}
            </View>
          </View>
        ) : searching ? (
          <View style={styles.center}>
            <ActivityIndicator color={t.accent} />
            <Text style={[styles.centerText, { color: t.faint }]}>正在搜索…</Text>
          </View>
        ) : (
          <>
            <View style={styles.resultHead}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>帖子</Text>
              <Text style={[styles.resultCount, { color: t.faint }]}>{topics.length} 条</Text>
            </View>
            {topics.length === 0 ? (
              <Text style={[styles.noResult, { color: t.faint }]}>
                没有找到和「{submitted}」相关的帖子
              </Text>
            ) : (
              <View style={{ gap: 10 }}>
                {topics.map((topic) => (
                  <TopicCard
                    key={topic.id}
                    topic={topic}
                    compact
                    onPress={() => navigation.navigate('ForumTopic', { id: topic.id })}
                  />
                ))}
              </View>
            )}

            {users.length > 0 ? (
              <>
                <View style={[styles.resultHead, { marginTop: 20 }]}>
                  <Text style={[styles.sectionTitle, { color: t.text }]}>用户</Text>
                  <Text style={[styles.resultCount, { color: t.faint }]}>{users.length} 位</Text>
                </View>
                <View
                  style={[
                    styles.userCard,
                    {
                      backgroundColor: t.card,
                      borderRadius: t.radius.card,
                      borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                      borderColor: t.line,
                    },
                    soft ? t.cardShadow : null,
                  ]}
                >
                  {users.map((item, index) => (
                    <View key={item.id}>
                      <Press
                        onPress={() =>
                          navigation.navigate('UserProfile', { id: item.id, scene: 'forum' })
                        }
                        hitSlop={2}
                      >
                        <View style={styles.userRow}>
                          <Avatar uri={item.avatar} name={item.nickname} size={36} />
                          <View style={{ flex: 1 }}>
                            <View style={styles.userNameRow}>
                              <Text style={[styles.userName, { color: t.text }]} numberOfLines={1}>
                                {item.nickname}
                              </Text>
                              <UserBadges user={item} size="sm" />
                            </View>
                            <Text style={[styles.userMeta, { color: t.faint }]} numberOfLines={1}>
                              @{item.username} · ID {item.id}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={15} color={t.faint} />
                        </View>
                      </Press>
                      {index < users.length - 1 ? (
                        <View style={[styles.divider, { backgroundColor: t.line }]} />
                      ) : null}
                    </View>
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 13,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 0 },
  searchAction: { fontSize: 12.5, fontWeight: '700', color: colors.blueDark },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  hotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 },
  hotChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hotText: { fontSize: 12, fontWeight: '600' },
  center: { alignItems: 'center', paddingVertical: 48, gap: 10 },
  centerText: { fontSize: 11.5 },
  resultHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  resultCount: { fontSize: 10.5 },
  noResult: { fontSize: 12, paddingVertical: 18, textAlign: 'center' },
  userCard: { paddingHorizontal: 14 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  userNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  userName: { fontSize: 13, fontWeight: '700', maxWidth: 170 },
  userMeta: { fontSize: 10.5, marginTop: 3 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 46 },
});
