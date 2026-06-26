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
    Animated,
    Easing,
    Alert,
    ActivityIndicator,
    Platform
} from 'react-native';
import { authService } from '../services/authService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { calculateNextLectureData, parseTimeToMinutes } from '../services/scheduleHelper';

import { THEME } from '../constants/Theme';
import CollaborateFAB from '../components/CollaborateFAB';

import { LinearGradient } from 'expo-linear-gradient';
import {
    hallService,
    timetableService,
    courseService,
    bookingService,
    miscService,
    subscribeToNotificationsForUser,
    subscribeToNotificationsForRole,
    getSliderImages
} from '../services/firestoreService';
import { notificationService } from '../services/notificationService';
import { Linking } from 'react-native';

const { width } = Dimensions.get('window');
const MARQUEE_SPEED = 30; // ms per pixel
const logoImg = require('../assets/icon.png');

const MarqueeText = ({ text, style, isCancelled, alignCenter = false }) => {
    const [textWidth, setTextWidth] = useState(0);
    const [containerWidth, setContainerWidth] = useState(0);
    const scrollAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (textWidth > containerWidth && containerWidth > 0) {
            scrollAnim.setValue(0);
            const duration = textWidth * MARQUEE_SPEED;
            const animation = Animated.loop(
                Animated.sequence([
                    Animated.delay(1500),
                    Animated.timing(scrollAnim, {
                        toValue: -textWidth,
                        duration: duration,
                        easing: Easing.linear,
                        useNativeDriver: true,
                    }),
                    Animated.timing(scrollAnim, {
                        toValue: containerWidth,
                        duration: 0,
                        useNativeDriver: true,
                    }),
                    Animated.timing(scrollAnim, {
                        toValue: 0,
                        duration: containerWidth * (MARQUEE_SPEED / 2),
                        easing: Easing.linear,
                        useNativeDriver: true,
                    }),
                ])
            );
            animation.start();
            return () => animation.stop();
        }
    }, [textWidth, containerWidth, text]);

    return (
        <View
            style={{ overflow: 'hidden', width: '100%' }}
            onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
        >
            <ScrollView
                horizontal
                scrollEnabled={false}
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={(w) => setTextWidth(w)}
                contentContainerStyle={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: textWidth > containerWidth ? 'flex-start' : (alignCenter ? 'center' : 'flex-start'),
                    minWidth: '100%'
                }}
            >
                <Animated.Text
                    numberOfLines={1}
                    style={[
                        style,
                        isCancelled && { color: '#ff4d4d' },
                        { transform: [{ translateX: scrollAnim }] }
                    ]}
                >
                    {text}
                </Animated.Text>
            </ScrollView>
        </View>
    );
};

// Premium Memoized Dashboard Component for High performance
const DashboardCard = React.memo(({ title, icon, color, onPress, badge }) => (
    <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
    >
        <View style={[styles.iconContainer, { backgroundColor: color + '15' }]}>
            <Ionicons name={icon} size={20} color={color} />
        </View>
        <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        
        {badge > 0 && (
            <View style={styles.cardBadge}>
                <Text style={styles.cardBadgeText}>{badge > 99 ? '99+' : badge}</Text>
            </View>
        )}
    </TouchableOpacity>
));

// Fast Stat Component
const StatBox = React.memo(({ label, value, color, icon }) => (
    <View style={styles.statBox}>
        <View style={styles.statHeader}>
            <View style={[styles.statIconWrap, { backgroundColor: color + '15' }]}>
                <Ionicons name={icon} size={14} color={color} />
            </View>
            <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
        </View>
        <Text style={styles.statValue}>{value}</Text>
        <LinearGradient
            colors={[color, color + '60']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.statProgressBar}
        />
    </View>
));

