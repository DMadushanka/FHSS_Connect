import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Dimensions,
  Image,
  ScrollView,
  Platform,
  StatusBar as RNStatusBar,
  ActivityIndicator
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { authService } from '../services/authService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const AdminProfile = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const passedProfile = route.params?.profile;

  const [profile, setProfile] = useState(passedProfile || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const currentUser = authService.getCurrentUser();
        if (!passedProfile && currentUser) {
          const p = await authService.getUserProfile(currentUser.uid);
          setProfile(p || {
            name: currentUser.displayName || '',
            email: currentUser.email || '',
            role: 'Admin'
          });
        }
      } catch (err) {
        console.error('Error loading profile', err);
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, [passedProfile]);

  const handleLogout = async () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await authService.signOut();
            } catch (error) {
              console.error('Logout error', error);
              Alert.alert('Error', 'Failed to log out.');
            }
          }
        },
      ]
    );
  };

  const initial = (profile && profile.name && profile.name.length > 0)
    ? profile.name.charAt(0).toUpperCase()
    : (profile && profile.email ? profile.email.charAt(0).toUpperCase() : '?');

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#7B1113" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Modern Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#4a080a']}
          style={styles.headerGradient}
        >
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Admin Profile</Text>
            <TouchableOpacity 
              style={styles.headerActionBtn} 
              onPress={() => navigation.navigate('NotificationSettings')}
            >
              <Ionicons name="settings-outline" size={22} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={styles.profileSummary}>
            <View style={styles.avatarWrapper}>
              <LinearGradient colors={['#FFD700', '#B8860B']} style={styles.avatarLarge}>
                <Text style={styles.avatarTextLarge}>{initial}</Text>
              </LinearGradient>

            </View>
            <View style={styles.nameSection}>
              <Text style={styles.profileName}>{profile?.name || 'Administrator'}</Text>
              <View style={styles.roleTag}>
                <Ionicons name="shield-checkmark" size={12} color="#FFD700" />
                <Text style={styles.roleTagText}>
                  {profile?.roles 
                    ? profile.roles.map(r => r.replace(/_/g, ' ')).join(' & ').toUpperCase() 
                    : (profile?.role || 'Admin').replace(/_/g, ' ').toUpperCase()}
                </Text>
              </View>
            </View>
          </View>
        </LinearGradient>
      </View>

      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
        bounces={true}
      >
        {/* Personal Details Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="person" size={18} color="#7B1113" />
            <Text style={styles.sectionHeaderText}>Account Information</Text>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailIconBg}>
              <Ionicons name="mail" size={16} color="#7B1113" />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>Email Address</Text>
              <Text style={styles.detailValue}>{profile?.email || '-'}</Text>
            </View>
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailIconBg}>
              <Ionicons name="call" size={16} color="#7B1113" />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>Phone Number</Text>
              <Text style={styles.detailValue}>{profile?.phone || 'Not provided'}</Text>
            </View>
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailIconBg}>
              <Ionicons name="business" size={16} color="#7B1113" />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>Organization Unit</Text>
              <Text style={styles.detailValue}>{profile?.department || 'Administration'}</Text>
            </View>
          </View>
        </View>

        {/* Account Settings Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="options" size={18} color="#7B1113" />
            <Text style={styles.sectionHeaderText}>System Preferences</Text>
          </View>

          <TouchableOpacity style={styles.menuLink} onPress={() => Alert.alert('Privacy', 'System-wide privacy settings are managed by the lead developer.')}>
            <View style={[styles.detailIconBg, { backgroundColor: '#f0f0f0' }]}>
              <Ionicons name="lock-closed" size={16} color="#555" />
            </View>
            <Text style={styles.menuLinkText}>Privacy & Security</Text>
            <Ionicons name="chevron-forward" size={18} color="#ccc" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuLink} onPress={() => navigation.navigate('About')}>
            <View style={[styles.detailIconBg, { backgroundColor: '#f0f0f0' }]}>
              <Ionicons name="information-circle" size={16} color="#555" />
            </View>
            <Text style={styles.menuLinkText}>About Application</Text>
            <Ionicons name="chevron-forward" size={18} color="#ccc" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <LinearGradient
            colors={['#7B1113', '#a31a1a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.logoutGradient}
          >
            <Ionicons name="power" size={20} color="#FFF" />
            <Text style={styles.logoutBtnText}>Sign Out Securely</Text>
          </LinearGradient>
        </TouchableOpacity>

        <View style={{ height: 50 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FB'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF'
  },
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 220 : 250,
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
    marginBottom: 25,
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
  headerActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileSummary: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarLarge: {
    width: 90,
    height: 90,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  avatarTextLarge: {
    fontSize: 40,
    fontWeight: '900',
    color: '#FFF',
  },

  nameSection: {
    marginLeft: 20,
    flex: 1,
  },
  profileName: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 6,
  },
  roleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  roleTagText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: 'bold',
    marginLeft: 6,
    letterSpacing: 0.5,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  sectionCard: {
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  sectionHeaderText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#333',
    marginLeft: 10,
    letterSpacing: 0.3,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailIconBg: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#FDF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTextContent: {
    marginLeft: 15,
    flex: 1,
  },
  detailLabel: {
    fontSize: 11,
    color: '#888',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 15,
    color: '#333',
    fontWeight: '700',
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F1F3F5',
    marginVertical: 15,
    marginLeft: 51,
  },
  menuLink: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  menuLinkText: {
    flex: 1,
    fontSize: 15,
    color: '#444',
    fontWeight: '600',
    marginLeft: 15,
  },
  logoutButton: {
    marginTop: 10,
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#7B1113',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
  },
  logoutGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 12,
  },
  logoutBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});

export default AdminProfile;
