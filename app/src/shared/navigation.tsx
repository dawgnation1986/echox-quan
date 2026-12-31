import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Goods, NoticeItem } from './lib/api';
import { AddressEditScreen } from './screens/account/AddressEditScreen';
import { AddressesScreen } from './screens/account/AddressesScreen';
import { ChatScreen } from '../forum/screens/ChatScreen';
import { CheckoutScreen } from '../source/screens/trade/CheckoutScreen';
import { CoinScreen } from './screens/wallet/CoinScreen';
import { ConversationsScreen } from '../forum/screens/ConversationsScreen';
import { CouponScreen } from '../source/screens/trade/CouponScreen';
import { CustomerServiceScreen } from './screens/support/CustomerServiceScreen';
import { ServiceSessionsScreen } from './screens/support/ServiceSessionsScreen';
import { DebugScreen } from './screens/system/DebugScreen';
import { DMScreen } from '../forum/screens/DMScreen';
import { GiftPickerScreen } from '../forum/screens/GiftPickerScreen';
import { GiftScreen } from '../forum/screens/GiftScreen';
import { DownloadsScreen } from '../source/screens/market/DownloadsScreen';
import { ToolsScreen } from '../tools/screens/ToolsScreen';
import { AgentScreen } from '../agent/screens/AgentScreen';
import { AgentSettingsScreen } from '../agent/screens/AgentSettingsScreen';
import { AgentSkillsScreen } from '../agent/screens/AgentSkillsScreen';
import { AgentFileScreen } from '../agent/screens/AgentFileScreen';
import { RunningSpinner } from '../agent/components/running-spinner';
import { useAgentRunning } from '../agent/running';
import { AgentDiffScreen } from '../agent/screens/AgentDiffScreen';
import { DownloadSettingsScreen } from './screens/system/DownloadSettingsScreen';
import { SshScreen } from '../tools/ssh/SshScreen';
import { SshTerminalScreen } from '../tools/ssh/SshTerminalScreen';
import { LocalTerminalScreen } from '../tools/ssh/LocalTerminalScreen';
import { EditProfileScreen } from './screens/account/EditProfileScreen';
import { FavoritesScreen } from '../source/screens/market/FavoritesScreen';
import { FeedbackScreen } from './screens/support/FeedbackScreen';
import { FollowsScreen } from '../forum/screens/FollowsScreen';
import { HomeScreen } from '../source/screens/market/HomeScreen';
import { LegalScreen } from './screens/system/LegalScreen';
import { LoginScreen, RegisterScreen } from './screens/account/AuthScreens';
import { MySourcesScreen } from '../source/screens/publish/MySourcesScreen';
import { ActivityDetailScreen } from '../forum/screens/ActivityDetailScreen';
import { ActivityRecordsScreen } from '../forum/screens/ActivityRecordsScreen';
import { InviteScreen } from './screens/account/InviteScreen';
import { ExpressScreen } from './screens/tools/ExpressScreen';
import { ActivityScreen } from '../forum/screens/ActivityScreen';
import { AdminPanelScreen } from './screens/account/AdminPanelScreen';
import { NoticeDetailScreen } from './screens/notices/NoticeDetailScreen';
import { NotificationsScreen } from './screens/notices/NotificationsScreen';
import { OrderDetailScreen } from '../source/screens/trade/OrderDetailScreen';
import { OrdersScreen } from '../source/screens/trade/OrdersScreen';
import { ProfileScreen } from './screens/account/ProfileScreen';
import { PurchasesScreen } from '../source/screens/trade/PurchasesScreen';
import { PublishScreen } from '../source/screens/publish/PublishScreen';
import { RankScreen } from '../forum/screens/RankScreen';
import { RechargeScreen } from './screens/wallet/RechargeScreen';
import { PayCheckoutScreen } from './screens/wallet/PayCheckoutScreen';
import { PluginStoreScreen } from '../plugins/screens/PluginStoreScreen';
import { PluginDetailScreen } from '../plugins/screens/PluginDetailScreen';
import { PluginRunScreen } from '../plugins/screens/PluginRunScreen';
import { SecurityScreen } from './screens/account/SecurityScreen';
import { StorageScreen } from './screens/account/StorageScreen';
import { StorageAppDataScreen } from './screens/account/StorageAppDataScreen';
import { QrScanScreen } from './screens/QrScanScreen';
import { GroupListScreen } from '../forum/screens/groups/GroupListScreen';
import { CreateGroupScreen } from '../forum/screens/groups/CreateGroupScreen';
import { GroupChatScreen } from '../forum/screens/groups/GroupChatScreen';
import { GroupInfoScreen } from '../forum/screens/groups/GroupInfoScreen';
import { GroupJoinScreen } from '../forum/screens/groups/GroupJoinScreen';
import { MessagesScreen } from '../forum/screens/MessagesScreen';
import { AddFriendScreen } from '../forum/screens/groups/AddFriendScreen';
import { GroupEditScreen } from '../forum/screens/groups/GroupEditScreen';
import { GroupNoticeScreen } from '../forum/screens/groups/GroupNoticeScreen';
import { GroupMembersScreen } from '../forum/screens/groups/GroupMembersScreen';
import { GroupAddMembersScreen } from '../forum/screens/groups/GroupAddMembersScreen';
import { PayPasswordScreen } from './screens/account/PayPasswordScreen';
import { SettingsScreen } from './screens/account/SettingsScreen';
import { ShopScreen } from '../source/screens/trade/ShopScreen';
import { SourceDetailScreen } from '../source/screens/market/SourceDetailScreen';
import { UserProfileScreen } from '../forum/screens/UserProfileScreen';
import { ForumComposeScreen } from '../forum/screens/ForumComposeScreen';
import { ForumMyTopicsScreen } from '../forum/screens/ForumMyTopicsScreen';
import { ForumDynamicsScreen } from '../forum/screens/ForumDynamicsScreen';
import { ForumNodeScreen } from '../forum/screens/ForumNodeScreen';
import { ForumSearchScreen } from '../forum/screens/ForumSearchScreen';
import { ForumTopicScreen } from '../forum/screens/ForumTopicScreen';
import { VipScreen } from './screens/account/VipScreen';
import { LevelScreen } from './screens/account/LevelScreen';
import { WebsitesScreen } from './screens/account/WebsitesScreen';
import { colors, shadow } from './theme/theme';
import { useTheme } from './theme/theme-mode';
import { useHomeMode } from './lib/home-mode';
import { Press } from './components/ui';
import { withFeature } from './components/FeatureGate';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  SourceDetail: { id: number };
  Login: undefined;
  Register: undefined;
  MySources: undefined;
  Favorites: undefined;
  Downloads: undefined;
  Websites: undefined;
  Shop: undefined;
  Checkout: { goods: Goods };
  Orders: undefined;
  OrderDetail: { id: number };
  CustomerService: { orderId?: number; sessionId?: number } | undefined;
  ServiceSessions: undefined;
  Coin: undefined;
  Recharge: undefined;
  PayCheckout: { url: string; orderNo?: string; subject?: string };
  PluginStore: undefined;
  PluginDetail: { key: string };
  PluginRun: { key: string };
  Coupons: undefined;
  Addresses: undefined;
  AddressEdit: { id?: number } | undefined;
  Rank: undefined;
  Feedback: undefined;
  Chat: undefined;
  Conversations: undefined;
  DM: { id: number; nickname?: string };
  Gift: { id: number };
  GiftPicker: { toId: number; toName: string };
  Follows: { id?: number; type?: 'following' | 'fans' | 'friends'; scene?: 'source' | 'forum' } | undefined;
  Purchases: undefined;
  Settings: undefined;
  Security: undefined;
  Storage: undefined;
  StorageAppData: undefined;
  PayPassword: undefined;
  Notifications: undefined;
  NoticeDetail: { id: number; item?: NoticeItem };
  AdminPanel: undefined;
  Activities: undefined;
  ActivityDetail: { id: number };
  ActivityRecords: undefined;
  Invite: undefined;
  Express: { no?: string; company?: string; phone?: string; from?: string; to?: string } | undefined;
  EditProfile: undefined;
  UserProfile: { id: number; scene?: 'source' | 'forum' };
  Vip: undefined;
  Level: undefined;
  Legal: { doc?: 'about' | 'terms' | 'privacy' } | undefined;
  Debug: undefined;
  ForumTopic: { id: number };
  ForumNode: { id: number; name?: string; description?: string; color?: string };
  ForumCompose: { nodeId?: number; id?: number } | undefined;
  ForumSearch: undefined;
  ForumMyTopics: { tab?: 'posts' | 'favorites' | 'replies' | 'following' | 'fans' } | undefined;
  ForumDynamics: undefined;
  DownloadSettings: undefined;
  QrScan: undefined;
  ChatGroups: undefined;
  CreateGroup: undefined;
  GroupChat: { id: number };
  GroupInfo: { id: number };
  GroupJoin: { id?: number; code?: string };
  AddFriend: undefined;
  GroupEdit: { id: number; field: 'name' | 'notice' | 'nickname' | 'mute'; uid?: number; title: string; value?: string; hint?: string; multiline?: boolean };
  GroupNotice: { id: number };
  GroupMembers: { id: number };
  GroupAddMembers: { id: number };
  AgentSettings: undefined;
  AgentSkills: undefined;
  AgentFile: { path: string };
  AgentDiff: { path: string; action: string; diff: string };
  Ssh: undefined;
  SshTerminal: { hostId: string };
  LocalTerminal: undefined;
};

