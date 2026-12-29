import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBalancePrivacy } from '../../lib/balance-privacy';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, FadeIn, Press, TopBar } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const protections: { icon: IconName; title: string; desc: string }[] = [
  {
    icon: 'shield-checkmark-outline',
    title: '支付环境安全检测',
    desc: '充值前自动检查连接是否加密，并提示只在官方收银台付款',
  },
  {
    icon: 'lock-closed-outline',
    title: '敏感信息保护',
    desc: '平台不会索要支付密码或短信验证码，余额与流水仅本人可见',
  },
  {
    icon: 'document-text-outline',
    title: '协议与隐私确认',
    desc: '充值前需确认《用户协议》和《隐私政策》，云端下发新协议会弹窗提示',
  },
];

export function SecurityScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { hideByDefault, setHideByDefault } = useBalancePrivacy();
  const { user } = useAuth();
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="安全中心" subtitle="余额隐私与支付保护" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <Text style={[styles.groupTitle, { color: t.muted }]}>余额隐私</Text>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
                <Ionicons name="eye-off-outline" size={17} color={t.body} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: t.text }]}>默认隐藏现金余额</Text>
                <Text style={[styles.rowDesc, { color: t.faint }]}>
                  开启后，我的、钱包和充值页的现金余额会先闭眼隐藏，需要点眼睛才显示
                </Text>
              </View>
              <Switch
                value={hideByDefault}
                onValueChange={setHideByDefault}
                trackColor={{ false: '#cbd5e1', true: t.accent }}
                thumbColor="#ffffff"
              />
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={30}>
          <Text style={[styles.groupTitle, { color: t.muted }]}>支付密码</Text>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <Press onPress={() => navigation.navigate('PayPassword')}>
              <View style={styles.row}>
                <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
                  <Ionicons name="keypad-outline" size={17} color={t.body} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: t.text }]}>支付密码</Text>
                  <Text style={[styles.rowDesc, { color: t.faint }]}>
                    {user?.has_pay_password
                      ? '已设置 · 每次支付前需输入 6 位支付密码'
                      : '未设置 · 可设置 6 位数字支付密码，支付前多一道验证'}
                  </Text>
                </View>
                <Text style={[styles.payState, { color: user?.has_pay_password ? t.accent : t.faint }]}>
                  {user?.has_pay_password ? '修改' : '去设置'}
                </Text>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </View>
            </Press>
          </View>
        </FadeIn>

        <FadeIn delay={50}>
          <Text style={[styles.groupTitle, { color: t.muted }]}>支付保护</Text>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            {protections.map((item, index) => (
              <View key={item.title}>
                <View style={styles.row}>
                  <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
                    <Ionicons name={item.icon} size={17} color={t.body} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: t.text }]}>{item.title}</Text>
                    <Text style={[styles.rowDesc, { color: t.faint }]}>{item.desc}</Text>
                  </View>
                </View>
                {index < protections.length - 1 ? (
                  <View style={[styles.divider, { backgroundColor: t.line }]} />
                ) : null}
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={90}>
          <Text style={[styles.groupTitle, { color: t.muted }]}>协议与条款</Text>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            <Press onPress={() => navigation.navigate('Legal', { doc: 'terms' })}>
              <View style={styles.row}>
                <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
                  <Ionicons name="document-text-outline" size={17} color={t.body} />
                </View>
                <Text style={[styles.rowTitle, { flex: 1, color: t.text }]}>用户协议</Text>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </View>
            </Press>
            <View style={[styles.divider, { backgroundColor: t.line }]} />
            <Press onPress={() => navigation.navigate('Legal', { doc: 'privacy' })}>
              <View style={styles.row}>
                <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
                  <Ionicons name="shield-checkmark-outline" size={17} color={t.body} />
                </View>
                <Text style={[styles.rowTitle, { flex: 1, color: t.text }]}>隐私政策</Text>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </View>
            </Press>
          </View>
        </FadeIn>

        <Text style={[styles.footnote, { color: t.faint }]}>
          管好余额和密码是账号安全的第一步；发现异常请及时修改密码并联系客服。
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  groupTitle: { fontSize: 11.5, color: colors.muted, marginBottom: 8, marginTop: 4, paddingLeft: 2 },
  card: { paddingHorizontal: 14, marginBottom: 16 },
  listCard: { paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 13.5, fontWeight: '700' },
  payState: { fontSize: 11.5, fontWeight: '700' },
  rowDesc: { fontSize: 10.5, lineHeight: 15, marginTop: 3 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 46 },
  footnote: { fontSize: 10.5, lineHeight: 16, textAlign: 'center', marginHorizontal: 16, marginTop: 4 },
});
