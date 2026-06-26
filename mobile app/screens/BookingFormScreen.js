import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StatusBar as RNStatusBar,
  Modal
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { bookingService, courseService, settingsService, hallService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';

const BookingFormScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { hallId, hallName, date, timeSlot, charges, rescheduleMode, courseId: paramCourseId } = route.params || {};

  const [purposeType, setPurposeType] = useState(rescheduleMode ? 'lecture' : 'other');
  const [selectedCourseId, setSelectedCourseId] = useState(paramCourseId || '');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  
  const [userRole, setUserRole] = useState(null);
  const [userCourses, setUserCourses] = useState([]);
  const [allCourses, setAllCourses] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [pricingSettings, setPricingSettings] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState('half_day');
  const [finalCharges, setFinalCharges] = useState(charges || 0);
  const [userCategory, setUserCategory] = useState('external');
  const [hallIsCharged, setHallIsCharged] = useState(false);
  const [hallDeptId, setHallDeptId] = useState(null);
  const [hallDeptName, setHallDeptName] = useState(null);
  
  // Online/Physical Session Selection
  const [isOnline, setIsOnline] = useState(false);
  const [zoomLink, setZoomLink] = useState('');
  const [keepHall, setKeepHall] = useState(false);

  // Responsible Persons
  const [responsiblePersons, setResponsiblePersons] = useState([]);
  const [showAddPersonModal, setShowAddPersonModal] = useState(false);
  const [personCodeInput, setPersonCodeInput] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const handleScanQR = async () => {
    if (!cameraPermission || !cameraPermission.granted) {
      const res = await requestCameraPermission();
      if (!res.granted) {
        Alert.alert('Permission Denied', 'Camera permission is required to scan QR codes.');
        return;
      }
    }
    setIsScanning(true);
  };

  const handleBarCodeScanned = async ({ type, data }) => {
    if (!data) return;
    setIsScanning(false);
    setPersonCodeInput(data);
    
    // Automatically trigger adding since we have the data
    setAddingPerson(true);
    try {
      const profile = await authService.getUserProfile(data);
      if (profile) {
        setResponsiblePersons(prev => {
          if (prev.length >= 1) {
            Alert.alert('Limit Reached', 'You can only add 1 responsible person.');
            return prev;
          }
          if (prev.some(p => p.uid === data)) {
            Alert.alert('Already Added', 'This person is already added.');
            return prev;
          }
          return [{ uid: data, name: profile.name, email: profile.email, role: profile.role }];
        });
        setPersonCodeInput('');
        setShowAddPersonModal(false);
      } else {
        Alert.alert('Not Found', 'Could not find a user with this code.');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to fetch user data.');
    } finally {
      setAddingPerson(false);
    }
  };

  const handleAddResponsiblePerson = async () => {
    const code = personCodeInput.trim();
    if (!code) return;
    if (responsiblePersons.some(p => p.uid === code)) {
      Alert.alert('Already Added', 'This person is already in the list.');
      return;
    }
    if (responsiblePersons.length >= 1) {
      Alert.alert('Limit Reached', 'You can only add 1 responsible person.');
      return;
    }
    
    setAddingPerson(true);
    try {
      const profile = await authService.getUserProfile(code);
      if (profile) {
        setResponsiblePersons([...responsiblePersons, { uid: code, name: profile.name, email: profile.email, role: profile.role }]);
        setPersonCodeInput('');
        setShowAddPersonModal(false);
      } else {
        Alert.alert('Not Found', 'Could not find a user with this code.');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to fetch user data.');
    } finally {
      setAddingPerson(false);
    }
  };
  
  const handleRemoveResponsiblePerson = (uid) => {
    setResponsiblePersons(responsiblePersons.filter(p => p.uid !== uid));
  };

  React.useEffect(() => {
    loadInitial();
  }, []);

  const loadInitial = async () => {
    try {
      const user = authService.getCurrentUser();
      if (!user) return;
      
      const [profile, courses, pricing, hallData] = await Promise.all([
        authService.getUserProfile(user.uid),
        courseService.getAllCourses(),
        settingsService.getSettings('hall_charges'),
        hallId ? hallService.getHall(hallId) : Promise.resolve(null)
      ]);
      
      if (profile) {
        setUserRole(profile.role);
        const savedIds = profile.savedCourses || [];
        const filteredCourses = courses.filter(c => profile.role === 'admin' || savedIds.includes(c.id));
        setUserCourses(filteredCourses);
        setAllCourses(courses);

        const isInternal = ['student', 'lecturer', 'staff', 'admin', 'board'].includes(profile.role);
        setUserCategory(isInternal ? 'internal' : 'external');
      }

      if (pricing) {
        setPricingSettings(pricing);
      }

      if (hallData) {
        setHallIsCharged(hallData.isCharged || false);
        if (!hallData.isCharged) {
          setFinalCharges(hallData.charges || 0);
        }
        setHallDeptId(hallData.departmentId || null);
        setHallDeptName(hallData.department || hallData.departmentName || null);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoadingInitial(false);
    }
  };

  const timeToMins = (timeStr) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  };

  React.useEffect(() => {
    if (timeSlot) {
      const [start, end] = timeSlot.split('-');
      const duration = timeToMins(end) - timeToMins(start);
      
      if (duration <= 60) {
        setSelectedPackage('rehearsal');
      } else if (duration <= 240) {
        setSelectedPackage('half_day');
      } else {
        setSelectedPackage('full_day');
      }
    }
  }, [timeSlot]);

  React.useEffect(() => {
    if (hallIsCharged && pricingSettings) {
      calculateCost();
    }
  }, [hallIsCharged, pricingSettings, selectedPackage, userCategory, date]);

  const calculateCost = () => {
    if (!pricingSettings || !userCategory) return;
    
    const rates = pricingSettings[userCategory];
    if (!rates) return;

    let cost = 0;
    if (selectedPackage === 'half_day') {
      cost = rates.half_day?.full || 0;
    } else if (selectedPackage === 'full_day') {
      cost = rates.full_day?.full || 0;
    } else if (selectedPackage === 'rehearsal') {
      cost = rates.rehearsal_hour || 0;
    }

    // Weekend check
    const day = new Date(date).getDay();
    if (day === 0 || day === 6) {
      cost += rates.weekend_overtime || 0;
    }

    setFinalCharges(cost);
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);
      const currentUser = authService.getCurrentUser();
      if (!currentUser) {
        Alert.alert('Error', 'User not authenticated.');
        return;
      }

      if (purposeType === 'other' && !purpose.trim()) {
        Alert.alert('Required Field', 'Please enter the purpose of booking.');
        return;
      }
      if (purposeType === 'lecture' && !selectedCourseId) {
        Alert.alert('Required Field', 'Please select a course for the makeup lecture.');
        return;
      }

      const selectedCourse = allCourses.find(c => c.id === selectedCourseId);

      const bookingData = {
        hallId: hallId,
        hallName: hallName,
        departmentId: hallDeptId,
        departmentName: hallDeptName,
        userId: currentUser.uid,
        userEmail: currentUser.email,
        date: date,
        timeSlot: timeSlot,
        purpose: purposeType === 'lecture' ? `Makeup Lecture: ${selectedCourse?.code || ''}` : purpose.trim(),
        notes: notes.trim(),
        charges: finalCharges || 0,
        package: hallIsCharged ? selectedPackage : 'fixed',
        status: 'pending',
        type: purposeType === 'lecture' ? 'reschedule' : 'booking',
        courseId: purposeType === 'lecture' ? selectedCourseId : null,
        courseCode: purposeType === 'lecture' ? (selectedCourse?.code || '') : null,
        isOnline: isOnline,
        zoomLink: isOnline ? zoomLink : null,
        keepHall: isOnline ? keepHall : true,
        responsiblePersons: purposeType === 'other' ? responsiblePersons : [],
        originalDate: route.params?.originalDate || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const bookingId = await bookingService.createBooking(bookingData);

      Alert.alert(
        'Booking Submitted',
        `Your booking request has been submitted successfully!\n\nBooking ID: ${bookingId}\n\nYou will be notified when the booking is approved or rejected.`,
        [
          {
            text: 'OK',
            onPress: () => navigation.navigate('HallList', { hallId }),
          }
        ]
      );
    } catch (error) {
      console.error('Error submitting booking:', error);
      Alert.alert('Error', 'Failed to submit booking. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr) => {
    const dateObj = new Date(dateStr);
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <View style={styles.mainContainer}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#5A0B0D']}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color="#D4AF37" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Confirm Booking</Text>
            <View style={{ width: 40 }} />
          </View>
        </LinearGradient>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 80}
      >
        <ScrollView 
          contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 }]} 
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* Ticket Summary Card */}
          <View style={styles.ticketCard}>
            <View style={styles.ticketHeader}>
              <Text style={styles.ticketHeaderTitle}>Booking Summary</Text>
              <Ionicons name="receipt-outline" size={20} color="#fff" />
            </View>
            <View style={styles.ticketBody}>
              <View style={styles.ticketRow}>
                <View style={styles.ticketItem}>
                  <Text style={styles.ticketLabel}>Hall</Text>
                  <Text style={styles.ticketValue}>{hallName}</Text>
                </View>
                <View style={[styles.ticketItem, { alignItems: 'flex-end' }]}>
                  <Text style={styles.ticketLabel}>Date</Text>
                  <Text style={styles.ticketValue}>{formatDate(date)}</Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.ticketRow}>
                <View style={styles.ticketItem}>
                  <Text style={styles.ticketLabel}>Time Slot</Text>
                  <Text style={styles.ticketValue}>{timeSlot}</Text>
                </View>
                {finalCharges > 0 && (
                  <View style={[styles.ticketItem, { alignItems: 'flex-end' }]}>
                    <Text style={styles.ticketLabel}>Total Cost</Text>
                    <Text style={styles.ticketCost}>Rs. {finalCharges}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>

          {/* Pricing Selection if applicable */}
          {hallIsCharged && (
            <View style={styles.formSection}>
              <Text style={styles.sectionTitle}>Applied Package (Auto-detected)</Text>
              <Text style={styles.subLabel}>Rates based on duration and {userCategory} category</Text>
              
              <View style={styles.packageGrid}>
                {[
                  { id: 'half_day', label: 'Half Day', sub: 'Up to 4 hours', icon: 'time-outline' },
                  { id: 'full_day', label: 'Full Day', sub: 'Up to 8 hours', icon: 'calendar-outline' },
                  { id: 'rehearsal', label: 'Rehearsal', sub: 'Per hour rate', icon: 'musical-notes-outline' },
                ].map((pkg) => (
                  <View
                    key={pkg.id}
                    style={[
                      styles.packageCard, 
                      selectedPackage === pkg.id ? styles.packageCardActive : { opacity: 0.4, borderColor: '#EEE', backgroundColor: '#F9F9F9' }
                    ]}
                  >
                    <Ionicons 
                      name={pkg.icon} 
                      size={24} 
                      color={selectedPackage === pkg.id ? '#FFF' : '#CCC'} 
                    />
                    <Text style={[styles.packageLabel, selectedPackage === pkg.id ? { color: '#FFF' } : { color: '#AAA' }]}>{pkg.label}</Text>
                    <Text style={[styles.packageSub, selectedPackage === pkg.id ? { color: 'rgba(255,255,255,0.8)' } : { color: '#BBB' }]}>{pkg.sub}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Form Fields */}
          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>Booking Details</Text>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Booking Category</Text>
              <View style={styles.toggleRow}>
                <TouchableOpacity 
                  style={[styles.toggleBtn, userCategory === 'internal' && styles.toggleBtnActive]}
                  onPress={() => setUserCategory('internal')}
                >
                  <Text style={[styles.toggleBtnText, userCategory === 'internal' && styles.toggleBtnTextActive]}>Internal</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.toggleBtn, userCategory === 'external' && styles.toggleBtnActive]}
                  onPress={() => setUserCategory('external')}
                >
                  <Text style={[styles.toggleBtnText, userCategory === 'external' && styles.toggleBtnTextActive]}>External</Text>
                </TouchableOpacity>
              </View>
            </View>

            {loadingInitial ? (
              <ActivityIndicator color="#7B1113" style={{ marginVertical: 20 }} />
            ) : (
              <>
                {userRole !== 'student' && (
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Purpose Type</Text>
                    <View style={styles.toggleRow}>
                      <TouchableOpacity 
                        style={[styles.toggleBtn, purposeType === 'lecture' && styles.toggleBtnActive]}
                        onPress={() => setPurposeType('lecture')}
                      >
                        <Text style={[styles.toggleBtnText, purposeType === 'lecture' && styles.toggleBtnTextActive]}>Makeup Lecture</Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={[styles.toggleBtn, purposeType === 'other' && styles.toggleBtnActive]}
                        onPress={() => setPurposeType('other')}
                      >
                        <Text style={[styles.toggleBtnText, purposeType === 'other' && styles.toggleBtnTextActive]}>Other Event</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Session Mode Selector - Added per user request */}
                {purposeType === 'lecture' && (
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Session Mode</Text>
                    <View style={styles.toggleRow}>
                      <TouchableOpacity 
                        style={[styles.toggleBtn, !isOnline && styles.toggleBtnActive]} 
                        onPress={() => setIsOnline(false)}
                      >
                        <Ionicons name="business-outline" size={18} color={!isOnline ? "#FFF" : "#7B1113"} style={{marginRight: 6}} />
                        <Text style={[styles.toggleBtnText, !isOnline && styles.toggleBtnTextActive]}>Physical</Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={[styles.toggleBtn, isOnline && styles.toggleBtnActive]} 
                        onPress={() => setIsOnline(true)}
                      >
                        <Ionicons name="videocam-outline" size={18} color={isOnline ? "#FFF" : "#7B1113"} style={{marginRight: 6}} />
                        <Text style={[styles.toggleBtnText, isOnline && styles.toggleBtnTextActive]}>Online</Text>
                      </TouchableOpacity>
                    </View>

                    {isOnline && (
                      <View style={styles.onlineDetailsCard}>
                        <View style={styles.innerInputGroup}>
                          <Text style={styles.innerLabel}>Meeting Link (Zoom / Teams)</Text>
                          <TextInput
                            style={styles.innerInput}
                            placeholder="https://zoom.us/j/..."
                            value={zoomLink}
                            onChangeText={setZoomLink}
                            placeholderTextColor="#AAA"
                          />
                        </View>
                        <TouchableOpacity 
                          style={styles.innerCheckboxRow} 
                          onPress={() => setKeepHall(!keepHall)}
                          activeOpacity={0.7}
                        >
                          <Ionicons 
                            name={keepHall ? "checkbox" : "square-outline"} 
                            size={20} 
                            color={THEME.maroon || '#7B1113'} 
                          />
                          <Text style={styles.innerCheckboxLabel}>Keep physical hall reserved?</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                {purposeType === 'lecture' && userRole !== 'student' ? (
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Select Course <Text style={{ color: '#e74c3c' }}>*</Text></Text>
                    <View style={styles.courseList}>
                      {userCourses.length === 0 ? (
                        <Text style={{ color: '#888', padding: 10 }}>No courses assigned. Please contact admin.</Text>
                      ) : (
                        userCourses.map(c => (
                          <TouchableOpacity 
                            key={c.id} 
                            style={[styles.courseOption, selectedCourseId === c.id && styles.courseOptionSelected]}
                            onPress={() => setSelectedCourseId(c.id)}
                          >
                            <Ionicons 
                              name={selectedCourseId === c.id ? "radio-button-on" : "radio-button-off"} 
                              size={20} 
                              color={selectedCourseId === c.id ? "#7B1113" : "#999"} 
                            />
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={[styles.courseOptionText, selectedCourseId === c.id && styles.courseOptionTextSelected]}>
                                  {c.code}
                                </Text>
                                {c.departmentName && (
                                  <View style={[styles.deptBadgeMini, selectedCourseId === c.id && { backgroundColor: '#7B1113', borderColor: '#7B1113' }]}>
                                    <Text style={[styles.deptBadgeTextMini, selectedCourseId === c.id && { color: '#fff' }]}>{c.departmentName}</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={[styles.courseOptionName, selectedCourseId === c.id && styles.courseOptionTextSelected]}>{c.name}</Text>
                            </View>
                          </TouchableOpacity>
                        ))
                      )}
                    </View>
                  </View>
                ) : (
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Purpose of Booking <Text style={{ color: '#e74c3c' }}>*</Text></Text>
                    <TextInput
                      style={styles.input}
                      value={purpose}
                      onChangeText={setPurpose}
                      placeholder="e.g. Annual General Meeting"
                      placeholderTextColor="#999"
                    />
                  </View>
                )}

                {purposeType === 'other' && (
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Responsible Person (Max 1)</Text>
                    {responsiblePersons.map((p, index) => (
                      <View key={p.uid} style={styles.personCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.personCardName}>{p.name}</Text>
                          <Text style={styles.personCardEmail}>{p.email} | {p.role}</Text>
                        </View>
                        <TouchableOpacity onPress={() => handleRemoveResponsiblePerson(p.uid)} style={{ padding: 5 }}>
                          <Ionicons name="trash-outline" size={20} color="#e74c3c" />
                        </TouchableOpacity>
                      </View>
                    ))}
                    
                    {responsiblePersons.length < 1 && (
                      <TouchableOpacity 
                        style={styles.addPersonBtn}
                        onPress={() => setShowAddPersonModal(true)}
                      >
                        <Ionicons name="scan-circle-outline" size={20} color="#7B1113" />
                        <Text style={styles.addPersonBtnText}>Scan QR / Add Profile Code</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </>
            )}

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Additional Notes</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={notes}
                onChangeText={setNotes}
                placeholder="Any special requirements..."
                placeholderTextColor="#999"
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </View>

            {finalCharges > 0 && (
              <View style={styles.noticeBox}>
                <Ionicons name="information-circle" size={20} color="#856404" />
                <Text style={styles.noticeText}>
                  {hallIsCharged 
                    ? `Charges of Rs. ${finalCharges} will be applicable based on ${selectedPackage.replace('_', ' ')} rates.`
                    : `Fixed charges of Rs. ${finalCharges} will be applicable.`
                  }
                </Text>
              </View>
            )}

            <Text style={styles.termsText}>
              By confirming, you agree to the terms and conditions set by the administration.
            </Text>
          </View>

          <View style={{ height: 100 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Add Responsible Person Modal */}
      <Modal
        visible={showAddPersonModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => {
          setShowAddPersonModal(false);
          setIsScanning(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Responsible Person</Text>
              <TouchableOpacity onPress={() => {
                setShowAddPersonModal(false);
                setIsScanning(false);
              }}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>Scan the user's QR code or paste their Profile Code here to add them to this booking.</Text>
            
            {isScanning ? (
              <View style={styles.cameraContainer}>
                <CameraView
                  style={StyleSheet.absoluteFillObject}
                  facing="back"
                  onBarcodeScanned={handleBarCodeScanned}
                  barCodeScannerSettings={{
                    barCodeTypes: ["qr"],
                  }}
                />
                <View style={styles.cameraOverlay}>
                  <View style={styles.scanTarget} />
                </View>
                <TouchableOpacity 
                  style={styles.cancelScanBtn}
                  onPress={() => setIsScanning(false)}
                >
                  <Text style={styles.cancelScanText}>Use Profile Code Instead</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <TouchableOpacity 
                  style={styles.scanLauncherBtn}
                  onPress={handleScanQR}
                >
                  <Ionicons name="camera-outline" size={24} color="#FFF" />
                  <Text style={styles.scanLauncherText}>Open Camera Scanner</Text>
                </TouchableOpacity>

                <View style={styles.dividerRow}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>OR</Text>
                  <View style={styles.dividerLine} />
                </View>

                <TextInput
                  style={styles.modalInput}
                  placeholder="Paste Profile Code (UID)..."
                  value={personCodeInput}
                  onChangeText={setPersonCodeInput}
                  placeholderTextColor="#999"
                />
                
                <TouchableOpacity 
                  style={styles.modalAddBtn}
                  onPress={handleAddResponsiblePerson}
                  disabled={addingPerson}
                >
                  {addingPerson ? <ActivityIndicator color="#fff" /> : <Text style={styles.modalAddBtnText}>Add Person</Text>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Footer Button */}
      <View style={styles.footerContainer}>
        <TouchableOpacity
          style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.8}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.submitBtnText}>Confirm Booking</Text>
              <Ionicons name="checkmark-circle" size={20} color="#fff" />
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 60 : 80,
    zIndex: 10,
    elevation: 4,
  },
  headerGradient: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 12,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  backButton: {
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },

  scrollContent: {
    padding: 20,
  },

  // Ticket Card
  ticketCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 24,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  ticketHeader: {
    backgroundColor: '#333',
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketHeaderTitle: {
    color: '#D4AF37',
    fontSize: 14,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  ticketBody: {
    padding: 20,
  },
  ticketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  ticketItem: {
    flex: 1,
  },
  ticketLabel: {
    fontSize: 12,
    color: '#888',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  ticketValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  ticketCost: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#7B1113',
  },
  divider: {
    height: 1,
    backgroundColor: '#eee',
    marginVertical: 16,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 1,
  },

  // Form Section
  formSection: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#555',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#f9f9f9',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: '#333',
  },
  textArea: {
    height: 80,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff3cd',
    padding: 12,
    borderRadius: 8,
    gap: 10,
    marginBottom: 16,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: '#856404',
    fontWeight: '500',
  },
  termsText: {
    fontSize: 12,
    color: '#888',
    textAlign: 'center',
    marginHorizontal: 10,
    lineHeight: 18,
  },

  // Footer
  footerContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    elevation: 20,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -4 },
  },
  submitBtn: {
    backgroundColor: '#7B1113',
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#7B1113',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  submitBtnDisabled: {
    backgroundColor: '#ccc',
    elevation: 0,
  },
  submitBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: '#7B1113',
    borderColor: '#7B1113',
  },
  toggleBtnText: {
    color: '#666',
    fontWeight: '600',
  },
  toggleBtnTextActive: {
    color: '#fff',
  },
  subLabel: {
    fontSize: 12,
    color: '#888',
    marginTop: -10,
    marginBottom: 20,
  },
  packageGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  packageCard: {
    flex: 1,
    backgroundColor: '#F8F9FB',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#F0F0F0',
  },
  packageCardActive: {
    backgroundColor: '#7B1113',
    borderColor: '#7B1113',
    elevation: 4,
  },
  packageLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#333',
    marginTop: 8,
  },
  packageSub: {
    fontSize: 10,
    color: '#888',
    marginTop: 2,
    textAlign: 'center',
  },
  courseList: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 10,
    backgroundColor: '#f9f9f9',
    overflow: 'hidden',
  },
  courseOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 10,
  },
  courseOptionSelected: {
    backgroundColor: '#7B111310',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#444',
  },
  courseOptionName: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  courseOptionTextSelected: {
    color: '#7B1113',
    fontWeight: '600',
  },
  deptBadgeMini: {
    backgroundColor: '#F0F2F5',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#e0e0e0',
  },
  deptBadgeTextMini: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#666',
    textTransform: 'uppercase',
  },
  onlineDetailsCard: {
    marginTop: 12,
    padding: 15,
    backgroundColor: '#F9F9F9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  innerInputGroup: {
    marginBottom: 10,
  },
  innerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666',
    marginBottom: 6,
  },
  innerInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: '#333',
  },
  innerCheckboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  innerCheckboxLabel: {
    fontSize: 13,
    color: '#444',
    fontWeight: '600',
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FB',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#eee',
    marginBottom: 8,
    marginTop: 8,
  },
  personCardName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
  },
  personCardEmail: {
    fontSize: 12,
    color: '#777',
    marginTop: 2,
  },
  addPersonBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#7B1113',
    borderRadius: 10,
    backgroundColor: '#fffafb',
    marginTop: 10,
    gap: 8,
  },
  addPersonBtnText: {
    color: '#7B1113',
    fontWeight: '600',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  modalSub: {
    fontSize: 13,
    color: '#666',
    marginBottom: 20,
    lineHeight: 18,
  },
  modalInput: {
    backgroundColor: '#f9f9f9',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 10,
    padding: 15,
    fontSize: 15,
    marginBottom: 20,
    color: '#333',
  },
  modalAddBtn: {
    backgroundColor: '#7B1113',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalAddBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cameraContainer: {
    height: 300,
    borderRadius: 15,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#ddd'
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)'
  },
  scanTarget: {
    width: 200,
    height: 200,
    borderWidth: 2,
    borderColor: '#D4AF37',
    borderRadius: 10,
    backgroundColor: 'transparent'
  },
  cancelScanBtn: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  cancelScanText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 12,
  },
  scanLauncherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7B1113',
    padding: 15,
    borderRadius: 12,
    gap: 10,
    marginBottom: 15,
  },
  scanLauncherText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 15,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#EEE',
  },
  dividerText: {
    color: '#999',
    paddingHorizontal: 15,
    fontSize: 12,
    fontWeight: 'bold',
  }
});

export default BookingFormScreen;


