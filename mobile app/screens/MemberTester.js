import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  Dimensions,
  TouchableOpacity,
  StatusBar,
  Platform,
  ActivityIndicator,
  Modal,
  ImageBackground,
  Alert,
  KeyboardAvoidingView,
  TextInput,
  Linking,
  Animated,
  Easing,
} from 'react-native';
import { getSliderImages, hallService, reportingService, subscribeToNotificationsForUser, subscribeToNotificationsForRole } from '../services/firestoreService';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../constants/Theme';
import { LinearGradient } from 'expo-linear-gradient';

const { width } = Dimensions.get('window');
const SLIDER_WIDTH = width * 0.94;

export default function MemberTester() {
  const navigation = useNavigation();
  const [userName, setUserName] = useState('Admin (Demo)');
  const [userDegree, setUserDegree] = useState('USJ Administrator Account');
  const [profileInitial, setProfileInitial] = useState('A');
  const [slider, setSlider] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const scrollRef = useRef(null);
  const [greeting, setGreeting] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  // Performance & UI
  const [loading, setLoading] = useState(true);

  // Header Animations
  const headerFade = useRef(new Animated.Value(0)).current;
  const headerSlide = useRef(new Animated.Value(20)).current;
  const logoRotate = useRef(new Animated.Value(0)).current;
  const logoRotateCounter = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Reporting State
  const [showReportModal, setShowReportModal] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [halls, setHalls] = useState([]);
  const [selectedHall, setSelectedHall] = useState('');
  const [reportCategory, setReportCategory] = useState('');
  const [reportDesc, setReportDesc] = useState('');
  const reportCategories = ['Fan', 'AC', 'Multimedia', 'Furniture', 'Other'];

  useEffect(() => {
    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour < 12) setGreeting('Good Morning');
      else if (hour < 17) setGreeting('Good Afternoon');
      else setGreeting('Good Evening');

      Animated.parallel([
        Animated.timing(headerFade, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(headerSlide, { toValue: 0, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      ]).start();

      Animated.loop(
        Animated.timing(logoRotate, { toValue: 1, duration: 15000, easing: Easing.linear, useNativeDriver: true })
      ).start();

      Animated.loop(
        Animated.timing(logoRotateCounter, { toValue: 1, duration: 22000, easing: Easing.linear, useNativeDriver: true })
      ).start();
    };
    updateGreeting();

    const loadData = async () => {
      try {
        const imgs = await getSliderImages();
        setSlider(imgs || []);

        const user = authService.getCurrentUser();
        if (user) {
          const p = await authService.getUserProfile(user.uid);
          if (p) {
            setUserName(`${p.name || 'Admin'} (Demo)`);
            setProfileInitial((p.name || 'A').charAt(0).toUpperCase());
          }
        }
      } catch (e) {
        console.warn('Demo load error', e);
      } finally {
        setLoading(false);
      }
    };

    loadData();

    const ticker = setInterval(() => {
      if (slider.length <= 1) return;
      const next = (currentIndex + 1) % slider.length;
      setCurrentIndex(next);
      scrollRef.current?.scrollTo({ x: next * (SLIDER_WIDTH + 10), animated: true });
    }, 6000);

    return () => clearInterval(ticker);
  }, [currentIndex, slider.length]);

  const handleOpenReport = async () => {
    setShowReportModal(true);
    try {
      const h = await hallService.getAllHalls();
      setHalls(h || []);
    } catch (e) { }
  };

  const submitReport = () => {
    Alert.alert('Demo Mode', 'Reporting functionality is active for testing. In reality, this would submit a report to maintenance.');
    setShowReportModal(false);
  };

  const ServiceCard = ({ icon, title, target, color, subTitle }) => (
    <TouchableOpacity
      style={styles.quickAccessCard}
      onPress={() => navigation.navigate(target)}
      activeOpacity={0.8}
    >
      <View style={[styles.quickAccessIconWrap, { backgroundColor: color + '15' }]}>
        <Ionicons name={icon} size={28} color={color} />
      </View>
      <View>
        <Text style={styles.quickAccessTitle}>{title}</Text>
        <Text style={styles.quickAccessSubTitle}>{subTitle || 'Access now'}</Text>
      </View>
    </TouchableOpacity>
  );

  const StatCard = ({ icon, value, label }) => (
    <View style={styles.statCard}>
      <View style={styles.statIconCircle}>
        <Ionicons name={icon} size={18} color={THEME.gold} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={THEME.maroon} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Demo Badge Overlay */}
      <View style={styles.demoBadge}>
        <LinearGradient colors={['#FFD700', '#FFA500']} style={styles.demoGradient}>
          <Ionicons name="flask" size={14} color="#000" style={{ marginRight: 5 }} />
          <Text style={styles.demoText}>DEVELOPER DEMO MODE</Text>
        </LinearGradient>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {/* Header replicated from MemberHome */}
        <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.headerSection}>
          <View style={styles.topBar}>
            <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={26} color="#FFF" />
            </TouchableOpacity>
            <View style={styles.topRightActions}>
              <View style={styles.iconBtn}>
                <Ionicons name="notifications-outline" size={24} color="#FFF" />
              </View>
              <View style={styles.profileBtn}>
                <Text style={styles.profileInitialText}>{profileInitial}</Text>
              </View>
            </View>
          </View>

          <View style={styles.userInfoSection}>
            <Text style={styles.greetingText}>{greeting},</Text>
            <Text style={styles.userNameText}>{userName}</Text>
            <Text style={styles.deptText}>{userDegree}</Text>
          </View>

          <View style={styles.statsRow}>
            <StatCard icon="book" value="15" label="Courses" />
            <StatCard icon="trending-up" value="4.2" label="GPA" />
            <StatCard icon="analytics-outline" value="92%" label="Attendance" />
            <StatCard icon="medal" value="120" label="Credits" />
          </View>
        </LinearGradient>

        {/* Hero Slider replicated */}
        <View style={styles.heroSection}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled={false}
            showsHorizontalScrollIndicator={false}
            snapToInterval={SLIDER_WIDTH + 14}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 20 }}
          >
            {slider.map((item) => (
              <View key={item.id} style={styles.heroCard}>
                <Image source={{ uri: item.imageUrl }} style={styles.heroImg} />
                <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} style={styles.heroGrad}>
                  <View style={styles.heroContent}>
                    <Text style={styles.heroTitle}>{item.title}</Text>
                    <Text style={styles.heroSubTitle}>{item.subtitle || "University Updates"}</Text>
                  </View>
                </LinearGradient>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Quick Access Grid */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionHeaderTitle}>Main Functions Preview</Text>
          <View style={styles.quickAccessGrid}>
            <ServiceCard icon="calendar" title="Timetable" target="Timetable" color={THEME.maroon} subTitle="Visual schedule" />
            <ServiceCard icon="location" title="Venues" target="HallList" color="#FFB703" subTitle="Booking list" />
            <ServiceCard icon="person" title="Profile" target="Profile" color="#4A080A" subTitle="Member data" />
            <ServiceCard icon="notifications" title="Inbox" target="Notifications" color="#1565C0" subTitle="Staff alerts" />
          </View>
        </View>

        {/* Action Example */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionHeaderTitle}>Interactive Components</Text>
          <TouchableOpacity style={styles.classCard} onPress={handleOpenReport}>
            <View style={[styles.classIconBrand, { backgroundColor: THEME.maroon }]}>
              <Ionicons name="construct" size={24} color="#FFF" />
            </View>
            <View style={styles.classInfo}>
              <Text style={styles.className}>Facility Maintenance</Text>
              <Text style={styles.classDetails}>Click to test reporting modal</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#CCC" />
          </TouchableOpacity>
        </View>

        <View style={[styles.sectionContainer, { marginTop: 10 }]}>
          <Text style={styles.demoFooter}>Testing Area Only - Real Data Interaction</Text>
        </View>

      </ScrollView>

      {/* Replicated Reporting Modal */}
      <Modal visible={showReportModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setShowReportModal(false)} />
          <View style={styles.reportModalContainer}>
            <View style={styles.reportModalHeader}>
              <Text style={styles.reportModalTitle}>Demo: Report Issue</Text>
              <TouchableOpacity onPress={() => setShowReportModal(false)}>
                <Ionicons name="close-circle" size={28} color="#333" />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 20 }}>
              <Text style={styles.inputLabel}>Facility/Hall</Text>
              <View style={styles.dummyInput}><Text style={{ color: '#888' }}>Testing Hall Selector...</Text></View>
              <Text style={styles.inputLabel}>Describe Maintenance Need</Text>
              <TextInput style={styles.textArea} placeholder="Enter test feedback..." multiline numberOfLines={3} />
              <TouchableOpacity style={styles.submitBtn} onPress={submitReport}>
                <Text style={styles.submitBtnText}>Submit Demo Report</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Demo Badge
  demoBadge: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : 35,
    alignSelf: 'center',
    zIndex: 100,
  },
  demoGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 5,
    borderRadius: 20,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  demoText: { color: '#000', fontSize: 10, fontWeight: '900', letterSpacing: 1 },

  // Header
  headerSection: {
    paddingTop: Platform.OS === 'ios' ? 60 : 50,
    paddingBottom: 40,
    borderBottomLeftRadius: 35,
    borderBottomRightRadius: 35,
    paddingHorizontal: 22,
  },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 25 },
  backBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  topRightActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  profileBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: THEME.gold, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' },
  profileInitialText: { color: THEME.maroonDeep, fontSize: 20, fontWeight: '900' },

  userInfoSection: { marginBottom: 25 },
  greetingText: { color: THEME.gold, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  userNameText: { color: '#FFF', fontSize: 28, fontWeight: '900' },
  deptText: { color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: '500' },

  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statCard: { width: width * 0.20, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 18, padding: 10, alignItems: 'center' },
  statIconCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.2)', justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  statValue: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  statLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },

  // Hero Area
  heroSection: { marginTop: -25, paddingBottom: 25 },
  heroCard: { width: SLIDER_WIDTH, height: 200, borderRadius: 30, marginRight: 14, overflow: 'hidden', elevation: 8 },
  heroImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  heroGrad: { ...StyleSheet.absoluteFillObject, padding: 25, justifyContent: 'flex-end' },
  heroTitle: { color: '#FFF', fontSize: 22, fontWeight: 'bold' },
  heroSubTitle: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },

  // Sections
  sectionContainer: { paddingHorizontal: 22, marginBottom: 25 },
  sectionHeaderTitle: { fontSize: 18, fontWeight: '900', color: '#1A1A1A', marginBottom: 15 },
  quickAccessGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  quickAccessCard: { width: (width - 56) / 2, backgroundColor: '#FFF', padding: 16, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 12, elevation: 4 },
  quickAccessIconWrap: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  quickAccessTitle: { fontSize: 14, fontWeight: '800', color: '#333' },
  quickAccessSubTitle: { fontSize: 10, color: '#999' },

  // Class Card Look
  classCard: { backgroundColor: '#FFF', borderRadius: 24, padding: 18, flexDirection: 'row', alignItems: 'center', elevation: 4 },
  classIconBrand: { width: 50, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  classInfo: { flex: 1, marginLeft: 15 },
  className: { fontSize: 16, fontWeight: '800', color: '#333' },
  classDetails: { fontSize: 13, color: '#666', marginTop: 2 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  reportModalContainer: { backgroundColor: '#FFF', borderTopLeftRadius: 40, borderTopRightRadius: 40, paddingBottom: 40 },
  reportModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 25, borderBottomWidth: 1, borderBottomColor: '#EEE' },
  reportModalTitle: { fontSize: 20, fontWeight: '900', color: THEME.maroon },
  inputLabel: { fontSize: 14, fontWeight: '700', color: '#666', marginTop: 15, marginBottom: 8 },
  dummyInput: { backgroundColor: '#F8F8F8', padding: 15, borderRadius: 15, borderWidth: 1, borderColor: '#EEE' },
  textArea: { backgroundColor: '#F8F8F8', borderRadius: 15, padding: 15, minHeight: 100, borderWidth: 1, borderColor: '#EEE' },
  submitBtn: { backgroundColor: THEME.maroon, padding: 18, borderRadius: 18, marginTop: 20, alignItems: 'center' },
  submitBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  demoFooter: { textAlign: 'center', color: '#BBB', fontSize: 12, fontStyle: 'italic' }
});
