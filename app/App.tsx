import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/auth';
import { AppNavigator } from './src/navigation';
import { NotificationWatcher } from './src/notifications';
import { AgreementGate } from './src/screens/AgreementScreen';
import { SplashOverlay } from './src/splash';
import { ThemeProvider } from './src/theme-mode';
import { ToastProvider } from './src/ui';
import { UpdateGate } from './src/update';

export default function App() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <AgreementGate>
                <AppNavigator />
                <UpdateGate />
                <NotificationWatcher />
              </AgreementGate>
              <SplashOverlay />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
