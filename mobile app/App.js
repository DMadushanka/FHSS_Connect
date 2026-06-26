import React, { useState, useRef, useEffect } from 'react';
import { StatusBar, View, Text, TouchableOpacity, StyleSheet, Animated, Image, Dimensions, Easing, ActivityIndicator } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createDrawerNavigator, DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import { LinearGradient } from 'expo-linear-gradient';
import { THEME } from './constants/Theme';
import { authService } from './services/authService';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from 'react-native';
import { db } from './config/firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { subscribeToNotificationsForUser, subscribeToNotificationsForRole } from './services/firestoreService';
import * as SplashScreen from 'expo-splash-screen';

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync().catch(() => {
  /* reloading the app might cause some issues with this, so we ignore it */
});

// app screens
import RoleBasedHome from './screens/RoleBasedHome';
import AuthStack from './navigation/AuthStack';
import AdminHome from './screens/AdminHome';

// member / app screens used by MemberHome navigation
import BookingFormScreen from './screens/BookingFormScreen';
import BookingScreen from './screens/BookingScreen';
import HallListScreen from './screens/HallListScreen';
import HallDetailsScreen from './screens/HallDetailsScreen';
import ProfileScreen from './screens/ProfileScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import CalendarScreen from './screens/CalendarScreen';
import MemberTester from './screens/MemberTester';
import AddHallScreen from './screens/AddHallScreen';
import AdminCalendar from './screens/AdminCalendar';
import BookingDetailScreen from './screens/BookingDetailScreen';
import AdminProfile from './screens/AdminProfile';
import AssignRoleScreen from './screens/AssignRoleScreen';
import InviteRegisterScreen from './screens/InviteRegisterScreen';
import MemberHome from './screens/MemberHome';
import MyBookingsStatus from './screens/MyBookingsStatus';
import EventParticipationScreen from './screens/EventParticipationScreen';
import TimetableScreen from './screens/TimetableScreen';
import StaffScheduleScreen from './screens/StaffScheduleScreen';
import ManageDepartmentsScreen from './screens/ManageDepartmentsScreen';
import ManageCoursesScreen from './screens/ManageCoursesScreen';
import ManageDegreesScreen from './screens/ManageDegreesScreen';
import TimetableManagementScreen from './screens/TimetableManagementScreen';
import MaintenanceScreen from './screens/MaintenanceScreen';
import SliderDetailScreen from './screens/SliderDetailScreen';
import ManageHolidaysScreen from './screens/ManageHolidaysScreen';
import ManageBookingsScreen from './screens/ManageBookingsScreen';
import BottomTabs from './components/BottomTabs';
import AdminBottomTabs from './components/AdminBottomTabs';
import LecturerAttendanceScreen from './screens/LecturerAttendanceScreen';
import StudentAttendanceScreen from './screens/StudentAttendanceScreen';
import LecturerManagementScreen from './screens/LecturerManagementScreen';
import ManageSliderScreen from './screens/ManageSliderScreen';
import ManageRolesScreen from './screens/ManageRolesScreen';
import LectureDetailsScreen from './screens/LectureDetailsScreen';
import VenueAvailabilityScreen from './screens/VenueAvailabilityScreen';
import AttendanceReportScreen from './screens/AttendanceReportScreen';
import AttendanceVerificationScreen from './screens/AttendanceVerificationScreen';
import RescheduleLecturesScreen from './screens/RescheduleLecturesScreen';
import ManagePricingScreen from './screens/ManagePricingScreen';
import AboutScreen from './screens/AboutScreen';
import BroadcastScreen from './screens/BroadcastScreen';
import NotificationSettingsScreen from './screens/NotificationSettingsScreen';
import CollaborateScreen from './screens/CollaborateScreen';
import ChatScreen from './screens/ChatScreen';
import LecturerDashboardScreen from './screens/LecturerDashboardScreen';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

// Imports updated below

const { width, height } = Dimensions.get('window');




