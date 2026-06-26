import React, { useEffect, useState, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { authService } from '../services/authService';
import { subscribeToNotificationsForUser, subscribeToNotificationsForRole } from '../services/firestoreService';
import { THEME } from '../constants/Theme';
import { Dimensions } from 'react-native';

const { width } = Dimensions.get('window');

export default function BottomTabs({ activeRouteName }) {
  const navigation = useNavigation();
  const [personalUnread, setPersonalUnread] = useState(0);
  const [roleUnread, setRoleUnread] = useState(0);
  const insets = useSafeAreaInsets();
  const [userRole, setUserRole] = useState(null);
  // Tabs definition
  const tabs = [
    { key: 'MemberHome', icon: 'home', label: 'Home' },
    { key: 'Timetable', icon: 'list', label: 'Timetable' },
    { key: 'MyBookings', icon: 'add', label: 'Book', isCenter: true },
    { key: 'Calendar', icon: 'calendar', label: 'Calendar' },
    { key: 'MyBookingsStatus', icon: 'receipt', label: 'My Slips' },
  ];

  // include top-level 'Home' because RoleBasedHome renders MemberHome under that route
  const allowed = ['Home', 'MemberHome', 'Timetable', 'MyBookingsStatus', 'Calendar'];
  // treat 'student' and 'lecturer' as member-type roles too
  const isMemberRole = userRole === 'member' || userRole === 'student' || userRole === 'lecturer';
  const visible = allowed.includes(activeRouteName) && isMemberRole;

  // Animation values
  const floatAnim = useRef(new Animated.Value(0)).current;

  // load user role and watch auth changes
  useEffect(() => {
    let mounted = true;
    const loadRole = async () => {
      try {
        const user = authService.getCurrentUser();
        if (!user) {
          if (mounted) setUserRole(null);
          return;
        }
        const role = await authService.getUserRole(user.uid);
        if (mounted) setUserRole(role || null);
      } catch (e) {
        if (mounted) setUserRole(null);
      }
    };
    loadRole();
    const unsub = authService.onAuthStateChanged(() => {
      loadRole();
    });
    return () => { mounted = false; if (unsub) unsub(); };
  }, []);

  // Float Animation
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 2000, useNativeDriver: true })
      ])
    ).start();
  }, []);

  if (!visible) return null;

  return (
    <View style={styles.absoluteContainer}>
      <View style={[styles.barContainer, { paddingBottom: Platform.OS === 'ios' ? insets.bottom : 0 }]}>
        <LinearGradient
          colors={['#4a0404', '#2a0202']} // Maroon dark gradient matching Admin
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.gradientBg}
        >
          {tabs.map((tab, index) => {
            const isActive = activeRouteName === tab.key || (activeRouteName === 'Home' && tab.key === 'MemberHome');

            // Render Center Floating Button
            if (tab.isCenter) {
              const scale = floatAnim.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [1, 1.05, 1]
              });

              return (
                <View key={tab.key} style={styles.floatWrapper}>
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => navigation.navigate(tab.key)}
                    style={styles.floatingButtonContainer}
                  >
                    <Animated.View style={{ transform: [{ scale }] }}>
                      <LinearGradient
                        colors={['#FFD700', '#FFA000']} // Gold gradient
                        style={styles.floatingButtonInner}
                      >
                        <Ionicons name="add" size={32} color="#4a0404" />
                      </LinearGradient>
                    </Animated.View>
                  </TouchableOpacity>
                </View>
              );
            }

            // Render Standard Tab
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.7}
                style={styles.tabItem}
                onPress={() => navigation.navigate(tab.key)}
              >
                <View style={styles.iconContainer}>
                  <Ionicons
                    name={isActive ? tab.icon : `${tab.icon}-outline`}
                    size={24}
                    color={isActive ? '#FFD700' : 'rgba(255,255,255,0.5)'}
                  />
                  {isActive && <View style={styles.activeDot} />}
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: isActive ? '#FFD700' : 'rgba(255,255,255,0.5)' }
                ]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </LinearGradient>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  absoluteContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    elevation: 0,
    zIndex: 1000,
  },
  barContainer: {
    backgroundColor: 'transparent',
  },
  gradientBg: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: 60,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 20,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  floatWrapper: {
    width: 75,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    marginTop: -25, 
  },
  floatingButtonContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    backgroundColor: '#FFF',
    padding: 3, 
  },
  floatingButtonInner: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#4a0404',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 28,
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  activeDot: {
    position: 'absolute',
    bottom: -8,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFD700',
  },
});
