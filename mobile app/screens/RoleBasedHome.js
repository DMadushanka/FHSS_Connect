import React, { useEffect, useState } from 'react';
import { 
  View, 
  ActivityIndicator, 
  Text, 
  Alert, 
  Modal, 
  TextInput, 
  TouchableOpacity, 
  StyleSheet, 
  Switch, 
  ScrollView 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { authService } from '../services/authService';
import { notificationService } from '../services/notificationService';
import { miscService, createNotification } from '../services/firestoreService';
import AdminHome from './AdminHome';
import BoardHome from './BoardHome';
import MemberHome from './MemberHome';

const THEME = {
  maroon: '#7B1113',
  gold: '#D4AF37',
};

export default function RoleBasedHome(props) {
  const [role, setRole] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [loading, setLoading] = useState(true);

  // First-time setup states
  const [profileCompleted, setProfileCompleted] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [setupStep, setSetupStep] = useState(1); // 1 = Profile, 2 = Password

  // Form Profile States
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');

  const handlePhoneChange = (text) => {
    const formatted = text.replace(/[^0-9+]/g, '');
    setFormPhone(formatted);
    const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
    if (formatted && !phoneRegex.test(formatted.trim())) {
      setPhoneError('Please enter a valid Sri Lankan phone number');
    } else {
      setPhoneError('');
    }
  };
  const [formDept, setFormDept] = useState('');
  const [formDeptId, setFormDeptId] = useState('');
  const [isLecturer, setIsLecturer] = useState(false);
  const [lecturerType, setLecturerType] = useState('internal');
  const [organization, setOrganization] = useState('');
  const [qualifications, setQualifications] = useState('');

  // Password change states
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');

  // Departments loading
  const [departments, setDepartments] = useState([]);
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [submittingSetup, setSubmittingSetup] = useState(false);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = authService.onAuthStateChanged(async (user) => {
      if (!mounted) return;

      if (!user) {
        setRole('guest');
        setLoading(false);
        return;
      }

      try {
        // Fetch profile once - this contains role and permissions in most cases
        const profile = await authService.getUserProfile(user.uid, true);
        
        if (profile && profile.isBlocked) {
          authService.logout();
          return;
        }

        // Determine role and permissions from the profile we already fetched
        const userRole = profile?.role || 'member';
        const userPerms = profile?.permissions || {};
        const isCompleted = !!profile?.isProfileCompleted;
        const isPwChanged = !!profile?.isPasswordChanged;

        if (mounted) {
          setRole(userRole);
          setPermissions(userPerms);
          setProfileCompleted(isCompleted);
          setPasswordChanged(isPwChanged);
          if (profile?.name) {
            setFormName(profile.name);
          }
          // If profile is already done but password is not, skip directly to step 2
          if (isCompleted && !isPwChanged) {
            setSetupStep(2);
          }
          setLoading(false);
        }

        // Defer notification registration and syncing to the background, fully decoupled
        setTimeout(async () => {
          try {
            await notificationService.registerForPushNotificationsAsync(user.uid);
          } catch (pushErr) {
            console.warn('Background push registration skipped/failed (likely offline):', pushErr);
          }

          try {
            await notificationService.syncRemindersForUser(user.uid);
          } catch (syncErr) {
            console.warn('Background local reminders sync failed:', syncErr);
          }
        }, 800);

      } catch (err) {
        console.error('RoleBasedHome - error fetching role:', err);
        // If there's an auth/permissions error fetching the profile, log them out to reset the app state cleanly
        try {
          await authService.logout();
        } catch (logoutErr) {
          console.warn('Silent logout after fetch error failed:', logoutErr);
        }
        if (mounted) {
          setRole('guest');
          setLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Fetch departments when setup is required
  const isCustomStaff = role && !['student', 'member', 'guest', 'lecturer'].includes(role);
  const showSetupModal = isCustomStaff && (!profileCompleted || !passwordChanged);

  useEffect(() => {
    if (showSetupModal) {
      const loadDepts = async () => {
        try {
          const depts = await miscService.getDepartments();
          setDepartments(depts || []);
        } catch (e) {
          console.error('Error fetching departments', e);
        }
      };
      loadDepts();
    }
  }, [showSetupModal]);

  const handleProfileSubmit = async () => {
    const needsDept = isLecturer && lecturerType === 'internal';
    if (!formName.trim() || !formPhone.trim() || (needsDept && !formDept)) {
      Alert.alert('Required Fields', `Please fill in Full Name, Phone Number${needsDept ? ', and select a Department' : ''}.`);
      return;
    }

    const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
    if (!phoneRegex.test(formPhone.trim())) {
      Alert.alert('Invalid Phone', 'Please enter a valid Sri Lankan phone number (e.g., 0771234567).');
      return;
    }

    setSubmittingSetup(true);
    try {
      const user = authService.getCurrentUser();
      const userRef = doc(db, 'users', user.uid);
      const updates = {
        name: formName.trim(),
        phone: formPhone.trim(),
        department: formDept,
        departmentId: formDeptId,
        isProfileCompleted: true,
        updatedAt: new Date()
      };

      if (isLecturer) {
        updates.lecturerType = lecturerType;
        updates.organization = organization.trim() || 'FHSS';
        updates.qualifications = qualifications.trim();
        updates.canLecture = true; // Mark as eligible for lecturer capabilities
        
        // Also save to lecturerDetails so it appears in the Lecturer Management screen
        updates.isLecturerRegistered = true;
        updates.lecturerDetails = {
          department: formDept || '',
          phone: formPhone.trim(),
          lecturerType: lecturerType,
          organization: organization.trim() || 'FHSS',
          qualifications: qualifications.trim(),
          registeredAt: new Date().toISOString()
        };
      }

      await updateDoc(userRef, updates);
      
      // Send notification to admins if registered as lecturer
      if (isLecturer) {
        try {
          await createNotification({
            recipientId: null,
            forRole: 'admin',
            title: 'Lecturer Registration Request 🎓',
            body: `${formName.trim()} has requested access to the Lecturer Console during setup.`,
            createdBy: user.uid
          });
        } catch (notifyErr) {
          console.warn('Failed to send admin notification for lecturer setup:', notifyErr);
        }
      }
      
      setProfileCompleted(true);
      setSetupStep(2); // Progress to Password change
    } catch (err) {
      console.error('Error saving profile setup:', err);
      Alert.alert('Error', 'Failed to save profile details. Please try again.');
    } finally {
      setSubmittingSetup(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (!currentPassword.trim()) {
      Alert.alert('Required Field', 'Please enter your current temporary password.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Weak Password', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Password Mismatch', 'New passwords do not match.');
      return;
    }

    setSubmittingSetup(true);
    try {
      // 1. Re-authenticate user to satisfy recent-login requirement
      await authService.reauthenticateCurrentUser(currentPassword);

      // 2. Update Password in Firebase Auth using the new method
      await authService.updateCurrentUserPassword(newPassword);

      // 3. Set password change flag in Firestore
      const user = authService.getCurrentUser();
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        isPasswordChanged: true,
        updatedAt: new Date()
      });

      Alert.alert('Setup Complete', 'Your account has been fully configured and secured! Welcome to FHSS Connect.');
      setPasswordChanged(true);
    } catch (err) {
      console.error('Error changing password:', err);
      Alert.alert('Error', err.message || 'Failed to update temporary password.');
    } finally {
      setSubmittingSetup(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
        <Text style={{ marginTop: 8 }}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* Dynamic gateways */}
      {role === 'admin' || role === 'board' || (permissions && permissions.view_dashboard) ? (
        <AdminHome />
      ) : props.MemberDrawer ? (
        <props.MemberDrawer />
      ) : (
        <MemberHome />
      )}

      {/* Compulsory First-Time Setup Modal */}
      <Modal
        visible={showSetupModal}
        transparent={true}
        animationType="slide"
        statusBarTranslucent={true}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Ionicons name="shield-half-sharp" size={40} color={THEME.gold} />
              <Text style={styles.modalTitle}>
                {setupStep === 1 ? 'First-Time Setup' : 'Secure Your Account'}
              </Text>
              <Text style={styles.modalSubtitle}>
                {setupStep === 1 
                  ? 'Your administrator has created your staff account. Please configure your profile details to continue.'
                  : 'To protect your account, you must change your temporary administrator-assigned password.'}
              </Text>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {setupStep === 1 ? (
                // Step 1: Profile completion
                <View>
                  <Text style={styles.label}>Full Name</Text>
                  <View style={styles.inputWrapper}>
                    <Ionicons name="person-outline" size={18} color="#94A3B8" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Dr. Lasantha Wickramasinghe"
                      value={formName}
                      onChangeText={setFormName}
                    />
                  </View>

                  <Text style={styles.label}>Phone Number</Text>
                  <View style={[styles.inputWrapper, phoneError ? { borderColor: 'red' } : null]}>
                    <Ionicons name="call-outline" size={18} color={phoneError ? 'red' : "#94A3B8"} style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. 0771234567"
                      value={formPhone}
                      onChangeText={handlePhoneChange}
                      keyboardType="phone-pad"
                    />
                  </View>
                  {phoneError ? <Text style={{ color: 'red', fontSize: 11, marginTop: 4 }}>{phoneError}</Text> : null}



                  {/* Acting Lecturer switch */}
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>
                      I also teach as a Lecturer / Academic Staff
                    </Text>
                    <Switch
                      value={isLecturer}
                      onValueChange={setIsLecturer}
                      trackColor={{ false: '#CBD5E1', true: THEME.gold }}
                      thumbColor={isLecturer ? THEME.maroon : '#F4F3F4'}
                    />
                  </View>

                  {/* Lecturer Fields */}
                  {isLecturer && (
                    <View style={styles.lecturerSection}>
                      <Text style={[styles.label, { marginTop: 0 }]}>Lecturer Position</Text>
                      <View style={styles.typeContainer}>
                        {['internal', 'visiting', 'assistant'].map((type) => (
                          <TouchableOpacity
                            key={type}
                            style={[styles.typeBtn, lecturerType === type && styles.typeBtnActive]}
                            onPress={() => setLecturerType(type)}
                          >
                            <Text style={[styles.typeBtnText, lecturerType === type && styles.typeBtnTextActive]}>
                              {type.toUpperCase()}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      {lecturerType === 'internal' && (
                        <>
                          <Text style={styles.label}>Department</Text>
                          <TouchableOpacity 
                            style={styles.selectorBtn} 
                            onPress={() => setShowDeptModal(true)}
                          >
                            <Text style={[styles.selectorText, !formDept && { color: '#94A3B8' }]}>
                              {formDept || 'Select Department'}
                            </Text>
                            <Ionicons name="chevron-down" size={18} color="#94A3B8" />
                          </TouchableOpacity>
                        </>
                      )}

                      <Text style={styles.label}>University / Organization</Text>
                      <View style={styles.inputWrapper}>
                        <Ionicons name="business-outline" size={16} color="#94A3B8" style={styles.inputIcon} />
                        <TextInput
                          style={styles.input}
                          placeholder="e.g. USJ"
                          value={organization}
                          onChangeText={setOrganization}
                        />
                      </View>

                      <Text style={styles.label}>Qualifications</Text>
                      <View style={styles.inputWrapper}>
                        <Ionicons name="ribbon-outline" size={16} color="#94A3B8" style={styles.inputIcon} />
                        <TextInput
                          style={styles.input}
                          placeholder="e.g. PhD in Sociology"
                          value={qualifications}
                          onChangeText={setQualifications}
                        />
                      </View>
                    </View>
                  )}

                  <TouchableOpacity 
                    style={styles.submitBtn} 
                    onPress={handleProfileSubmit}
                    disabled={submittingSetup}
                  >
                    <LinearGradient
                      colors={[THEME.maroon, '#4A080A']}
                      style={styles.submitBtnGradient}
                    >
                      {submittingSetup ? (
                        <ActivityIndicator color="#FFF" />
                      ) : (
                        <Text style={styles.submitBtnText}>SUBMIT PROFILE DETAILS</Text>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              ) : (
                // Step 2: Password change completion
                <View>
                  <Text style={styles.label}>Current Temporary Password</Text>
                  <View style={styles.inputWrapper}>
                    <Ionicons name="key-outline" size={18} color="#94A3B8" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Enter temporary password"
                      secureTextEntry={!showPassword}
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                    />
                  </View>

                  <Text style={styles.label}>New Password</Text>
                  <View style={styles.inputWrapper}>
                    <Ionicons name="lock-closed-outline" size={18} color="#94A3B8" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Minimum 6 characters"
                      secureTextEntry={!showPassword}
                      value={newPassword}
                      onChangeText={setNewPassword}
                    />
                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                      <Ionicons name={showPassword ? "eye" : "eye-off"} size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.label}>Confirm New Password</Text>
                  <View style={styles.inputWrapper}>
                    <Ionicons name="shield-checkmark-outline" size={18} color="#94A3B8" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Re-enter new password"
                      secureTextEntry={!showPassword}
                      value={confirmPassword}
                      onChangeText={confirmPassword => setConfirmPassword(confirmPassword)}
                    />
                  </View>

                  <TouchableOpacity 
                    style={styles.submitBtn} 
                    onPress={handlePasswordSubmit}
                    disabled={submittingSetup}
                  >
                    <LinearGradient
                      colors={[THEME.gold, '#B5901F']}
                      style={styles.submitBtnGradient}
                    >
                      {submittingSetup ? (
                        <ActivityIndicator color="#4A080A" />
                      ) : (
                        <Text style={[styles.submitBtnText, { color: '#4A080A' }]}>
                          UPDATE PASSWORD & SECURE
                        </Text>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Dropdown Select Department Modal */}
      <Modal visible={showDeptModal} transparent={true} animationType="fade">
        <View style={styles.deptModalOverlay}>
          <View style={styles.deptModalContent}>
            <Text style={styles.deptModalTitle}>Select Department</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {departments.map((dept) => (
                <TouchableOpacity
                  key={dept.id}
                  style={styles.deptItem}
                  onPress={() => {
                    setFormDept(dept.name);
                    setFormDeptId(dept.id);
                    setShowDeptModal(false);
                  }}
                >
                  <Text style={styles.deptItemText}>{dept.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity 
              onPress={() => setShowDeptModal(false)} 
              style={styles.deptCloseBtn}
            >
              <Text style={styles.deptCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 4, 5, 0.85)', // Deep maroon dark overlay
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 24,
    maxHeight: '90%',
    shadowColor: '#7B1113',
    shadowOpacity: 0.25,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.2)', // Subtle gold border
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#7B1113',
    marginTop: 10,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  label: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#1E293B',
    fontSize: 14,
    fontWeight: '500',
  },
  selectorBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  selectorText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1E293B',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(212, 175, 55, 0.08)',
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
    borderWidth: 0.5,
    borderColor: 'rgba(212, 175, 55, 0.25)',
  },
  switchLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7B1113',
    flex: 1,
    paddingRight: 8,
  },
  lecturerSection: {
    marginTop: 10,
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFEFEF',
  },
  typeContainer: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F0F0F0',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DDD',
  },
  typeBtnActive: {
    backgroundColor: '#FFF8E1',
    borderColor: '#D4AF37',
  },
  typeBtnText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '700',
  },
  typeBtnTextActive: {
    color: '#B78A00',
  },
  submitBtn: {
    marginTop: 24,
    borderRadius: 12,
    overflow: 'hidden',
  },
  submitBtnGradient: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  
  // Dept Selector modal
  deptModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  deptModalContent: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
    maxHeight: '70%',
  },
  deptModalTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#7B1113',
    marginBottom: 14,
    textAlign: 'center',
  },
  deptItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  deptItemText: {
    fontSize: 14,
    color: '#1E293B',
    fontWeight: '500',
  },
  deptCloseBtn: {
    marginTop: 16,
    padding: 12,
    alignItems: 'center',
    backgroundColor: '#7B1113',
    borderRadius: 8,
  },
  deptCloseText: {
    color: '#FFF',
    fontWeight: 'bold',
  }
});