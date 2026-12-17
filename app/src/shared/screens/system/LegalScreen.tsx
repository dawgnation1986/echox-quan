import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootStackParamList } from '../../navigation';
import { colors, font, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Press } from '../../components/ui';
import { currentVersionName } from '../../lib/update';

type Doc = 'about' | 'terms' | 'privacy';

const tabs: { key: Doc; label: string }[] = [
  { key: 'about', label: '关于' },
  { key: 'terms', label: '用户协议' },
  { key: 'privacy', label: '隐私政策' },
];

const aboutLines = [
  'Echox 源码社区是一个面向开发者的源码分享与交流社区，提供源码发布、收藏、打赏、讨论与下载服务。',
  '我们希望每一份作品都能被认真对待：发布者可以设定回生点价格，购买后才能下载完整源码；免费作品所有人可直接下载。',
  '社区鼓励原创与分享，禁止发布侵权、破解、外挂、恶意程序等违规内容，发现后可随时反馈，我们会在核实后处理。',
];

const termsSections: { title: string; body: string[] }[] = [
  {
    title: '一、账号与使用',
    body: [
      '你需要注册账号才能发布、购买、收藏与评论。请妥善保管账号密码，因个人保管不当造成的损失由账号持有人承担。',
      '禁止使用他人身份注册、批量注册账号、出借或买卖账号，一经发现我们有权限制功能或封禁。',
    ],
  },
  {
    title: '二、内容规范',
    body: [
      '你发布的内容必须拥有合法权利或授权，不得包含侵犯著作权、商标权、专利权的内容。',
      '禁止发布破解、外挂、木马、钓鱼、赌博、色情及其他违反法律法规的内容；违规内容会被下架并视情节封禁账号。',
    ],
  },
  {
    title: '三、回生点与购买',
    body: [
      '回生点是站内虚拟积分，可通过签到、打赏、活动等方式获得，仅用于站内消费，不可提现、不可转让。',
      '付费源码购买成功后即完成交付，除源码本身无法下载等平台原因外不支持退款；购买记录可在「我的 - 我的购买」查看。',
    ],
  },
  {
    title: '四、免责声明',
    body: [
      '社区仅提供内容存储与分享服务，不对用户发布内容的准确性、完整性作保证；下载后的使用风险由下载者自行承担。',
      '因不可抗力、网络故障、第三方服务异常导致的服务中断，我们会尽力恢复，但不承担由此产生的间接损失。',
    ],
  },
];

const privacySections: { title: string; body: string[] }[] = [
  {
    title: '一、我们收集的信息',
    body: [
      '注册与登录：账号、昵称、密码（加密存储）、头像。',
      '使用过程：你发布的源码、评论、收藏、点赞、打赏、购买记录，以及设备型号、系统版本、应用版本等基础信息，用于排查问题与改进体验。',
    ],
  },
  {
    title: '二、信息的使用',
    body: [
      '用于提供核心功能（登录、发布、购买、消息通知）与安全保障（风控、防刷、异常登录提醒）。',
      '我们不会向第三方出售你的个人信息；仅在法律法规要求或你明确授权的情况下才会对外提供。',
    ],
  },
  {
    title: '三、你的权利',
    body: [
      '你可以随时修改昵称、头像与个人简介，也可以在设置中退出登录。',
      '如需注销账号或删除数据，可通过意见反馈联系我们，核实身份后会在合理期限内处理。',
    ],
  },
  {
    title: '四、数据存储',
    body: [
      '你的数据存储在我们的服务器上，我们采取访问控制、加密传输等措施保护数据安全。',
      '头像等图片会在你的设备本地保留缓存，以便下次打开时更快显示；清除应用缓存或卸载应用即可删除本地缓存。',
    ],
  },
];

export function LegalScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'Legal'>) {
  const insets = useSafeAreaInsets();
  const { t, mode } = useTheme();
  const [doc, setDoc] = useState<Doc>(route.params?.doc ?? 'about');
  const soft = mode === 'soft';
  const cardChrome = soft ? null : { borderWidth: StyleSheet.hairlineWidth, borderColor: t.line };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + 6, borderBottomColor: t.line }]}>
        <Press onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Press>
        <Text style={[styles.headerTitle, { color: t.text }]}>关于与协议</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.tabs}>
        {tabs.map((item) => {
          const active = item.key === doc;
          return (
            <Press key={item.key} onPress={() => setDoc(item.key)} style={{ flex: 1 }} hitSlop={4}>
              <View
                style={[
                  styles.tab,
                  {
                    backgroundColor: active ? t.accent : t.card,
                    borderColor: active ? t.accent : t.line,
                    borderRadius: t.radius.chip,
                  },
                ]}
              >
                <Text style={[styles.tabText, { color: active ? colors.white : t.muted }]}>{item.label}</Text>
              </View>
            </Press>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
        {doc === 'about' ? (
          <View style={[styles.card, { backgroundColor: t.card, borderRadius: t.radius.card }, cardChrome, soft ? t.cardShadow : null]}>
            <View style={[styles.logo, { backgroundColor: t.accentSoft, borderRadius: 20 }]}>
              <Ionicons name="cube-outline" size={26} color={t.accent} />
            </View>
            <Text style={[styles.appName, { color: t.text }]}>Echox 源码社区</Text>
            <Text style={[styles.version, { color: t.faint }]}>版本 {currentVersionName()}</Text>
            {aboutLines.map((line) => (
              <Text key={line} style={[styles.body, { color: t.muted }]}>
                {line}
              </Text>
            ))}
            <View style={[styles.metaBox, { backgroundColor: t.accentSoft, borderRadius: t.radius.control }]}>
              <Text style={[styles.metaLine, { color: t.accent }]}>客户端 Expo + React Native</Text>
              <Text style={[styles.metaLine, { color: t.accent }]}>服务端 PHP 8.2 + MySQL 5.7</Text>
            </View>
          </View>
        ) : null}

        {(doc === 'terms' ? termsSections : doc === 'privacy' ? privacySections : []).map((section) => (
          <View
            key={section.title}
            style={[styles.card, { backgroundColor: t.card, borderRadius: t.radius.card }, cardChrome, soft ? t.cardShadow : null]}
          >
            <Text style={[styles.sectionTitle, { color: t.text }]}>{section.title}</Text>
            {section.body.map((line) => (
              <Text key={line} style={[styles.body, { color: t.muted }]}>
                {line}
              </Text>
            ))}
          </View>
        ))}

        <Text style={[styles.footer, { color: t.faint }]}>
          本协议自你开始使用 Echox 起生效。若有疑问，可通过「意见反馈」联系我们。
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: font.h2.fontSize, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  tab: { paddingVertical: 9, alignItems: 'center', borderWidth: 1 },
  tabText: { fontSize: font.small.fontSize, fontWeight: '600' },
  card: { padding: 18, marginBottom: 14 },
  logo: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  appName: { fontSize: 19, fontWeight: '700' },
  version: { fontSize: font.tiny.fontSize, marginTop: 4, marginBottom: 14 },
  sectionTitle: { fontSize: font.body.fontSize, fontWeight: '700', marginBottom: 8 },
  body: { fontSize: font.small.fontSize, lineHeight: 22, marginBottom: 10 },
  metaBox: { padding: 12, marginTop: 4, gap: 4 },
  metaLine: { fontSize: font.tiny.fontSize },
  footer: { fontSize: font.tiny.fontSize, lineHeight: 19, textAlign: 'center', marginTop: 4 },
});
