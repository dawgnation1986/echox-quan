import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Goods, NoticeItem } from './api';
import { AddressEditScreen } from './screens/AddressEditScreen';
import { AddressesScreen } from './screens/AddressesScreen';
import { ChatScreen } from './screens/ChatScreen';
import { CheckoutScreen } from './screens/CheckoutScreen';
import { CoinScreen } from './screens/CoinScreen';
import { ConversationsScreen } from './screens/ConversationsScreen';
import { CouponScreen } from './screens/CouponScreen';
import { CustomerServiceScreen } from './screens/CustomerServiceScreen';
import { ServiceSessionsScreen } from './screens/ServiceSessionsScreen';
import { DebugScreen } from './screens/DebugScreen';
import { DMScreen } from './screens/DMScreen';
import { DownloadsScreen } from './screens/DownloadsScreen';
import { EditProfileScreen } from './screens/EditProfileScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { FeedbackScreen } from './screens/FeedbackScreen';
import { FollowsScreen } from './screens/FollowsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LegalScreen } from './screens/LegalScreen';
import { LoginScreen, RegisterScreen } from './screens/AuthScreens';
import { MySourcesScreen } from './screens/MySourcesScreen';
import { ActivityDetailScreen } from './screens/ActivityDetailScreen';
import { ActivityRecordsScreen } from './screens/ActivityRecordsScreen';
import { InviteScreen } from './screens/InviteScreen';
import { ExpressScreen } from './screens/ExpressScreen';
import { ActivityScreen } from './screens/ActivityScreen';
import { AdminPanelScreen } from './screens/AdminPanelScreen';
import { NoticeDetailScreen } from './screens/NoticeDetailScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { OrderDetailScreen } from './screens/OrderDetailScreen';
import { OrdersScreen } from './screens/OrdersScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { PurchasesScreen } from './screens/PurchasesScreen';
import { PublishScreen } from './screens/PublishScreen';
import { RankScreen } from './screens/RankScreen';
import { RechargeScreen } from './screens/RechargeScreen';
import { SecurityScreen } from './screens/SecurityScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ShopScreen } from './screens/ShopScreen';
import { SourceDetailScreen } from './screens/SourceDetailScreen';
import { UserProfileScreen } from './screens/UserProfileScreen';
import { VipScreen } from './screens/VipScreen';
import { WebsitesScreen } from './screens/WebsitesScreen';
import { colors, shadow } from './theme';
import { useTheme } from './theme-mode';
import { Press } from './ui';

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
  Follows: { id?: number; type?: 'following' | 'fans' | 'friends' } | undefined;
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
  UserProfile: { id: number };
  Vip: undefined;
  Legal: { doc?: 'about' | 'terms' | 'privacy' } | undefined;
  Debug: undefined;
};

export type TabParamList = {
  Home: undefined;
  Publish: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const tabMeta: Record<keyof TabParamList, { label: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap }> = {
  Home: { label: '主页', icon: 'home-outline', active: 'home' },
  Publish: { label: '发布', icon: 'add', active: 'add' },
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
  const order: (keyof TabParamList)[] = ['Home', 'Publish', 'Profile'];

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
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Publish" component={PublishScreen} />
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
        <Stack.Screen name="Legal" component={LegalScreen} />
        <Stack.Screen name="Debug" component={DebugScreen} />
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
