import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Avatar } from '../components/ui';
import { Api, type CallPeer } from '../lib/api';
import { useCall } from './call-context';

/**
 * 群聊里的通话入口：列出最近在群里发过言的成员，选人后发起语音 / 视频通话。
 * （通话仍是 1 对 1 的 LiveKit 房间，来电方会收到全屏来电界面）
 */
export function CallMemberSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { enabled, startCall } = useCall();
  const [members, setMembers] = useState<CallPeer[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    Api.callMembers()
      .then((res) => {
        if (alive) setMembers(res?.list || []);
      })
      .catch(() => {
        if (alive) setMembers([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible]);

  const pick = (member: CallPeer, type: 1 | 2) => {
    onClose();
    setTimeout(() => {
      void startCall(member, type);
    }, 180);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.mask}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <View>
              <Text style={styles.title}>选择通话对象</Text>
              <Text style={styles.subtitle}>点击右侧按钮发起语音或视频通话</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#6b7280" />
            </Pressable>
          </View>

          {!enabled ? (
            <View style={styles.emptyBox}>
              <Ionicons name="call-outline" size={28} color="#9ca3af" />
              <Text style={styles.emptyText}>通话功能暂未开启</Text>
            </View>
          ) : loading ? (
            <ActivityIndicator style={{ marginVertical: 34 }} color="#2563eb" />
          ) : members.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={28} color="#9ca3af" />
              <Text style={styles.emptyText}>群里暂时没有其他可通话的成员</Text>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 430 }} showsVerticalScrollIndicator={false}>
              {members.map((m) => (
                <View key={m.id} style={styles.row}>
                  <Avatar uri={m.avatar} name={m.nickname || m.username} size={42} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {m.nickname || m.username || `用户${m.id}`}
                    </Text>
                    <Text style={styles.uid}>ID {m.id}</Text>
                  </View>
                  <Pressable
                    style={[styles.actBtn]}
                    onPress={() => pick(m, 1)}
                    hitSlop={4}
                    accessibilityLabel="语音通话"
                  >
                    <Ionicons name="call" size={18} color="#2563eb" />
                  </Pressable>
                  <Pressable
                    style={[styles.actBtn]}
                    onPress={() => pick(m, 2)}
                    hitSlop={4}
                    accessibilityLabel="视频通话"
                  >
                    <Ionicons name="videocam" size={18} color="#2563eb" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 26,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 16.5, fontWeight: '800', color: '#111827' },
  subtitle: { fontSize: 12, color: '#6b7280', marginTop: 3 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#eef0f3',
  },
  name: { fontSize: 14.5, fontWeight: '700', color: '#111827' },
  uid: { fontSize: 11.5, color: '#9ca3af', marginTop: 2 },
  actBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#eff6ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 34,
  },
  emptyText: { fontSize: 13.5, color: '#6b7280', fontWeight: '600' },
});
