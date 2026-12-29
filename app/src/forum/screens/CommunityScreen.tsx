import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';

import { useAuth } from '../../shared/lib/auth';
import { useForumSkin } from '../../shared/lib/forum-skin';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';
import { ForumTabBar, ForumTabKey } from '../components/ForumTabBar';
import { ForumHomeTab } from './tabs/ForumHomeTab';
import { ForumMessagesTab } from './tabs/ForumMessagesTab';
import { ForumMineTab } from './tabs/ForumMineTab';
import { ForumNodesTab } from './tabs/ForumNodesTab';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Echox 社区（论坛）容器页。
 * 结构按 V2Fun 分：首页 / 节点 / 消息 / 我的；
 * 底栏默认沿用源码社区同款（skin = source），在设置里可切 Pro（悬浮胶囊）；进入论坛时外层底部 Tab 会隐藏。
 */
export function CommunityScreen({
  active = true,
  tab,
  onTabChange,
  showBar = true,
  topTabs,
}: {
  active?: boolean;
  /** 受控的底部 Tab（首页 / 节点 / 消息 / 我的）；不传时组件内部自己管 */
  tab?: ForumTabKey;
  onTabChange?: (key: ForumTabKey) => void;
  showBar?: boolean;
  topTabs?: React.ReactNode;
}) {
  const navigation = useNavigation<Nav>();
  const { t } = useTheme();
  const { user, refresh } = useAuth();
  const [skin] = useForumSkin();
  const [innerTab, setInnerTab] = useState<ForumTabKey>('home');
  const currentTab = tab ?? innerTab;
  const setTab = (key: ForumTabKey) => {
    setInnerTab(key);
    onTabChange?.(key);
  };
  const userId = user?.id;

  // 切到论坛时刷新一次账户数据（余额、回生点、关注/粉丝）
  useEffect(() => {
    if (!active || !userId) return;
    refresh().catch(() => undefined);
  }, [active, userId, refresh]);

  // 在论坛里按返回键：先回「首页」Tab，再按才退回源码广场
  useEffect(() => {
    if (!active) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (currentTab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, currentTab]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {currentTab === 'home' ? <ForumHomeTab active={active} onOpenTab={setTab} topTabs={topTabs} /> : null}
      {currentTab === 'nodes' ? <ForumNodesTab active={active} /> : null}
      {currentTab === 'messages' ? <ForumMessagesTab active={active} /> : null}
      {currentTab === 'mine' ? <ForumMineTab /> : null}

      {showBar ? (
        <ForumTabBar
          skin={skin}
          active={currentTab}
          onChange={setTab}
          onSearch={() => navigation.navigate('ForumSearch')}
          onCompose={() => navigation.navigate('ForumCompose')}
          unread={user?.unread ?? 0}
        />
      ) : null}
    </View>
  );
}
