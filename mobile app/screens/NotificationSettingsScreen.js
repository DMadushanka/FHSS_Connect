import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar as RNStatusBar,
  Modal,
  FlatList
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { notificationService } from '../services/notificationService';
import { timetableService, holidayService } from '../services/firestoreService';
import { personalMarkerService } from '../services/personalMarkerService';
import { courseService } from '../services/firestoreService';

const NotificationSettingsScreen = () => {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(true);
  const [timeModalVisible, setTimeModalVisible] = useState(false);
  const [morningTimeModalVisible, setMorningTimeModalVisible] = useState(false);
  
  const [settings, setSettings] = useState({
    lectureCancellations: true,
    rescheduledLectures: true,
    extraLectures: true,
    hallBookings: true,
    systemAnnouncements: true,
    attendanceAlerts: true,
    holidayReminders: true,
    poyaReminders: true,
    lectureReminders: true,
    lectureReminderTime: 5,
    dailyScheduleReminder: true,
    dailyScheduleTime: '07:00 AM'
  });

  const reminderOptions = [
    { label: 'At start time', value: 0 },
    { label: '5 minutes before', value: 5 },
    { label: '10 minutes before', value: 10 },
    { label: '15 minutes before', value: 15 },
    { label: '30 minutes before', value: 30 },
    { label: '1 hour before', value: 60 },
  ];

  const morningTimeOptions = [
    '05:00 AM', '05:30 AM', '06:00 AM', '06:30 AM', '07:00 AM', 
    '07:30 AM', '08:00 AM', '08:30 AM', '09:00 AM'
  ];

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const user = authService.getCurrentUser();
        if (user) {
          const profile = await authService.getUserProfile(user.uid);
          if (profile && profile.notificationSettings) {
            setSettings({
              ...settings,
              ...profile.notificationSettings
            });
          }
        }
        
        // Check system level permission
        const status = await notificationService.checkPermissionStatus();
        setPermissionGranted(status);
      } catch (error) {
        console.error('Error loading notification settings:', error);
      } finally {
        setLoading(false);
      }
    };
    loadSettings();
  }, []);

  const toggleSetting = (key) => {
    setSettings(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const user = authService.getCurrentUser();
      if (user) {
        await authService.updateUserProfile(user.uid, {
          notificationSettings: settings
        });

        // Trigger immediate sync of reminders with new settings
        try {
          await notificationService.syncRemindersForUser(user.uid);
        } catch (syncErr) {
          console.warn('Silent failure during reminder sync after settings update:', syncErr);
        }

        Alert.alert('Success', 'Notification preferences updated and reminders rescheduled.');
      }
    } catch (error) {
      console.error('Error saving settings:', error);
      Alert.alert('Error', 'Failed to save preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  };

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

      {/* Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#4a080a']}
          style={styles.headerGradient}
        >
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Notifications</Text>
            <TouchableOpacity 
              style={[styles.saveBtn, saving && { opacity: 0.7 }]} 
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text style={styles.saveBtnText}>Save</Text>
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.headerInfo}>
            <Ionicons name="notifications-outline" size={32} color="rgba(255,255,255,0.8)" />
            <Text style={styles.headerSubtitle}>Customize how you want to be notified about faculty activities.</Text>
          </View>
        </LinearGradient>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {!permissionGranted && (
          <TouchableOpacity 
            style={styles.permissionWarning}
            onPress={async () => {
              const user = authService.getCurrentUser();
              const result = await notificationService.registerForPushNotificationsAsync(user?.uid);
              if (result) setPermissionGranted(true);
              else Alert.alert('Permission Required', 'Please enable notifications in your phone settings to receive updates.');
            }}
          >
            <View style={styles.warningIconCircle}>
              <Ionicons name="notifications-off" size={20} color="#FFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.warningTitle}>Notifications are disabled</Text>
              <Text style={styles.warningText}>You won't receive any alerts on this device. Tap to enable.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        )}
        
        {/* Academic Notifications */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Academic Updates</Text>
          
          <SettingItem 
            icon="close-circle-outline" 
            title="Lecture Cancellations" 
            description="Get notified immediately when a lecture is cancelled."
            value={settings.lectureCancellations}
            onToggle={() => toggleSetting('lectureCancellations')}
          />
          
          <View style={styles.rowDivider} />
          
          <SettingItem 
            icon="refresh-circle-outline" 
            title="Rescheduled Lectures" 
            description="Notifications for changes in lecture times or venues."
            value={settings.rescheduledLectures}
            onToggle={() => toggleSetting('rescheduledLectures')}
          />
          
          <View style={styles.rowDivider} />
          
          <SettingItem 
            icon="add-circle-outline" 
            title="Extra Lectures" 
            description="Alerts for additional lectures scheduled for your courses."
            value={settings.extraLectures}
            onToggle={() => toggleSetting('extraLectures')}
          />
        </View>

        {/* Reminders Section */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Smart Reminders</Text>
          
          <SettingItem 
            icon="sunny-outline" 
            title="Daily Schedule Summary" 
            description="Get a morning briefing of your full daily timetable."
            value={settings.dailyScheduleReminder}
            onToggle={() => toggleSetting('dailyScheduleReminder')}
          />

          {settings.dailyScheduleReminder && (
            <TouchableOpacity 
              style={styles.timeSelector} 
              onPress={() => setMorningTimeModalVisible(true)}
            >
              <Text style={styles.timeSelectorLabel}>Briefing Time</Text>
              <View style={styles.timeValueBox}>
                <Text style={styles.timeValueText}>{settings.dailyScheduleTime}</Text>
                <Ionicons name="chevron-down" size={16} color="#7B1113" />
              </View>
            </TouchableOpacity>
          )}

          <View style={styles.rowDivider} />

          <SettingItem 
            icon="alarm-outline" 
            title="Lecture Reminders" 
            description="Get a reminder before your lectures start."
            value={settings.lectureReminders}
            onToggle={() => toggleSetting('lectureReminders')}
          />

          {settings.lectureReminders && (
            <TouchableOpacity 
              style={styles.timeSelector} 
              onPress={() => setTimeModalVisible(true)}
            >
              <Text style={styles.timeSelectorLabel}>Reminder Time</Text>
              <View style={styles.timeValueBox}>
                <Text style={styles.timeValueText}>
                  {reminderOptions.find(o => o.value === settings.lectureReminderTime)?.label}
                </Text>
                <Ionicons name="chevron-down" size={16} color="#7B1113" />
              </View>
            </TouchableOpacity>
          )}
          
          <View style={styles.rowDivider} />
          
          <SettingItem 
            icon="calendar-outline" 
            title="Holiday Reminders" 
            description="Get notified about upcoming faculty holidays and breaks."
            value={settings.holidayReminders}
            onToggle={() => toggleSetting('holidayReminders')}
          />
          {/* Poya Day Reminders Toggle */}
          <View style={styles.rowDivider} />
          <SettingItem 
            icon="moon-outline" 
            title="Poya Day Reminders" 
            description="Receive reminders for Poya (full moon) days. Turn off to suppress false alerts." 
            value={settings.poyaReminders}
            onToggle={() => toggleSetting('poyaReminders')}
          />
        </View>

        {/* Operational Notifications */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Facility & Attendance</Text>
          
          <SettingItem 
            icon="business-outline" 
            title="Hall Bookings" 
            description="Updates regarding your venue reservation requests."
            value={settings.hallBookings}
            onToggle={() => toggleSetting('hallBookings')}
          />
          
          <View style={styles.rowDivider} />
          
          <SettingItem 
            icon="finger-print-outline" 
            title="Attendance Alerts" 
            description="Reminders to mark attendance during lecture sessions."
            value={settings.attendanceAlerts}
            onToggle={() => toggleSetting('attendanceAlerts')}
          />
        </View>

        {/* General Notifications */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>General</Text>
          
          <SettingItem 
            icon="megaphone-outline" 
            title="System Announcements" 
            description="Important news and updates from faculty administration."
            value={settings.systemAnnouncements}
            onToggle={() => toggleSetting('systemAnnouncements')}
          />
        </View>

        {/* Diagnostics & Testing */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Testing & Diagnostics</Text>
          <TouchableOpacity 
            style={styles.testBtn}
            onPress={async () => {
              try {
                const success = await notificationService.scheduleTestHolidayReminder();
                if (success) {
                  Alert.alert('Scheduled', 'A test Poya Day reminder has been scheduled for 5 seconds from now. Please close or lock your device to see it.');
                } else {
                  Alert.alert('Error', 'Failed to schedule test reminder.');
                }
              } catch (err) {
                Alert.alert('Error', err.message);
              }
            }}
          >
            <Ionicons name="bug-outline" size={20} color="#FFF" style={{ marginRight: 10 }} />
            <Text style={styles.testBtnText}>Send Test Poya Day Reminder (5s)</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoBox}>
          <Ionicons name="information-circle" size={20} color="#7B1113" />
          <Text style={styles.infoText}>
            Push notifications help you stay updated with real-time academic changes. Disabling them might cause you to miss important schedule updates.
          </Text>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Pre-Lecture Time Selection Modal */}
      <Modal
        visible={timeModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setTimeModalVisible(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setTimeModalVisible(false)}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Reminder Time</Text>
              <TouchableOpacity onPress={() => setTimeModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={reminderOptions}
              keyExtractor={(item) => item.value.toString()}
              renderItem={({ item }) => (
                <TouchableOpacity 
                  style={[
                    styles.optionItem, 
                    settings.lectureReminderTime === item.value && styles.optionItemActive
                  ]}
                  onPress={() => {
                    setSettings(prev => ({ ...prev, lectureReminderTime: item.value }));
                    setTimeModalVisible(false);
                  }}
                >
                  <Text style={[
                    styles.optionText,
                    settings.lectureReminderTime === item.value && styles.optionTextActive
                  ]}>
                    {item.label}
                  </Text>
                  {settings.lectureReminderTime === item.value && (
                    <Ionicons name="checkmark-circle" size={20} color="#7B1113" />
                  )}
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Morning Briefing Time Modal */}
      <Modal
        visible={morningTimeModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setMorningTimeModalVisible(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setMorningTimeModalVisible(false)}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Briefing Time</Text>
              <TouchableOpacity onPress={() => setMorningTimeModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={morningTimeOptions}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <TouchableOpacity 
                  style={[
                    styles.optionItem, 
                    settings.dailyScheduleTime === item && styles.optionItemActive
                  ]}
                  onPress={() => {
                    setSettings(prev => ({ ...prev, dailyScheduleTime: item }));
                    setMorningTimeModalVisible(false);
                  }}
                >
                  <Text style={[
                    styles.optionText,
                    settings.dailyScheduleTime === item && styles.optionTextActive
                  ]}>
                    {item}
                  </Text>
                  {settings.dailyScheduleTime === item && (
                    <Ionicons name="checkmark-circle" size={20} color="#7B1113" />
                  )}
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const SettingItem = ({ icon, title, description, value, onToggle }) => (
  <View style={styles.settingRow}>
    <View style={styles.settingIconBg}>
      <Ionicons name={icon} size={20} color="#7B1113" />
    </View>
    <View style={styles.settingTextContent}>
      <Text style={styles.settingTitle}>{title}</Text>
      <Text style={styles.settingDescription}>{description}</Text>
    </View>
    <Switch
      trackColor={{ false: '#D1D1D1', true: '#7B1113' }}
      thumbColor={Platform.OS === 'ios' ? '#FFFFFF' : (value ? '#D4AF37' : '#F4F3F4')}
      ios_backgroundColor="#D1D1D1"
      onValueChange={onToggle}
      value={value}
    />
  </View>
);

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
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 160 : 190,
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
  saveBtn: {
    backgroundColor: '#D4AF37',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 12,
    elevation: 4,
  },
  saveBtnText: {
    color: '#4A080A',
    fontWeight: '900',
    fontSize: 14,
  },
  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 40,
  },
  headerSubtitle: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 15,
    lineHeight: 18,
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
    shadowOpacity: 0.05,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#7B1113',
    marginBottom: 20,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingIconBg: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFF1F1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 15,
  },
  settingTextContent: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#333',
    marginBottom: 2,
  },
  settingDescription: {
    fontSize: 12,
    color: '#777',
    lineHeight: 16,
    paddingRight: 10,
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F5F5F5',
    marginVertical: 15,
  },
  timeSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 15,
    paddingLeft: 55,
  },
  timeSelectorLabel: {
    fontSize: 14,
    color: '#555',
    fontWeight: '600',
  },
  timeValueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FB',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  timeValueText: {
    fontSize: 13,
    color: '#7B1113',
    fontWeight: '700',
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: '#FFF9E6',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#FFEBB3',
    gap: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: '#856404',
    lineHeight: 18,
    fontWeight: '500',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFF',
    width: '100%',
    borderRadius: 24,
    padding: 20,
    maxHeight: '60%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#333',
  },
  optionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 5,
  },
  optionItemActive: {
    backgroundColor: '#FFF1F1',
  },
  optionText: {
    fontSize: 15,
    color: '#555',
    fontWeight: '600',
  },
  optionTextActive: {
    color: '#7B1113',
    fontWeight: '700',
  },
  permissionWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E74C3C',
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    gap: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  warningIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  warningTitle: {
    color: '#FFF',
    fontWeight: '800',
    fontSize: 14,
  },
  warningText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    marginTop: 2,
  },
  testBtn: {
    backgroundColor: '#7B1113',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 5,
    elevation: 2,
  },
  testBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 14,
  }
});

export default NotificationSettingsScreen;
