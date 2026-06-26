import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  Image,
  Dimensions,
  RefreshControl,
  StatusBar as RNStatusBar,
  Animated,
  Platform
} from 'react-native';
import { THEME } from '../constants/Theme';
import CollaborateFAB from '../components/CollaborateFAB';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import {
  subscribeToNotificationsForUser,
  subscribeToNotificationsForRole,
  reportingService,
  bookingService
} from '../services/firestoreService';
import { notificationService } from '../services/notificationService';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const AdminScreen = () => {
  const [userRole, setUserRole] = useState('');
  const [adminProfile, setAdminProfile] = useState(null);
  const [notifCount, setNotifCount] = useState(0);
  const [personalUnread, setPersonalUnread] = useState(0);
  const [roleUnread, setRoleUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [permissions, setPermissions] = useState({});

  // Task scheduler countdown states
  const [urgentTask, setUrgentTask] = useState(null);
  const [remainingStr, setRemainingStr] = useState('');

  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;

  const navigation = useNavigation();

  useEffect(() => {
    checkUserRole();

    // Staggered Animation
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 7,
        useNativeDriver: true,
      })
    ]).start();

    // Notifications subscriptions
    const unsubscribers = [];
    const setupSubscriptions = async () => {
      try {
        const currentUser = authService.getCurrentUser();
        if (!currentUser) return;
        const uid = currentUser.uid;
        const userPerms = await authService.getUserPermissions(uid);

        // Register the device for push notifications specifically as the admin
        notificationService.registerForPushNotificationsAsync(uid).catch(e => console.warn('Admin push register error', e));

        unsubscribers.push(subscribeToNotificationsForUser(uid, (items) => {
          const filtered = (items || []).filter(item => {
            const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
            if (isLecturerNotif) {
              if (item.createdBy === uid) return false;
              if (!userPerms.manage_lecturers) return false;
            }
            return true;
          });
          setPersonalUnread(filtered.filter(p => !p.read).length);
        }));

        unsubscribers.push(subscribeToNotificationsForRole('admin', (items) => {
          const filtered = (items || []).filter(item => {
            const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
            if (isLecturerNotif) {
              if (item.createdBy === uid) return false;
              if (!userPerms.manage_lecturers) return false;
            }
            return true;
          });
          setRoleUnread(filtered.filter(p => !p.read).length);
        }));

        // Maintenance Reports Subscription
        unsubscribers.push(reportingService.subscribeToReports((reports) => {
          const now = new Date().getTime();
          const recent = reports.find(r => {
            const rTime = r.createdAt?.toDate ? r.createdAt.toDate().getTime() : now;
            return (now - rTime) < 10000; // 10 seconds
          });

          if (recent && recent.status === 'pending') {
            Alert.alert(
              '🚨 Maintenance Alert',
              `${recent.category} problem in ${recent.hallName}.\n\n"${recent.description}"`,
              [{ text: 'View All', onPress: () => navigation.navigate('Maintenance') }, { text: 'Dismiss', style: 'cancel' }]
            );
          }
        }));

        // Tasks subscription to monitor the most urgent pending/incomplete task
        try {
          const tasksRef = collection(db, 'tasks');
          const qTask = query(
            tasksRef,
            where('userId', '==', uid)
          );

          unsubscribers.push(onSnapshot(qTask, (snapshot) => {
            const pendingTasks = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data();
              if (data.status === 'pending') {
                pendingTasks.push({ ...data, id: docSnap.id });
              }
            });

            // Client-side sort by dueTimestamp ascending
            pendingTasks.sort((a, b) => (a.dueTimestamp || 0) - (b.dueTimestamp || 0));

            if (pendingTasks.length > 0) {
              setUrgentTask(pendingTasks[0]);
            } else {
              setUrgentTask(null);
            }
          }, (err) => {
            console.warn('Error reading admin header tasks:', err);
          }));
        } catch (taskErr) {
          console.warn('Tasks listener error:', taskErr);
        }
      } catch (err) {
        console.warn('admin subscribe error', err);
      }
    };
    setupSubscriptions();

    return () => { unsubscribers.forEach(u => u && u()); };
  }, []);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Pulsing scale loop animation
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        })
      ])
    ).start();
  }, []);

  // Dynamic remaining time calculation (1-second precision)
  useEffect(() => {
    if (!urgentTask) {
      setRemainingStr('');
      return;
    }

    const calculateRemaining = () => {
      const now = Date.now();
      const diff = urgentTask.dueTimestamp - now;

      if (diff <= 0) {
        setRemainingStr('Overdue!');
        return;
      }

      const secs = Math.floor(diff / 1000);
      const mins = Math.floor(secs / 60);
      const hours = Math.floor(mins / 60);
      const days = Math.floor(hours / 24);

      if (days > 0) {
        setRemainingStr(`${days}d ${hours % 24}h remaining`);
      } else if (hours > 0) {
        setRemainingStr(`${hours}h ${mins % 60}m remaining`);
      } else if (mins > 0) {
        setRemainingStr(`${mins}m ${secs % 60}s remaining`);
      } else {
        setRemainingStr(`${secs}s remaining`);
      }
    };

    calculateRemaining();
    const interval = setInterval(calculateRemaining, 1000); // Ticks every single second

    return () => clearInterval(interval);
  }, [urgentTask]);

  useEffect(() => {
    setNotifCount((personalUnread || 0) + (roleUnread || 0));
  }, [personalUnread, roleUnread]);

  const onRefresh = async () => {
    setRefreshing(true);
    await checkUserRole();
    setRefreshing(false);
  };

  const checkUserRole = async () => {
    try {
      const currentUser = authService.getCurrentUser();
      if (!currentUser) {
        setUserRole('');
        Alert.alert('Not signed in', 'You must be signed in to access admin features.');
        return;
      }
      const role = await authService.getUserRole(currentUser.uid);
      setUserRole(role || '');
      const profile = await authService.getUserProfile(currentUser.uid);
      setAdminProfile(profile || null);

      const perms = await authService.getUserPermissions(currentUser.uid);
      setPermissions(perms || {});
    } catch (error) {
      console.error('Error checking user role:', error);
    }
  };

  const handleActionPress = (permissionKey, routeName) => {
    if (permissions[permissionKey]) {
      navigation.navigate(routeName);
    } else {
      Alert.alert('Restricted Access', 'You do not have permission to access this module.');
    }
  };

  // Quick action items (Flattened and ordered)
  const quickActions = [
    { title: 'Bookings', subtitle: 'Manage Requests', icon: 'calendar-outline', color: '#117A65', route: 'ManageBookings', permission: 'manage_bookings', badge: 'New' },
    { title: 'Timetable', subtitle: 'Schedule', icon: 'time-outline', color: '#CA6F1E', route: 'TimetableManagement', permission: 'manage_timetable' },
    { title: 'Availability', subtitle: 'Live Status', icon: 'pulse-outline', color: '#1F618D', route: 'VenueAvailability', permission: 'view_dashboard' },
    { title: 'Calendar', subtitle: 'View Schedule', icon: 'calendar-outline', color: '#6C3483', route: 'AdminCalendar', permission: 'view_dashboard' },
    { title: 'Attendance', subtitle: 'Student Report', icon: 'bar-chart-outline', color: '#6C3483', route: 'AttendanceReport', permission: 'view_attendance' },
    { title: 'Fraud Check', subtitle: 'Verify Atten.', icon: 'shield-checkmark-outline', color: '#922B21', route: 'LecturerAttendance', permission: 'view_attendance' },
    { title: 'Lecturer Console', subtitle: 'Mark Attendance & More', icon: 'school-outline', color: '#8B1538', route: 'LecturerDashboard', permission: 'access_lecture_console' },
    { title: 'Courses', subtitle: 'Manage Units', icon: 'book-outline', color: '#0E6251', route: 'ManageCourses', permission: 'manage_courses' },
    { title: 'Degrees', subtitle: 'Programs', icon: 'ribbon-outline', color: '#1A5276', route: 'ManageDegrees', permission: 'manage_degrees' },
    { title: 'Departments', subtitle: 'Faculties', icon: 'layers-outline', color: '#5B2C6F', route: 'ManageDepartments', permission: 'manage_departments' },
    { title: 'Halls', subtitle: 'Add & Edit', icon: 'home-outline', color: '#B7950B', route: 'AddHall', permission: 'manage_halls' },
    { title: 'Pricing', subtitle: 'Hall Charges', icon: 'cash-outline', color: '#D4AF37', route: 'ManagePricing', permission: 'manage_halls' },
    { title: 'Maintenance', subtitle: 'Reports', icon: 'construct-outline', color: '#C0392B', route: 'Maintenance', permission: 'manage_maintenance' },
    { title: 'Users', subtitle: 'Roles & Access', icon: 'people-outline', color: '#1E8449', route: 'AssignRole', permission: 'manage_users' },
    { title: 'Manage Roles', subtitle: 'Permissions', icon: 'key-outline', color: '#7B1113', route: 'ManageRoles', permission: 'manage_users' },
    { title: 'Lecturers', subtitle: 'Staff Mgmt', icon: 'person-outline', color: '#0B5345', route: 'LecturerManagement', permission: 'manage_lecturers' },
    { title: 'Broadcast', subtitle: 'Push Alerts', icon: 'megaphone-outline', color: '#B03A2E', route: 'Broadcast', permission: 'manage_users' },
    { title: 'Holidays', subtitle: 'Academic Cal.', icon: 'calendar-clear-outline', color: '#196F3D', route: 'ManageHolidays', permission: 'manage_holidays' },
    { title: 'Slider', subtitle: 'Home Banner', icon: 'images-outline', color: '#2471A3', route: 'ManageSlider', permission: 'manage_slider' },
  ];

  /* --- Render Helpers --- */

  const renderHeader = () => {
    const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const roleDisplay = adminProfile?.role ? adminProfile.role.replace(/_/g, ' ') : 'Administrator';

    return (
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={[THEME.maroon, '#4A080A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <View style={styles.headerTopRow}>
              <View style={styles.headerLeftParams}>
                <View style={styles.headerLeftTopRow}>
                  <Image source={require('../assets/icon.png')} style={styles.headerLogo} />
                  <View style={styles.dateBadge}>
                    <Text style={styles.dateText}>{today}</Text>
                  </View>
                </View>
                <Text style={styles.greetingText}>Welcome Back,</Text>
                <Text style={styles.userNameText} numberOfLines={1}>
                  {adminProfile?.name || 'Administrator'}
                </Text>
                <View style={styles.roleHeaderBadge}>
                  <Ionicons name="shield-checkmark" size={12} color="#D4AF37" style={{ marginRight: 4 }} />
                  <Text style={styles.roleHeaderText}>{roleDisplay}</Text>
                </View>

              </View>

              <View style={styles.headerRightContainer}>
                <View style={styles.headerIcons}>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => navigation.navigate('Notifications')}
                  >
                    <Ionicons name="notifications-outline" size={20} color="#D4AF37" />
                    {notifCount > 0 && (
                      <View style={styles.notifBadge}>
                        <Text style={styles.notifText}>{notifCount}</Text>
                      </View>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity 
                    onPress={() => navigation.navigate('AdminProfile', { profile: adminProfile })}
                    activeOpacity={0.8}
                  >
                    {adminProfile?.photoURL ? (
                      <Image
                        source={{ uri: adminProfile.photoURL }}
                        style={styles.avatar}
                      />
                    ) : (
                      <View style={[styles.avatar, styles.placeholderAvatar]}>
                        <Text style={styles.avatarText}>
                          {(adminProfile?.name || authService.getCurrentUser()?.email || 'A').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>

                {urgentTask && remainingStr && (
                  <Animated.View style={[styles.badgeOuterWrapper, { transform: [{ scale: pulseAnim }] }]}>
                    <TouchableOpacity
                      style={styles.taskHeaderBadgeAnimated}
                      onPress={() => navigation.navigate('StaffSchedule')}
                      activeOpacity={0.85}
                    >
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.05)', 'rgba(255, 255, 255, 0.12)']}
                        style={styles.taskHeaderBadgeInner}
                      >
                        <View style={styles.countdownRowAnimated}>
                          <Animated.View style={[styles.pulseDotAnimated, { transform: [{ scale: pulseAnim }] }]} />
                          <Text style={styles.timeLeftTextAnimated}>{remainingStr}</Text>
                        </View>
                        <Text style={styles.nextCourseTextAnimated} numberOfLines={1}>
                          {urgentTask.title}
                        </Text>
                        <Text style={styles.nextLabelTextAnimated}>Next Task</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  </Animated.View>
                )}
              </View>
            </View>
          </View>
        </LinearGradient>
      </View>
    );
  };

  if (userRole && userRole !== 'admin' && userRole !== 'board' && Object.keys(permissions).length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={THEME.maroon} />
      </View>
    );
  }

  if (userRole !== 'admin' && userRole !== 'board' && !permissions.view_dashboard) {
    return (
      <View style={styles.centerContainer}>
        <Ionicons name="lock-closed-outline" size={60} color={THEME.maroon} />
        <Text style={styles.accessDeniedTitle}>Access Denied</Text>
        <Text style={styles.accessDeniedText}>You do not have permission to view this page.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={THEME.maroon} />

      {renderHeader()}

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl 
            refreshing={refreshing} 
            onRefresh={onRefresh} 
            tintColor={THEME.maroon} 
            colors={[THEME.maroon]}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 110 }
        ]}
        style={{
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }]
        }}
      >
        <View style={[styles.gridContainer, { paddingHorizontal: 16, marginTop: 15 }]}>
          {quickActions.filter(action => {
            if (action.title === 'Pricing' && userRole !== 'admin') {
              return false;
            }
            return !action.permission || permissions[action.permission];
          }).map((action, actionIdx) => (
            <TouchableOpacity
              key={actionIdx}
              style={styles.card}
              activeOpacity={0.8}
              onPress={() => {
                if (action.permission) handleActionPress(action.permission, action.route);
                else navigation.navigate(action.route);
              }}
            >
              <View style={[styles.cardIconBox, { backgroundColor: action.color + '12' }]}>
                <Ionicons name={action.icon} size={20} color={action.color} />
              </View>
              <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit>{action.title}</Text>
              {action.badge && (
                <View style={styles.badgeContainer}>
                  <Text style={styles.badgeLabel}>{action.badge}</Text>
                </View>
              )}
            </TouchableOpacity>
          ))}
        </View>
      </Animated.ScrollView>
      <CollaborateFAB />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFC',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFC'
  },

  /* Header Styles */
  headerContainer: {
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 5,
  },
  headerGradient: {
    paddingTop: Platform.OS === 'ios' ? 44 : 28,
    paddingBottom: 14,
    paddingHorizontal: 20,
  },
  headerContent: {
    flexDirection: 'column',
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeftParams: {
    flex: 1,
    paddingRight: 12,
  },
  headerLeftTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  headerLogo: {
    width: 42,
    height: 42,
    borderRadius: 8,
    resizeMode: 'contain',
  },
  dateBadge: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)'
  },
  dateText: {
    color: '#D4AF37',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  greetingText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  userNameText: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  roleHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    backgroundColor: 'rgba(212,175,55,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.25)',
  },
  roleHeaderText: {
    color: '#D4AF37',
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  taskHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-start',
    borderWidth: 0.5,
    borderColor: 'rgba(212, 175, 55, 0.4)',
  },
  taskHeaderText: {
    color: '#FFF',
    fontSize: 9.5,
    fontWeight: 'bold',
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.25)',
  },
  notifBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#E74C3C',
    borderRadius: 9,
    width: 15,
    height: 15,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#7B1113',
  },
  notifText: { color: '#FFF', fontSize: 8, fontWeight: 'bold' },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: '#D4AF37',
  },
  placeholderAvatar: {
    backgroundColor: 'rgba(212,175,55,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#D4AF37',
  },

  /* Scroll Content */
  scrollContent: {
    paddingTop: 16,
  },

  /* Categories & Grid */
  sectionContainer: {
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  categoryIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E293B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  categoryDesc: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  card: {
    width: '23%',
    backgroundColor: '#FFF',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 4,
    marginBottom: 12,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.03)',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    position: 'relative',
  },
  disabledCard: {
    backgroundColor: '#F8FAFC',
    borderColor: '#EEF2F5',
    opacity: 0.75,
  },
  cardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155', // Slate 700
    marginTop: 6,
    textAlign: 'center',
  },
  lockOverlay: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
  badgeContainer: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#7B1113',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeLabel: {
    color: '#FFF',
    fontSize: 8,
    fontWeight: 'bold',
  },

  /* Errors */
  accessDeniedTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: THEME.maroon,
    marginTop: 12,
  },
  accessDeniedText: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 6,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  headerRightContainer: {
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
  },
  badgeOuterWrapper: {
    alignSelf: 'flex-end', 
    marginTop: 10,
  },
  taskHeaderBadgeAnimated: {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    minWidth: 120,
    maxWidth: 150,
    overflow: 'hidden',
  },
  taskHeaderBadgeInner: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  countdownRowAnimated: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  pulseDotAnimated: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  timeLeftTextAnimated: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  nextCourseTextAnimated: {
    color: '#D4AF37',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 2,
  },
  nextLabelTextAnimated: {
    color: 'rgba(255, 255, 255, 0.4)',
    fontSize: 8,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
});

export default AdminScreen;
