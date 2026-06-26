import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, ScrollView, SafeAreaView } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createDrawerNavigator, DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { THEME } from '../constants/Theme';
import { authService } from '../services/authService';

// Import screens
import HallDetailsScreen from '../screens/HallDetailsScreen';
import CalendarScreen from '../screens/CalendarScreen';
import BookingFormScreen from '../screens/BookingFormScreen';
import LoginScreen from '../screens/LoginScreen';
import ProfileScreen from '../screens/ProfileScreen';
import AdminScreen from '../screens/AdminScreen';
import RolePreviewScreen from '../screens/RolePreviewScreen';
import LecturerAttendanceScreen from '../screens/LecturerAttendanceScreen';
import StudentAttendanceScreen from '../screens/StudentAttendanceScreen';
import LecturerManagementScreen from '../screens/LecturerManagementScreen';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();
const Drawer = createDrawerNavigator();

// Custom Drawer Content Component
function CustomDrawerContent(props) {
  const user = authService.getCurrentUser();
  const name = user?.displayName || user?.email?.split('@')[0] || 'User';
  const initial = name.charAt(0).toUpperCase();

  return (
    <View style={{ flex: 1 }}>
      <DrawerContentScrollView {...props} contentContainerStyle={{ paddingTop: 0 }}>
        <LinearGradient
          colors={[THEME.maroon, THEME.maroonDeep]}
          style={styles.drawerHeader}
        >
          <View style={styles.profileCircle}>
            <Text style={styles.profileInitial}>{initial}</Text>
          </View>
          <Text style={styles.drawerName}>{name}</Text>
          <Text style={styles.drawerSub}> USJ Member</Text>
        </LinearGradient>

        <View style={styles.drawerItemsContainer}>
          <DrawerItemList {...props} />
        </View>

        <View style={styles.divider} />

        <TouchableOpacity style={styles.drawerAction} onPress={() => { }}>
          <Ionicons name="settings-outline" size={22} color="#444" />
          <Text style={styles.drawerActionText}>Settings</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.drawerAction} onPress={() => { }}>
          <Ionicons name="help-circle-outline" size={22} color="#444" />
          <Text style={styles.drawerActionText}>Help & Support</Text>
        </TouchableOpacity>
      </DrawerContentScrollView>

      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={async () => {
          await authService.logout();
          props.navigation.replace('Login');
        }}
      >
        <Ionicons name="log-out-outline" size={22} color={THEME.maroon} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </View>
  );
}

// Main App Stack
export function AppStack() {
  return (
    <Stack.Navigator
      initialRouteName="HallDetails"
      screenOptions={{
        headerStyle: { backgroundColor: THEME.maroon },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: 'bold' },
      }}
    >
      <Stack.Screen name="HallDetails" component={HallDetailsScreen} options={{ title: 'Available Halls' }} />
      <Stack.Screen name="Calendar" component={CalendarScreen} options={{ title: 'Select Date & Time' }} />
      <Stack.Screen name="BookingForm" component={BookingFormScreen} options={{ title: 'Confirm Booking' }} />
      <Stack.Screen name="LecturerAttendance" component={LecturerAttendanceScreen} options={{ title: 'Start Session', headerShown: false }} />
      <Stack.Screen name="StudentAttendance" component={StudentAttendanceScreen} options={{ title: 'Mark Attendance', headerShown: false }} />
    </Stack.Navigator>
  );
}

// Tab Navigator for main sections
export function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: THEME.maroon,
        tabBarInactiveTintColor: 'gray',
      }}
    >
      <Tab.Screen
        name="Halls"
        component={AppStack}
        options={{
          tabBarIcon: ({ color, size }) => <Ionicons name="business" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Admin"
        component={AdminScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Ionicons name="settings" size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

// Drawer Navigator wrapping MainTabs
export function DrawerNavigator() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerActiveBackgroundColor: THEME.maroon + '10',
        drawerActiveTintColor: THEME.maroon,
        drawerInactiveTintColor: '#444',
        drawerLabelStyle: { fontWeight: '700', marginLeft: -10 },
      }}
    >
      <Drawer.Screen
        name="Home"
        component={MainTabs}
        options={{
          drawerIcon: ({ color }) => <Ionicons name="home-outline" size={22} color={color} />
        }}
      />
      <Drawer.Screen
        name="My Bookings"
        component={ProfileScreen}
        options={{
          drawerIcon: ({ color }) => <Ionicons name="calendar-clear-outline" size={22} color={color} />
        }}
      />
      <Drawer.Screen
        name="Notifications"
        component={HallDetailsScreen}
        options={{
          drawerIcon: ({ color }) => <Ionicons name="notifications-outline" size={22} color={color} />
        }}
      />
    </Drawer.Navigator>
  );
}

// Root Navigator with Authentication
export function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="RolePreview" component={RolePreviewScreen} />
      <Stack.Screen name="LecturerManagement" component={LecturerManagementScreen} />
      <Stack.Screen name="Main" component={DrawerNavigator} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  drawerHeader: {
    padding: 30,
    paddingTop: 60,
    marginBottom: 10,
  },
  profileCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  profileInitial: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: '900',
  },
  drawerName: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '800',
  },
  drawerSub: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 2,
  },
  drawerItemsContainer: {
    paddingTop: 10,
  },
  divider: {
    height: 1,
    backgroundColor: '#EEE',
    marginHorizontal: 20,
    marginVertical: 15,
  },
  drawerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  drawerActionText: {
    marginLeft: 15,
    fontSize: 14,
    fontWeight: '600',
    color: '#444',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
  },
  logoutText: {
    marginLeft: 15,
    fontSize: 15,
    fontWeight: '800',
    color: THEME.maroon,
  },
});

