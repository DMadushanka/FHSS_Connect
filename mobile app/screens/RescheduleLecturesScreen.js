import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    Alert,
    Dimensions,
    RefreshControl
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { timetableService, courseService, bookingService, hallService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width } = Dimensions.get('window');

const THEME = {
    maroon: '#7B1113',
    gold: '#D4AF37',
    white: '#FFFFFF',
    background: '#F5F7FA',
    card: '#FFFFFF',
    textDark: '#2C3E50',
    textLight: '#7F8C8D',
    success: '#27AE60',
    danger: '#E74C3C',
    warning: '#F39C12'
};

export default function RescheduleLecturesScreen({ navigation }) {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [cancelledLectures, setCancelledLectures] = useState([]);
    const [userRole, setUserRole] = useState(null);

    useFocusEffect(
        React.useCallback(() => {
            fetchCancelledLectures();
        }, [])
    );

    const fetchCancelledLectures = async (isRefreshing = false) => {
        try {
            if (isRefreshing) setRefreshing(true);

            const user = authService.getCurrentUser();
            if (!user) return;

            const cacheKey = `@CancelledLecturesCache:${user.uid}`;
            if (!isRefreshing) {
                try {
                    const cachedStr = await AsyncStorage.getItem(cacheKey);
                    if (cachedStr) {
                        const cachedData = JSON.parse(cachedStr);
                        if (cachedData && Array.isArray(cachedData)) {
                            setCancelledLectures(cachedData);
                            setLoading(false);
                        }
                    }
                } catch (cacheErr) {
                    console.warn("Failed to load cancelled lectures cache:", cacheErr);
                }
            }

            // Only show spinner if cache is empty
            if (!isRefreshing && cancelledLectures.length === 0) {
                setLoading(true);
            }

            const profile = await authService.getUserProfile(user.uid);
            if (!profile) return;
            setUserRole(profile.role);

            const savedCourseIds = profile.savedCourses || [];
            
            // Check if user is admin-type
            const adminRoles = [
                'admin', 'board', 'staff', 'Hall_Manager', 'Booking_Manager', 
                'Slider_manager', 'Department_Admin', 'Department_Head', 'Admin_Assistant'
            ];
            const isAdmin = adminRoles.some(r => r.toLowerCase() === (profile.role || '').toLowerCase());

            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 45); // Fetch a bit more to be safe
            const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0];

            // Fetch data - Robust pattern as used in WebApp to ensure consistency across data formats
            const [entries, courses, allPotentialReschedules] = await Promise.all([
                timetableService.getAllTimetableEntries(),
                courseService.getAllCourses(),
                bookingService.getRescheduleBookings(null, thirtyDaysAgoStr)
            ]);

            // Also fetch any cancelled reschedules to ensure we don't miss ones older than thirtyDaysAgo
            const cancelledReschedules = await bookingService.getCancelledRescheduleBookings();
            
            // Merge and dedup bookings
            const bookings = [...allPotentialReschedules];
            const existingIds = new Set(bookings.map(b => b.id));
            cancelledReschedules.forEach(cr => {
                if (!existingIds.has(cr.id)) {
                    bookings.push(cr);
                }
            });

            const userCourses = courses.filter(c => savedCourseIds.includes(c.id));
            const cleanUserCourses = userCourses.map(c => ({
                id: c.id,
                code: (c.code || '').toLowerCase().replace(/\s+/g, ''),
                name: (c.name || '').toLowerCase().replace(/\s+/g, '')
            }));
            
            // Pre-index bookings for O(1) lookup
            // Key format: courseId-originalDate or courseCode-originalDate
            const bookingsLookup = {};
            bookings.forEach(b => {
                if (b.status === 'cancelled' || b.status === 'rejected') return;
                // Only consider bookings that could be reschedules or extras
                if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return;

                const origDate = String(b.originalDate || b.date || '');
                if (b.courseId) {
                    const key = `${b.courseId}-${origDate}`;
                    if (!bookingsLookup[key]) bookingsLookup[key] = [];
                    bookingsLookup[key].push(b);
                }
                if (b.courseCode) {
                    const key = `${b.courseCode.toLowerCase().replace(/\s+/g, '')}-${origDate}`;
                    if (!bookingsLookup[key]) bookingsLookup[key] = [];
                    bookingsLookup[key].push(b);
                }
            });

            // Helper to check if a user should see a specific course/lecture
            const hasAccess = (cId, cCode, cName) => {
                if (isAdmin) return true;
                if (!savedCourseIds || savedCourseIds.length === 0) return false;

                // Robust match against user's saved courses
                return cleanUserCourses.some(c => {
                    const matchId = cId && c.id === cId;
                    const matchCode = (cCode && c.code && cCode.toLowerCase().replace(/\s+/g, '') === c.code) ||
                                     (cName && c.code && cName.toLowerCase().includes(c.code));
                    const matchName = cName && c.name && cName.toLowerCase().replace(/\s+/g, '') === c.name;
                    
                    return matchId || matchCode || matchName;
                });
            };

            // 1. Find cancelled regular lectures
            let cancelledList = [];

            entries.forEach(entry => {
                // Robustly find the course object for this entry (matching webapp logic)
                const courseObj = courses.find(c => {
                    const matchId = entry.courseId === c.id;
                    const matchName = entry.courseName === c.name;
                    const matchCode = (entry.courseCode && c.code && entry.courseCode.toLowerCase() === c.code.toLowerCase()) ||
                                     (entry.courseName && c.code && entry.courseName.toLowerCase().includes(c.code.toLowerCase()));
                    return matchId || matchName || matchCode;
                });

                const effectiveCourseId = entry.courseId || courseObj?.id;
                const effectiveCourseCode = entry.courseCode || courseObj?.code || 'Unknown';
                const effectiveCourseName = entry.courseName || courseObj?.name || 'Unknown Course';

                const isMyCourse = hasAccess(effectiveCourseId, effectiveCourseCode, effectiveCourseName);
                if (!isMyCourse) return;

                // Process Physical Cancellations
                if (entry.cancelledDates && Array.isArray(entry.cancelledDates)) {
                    entry.cancelledDates.forEach(cancelInfo => {
                        const cancelDate = String(cancelInfo.date || '');
                        if (!cancelDate) return;

                        // Check if this specific cancellation already has a reschedule
                        let resBooking = bookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected') return false;
                            if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return false;
                            
                            const origDate = String(b.originalDate || b.date || '');
                            if (origDate !== cancelDate) return false;

                            const normBCode = b.courseCode ? b.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                            const normBName = b.courseName ? b.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryName = entry.courseName ? entry.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryCode = entry.courseCode ? entry.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                            
                            const matchId = (b.courseId && (b.courseId === effectiveCourseId || b.courseId === entry.courseId));
                            const matchCode = normBCode && (
                                (effectiveCourseCode && normBCode === effectiveCourseCode.toLowerCase().replace(/\s+/g, '')) ||
                                (normEntryCode && normEntryCode.includes(normBCode)) ||
                                (normEntryName && normEntryName.includes(normBCode))
                            );
                            const matchName = normBName && normEntryName && (normEntryName.includes(normBName) || normBName.includes(normEntryName));
                            
                            return matchId || matchCode || matchName;
                        });

                        cancelledList.push({
                            id: `${entry.id}-${cancelDate}`,
                            timetableId: entry.id,
                            courseId: effectiveCourseId,
                            courseCode: effectiveCourseCode,
                            courseName: effectiveCourseName,
                            originalHallName: entry.hallName,
                            startTime: entry.startTime,
                            endTime: entry.endTime,
                            cancelledDate: cancelDate,
                            reason: cancelInfo.reason || 'Not specified',
                            isRescheduled: !!resBooking,
                            hasBeenRescheduled: !!resBooking,
                            rescheduledStatus: resBooking?.status,
                            rescheduledDate: resBooking?.date,
                            rescheduledSlot: resBooking?.timeSlot,
                            rescheduledHall: resBooking?.hallName,
                            isOnlineReschedule: resBooking?.isOnline,
                            type: 'regular'
                        });
                    });
                }

                // Process Online Cancellations (Lectures moved online then cancelled)
                if (entry.onlineDates && Array.isArray(entry.onlineDates)) {
                    entry.onlineDates.forEach(onlineInfo => {
                        if (onlineInfo.status !== 'cancelled') return;
                        
                        const cancelDate = String(onlineInfo.date || '');
                        if (!cancelDate) return;

                        // Check if this specific online cancellation has a reschedule
                        let resBooking = bookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected') return false;
                            if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return false;
                            
                            const origDate = String(b.originalDate || b.date || '');
                            if (origDate !== cancelDate) return false;

                            const normBCode = b.courseCode ? b.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                            const normBName = b.courseName ? b.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryName = entry.courseName ? entry.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryCode = entry.courseCode ? entry.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                            
                            const matchId = (b.courseId && (b.courseId === effectiveCourseId || b.courseId === entry.courseId));
                            const matchCode = normBCode && (
                                (effectiveCourseCode && normBCode === effectiveCourseCode.toLowerCase().replace(/\s+/g, '')) ||
                                (normEntryCode && normEntryCode.includes(normBCode)) ||
                                (normEntryName && normEntryName.includes(normBCode))
                            );
                            const matchName = normBName && normEntryName && (normEntryName.includes(normBName) || normBName.includes(normEntryName));
                            
                            return matchId || matchCode || matchName;
                        });

                        cancelledList.push({
                            id: `${entry.id}-online-${cancelDate}`,
                            timetableId: entry.id,
                            courseId: effectiveCourseId,
                            courseCode: effectiveCourseCode,
                            courseName: effectiveCourseName,
                            originalHallName: 'Online Session',
                            startTime: onlineInfo.startTime || entry.startTime,
                            endTime: onlineInfo.endTime || entry.endTime,
                            cancelledDate: cancelDate,
                            reason: onlineInfo.cancellationReason || 'Online session cancelled',
                            isRescheduled: !!resBooking,
                            hasBeenRescheduled: !!resBooking,
                            rescheduledStatus: resBooking?.status,
                            rescheduledDate: resBooking?.date,
                            rescheduledSlot: resBooking?.timeSlot,
                            rescheduledHall: resBooking?.hallName,
                            isOnlineReschedule: resBooking?.isOnline,
                            type: 'online'
                        });
                    });
                }
            });

            // 2. Find cancelled rescheduled lectures, extra classes, and special lectures
            bookings.forEach(booking => {
                const supportedTypes = ['extra', 'special'];
                if (supportedTypes.includes(booking.type) && booking.status === 'cancelled') {
                    // Check if this cancelled booking has its OWN reschedule (rescheduling a reschedule)
                    // We check if any active booking has THIS booking's date as its originalDate
                    const resBooking = bookings.find(b => 
                        (b.originalDate === booking.date || b.originalDate === booking.originalDate) && 
                        (b.courseId === booking.courseId || (b.courseCode && b.courseCode === booking.courseCode)) &&
                        b.status !== 'cancelled' && b.status !== 'rejected' &&
                        b.id !== booking.id
                    );

                    cancelledList.push({
                        id: booking.id,
                        bookingId: booking.id,
                        courseId: booking.courseId,
                        courseCode: booking.courseCode,
                        courseName: booking.courseName,
                        originalHallName: booking.hallName,
                        startTime: booking.timeSlot?.split('-')[0] || '',
                        endTime: booking.timeSlot?.split('-')[1] || '',
                        cancelledDate: booking.date,
                        reason: booking.cancellationReason || 'Rescheduled session cancelled',
                        isRescheduled: !!resBooking,
                        hasBeenRescheduled: !!resBooking,
                        rescheduledStatus: resBooking?.status,
                        rescheduledDate: resBooking?.date,
                        rescheduledSlot: resBooking?.timeSlot,
                        rescheduledHall: resBooking?.hallName,
                        isOnlineReschedule: resBooking?.isOnline,
                        isBookingCancellation: true,
                        type: booking.type
                    });
                }
            });

            const parseTimeToMinutes = (timeStr) => {
                if (!timeStr) return 0;
                const cleanTime = timeStr.toUpperCase().replace(/\s+/g, '');
                const isPM = cleanTime.includes('PM');
                const isAM = cleanTime.includes('AM');
                let [h, m] = cleanTime.replace(/[AP]M/, '').split(':').map(Number);
                if (isPM && h < 12) h += 12;
                if (isAM && h === 12) h = 0;
                return h * 60 + (m || 0);
            };

            const now = new Date();
            const currentMinutes = now.getHours() * 60 + now.getMinutes();
            const todayStr = now.toISOString().split('T')[0];

            // Filter out old cancellations
            const displayLimitDate = new Date();
            displayLimitDate.setDate(displayLimitDate.getDate() - 30);
            const displayLimitStr = displayLimitDate.toISOString().split('T')[0];

            const filteredCancelledList = cancelledList.filter(c => {
                // If it's more than 30 days old, hide it
                if (c.cancelledDate < displayLimitStr) return false;

                if (c.hasBeenRescheduled) {
                    // Hide if completed/expired or if the rescheduled lecture has finished
                    if (c.rescheduledStatus === 'completed' || c.rescheduledStatus === 'expired') return false;

                    const resDate = c.rescheduledDate;
                    if (!resDate) return true; // Keep visible if rescheduled date is not yet loaded

                    if (resDate < todayStr) return false;
                    if (resDate === todayStr) {
                        const slotParts = (c.rescheduledSlot || '').split('-');
                        const endTimeStr = slotParts[1] || c.endTime;
                        const endMins = parseTimeToMinutes(endTimeStr);
                        if (endMins <= currentMinutes) return false;
                    }
                    return true;
                } else {
                    // Not rescheduled. Hide if the original cancellation date is in the past or original time has passed.
                    if (c.cancelledDate < todayStr) return false;
                    if (c.cancelledDate === todayStr) {
                        const endMins = parseTimeToMinutes(c.endTime);
                        if (endMins <= currentMinutes) return false;
                    }
                    return true;
                }
            });

            filteredCancelledList.sort((a, b) => b.cancelledDate.localeCompare(a.cancelledDate));
            setCancelledLectures(filteredCancelledList);

            // Save to AsyncStorage cache
            try {
                const cacheKey = `@CancelledLecturesCache:${user.uid}`;
                await AsyncStorage.setItem(cacheKey, JSON.stringify(filteredCancelledList));
            } catch (cacheErr) {
                console.warn("Failed to save cancelled lectures cache:", cacheErr);
            }

            // Mark as seen
            if (profile.uid || user.uid) {
                authService.updateUserProfile(profile.uid || user.uid, {
                    lastVisitedRescheduleAt: new Date().toISOString()
                }).catch(e => console.warn('Silent fail update profile:', e));
            }

        } catch (error) {
            console.error('Error fetching cancelled lectures:', error);
            Alert.alert('Error', 'Failed to load cancelled lectures.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const onRefresh = () => {
        fetchCancelledLectures(true);
    };

    const handleReschedule = (lecture) => {
        // Navigate to MyBookings (BookingScreen) with reschedule context
        navigation.navigate('MyBookings', { 
            rescheduleMode: true,
            courseId: lecture.courseId,
            courseCode: lecture.courseCode,
            courseName: lecture.courseName,
            originalDate: lecture.cancelledDate,
            suggestedDuration: 2
        });
    };

    const renderLectureCard = (lecture) => {
        const dateObj = new Date(lecture.cancelledDate);
        const formattedDate = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        let statusLabel = lecture.isBookingCancellation ? 'RE-RESCHEDULE REQ' : 'PENDING ACTION';
        let statusColor = lecture.isBookingCancellation ? '#8E44AD' : '#E74C3C'; // Purple for re-reschedule
        let statusBg = lecture.isBookingCancellation ? 'rgba(142, 68, 173, 0.1)' : 'rgba(231, 76, 60, 0.1)';
        let cardBorderColor = lecture.isBookingCancellation ? '#8E44AD' : '#E74C3C';
        
        if (lecture.hasBeenRescheduled) {
            if (lecture.rescheduledStatus === 'pending') {
                statusLabel = 'WAITING FOR ADMIN CONFIRM';
                statusColor = '#F39C12';
                statusBg = 'rgba(243, 156, 18, 0.1)';
                cardBorderColor = '#F39C12';
            } else if (lecture.rescheduledStatus === 'approved') {
                const resDate = new Date(lecture.rescheduledDate);
                resDate.setHours(0, 0, 0, 0);
                
                if (resDate < today) {
                    statusLabel = 'COMPLETED';
                    statusColor = '#27AE60';
                    statusBg = 'rgba(39, 174, 96, 0.1)';
                    cardBorderColor = '#27AE60';
                } else {
                    statusLabel = 'RESCHEDULED';
                    statusColor = '#2ECC71';
                    statusBg = 'rgba(46, 204, 113, 0.1)';
                    cardBorderColor = '#2ECC71';
                }
            }
        }

        return (
            <View key={lecture.id} style={[styles.premiumCard, { borderLeftColor: cardBorderColor }]}>
                {/* Header: Course & Status */}
                <View style={styles.cardHeader}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.courseNoText}>{lecture.courseCode} {lecture.isBookingCancellation ? '• MAKEUP SESSION' : ''}</Text>
                        <Text style={styles.courseTitleText}>{lecture.courseName}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: statusBg, borderColor: statusColor }]}>
                        <Text style={[styles.statusBadgeText, { color: statusColor }]}>{statusLabel}</Text>
                    </View>
                </View>

                <View style={styles.divider} />

                {/* Body: Original Schedule Info */}
                <View style={styles.cardBody}>
                    <View style={styles.detailRow}>
                        <View style={styles.iconContainer}>
                            <Ionicons name="calendar" size={18} color={THEME.maroon} />
                        </View>
                        <View>
                            <Text style={styles.detailLabel}>{lecture.isBookingCancellation ? 'Makeup Session Date' : 'Cancelled Session Date'}</Text>
                            <Text style={styles.detailValue}>{formattedDate}</Text>
                        </View>
                    </View>

                    <View style={styles.detailRow}>
                        <View style={styles.iconContainer}>
                            <Ionicons name="time" size={18} color={THEME.maroon} />
                        </View>
                        <View>
                            <Text style={styles.detailLabel}>{lecture.isBookingCancellation ? 'Makeup Time Slot' : 'Original Time Slot'}</Text>
                            <Text style={styles.detailValue}>{lecture.startTime} — {lecture.endTime}</Text>
                        </View>
                    </View>

                    <View style={styles.detailRow}>
                        <View style={styles.iconContainer}>
                            <Ionicons name="location" size={18} color={THEME.maroon} />
                        </View>
                        <View>
                            <Text style={styles.detailLabel}>{lecture.isBookingCancellation ? 'Makeup Venue' : 'Original Venue'}</Text>
                            <Text style={styles.detailValue}>{lecture.originalHallName || 'TBA'}</Text>
                        </View>
                    </View>
                </View>


                {/* Cancellation Reason Section */}
                <View style={styles.reasonContainer}>
                    <View style={styles.reasonHeader}>
                        <Ionicons name="alert-circle" size={16} color="#666" />
                        <Text style={styles.reasonHeaderText}>Reason for cancellation</Text>
                    </View>
                    <Text style={styles.reasonContentText}>{lecture.reason || 'No specific reason provided.'}</Text>
                </View>

                {/* Reschedule Info or Action Button */}
                {lecture.hasBeenRescheduled ? (
                    <View style={[styles.rescheduleInfoBox, { backgroundColor: lecture.rescheduledStatus === 'approved' ? 'rgba(39, 174, 96, 0.05)' : 'rgba(243, 156, 18, 0.05)' }]}>
                        <View style={styles.rescheduleInfoHeader}>
                            <Ionicons 
                                name={lecture.rescheduledStatus === 'approved' ? "checkmark-circle" : "hourglass-outline"} 
                                size={16} 
                                color={lecture.rescheduledStatus === 'approved' ? "#27AE60" : "#F39C12"} 
                            />
                            <Text style={[styles.rescheduleInfoTitle, { color: lecture.rescheduledStatus === 'approved' ? "#27AE60" : "#F39C12" }]}>
                                {lecture.rescheduledStatus === 'approved' ? "Makeup Class Confirmed" : "Makeup Class Pending Approval"}
                            </Text>
                        </View>
                        <View style={styles.rescheduleDetails}>
                            <Text style={styles.rescheduleText}>
                                <Text style={{ fontWeight: 'bold' }}>Date:</Text> {lecture.rescheduledDate}
                            </Text>
                            <Text style={styles.rescheduleText}>
                                <Text style={{ fontWeight: 'bold' }}>Time:</Text> {lecture.rescheduledSlot}
                            </Text>
                            <Text style={styles.rescheduleText}>
                                <Text style={{ fontWeight: 'bold' }}>Venue:</Text> {lecture.rescheduledHall || (lecture.isOnlineReschedule ? 'Online' : 'TBA')}
                            </Text>
                        </View>
                    </View>
                ) : (
                    <TouchableOpacity 
                        style={styles.actionButton}
                        onPress={() => handleReschedule(lecture)}
                    >
                        <LinearGradient
                            colors={['#7B1113', '#4A0A0C']}
                            style={styles.gradientButton}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                        >
                            <Text style={styles.actionButtonText}>Schedule Makeup Session</Text>
                            <Ionicons name="arrow-forward" size={18} color="#FFF" />
                        </LinearGradient>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <LinearGradient colors={[THEME.maroon, '#4A0A0C']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity 
                        onPress={() => {
                            if (navigation.canGoBack()) {
                                navigation.goBack();
                            } else {
                                navigation.navigate('Home');
                            }
                        }} 
                        style={styles.backButton}
                    >
                        <Ionicons name="arrow-back" size={24} color={THEME.gold} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Cancelled Lectures</Text>
                    <View style={{ width: 40 }} />
                </View>
                <Text style={styles.headerSubtitle}>Manage and reschedule missed classes</Text>
            </LinearGradient>

            {loading ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                    <Text style={styles.loadingText}>Loading history...</Text>
                </View>
            ) : cancelledLectures.length === 0 ? (
                <View style={styles.centerContainer}>
                    <Ionicons name="checkmark-circle-outline" size={80} color="#E0E0E0" />
                    <Text style={styles.emptyTitle}>All Caught Up!</Text>
                    <Text style={styles.emptyText}>You don't have any cancelled lectures that need rescheduling.</Text>
                </View>
            ) : (
                <ScrollView 
                    contentContainerStyle={styles.scrollContent} 
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            colors={[THEME.maroon]}
                            tintColor={THEME.maroon}
                        />
                    }
                >
                    {/* Stats Summary */}
                    <View style={styles.statsContainer}>
                        <View style={styles.statBox}>
                            <Text style={styles.statNumber}>{cancelledLectures.length}</Text>
                            <Text style={styles.statLabel}>Total Missed</Text>
                        </View>
                        <View style={styles.statDivider} />
                        <View style={styles.statBox}>
                            <Text style={[styles.statNumber, { color: THEME.danger }]}>
                                {cancelledLectures.filter(l => !l.hasBeenRescheduled).length}
                            </Text>
                            <Text style={styles.statLabel}>Pending Reschedule</Text>
                        </View>
                        <View style={styles.statDivider} />
                        <View style={styles.statBox}>
                            <Text style={[styles.statNumber, { color: THEME.success }]}>
                                {cancelledLectures.filter(l => l.hasBeenRescheduled).length}
                            </Text>
                            <Text style={styles.statLabel}>Resolved</Text>
                        </View>
                    </View>

                    <Text style={styles.sectionTitle}>Cancellation History</Text>
                    {cancelledLectures.map(renderLectureCard)}
                </ScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: THEME.background,
    },
    header: {
        paddingTop: 60,
        paddingBottom: 30,
        paddingHorizontal: 20,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
    },
    headerTop: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    backButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        color: '#FFF',
        fontSize: 22,
        fontWeight: 'bold',
    },
    headerSubtitle: {
        color: 'rgba(255,255,255,0.8)',
        fontSize: 14,
        textAlign: 'center',
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 40,
    },
    loadingText: {
        marginTop: 15,
        color: THEME.textLight,
        fontSize: 16,
    },
    emptyTitle: {
        fontSize: 24,
        fontWeight: 'bold',
        color: THEME.textDark,
        marginTop: 20,
    },
    emptyText: {
        fontSize: 15,
        color: THEME.textLight,
        textAlign: 'center',
        marginTop: 10,
        lineHeight: 22,
    },
    scrollContent: {
        padding: 20,
        paddingBottom: 40,
    },
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 20,
        marginBottom: 25,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
        elevation: 3,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
    },
    statNumber: {
        fontSize: 28,
        fontWeight: '800',
        color: THEME.textDark,
        marginBottom: 4,
    },
    statLabel: {
        fontSize: 11,
        color: THEME.textLight,
        textTransform: 'uppercase',
        fontWeight: '600',
        textAlign: 'center',
    },
    statDivider: {
        width: 1,
        backgroundColor: '#EEEEEE',
        marginHorizontal: 10,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: THEME.textDark,
        marginBottom: 15,
        marginLeft: 5,
    },
    premiumCard: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        marginBottom: 15,
        padding: 15,
        borderLeftWidth: 5,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 10,
    },
    courseNoText: {
        fontSize: 13,
        fontWeight: '800',
        color: THEME.maroon,
        letterSpacing: 0.5,
        marginBottom: 2,
    },
    courseTitleText: {
        fontSize: 16,
        fontWeight: '700',
        color: '#2C3E50',
        lineHeight: 22,
    },
    statusBadge: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 12,
        borderWidth: 1,
    },
    statusBadgeText: {
        fontSize: 10,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    divider: {
        height: 1,
        backgroundColor: '#F0F0F0',
        marginBottom: 10,
    },
    cardBody: {
        marginBottom: 10,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
    },
    iconContainer: {
        width: 28,
        height: 28,
        borderRadius: 8,
        backgroundColor: 'rgba(123, 17, 19, 0.05)',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 10,
    },
    detailLabel: {
        fontSize: 10,
        color: '#7F8C8D',
        fontWeight: '600',
        textTransform: 'uppercase',
    },
    detailValue: {
        fontSize: 14,
        color: '#2C3E50',
        fontWeight: '700',
    },
    reasonContainer: {
        backgroundColor: '#F9F9F9',
        borderRadius: 10,
        padding: 10,
        marginBottom: 12,
    },
    reasonHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 4,
    },
    reasonHeaderText: {
        fontSize: 11,
        color: '#666',
        fontWeight: 'bold',
        marginLeft: 6,
    },
    reasonContentText: {
        fontSize: 13,
        color: '#444',
        fontStyle: 'italic',
        lineHeight: 18,
    },
    rescheduleInfoBox: {
        borderRadius: 12,
        padding: 12,
        marginTop: 5,
    },
    rescheduleInfoHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
    },
    rescheduleInfoTitle: {
        fontSize: 13,
        fontWeight: '800',
        marginLeft: 8,
        textTransform: 'uppercase',
    },
    rescheduleDetails: {
        paddingLeft: 24,
    },
    rescheduleText: {
        fontSize: 13,
        color: '#444',
        marginBottom: 2,
    },
    actionButton: {
        borderRadius: 14,
        overflow: 'hidden',
        marginTop: 5,
    },
    gradientButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        paddingHorizontal: 16,
    },
    actionButtonText: {
        color: '#FFF',
        fontSize: 15,
        fontWeight: 'bold',
        marginRight: 8,
    },
});