const AnimatedSplashScreen = ({ onFinish }) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.4)).current;
  const signalAnim = useRef(new Animated.Value(0)).current;
  const triangleAnim = useRef(new Animated.Value(0)).current;
  const textFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Phase 1: Entrance
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 40,
        useNativeDriver: true,
      })
    ]).start();

    // Phase 2: Repeating Signal Waves (Slower for longer duration)
    Animated.loop(
      Animated.timing(signalAnim, {
        toValue: 1,
        duration: 3000,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      })
    ).start();

    // Phase 3: Triangle Connection (More deliberate)
    Animated.timing(triangleAnim, {
      toValue: 1,
      duration: 2500,
      delay: 1200,
      easing: Easing.out(Easing.back(1)),
      useNativeDriver: true,
    }).start();

    // Phase 4: Text Reveal
    Animated.timing(textFade, {
      toValue: 1,
      duration: 1500,
      delay: 2500,
      useNativeDriver: true,
    }).start();

    // Exit (Increased to 5 seconds)
    const timer = setTimeout(() => {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }).start(() => onFinish());
    }, 5000);

    const hideTimer = setTimeout(async () => {
      await SplashScreen.hideAsync();
    }, 100);

    return () => {
      clearTimeout(timer);
      clearTimeout(hideTimer);
    };
  }, []);

  const waveOpacity = signalAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 1, 0],
  });

  const waveScale = signalAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 1.5],
  });

  return (
    <Animated.View style={[splashStyles.container, { opacity: fadeAnim }]}>
      <LinearGradient
        colors={['#3B0708', '#200518', '#0A050A']}
        style={StyleSheet.absoluteFill}
      />

      <View style={splashStyles.content}>
        <View style={splashStyles.mainVisual}>
            {/* Animated Signal Waves (Above) */}
            <View style={splashStyles.signalContainer}>
                {[1, 2, 3].map((i) => (
                    <Animated.View
                        key={i}
                        style={[
                            splashStyles.signalWave,
                            {
                                opacity: waveOpacity,
                                transform: [{ scale: waveScale }],
                                marginTop: -i * 10
                            }
                        ]}
                    />
                ))}
            </View>

            {/* Logo Wrapper */}
            <View style={splashStyles.logoWrapper}>
                <Animated.View style={[splashStyles.logoGlow, { transform: [{ scale: scaleAnim }] }]} />
                <Animated.Image
                    source={require('./assets/icon.png')}
                    style={[
                        splashStyles.logo,
                        { transform: [{ scale: scaleAnim }] }
                    ]}
                />
            </View>

            {/* Connecting Triangle Nodes (Below) */}
            <View style={splashStyles.triangleContainer}>
                {[0, 1, 2].map((i) => {
                    const angle = (i * 120 * Math.PI) / 180;
                    const radius = 25;
                    const tx = Math.sin(angle) * radius;
                    const ty = Math.cos(angle) * radius;

                    return (
                        <Animated.View
                            key={i}
                            style={[
                                splashStyles.triangleNode,
                                {
                                    transform: [
                                        { 
                                            translateX: triangleAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [tx * 3, tx]
                                            })
                                        },
                                        { 
                                            translateY: triangleAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [ty * 3, ty]
                                            })
                                        }
                                    ],
                                    opacity: triangleAnim
                                }
                            ]}
                        />
                    );
                })}
            </View>
        </View>

        <Animated.View style={{ opacity: textFade, alignItems: 'center', marginTop: 40 }}>
          <Text style={splashStyles.title}>FHSS</Text>
          <Text style={splashStyles.connectText}>CONNECT</Text>
          <View style={splashStyles.divider} />
          <Text style={splashStyles.subtitle}>FACULTY OF HUMANITIES AND SOCIAL SCIENCES</Text>
          <Text style={[splashStyles.subtitle, { marginTop: 5, fontSize: 10, opacity: 0.6 }]}>
            UNIVERSITY OF SRI JAYEWARDENEPURA
          </Text>
        </Animated.View>
      </View>

      <View style={splashStyles.footer}>
          <ActivityIndicator color="#D4AF37" size="small" style={{ marginBottom: 50 }} />
      </View>
    </Animated.View>
  );
};

const splashStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainVisual: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 300,
  },
  signalContainer: {
    position: 'absolute',
    top: 30,
    alignItems: 'center',
  },
  signalWave: {
    width: 80,
    height: 40,
    borderTopWidth: 3,
    borderColor: '#D4AF37',
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    position: 'absolute',
  },
  triangleContainer: {
    position: 'absolute',
    bottom: 40,
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triangleNode: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D4AF37',
    shadowColor: '#D4AF37',
    shadowOpacity: 1,
    shadowRadius: 5,
    elevation: 10,
  },
  content: {
    alignItems: 'center',
    zIndex: 2,
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 180,
    height: 180,
  },
  logoGlow: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(212, 175, 55, 0.12)',
    shadowColor: '#D4AF37',
    shadowOpacity: 0.3,
    shadowRadius: 30,
  },
  logo: {
    width: 130,
    height: 130,
    borderRadius: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
  },
  title: {
    fontSize: 52,
    fontWeight: '900',
    color: '#FFF',
    letterSpacing: 6,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 10,
  },
  connectText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#D4AF37',
    letterSpacing: 4,
    marginTop: -5,
  },
  divider: {
    width: 60,
    height: 3,
    backgroundColor: '#D4AF37',
    marginVertical: 20,
    borderRadius: 2,
  },
  subtitle: {
    fontSize: 10,
    color: '#FFF',
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    opacity: 0.8,
    paddingHorizontal: 50,
    textTransform: 'uppercase'
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
  }
});


