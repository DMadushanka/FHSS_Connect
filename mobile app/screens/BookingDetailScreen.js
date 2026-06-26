import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, TextInput, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { bookingService, timetableService, notifyUsersOfReschedule } from '../services/firestoreService';
import { authService } from '../services/authService';
import { Ionicons } from '@expo/vector-icons';
import BackButton from '../components/BackButton';

const BookingDetailScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const initialBooking = route.params?.booking;
  const bookingId = route.params?.bookingId;

  const [booking, setBooking] = useState(initialBooking);
  const [loading, setLoading] = useState(!initialBooking && !!bookingId);
  const [processing, setProcessing] = useState(false);
  const [showCancelReason, setShowCancelReason] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  React.useEffect(() => {
    if (!booking && bookingId) {
      const fetchBooking = async () => {
        try {
          setLoading(true);
          const data = await bookingService.getBooking(bookingId);
          if (data) {
            setBooking({ id: bookingId, ...data });
          } else {
            Alert.alert('Error', 'Booking details could not be found.');
          }
        } catch (err) {
          console.error('Error fetching booking details:', err);
          Alert.alert('Error', 'Failed to fetch booking details.');
        } finally {
          setLoading(false);
        }
      };
      fetchBooking();
    }
  }, [bookingId]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: '#F9FAFC' }]}>
        <ActivityIndicator size="large" color="#7B1113" />
        <Text style={[styles.emptyText, { marginTop: 12 }]}>Loading booking details...</Text>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>No booking selected.</Text>
      </View>
    );
  }

  const handleApprove = async () => {
    try {
      setProcessing(true);

      // Update booking status to approved
      await bookingService.updateBooking(booking.id, {
        status: 'approved',
        updatedAt: new Date(),
        reviewedBy: authService.getCurrentUser() && authService.getCurrentUser().uid,
      });

      // If this is a reschedule booking, add to timetable and notify students
      if (booking.type === 'reschedule' && booking.courseId) {
        try {
          // Parse the time slot (e.g., "11:30-13:45")
          const [startTime, endTime] = booking.timeSlot.split('-');

          // Get day of week from the booking date
          const bookingDate = new Date(booking.date);
          const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const dayOfWeek = daysOfWeek[bookingDate.getDay()];

          // Create timetable entry
          await timetableService.createTimetableEntry({
            hallId: booking.hallId,
            hallName: booking.hallName,
            courseId: booking.courseId,
            courseCode: booking.courseCode,
            courseName: booking.courseName,
            dayOfWeek: dayOfWeek,
            startTime: startTime.trim(),
            endTime: endTime.trim(),
            lecturerId: booking.userId,
            isRescheduled: true,
            originalBookingId: booking.id,
            rescheduledDate: booking.date,
            isOnline: booking.isOnline || false,
            zoomLink: booking.zoomLink || null,
            keepHall: booking.keepHall !== undefined ? booking.keepHall : true,
          });

          await notifyUsersOfReschedule({
            courseId: booking.courseId,
            courseName: booking.courseName,
            courseCode: booking.courseCode,
            date: booking.date,
            timeSlot: booking.timeSlot,
            hallName: booking.hallName,
            isOnline: booking.isOnline || false,
            zoomLink: booking.zoomLink || null,
          });

          Alert.alert('Success', 'Booking approved and students notified!');
        } catch (timetableError) {
          console.error('Timetable error:', timetableError);
          Alert.alert('Partial Success', 'Booking approved, but there was an issue updating the timetable.');
        }
      } else {
        Alert.alert('Success', 'Booking approved');
      }

      navigation.goBack();
    } catch (error) {
      console.error('Approve error', error);
      Alert.alert('Error', 'Failed to approve booking');
    } finally {
      setProcessing(false);
    }
  };

  const confirmCancel = () => {
    if (!cancelReason || cancelReason.trim().length < 3) {
      Alert.alert('Validation', 'Please provide a cancellation reason (min 3 characters).');
      return;
    }

    Alert.alert(
      'Confirm Cancel',
      'Are you sure you want to cancel this booking?',
      [
        { text: 'No', style: 'cancel' },
        { text: 'Yes, Cancel', style: 'destructive', onPress: handleCancel }
      ]
    );
  };

  const handleCancel = async () => {
    try {
      setProcessing(true);
      await bookingService.updateBooking(booking.id, {
        status: 'rejected',
        cancellationReason: cancelReason,
        updatedAt: new Date(),
        reviewedBy: authService.getCurrentUser() && authService.getCurrentUser().uid,
      });
      Alert.alert('Canceled', 'Booking canceled with reason');
      navigation.goBack();
    } catch (error) {
      console.error('Cancel error', error);
      Alert.alert('Error', 'Failed to cancel booking');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F9FAFC' }}>
      <BackButton title="Booking Details" />
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <View style={styles.card}>
            {/* Header Block with Hall Name & Status Capsule */}
            <View style={styles.header}>
              <Text style={styles.hallName}>{booking.hallName}</Text>
              <View style={[
                styles.statusBadge,
                booking.status?.toLowerCase().includes('approv') ? styles.badgeApproved :
                booking.status?.toLowerCase().includes('pend') ? styles.badgePending :
                booking.status?.toLowerCase().includes('cancel') ? styles.badgeCancelled : styles.badgeRejected
              ]}>
                <Ionicons 
                  name={
                    booking.status?.toLowerCase().includes('approv') ? 'checkmark-circle' : 
                    booking.status?.toLowerCase().includes('pend') ? 'time' : 
                    booking.status?.toLowerCase().includes('cancel') ? 'alert-circle' : 'close-circle'
                  } 
                  size={14} 
                  color={
                    booking.status?.toLowerCase().includes('approv') ? '#117A65' : 
                    booking.status?.toLowerCase().includes('pend') ? '#B7950B' : 
                    booking.status?.toLowerCase().includes('cancel') ? '#D35400' : '#C0392B'
                  } 
                />
                <Text style={[
                  styles.statusText,
                  {
                    color: booking.status?.toLowerCase().includes('approv') ? '#117A65' : 
                           booking.status?.toLowerCase().includes('pend') ? '#B7950B' : 
                           booking.status?.toLowerCase().includes('cancel') ? '#D35400' : '#C0392B'
                  }
                ]}>
                  {booking.status?.toUpperCase()}
                </Text>
              </View>
            </View>

            {/* Field Details Slot Grid */}
            <View style={styles.infoSection}>
              <View style={styles.fieldBlock}>
                <Text style={styles.label}>User Email</Text>
                <Text style={styles.value}>{booking.userEmail}</Text>
              </View>

              <View style={styles.gridRow}>
                <View style={[styles.fieldBlock, { flex: 1, marginRight: 12 }]}>
                  <Text style={styles.label}>Date</Text>
                  <Text style={styles.value}>{booking.date}</Text>
                </View>
                <View style={[styles.fieldBlock, { flex: 1 }]}>
                  <Text style={styles.label}>Time Slot</Text>
                  <Text style={styles.value}>{booking.timeSlot}</Text>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.label}>Purpose</Text>
                <Text style={styles.value}>{booking.purpose || 'Not specified'}</Text>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.label}>Additional Notes</Text>
                <Text style={styles.value}>{booking.notes || '-'}</Text>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.label}>Charges / Rates</Text>
                <Text style={[styles.value, { fontWeight: '700', color: booking.charges > 0 ? '#117A65' : '#333' }]}>
                  {booking.charges > 0 ? `Rs. ${booking.charges}` : 'Free / Complimentary'}
                </Text>
              </View>
            </View>

            {/* Online Mode Specific Slot */}
            {booking.isOnline && (
              <View style={styles.onlineBox}>
                <View style={styles.fieldBlock}>
                  <Text style={[styles.label, { color: '#8E44AD' }]}>Session Mode</Text>
                  <Text style={[styles.value, { color: '#8E44AD', fontWeight: 'bold' }]}>ONLINE SESSION</Text>
                </View>
                {booking.zoomLink && (
                  <View style={[styles.fieldBlock, { marginTop: 8 }]}>
                    <Text style={[styles.label, { color: '#2980B9' }]}>Meeting Link</Text>
                    <Text style={[styles.value, { color: '#2980B9', textDecorationLine: 'underline' }]}>{booking.zoomLink}</Text>
                  </View>
                )}
                <View style={[styles.fieldBlock, { marginTop: 8 }]}>
                  <Text style={styles.label}>Physical Hall Reserved?</Text>
                  <Text style={styles.value}>{booking.keepHall ? 'YES' : 'NO'}</Text>
                </View>
              </View>
            )}

            {booking.cancellationReason && (
              <View style={styles.rejectionBox}>
                <Text style={styles.rejectionLabel}>Cancellation Reason</Text>
                <Text style={styles.rejectionValue}>{booking.cancellationReason}</Text>
              </View>
            )}

            {/* Responsible Person Card Slot */}
            {booking.responsiblePersons && booking.responsiblePersons.length > 0 && (
              <View style={styles.responsibleSection}>
                <Text style={styles.responsibleTitle}>Responsible Person</Text>
                {booking.responsiblePersons.map((p, i) => (
                  <View key={i} style={styles.responsibleRow}>
                    <Text style={styles.responsibleName}>{p.name}</Text>
                    <Text style={styles.responsibleDetails}>{p.email} • {p.role?.toUpperCase()}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Actions Panel */}
            <View style={styles.actionsContainer}>
              {showCancelReason ? (
                <View style={{ width: '100%' }}>
                  <Text style={[styles.label, { color: '#e74c3c', marginBottom: 6 }]}>Provide Cancellation Reason</Text>
                  <TextInput
                    placeholder="Enter cancellation reason..."
                    placeholderTextColor="#999"
                    style={styles.input}
                    value={cancelReason}
                    onChangeText={setCancelReason}
                    editable={!processing}
                    multiline
                  />

                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
                    <TouchableOpacity style={[styles.button, styles.cancelConfirm]} onPress={confirmCancel} disabled={processing}>
                      <Text style={styles.buttonText}>Confirm Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={[styles.button, styles.backBtn]} onPress={() => { setShowCancelReason(false); setCancelReason(''); }} disabled={processing}>
                      <Text style={styles.backBtnText}>Back</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.buttonRow}>
                  <TouchableOpacity style={[styles.button, styles.approve]} onPress={handleApprove} disabled={processing}>
                    <Text style={styles.buttonText}>Approve</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={[styles.button, styles.cancel]} onPress={() => setShowCancelReason(true)} disabled={processing}>
                    <Text style={styles.buttonText}>Cancel Booking</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40,
    backgroundColor: '#F9FAFC',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#EEF2F5',
  },
  header: {
    borderBottomWidth: 1.5,
    borderBottomColor: '#F2F4F7',
    paddingBottom: 16,
    marginBottom: 20,
  },
  hallName: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#7B1113',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    gap: 6,
  },
  badgeApproved: {
    backgroundColor: '#E8F8F5',
  },
  badgePending: {
    backgroundColor: '#FEF9E7',
  },
  badgeRejected: {
    backgroundColor: '#FDEDEC',
  },
  badgeCancelled: {
    backgroundColor: '#FFEAD2',
  },
  statusText: {
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  infoSection: {
    gap: 16,
  },
  fieldBlock: {
    width: '100%',
  },
  gridRow: {
    flexDirection: 'row',
    width: '100%',
  },
  label: {
    fontSize: 11,
    color: '#7B1113',
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  value: {
    fontSize: 15,
    color: '#333333',
    fontWeight: '600',
    lineHeight: 20,
  },
  onlineBox: {
    backgroundColor: '#F5EEF8',
    padding: 16,
    borderRadius: 12,
    marginTop: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#8E44AD',
  },
  rejectionBox: {
    backgroundColor: '#FDEDEC',
    padding: 16,
    borderRadius: 12,
    marginTop: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#C0392B',
  },
  rejectionLabel: {
    fontSize: 11,
    color: '#C0392B',
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },
  rejectionValue: {
    fontSize: 14,
    color: '#333333',
    fontWeight: '600',
  },
  responsibleSection: {
    backgroundColor: '#F8F9FA',
    padding: 16,
    borderRadius: 12,
    marginTop: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#7B1113',
    borderWidth: 1,
    borderColor: '#EAECEF',
  },
  responsibleTitle: {
    fontSize: 12,
    color: '#7B1113',
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  responsibleRow: {
    borderBottomWidth: 1,
    borderBottomColor: '#EAECEF',
    paddingBottom: 8,
    marginBottom: 8,
  },
  responsibleName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333333',
  },
  responsibleDetails: {
    fontSize: 12,
    color: '#666666',
    marginTop: 2,
  },
  actionsContainer: {
    marginTop: 24,
    borderTopWidth: 1.5,
    borderTopColor: '#F2F4F7',
    paddingTop: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  approve: {
    backgroundColor: '#2E7D32',
  },
  cancel: {
    backgroundColor: '#D32F2F',
  },
  cancelConfirm: {
    backgroundColor: '#7B1113',
  },
  backBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D0D5DD',
    elevation: 0,
    shadowOpacity: 0,
  },
  backBtnText: {
    color: '#344054',
    fontWeight: 'bold',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    color: '#333',
    minHeight: 80,
    textAlignVertical: 'top',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFC',
  },
  emptyText: {
    color: '#666',
    fontSize: 16,
  },
});

export default BookingDetailScreen;
