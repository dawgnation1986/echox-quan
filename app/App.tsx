import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/shared/lib/auth';
import { AppNavigator } from './src/shared/navigation';
import { NotificationWatcher } from './src/shared/lib/notifications';
import { AgreementGate } from './src/shared/screens/system/AgreementScreen';
import { SplashOverlay } from './src/shared/components/splash';
import { ThemeProvider } from './src/shared/theme/theme-mode';
import { ToastProvider } from './src/shared/components/ui';
import { CallProvider } from './src/shared/call/call-context';
import { CallHost } from './src/shared/call/call-overlay';
import { FeatureBootstrap } from './src/shared/components/FeatureGate';
import { PayAuthHost } from './src/shared/components/PayAuth';
import { VoiceLayerHost } from './src/shared/voice/voice-layer';
import { UpdateGate } from './src/shared/lib/update';

export default function App() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <FeatureBootstrap />
              <CallProvider>
                <AgreementGate>
                  <AppNavigator />
                  <UpdateGate />
                  <NotificationWatcher />
                </AgreementGate>
                <SplashOverlay />
                <VoiceLayerHost />
                <CallHost />
                <PayAuthHost />
              </CallProvider>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