const Stack = createNativeStackNavigator();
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
          style={{ padding: 30, paddingTop: 60, marginBottom: 10 }}
        >
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
            <Text style={{ color: '#FFF', fontSize: 24, fontWeight: '900' }}>{initial}</Text>
          </View>
          <Text style={{ color: '#FFF', fontSize: 18, fontWeight: '800' }}>{name}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 2 }}> USJ Member</Text>
        </LinearGradient>

        <DrawerItemList {...props} />

        <View style={{ height: 1, backgroundColor: '#EEE', marginHorizontal: 20, marginVertical: 15 }} />

        <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }} onPress={() => { }}>
          <Ionicons name="settings-outline" size={22} color="#444" />
          <Text style={{ marginLeft: 15, fontSize: 14, fontWeight: '600', color: '#444' }}>Settings</Text>
        </TouchableOpacity>

        <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }} onPress={() => { }}>
          <Ionicons name="help-circle-outline" size={22} color="#444" />
          <Text style={{ marginLeft: 15, fontSize: 14, fontWeight: '600', color: '#444' }}>Help & Support</Text>
        </TouchableOpacity>
      </DrawerContentScrollView>

      <TouchableOpacity
        style={{ flexDirection: 'row', alignItems: 'center', padding: 20, paddingBottom: 40, borderTopWidth: 1, borderTopColor: '#EEE' }}
        onPress={async () => {
          await authService.logout();
        }}
      >
        <Ionicons name="log-out-outline" size={22} color={THEME.maroon} />
        <Text style={{ marginLeft: 15, fontSize: 15, fontWeight: '800', color: THEME.maroon }}>Sign Out</Text>
      </TouchableOpacity>
    </View>
  );
}

// Member Drawer Navigator
function MemberDrawer() {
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
        name="MemberHome"
        component={MemberHome}
        options={{
          title: 'Home',
          drawerIcon: ({ color }) => <Ionicons name="home-outline" size={22} color={color} />
        }}
      />
      <Drawer.Screen
        name="ProfileDrawer"
        component={ProfileScreen}
        options={{
          title: 'My Profile',
          drawerIcon: ({ color }) => <Ionicons name="person-outline" size={22} color={color} />
        }}
      />
      <Drawer.Screen
        name="NotificationsDrawer"
        component={NotificationsScreen}
        options={{
          title: 'Notifications',
          drawerIcon: ({ color }) => <Ionicons name="notifications-outline" size={22} color={color} />
        }}
      />
    </Drawer.Navigator>
  );
}

function MemberTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: { height: 64, backgroundColor: 'rgba(123,17,19,0.98)', borderTopLeftRadius: 14, borderTopRightRadius: 14 },
        tabBarActiveTintColor: '#D4AF37',
        tabBarInactiveTintColor: '#f6ead3',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        tabBarIcon: ({ color, size }) => {
          let iconName = 'home';
          if (route.name === 'HomeTab') iconName = 'home';
          else if (route.name === 'SearchHalls') iconName = 'search';
          else if (route.name === 'MyBookingsStatus') iconName = 'book';
          else if (route.name === 'Notifications') iconName = 'notifications';
          else if (route.name === 'Profile') iconName = 'person';
          return <Ionicons name={iconName} size={22} color={color} />;
        },
      })}
    >
      <Tab.Screen name="HomeTab" component={MemberHome} options={{ title: 'Home' }} />
      <Tab.Screen name="Timetable" component={TimetableScreen} options={{ title: 'Timetable' }} />
      <Tab.Screen name="MyBookingsStatus" component={MyBookingsStatus} options={{ title: 'My' }} />
      <Tab.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifs' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
    </Tab.Navigator>
  );
}

// Global notification handler configuration
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

// App ready for push notifications
const setupNotifications = async () => {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
};