export default function LecturerDashboardScreen() {
    const navigation = useNavigation();
    const [userName, setUserName] = useState('');
    const [greeting, setGreeting] = useState('Welcome');
    const [personalUnread, setPersonalUnread] = useState(0);
    const [lecturerUnread, setLecturerUnread] = useState(0);
    const [adminUnread, setAdminUnread] = useState(0);
    const unreadCount = personalUnread + lecturerUnread + adminUnread;
    const [todayLectures, setTodayLectures] = useState([]);
    const [todayOnlyLectures, setTodayOnlyLectures] = useState([]);
    const [upcomingReschedules, setUpcomingReschedules] = useState([]);
    const [loadingLectures, setLoadingLectures] = useState(true);
    const [nextLecture, setNextLecture] = useState(null);
    const [timeLeft, setTimeLeft] = useState('');
    const [hasSavedCourses, setHasSavedCourses] = useState(true);
    const [slider, setSlider] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const scrollRef = useRef(null);

    // Filtered list for stats only
    const [hallsCount, setHallsCount] = useState(0);
    const [rescheduleBadgeCount, setRescheduleBadgeCount] = useState(0);

    // Animation Refs for Professional Staggered Entrance
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    // Performance: Individual section animations for premium staggered feel
    const sectionAnims = useRef([
        new Animated.Value(0), // Hero/Slider
        new Animated.Value(0), // Stats
        new Animated.Value(0), // Academic Hub
        new Animated.Value(0), // Timetable
        new Animated.Value(0)  // Footer
    ]).current;

    const headerFade = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const scrollX = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        // Animations only — data loading is handled by useFocusEffect below
        // to avoid double-fetching Firestore on mount (saves quota)
        updateGreeting();

        // Initialize premium animations
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: true })
        ]).start();

        // Staggered entrance for sections - State of the art loading feel
        Animated.stagger(150, sectionAnims.map(anim =>
            Animated.timing(anim, {
                toValue: 1,
                duration: 600,
                easing: Easing.out(Easing.back(1.5)),
                useNativeDriver: true
            })
        )).start();
    }, []);

    // loadDashboardData is intentionally removed from the standalone useEffect.
    // Data loading is fully managed by useFocusEffect to avoid double Firestore reads.

    const updateGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) setGreeting('Good Morning');
        else if (hour < 17) setGreeting('Good Afternoon');
        else setGreeting('Good Evening');

        // Header Animations
        Animated.parallel([
            Animated.timing(headerFade, { toValue: 1, duration: 800, useNativeDriver: true }),
        ]).start();

        // Pulse for next lecture badge
        Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
            ])
        ).start();
    };

    const calculateNextLecture = () => {
        try {
            console.log('[DEBUG] calculateNextLecture todayLectures count:', todayLectures.length);
            const next = calculateNextLectureData(todayLectures);
            console.log('[DEBUG] calculateNextLecture result next:', JSON.stringify(next));
            if (next) {
                setNextLecture(next);
                setTimeLeft(next.timeLeft);
            } else {
                setNextLecture(null);
            }
        } catch (e) {
            console.error('Error in calculateNextLecture:', e);
            Alert.alert('Error calculateNextLecture', e.message);
        }
    };


    const fetchTodayLectures = async (savedCourseIds, profileData = null) => {
        console.log('fetchTodayLectures user UID:', authService.getCurrentUser()?.uid);
        console.log('fetchTodayLectures called with savedCourseIds:', savedCourseIds);
        console.log('fetchTodayLectures profileData:', JSON.stringify(profileData));
        if (!savedCourseIds || savedCourseIds.length === 0) {
            setTodayLectures([]);
            setTodayOnlyLectures([]);
            setLoadingLectures(false);
            setHasSavedCourses(false);
            return;
        }

        setHasSavedCourses(true);

        try {
            setLoadingLectures(true);
            const today = new Date();
            const todayDateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            
            // Step 1: Fetch timetable entries and bookings specifically for the lecturer's saved courses
            const [allEntries, allBookings] = await Promise.all([
                timetableService.getTimetableForCourses(savedCourseIds),
                bookingService.getFutureBookingsForCourses(savedCourseIds, todayDateStr)
            ]);

            // Gather all course IDs to resolve their codes and names
            const courseIdsToFetch = new Set(savedCourseIds);
            allEntries.forEach(entry => {
                if (entry.courseId) courseIdsToFetch.add(entry.courseId);
                if (entry.courseIds && Array.isArray(entry.courseIds)) {
                    entry.courseIds.forEach(id => courseIdsToFetch.add(id));
                }
            });
            allBookings.forEach(booking => {
                if (booking.courseId) courseIdsToFetch.add(booking.courseId);
                if (booking.courseIds && Array.isArray(booking.courseIds)) {
                    booking.courseIds.forEach(id => courseIdsToFetch.add(id));
                }
            });

            // Step 2: Fetch halls (cached) and only the courses we need to resolve names/codes
            const [hallsData, allCourses] = await Promise.all([
                hallService.getAllHalls(),
                courseService.getCoursesByIds(Array.from(courseIdsToFetch))
            ]);

            const savedCoursesInfo = allCourses.filter(c => savedCourseIds.includes(c.id));
            const savedCoursesMediums = (profileData && profileData.savedCoursesMediums) || {};
            const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const todayDay = days[today.getDay()];

            let logs = [];
            const filteredLectures = allEntries
                .filter(entry => {
                    const matchedCourse = savedCoursesInfo.find(course => {
                        const entryCourseName = (entry.courseName || '').toLowerCase();
                        const entryCourseId = entry.courseId;
                        const courseId = course.id;
                        const courseCode = (course.code || '').toLowerCase();
                        const courseName = (course.name || '').toLowerCase();
                        const combinedName = `${courseCode} - ${courseName}`;

                        const entryCourseNameClean = entryCourseName.replace(/\s+/g, '');
                        const entryCourseCodeClean = (entry.courseCode || '').toLowerCase().replace(/\s+/g, '');
                        const courseCodeClean = courseCode.replace(/\s+/g, '');
                        const courseNameClean = courseName.replace(/\s+/g, '');

                        const match = (
                            (entry.courseIds && Array.isArray(entry.courseIds) && entry.courseIds.includes(courseId)) ||
                            (entryCourseId && entryCourseId === courseId) ||
                            entryCourseNameClean === courseNameClean ||
                            entryCourseNameClean === courseCodeClean ||
                            entryCourseNameClean.includes(courseCodeClean) ||
                            entryCourseCodeClean.includes(courseCodeClean) ||
                            (entry.courseCode && entry.courseCode.toLowerCase() === courseCode)
                        );
                        if (match) {
                            logs.push(`M:${entry.courseCode}-${course.code}`);
                        }
                        return match;
                    });

                    if (!matchedCourse) return false;

                    // Filter by medium
                    const userSelectedMedium = savedCoursesMediums[matchedCourse.id];
                    const entryMedium = entry.medium || 'EML';
                    let medMatch = true;
                    if (userSelectedMedium) {
                        const mediums = Array.isArray(userSelectedMedium)
                            ? userSelectedMedium
                            : (typeof userSelectedMedium === 'string' ? userSelectedMedium.split(',').map(m => m.trim()) : [userSelectedMedium]);
                        medMatch = mediums.some(m => m.toUpperCase() === entryMedium.toUpperCase());
                    }
                    console.log(`[DEBUG] filter entry courseName: "${entry.courseName}", medium: "${entryMedium}", userSelectedMedium: ${JSON.stringify(userSelectedMedium)} => medMatch: ${medMatch}`);
                    logs.push(`Med:${entry.courseCode}-${medMatch}`);
                    return medMatch;
                })
                .map(entry => {
                    const hall = hallsData.find(h => h.id === entry.hallId);
                    
                    // Robust course info resolution for multi-course lectures
                    let resolvedCode = entry.courseCode || '';
                    let resolvedName = entry.courseName || 'Unknown Course';

                    if (entry.courseIds && Array.isArray(entry.courseIds) && entry.courseIds.length > 0) {
                        const matchedCourses = allCourses.filter(c => entry.courseIds.includes(c.id));
                        if (matchedCourses.length > 0) {
                            resolvedCode = matchedCourses.map(c => c.code).join(', ');
                            resolvedName = matchedCourses.map(c => c.name).join(' / ');
                        }
                    } else {
                        const matchedCourses = allCourses.filter(c => {
                            const entryCourseNameClean = (entry.courseName || '').toLowerCase().replace(/\s+/g, '');
                            const entryCourseCodeClean = (entry.courseCode || '').toLowerCase().replace(/\s+/g, '');
                            const courseCodeClean = (c.code || '').toLowerCase().replace(/\s+/g, '');
                            
                            return (
                                c.id === entry.courseId ||
                                entryCourseNameClean.includes(courseCodeClean) ||
                                entryCourseCodeClean.includes(courseCodeClean)
                            );
                        });

                        if (matchedCourses.length > 0) {
                            resolvedCode = matchedCourses.map(c => c.code).join(', ');
                            resolvedName = entry.courseName || matchedCourses.map(c => c.name).join(' / ');
                        }
                    }

                    const mediumSuffix = ` (${entry.medium || 'EML'})`;

                    return {
                        ...entry,
                        isReschedule: entry.isReschedule || entry.isRescheduled || false,
                        date: entry.date || entry.rescheduledDate || null,
                        hallName: hall ? hall.name : (entry.hallName || 'Unknown'),
                        courseName: resolvedName,
                        courseCode: resolvedCode + mediumSuffix,
                    };

                });

            const mergedLectures = [...filteredLectures];
            
            // Add approved reschedules to the list
            allBookings.filter(b => {
                const bType = String(b.type || '').toLowerCase();
                const bStatus = String(b.status || '').toLowerCase();
                if (!((bType === 'reschedule' || bType === 'extra' || bType === 'special') && bStatus === 'approved')) return false;
                
                // Match against any course in savedCoursesInfo
                const matchedCourse = savedCoursesInfo.find(course => {
                    const bCourseId = b.courseId;
                    const bCourseName = (b.courseName || '').toLowerCase().replace(/\s+/g, '');
                    const bCourseCode = (b.courseCode || '').toLowerCase().replace(/\s+/g, '');
                    const cId = course.id;
                    const cCode = (course.code || '').toLowerCase().replace(/\s+/g, '');
                    const cName = (course.name || '').toLowerCase().replace(/\s+/g, '');
                    const cCombined = (cCode + cName);
                    
                    return (
                        (b.courseIds && Array.isArray(b.courseIds) && b.courseIds.includes(cId)) ||
                        (bCourseId && bCourseId === cId) ||
                        bCourseCode === cCode ||
                        bCourseName === cName ||
                        bCourseName === cCombined ||
                        (bCourseName.includes(cCode) && cCode.length > 3)
                    );
                });

                if (!matchedCourse) return false;

                // Filter by medium - Bypassed for reschedules to match TimetableScreen.js
                return true;
            }).forEach(booking => {
                let dayName = 'Monday';
                let dateStr = '';
                if (booking.date) {
                    let d = null;
                    if (typeof booking.date.toDate === 'function') {
                        d = booking.date.toDate();
                    } else if (booking.date instanceof Date) {
                        d = booking.date;
                    } else if (typeof booking.date === 'string') {
                        if (booking.date.includes('T') || booking.date.includes('Z')) {
                            d = new Date(booking.date);
                        } else {
                            dateStr = booking.date.split(' ')[0].replace(/\//g, '-');
                        }
                    } else if (typeof booking.date === 'object' && booking.date.seconds !== undefined) {
                        d = new Date(booking.date.seconds * 1000);
                    }
                    if (d && !isNaN(d.getTime())) {
                        const year = d.getFullYear();
                        const month = String(d.getMonth() + 1).padStart(2, '0');
                        const day = String(d.getDate()).padStart(2, '0');
                        dateStr = `${year}-${month}-${day}`;
                    }
                }
                if (dateStr) {
                    const dateParts = dateStr.split('-');
                    if (dateParts.length === 3) {
                        const yr = Number(dateParts[0]);
                        const mo = Number(dateParts[1]);
                        const dy = Number(dateParts[2]);
                        const dateObj = new Date(yr, mo - 1, dy);
                        dayName = days[dateObj.getDay()];
                    }
                }
                const parts = booking.timeSlot ? booking.timeSlot.split('-') : [];
                const start = parts[0]?.trim() || '00:00';
                const end = parts[1]?.trim() || '00:00';
                
                const mediumSuffix = ` (${booking.medium || 'EML'})`;
                
                mergedLectures.push({
                    id: booking.id,
                    courseId: booking.courseId,
                    courseCode: (booking.courseCode || '') + mediumSuffix,
                    courseName: booking.courseName,
                    hallName: booking.hallName,
                    startTime: start,
                    endTime: end,
                    dayOfWeek: dayName,
                    isReschedule: true,
                    date: dateStr, // Specific date for reschedules
                    color: '#27AE60', // Green for reschedule
                    isOnline: booking.isOnline,
                    zoomLink: booking.zoomLink,
                    status: booking.status
                });
            });

            const now = new Date();
            const currentMinutes = now.getHours() * 60 + now.getMinutes();

            const todayOnly = mergedLectures.filter(l => {
                const endMins = parseTimeToMinutes(l.endTime);
                
                // Only show if the lecture hasn't ended yet
                if (endMins <= currentMinutes) return false;

                if (l.isReschedule) return l.date === todayDateStr;
                return l.dayOfWeek === todayDay;
            });
            todayOnly.sort((a, b) => a.startTime.localeCompare(b.startTime));

            const reschedules = mergedLectures.filter(l => l.isReschedule);
            const currentTimeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

            const futureReschedules = reschedules
                .filter(r => {
                    if (r.date > todayDateStr) return true;
                    if (r.date === todayDateStr) {
                        return r.endTime > currentTimeStr;
                    }
                    return false;
                })
                .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

            setTodayLectures(mergedLectures);
            setTodayOnlyLectures(todayOnly);
            setUpcomingReschedules(futureReschedules);

            const user = authService.getCurrentUser();
            if (!user) return;

            // Save to AsyncStorage cache
            try {
                const cacheKey = `@LecturerDashboardCache:${user.uid}`;
                const next = calculateNextLectureData(mergedLectures);
                const cachePayload = {
                    todayLectures: mergedLectures,
                    todayOnlyLectures: todayOnly,
                    nextLecture: next,
                    timeLeft: next ? next.timeLeft : '',
                    upcomingReschedules: futureReschedules,
                    hasSavedCourses: true
                };
                AsyncStorage.setItem(cacheKey, JSON.stringify(cachePayload)).catch(err => console.warn(err));
            } catch (cacheErr) {
                console.warn("Failed to save dashboard cache:", cacheErr);
            }

            // Calculate Reschedule Notification Badge
            // Use profileData already passed to this function — avoids an extra Firestore read
            const lastVisited = profileData?.lastVisitedRescheduleAt || '1970-01-01T00:00:00.000Z';
            
            let newCancelledCount = 0;
            allEntries.forEach(entry => {
                const isMyCourse = profileData.role === 'admin' || profileData.role === 'Department_Admin' || savedCoursesInfo.some(c => 
                    entry.courseId === c.id ||
                    entry.courseName === c.name ||
                    (entry.courseCode && c.code && entry.courseCode.toLowerCase() === c.code.toLowerCase()) ||
                    (entry.courseName && c.code && entry.courseName.toLowerCase().includes(c.code.toLowerCase()))
                );
                
                if (isMyCourse && entry.cancelledDates) {
                    entry.cancelledDates.forEach(cancelInfo => {
                        // Check if it's new (since last visit)
                        const cancelledAt = cancelInfo.cancelledAt || cancelInfo.date;
                        if (cancelledAt > lastVisited) {
                            // Also check if it's already rescheduled
                            const isRescheduled = allBookings.some(b => {
                                if (b.status === 'cancelled' || b.status === 'rejected' || b.status === 'completed' || b.status === 'expired') return false;
                                if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return false;
                                if (b.originalDate !== cancelInfo.date) return false;

                                const normBCode = b.courseCode ? b.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                                const normBName = b.courseName ? b.courseName.toLowerCase().replace(/\s+/g, '') : '';
                                const normEntryName = entry.courseName ? entry.courseName.toLowerCase().replace(/\s+/g, '') : '';
                                const normEntryCode = entry.courseCode ? entry.courseCode.toLowerCase().replace(/\s+/g, '') : '';
                                
                                const matchId = (b.courseId && (b.courseId === entry.courseId || b.courseId === entry.courseId));
                                const matchCode = normBCode && (
                                    (normEntryCode && normEntryCode.includes(normBCode)) ||
                                    (normEntryName && normEntryName.includes(normBCode))
                                );
                                const matchName = normBName && normEntryName && (normEntryName.includes(normBName) || normBName.includes(normEntryName));
                                
                                return matchId || matchCode || matchName;
                            });
                            if (!isRescheduled) {
                                newCancelledCount++;
                            }
                        }
                    });
                }
            });
            setRescheduleBadgeCount(newCancelledCount);

            // Request push notifications permissions and register
            if (user) {
                await notificationService.registerForPushNotificationsAsync(user.uid);
            }
        } catch (err) {
            console.error('Error fetching today lectures:', err);
            Alert.alert('Error fetching lectures', err.message);
        } finally {
            setLoadingLectures(false);
        }
    };

    useEffect(() => {
        const timer = setInterval(() => {
            calculateNextLecture();
        }, 60000);
        calculateNextLecture();
        return () => clearInterval(timer);
    }, [todayLectures]);

    // Slider Auto-Play Logic
    useEffect(() => {
        if (slider.length > 0) {
            const autoPlayTimer = setInterval(() => {
                const nextIndex = (currentIndex + 1) % slider.length;
                setCurrentIndex(nextIndex);
                scrollRef.current?.scrollTo({ x: nextIndex * width, animated: true });
            }, 5000); // Advance every 5 seconds
            return () => clearInterval(autoPlayTimer);
        }
    }, [slider, currentIndex]);

    useFocusEffect(
        React.useCallback(() => {
            let mounted = true;
            let unsubPersonal = null;
            let unsubRole = null;
            let unsubAdmin = null;

            const setupNotifications = async (uid) => {
                try {
                    const userPerms = await authService.getUserPermissions(uid);

                    // Subscribe to personal notifications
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
                        const count = filtered.filter(p => !p.read).length;
                        setPersonalUnread(count);
                    });

                    // Subscribe to role-based notifications for lecturers
                    unsubRole = subscribeToNotificationsForRole('lecturer', (items) => {
                        if (!mounted) return;
                        const filtered = (items || []).filter(item => {
                            const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
                            if (isLecturerNotif) {
                                if (item.createdBy === uid) return false;
                                if (!userPerms.manage_lecturers) return false;
                            }
                            return true;
                        });
                        const count = filtered.filter(p => !p.read).length;
                        setLecturerUnread(count);
                    });

                    // Also check for admin role just in case this user has elevated privileges
                    const isAdmin = await authService.isAdmin(uid);
                    if (isAdmin) {
                        unsubAdmin = subscribeToNotificationsForRole('admin', (items) => {
                            if (!mounted) return;
                            const filtered = (items || []).filter(item => {
                                const isLecturerNotif = (item.title || '').toLowerCase().includes('lecturer');
                                if (isLecturerNotif) {
                                    if (item.createdBy === uid) return false;
                                    if (!userPerms.manage_lecturers) return false;
                                }
                                return true;
                            });
                            const count = filtered.filter(p => !p.read).length;
                            setAdminUnread(count);
                        });
                    }
                } catch (e) {
                    console.warn('Error syncing notifications for lecturer:', e);
                }
            };

            const loadSlider = async () => {
                try {
                    const imgs = await getSliderImages();
                    if (mounted) setSlider(imgs || []);
                } catch (e) { }
            };

            const loadDashboardData = async () => {
                try {
                    const user = authService.getCurrentUser();
                    if (user && mounted) {
                        // Initialize notifications and subscriptions on focus
                        setupNotifications(user.uid);

                        // Show cached data instantly for snappy UI
                        try {
                            const cacheKey = `@LecturerDashboardCache:${user.uid}`;
                            const cachedStr = await AsyncStorage.getItem(cacheKey);
                            if (cachedStr && mounted) {
                                const cachedData = JSON.parse(cachedStr);
                                if (cachedData) {
                                    setTodayLectures(cachedData.todayLectures || []);
                                    setTodayOnlyLectures(cachedData.todayOnlyLectures || []);
                                    setUpcomingReschedules(cachedData.upcomingReschedules || []);
                                    setNextLecture(cachedData.nextLecture || null);
                                    setTimeLeft(cachedData.timeLeft || '');
                                    setHasSavedCourses(cachedData.hasSavedCourses !== false);
                                    setLoadingLectures(false);
                                }
                            }
                        } catch (cacheErr) {
                            console.warn('Failed to read dashboard cache:', cacheErr);
                        }

                        // Force-fetch profile from Firestore server (bypass 30s in-memory cache).
                        // This is the ONLY profile fetch per focus. Critical to get fresh
                        // savedCoursesMediums so the EML/SML medium filter works correctly.
                        const profile = await authService.getUserProfile(user.uid, true);
                        if (profile && mounted) {
                            setUserName(profile.name || user.displayName || 'Lecturer');
                            await fetchTodayLectures(profile.savedCourses || [], profile);
                        }
                    }
                } catch (e) {
                    console.error("Failed to load lecturer profile", e);
                }
            };

            // Note: fetchHallsCount removed — halls are already fetched inside fetchTodayLectures,
            // calling getAllHalls() again here wasted 1 extra Firestore read per focus.

            // Trigger full refresh (single data load per focus)
            loadDashboardData();
            loadSlider();
            updateGreeting();

            return () => {
                mounted = false;
                if (unsubPersonal) unsubPersonal();
                if (unsubRole) unsubRole();
                if (unsubAdmin) unsubAdmin();
            };
        }, [])
    );

    const handleSlidePress = React.useCallback((item) => {
        if (item.linkType === 'detail') {
            navigation.navigate('SliderDetail', { slideId: item.id });
        } else if (item.linkType === 'external' && item.targetUrl) {
            Linking.openURL(item.targetUrl);
        }
    }, [navigation]);

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="#5A0B0D" />

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

            {/* Header */}
            <LinearGradient 
                colors={['#691709ff', '#52090bff', '#310101ff']}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={styles.header}
            >



                <View style={styles.headerTopRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        {navigation.canGoBack() && (
                            <TouchableOpacity
                                style={{ marginRight: 12, padding: 6, backgroundColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 20 }}
                                onPress={() => navigation.goBack()}
                            >
                                <Ionicons name="arrow-back" size={22} color="#FFF" />
                            </TouchableOpacity>
                        )}
                        <View style={styles.headerLogoContainer}>
                            <Image source={logoImg} style={styles.headerLogo} resizeMode="contain" />
                        </View>
                    </View>
                    <View style={styles.headerIcons}>
                        <TouchableOpacity
                            style={styles.notifBtn}
                            onPress={() => navigation.navigate('Notifications')}
                        >
                            <Ionicons name="notifications-outline" size={24} color="#FFF" />
                            {unreadCount > 0 && (
                                <View style={styles.notifBadge}>
                                    <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={styles.profileBtn}>
                            <LinearGradient
                                colors={['#FFD700', '#D8A31A']}
                                style={styles.profileGradient}
                            >
                                <Text style={styles.profileInitialText}>{userName ? userName.charAt(0).toUpperCase() : 'L'}</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.headerBottomRow}>
                    <View style={styles.userInfoSection}>
                        <Text style={styles.greeting}>{greeting},</Text>
                        <Text style={styles.name} numberOfLines={2}>{userName}</Text>
                        <View style={styles.verifiedBadge}>
                            <Ionicons name="checkmark-circle" size={14} color="#4CAF50" />
                            <Text style={styles.verifiedText}>Verified Lecturer</Text>
                        </View>
                    </View>

                    <View style={styles.badgeContainer}>
                        {nextLecture ? (
                            <TouchableOpacity 
                                activeOpacity={0.8}
                                onPress={() => {
                                    if (nextLecture.isOnline && nextLecture.zoomLink) {
                                        Linking.openURL(nextLecture.zoomLink).catch(() => Alert.alert('Error', 'Invalid Link'));
                                    } else if (nextLecture.isCancelled) {
                                        Alert.alert('Lecture Cancelled', 'This lecture has been cancelled.');
                                    } else {
                                        navigation.navigate('Timetable');
                                    }
                                }}
                            >
                                <Animated.View style={[
                                    styles.nextLectureBadge,
                                    { opacity: headerFade },
                                    nextLecture.isReschedule && !nextLecture.isOnline && !nextLecture.isCancelled && { backgroundColor: 'rgba(46, 204, 113, 0.15)', borderColor: 'rgba(46, 204, 113, 0.4)', borderWidth: 1 },
                                    nextLecture.isOnline && !nextLecture.isCancelled && { backgroundColor: 'rgba(227, 131, 5, 0.2)', borderColor: '#e38305', borderWidth: 1 },
                                    nextLecture.isCancelled && { backgroundColor: 'rgba(255, 77, 77, 0.2)', borderColor: '#ff4d4d', borderWidth: 1 }
                                ]}>
                                    <View style={styles.countdownRow}>
                                        {!nextLecture.isCancelled && <Animated.View style={[
                                            styles.pulseDot, 
                                            { 
                                                transform: [{ scale: pulseAnim }], 
                                                backgroundColor: (nextLecture.isOnline && !nextLecture.isCancelled) ? '#e38305' : (nextLecture.isReschedule ? '#2ecc71' : '#4CAF50')
                                            }
                                        ]} />}
                                        <Text style={[
                                            styles.timeLeftText, 
                                            nextLecture.isReschedule && !nextLecture.isOnline && !nextLecture.isCancelled && { color: '#7dffb3' },
                                            nextLecture.isOnline && !nextLecture.isCancelled && { color: '#e38305' },
                                            nextLecture.isCancelled && { color: '#ff4d4d' }
                                        ]}>{timeLeft}</Text>
                                    </View>
                                    <MarqueeText
                                        text={`${nextLecture.courseCode}${nextLecture.courseCode && nextLecture.courseName ? ': ' : ''}${nextLecture.courseName}`}
                                        style={[
                                            styles.nextCourseText, 
                                            nextLecture.isReschedule && !nextLecture.isOnline && !nextLecture.isCancelled && { color: '#FFF' },
                                            nextLecture.isOnline && !nextLecture.isCancelled && { color: '#ffcc80' }
                                        ]}
                                        isCancelled={nextLecture.isCancelled}
                                        alignCenter={true}
                                    />
                                    <Text style={[
                                        styles.nextLabelText, 
                                        nextLecture.isReschedule && !nextLecture.isOnline && !nextLecture.isCancelled && { color: '#7dffb3', opacity: 0.9 },
                                        nextLecture.isOnline && !nextLecture.isCancelled && { color: '#e38305' },
                                        nextLecture.isCancelled && { color: '#ff4d4d' }
                                    ]}>
                                        {nextLecture.displayLabel}
                                    </Text>
                                </Animated.View>
                            </TouchableOpacity>
                        ) : !hasSavedCourses && (
                            <TouchableOpacity
                                style={styles.setupBadge}
                                onPress={() => navigation.navigate('Timetable')}
                            >
                                <Ionicons name="calendar-outline" size={14} color="#FFF" />
                                <Text style={styles.setupBadgeText}>Setup Timetable</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            </LinearGradient>

                {/* High Fidelity Hero Slider Section */}
                <Animated.View style={[styles.heroSection, { opacity: sectionAnims[0], transform: [{ translateY: sectionAnims[0].interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}>
                    <Animated.ScrollView
                        ref={scrollRef}
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        onScroll={Animated.event(
                            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
                            { useNativeDriver: false }
                        )}
                        onMomentumScrollEnd={(e) => {
                            const newIndex = Math.round(e.nativeEvent.contentOffset.x / width);
                            setCurrentIndex(newIndex);
                        }}
                        scrollEventThrottle={16}
                        decelerationRate="fast"
                    >
                        {slider.length > 0 ? (
                            slider.map((item, index) => {
                                const inputRange = [
                                    (index - 1) * width,
                                    index * width,
                                    (index + 1) * width,
                                ];

                                const scale = scrollX.interpolate({
                                    inputRange,
                                    outputRange: [0.95, 1, 0.95],
                                    extrapolate: 'clamp',
                                });

                                return (
                                    <View key={item.id} style={{ width, alignItems: 'center' }}>
                                        <Animated.View style={[styles.heroCard, { transform: [{ scale }] }]}>
                                            <TouchableOpacity
                                                activeOpacity={0.9}
                                                onPress={() => handleSlidePress(item)}
                                                style={StyleSheet.absoluteFill}
                                            >
                                                <Image source={{ uri: item.imageUrl }} style={styles.heroImg} />
                                                <LinearGradient
                                                    colors={['transparent', 'rgba(0,0,0,0.85)']}
                                                    style={styles.heroGrad}
                                                >
                                                    <View style={styles.heroContent}>
                                                        <Text style={styles.heroTitle} numberOfLines={2}>{item.title}</Text>
                                                        <View style={styles.heroSubtitleRow}>
                                                            <View style={styles.heroYellowBar} />
                                                            <Text style={styles.heroSubTitle}>{item.subtitle || 'Unlocking Excellence'}</Text>
                                                        </View>
                                                    </View>
                                                </LinearGradient>
                                            </TouchableOpacity>
                                        </Animated.View>
                                    </View>
                                );
                            })
                        ) : (
                            <View style={[styles.heroCard, { marginLeft: 2, backgroundColor: '#222', justifyContent: 'center', alignItems: 'center' }]}>
                                <ActivityIndicator color={THEME.gold} />
                            </View>
                        )}
                    </Animated.ScrollView>

                    {/* Professional Pagination Dots */}
                    <View style={styles.paginationContainer}>
                        {slider.map((_, i) => {
                            const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
                            const dotWidth = scrollX.interpolate({
                                inputRange,
                                outputRange: [8, 24, 8],
                                extrapolate: 'clamp',
                            });
                            const opacity = scrollX.interpolate({
                                inputRange,
                                outputRange: [0.3, 1, 0.3],
                                extrapolate: 'clamp',
                            });
                            return (
                                <Animated.View
                                    key={i}
                                    style={[styles.paginationDot, { width: dotWidth, opacity }]}
                                />
                            );
                        })}
                    </View>
                </Animated.View>

            <View style={{ paddingHorizontal: 15 }}>
                <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                    <Animated.View style={{ opacity: sectionAnims[2], transform: [{ translateY: sectionAnims[2].interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>
                        <View style={styles.sectionHeaderRow}>
                            <Text style={styles.sectionHeaderTitle}>Academic Hub</Text>
                            <Ionicons name="briefcase" size={20} color={THEME.maroon} />
                        </View>

                        {/* Premium Attendance Card with High Intensity Glassmorphism */}
                        <TouchableOpacity
                            style={styles.attendanceActionCard}
                            activeOpacity={0.9}
                            onPress={() => navigation.navigate('LecturerAttendance')}
                        >
                            <LinearGradient
                                colors={['#1e2a38', '#2c3e50']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={styles.attendanceGradient}
                            >
                                <View style={styles.attendanceIconBg}>
                                    <Ionicons name="qr-code-outline" size={32} color={THEME.gold} />
                                </View>
                                <View style={styles.attendanceTextWrap}>
                                    <Text style={styles.attendanceTitle}>Attendance Session</Text>
                                    <Text style={styles.attendanceDesc}>Instant QR-based tracking for your class</Text>
                                </View>
                                <View style={styles.pulseContainer}>
                                    <Animated.View style={[styles.livePulse, { transform: [{ scale: pulseAnim }] }]} />
                                    <Text style={styles.liveText}>LIVE</Text>
                                </View>
                            </LinearGradient>
                        </TouchableOpacity>

                        <View style={styles.quickActionsGrid}>
                            <DashboardCard
                                title="Timetable"
                                icon="calendar-outline"
                                color="#D4AF37"
                                onPress={() => navigation.navigate('Timetable')}
                            />
                            <DashboardCard
                                title="Live Venues"
                                icon="pulse-outline"
                                color="#2E7D32"
                                onPress={() => navigation.navigate('VenueAvailability')}
                            />
                            <DashboardCard
                                title="Reschedule"
                                icon="refresh-circle-outline"
                                color="#E67E22"
                                badge={rescheduleBadgeCount}
                                onPress={() => navigation.navigate('RescheduleLectures')}
                            />
                            <DashboardCard
                                title="Venues"
                                icon="map-outline"
                                color="#d8a31a"
                                onPress={() => navigation.navigate('HallList')}
                            />
                            <DashboardCard
                                title="Attendance"
                                icon="analytics-outline"
                                color="#8E44AD"
                                onPress={() => navigation.navigate('AttendanceReport')}
                            />
                            <DashboardCard
                                title="Fraud Check"
                                icon="shield-checkmark-outline"
                                color="#E74C3C"
                                onPress={() => {
                                    // Navigate to verification with session selection
                                    Alert.alert(
                                        'Attendance Verification',
                                        'Select a session to verify attendance integrity',
                                        [
                                            {
                                                text: 'View Recent Sessions',
                                                onPress: () => navigation.navigate('LecturerAttendance')
                                            },
                                            { text: 'Cancel', style: 'cancel' }
                                        ]
                                    );
                                }}
                            />
                            <DashboardCard
                                title="Participation"
                                icon="people-outline"
                                color="#8B5CF6"
                                onPress={() => navigation.navigate('EventParticipation')}
                            />
                            <DashboardCard
                                title="Slider"
                                icon="images-outline"
                                color="#E91E63"
                                onPress={() => navigation.navigate('ManageSlider')}
                            />
                            <DashboardCard
                                title="Bus Booking"
                                icon="bus-outline"
                                color="#E67E22"
                                onPress={() => Alert.alert('Coming Soon', 'University bus booking system is under development and will be available in a future update.')}
                            />
                            <DashboardCard
                                title="Equipments"
                                icon="briefcase-outline"
                                color="#9B59B6"
                                onPress={() => Alert.alert('Coming Soon', 'Equipment booking system is under development.')}
                            />
                        </View>
                    </Animated.View>

                    <Animated.View style={[styles.todayOuterContainer, { opacity: sectionAnims[3], transform: [{ translateY: sectionAnims[3].interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}>
                        <View style={styles.sectionHeaderRow}>
                            <Text style={styles.sectionHeaderTitle}>Today's Schedule</Text>
                        </View>

                        {loadingLectures ? (
                            <ActivityIndicator color={THEME.maroon} style={{ marginVertical: 20 }} />
                        ) : !hasSavedCourses ? (
                            <View style={styles.setupCard}>
                                <View style={styles.setupIconBg}>
                                    <Ionicons name="list" size={30} color={THEME.maroon} />
                                </View>
                                <View style={styles.setupTextContent}>
                                    <Text style={styles.setupTitle}>Timetable Not Setup</Text>
                                    <Text style={styles.setupDesc}>Select your courses in 'My Timetable' to see your daily schedule and countdown here.</Text>
                                    <TouchableOpacity
                                        style={styles.setupBtn}
                                        onPress={() => navigation.navigate('Timetable')}
                                    >
                                        <Text style={styles.setupBtnText}>Go to Timetable</Text>
                                        <Ionicons name="arrow-forward" size={16} color="#FFF" />
                                    </TouchableOpacity>
                                </View>
                            </View>
                        ) : todayOnlyLectures.length > 0 ? (
                            todayOnlyLectures.map((lecture, idx) => {
                                 const todayStr = new Date().toISOString().split('T')[0];
                                 const isCancelledToday = lecture.cancelledDates ? lecture.cancelledDates.some(c => c.date === todayStr) : (lecture.status === 'cancelled');
                                 const onlineInfo = lecture.onlineDates && lecture.onlineDates.find(o => o.date === todayStr);
                                 const isOnlineToday = lecture.isOnline || !!onlineInfo;

                                 return (
                                     <TouchableOpacity
                                         key={idx}
                                         style={[
                                             styles.classCard, 
                                             lecture.isReschedule && !isOnlineToday && !isCancelledToday && { borderColor: 'rgba(46, 204, 113, 0.3)', borderWidth: 1, backgroundColor: 'rgba(46, 204, 113, 0.05)' },
                                             isOnlineToday && !isCancelledToday && { borderColor: '#e38305', borderWidth: 1 },
                                             isCancelledToday && { opacity: 0.8, borderColor: '#ff4d4d', borderWidth: 1 }
                                         ]}
                                         activeOpacity={0.7}
                                         onPress={() => {
                                             if (isCancelledToday) {
                                                 const cancelInfo = lecture.cancelledDates.find(c => c.date === todayStr);
                                                 Alert.alert('Lecture Cancelled', `Reason: ${cancelInfo.reason || 'Not specified'}`);
                                             } else if (isOnlineToday) {
                                                 Alert.alert('Online Lecture', 'Join Zoom session?', [
                                                     { text: 'Cancel', style: 'cancel' },
                                                     { text: 'Join Now', onPress: () => Linking.openURL(onlineInfo.zoomLink).catch(() => Alert.alert('Error', 'Invalid Link')) }
                                                 ]);
                                             } else {
                                                 navigation.navigate('Timetable');
                                             }
                                         }}
                                     >
                                         <View style={[
                                             styles.classIconBrand, 
                                             { backgroundColor: lecture.color || THEME.maroon }, 
                                             lecture.isReschedule && !isOnlineToday && !isCancelledToday && { backgroundColor: 'rgba(46, 204, 113, 0.15)' },
                                             isOnlineToday && !isCancelledToday && { backgroundColor: '#e38305' },
                                             isCancelledToday && { backgroundColor: '#666' }
                                         ]}>
                                             <Ionicons name={isCancelledToday ? "close-circle" : (isOnlineToday ? "videocam" : (lecture.isReschedule ? "calendar" : "book-outline"))} size={18} color={lecture.isReschedule && !isOnlineToday && !isCancelledToday ? "#2ecc71" : "#FFF"} />
                                         </View>
                                         <View style={styles.classInfo}>
                                             <MarqueeText
                                                 text={lecture.courseCode || lecture.courseName}
                                                 style={[
                                                     styles.className, 
                                                     lecture.isReschedule && !isOnlineToday && !isCancelledToday && { color: '#27AE60' },
                                                     isOnlineToday && !isCancelledToday && { color: '#e38305' },
                                                     isCancelledToday && { textDecorationLine: 'line-through', color: '#888' }
                                                 ]}
                                                 isCancelled={isCancelledToday}
                                             />
                                             <Text style={styles.classDetails}>
                                                 {lecture.startTime} - {lecture.endTime} | {isOnlineToday && !isCancelledToday ? 'ONLINE' : lecture.hallName}
                                             </Text>
                                             {lecture.isReschedule && !isCancelledToday && !isOnlineToday && (
                                                 <Text style={{ color: '#27AE60', fontSize: 9, fontWeight: 'bold', marginTop: 1 }}>RESCHEDULED</Text>
                                             )}
                                         </View>
                                         <Animated.View style={[
                                             styles.classBadge,
                                             lecture.isReschedule && !isOnlineToday && !isCancelledToday && {
                                                 backgroundColor: 'rgba(46, 204, 113, 0.15)',
                                                 borderColor: 'rgba(46, 204, 113, 0.4)',
                                                 borderWidth: 1,
                                                 transform: [{ scale: pulseAnim }]
                                             },
                                             isOnlineToday && !isCancelledToday && {
                                                 backgroundColor: '#e38305',
                                                 transform: [{ scale: pulseAnim }]
                                             },
                                             isCancelledToday && { 
                                                 backgroundColor: '#ff4d4d',
                                                 transform: [{ scale: pulseAnim }]
                                             }
                                         ]}>
                                             <Text style={[
                                                 styles.classBadgeText, 
                                                 lecture.isReschedule && !isOnlineToday && !isCancelledToday ? { color: '#27AE60', fontWeight: 'bold' } : ((isCancelledToday || isOnlineToday) && { color: '#FFF' })
                                             ]}>
                                                 {isCancelledToday ? 'Cancelled' : (isOnlineToday ? 'Online' : (lecture.isReschedule ? 'Rescheduled' : 'Lecture'))}
                                             </Text>
                                         </Animated.View>
                                     </TouchableOpacity>
                                 );
                            })
                        ) : (
                            <View style={styles.noLecturesCard}>
                                <Ionicons name="calendar-outline" size={40} color="#CCC" />
                                <Text style={styles.noLecturesText}>No Lectures Scheduled for Today</Text>
                            </View>
                        )}

                        {upcomingReschedules.length > 0 && (
                            <View style={{ marginTop: 20 }}>
                                <View style={styles.sectionHeaderRow}>
                                    <Text style={styles.sectionHeaderTitle}>Rescheduled Lectures</Text>
                                </View>

                                {upcomingReschedules.map((lecture, idx) => {
                                    const dateObj = new Date(lecture.date);
                                    const formattedDate = dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                                    
                                    return (
                                        <View
                                            key={idx}
                                            style={[
                                                styles.classCard,
                                                { borderColor: 'rgba(46, 204, 113, 0.3)', borderWidth: 1, backgroundColor: 'rgba(46, 204, 113, 0.05)' }
                                            ]}
                                        >
                                            <View style={[styles.classIconBrand, { backgroundColor: 'rgba(46, 204, 113, 0.15)' }]}>
                                                <Ionicons name="calendar" size={18} color="#2ecc71" />
                                            </View>
                                            <View style={styles.classInfo}>
                                                <MarqueeText
                                                    text={lecture.courseCode || lecture.courseName}
                                                    style={[styles.className, { color: '#27AE60' }]}
                                                    alignCenter={false}
                                                />
                                                <Text style={styles.classDetails}>
                                                    {formattedDate} | {lecture.startTime} - {lecture.endTime} | {lecture.hallName}
                                                </Text>
                                            </View>
                                            <View style={[
                                                styles.classBadge,
                                                {
                                                    backgroundColor: 'rgba(46, 204, 113, 0.15)',
                                                    borderColor: 'rgba(46, 204, 113, 0.4)',
                                                    borderWidth: 1
                                                }
                                            ]}>
                                                <Text style={[styles.classBadgeText, { color: '#27AE60', fontWeight: 'bold' }]}>
                                                    Rescheduled
                                                </Text>
                                            </View>
                                        </View>
                                    );
                                })}
                            </View>
                        )}
                    </Animated.View>



                </Animated.View>
                </View>
                <TouchableOpacity 
                    style={styles.reportGhostBtn} 
                    onPress={() => navigation.navigate('MemberHome', { openReport: true })}
                >
                    <Ionicons name="construct-outline" size={16} color="#666" />
                    <Text style={styles.reportGhostText}>Report Facility Issue</Text>
                </TouchableOpacity>
            </ScrollView>
            <CollaborateFAB />
        </View>
    );
}

const styles = StyleSheet.create({
    scrollContent: { paddingBottom: 100 },
    reportGhostBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 30,
        gap: 6,
        paddingBottom: 20,
    },
    reportGhostText: {
        color: '#888',
        fontSize: 13,
        fontWeight: '600',
        textDecorationLine: 'underline',
    },

    // Hero Slider Styles - PORTED FROM MemberHome
    heroSection: {
        marginTop: -5,
        paddingBottom: 5,
    },
    heroCard: {
        width: width * 0.95,
        height: 180,
        borderRadius: 25,
        overflow: 'hidden',
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
    },
    heroImg: {
        ...StyleSheet.absoluteFillObject,
        width: '100%',
        height: '100%',
    },
    heroGrad: {
        ...StyleSheet.absoluteFillObject,
        padding: 20,
        justifyContent: 'flex-end',
    },
    heroContent: {
        width: '100%',
    },
    heroTitle: {
        color: '#FFF',
        fontSize: 20,
        fontWeight: '900',
        textShadowColor: 'rgba(0,0,0,0.6)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
    },
    heroSubtitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    heroYellowBar: {
        width: 3,
        height: 14,
        backgroundColor: THEME.gold,
        marginRight: 8,
        borderRadius: 2,
    },
    heroSubTitle: {
        color: 'rgba(255,255,255,0.9)',
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 0.5,
    },
    paginationContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 12,
        gap: 8,
    },
    paginationDot: {
        height: 5,
        borderRadius: 3,
        backgroundColor: THEME.gold,
    },
    header: {
        paddingTop: Platform.OS === 'ios' ? 25 : 20,
        paddingBottom: 30,
        paddingHorizontal: 20,
        borderBottomLeftRadius: 35,
        borderBottomRightRadius: 35,
        marginBottom: 10,
        backgroundColor: '#310101', // Maroon fallback

    },

    headerTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    headerLogoContainer: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        padding: 6,
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerLogo: {
        width: '140%',
        height: '140%',
    },
    headerBottomRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    userInfoSection: {
        flex: 1,
        paddingRight: 10,
    },
    badgeContainer: {
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    headerIcons: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    nextLectureBadge: {
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 15,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.2)',
        minWidth: 110,
        maxWidth: 140,
    },
    countdownRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 2,
    },
    pulseDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#4CAF50',
        marginRight: 5,
    },
    timeLeftText: {
        color: '#FFF',
        fontSize: 12,
        fontWeight: 'bold',
    },
    nextCourseText: {
        color: '#FFD700',
        fontSize: 10,
        fontWeight: '700',
    },
    nextLabelText: {
        color: 'rgba(255, 255, 255, 0.6)',
        fontSize: 8,
        fontWeight: '600',
        marginTop: 1,
    },
    setupBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(216, 163, 26, 0.3)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 20,
        marginRight: 10,
        borderWidth: 1,
        borderColor: 'rgba(216, 163, 26, 0.5)',
    },
    notifBtn: {
        width: 44,
        height: 44,
        borderRadius: 10,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        marginRight: 5,
    },
    notifBadge: {
        position: 'absolute',
        top: 8,
        right: 8,
        backgroundColor: '#FF3B30',
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 4,
        borderWidth: 2,
        borderColor: '#7B1113',
    },
    notifBadgeText: {
        color: '#FFF',
        fontSize: 8,
        fontWeight: 'bold',
    },
    greeting: {
        color: 'rgba(247, 243, 6, 0.8)',
        fontSize: 16,
        fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-light',
    },
    name: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: 'bold',
        marginTop: 2,
    },
    verifiedBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.09)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
        marginTop: 8,
        alignSelf: 'flex-start'
    },
    verifiedText: { color: '#FFF', fontSize: 10, marginLeft: 5, fontWeight: '600' },
    profileBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#D8A31A',
        overflow: 'hidden',
        elevation: 6,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.3,
        shadowRadius: 5,
        borderWidth: 2,
        borderColor: 'rgba(255, 255, 255, 0.5)',
    },
    profileGradient: {
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },
    profileInitialText: {
        color: '#FFF',
        fontSize: 22,
        fontWeight: '900',
        textShadowColor: 'rgba(0, 0, 0, 0.2)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 2,
        includeFontPadding: false,
        textAlignVertical: 'center',
    },

    // Sections
    sectionHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 15,
    },
    sectionHeaderTitle: {
        fontSize: 19,
        fontWeight: '900',
        color: '#001D3D',
    },

    // Attendance Card
    attendanceActionCard: {
        marginBottom: 20,
        borderRadius: 25,
        overflow: 'hidden',
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
    },
    attendanceGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 22,
    },
    attendanceIconBg: {
        width: 55,
        height: 55,
        borderRadius: 18,
        backgroundColor: 'rgba(216, 163, 26, 0.15)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(216, 163, 26, 0.2)',
    },
    attendanceTextWrap: {
        flex: 1,
        marginLeft: 18,
    },
    attendanceTitle: {
        color: '#FFF',
        fontSize: 17,
        fontWeight: 'bold',
        letterSpacing: 0.3,
    },
    attendanceDesc: {
        color: 'rgba(255,255,255,0.6)',
        fontSize: 11,
        marginTop: 4,
    },
    pulseContainer: {
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.05)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    livePulse: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
        backgroundColor: '#4CAF50',
        marginBottom: 4,
    },
    liveText: {
        color: '#4CAF50',
        fontSize: 8,
        fontWeight: '900',
    },

    // Hub Grid
    quickActionsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        paddingHorizontal: 2,
        marginBottom: 20,
    },
    actionSection: { marginTop: 15, marginBottom: 20 },

    emptyRadarText: {
        fontSize: 12,
        color: '#999',
        marginTop: 5,
        fontWeight: '600',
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
    iconContainer: {
        width: 38,
        height: 38,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 6,
    },
    cardTitle: {
        fontSize: 10,
        fontWeight: '800',
        color: '#333',
        textAlign: 'center',
        marginTop: 2,
    },
    cardBadge: {
        position: 'absolute',
        top: 5,
        right: 5,
        backgroundColor: '#E74C3C',
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 4,
        borderWidth: 1.5,
        borderColor: '#FFF',
    },
    cardBadgeText: {
        color: '#FFF',
        fontSize: 9,
        fontWeight: 'bold',
    },

    // Schedule Section
    todayOuterContainer: {
        marginTop: 5,
        marginBottom: 100,
    },
    viewAllLabel: {
        color: THEME.maroon,
        fontSize: 12,
        fontWeight: '800',
        textDecorationLine: 'underline',
    },
    classCard: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 10,
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.04,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        borderWidth: 1,
        borderColor: '#F8F8F8',
    },
    classIconBrand: {
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    classInfo: {
        flex: 1,
        marginLeft: 10,
        marginRight: 10,
        justifyContent: 'center',
    },
    className: {
        fontSize: 13,
        fontWeight: '800',
        color: '#001D3D',
    },
    classDetails: {
        fontSize: 11,
        color: '#666',
        fontWeight: '600',
        marginTop: 1,
    },
    classBadge: {
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: '#F3F4F6',
    },
    classBadgeText: {
        fontSize: 9,
        fontWeight: '800',
        color: '#999',
    },

    // Footer Actions
    actionsFooter: {
        flexDirection: 'row',
        gap: 12,
        marginTop: 10,
    },
    footerActionBtn: {
        flex: 1,
        backgroundColor: '#FFF',
        paddingVertical: 14,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        borderWidth: 1,
        borderColor: '#EEE',
    },
    footerActionText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#555',
    },

    // Hero Section
    heroSection: {
        marginTop: -25,
        paddingBottom: 5,
        alignItems: 'center',
    },
    heroCard: {
        width: width - 30,
        height: 180,
        borderRadius: 25,
        overflow: 'hidden',
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
    },
    heroImg: {
        ...StyleSheet.absoluteFillObject,
        width: '100%',
        height: '100%',
    },
    heroGrad: {
        ...StyleSheet.absoluteFillObject,
        padding: 20,
        justifyContent: 'flex-end',
    },
    heroContent: {
        width: '100%',
    },
    heroTitle: {
        color: '#FFF',
        fontSize: 20,
        fontWeight: '900',
        textShadowColor: 'rgba(0,0,0,0.6)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
    },
    heroSubtitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    heroYellowBar: {
        width: 3,
        height: 14,
        backgroundColor: THEME.gold,
        marginRight: 8,
        borderRadius: 2,
    },
    heroSubTitle: {
        color: 'rgba(255,255,255,0.9)',
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 0.5,
    },
    paginationContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 12,
        gap: 8,
    },
    paginationDot: {
        height: 5,
        borderRadius: 3,
        backgroundColor: THEME.gold,
    },
    noLecturesCard: {
        backgroundColor: '#F9F9F9',
        borderRadius: 16,
        padding: 25,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#EEE',
        borderStyle: 'dashed',
    },
    noLecturesText: {
        color: '#999',
        fontSize: 14,
        marginTop: 10,
    },
    setupCard: {
        backgroundColor: '#FFF',
        borderRadius: 20,
        padding: 20,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
        marginBottom: 10,
    },
    setupIconBg: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: THEME.maroon + '15',
        alignItems: 'center',
        justifyContent: 'center',
    },
    setupTextContent: {
        flex: 1,
        marginLeft: 15,
    },
    setupTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#333',
        marginBottom: 4,
    },
    setupDesc: {
        fontSize: 12,
        color: '#666',
        lineHeight: 18,
        marginBottom: 12,
    },
    setupBtn: {
        backgroundColor: THEME.maroon,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 12,
        alignSelf: 'flex-start',
    },
    setupBtnText: {
        color: '#FFF',
        fontSize: 13,
        fontWeight: 'bold',
        marginRight: 8,
    },
});