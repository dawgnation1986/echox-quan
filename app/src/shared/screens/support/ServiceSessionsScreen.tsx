import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ServiceSession, User } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../components/ui';
import { timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ServiceSessionsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';

  const [list, setList] = useState<ServiceSession[]>([]);
  const [service, setService] = useState<User | null>(null);
  const [online, setOnline] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.serviceSessions();
      setList(data.list);
      setService(data.service);
      setOnline(data.service_online);
      setUnread(data.unread);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加载客服会话失败');
    } finally {
      setLoading(false);
    }
  }, [toast, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openSession = (item?: ServiceSession) => {
    navigation.navigate('CustomerService', item && item.order_id > 0 ? { orderId: item.order_id } : undefined);
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="客服消息"
        subtitle={unread > 0 ? `${unread} 条未读回复` : '按订单隔离的客服会话'}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={t.faint}
          />
        }
      >
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后联系客服"
            desc="登录后可以按订单发起咨询并查看客服回复"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载客服会话" />
        ) : (
          <>
            <Press onPress={() => navigation.navigate('CustomerService')}>
              <View
                style={[
                  styles.general,
                  { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card },
                  soft ? t.cardShadow : null,
                ]}
              >
                <Avatar uri={service?.avatar} name={service?.nickname || service?.username || '客服'} size={44} />
                <View style={{ flex: 1 }}>
                  <View style={styles.generalTitleRow}>
                    <Text style={[styles.generalTitle, { color: t.text }]}>
                      {service?.nickname || service?.username || 'Echox 客服'}
                    </Text>
                    <View style={[styles.onlineDot, { backgroundColor: online ? '#12b76a' : t.faint }]} />
                    <Text style={[styles.onlineText, { color: online ? '#047857' : t.faint }]}>
                      {online ? '在线' : '休息中'}
                    </Text>
                  </View>
                  <Text style={[styles.generalDesc, { color: t.muted }]} numberOfLines={1}>
                    在线咨询 · 有问题直接问，不关联订单
                  </Text>
                </View>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={t.accent} />
              </View>
            </Press>

            <View style={styles.listHead}>
              <Text style={[styles.listTitle, { color: t.text }]}>订单会话</Text>
              <Text style={[styles.listCount, { color: t.faint }]}>{list.length} 个</Text>
            </View>

            {list.length === 0 ? (
              <Empty
                icon="chatbubbles-outline"
                title="还没有订单会话"
                desc="在订单详情点「联系客服」，会为这笔订单单独建立会话"
              />
            ) : (
              <View style={{ gap: 10 }}>
                {list.map((item) => (
                  <Press key={item.id} onPress={() => openSession(item)}>
                    <View
                      style={[
                        styles.sessionCard,
                        {
                          backgroundColor: t.card,
                          borderColor: t.line,
                          borderRadius: t.radius.card,
                        },
                        soft ? t.cardShadow : null,
                      ]}
                    >
                      <View style={[styles.sessionIcon, { backgroundColor: soft ? t.sunken : '#eef4ff' }]}>
                        <Ionicons
                          name={item.order_id > 0 ? 'receipt-outline' : 'chatbubble-ellipses-outline'}
                          size={18}
                          color={t.accent}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.sessionTop}>
                          <Text style={[styles.sessionTitle, { color: t.text }]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          {item.unread > 0 ? (
                            <View style={[styles.unread, { backgroundColor: t.danger }]}>
                              <Text style={styles.unreadText}>{item.unread}</Text>
                            </View>
                          ) : null}
                          <Text style={[styles.sessionTime, { color: t.faint }]}>{timeAgo(item.last_at)}</Text>
                        </View>
                        <Text style={[styles.sessionLast, { color: t.muted }]} numberOfLines={1}>
                          {item.last_message || '还没有消息'}
                        </Text>
                        {item.order ? (
                          <View style={styles.orderMeta}>
                            <Text style={[styles.orderMetaText, { color: t.faint }]} numberOfLines={1}>
                              订单号 {item.order.order_no}
                            </Text>
                            <Text style={[styles.orderMetaText, { color: t.faint }]} numberOfLines={1}>
                              快递 {item.order.tracking_no || '待发货'}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Ionicons name="chevron-forward" size={15} color={t.faint} />
                    </View>
                  </Press>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  general: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  generalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  generalTitle: { fontSize: 14, fontWeight: '700' },
  onlineDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 2 },
  onlineText: { fontSize: 10, fontWeight: '600' },
  generalDesc: { fontSize: 11, marginTop: 4 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  listTitle: { fontSize: 13.5, fontWeight: '700' },
  listCount: { fontSize: 10.5 },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sessionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sessionTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sessionTitle: { fontSize: 13, fontWeight: '600', maxWidth: '60%' },
  sessionTime: { fontSize: 9.5, marginLeft: 'auto' },
  unread: { minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  unreadText: { fontSize: 9.5, color: colors.white, fontWeight: '700' },
  sessionLast: { fontSize: 11, marginTop: 4 },
  orderMeta: { flexDirection: 'row', gap: 10, marginTop: 5 },
  orderMetaText: { fontSize: 9.5, maxWidth: '55%' },
});