export default function App() {
  const navRef = useRef(null);
  const [activeRouteName, setActiveRouteName] = useState(null);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    // Listen for notification clicks
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      if (data && data.status === 'cancelled') {
        // Forward to LectureDetails
        navRef.current?.navigate('LectureDetails', {
          lectureId: data.lectureId,
          courseId: data.courseId,
          date: data.date,
          reason: data.reason,
          status: 'cancelled'
        });
      } else if (data && data.screen) {
        navRef.current?.navigate(data.screen, data);
      } else {
        // Fallback: open the Notifications screen so the user sees what arrived
        navRef.current?.navigate('Notifications');
      }
    });

    // Mobile-specific initialization
    if (Platform.OS !== 'web' && Device.isDevice) {
      setupNotifications();
      console.log('App ready for notifications');
    }

    // Listen for incoming notifications while app is in foreground
    const foregroundSubscription = Notifications.addNotificationReceivedListener(notification => {
      console.log("Foreground Notification Received:", notification);
    });

    return () => {
      subscription.remove();
      foregroundSubscription.remove();
    };
  }, []);

  // Global Real-time Block Status Monitor
  useEffect(() => {
    let unsubscribeProfile = null;

    const setupAuthListener = () => {
      return authService.onAuthStateChanged((user) => {
        if (user) {
          // Clear any previous listener
          if (unsubscribeProfile) unsubscribeProfile();

          // Set up real-time listener for this user's document
          const userDocRef = doc(db, 'users', user.uid);
          unsubscribeProfile = onSnapshot(userDocRef, (docSnap) => {
            if (docSnap.exists()) {
              const userData = docSnap.data();
              if (userData.isBlocked) {
                // Logout immediately to terminate session
                if (unsubscribeProfile) unsubscribeProfile();
                authService.logout();
              }
            }
          }, (error) => {
            console.error('Mobile profile listener error:', error);
          });
        } else {
          // User logged out, clear listener
          if (unsubscribeProfile) {
            unsubscribeProfile();
            unsubscribeProfile = null;
          }
          // Redirect to Auth screen when user becomes null
          if (navRef.current && navRef.current.isReady()) {
            navRef.current.reset({
              index: 0,
              routes: [{ name: 'Auth' }],
            });
          }
        }
      });
    };

    const unsubscribeAuth = setupAuthListener();

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  // Global Real-time Notification Badge Sync
  useEffect(() => {
    let unsubPersonal = null;
    let unsubRole = null;
    let activePersonalCount = 0;
    let activeRoleCount = 0;

    const updateBadgeCount = () => {
      const totalUnread = activePersonalCount + activeRoleCount;
      Notifications.setBadgeCountAsync(totalUnread).catch(() => {});
    };

    const unsubscribeAll = () => {
      if (unsubPersonal) {
        unsubPersonal();
        unsubPersonal = null;
      }
      if (unsubRole) {
        unsubRole();
        unsubRole = null;
      }
      activePersonalCount = 0;
      activeRoleCount = 0;
    };

    const setupBadgeSync = () => {
      return authService.onAuthStateChanged(async (user) => {
        unsubscribeAll();

        if (user) {
          const uid = user.uid;
          try {
            const userPerms = await authService.getUserPermissions(uid);

            // 1. Subscribe to personal unread notifications
            unsubPersonal = subscribeToNotificationsForUser(uid, (items) => {
              const filtered = (items || []).filter(item => {
                const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
                if (isLecturerNotif) {
                  if (item.createdBy === uid) return false;
                  if (!userPerms.manage_lecturers) return false;
                }
                return true;
              });
              activePersonalCount = filtered.filter(p => !p.read).length;
              updateBadgeCount();
            });

            // 2. Subscribe to role-based unread notifications if admin/staff
            const isAdmin = await authService.isAdmin(uid);
            if (isAdmin) {
              unsubRole = subscribeToNotificationsForRole('admin', (items) => {
                const filtered = (items || []).filter(item => {
                  const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
                  if (isLecturerNotif) {
                    if (item.createdBy === uid) return false;
                    if (!userPerms.manage_lecturers) return false;
                  }
                  return true;
                });
                activeRoleCount = filtered.filter(p => !p.read).length;
                updateBadgeCount();
              });
            }
          } catch (e) {
            console.warn('Error setting up global badge sync:', e);
          }
        } else {
          // User is logged out, clear the badge count
          Notifications.setBadgeCountAsync(0).catch(() => {});
        }
      });
    };

    const unsubscribeAuth = setupBadgeSync();

    return () => {
      unsubscribeAuth();
      unsubscribeAll();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {showSplash && <AnimatedSplashScreen onFinish={() => setShowSplash(false)} />}
        <SafeAreaView style={{ flex: 1, backgroundColor: '#1A0405' }}>
          <StatusBar barStyle="light-content" translucent={true} backgroundColor="transparent" />
          <NavigationContainer
            ref={navRef}
            onStateChange={(state) => {
              try {
                const getActive = (s) => {
                  if (!s) return null;
                  let route = s.routes[s.index];
                  while (route && route.state && typeof route.state.index === 'number') {
                    route = route.state.routes[route.state.index];
                  }
                  return route ? route.name : null;
                };
                const name = getActive(state);
                setActiveRouteName(name);
              } catch (e) {
                // ignore
              }
            }}
          >
            <Stack.Navigator initialRouteName="Auth" screenOptions={{ headerShown: false }}>
              {/* Top-level: Role dispatch (renders Admin/Board/Member) */}
              <Stack.Screen name="Home">
                {(props) => <RoleBasedHome {...props} MemberDrawer={MemberDrawer} />}
              </Stack.Screen>

              {/* Direct admin route for immediate navigation after login */}
              <Stack.Screen name="AdminHome" component={AdminHome} />

              {/* Auth flow */}
              <Stack.Screen name="Auth" component={AuthStack} />

              {/* Routes used by MemberHome (and other screens) */}
              <Stack.Screen name="CreateBooking" component={BookingFormScreen} />
              <Stack.Screen name="MyBookings" component={BookingScreen} />
              <Stack.Screen name="MyBookingsStatus" component={MyBookingsStatus} />
              <Stack.Screen name="EventParticipation" component={EventParticipationScreen} />
              <Stack.Screen name="HallList" component={HallListScreen} />
              <Stack.Screen name="HallDetails" component={HallDetailsScreen} />
              <Stack.Screen name="MemberTester" component={MemberTester} />
              <Stack.Screen name="AddHall" component={AddHallScreen} />
              <Stack.Screen name="AdminCalendar" component={AdminCalendar} />
              <Stack.Screen name="StaffSchedule" component={StaffScheduleScreen} />
              <Stack.Screen name="BookingDetail" component={BookingDetailScreen} />
              <Stack.Screen name="AdminProfile" component={AdminProfile} />
              <Stack.Screen name="AssignRole" component={AssignRoleScreen} />
              <Stack.Screen name="InviteRegister" component={InviteRegisterScreen} />
              <Stack.Screen name="Calendar" component={CalendarScreen} />
              <Stack.Screen name="Profile" component={ProfileScreen} />
              <Stack.Screen name="Notifications" component={NotificationsScreen} />
              <Stack.Screen name="Timetable" component={TimetableScreen} />
              <Stack.Screen name="Maintenance" component={MaintenanceScreen} />
              <Stack.Screen name="SliderDetail" component={SliderDetailScreen} />
              <Stack.Screen name="MemberHome" component={MemberDrawer} />
              <Stack.Screen name="ManageDepartments" component={ManageDepartmentsScreen} />
              <Stack.Screen name="ManageCourses" component={ManageCoursesScreen} />
              <Stack.Screen name="ManageDegrees" component={ManageDegreesScreen} />
              <Stack.Screen name="ManageHolidays" component={ManageHolidaysScreen} />
              <Stack.Screen name="ManageBookings" component={ManageBookingsScreen} />
              <Stack.Screen name="TimetableManagement" component={TimetableManagementScreen} />
              <Stack.Screen name="LecturerAttendance" component={LecturerAttendanceScreen} />
              <Stack.Screen name="StudentAttendance" component={StudentAttendanceScreen} />
              <Stack.Screen name="LecturerManagement" component={LecturerManagementScreen} />
              <Stack.Screen name="ManageSlider" component={ManageSliderScreen} />
              <Stack.Screen name="ManageRoles" component={ManageRolesScreen} />
              <Stack.Screen name="LectureDetails" component={LectureDetailsScreen} />
              <Stack.Screen name="RescheduleLectures" component={RescheduleLecturesScreen} />
              <Stack.Screen name="Broadcast" component={BroadcastScreen} />
              <Stack.Screen name="Collaborate" component={CollaborateScreen} />
              <Stack.Screen name="Chat" component={ChatScreen} />
              <Stack.Screen name="LecturerDashboard" component={LecturerDashboardScreen} />

              <Stack.Screen name="VenueAvailability" component={VenueAvailabilityScreen} options={{ headerShown: false }} />
              <Stack.Screen name="AttendanceReport" component={AttendanceReportScreen} options={{ headerShown: false }} />
              <Stack.Screen name="AttendanceVerification" component={AttendanceVerificationScreen} options={{ headerShown: false }} />
              <Stack.Screen name="ManagePricing" component={ManagePricingScreen} options={{ headerShown: false }} />
              <Stack.Screen name="About" component={AboutScreen} options={{ headerShown: false }} />
              <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} options={{ headerShown: false }} />
            </Stack.Navigator>
            <BottomTabs activeRouteName={activeRouteName} />
            <AdminBottomTabs activeRouteName={activeRouteName} />
          </NavigationContainer>
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
