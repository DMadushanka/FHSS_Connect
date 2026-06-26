import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Image,
  Platform,
  StatusBar as RNStatusBar
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const AboutScreen = () => {
  const navigation = useNavigation();

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Premium Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#4a080a']}
          style={styles.headerGradient}
        >
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>About App</Text>
            <View style={{ width: 40 }} />
          </View>

          <View style={styles.appSummary}>
            <Image 
              source={require('../assets/icon.png')} 
              style={styles.appLogo} 
            />
            <View style={styles.appInfo}>
              <Text style={styles.appName}>FHSS Connect</Text>
              <Text style={styles.appVersion}>Version 2.1.0 (Build 2026.05)</Text>
            </View>
          </View>
        </LinearGradient>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Description Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Application Purpose</Text>
          <Text style={styles.descriptionText}>
            FHSS Connect is the official digital infrastructure platform for the Faculty of Humanities and Social Sciences (FHSS) at the University of Sri Jayewardenepura. 
            Designed to bridge the gap between students, lecturers, and academic administration, the app streamlines facility management and academic scheduling.
          </Text>
        </View>

        {/* Features Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Key Features</Text>
          
          <View style={styles.featureRow}>
            <View style={styles.featureIconBg}>
              <Ionicons name="calendar" size={18} color="#7B1113" />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Smart Timetabling</Text>
              <Text style={styles.featureDesc}>Real-time personalized schedules with instant cancellation and reschedule alerts.</Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.featureIconBg}>
              <Ionicons name="business" size={18} color="#7B1113" />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Venue Management</Text>
              <Text style={styles.featureDesc}>Efficient hall booking and availability tracking across the entire faculty campus.</Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.featureIconBg}>
              <Ionicons name="finger-print" size={18} color="#7B1113" />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Digital Attendance</Text>
              <Text style={styles.featureDesc}>Secure, location-verified attendance tracking for both students and lecturers.</Text>
            </View>
          </View>
        </View>

        {/* Developer / University Info */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Affiliation</Text>
          <View style={styles.affiliationRow}>
            <Image 
              source={require('../assets/usjplogo.png')} 
              style={styles.mandalaLogo} 
            />
            <View style={styles.affiliationText}>
              <Text style={styles.uniName}>University of Sri Jayewardenepura</Text>
              <Text style={styles.facultyName}>Faculty of Humanities and Social Sciences</Text>
              <Text style={styles.copyright}>© 2026 All Rights Reserved.</Text>
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Developed for FHSS Academic Hub</Text>
          <Text style={styles.footerText}>Ensuring Excellence in Education</Text>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FB'
  },
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 180 : 210,
  },
  headerGradient: {
    flex: 1,
    paddingTop: Platform.OS === 'ios' ? 50 : 40,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerTitle: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  appLogo: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: '#FFF',
  },
  appInfo: {
    marginLeft: 20,
  },
  appName: {
    color: '#FFF',
    fontSize: 26,
    fontWeight: '900',
  },
  appVersion: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#333',
    marginBottom: 15,
    letterSpacing: 0.3,
  },
  descriptionText: {
    fontSize: 14,
    color: '#555',
    lineHeight: 22,
    textAlign: 'justify',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  featureIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFF1F1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 15,
    marginTop: 2,
  },
  featureText: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#333',
    marginBottom: 4,
  },
  featureDesc: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
  },
  affiliationRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mandalaLogo: {
    width: 50,
    height: 50,
    resizeMode: 'contain',
  },
  affiliationText: {
    flex: 1,
    marginLeft: 15,
  },
  uniName: {
    fontSize: 13,
    fontWeight: '900',
    color: '#333',
  },
  facultyName: {
    fontSize: 11,
    color: '#666',
    fontWeight: '600',
    marginTop: 2,
  },
  copyright: {
    fontSize: 10,
    color: '#999',
    marginTop: 5,
  },
  footer: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  footerText: {
    fontSize: 11,
    color: '#BBB',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  }
});

export default AboutScreen;
