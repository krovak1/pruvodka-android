import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import OrdersScreen    from './src/screens/OrdersScreen';
import OrderFormScreen from './src/screens/OrderFormScreen';
import DataScreen      from './src/screens/DataScreen';
import SettingsScreen  from './src/screens/SettingsScreen';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function PruvodkyStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: '#E3000B' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Stack.Screen
        name="OrdersList"
        component={OrdersScreen}
        options={{ title: 'Průvodky' }}
      />
      <Stack.Screen
        name="OrderForm"
        component={OrderFormScreen}
        options={({ route }) => ({
          title: route.params?.orderId ? 'Úprava průvodky' : 'Nová průvodka',
        })}
      />
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <NavigationContainer>
      <StatusBar style="light" backgroundColor="#E3000B" />
      <Tab.Navigator
        screenOptions={{
          tabBarActiveTintColor:   '#E3000B',
          tabBarInactiveTintColor: '#888',
          tabBarStyle: {
            height: 60,
            paddingBottom: 8,
            paddingTop: 4,
            backgroundColor: '#fff',
            borderTopWidth: 1,
            borderTopColor: '#E0E0E0',
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
          headerStyle: { backgroundColor: '#E3000B' },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        <Tab.Screen
          name="Průvodky"
          component={PruvodkyStack}
          options={{
            headerShown: false,
            tabBarIcon: ({ color }) => (
              <TabIcon emoji="📋" color={color} />
            ),
          }}
        />
        <Tab.Screen
          name="Data"
          component={DataScreen}
          options={{
            title: 'Databáze',
            tabBarLabel: 'Databáze',
            tabBarIcon: ({ color }) => (
              <TabIcon emoji="💾" color={color} />
            ),
          }}
        />
        <Tab.Screen
          name="Nastavení"
          component={SettingsScreen}
          options={{
            tabBarIcon: ({ color }) => (
              <TabIcon emoji="⚙️" color={color} />
            ),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

function TabIcon({ emoji, color }) {
  const { Text } = require('react-native');
  return <Text style={{ fontSize: 22 }}>{emoji}</Text>;
}
