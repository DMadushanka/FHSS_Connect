import React, { useEffect, useState, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Platform, Dimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { authService } from '../services/authService';

const { width } = Dimensions.get('window');

export default function AdminBottomTabs({ activeRouteName }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [userRole, setUserRole] = useState(null);
  const [permissions, setPermissions] = useState({});

  // Tabs definition
  const tabs = [
    { key: 'AdminHome', icon: 'home-outline', selectedIcon: 'home', label: 'Home' },
    { key: 'HallList', icon: 'business-outline', selectedIcon: 'business', label: 'Halls' },
    { key: 'MyBookings', icon: 'add', label: '', isFloating: true }, // The central + button
    { key: 'AdminCalendar', icon: 'calendar-outline', selectedIcon: 'calendar', label: 'Calendar' },
    { key: 'StaffSchedule', icon: 'checkbox-outline', selectedIcon: 'checkbox-sharp', label: 'Tasks' },
  ];

  const allowed = [
    'Home',
    'AdminHome',
    'AdminScreen',
    'HallList',
    'StaffSchedule',
    'AdminCalendar',
    'ManageRoles',
    'LecturerDashboard',
  ];

  const isStaffRole = userRole && !['student', 'lecturer', 'guest', 'member'].includes(userRole);
  const visible = allowed.includes(activeRouteName) && isStaffRole;

  // Filter tabs dynamically based on permissions (currently all 5 are globally active)
  const filteredTabs = tabs;

  // Animation values
  const floatAnim = useRef(new Animated.Value(0)).current;

  // Load User Role and Permissions
  useEffect(() => {
    let mounted = true;
    const loadRoleAndPermissions = async () => {
      try {
        const user = authService.getCurrentUser();
        if (!user) { 
          if (mounted) {
            setUserRole(null);
            setPermissions({});
          }
          return; 
        }
        const role = await authService.getUserRole(user.uid);
        const perms = await authService.getUserPermissions(user.uid);
        if (mounted) {
          setUserRole(role || null);
          setPermissions(perms || {});
        }
      } catch (e) { 
        if (mounted) {
          setUserRole(null);
          setPermissions({});
        }
      }
    };
    loadRoleAndPermissions();
    const unsub = authService.onAuthStateChanged(() => { loadRoleAndPermissions(); });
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
      {/* 
        We use a View container instead of SafeAreaView for positioning 
        because we need the floating button to escape bounds easily 
      */}
      <View style={[styles.barContainer, { paddingBottom: Platform.OS === 'ios' ? insets.bottom : 0 }]}>
        <LinearGradient
          colors={['#4a0404', '#2a0202']} // Maroon dark gradient
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.gradientBg}
        >
          {filteredTabs.map((tab, index) => {
            const isActive = activeRouteName === tab.key;

            // Render Floating Button (Central Add)
            if (tab.isFloating) {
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
                    name={isActive ? tab.selectedIcon : tab.icon}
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
    zIndex: 100,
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
    marginHorizontal: 0, // Float slightly from sides
    marginBottom: -10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  floatWrapper: {
    width: 70,
    height: '100%',
    justifyContent: 'flex-start',
    alignItems: 'center',
    zIndex: 10,
    marginTop: -30, // Push button clearly out of the bar
  },
  floatingButtonContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    backgroundColor: '#F8F9FB', // fallback
    padding: 3, // Create a ring effect
  },
  floatingButtonInner: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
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
