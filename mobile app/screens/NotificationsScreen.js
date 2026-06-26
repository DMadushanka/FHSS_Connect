import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Platform,
  StatusBar as RNStatusBar,
  Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getNotificationsForUser, getNotificationsForRole, markNotificationRead, subscribeToNotificationsForUser, subscribeToNotificationsForRole, bookingService, deleteNotification, createNotification, hallService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

const { width } = Dimensions.get('window');

export default function NotificationsScreen() {
  const nav = useNavigation();
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [rejectStage, setRejectStage] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [bookingData, setBookingData] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [userModalVisible, setUserModalVisible] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [userData, setUserData] = useState(null);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);


  useEffect(() => {
    let mounted = true;
    let unsubPersonal = null;
    let unsubRole = null;

    const setup = async () => {
      const user = authService.getCurrentUser();
      if (!user) {
        setNotifications([]);
        setLoading(false);
        return;
      }
      const uid = user.uid;

      // load permissions and subscribe to personal notifications
      try {
        const userPerms = await authService.getUserPermissions(uid);
        
        unsubPersonal = subscribeToNotificationsForUser(uid, (items) => {
          if (!mounted) return;
          const filtered = (items || []).filter(item => {
            const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
            if (isLecturerNotif) {
              if (item.createdBy === uid) return false;
              if (!userPerms.manage_lecturers) return false;
            }
            return true;
          });
          setNotifications((prev) => {
            // merge personal with any existing role notifs
            const roleOnly = (prev || []).filter(p => !p.forRole || p.forRole !== 'admin');
            const mergedMap = {};
            roleOnly.forEach(r => { mergedMap[r.id] = r; });
            filtered.forEach(i => { mergedMap[i.id] = i; });
            const merged = Object.values(mergedMap).sort((a, b) => {
              const ta = a.createdAt && a.createdAt.toDate ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
              const tb = b.createdAt && b.createdAt.toDate ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
              return tb - ta;
            });
            return merged;
          });
        });

        // if admin, subscribe to role notifications
        const userProfile = await authService.getUserProfile(uid);
        const adminRoles = [
          'admin', 'board', 'staff', 'Hall_Manager', 'Booking_Manager', 
          'Slider_manager', 'Department_Admin', 'Admin_Assistant'
        ];
        const isStaffUser = userProfile && adminRoles.includes(userProfile.role);
        
        setIsAdmin(isStaffUser);
        
        if (isStaffUser) {
          unsubRole = subscribeToNotificationsForRole('admin', (items) => {
            if (!mounted) return;
            const filtered = (items || []).filter(item => {
              const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
              if (isLecturerNotif) {
                if (item.createdBy === uid) return false;
                if (!userPerms.manage_lecturers) return false;
              }
              return true;
            });
            setNotifications((prev) => {
              // keep personal notifs and merge role notifs
              const personal = (prev || []).filter(p => !p.forRole || p.forRole !== 'admin');
              const mergedMap = {};
              personal.forEach(r => { mergedMap[r.id] = r; });
              filtered.forEach(i => { mergedMap[i.id] = i; });
              const merged = Object.values(mergedMap).sort((a, b) => {
                const ta = a.createdAt && a.createdAt.toDate ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                const tb = b.createdAt && b.createdAt.toDate ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
                return tb - ta;
              });
              return merged;
            });
          });
        }
      } catch (e) {
        console.warn('subscribe notifications failed', e);
      }

      setLoading(false);
    };

    setup();

    return () => { mounted = false; if (unsubPersonal) unsubPersonal(); if (unsubRole) unsubRole(); };
  }, []);

  const fetchUserData = async (uid) => {
    if (!uid) return;
    try {
      setLoadingUser(true);
      const profile = await authService.getUserProfile(uid);
      setUserData(profile);
    } catch (e) {
      console.warn('failed to fetch user profile', e);
    } finally {
      setLoadingUser(false);
    }
  };

  const openNotification = async (item) => {
    try {
      // mark read locally and on server
      setNotifications((prev) => prev.map(p => p.id === item.id ? { ...p, read: true } : p));
      try { await markNotificationRead(item.id); } catch (e) {/* ignore */ }

      // Clear previous modal states
      setBookingData(null);
      setUserData(null);
      setRejectStage(false);
      setRejectReason('');

      // If admin and this notification is about a booking request, show approve/reject UI
      if (isAdmin && item.bookingId && (item.title || '').toLowerCase().includes('booking')) {
        setSelectedNotif(item);
        // fetch booking details to show in modal
        try {
          const bk = await bookingService.getBooking(item.bookingId);
          setBookingData(bk);
          // Also fetch user data of the requestor
          const targetUid = bk?.userId || bk?.user || item.createdBy;
          if (targetUid) {
            fetchUserData(targetUid);
          }
        } catch (e) {
          console.warn('failed to load booking data', e);
          setBookingData(null);
        }
        setModalVisible(true);
        return;
      }

      // If it's a lecture cancellation or online move (User View)
      if (item.type === 'lecture_cancelled' || item.type === 'lecture_online' || item.type === 'online_cancelled') {
        setSelectedNotif(item);
        // Navigation is preferred for these as they have dedicated detail screens
        nav.navigate('LectureDetails', {
          lectureId: item.lectureId,
          courseId: item.courseId,
          date: item.date,
          reason: item.reason,
          status: item.type === 'lecture_cancelled' || item.type === 'online_cancelled' ? 'cancelled' : 'online',
          zoomLink: item.zoomLink
        });
        return;
      }

      // If it's a lecturer signup (Special Case)
      if (isAdmin && (getNotificationType(item) === 'lecturer_signup')) {
        setSelectedNotif(item);
        setBookingData(null); // Explicitly clear any stale booking data
        if (item.createdBy) {
          fetchUserData(item.createdBy);
        }
        setModalVisible(true);
        return;
      }

      // If it's a generic notification but has a createdBy (e.g. Issue Report, Lecture Request)
      if (isAdmin && item.createdBy && !item.bookingId) {
        // If it's an issue report, navigate to Maintenance hub
        if (getNotificationType(item) === 'issue') {
          nav.navigate('Maintenance', { reportId: item.reportId });
          return;
        }
        setSelectedNotif(item);
        setBookingData(null);
        fetchUserData(item.createdBy);
        setModalVisible(true);
        return;
      }

      // Otherwise, navigate to booking detail if bookingId exists, or default behavior
      // Otherwise, show detail slip modal for regular users if bookingId exists
      if (item.bookingId) {
        setSelectedNotif(item);
        try {
          const bk = await bookingService.getBooking(item.bookingId);
          setBookingData(bk);
          setUserModalVisible(true);
        } catch (e) {
          console.warn('failed to load booking for slip', e);
          // fallback to navigation if slip fails
          nav.navigate('BookingDetail', { bookingId: item.bookingId });
        }
        return;
      }

      // If it's a lecture cancellation, navigate to LectureDetails
      if (item.type === 'lecture_cancelled') {
        nav.navigate('LectureDetails', {
          lectureId: item.lectureId,
          courseId: item.courseId,
          date: item.date,
          reason: item.reason,
          status: 'cancelled'
        });
        return;
      }

      // If it's a hall availability alert
      if (item.type === 'availability' && item.hallId) {
        nav.navigate('HallDetails', { hallId: item.hallId, selectDate: item.date });
        return;
      }

      // If item has a target screen and params, try to navigate (fallback behavior)
      if (item.targetScreen) {
        try { nav.navigate(item.targetScreen, item.params || {}); } catch (e) { /* ignore */ }
        return;
      }

      // Fallback: Display general notifications in a premium native Alert box
      Alert.alert(item.title || 'Information', item.body || '');
    } catch (err) {
      console.warn('openNotification error', err);
    }
  };

  const handleDeleteNotification = (notifId) => {
    Alert.alert('Delete notification', 'Are you sure you want to delete this notification?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            setDeletingId(notifId);
            await deleteNotification(notifId);
            setNotifications((prev) => (prev || []).filter(n => n.id !== notifId));
          } catch (e) {
            console.warn('failed to delete notification', e);
            Alert.alert('Error', 'Failed to delete notification');
          } finally {
            setDeletingId(null);
          }
        }
      }
    ]);
  };

  const getNotificationType = (notif) => {
    if (!notif) return 'general';
    if (notif.type === 'lecture_cancelled' || notif.type === 'online_cancelled') return 'lecture_cancelled';
    if (notif.type === 'lecture_online') return 'lecture_online';
    const title = (notif.title || '').toLowerCase();
    if (title.includes('reschedule')) return 'reschedule';
    if (title.includes('booking')) return 'booking';
    if (title.includes('lecturer signup')) return 'lecturer_signup';
    if (title.includes('problem reported') || title.includes('issue')) return 'issue';
    return 'general';
  };

  const handleVerifyLecturer = async (isApproved) => {
    if (!userData || !userData.uid) {
      // Fallback to fetchUserData if it hasn't loaded yet? Or just return
      if (selectedNotif && selectedNotif.createdBy) {
        await fetchUserData(selectedNotif.createdBy);
      } else return;
    }
    setProcessing(true);
    try {
      const targetUid = userData?.uid || selectedNotif?.createdBy;
      await authService.updateUserProfile(targetUid, { isVerified: isApproved });

      // Notify the user
      const title = isApproved ? 'Account Verified' : 'Account Verification Update';
      const body = isApproved
        ? 'Your lecturer account has been successfully verified! You now have full access to the portal.'
        : 'Your account verification request was not approved at this time. Please contact administration for more details.';

      await createNotification({ recipientId: targetUid, title, body });

      // Mark this notification as read
      if (selectedNotif) {
        try { await markNotificationRead(selectedNotif.id); } catch (e) { }
        setNotifications((prev) => prev.map(p => p.id === selectedNotif.id ? { ...p, read: true } : p));
      }

      setModalVisible(false);
      setSelectedNotif(null);
      setUserData(null);
      Alert.alert('Success', isApproved ? 'Lecturer has been verified.' : 'Verification rejected.');
    } catch (e) {
      console.warn('verify lecturer failed', e);
      Alert.alert('Error', 'Failed to process verification.');
    } finally {
      setProcessing(false);
    }
  };

  const handleBookingAction = async (action) => {
    if (!selectedNotif || !selectedNotif.bookingId) return;
    setProcessing(true);
    try {
      const user = authService.getCurrentUser();
      const uid = user ? user.uid : null;
      const newStatus = action === 'approve' ? 'approved' : 'rejected';
      const updateData = { status: newStatus, updatedBy: uid };
      if (action === 'reject') {
        updateData.rejectionReason = rejectReason || 'No reason provided';
      }
      await bookingService.updateBooking(selectedNotif.bookingId, updateData);
      // Ensure user receives a notification about the status change
      try {
        const title = newStatus.toLowerCase() === 'approved' ? 'Booking approved' : (newStatus.toLowerCase() === 'cancelled' || newStatus.toLowerCase() === 'rejected' ? 'Booking cancelled' : `Booking ${newStatus}`);
        let body = `Your booking for ${bookingData && bookingData.hallName ? bookingData.hallName : 'the hall'} on ${bookingData && bookingData.date ? bookingData.date : ''} is now ${newStatus}.`;
        if (action === 'reject' && rejectReason) body += ` Reason: ${rejectReason}`;
        const recipientId = bookingData && (bookingData.userId || bookingData.user) ? (bookingData.userId || bookingData.user) : null;
        if (recipientId) {
          try {
            await createNotification({ recipientId, forRole: null, title, body, bookingId: selectedNotif.bookingId, createdBy: uid });
          } catch (notifyErr) {
            console.warn('failed to create notification for user (client-side)', notifyErr);
          }
        }
      } catch (e) {
        console.warn('createNotification wrapper failed', e);
      }
      // mark notification read
      try { await markNotificationRead(selectedNotif.id); } catch (e) { }
      setNotifications((prev) => prev.map(p => p.id === selectedNotif.id ? { ...p, read: true } : p));
      setModalVisible(false);
      setSelectedNotif(null);
      setRejectStage(false);
      setRejectReason('');
      setBookingData(null);
    } catch (e) {
      console.warn('booking action failed', e);
    } finally {
      setProcessing(false);
    }
  };

  const handleOpenLocation = async () => {
    if (!bookingData || !bookingData.hallId) {
      Alert.alert('Error', 'Hall details not available.');
      return;
    }

    try {
      setDownloading(true); // Re-use downloading state for loading indicator
      const hall = await hallService.getHall(bookingData.hallId);
      setDownloading(false);

      if (!hall) {
        Alert.alert('Error', 'Hall details not found.');
        return;
      }

      // Check for coords or latitude/longitude
      const lat = hall.latitude || (hall.coords && hall.coords.latitude);
      const lng = hall.longitude || (hall.coords && hall.coords.longitude);

      if (!lat || !lng) {
        Alert.alert('Info', 'Geographic coordinates are not set for this venue.');
        return;
      }

      const url = Platform.select({
        ios: `maps:0,0?q=${lat},${lng}`,
        android: `geo:0,0?q=${lat},${lng}(${hall.name || hall.hallName})`
      }) || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
      }
    } catch (err) {
      setDownloading(false);
      console.error('Error opening maps:', err);
      Alert.alert('Error', 'Could not open map application.');
    }
  };

  const handleDownloadPDF = async () => {
    if (!bookingData || !selectedNotif) return;
    setDownloading(true);
    try {
      const hall = await hallService.getHall(bookingData.hallId);
      const lat = hall ? (hall.latitude || (hall.coords && hall.coords.latitude)) : null;
      const lng = hall ? (hall.longitude || (hall.coords && hall.coords.longitude)) : null;
      const mapUrl = lat && lng ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null;

      const html = `
        <html>
        <head>
          <style>
            body { font-family: 'Helvetica', sans-serif; padding: 40px; color: #333; }
            .header { text-align: center; border-bottom: 2px solid #7B1113; padding-bottom: 15px; margin-bottom: 30px; }
            .logo { color: #7B1113; font-size: 24px; font-weight: bold; }
            .slip-title { font-size: 18px; color: #555; margin-top: 5px; }
            .details { width: 100%; border-collapse: collapse; }
            .details th, .details td { text-align: left; padding: 12px; border-bottom: 1px solid #eee; }
            .details th { color: #666; width: 35%; font-weight: 600; font-size: 14px; }
            .details td { color: #333; font-size: 14px; }
            .footer { margin-top: 50px; text-align: center; font-size: 12px; color: #999; border-top: 1px solid #eee; padding-top: 20px; }
            .status { font-weight: bold; color: #1E8E3E; }
            .highlight { color: #7B1113; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="logo">UNIVERSITY OF SRI JAYEWARDENEPURA</div>
            <div class="slip-title">Booking Verification Slip</div>
          </div>
          <table class="details">
            <tr>
              <th>Hall Name</th>
              <td class="highlight">
                ${bookingData.hallName || '-'}
                ${mapUrl ? `
                  <a href="${mapUrl}" style="text-decoration: none; margin-left: 10px; color: #7B1113; font-weight: bold; font-size: 12px;">
                    📍 VIEW LOCATION
                  </a>` : ''}
              </td>
            </tr>
            <tr><th>Date</th><td>${bookingData.date || '-'}</td></tr>
            <tr><th>Time Slot</th><td>${bookingData.timeSlot || '-'}</td></tr>
            <tr><th>Purpose</th><td>${bookingData.purpose || '-'}</td></tr>
            <tr><th>Reference ID</th><td>${selectedNotif.bookingId || '-'}</td></tr>
            <tr><th>User</th><td>${bookingData.userEmail || '-'}</td></tr>
            <tr><th>Status</th><td class="status">${(bookingData.status || 'Confirmed').toUpperCase()}</td></tr>
          </table>
          <div class="footer">
            Generated on ${new Date().toLocaleString()}<br>
            University of Sri Jayewardenepura, Sri Lanka<br>
            <i>This is a computer-generated document and does not require a physical signature.</i>
          </div>
        </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html, base64: false });

      if (Platform.OS === 'ios') {
        await Sharing.shareAsync(uri);
      } else {
        const permission = await Sharing.isAvailableAsync();
        if (permission) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: 'Download Booking Slip',
            UTI: 'com.adobe.pdf'
          });
        }
      }
    } catch (e) {
      console.warn('PDF generation failed', e);
      Alert.alert('Error', 'Failed to generate PDF slip.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return (<View style={styles.center}><ActivityIndicator size="large" color="#7B1113" /></View>);

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#5A0B0D']}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={() => nav.goBack()} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={24} color="#D4AF37" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Notifications</Text>
            <TouchableOpacity style={styles.headerIcon} onPress={() => Alert.alert('Info', 'Tap a notification to mark as read.')}>
              <Ionicons name="information-circle-outline" size={24} color="#fff" />
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.card, item.read ? styles.cardRead : styles.cardUnread]}
            onPress={() => openNotification(item)}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeader}>
              {/* Icon based on Type */}
              <View style={[styles.iconBox, item.read ? styles.iconBoxRead : styles.iconBoxUnread]}>
                <Ionicons
                  name={
                    item.type === 'lecture_cancelled' || item.type === 'online_cancelled' ? 'warning' :
                      item.type === 'lecture_online' ? 'videocam' :
                        item.title?.toLowerCase().includes('approved') ? 'checkmark-circle' :
                          item.title?.toLowerCase().includes('booking') ? 'calendar' :
                            item.title?.toLowerCase().includes('reschedule') ? 'repeat' :
                              'notifications'
                  }
                  size={20}
                  color={item.read ? '#777' : (item.type === 'lecture_cancelled' || item.type === 'online_cancelled' ? '#ff4d4d' : (item.type === 'lecture_online' ? '#9b59b6' : '#7B1113'))}
                />
              </View>
              <View style={styles.textContainer}>
                <Text style={[styles.title, item.read ? styles.textRead : styles.textUnread]}>{item.title}</Text>
                <Text style={styles.timestamp}>
                  {item.createdAt && item.createdAt.toDate
                    ? item.createdAt.toDate().toLocaleDateString()
                    : 'Recently'}
                </Text>
              </View>

              <TouchableOpacity onPress={() => handleDeleteNotification(item.id)} disabled={deletingId === item.id} style={styles.deleteBtn}>
                {deletingId === item.id ? (
                  <ActivityIndicator size="small" color="#C5221F" />
                ) : (
                  <Ionicons name="trash-outline" size={18} color="#ccc" />
                )}
              </TouchableOpacity>
            </View>

            <Text style={styles.body} numberOfLines={3}>{item.body}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconBg}>
              <Ionicons name="notifications-off-outline" size={40} color="#999" />
            </View>
            <Text style={styles.emptyText}>You have no notifications</Text>
          </View>
        }
      />

      {/* Admin approve/reject modal - Redesigned as Digital Slip */}
      <Modal visible={modalVisible} animationType="fade" transparent onRequestClose={() => { if (!processing) { setModalVisible(false); setSelectedNotif(null); setRejectStage(false); setRejectReason(''); setUserData(null); setBookingData(null); } }}>
        <View style={styles.modalOverlay}>
          <View style={styles.slipContainer}>
            <View style={styles.slipHeader}>
              <View style={styles.slipLogoContainer}>
                <Ionicons name="shield-checkmark" size={24} color="#7B1113" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.slipTitle}>
                  {getNotificationType(selectedNotif) === 'booking' ? 'Booking Approval' :
                    getNotificationType(selectedNotif) === 'lecturer_signup' ? 'Lecturer Verification' :
                      'Administrative Review'}
                </Text>
                <Text style={styles.slipSubtitle}>Administrative Review Portal</Text>
              </View>
              <TouchableOpacity onPress={() => { setModalVisible(false); setRejectStage(false); setRejectReason(''); setUserData(null); setBookingData(null); }}>
                <Ionicons name="close-circle" size={28} color="#999" />
              </TouchableOpacity>
            </View>

            <View style={styles.slipDivider} />

            <View style={styles.slipBody}>
              {getNotificationType(selectedNotif) === 'booking' && bookingData ? (
                <>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Venue/Hall</Text>
                    <Text style={styles.slipValueBold}>{bookingData.hallName || '-'}</Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Scheduled Date</Text>
                    <Text style={styles.slipValue}>{bookingData.date || '-'}</Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Time Window</Text>
                    <Text style={styles.slipValue}>{bookingData.timeSlot || '-'}</Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Primary Purpose</Text>
                    <Text style={styles.slipValue} numberOfLines={2}>{bookingData.purpose || '-'}</Text>
                  </View>
                </>
              ) : getNotificationType(selectedNotif) === 'lecturer_signup' ? (
                <>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Signup Date</Text>
                    <Text style={styles.slipValue}>
                      {selectedNotif?.createdAt && selectedNotif.createdAt.toDate
                        ? selectedNotif.createdAt.toDate().toLocaleDateString()
                        : 'Recently'}
                    </Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Type</Text>
                    <Text style={styles.slipValue}>{userData?.lecturerType || 'Lecturer'}</Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Organization</Text>
                    <Text style={styles.slipValue}>{userData?.organization || '-'}</Text>
                  </View>
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Qualification</Text>
                    <Text style={styles.slipValueBold} numberOfLines={1}>{userData?.qualifications || '-'}</Text>
                  </View>
                </>
              ) : (
                <View style={{ marginBottom: 15 }}>
                  <Text style={styles.slipLabel}>Detail Message</Text>
                  <Text style={styles.slipValue}>{selectedNotif ? selectedNotif.body : 'No additional information'}</Text>
                </View>
              )}

              {/* Requester Info Shortcut */}
              <TouchableOpacity
                style={styles.requesterInfoCard}
                onPress={() => setProfileModalVisible(true)}
                disabled={!userData && loadingUser}
              >
                <View style={styles.requesterAvatar}>
                  <Text style={styles.avatarText}>
                    {userData ? (userData.name || userData.displayName)?.charAt(0) : (bookingData?.userEmail?.charAt(0) || selectedNotif?.body?.charAt(0) || '?')}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.requesterLabel}>Requested By</Text>
                  <Text style={styles.requesterName} numberOfLines={1}>
                    {userData ? (userData.name || userData.displayName) : (bookingData?.userEmail || (loadingUser ? 'Loading Profile...' : 'Unknown Requester'))}
                  </Text>
                </View>
                <View style={styles.viewInfoBtn}>
                  <Text style={styles.viewInfoText}>VIEW INFO</Text>
                  <Ionicons name="chevron-forward" size={12} color="#7B1113" />
                </View>
              </TouchableOpacity>
            </View>

            {rejectStage ? (
              <View style={styles.adminActionArea}>
                <Text style={styles.rejectLabel}>REJECTION REASON</Text>
                <TextInput
                  value={rejectReason}
                  onChangeText={setRejectReason}
                  placeholder="Explain why this request is being rejected..."
                  placeholderTextColor="#aaa"
                  style={styles.reasonInput}
                  multiline
                />
                <View style={styles.modalActions}>
                  <TouchableOpacity disabled={processing} onPress={() => { setRejectStage(false); setRejectReason(''); }} style={styles.cancelBtn}>
                    <Text style={styles.cancelBtnText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity disabled={processing} onPress={() => handleBookingAction('reject')} style={styles.confirmRejectBtnAdmin}>
                    <Text style={styles.confirmRejectText}>{processing ? 'Processing...' : 'CONFIRM REJECT'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.adminActionArea}>
                <View style={styles.modalActions}>
                  {getNotificationType(selectedNotif) === 'booking' && (
                    <>
                      <TouchableOpacity disabled={processing} onPress={() => setRejectStage(true)} style={styles.rejectBtnAdmin}>
                        <Text style={styles.rejectBtnTextAdmin}>REJECT</Text>
                      </TouchableOpacity>
                      <TouchableOpacity disabled={processing} onPress={() => {
                        Alert.alert('Confirm Approval', 'Are you sure you want to approve this booking request?', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Approve', style: 'default', onPress: () => handleBookingAction('approve') }
                        ]);
                      }} style={styles.approveBtnAdmin}>
                        <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.actionGradient}>
                          <Text style={styles.approveBtnTextAdmin}>{processing ? '...' : 'APPROVE'}</Text>
                        </LinearGradient>
                      </TouchableOpacity>
                    </>
                  )}
                  {getNotificationType(selectedNotif) === 'lecturer_signup' && (
                    <>
                      <TouchableOpacity disabled={processing} onPress={() => handleVerifyLecturer(false)} style={styles.rejectBtnAdmin}>
                        <Text style={styles.rejectBtnTextAdmin}>DECLINE</Text>
                      </TouchableOpacity>
                      <TouchableOpacity disabled={processing} onPress={() => {
                        Alert.alert('Verify Lecturer', 'Verify this lecturer and grant them portal access?', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Verify', style: 'default', onPress: () => handleVerifyLecturer(true) }
                        ]);
                      }} style={styles.approveBtnAdmin}>
                        <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.actionGradient}>
                          <Text style={styles.approveBtnTextAdmin}>{processing ? '...' : 'VERIFY USER'}</Text>
                        </LinearGradient>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </View>
            )}

            <Text style={styles.slipFooter}>University Administration Portal</Text>
          </View>
        </View>
      </Modal>

      {/* User Profile Modal */}
      <Modal
        visible={profileModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setProfileModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.profileModal}>
            <View style={styles.profileHeader}>
              <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.profileGradient}>
                <TouchableOpacity style={styles.profileClose} onPress={() => setProfileModalVisible(false)}>
                  <Ionicons name="close" size={24} color="#fff" />
                </TouchableOpacity>
                <View style={styles.profileAvatarLarge}>
                  <Text style={styles.avatarTextLarge}>
                    {userData ? (userData.name || userData.displayName)?.charAt(0) : '?'}
                  </Text>
                </View>
                <Text style={styles.profileName}>{userData?.name || userData?.displayName || 'Unknown User'}</Text>
                <Text style={styles.profileRole}>{userData?.role?.toUpperCase() || 'USER'}</Text>
              </LinearGradient>
            </View>

            <View style={styles.profileBody}>
              <View style={styles.profileInfoRow}>
                <Ionicons name="mail-outline" size={20} color="#7B1113" />
                <View style={styles.profileInfoText}>
                  <Text style={styles.infoLabel}>Email Address</Text>
                  <Text style={styles.infoValue}>
                    {userData?.email || bookingData?.userEmail || (selectedNotif?.body?.includes('@') ? selectedNotif.body.split(' ').find(s => s.includes('@')) : 'No Email')}
                  </Text>
                </View>
              </View>

              <View style={styles.profileInfoRow}>
                <Ionicons name="business-outline" size={20} color="#7B1113" />
                <View style={styles.profileInfoText}>
                  <Text style={styles.infoLabel}>Department / Faculty</Text>
                  <Text style={styles.infoValue}>{userData?.department || userData?.faculty || '-'}</Text>
                </View>
              </View>

              {userData?.role === 'lecturer' && (
                <>
                  <View style={styles.profileInfoRow}>
                    <Ionicons name="ribbon-outline" size={20} color="#7B1113" />
                    <View style={styles.profileInfoText}>
                      <Text style={styles.infoLabel}>Organization / Affiliation</Text>
                      <Text style={styles.infoValue}>{userData?.organization || '-'}</Text>
                    </View>
                  </View>
                  <View style={styles.profileInfoRow}>
                    <Ionicons name="school-outline" size={20} color="#7B1113" />
                    <View style={styles.profileInfoText}>
                      <Text style={styles.infoLabel}>Qualifications</Text>
                      <Text style={styles.infoValue}>{userData?.qualifications || '-'}</Text>
                    </View>
                  </View>
                </>
              )}

              {userData?.role === 'student' && (
                <>
                  <View style={styles.profileInfoRow}>
                    <Ionicons name="book-outline" size={20} color="#7B1113" />
                    <View style={styles.profileInfoText}>
                      <Text style={styles.infoLabel}>Degree Program</Text>
                      <Text style={styles.infoValue}>{userData?.degree || '-'}</Text>
                    </View>
                  </View>
                  <View style={styles.profileInfoRow}>
                    <Ionicons name="calendar-outline" size={20} color="#7B1113" />
                    <View style={styles.profileInfoText}>
                      <Text style={styles.infoLabel}>Academic Year</Text>
                      <Text style={styles.infoValue}>{userData?.academicYear || '-'}</Text>
                    </View>
                  </View>
                  <View style={styles.profileInfoRow}>
                    <Ionicons name="id-card-outline" size={20} color="#7B1113" />
                    <View style={styles.profileInfoText}>
                      <Text style={styles.infoLabel}>AF / AR Numbers</Text>
                      <Text style={styles.infoValue}>
                        AF: {userData?.afNumber || '-'} | AR: {userData?.arNumber || '-'}
                      </Text>
                    </View>
                  </View>
                </>
              )}

              <View style={styles.profileInfoRow}>
                <Ionicons name="call-outline" size={20} color="#7B1113" />
                <View style={styles.profileInfoText}>
                  <Text style={styles.infoLabel}>Phone Number</Text>
                  <Text style={styles.infoValue}>{userData?.phone || userData?.phoneNumber || '-'}</Text>
                </View>
              </View>

              {userData?.studentId && (
                <View style={styles.profileInfoRow}>
                  <Ionicons name="card-outline" size={20} color="#7B1113" />
                  <View style={styles.profileInfoText}>
                    <Text style={styles.infoLabel}>Student ID</Text>
                    <Text style={styles.infoValue}>{userData.studentId}</Text>
                  </View>
                </View>
              )}
            </View>

            <TouchableOpacity style={styles.profileCloseBtn} onPress={() => setProfileModalVisible(false)}>
              <Text style={styles.profileCloseBtnText}>CLOSE</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* User notification detail slip modal */}
      <Modal
        visible={userModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => { setUserModalVisible(false); setSelectedNotif(null); setBookingData(null); }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.slipContainer}>
            <View style={styles.slipHeader}>
              <View style={[styles.slipLogoContainer, selectedNotif?.type === 'booking_assigned' && { backgroundColor: '#FEF9E7' }]}>
                <Ionicons 
                  name={selectedNotif?.type === 'booking_assigned' ? "shield-checkmark" : "school"} 
                  size={24} 
                  color={selectedNotif?.type === 'booking_assigned' ? "#D4AF37" : "#7B1113"} 
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.slipTitle}>
                  {selectedNotif?.type === 'booking_assigned' ? 'Event Assignment' : 'Booking Verification'}
                </Text>
                <Text style={styles.slipSubtitle}>
                  {selectedNotif?.type === 'booking_assigned' ? 'Official Assignment Slip' : 'Official Electronic Slip'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => { setUserModalVisible(false); setSelectedNotif(null); setBookingData(null); }}>
                <Ionicons name="close-circle" size={28} color="#999" />
              </TouchableOpacity>
            </View>

            <View style={styles.slipDivider} />

            {bookingData ? (
              <View style={styles.slipBody}>
                <View style={styles.slipRow}>
                  <Text style={styles.slipLabel}>Hall</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.slipValueBold}>{bookingData.hallName || '-'}</Text>
                    <TouchableOpacity onPress={handleOpenLocation} style={{ padding: 4 }}>
                      <Ionicons name="location" size={20} color="#7B1113" />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.slipRow}>
                  <Text style={styles.slipLabel}>Date</Text>
                  <Text style={styles.slipValue}>{bookingData.date || '-'}</Text>
                </View>
                <View style={styles.slipRow}>
                  <Text style={styles.slipLabel}>Time</Text>
                  <Text style={styles.slipValue}>{bookingData.timeSlot || '-'}</Text>
                </View>
                <View style={styles.slipRow}>
                  <Text style={styles.slipLabel}>Purpose</Text>
                  <Text style={styles.slipValue} numberOfLines={2}>{bookingData.purpose || '-'}</Text>
                </View>
                {selectedNotif?.type === 'booking_assigned' && (
                  <View style={styles.slipRow}>
                    <Text style={styles.slipLabel}>Booked By</Text>
                    <Text style={styles.slipValueBold}>{bookingData.bookedBy || bookingData.userName || bookingData.userEmail || 'Faculty/User'}</Text>
                  </View>
                )}
                {selectedNotif?.type === 'booking_assigned' ? (
                  <View style={[styles.slipStatusContainer, { backgroundColor: '#FEF9E7', borderColor: '#FADBD8', borderWidth: 1 }]}>
                    <Text style={[styles.slipStatusText, { color: '#B7950B' }]}>
                      ASSIGNED RESPONSIBLE PERSON
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.slipStatusContainer, { backgroundColor: bookingData.status === 'approved' ? '#E6F4EA' : '#FBEDEC' }]}>
                    <Text style={[styles.slipStatusText, { color: bookingData.status === 'approved' ? '#1E8E3E' : '#7B1113' }]}>
                      {bookingData.status?.toUpperCase() || 'CONFIRMED'}
                    </Text>
                  </View>
                )}
                
                {selectedNotif?.type === 'booking_assigned' && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 15, padding: 10, backgroundColor: '#FEF9E7', borderRadius: 8, borderWidth: 1, borderColor: '#FADBD8' }}>
                    <Ionicons name="information-circle" size={18} color="#B7950B" style={{ marginRight: 6 }} />
                    <Text style={{ fontSize: 11, color: '#7D6608', flex: 1, fontWeight: '500' }}>
                      You are assigned as the responsible person. Please ensure all rules of conduct are maintained during this event.
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.slipEmptyBody}>
                <ActivityIndicator color="#7B1113" />
                <Text style={styles.slipEmptyText}>Loading verification details...</Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 10, alignItems: 'center' }}>
              <TouchableOpacity
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  backgroundColor: '#F8F9FA',
                  borderWidth: 1.5,
                  borderColor: '#EEE',
                  justifyContent: 'center',
                  alignItems: 'center',
                  elevation: 1,
                  shadowColor: '#000',
                  shadowOpacity: 0.05,
                  shadowRadius: 2,
                  shadowOffset: { width: 0, height: 1 }
                }}
                onPress={handleOpenLocation}
                disabled={downloading || !bookingData}
              >
                <Ionicons name="location" size={26} color="#7B1113" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.downloadBtn, { flex: 1, marginTop: 0, marginBottom: 0 }]}
                onPress={handleDownloadPDF}
                disabled={downloading || !bookingData}
              >
                <LinearGradient
                  colors={['#7B1113', '#5A0B0D']}
                  style={styles.downloadGradient}
                >
                  {downloading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
                      <Text style={styles.downloadBtnText}>DOWNLOAD PDF</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>

            <Text style={styles.slipFooter}>University of Sri Jayewardenepura</Text>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA'
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },

  // Header
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 80 : 100,
    zIndex: 10,
    marginBottom: 4,
  },
  headerGradient: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 20,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 4,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  backBtn: { padding: 4 },
  headerIcon: { padding: 4 },

  listContent: {
    padding: 16,
    paddingBottom: 40,
  },

  // Card
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    borderLeftWidth: 4,
  },
  cardUnread: {
    borderLeftColor: '#7B1113', // Maroon
    backgroundColor: '#fff',
  },
  cardRead: {
    borderLeftColor: '#ddd', // Grey
    backgroundColor: '#f9f9f9',
  },

  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconBoxUnread: {
    backgroundColor: '#FBEDEC', // Light Maroon
  },
  iconBoxRead: {
    backgroundColor: '#eee',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    marginBottom: 2,
  },
  textUnread: {
    fontWeight: 'bold',
    color: '#333',
  },
  textRead: {
    fontWeight: '500',
    color: '#666',
  },
  timestamp: {
    fontSize: 11,
    color: '#999',
  },
  deleteBtn: {
    padding: 8,
  },
  body: {
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    marginLeft: 48, // Align with text container
  },

  // Empty
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 80,
  },
  emptyIconBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#eee',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyText: {
    color: '#999',
    fontSize: 16,
    fontWeight: '500',
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  modalBodyText: {
    color: '#666',
    fontSize: 16,
    marginBottom: 20,
    lineHeight: 22,
  },
  bookingDetails: {
    backgroundColor: '#F5F7FA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  detailRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  detailLabel: {
    width: 70,
    fontSize: 13,
    color: '#888',
    fontWeight: '600',
  },
  detailValue: {
    flex: 1,
    fontSize: 13,
    color: '#333',
    fontWeight: '600',
  },

  // Actions
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  rejectBtn: {
    flex: 1,
    backgroundColor: '#FFF5F5',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FCCBCB',
  },
  rejectBtnText: {
    color: '#C5221F',
    fontWeight: 'bold',
  },
  approveBtn: {
    flex: 1,
    backgroundColor: '#7B1113', // Greenish or Gold? sticking to theme of Approve often being positive but system color
    // Let's use a Green for approve to distinguish
    backgroundColor: '#1E8E3E',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    elevation: 2,
  },
  approveBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  },

  // Rejection Stage
  rejectLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  reasonInput: {
    backgroundColor: '#F9F9F9',
    borderRadius: 12,
    padding: 12,
    height: 80,
    textAlignVertical: 'top',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#eee',
    color: '#333',
  },
  backBtnModal: {
    flex: 1,
    backgroundColor: '#eee',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  backBtnText: {
    color: '#666',
    fontWeight: '700',
  },
  confirmRejectBtn: {
    flex: 1,
    backgroundColor: '#C5221F',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  confirmRejectText: {
    color: '#fff',
    fontWeight: 'bold',
  },

  // Slip Styles
  slipContainer: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 24,
    width: width * 0.85,
    alignSelf: 'center',
    elevation: 20,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  slipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  slipLogoContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FBEDEC',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  slipTitle: {
    fontSize: 18,
    fontWeight: 'BOLD',
    color: '#333',
    letterSpacing: 0.5,
  },
  slipSubtitle: {
    fontSize: 12,
    color: '#7B1113',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  slipDivider: {
    height: 1,
    backgroundColor: '#eee',
    marginBottom: 20,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderRadius: 1,
  },
  slipBody: {
    marginBottom: 25,
  },
  slipRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
    alignItems: 'center',
  },
  slipLabel: {
    fontSize: 13,
    color: '#888',
    fontWeight: '500',
  },
  slipValue: {
    fontSize: 14,
    color: '#444',
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
    marginLeft: 20,
  },
  slipValueBold: {
    fontSize: 15,
    color: '#7B1113',
    fontWeight: 'bold',
    textAlign: 'right',
    flex: 1,
    marginLeft: 20,
  },
  slipStatusContainer: {
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  slipStatusText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
  },
  downloadBtn: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 15,
  },
  downloadGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  downloadBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  slipFooter: {
    textAlign: 'center',
    fontSize: 11,
    color: '#bbb',
    fontWeight: '500',
  },
  slipEmptyBody: {
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slipEmptyText: {
    marginTop: 10,
    color: '#999',
    fontSize: 14,
  },

  // Admin Specific Styles (New)
  requesterInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
    marginTop: 5,
    borderWidth: 1,
    borderColor: '#eee',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  requesterAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#7B1113',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  requesterLabel: {
    fontSize: 10,
    color: '#999',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  requesterName: {
    fontSize: 14,
    color: '#333',
    fontWeight: 'bold',
  },
  viewInfoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FBEDEC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  viewInfoText: {
    color: '#7B1113',
    fontSize: 10,
    fontWeight: '700',
  },

  adminActionArea: {
    marginTop: 10,
    marginBottom: 15,
  },
  rejectBtnAdmin: {
    flex: 1,
    backgroundColor: '#FFF',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#C5221F',
  },
  rejectBtnTextAdmin: {
    color: '#C5221F',
    fontWeight: '900',
    letterSpacing: 1,
    fontSize: 13,
  },
  approveBtnAdmin: {
    flex: 2,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#7B1113',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 5 },
  },
  actionGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtnTextAdmin: {
    color: '#fff',
    fontWeight: '900',
    letterSpacing: 1.5,
    fontSize: 14,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  cancelBtnText: {
    color: '#666',
    fontWeight: 'bold',
  },
  confirmRejectBtnAdmin: {
    flex: 2,
    backgroundColor: '#C5221F',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },

  // User Profile Modal Styles
  profileModal: {
    backgroundColor: '#fff',
    borderRadius: 30,
    width: width * 0.88,
    alignSelf: 'center',
    overflow: 'hidden',
    elevation: 25,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  profileHeader: {
    height: 160,
  },
  profileGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 30,
  },
  profileClose: {
    position: 'absolute',
    top: 20,
    right: 20,
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
  },
  profileAvatarLarge: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  avatarTextLarge: {
    color: '#7B1113',
    fontSize: 32,
    fontWeight: '900',
  },
  profileName: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  profileRole: {
    color: '#D4AF37',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 4,
  },
  profileBody: {
    padding: 18,
  },
  profileInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
  },
  profileInfoText: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 11,
    color: '#999',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  infoValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    marginTop: 1,
  },
  profileCloseBtn: {
    marginHorizontal: 18,
    marginBottom: 18,
    backgroundColor: '#F5F5F5',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eee',
  },
  profileCloseBtnText: {
    color: '#666',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 1,
  },
});
