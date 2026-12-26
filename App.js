import React from 'react';
import { Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ThemeProvider, useTheme } from './src/theme';
import OrdersScreen    from './src/screens/OrdersScreen';
import OrderFormScreen from './src/screens/OrderFormScreen';
import DataScreen      from './src/screens/DataScreen';
import SettingsScreen  from './src/screens/SettingsScreen';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function useHeader() {
  const { C } = useTheme();
  return {
    headerStyle: { backgroundColor: C.side },
    headerTintColor: C.text,
    headerTitleStyle: { fontWeight: '700', color: C.text },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: C.bg },
  };
}

function PruvodkyStack() {
  const header = useHeader();
  return (
    <Stack.Navigator screenOptions={header}>
      <Stack.Screen name="OrdersList" component={OrdersScreen} options={{ title: 'Průvodky' }} />
      <Stack.Screen
        name="OrderForm"
        component={OrderFormScreen}
        options={({ route }) => ({ title: route.params?.orderId ? 'Úprava průvodky' : 'Nová průvodka' })}
      />
    </Stack.Navigator>
  );
}

function TabIcon({ emoji, focused }) {
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>;
}

function Shell() {
  const { C } = useTheme();
  const header = useHeader();
  const navTheme = {
    ...(C.dark ? DarkTheme : DefaultTheme),
    colors: {
      ...(C.dark ? DarkTheme : DefaultTheme).colors,
      primary: C.primary, background: C.bg, card: C.side, text: C.text, border: C.border,
    },
  };
  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={C.dark ? 'light' : 'dark'} backgroundColor={C.side} />
      <Tab.Navigator
        screenOptions={{
          ...header,
          tabBarActiveTintColor: C.primary,
          tabBarInactiveTintColor: C.muted,
          tabBarStyle: {
            height: 62, paddingBottom: 8, paddingTop: 4,
            backgroundColor: C.side, borderTopWidth: 1, borderTopColor: C.border,
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
          tabBarActiveBackgroundColor: 'transparent',
        }}
      >
        <Tab.Screen
          name="Průvodky"
          component={PruvodkyStack}
          options={{ headerShown: false, tabBarIcon: ({ focused }) => <TabIcon emoji="📋" focused={focused} /> }}
        />
        <Tab.Screen
          name="Data"
          component={DataScreen}
          options={{ title: 'Databáze', tabBarLabel: 'Databáze', tabBarIcon: ({ focused }) => <TabIcon emoji="🗂️" focused={focused} /> }}
        />
        <Tab.Screen
          name="Nastavení"
          component={SettingsScreen}
          options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="⚙️" focused={focused} /> }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <Shell />
    </ThemeProvider>
  );
}
