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
import { SecurityScreen } from './screens/account/SecurityScreen';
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
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  // Agent 页面作为独立页面展示，进入后隐藏底栏
  if (state.routes[state.index]?.name === 'Agent') return null;
  const homeMode = useHomeMode();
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
              <TabIcon name={focused ? meta.active : meta.icon} color={focused ? t.text : t.faint} focused={focused} />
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
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Tools" component={ToolsScreen} />
      <Tab.Screen name="Publish" component={PublishScreen} />
      <Tab.Screen name="Agent" component={AgentScreen} />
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
        <Stack.Screen name="SourceDetail" component={SourceDetailScreen} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="MySources" component={MySourcesScreen} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} />
        <Stack.Screen name="Downloads" component={DownloadsScreen} />
        <Stack.Screen name="Websites" component={WebsitesScreen} />
        <Stack.Screen name="Shop" component={ShopScreen} />
        <Stack.Screen name="Checkout" component={CheckoutScreen} />
        <Stack.Screen name="Orders" component={OrdersScreen} />
        <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
        <Stack.Screen name="CustomerService" component={CustomerServiceScreen} />
        <Stack.Screen name="ServiceSessions" component={ServiceSessionsScreen} />
        <Stack.Screen name="Coin" component={CoinScreen} />
        <Stack.Screen name="Coupons" component={CouponScreen} />
        <Stack.Screen name="Recharge" component={RechargeScreen} />
        <Stack.Screen name="Addresses" component={AddressesScreen} />
        <Stack.Screen name="AddressEdit" component={AddressEditScreen} />
        <Stack.Screen name="Rank" component={RankScreen} />
        <Stack.Screen name="Feedback" component={FeedbackScreen} />
        <Stack.Screen name="Chat" component={ChatScreen} />
        <Stack.Screen name="Conversations" component={ConversationsScreen} />
        <Stack.Screen
          name="DM"
          component={DMScreen}
          options={({ route }) => ({ title: route.params.nickname || '私信' })}
        />
        <Stack.Screen name="Gift" component={GiftScreen} />
        <Stack.Screen name="GiftPicker" component={GiftPickerScreen} />
        <Stack.Screen name="Follows" component={FollowsScreen} />
        <Stack.Screen name="Purchases" component={PurchasesScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Security" component={SecurityScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="NoticeDetail" component={NoticeDetailScreen} />
        <Stack.Screen name="AdminPanel" component={AdminPanelScreen} />
        <Stack.Screen name="Activities" component={ActivityScreen} />
        <Stack.Screen name="ActivityDetail" component={ActivityDetailScreen} />
        <Stack.Screen name="ActivityRecords" component={ActivityRecordsScreen} />
        <Stack.Screen name="Invite" component={InviteScreen} />
        <Stack.Screen name="Express" component={ExpressScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="UserProfile" component={UserProfileScreen} />
        <Stack.Screen name="Vip" component={VipScreen} />
        <Stack.Screen name="Level" component={LevelScreen} />
        <Stack.Screen name="Legal" component={LegalScreen} />
        <Stack.Screen name="Debug" component={DebugScreen} />
        <Stack.Screen name="ForumTopic" component={ForumTopicScreen} />
        <Stack.Screen name="ForumNode" component={ForumNodeScreen} />
        <Stack.Screen name="ForumCompose" component={ForumComposeScreen} />
        <Stack.Screen name="ForumSearch" component={ForumSearchScreen} />
        <Stack.Screen name="ForumMyTopics" component={ForumMyTopicsScreen} />
        <Stack.Screen name="ForumDynamics" component={ForumDynamicsScreen} />
        <Stack.Screen name="DownloadSettings" component={DownloadSettingsScreen} />
        <Stack.Screen name="AgentSettings" component={AgentSettingsScreen} />
        <Stack.Screen name="AgentSkills" component={AgentSkillsScreen} />
        <Stack.Screen name="AgentFile" component={AgentFileScreen} />
        <Stack.Screen name="AgentDiff" component={AgentDiffScreen} />
        <Stack.Screen name="Ssh" component={SshScreen} />
        <Stack.Screen name="SshTerminal" component={SshTerminalScreen} />
        <Stack.Screen name="LocalTerminal" component={LocalTerminalScreen} />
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