export type TabParamList = {
  Home: undefined;
  Tools: undefined;
  Publish: undefined;
  Agent: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const tabMeta: Record<keyof TabParamList, { label: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap }> = {
  Home: { label: '主页', icon: 'home-outline', active: 'home' },
  Tools: { label: '工具', icon: 'construct-outline', active: 'construct' },
  Publish: { label: '发布', icon: 'add', active: 'add' },
  Agent: { label: 'Agent', icon: 'sparkles-outline', active: 'sparkles' },
  Profile: { label: '我的', icon: 'person-outline', active: 'person' },
};

function TabIcon({
  name,
  color,
  focused,
}: {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  focused: boolean;
}) {
  const scale = useRef(new Animated.Value(focused ? 1.08 : 1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? 1.12 : 1,
      friction: 5.5,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [focused, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={name} size={21} color={color} />
    </Animated.View>
  );
}

function TabBar({ state, navigation }: BottomTabBarProps) {
  // 所有 hooks 必须在任何 return 之前无条件调用：进入 Agent 页隐藏底栏时只是返回 null，
  // 组件仍处于挂载状态；若把 useHomeMode 放在 return 后面，切到 Agent 时 hook 数量变化会直接闪退。
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const agentRunning = useAgentRunning();
  const homeMode = useHomeMode();
  // Agent 页面作为独立页面展示，进入后隐藏底栏
  if (state.routes[state.index]?.name === 'Agent') return null;
  // 社区（论坛）模式使用论坛自己的胶囊底栏，隐藏外层底栏
  if (homeMode === 'community') return null;
  // 主页 | 工具 | 发布(+) | Agent | 我的 —— 以发布按钮为对称；Web 端 Agent 位置留空不显示
  const order: (keyof TabParamList)[] = ['Home', 'Tools', 'Publish', 'Agent', 'Profile'];

  const go = (name: keyof TabParamList, routeIndex: number, focused: boolean) => {
    const event = navigation.emit({ type: 'tabPress', target: state.routes[routeIndex]?.key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) {
      navigation.navigate(name);
    }
  };

  return (
    <View style={styles.tabBarWrap} pointerEvents="box-none">
      <View
        style={[
          styles.tabBar,
          {
            paddingBottom: Math.max(insets.bottom, 8),
            backgroundColor: t.mode === 'soft' ? t.card : colors.white,
            borderTopWidth: t.mode === 'soft' ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: t.line,
          },
          t.mode === 'soft' ? t.tabShadow : null,
        ]}
      >
        {order.map((name) => {
          const routeIndex = state.routes.findIndex((route) => route.name === name);
          const focused = state.index === routeIndex;
          const meta = tabMeta[name];

          if (name === 'Publish') {
            return (
              <View key={name} style={styles.publishSlot}>
                <Text style={[styles.publishSlotLabel, { color: t.faint }]}>{meta.label}</Text>
              </View>
            );
          }

          return (
            <Press key={name} onPress={() => go(name, routeIndex, focused)} style={styles.tabItem}>
              <View style={styles.tabIconWrap}>
                <TabIcon name={focused ? meta.active : meta.icon} color={focused ? t.text : t.faint} focused={focused} />
                {name === 'Agent' && agentRunning ? (
                  <View style={styles.tabRunningBadge}>
                    <RunningSpinner size={9} color={t.accent} />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.tabLabel, { color: focused ? t.text : t.faint }, focused && styles.tabLabelActive]}>
                {meta.label}
              </Text>            </Press>
          );
        })}
      </View>

      <View style={styles.publishFloat} pointerEvents="box-none">
        <Press
          onPress={() => {
            const routeIndex = state.routes.findIndex((route) => route.name === 'Publish');
            go('Publish', routeIndex, state.index === routeIndex);
          }}
        >
          <View
            style={[
              styles.publishBtn,
              {
                backgroundColor: t.accent,
                borderColor: t.mode === 'soft' ? t.card : colors.white,
              },
              t.mode === 'soft' ? t.floatShadow : shadow.float,
            ]}
          >
            <Ionicons name="add" size={28} color={colors.white} />
          </View>
        </Press>
      </View>
    </View>
  );
}

function Tabs() {
  const { t } = useTheme();
  return (
    <Tab.Navigator
      backBehavior="history"
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Tools" component={withFeature('tools.menu', ToolsScreen)} />
      <Tab.Screen name="Publish" component={withFeature('source.publish', PublishScreen)} />
      <Tab.Screen name="Agent" component={withFeature('tools.agent', AgentScreen)} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { t } = useTheme();
  return (
    <NavigationContainer
      theme={{
        ...DefaultTheme,
        colors: { ...DefaultTheme.colors, background: t.bg, primary: t.accent },
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: t.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Tabs" component={Tabs} />
        <Stack.Screen name="SourceDetail" component={withFeature('source.detail', SourceDetailScreen)} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="Register" component={withFeature('auth.register', RegisterScreen)} />
        <Stack.Screen name="MySources" component={withFeature('source.my', MySourcesScreen)} />
        <Stack.Screen name="Favorites" component={withFeature('source.favorite', FavoritesScreen)} />
        <Stack.Screen name="Downloads" component={withFeature('tools.download', DownloadsScreen)} />
        <Stack.Screen name="Websites" component={withFeature('home.websites', WebsitesScreen)} />
        <Stack.Screen name="Shop" component={withFeature('shop.goods', ShopScreen)} />
        <Stack.Screen name="Checkout" component={withFeature('shop.goods', CheckoutScreen)} />
        <Stack.Screen name="Orders" component={withFeature('shop.orders', OrdersScreen)} />
        <Stack.Screen name="OrderDetail" component={withFeature('shop.orders', OrderDetailScreen)} />
        <Stack.Screen name="CustomerService" component={withFeature('support.service', CustomerServiceScreen)} />
        <Stack.Screen name="ServiceSessions" component={withFeature('support.service_sessions', ServiceSessionsScreen)} />
        <Stack.Screen name="Coin" component={withFeature('wallet.coin', CoinScreen)} />
        <Stack.Screen name="Coupons" component={withFeature('shop.coupons', CouponScreen)} />
        <Stack.Screen name="Recharge" component={withFeature('wallet.recharge', RechargeScreen)} />
        <Stack.Screen name="PayCheckout" component={withFeature('wallet.recharge', PayCheckoutScreen)} />
        <Stack.Screen name="PluginStore" component={withFeature('tools.plugins', PluginStoreScreen)} />
        <Stack.Screen name="PluginDetail" component={withFeature('tools.plugins', PluginDetailScreen)} />
        <Stack.Screen name="PluginRun" component={withFeature('tools.plugins', PluginRunScreen)} />
        <Stack.Screen name="Addresses" component={AddressesScreen} />
        <Stack.Screen name="AddressEdit" component={AddressEditScreen} />
        <Stack.Screen name="Rank" component={withFeature('home.rank', RankScreen)} />
        <Stack.Screen name="Feedback" component={withFeature('support.feedback', FeedbackScreen)} />
        <Stack.Screen name="Chat" component={withFeature('home.chat', ChatScreen)} />
        <Stack.Screen name="Conversations" component={withFeature('msg.dm', MessagesScreen)} />
        <Stack.Screen
          name="DM"
          component={withFeature('msg.dm', DMScreen)}
          options={({ route }) => ({ title: route.params.nickname || '私信' })}
        />
        <Stack.Screen name="Gift" component={withFeature('msg.gift', GiftScreen)} />
        <Stack.Screen name="GiftPicker" component={withFeature('msg.gift', GiftPickerScreen)} />
        <Stack.Screen name="Follows" component={FollowsScreen} />
        <Stack.Screen name="Purchases" component={withFeature('shop.orders', PurchasesScreen)} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Security" component={withFeature('user.security', SecurityScreen)} />
        <Stack.Screen name="Storage" component={StorageScreen} />
        <Stack.Screen name="StorageAppData" component={StorageAppDataScreen} />
        <Stack.Screen name="PayPassword" component={withFeature('user.security', PayPasswordScreen)} />
        <Stack.Screen name="Notifications" component={withFeature('msg.notifications', NotificationsScreen)} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="NoticeDetail" component={withFeature('msg.notifications', NoticeDetailScreen)} />
        <Stack.Screen name="AdminPanel" component={withFeature('admin.panel', AdminPanelScreen)} />
        <Stack.Screen name="Activities" component={withFeature('home.activities', ActivityScreen)} />
        <Stack.Screen name="ActivityDetail" component={withFeature('home.activities', ActivityDetailScreen)} />
        <Stack.Screen name="ActivityRecords" component={withFeature('home.activities', ActivityRecordsScreen)} />
        <Stack.Screen name="Invite" component={withFeature('user.invite', InviteScreen)} />
        <Stack.Screen name="Express" component={withFeature('tools.express', ExpressScreen)} />
        <Stack.Screen name="EditProfile" component={withFeature('user.edit_profile', EditProfileScreen)} />
        <Stack.Screen name="UserProfile" component={UserProfileScreen} />
        <Stack.Screen name="Vip" component={withFeature('user.vip', VipScreen)} />
        <Stack.Screen name="Level" component={withFeature('user.level', LevelScreen)} />
        <Stack.Screen name="Legal" component={LegalScreen} />
        <Stack.Screen name="Debug" component={DebugScreen} />
        <Stack.Screen name="ForumTopic" component={ForumTopicScreen} />
        <Stack.Screen name="ForumNode" component={ForumNodeScreen} />
        <Stack.Screen name="ForumCompose" component={withFeature('forum.compose', ForumComposeScreen)} />
        <Stack.Screen name="ForumSearch" component={withFeature('forum.search', ForumSearchScreen)} />
        <Stack.Screen name="ForumMyTopics" component={withFeature('forum.my', ForumMyTopicsScreen)} />
        <Stack.Screen name="ForumDynamics" component={withFeature('forum.dynamics', ForumDynamicsScreen)} />
        <Stack.Screen name="DownloadSettings" component={withFeature('tools.download', DownloadSettingsScreen)} />
        <Stack.Screen name="QrScan" component={QrScanScreen} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="ChatGroups" component={GroupListScreen} />
        <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
        <Stack.Screen name="GroupChat" component={GroupChatScreen} />
        <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />
        <Stack.Screen name="GroupJoin" component={GroupJoinScreen} />
        <Stack.Screen name="AddFriend" component={AddFriendScreen} />
        <Stack.Screen name="GroupEdit" component={GroupEditScreen} />
        <Stack.Screen name="GroupNotice" component={GroupNoticeScreen} />
        <Stack.Screen name="GroupMembers" component={GroupMembersScreen} />
        <Stack.Screen name="GroupAddMembers" component={GroupAddMembersScreen} />
        <Stack.Screen name="AgentSettings" component={withFeature('tools.agent', AgentSettingsScreen)} />
        <Stack.Screen name="AgentSkills" component={withFeature('tools.agent_skills', AgentSkillsScreen)} />
        <Stack.Screen name="AgentFile" component={withFeature('tools.agent', AgentFileScreen)} />
        <Stack.Screen name="AgentDiff" component={withFeature('tools.agent', AgentDiffScreen)} />
        <Stack.Screen name="Ssh" component={withFeature('tools.ssh', SshScreen)} />
        <Stack.Screen name="SshTerminal" component={withFeature('tools.ssh', SshTerminalScreen)} />
        <Stack.Screen name="LocalTerminal" component={withFeature('tools.terminal', LocalTerminalScreen)} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingBottom: 4 },
  tabIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  tabRunningBadge: { position: 'absolute', top: -3, right: -11 },
  tabLabel: { fontSize: 10.5, fontWeight: '500', color: colors.faint },
  tabLabelActive: { fontWeight: '600' },
  publishSlot: { width: 72, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 4 },
  publishSlotLabel: { fontSize: 10.5, fontWeight: '500', color: colors.faint },
  publishFloat: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -22,
    alignItems: 'center',
  },
  publishBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.white,
  },
});
