import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatScreen } from './screens/ChatScreen';
import { EditProfileScreen } from './screens/EditProfileScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { FeedbackScreen } from './screens/FeedbackScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen, RegisterScreen } from './screens/AuthScreens';
import { MySourcesScreen } from './screens/MySourcesScreen';
import { NotesScreen } from './screens/NotesScreen';
import { OrdersScreen } from './screens/OrdersScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { PublishScreen } from './screens/PublishScreen';
import { RankScreen } from './screens/RankScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ShopScreen } from './screens/ShopScreen';
import { SourceDetailScreen } from './screens/SourceDetailScreen';
import { UserProfileScreen } from './screens/UserProfileScreen';
import { WebsitesScreen } from './screens/WebsitesScreen';
import { colors } from './theme';
import { Glass, Press } from './ui';

export type RootStackParamList = {
  Tabs: undefined;
  SourceDetail: { id: number };
  Login: undefined;
  Register: undefined;
  MySources: undefined;
  Favorites: undefined;
  Notes: undefined;
  Websites: undefined;
  Shop: undefined;
  Orders: undefined;
  Rank: undefined;
  Feedback: undefined;
  Chat: undefined;
  Settings: undefined;
  EditProfile: undefined;
  UserProfile: { id: number };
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

function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const order: (keyof TabParamList)[] = ['Home', 'Publish', 'Profile'];

  return (
    <View style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 10) }]} pointerEvents="box-none">
      <Glass style={styles.tabBar} intensity={40}>
        {order.map((name) => {
          const routeIndex = state.routes.findIndex((route) => route.name === name);
          const focused = state.index === routeIndex;
          const meta = tabMeta[name];
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: state.routes[routeIndex]?.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(name);
            }
          };

          if (name === 'Publish') {
            return (
              <Press key={name} onPress={onPress} style={styles.publishSlot}>
                <LinearGradient
                  colors={['#5a97ff', '#2563eb']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.publishBtn}
                >
                  <Ionicons name="add" size={30} color={colors.white} />
                </LinearGradient>
                <Text style={[styles.tabLabel, focused && styles.tabLabelActive, { marginTop: 2 }]}>{meta.label}</Text>
              </Press>
            );
          }

          return (
            <Press key={name} onPress={onPress} style={styles.tabItem}>
              <View style={[styles.tabIconWrap, focused && styles.tabIconActive]}>
                <Ionicons
                  name={focused ? meta.active : meta.icon}
                  size={21}
                  color={focused ? colors.blueDark : colors.faint}
                />
              </View>
              <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>{meta.label}</Text>
            </Press>
          );
        })}
      </Glass>
    </View>
  );
}

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: false,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Publish" component={PublishScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  return (
    <NavigationContainer
      theme={{
        ...DefaultTheme,
        colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.blueDark },
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Tabs" component={Tabs} />
        <Stack.Screen name="SourceDetail" component={SourceDetailScreen} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="MySources" component={MySourcesScreen} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} />
        <Stack.Screen name="Notes" component={NotesScreen} />
        <Stack.Screen name="Websites" component={WebsitesScreen} />
        <Stack.Screen name="Shop" component={ShopScreen} />
        <Stack.Screen name="Orders" component={OrdersScreen} />
        <Stack.Screen name="Rank" component={RankScreen} />
        <Stack.Screen name="Feedback" component={FeedbackScreen} />
        <Stack.Screen name="Chat" component={ChatScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="UserProfile" component={UserProfileScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabBarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    borderRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
    height: 68,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingBottom: 6 },
  tabIconWrap: {
    width: 40,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconActive: { backgroundColor: colors.softBlue },
  tabLabel: { fontSize: 10.5, fontWeight: '600', color: colors.faint },
  tabLabelActive: { color: colors.blueDark, fontWeight: '800' },
  publishSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 },
  publishBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.95)',
    shadowColor: '#1d4ed8',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
