import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    TextInput,
    ActivityIndicator,
    Alert,
    Dimensions,
    Platform,
    Keyboard,
    Linking,
    Modal,
    KeyboardAvoidingView as RNKeyboardAvoidingView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withSpring,
    withTiming
} from 'react-native-reanimated';
import { Gesture, GestureDetector, ScrollView as GHScrollView, GestureHandlerRootView } from 'react-native-gesture-handler';

import { timetableService, courseService, hallService, bookingService, userService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { notificationService } from '../services/notificationService';


// Constants
const START_HOUR = 8;
const END_HOUR = 21;
const HOUR_HEIGHT = 60;
const DAY_START_MINUTES = START_HOUR * 60;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const THEME = {
    primary: '#8B1538',
    secondary: '#D4AF37',
    background: '#0f0f0f',
    surface: '#1a1a1a',
    surfaceElevated: '#222222',
    gridLine: 'rgba(255,255,255,0.07)',
    dayHeaderBg: 'rgba(212,175,55,0.12)',
    timeGutterBg: 'rgba(0,0,0,0.4)',
    text: '#ffffff',
    textMuted: '#666',
    textDim: '#999',
    border: 'rgba(212,175,55,0.2)',
};

const COLUMN_WIDTH = 110;
const TIME_GUTTER_WIDTH = 44;
const DAY_HEADER_HEIGHT = 36;
const TIMETABLE_CONTENT_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
const TIMETABLE_TOTAL_HEIGHT = DAY_HEADER_HEIGHT + TIMETABLE_CONTENT_HEIGHT;
const TIMETABLE_FULL_WIDTH = TIME_GUTTER_WIDTH + DAYS.length * COLUMN_WIDTH;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const TimetableScreen = ({ navigation }) => {
    const getMonday = (d) => {
        const date = new Date(d);
        const day = date.getDay();
        const diff = date.getDate() - day + (day === 0 ? -6 : 1);
        date.setDate(diff);
        return date;
    };

    const [allCourses, setAllCourses] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCourses, setSelectedCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedMediums, setSelectedMediums] = useState({});
    const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [allBookings, setAllBookings] = useState([]);
    const [allTimetableEntries, setAllTimetableEntries] = useState([]);
    const [showDownloadModal, setShowDownloadModal] = useState(false);
    const [allLecturers, setAllLecturers] = useState([]);
    const [showLecturerModal, setShowLecturerModal] = useState(false);
    const [selectedCourseLecturers, setSelectedCourseLecturers] = useState([]);
    const [selectedLegendCourse, setSelectedLegendCourse] = useState(null);
    const [lecturerModalLoading, setLecturerModalLoading] = useState(false);
    const [userRole, setUserRole] = useState('student');
    const [weekOffset, setWeekOffset] = useState(0);

    const cacheRef = useRef({ courses: null, halls: null, entries: null, lecturers: null });
    const fullCatalogLoaded = useRef(false);
    const [catalogLoading, setCatalogLoading] = useState(false);

    const isLecturerRole = (role) => role === 'lecturer' || role === 'lecture' || role === 'Department_Admin' || role === 'admin';
    const isAdminRole = (role) => ['admin', 'board', 'Department_Admin', 'staff', 'Hall_Manager', 'Booking_Manager'].includes(role);
    const canCustomizeTimetable = (role) => isAdminRole(role) || role === 'student';
    const canManageLecture = (role) => isAdminRole(role) || isLecturerRole(role);

    const [cancellingLecture, setCancellingLecture] = useState(null);
    const [cancellationReason, setCancellationReason] = useState('');
    const [isCancelling, setIsCancelling] = useState(false);
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [showActionModal, setShowActionModal] = useState(false);
    const [actionLecture, setActionLecture] = useState(null);
    const [isOnlineMode, setIsOnlineMode] = useState(false);
    const [isOnlineEntry, setIsOnlineEntry] = useState(false);
    const [zoomLink, setZoomLink] = useState('');
    const [keepHallReserved, setKeepHallReserved] = useState(false);

    // ─── Zoom & Pan (single ScrollView approach — most stable on React Native) ───
    // We use a pinch gesture on the inner grid only, scaling the content inside
    // a ScrollView. This avoids transform conflicts entirely.
    const scale = useSharedValue(1);
    const savedScale = useSharedValue(1);

    const pinchGesture = Gesture.Pinch()
        .onUpdate((e) => {
            if (!e || typeof e.scale !== 'number' || isNaN(e.scale)) return;
            const next = savedScale.value * e.scale;
            scale.value = Math.min(Math.max(next, 0.3), 2.5);
        })
        .onEnd(() => {
            savedScale.value = scale.value;
        });

    const doubleTapGesture = Gesture.Tap()
        .numberOfTaps(2)
        .onStart(() => {
            if (scale.value > 1.05 || scale.value < 0.95) {
                scale.value = withTiming(1);
                savedScale.value = 1;
            } else {
                scale.value = withTiming(1.6);
                savedScale.value = 1.6;
            }
        });

    const composedGesture = Gesture.Simultaneous(pinchGesture, doubleTapGesture);

    const scaledStyle = useAnimatedStyle(() => {
        const s = scale.value;
        const translateX = ((s - 1) * TIMETABLE_FULL_WIDTH) / 2;
        const translateY = ((s - 1) * TIMETABLE_TOTAL_HEIGHT) / 2;
        return {
            transform: [
                { translateX },
                { translateY },
                { scale: s }
            ],
            width: TIMETABLE_FULL_WIDTH,
            height: TIMETABLE_TOTAL_HEIGHT,
        };
    });

    // Outer container grows with scale so ScrollView can scroll the full scaled content
    const outerStyle = useAnimatedStyle(() => ({
        width: TIMETABLE_FULL_WIDTH * scale.value,
        height: TIMETABLE_TOTAL_HEIGHT * scale.value,
    }));

    const handleRefresh = () => {
        scale.value = withTiming(1);
        savedScale.value = 1;
        cacheRef.current = { courses: null, halls: null, entries: null, lecturers: null };
        fullCatalogLoaded.current = false;
        fetchSavedCoursesData();
    };

    useEffect(() => {
        fetchSavedCoursesData();
    }, [weekOffset]);

    // ─────────────────────────────────────────────────────────────
    // Shared helpers
    // ─────────────────────────────────────────────────────────────
    const buildDateRange = () => {
        const today = new Date();
        const startOfWeek = getMonday(today);
        startOfWeek.setDate(startOfWeek.getDate() + weekOffset * 7);
        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 14);
        return {
            startStr: startOfWeek.toISOString().split('T')[0],
            endStr: endOfWeek.toISOString().split('T')[0],
        };
    };

    const colors = ['#8B1538', '#2D6A4F', '#006994', '#6A4C93', '#F9844A', '#4D908E', '#277DA1', '#577590'];
    const daysArr = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    /**
     * Builds mapped course objects with their timetable entries and reschedule bookings.
     * colorOffset is used to keep colour assignment stable when merging partial + full lists.
     */
    const buildMappedCourses = (courses, halls, entries, bookings, startStr, endStr, colorOffset = 0) => {
        const allEntries = entries.map(entry => {
            const hall = halls.find(h => h.id === entry.hallId);
            let resolvedCodes = entry.courseCode || '';
            let resolvedNames = entry.courseName || '';
            if (entry.courseIds && Array.isArray(entry.courseIds) && entry.courseIds.length > 0) {
                const matchedCourses = courses.filter(c => entry.courseIds.includes(c.id));
                if (matchedCourses.length > 0) {
                    resolvedCodes = matchedCourses.map(c => c.code).filter(Boolean).join(', ');
                    resolvedNames = matchedCourses.map(c => c.name).filter(Boolean).join(' / ');
                }
            } else if (entry.courseId) {
                const matchedCourse = courses.find(c => c.id === entry.courseId);
                if (matchedCourse) {
                    resolvedCodes = matchedCourse.code || resolvedCodes;
                    resolvedNames = matchedCourse.name || resolvedNames;
                }
            }
            return {
                ...entry,
                isReschedule: entry.isReschedule || entry.isRescheduled || false,
                date: entry.date || entry.rescheduledDate || null,
                hallName: hall ? hall.name : 'Unknown',
                hallLat: hall?.latitude,
                hallLng: hall?.longitude,
                displayCourseCode: resolvedCodes,
                displayCourseName: resolvedNames
            };
        });

        const preNormalizedEntries = allEntries.map(entry => ({
            entry,
            entryCodeCompact: (entry.displayCourseCode || entry.courseCode || '').toLowerCase().replace(/\s+/g, ''),
            entryNameCompact: (entry.displayCourseName || entry.courseName || '').toLowerCase().replace(/\s+/g, ''),
        }));

        const preNormalizedBookings = (bookings || [])
            .filter(b => (b.type === 'reschedule' || b.type === 'extra' || b.type === 'special') && (b.status === 'approved' || b.status === 'completed' || b.status === 'cancelled'))
            .map(b => {
                const timeSlot = b.timeSlot || '';
                const [start, end] = timeSlot.includes(' - ') ? timeSlot.split(' - ') : timeSlot.split('-');
                const hall = halls.find(h => h.id === b.hallId);
                let dateStr = '';
                if (b.date) {
                    let d = null;
                    if (typeof b.date.toDate === 'function') {
                        d = b.date.toDate();
                    } else if (b.date instanceof Date) {
                        d = b.date;
                    } else if (typeof b.date === 'string') {
                        if (b.date.includes('T') || b.date.includes('Z')) {
                            d = new Date(b.date);
                        } else {
                            dateStr = b.date.split(' ')[0].replace(/\//g, '-');
                        }
                    } else if (typeof b.date === 'object' && b.date.seconds !== undefined) {
                        d = new Date(b.date.seconds * 1000);
                    }
                    if (d && !isNaN(d.getTime())) {
                        const year = d.getFullYear();
                        const month = String(d.getMonth() + 1).padStart(2, '0');
                        const day = String(d.getDate()).padStart(2, '0');
                        dateStr = `${year}-${month}-${day}`;
                    }
                }
                let dayOfWeek = 'Monday';
                if (dateStr) {
                    const [yr, mo, dy] = dateStr.split('-').map(Number);
                    const dateObj = new Date(yr, mo - 1, dy);
                    dayOfWeek = daysArr[dateObj.getDay()];
                }
                return {
                    booking: b,
                    dateStr,
                    bCourseNameCompact: (b.courseName || '').toLowerCase().replace(/\s+/g, ''),
                    bCourseCodeCompact: (b.courseCode || '').toLowerCase().replace(/\s+/g, ''),
                    startTime: start?.trim() || '00:00',
                    endTime: end?.trim() || '00:00',
                    hallName: hall ? hall.name : 'Unknown',
                    dayOfWeek,
                };
            });

        return courses.map((course, index) => {
            const courseId = course.id;
            const cCodeCompact = (course.code || '').toLowerCase().replace(/\s+/g, '');
            const cNameCompact = (course.name || '').toLowerCase().replace(/\s+/g, '');
            const cCombinedCompact = cCodeCompact + cNameCompact;

            const courseEntries = [];
            for (let i = 0; i < preNormalizedEntries.length; i++) {
                const item = preNormalizedEntries[i];
                const entry = item.entry;
                const entryCourseIds = entry.courseIds || [];
                const matchesCourse =
                    (entryCourseIds.length > 0 && entryCourseIds.includes(courseId)) ||
                    entry.courseId === courseId ||
                    item.entryNameCompact === cNameCompact ||
                    (cCodeCompact && item.entryNameCompact.includes(cCodeCompact)) ||
                    (cCodeCompact && item.entryCodeCompact.includes(cCodeCompact));
                if (matchesCourse) courseEntries.push(entry);
            }

            const courseReschedules = [];
            for (let i = 0; i < preNormalizedBookings.length; i++) {
                const item = preNormalizedBookings[i];
                const b = item.booking;
                const matchesCourse =
                    (b.courseIds && Array.isArray(b.courseIds) && b.courseIds.includes(courseId)) ||
                    (b.courseId && b.courseId === courseId) ||
                    item.bCourseCodeCompact === cCodeCompact ||
                    item.bCourseNameCompact === cNameCompact ||
                    item.bCourseNameCompact === cCombinedCompact ||
                    (item.bCourseNameCompact.includes(cCodeCompact) && cCodeCompact.length > 3);
                const bDateStr = item.dateStr;
                if (matchesCourse && bDateStr >= startStr && bDateStr <= endStr) {
                    courseReschedules.push({
                        ...b,
                        date: bDateStr,
                        isReschedule: true,
                        startTime: item.startTime,
                        endTime: item.endTime,
                        hallName: item.hallName,
                        dayOfWeek: item.dayOfWeek,
                    });
                }
            }

            return {
                ...course,
                timetable: [...courseEntries, ...courseReschedules],
                color: colors[(colorOffset + index) % colors.length],
            };
        });
    };

    // ─────────────────────────────────────────────────────────────
    // PHASE 1 — Fast initial load: only the user's saved courses
    // ─────────────────────────────────────────────────────────────
    const fetchSavedCoursesData = async () => {
        try {
            setLoading(true);
            const { startStr, endStr } = buildDateRange();

            // 1a. Resolve current user profile to get saved course IDs
            const currentUser = authService.getCurrentUser();
            let savedCourseIds = [];
            let profile = null;
            if (currentUser) {
                profile = await authService.getUserProfile(currentUser.uid);
                savedCourseIds = profile?.savedCourses || [];
            }

            // 1b. Fetch halls (small collection, needed for hall names in both phases)
            const halls = await hallService.getAllHalls();
            cacheRef.current.halls = halls;

            // 1c. Fetch only saved courses + their timetable entries + scoped bookings in parallel
            let savedCourses = [];
            let savedEntries = [];
            let savedBookings = [];
            let lecturers = [];

            if (savedCourseIds.length > 0) {
                [savedCourses, savedEntries, savedBookings, lecturers] = await Promise.all([
                    courseService.getCoursesByIds(savedCourseIds),
                    timetableService.getTimetableForCourses(savedCourseIds),
                    bookingService.getBookingsByDateRangeForCourses(savedCourseIds, startStr, endStr),
                    userService.getAllLecturers().catch(() => []),
                ]);
            } else {
                // No saved courses — skip to full load directly
                lecturers = await userService.getAllLecturers().catch(() => []);
            }

            // Cache partial data; Phase 2 will extend these
            cacheRef.current.entries = savedEntries;
            cacheRef.current.lecturers = lecturers;

            const mappedSavedCourses = buildMappedCourses(savedCourses, halls, savedEntries, savedBookings, startStr, endStr, 0);

            // 1d. Apply profile preferences
            setAllCourses(mappedSavedCourses);
            setAllLecturers(lecturers);
            setAllBookings(savedBookings);
            setAllTimetableEntries(savedEntries.map(entry => {
                const hall = halls.find(h => h.id === entry.hallId);
                return { ...entry, hallName: hall ? hall.name : 'Unknown', hallLat: hall?.latitude, hallLng: hall?.longitude };
            }));

            if (profile) {
                setUserRole(profile.role || 'student');
                if (savedCourseIds.length > 0) {
                    const savedSelection = mappedSavedCourses.filter(c => savedCourseIds.includes(c.id));
                    setSelectedCourses(savedSelection);
                }
                setSelectedMediums(profile.savedCoursesMediums || {});
            }

            setLoading(false);

            // 1e. In the background, fetch remaining courses (so the list is complete for search)
            fetchAllCoursesData(savedCourseIds, mappedSavedCourses, halls, savedEntries, savedBookings, startStr, endStr);
        } catch (error) {
            console.error('Error in Phase 1 fetch:', error);
            Alert.alert('Error', 'Failed to load courses: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // PHASE 2 — Full catalog (runs in background / on search focus)
    // ─────────────────────────────────────────────────────────────
    const fetchAllCoursesData = async (alreadyLoadedIds = [], existingMapped = [], halls = null, existingEntries = [], existingBookings = [], startStr = null, endStr = null) => {
        if (fullCatalogLoaded.current) return; // Already done
        try {
            setCatalogLoading(true);
            if (!startStr || !endStr) {
                const range = buildDateRange();
                startStr = range.startStr;
                endStr = range.endStr;
            }
            if (!halls) {
                halls = cacheRef.current.halls || await hallService.getAllHalls();
            }

            // Fetch ALL courses — the courseService cache means this is 0 reads if already warm
            const allCoursesRaw = await courseService.getAllCourses();

            // Determine which courses we haven't loaded timetable data for yet
            const newCourseIds = allCoursesRaw
                .map(c => c.id)
                .filter(id => !alreadyLoadedIds.includes(id));

            let newEntries = [];
            let newBookings = [];
            if (newCourseIds.length > 0) {
                [newEntries, newBookings] = await Promise.all([
                    timetableService.getTimetableForCourses(newCourseIds),
                    bookingService.getBookingsByDateRangeForCourses(newCourseIds, startStr, endStr),
                ]);
            }

            const combinedEntries = [...existingEntries, ...newEntries];
            const combinedBookings = [...existingBookings, ...newBookings];

            // Build full mapped list; preserve colours by using global index
            const fullMapped = buildMappedCourses(allCoursesRaw, halls, combinedEntries, combinedBookings, startStr, endStr, 0);

            // Merge: keep timetable data from existing mapped for already-loaded courses
            const savedIdSet = new Set(alreadyLoadedIds);
            const mergedMapped = fullMapped.map(fc => {
                const existing = existingMapped.find(e => e.id === fc.id);
                return existing ? { ...fc, timetable: existing.timetable, color: existing.color } : fc;
            });

            setAllCourses(mergedMapped);
            setAllBookings(combinedBookings);
            setAllTimetableEntries(combinedEntries.map(entry => {
                const hall = halls.find(h => h.id === entry.hallId);
                return { ...entry, hallName: hall ? hall.name : 'Unknown', hallLat: hall?.latitude, hallLng: hall?.longitude };
            }));

            cacheRef.current.entries = combinedEntries;
            fullCatalogLoaded.current = true;
        } catch (error) {
            console.warn('Phase 2 catalog load failed (non-critical):', error.message);
        } finally {
            setCatalogLoading(false);
        }
    };

    const toggleCourse = (course) => {
        if (!canCustomizeTimetable(userRole)) {
            Alert.alert('Restricted', 'Your courses are assigned by the administrator.');
            return;
        }
        const isSelected = selectedCourses.find(c => c.id === course.id);
        if (isSelected) {
            setSelectedCourses(selectedCourses.filter(c => c.id !== course.id));
            setSelectedMediums(prev => {
                const next = { ...prev };
                delete next[course.id];
                return next;
            });
        } else {
            setSelectedCourses([...selectedCourses, course]);
            setSelectedMediums(prev => ({
                ...prev,
                [course.id]: 'EML'
            }));
        }
    };

    const handleUpdateCourseMedium = (courseId, medium) => {
        setSelectedMediums(prev => ({
            ...prev,
            [courseId]: medium
        }));
    };

    const handleSaveTimetable = async () => {
        if (!canCustomizeTimetable(userRole)) return;
        const currentUser = authService.getCurrentUser();
        if (!currentUser) { Alert.alert('Authentication Required', 'Please log in to save.'); return; }
        try {
            setIsSaving(true);
            await timetableService.saveUserTimetable(currentUser.uid, selectedCourses.map(c => c.id), selectedMediums);
            notificationService.syncRemindersForUser(currentUser.uid).catch(err => console.warn('Reminder sync failed:', err));
            Alert.alert('Success', 'Timetable saved!');
        } catch (error) {
            Alert.alert('Error', 'Failed to save timetable.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleLocationPress = (lecture) => {
        const url = lecture.hallLat && lecture.hallLng
            ? `https://www.google.com/maps/search/?api=1&query=${lecture.hallLat},${lecture.hallLng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lecture.hallName + ' University of Sri Jayewardenepura')}`;
        Linking.openURL(url).catch(() => Alert.alert('Error', 'Could not open maps.'));
    };

    const filteredCourses = allCourses.filter(c =>
        (c.code || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.departmentName || '').toLowerCase().includes(searchQuery.toLowerCase())
    );

    const timeToMinutes = (timeStr) => {
        if (!timeStr) return 0;
        const clean = timeStr.toUpperCase().replace(/\s+/g, '');
        const isPM = clean.includes('PM');
        const isAM = clean.includes('AM');
        let [hours, minutes] = clean.replace(/[AP]M/, '').split(':').map(Number);
        if (isPM && hours < 12) hours += 12;
        if (isAM && hours === 12) hours = 0;
        return hours * 60 + (minutes || 0);
    };

    const handleLecturePress = (lecture, isCancelled, isOnline) => {
        if (isCancelled) {
            Alert.alert(lecture.courseCode, `${lecture.courseName}\nStatus: CANCELLED\n${lecture.startTime} - ${lecture.endTime}`, [{ text: 'OK' }]);
            return;
        }
        if (isOnline) {
            if (canManageLecture(userRole)) {
                setActionLecture({ ...lecture, _isOnline: true });
                setIsOnlineEntry(true);
                setShowActionModal(true);
            } else {
                Alert.alert('💻 Online Lecture', `${lecture.courseCode}\nJoin Zoom?`, [
                    { text: 'Not Now', style: 'cancel' },
                    { 
                        text: 'Join Now', 
                        onPress: () => {
                            if (!lecture.zoomLink) {
                                Alert.alert('Link Missing', 'No Zoom link has been provided for this lecture yet.');
                                return;
                            }
                            Linking.openURL(lecture.zoomLink).catch(() => {
                                Alert.alert('Error', 'Could not open Zoom. Please ensure the link is valid and the app is installed.');
                            });
                        }
                    }
                ]);
            }
            return;
        }
        if (canManageLecture(userRole)) {
            setActionLecture(lecture);
            setIsOnlineEntry(false);
            setShowActionModal(true);
        } else {
            Alert.alert(lecture.courseCode, `${lecture.courseName}\n${lecture.startTime} - ${lecture.endTime}\n📍 ${lecture.hallName}`, [{ text: 'OK' }]);
        }
    };

    // Helper: compute target date for an action lecture considering weekOffset
    const getActionDate = (lecture) => {
        // If the lecture has a stored date (reschedule bookings), use it directly
        if (lecture.isReschedule && lecture.date) return lecture.date;
        // Otherwise compute based on dayOfWeek + weekOffset
        const daysArr = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const now = new Date();
        const monday = getMonday(now);
        monday.setDate(monday.getDate() + weekOffset * 7);
        const dayIdx = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].indexOf(lecture.dayOfWeek);
        const targetDate = new Date(monday);
        targetDate.setDate(monday.getDate() + dayIdx);
        const y = targetDate.getFullYear();
        const m = String(targetDate.getMonth() + 1).padStart(2, '0');
        const d = String(targetDate.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    const handleSetOnlineLecture = async () => {
        if (!zoomLink) { Alert.alert('Error', 'Please provide a Zoom link.'); return; }
        try {
            setIsCancelling(true);
            const formattedDate = getActionDate(actionLecture);
            await timetableService.setLectureOnline(actionLecture.id, formattedDate, zoomLink, actionLecture.courseId || actionLecture.id, actionLecture.isReschedule, keepHallReserved);
            Alert.alert('Success', 'Lecture moved online.');
            setShowCancelModal(false); setZoomLink(''); setIsOnlineEntry(false); setActionLecture(null);
            // Clear stale timetable cache so fresh data is fetched
            cacheRef.current.entries = null;
            cacheRef.current.courses = null;
            fetchSavedCoursesData();
        } catch (error) { Alert.alert('Error', 'Failed: ' + error.message); }
        finally { setIsCancelling(false); }
    };

    const handleCancelLecture = async () => {
        if (!cancellationReason) { Alert.alert('Error', 'Please provide a cancellation reason.'); return; }
        try {
            setIsCancelling(true);
            const formattedDate = getActionDate(actionLecture);
            await timetableService.cancelLecture(actionLecture.id, formattedDate, cancellationReason, actionLecture.courseId, actionLecture.isReschedule);
            Alert.alert('Success', 'Lecture cancelled.');
            setShowCancelModal(false); setCancellationReason(''); setActionLecture(null);
            // Clear stale timetable cache so fresh data is fetched
            cacheRef.current.entries = null;
            cacheRef.current.courses = null;
            fetchSavedCoursesData();
        } catch (error) { Alert.alert('Error', 'Failed: ' + error.message); }
        finally { setIsCancelling(false); }
    };

    const handleCancelOnlineLecture = async () => {
        if (!cancellationReason) { Alert.alert('Error', 'Please provide a reason.'); return; }
        try {
            setIsCancelling(true);
            const formattedDate = getActionDate(actionLecture);
            await timetableService.cancelOnlineLecture(actionLecture.id, formattedDate, cancellationReason, actionLecture.courseId, actionLecture.isReschedule);
            Alert.alert('Success', 'Online lecture cancelled.');
            setShowCancelModal(false); setCancellationReason(''); setIsOnlineEntry(false); setActionLecture(null);
            // Clear stale timetable cache so fresh data is fetched
            cacheRef.current.entries = null;
            cacheRef.current.courses = null;
            fetchSavedCoursesData();
        } catch (error) { Alert.alert('Error', 'Failed: ' + error.message); }
        finally { setIsCancelling(false); }
    };

    const renderLectureBlocks = (day) => {
        const now = new Date();
        const dayIdx = DAYS.indexOf(day);
        const monday = getMonday(now);
        
        const targetDate = new Date(monday);
        targetDate.setDate(monday.getDate() + dayIdx + weekOffset * 7);
        
        const targetYear = targetDate.getFullYear();
        const targetMonth = String(targetDate.getMonth() + 1).padStart(2, '0');
        const targetDateNum = String(targetDate.getDate()).padStart(2, '0');
        const targetDateStr = `${targetYear}-${targetMonth}-${targetDateNum}`;
        
        const todayYear = now.getFullYear();
        const todayMonth = String(now.getMonth() + 1).padStart(2, '0');
        const todayDateNum = String(now.getDate()).padStart(2, '0');
        const todayStr = `${todayYear}-${todayMonth}-${todayDateNum}`;
        
        const todayDayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.getDay()];

        const dayLectures = [];
        selectedCourses.forEach(course => {
            if (!course.timetable) return;
            const currentMinutes = now.getHours() * 60 + now.getMinutes();
            const userSelectedMedium = selectedMediums[course.id];
            
            course.timetable.forEach(slot => {
                if (!slot.dayOfWeek || slot.dayOfWeek.toLowerCase() !== day.toLowerCase()) return;
                
                // Filter by selected medium, but bypass for rescheduled/makeup classes
                const slotMedium = slot.medium || 'EML';
                if (userSelectedMedium && !slot.isReschedule) {
                    const mediums = Array.isArray(userSelectedMedium)
                        ? userSelectedMedium
                        : (typeof userSelectedMedium === 'string' ? userSelectedMedium.split(',').map(m => m.trim()) : [userSelectedMedium]);
                    if (!mediums.some(m => m.toUpperCase() === slotMedium.toUpperCase())) {
                        return;
                    }
                }

                // Hide completed lectures dynamically when looking at the current week
                // Reschedule/makeup entries are one-time events tied to a specific date —
                // they should always appear on their correct date even if that day is past.
                if (!slot.isReschedule && weekOffset === 0) {
                    if (targetDateStr < todayStr) {
                        return; // Past day in this week, hide regular lectures
                    }
                    if (targetDateStr === todayStr && timeToMinutes(slot.endTime) <= currentMinutes) {
                        return; // Today but completed, hide regular lectures
                    }
                }

                if (slot.isReschedule) {
                    if (slot.date !== targetDateStr || slot.status === 'cancelled') return;
                }
                
                const mediumSuffix = ` (${slot.medium || 'EML'})`;
                dayLectures.push({
                    ...slot,
                    courseId: course.id,
                    courseCode: (slot.displayCourseCode || slot.courseCode || course.code) + mediumSuffix,
                    courseName: slot.displayCourseName || slot.courseName || course.name,
                    color: course.color || '#7B1113'
                });
            });
        });

        return dayLectures.map((lecture, index) => {
            const startMins = timeToMinutes(lecture.startTime);
            const endMins = timeToMinutes(lecture.endTime);
            const duration = endMins - startMins;
            const top = startMins - DAY_START_MINUTES;
            const height = duration;
            if (top < 0 || height <= 0) return null;

            const isCancelledToday = lecture.isReschedule
                ? lecture.status === 'cancelled'
                : (lecture.cancelledDates?.some(c => {
                    const cDate = String(c.date).trim();
                    return cDate === targetDateStr || cDate.replace(/\//g, '-') === targetDateStr;
                }));

            const onlineInfo = !lecture.isReschedule && lecture.onlineDates?.find(o => {
                const oDate = String(o.date).trim();
                return oDate === targetDateStr || oDate.replace(/\//g, '-') === targetDateStr;
            });
            const isOnlineToday = lecture.isReschedule ? !!lecture.isOnline : !!onlineInfo;
            const zoomLinkVal = lecture.isReschedule ? lecture.zoomLink : onlineInfo?.zoomLink;

            // Colour logic
            let gradColors = [THEME.primary, 'rgba(26,26,26,0.9)'];
            let borderCol = THEME.secondary;
            let stripeCol = THEME.secondary;
            let pillBg = 'rgba(212, 175, 55, 0.15)';
            let pillTextCol = THEME.secondary;

            if (isCancelledToday) { 
                gradColors = ['#c0392b', '#1a1a1a']; 
                borderCol = '#ff4d4d'; 
                stripeCol = '#ff4d4d';
                pillBg = 'rgba(255, 77, 77, 0.15)';
                pillTextCol = '#ff4d4d';
            }
            else if (isOnlineToday) { 
                gradColors = ['#e38305', 'rgba(26,26,26,0.9)']; 
                borderCol = '#ff9f43'; 
                stripeCol = '#ff9f43';
                pillBg = 'rgba(255, 159, 67, 0.15)';
                pillTextCol = '#ff9f43';
            }
            else if (lecture.isReschedule) { 
                gradColors = ['rgba(46, 204, 113, 0.18)', 'rgba(30, 132, 73, 0.05)']; 
                borderCol = 'rgba(46, 204, 113, 0.4)'; 
                stripeCol = '#2ecc71';
                pillBg = 'rgba(46, 204, 113, 0.15)';
                pillTextCol = '#2ecc71';
            }

            const shortCode = (lecture.courseCode || '').split(',')[0].trim();

            return (
                <TouchableOpacity
                    key={`${lecture.courseCode}-${index}`}
                    onPress={() => handleLecturePress({ ...lecture, zoomLink: zoomLinkVal }, isCancelledToday, isOnlineToday)}
                    style={[styles.lectureBlock, { top, height, borderColor: borderCol }]}
                    activeOpacity={0.85}
                >
                    <LinearGradient colors={gradColors} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />

                    {/* Status stripe at top */}
                    {(isCancelledToday || isOnlineToday || lecture.isReschedule) && (
                        <View style={[styles.statusStripe, { backgroundColor: stripeCol }]} />
                    )}

                    <View style={styles.lectureContent}>
                        <Text style={[
                            styles.lectureCode,
                            isCancelledToday && { color: '#ff8080', textDecorationLine: 'line-through' },
                            isOnlineToday && { color: '#b3b7ff' },
                            lecture.isReschedule && !isCancelledToday && !isOnlineToday && { color: '#7dffb3' }
                        ]} numberOfLines={1}>
                            {shortCode}
                        </Text>

                        {height >= 40 && (
                            <Text style={[
                                styles.lectureName,
                                lecture.isReschedule && !isCancelledToday && !isOnlineToday && { color: '#ffffff' }
                            ]} numberOfLines={height >= 60 ? 2 : 1}>
                                {lecture.courseName}
                            </Text>
                        )}

                        {height >= 55 && (
                            <TouchableOpacity onPress={() => !isOnlineToday && handleLocationPress(lecture)} style={styles.hallRow} disabled={isOnlineToday}>
                                <Ionicons 
                                    name={isOnlineToday ? 'videocam' : 'location'} 
                                    size={7} 
                                    color={isOnlineToday ? '#b3b7ff' : (lecture.isReschedule && !isCancelledToday ? '#7dffb3' : THEME.secondary)} 
                                />
                                <Text style={[
                                    styles.lectureHall, 
                                    isOnlineToday && { color: '#b3b7ff' },
                                    lecture.isReschedule && !isCancelledToday && !isOnlineToday && { color: '#a3ffd0' }
                                ]} numberOfLines={1}>
                                    {isOnlineToday ? 'Online' : lecture.hallName}
                                </Text>
                            </TouchableOpacity>
                        )}

                        {height >= 68 && (
                            <Text style={[
                                styles.lectureTime,
                                lecture.isReschedule && !isCancelledToday && !isOnlineToday && { color: 'rgba(255, 255, 255, 0.7)' }
                            ]}>{lecture.startTime}–{lecture.endTime}</Text>
                        )}

                        {(isCancelledToday || isOnlineToday || lecture.isReschedule) && height >= 30 && (
                            <View style={[styles.statusPill, { backgroundColor: pillBg, borderColor: pillTextCol }]}>
                                <Text style={[styles.statusPillText, { color: pillTextCol }]}>
                                    {isCancelledToday ? 'CANCELLED' : isOnlineToday ? 'ONLINE' : 'MAKEUP'}
                                </Text>
                            </View>
                        )}
                    </View>
                </TouchableOpacity>
            );
        });
    };

    const downloadPDF = async (mode = 'semester') => {
        if (selectedCourses.length === 0) { Alert.alert('Empty Timetable', 'Please select courses first.'); return; }
        try {
            setIsGeneratingPDF(true);

            // Load logo as base64
            let logoUri = '';
            try {
                const asset = Asset.fromModule(require('../assets/icon.png'));
                if (!asset.localUri) {
                    await asset.downloadAsync();
                }
                const base64 = await FileSystem.readAsStringAsync(asset.localUri || asset.uri, {
                    encoding: FileSystem.EncodingType.Base64,
                });
                logoUri = `data:image/png;base64,${base64}`;
            } catch (logoErr) {
                console.warn('Failed to load logo base64:', logoErr.message);
            }

            const today = new Date();
            const nextWeekStart = new Date(today);
            const daysToNextMonday = today.getDay() === 0 ? 1 : (8 - today.getDay());
            nextWeekStart.setDate(today.getDate() + daysToNextMonday);
            const nextWeekEnd = new Date(nextWeekStart);
            nextWeekEnd.setDate(nextWeekStart.getDate() + 6);
            const startStr = nextWeekStart.toISOString().split('T')[0];
            const endStr = nextWeekEnd.toISOString().split('T')[0];
            const dayToOffset = { 'Monday': 0, 'Tuesday': 1, 'Wednesday': 2, 'Thursday': 3, 'Friday': 4, 'Saturday': 5, 'Sunday': 6 };
            const nextWeekDayDates = {};
            Object.keys(dayToOffset).forEach(day => {
                const date = new Date(nextWeekStart);
                date.setDate(nextWeekStart.getDate() + dayToOffset[day]);
                nextWeekDayDates[day] = date.toISOString().split('T')[0];
            });
            const title = mode === 'semester' ? 'Official Semester Timetable' : `Timetable: ${startStr} to ${endStr}`;
            const processedCourses = selectedCourses.map(course => {
                let displaySlots = [];
                const userSelectedMedium = selectedMediums[course.id];
                if (mode === 'semester') {
                    displaySlots = (course.timetable || []).filter(s => !s.isReschedule && !s.type)
                        .filter(s => !userSelectedMedium || (s.medium || 'EML') === userSelectedMedium)
                        .map(s => {
                            const mediumSuffix = ` (${s.medium || 'EML'})`;
                            return { ...s, resolvedCode: (s.displayCourseCode || s.courseCode || course.code || 'Unknown') + mediumSuffix, resolvedName: s.displayCourseName || s.courseName || course.name || 'Unknown', isOnline: false, isCancelled: false };
                        });
                } else {
                    displaySlots = (course.timetable || []).filter(slot => {
                        const slotMedium = slot.medium || 'EML';
                        if (userSelectedMedium && slotMedium !== userSelectedMedium && !slot.isReschedule) return false;
                        const targetDateStr = nextWeekDayDates[(slot.dayOfWeek || '').trim()];
                        if (!targetDateStr) return false;
                        if (slot.isReschedule) return slot.date === targetDateStr && slot.status !== 'cancelled';
                        return !slot.cancelledDates?.some(c => { const cDate = String(c.date).trim(); return cDate === targetDateStr || cDate.replace(/\//g, '-') === targetDateStr; });
                    }).map(slot => {
                        const mediumSuffix = ` (${slot.medium || 'EML'})`;
                        const targetDateStr = nextWeekDayDates[(slot.dayOfWeek || '').trim()];
                        const onlineInfo = !slot.isReschedule && slot.onlineDates?.find(o => { const oDate = String(o.date).trim(); return oDate === targetDateStr || oDate.replace(/\//g, '-') === targetDateStr; });
                        return { ...slot, isOnline: slot.isReschedule ? !!slot.isOnline : !!onlineInfo, resolvedCode: (slot.displayCourseCode || slot.courseCode || course.code || 'Unknown') + mediumSuffix, resolvedName: slot.displayCourseName || slot.courseName || course.name || 'Unknown' };
                    });
                }
                return { ...course, displaySlots };
            });
            const legendItems = [];
            processedCourses.forEach(course => {
                const code = course.code || 'Unknown', name = course.name || 'Unknown';
                if (!legendItems.find(i => i.code === code)) legendItems.push({ code, name });
            });

            const shortDays = { 'Monday': 'MON', 'Tuesday': 'TUE', 'Wednesday': 'WED', 'Thursday': 'THU', 'Friday': 'FRI', 'Saturday': 'SAT', 'Sunday': 'SUN' };

            const htmlContent = `<html><head><meta name="viewport" content="width=device-width,initial-scale=1.0"><link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&display=swap" rel="stylesheet"><style>@page{size:landscape;margin:0}*{box-sizing:border-box}body{font-family:'Outfit',sans-serif;padding:0;margin:0;background:#0c0c0e;color:#fff;width:1400px}.container{padding:20px 30px;page-break-inside:avoid;break-inside:avoid}.header{text-align:center;margin-bottom:15px;padding:15px 20px;background:linear-gradient(135deg,#18181a 0%,#0c0c0e 100%);border:1.5px solid #222;border-bottom:4px solid #D4AF37;border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,0.6);display:flex;flex-direction:column;align-items:center}.header-logo{width:95px;height:95px;object-fit:contain;margin-bottom:12px}.header h1{color:#D4AF37;margin:0;font-size:28px;text-transform:uppercase;letter-spacing:2px;font-weight:900}.header p{color:#a89060;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:2px;margin:5px 0 0;opacity:0.9}.timetable{display:flex;background:#121214;border:1.5px solid #222;border-radius:18px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.8)}.time-axis{width:80px;background:#161619;border-right:1.5px solid #222;flex-shrink:0}.axis-header{height:45px;border-bottom:2px solid #222}.time-mark{height:35px;display:flex;align-items:flex-start;justify-content:center;padding-top:4px;font-size:10px;font-weight:700;color:#a89060;border-bottom:1.5px solid rgba(255,255,255,0.02)}.days-area{display:flex;flex:1}.day-slot{flex:1;position:relative;border-right:1.5px solid rgba(255,255,255,0.02)}.day-slot:last-child{border-right:none}.day-name{height:45px;background:#18181b;color:#a89060;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:11px;text-transform:uppercase;letter-spacing:1px;border-bottom:2px solid #222}.grid-background{position:absolute;top:45px;left:0;right:0;bottom:0}.grid-row{height:35px;border-bottom:1px solid rgba(255,255,255,0.02)}.lecture-card{position:absolute;left:4px;right:4px;border-radius:8px;padding:6px 8px;z-index:10;display:flex;flex-direction:column;box-shadow:0 5px 15px rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.08)}.c-code{font-weight:800;font-size:8.5px;margin-bottom:1px;letter-spacing:0.3px;text-transform:uppercase;opacity:0.9}.c-name{font-size:10px;font-weight:800;margin-bottom:4px;line-height:1.15;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.c-hall{font-size:8px;font-weight:700;display:flex;align-items:center;gap:3px;margin-bottom:2px}.c-time{font-size:8px;font-weight:600;margin-bottom:3px}.status-pill{font-size:7px;font-weight:900;padding:2px 5px;border-radius:3px;align-self:flex-start;text-transform:uppercase;letter-spacing:0.3px}.status-cancelled{background:rgba(255,77,77,0.2);border:1px solid #ff4d4d;color:#ff4d4d}.status-online{background:rgba(227,131,5,0.2);border:1px solid #ffb84d;color:#ffb84d}.status-makeup{background:rgba(46,204,113,0.15);border:1px solid rgba(46,204,113,0.5);color:#58D68D}.status-academic{background:rgba(212,175,55,0.2);border:1px solid #D4AF37;color:#D4AF37}.legend{margin-top:20px;padding:15px 20px;background:#121214;border:1.5px solid #222;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,0.4)}.legend-title{color:#D4AF37;font-weight:900;font-size:15px;margin-bottom:12px;text-transform:uppercase;letter-spacing:1.5px;border-left:3.5px solid #8B1538;padding-left:10px}.legend-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.legend-item{background:#18181b;border:1px solid rgba(255,255,255,0.03);border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:3px}.legend-item b{color:#D4AF37;font-weight:800;font-size:11.5px;display:block}.legend-item span{color:#bbb;font-size:9.5px;line-height:1.3}</style></head><body><div class="container"><div class="header">${logoUri ? `<img src="${logoUri}" class="header-logo" />` : ''}<h1>${title}</h1><p>${mode === 'semester' ? 'OFFICIAL ACADEMIC SCHEDULE' : 'DYNAMIC WEEKLY SCHEDULE'}</p></div><div class="timetable"><div class="time-axis"><div class="axis-header"></div>${Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => `<div class="time-mark">${(START_HOUR + i).toString().padStart(2, '0')}:00</div>`).join('')}</div><div class="days-area">${DAYS.map(day => { const dl = []; processedCourses.forEach(c => c.displaySlots?.forEach(s => { if (s.dayOfWeek === day) dl.push(s); })); return `<div class="day-slot"><div class="day-name">${shortDays[day] || day}</div><div class="grid-background">${Array.from({ length: END_HOUR - START_HOUR + 1 }).map(() => '<div class="grid-row"></div>').join('')}</div>${dl.map(l => { const s = timeToMinutes(l.startTime), e = timeToMinutes(l.endTime); const top = 45 + Math.round((s - START_HOUR * 60) * (35 / 60)), h = Math.round((e - s) * (35 / 60)); let bg = '', tc = '#fff', borderL = '', pill = 'ACADEMIC'; if (l.isCancelled) { bg = 'linear-gradient(135deg, #c0392b, #8b1c1c)'; borderL = '3px solid #ff4d4d'; pill = 'CANCELLED'; } else if (l.isOnline) { bg = 'linear-gradient(135deg, #e38305, #b26200)'; borderL = '3px solid #ffcc80'; pill = 'ONLINE'; } else if (l.isReschedule) { bg = 'linear-gradient(135deg, #27ae60, #1e8449)'; borderL = '3px solid #2ecc71'; tc = '#fff'; pill = 'MAKEUP'; } else { bg = 'linear-gradient(135deg, #8B1538, #5c0f24)'; borderL = '3px solid #D4AF37'; pill = 'ACADEMIC'; } return `<div class="lecture-card" style="top:${top}px;height:${h}px;background:${bg};border-left:${borderL};color:${tc}"><div class="c-code">${l.resolvedCode}</div><div class="c-name">${l.resolvedName}</div><div class="c-hall">${l.isOnline ? '💻 Virtual' : l.isCancelled ? '❌ Cancelled' : '📍 ' + l.hallName}</div><div class="c-time">🕒 ${l.startTime} - ${l.endTime}</div><div class="status-pill status-${pill.toLowerCase()}">${pill}</div></div>`; }).join('')}</div>`; }).join('')}</div></div><div class="legend"><div class="legend-title">Course Legend</div><div class="legend-grid">${legendItems.map(i => `<div class="legend-item"><b>${i.code}</b><span>${i.name}</span></div>`).join('')}</div></div></div></body></html>`;

            const { uri } = await Print.printToFileAsync({ html: htmlContent });
            await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf' });
        } catch (error) {
            Alert.alert('Error', 'Failed to generate PDF.');
        } finally {
            setIsGeneratingPDF(false);
        }
    };

    // ─── Now/current time indicator ───
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowTop = nowMinutes - DAY_START_MINUTES;
    const showNowLine = nowMinutes >= DAY_START_MINUTES && nowMinutes <= END_HOUR * 60;
    const todayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.getDay()];

    const mon = getMonday(now);
    mon.setDate(mon.getDate() + weekOffset * 7);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);

    const startStr = mon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    let endStr = '';
    if (mon.getMonth() === sun.getMonth()) {
        endStr = sun.getDate().toString();
    } else {
        endStr = sun.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    const weekRangeStr = `${startStr} to ${endStr}`;

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <View style={styles.container}>

                {/* ── Header ── */}
                <LinearGradient colors={['#6e0f2a', '#3d0616']} style={styles.header}>
                    <View style={styles.headerTop}>
                        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
                            <Ionicons name="arrow-back" size={20} color={THEME.secondary} />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>{weekRangeStr}</Text>
                        <View style={styles.headerActions}>
                            {weekOffset > 0 && (
                                <TouchableOpacity onPress={() => setWeekOffset(prev => prev - 1)} style={styles.iconBtn}>
                                    <Ionicons name="chevron-back" size={20} color={THEME.secondary} />
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity onPress={() => setWeekOffset(prev => prev + 1)} style={styles.iconBtn}>
                                <Ionicons name="chevron-forward" size={20} color={THEME.secondary} />
                            </TouchableOpacity>
                            {canCustomizeTimetable(userRole) && (
                                <TouchableOpacity onPress={handleSaveTimetable} style={styles.iconBtn} disabled={isSaving}>
                                    {isSaving ? <ActivityIndicator size="small" color={THEME.secondary} /> : <Ionicons name="save-outline" size={20} color={THEME.secondary} />}
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity onPress={handleRefresh} style={styles.iconBtn}>
                                <Ionicons name="refresh-outline" size={20} color={THEME.secondary} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => setShowDownloadModal(true)} style={styles.iconBtn}>
                                {isGeneratingPDF ? <ActivityIndicator size="small" color={THEME.secondary} /> : <Ionicons name="download-outline" size={20} color={THEME.secondary} />}
                            </TouchableOpacity>
                        </View>
                    </View>

                    {canCustomizeTimetable(userRole) && (
                        <View style={styles.searchBar}>
                            {catalogLoading
                                ? <ActivityIndicator size="small" color="rgba(212,175,55,0.6)" />
                                : <Ionicons name="search" size={16} color="rgba(212,175,55,0.6)" />
                            }
                            <TextInput
                                style={styles.searchInput}
                                placeholder="Search courses..."
                                placeholderTextColor="rgba(212,175,55,0.4)"
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                onFocus={() => { setIsSearchFocused(true); fetchAllCoursesData(); }}
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')}>
                                    <Ionicons name="close-circle" size={16} color={THEME.secondary} />
                                </TouchableOpacity>
                            )}
                        </View>
                    )}
                </LinearGradient>

                {loading ? (
                    <View style={styles.loadingWrap}>
                        <ActivityIndicator size="large" color={THEME.primary} />
                        <Text style={styles.loadingText}>Loading timetable...</Text>
                    </View>
                ) : (
                    <View style={{ flex: 1 }}>

                        {/* ── Selected Course Chips ── */}
                        <View style={styles.chipsBar}>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsContent}>
                                {selectedCourses.length > 0 ? (
                                    selectedCourses.map(course => (
                                        <TouchableOpacity
                                            key={course.id}
                                            style={styles.chip}
                                            onPress={() => canCustomizeTimetable(userRole) && toggleCourse(course)}
                                            activeOpacity={canCustomizeTimetable(userRole) ? 0.7 : 1}
                                        >
                                            <Text style={styles.chipText}>{course.code}</Text>
                                            {canCustomizeTimetable(userRole) && (
                                                <Ionicons name="close" size={10} color="rgba(255,255,255,0.7)" style={{ marginLeft: 3 }} />
                                            )}
                                        </TouchableOpacity>
                                    ))
                                ) : (
                                    <Text style={styles.chipsPlaceholder}>
                                        {isLecturerRole(userRole) ? 'No courses assigned' : 'Search and add courses below'}
                                    </Text>
                                )}
                            </ScrollView>
                        </View>

                        {/* ── Search Dropdown ── */}
                        {canCustomizeTimetable(userRole) && (isSearchFocused || searchQuery.length > 0) && (
                            <View style={styles.dropdown}>
                                <View style={styles.dropdownHeader}>
                                    <Text style={styles.dropdownTitle}>Available Courses</Text>
                                    <TouchableOpacity onPress={() => { setIsSearchFocused(false); setSearchQuery(''); Keyboard.dismiss(); }}>
                                        <Text style={styles.dropdownDone}>Done</Text>
                                    </TouchableOpacity>
                                </View>
                                <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                                    {filteredCourses.length > 0 ? filteredCourses.map(course => {
                                        const isSelected = !!selectedCourses.find(c => c.id === course.id);
                                        const currentMedium = selectedMediums[course.id] || 'EML';
                                        return (
                                            <TouchableOpacity key={course.id} style={styles.dropdownItem} onPress={() => toggleCourse(course)}>
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                        <Text style={styles.dropdownCode}>{course.code}</Text>
                                                        {course.departmentName && (
                                                            <View style={styles.deptBadge}>
                                                                <Text style={styles.deptBadgeText}>{course.departmentName}</Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={styles.dropdownName} numberOfLines={1}>{course.name}</Text>
                                                    {isSelected && (
                                                        <View style={styles.dropdownMediumSelector}>
                                                            <Text style={styles.dropdownMediumLabel}>MEDIUM:</Text>
                                                            {['SML', 'EML', 'TML'].map(med => (
                                                                <TouchableOpacity
                                                                    key={med}
                                                                    style={[
                                                                        styles.dropdownMedBtn,
                                                                        currentMedium === med && styles.dropdownMedBtnActive
                                                                    ]}
                                                                    onPress={() => handleUpdateCourseMedium(course.id, med)}
                                                                >
                                                                    <Text style={[
                                                                        styles.dropdownMedBtnText,
                                                                        currentMedium === med && styles.dropdownMedBtnTextActive
                                                                    ]}>
                                                                        {med}
                                                                    </Text>
                                                                </TouchableOpacity>
                                                            ))}
                                                        </View>
                                                    )}
                                                </View>
                                                <Ionicons name={isSelected ? 'checkbox' : 'square-outline'} size={22} color={isSelected ? THEME.primary : '#ccc'} />
                                            </TouchableOpacity>
                                        );
                                    }) : (
                                        <Text style={styles.dropdownEmpty}>No courses found for "{searchQuery}"</Text>
                                    )}
                                </ScrollView>
                            </View>
                        )}

                        {/* ── Timetable Grid ── */}
                        <View style={{ flex: 1 }}>
                            <GHScrollView vertical showsVerticalScrollIndicator={false}>
                                <GHScrollView horizontal showsHorizontalScrollIndicator={false}>
                                    <GestureDetector gesture={composedGesture}>
                                        {/* Outer view expands with scale so scroll works properly */}
                                        <Animated.View style={outerStyle}>
                                            {/* Inner view is the actual scaled content anchored to top-left */}
                                            <Animated.View style={[scaledStyle, { position: 'absolute', top: 0, left: 0 }]}>
                                                <View style={styles.grid}>

                                                    {/* Time gutter */}
                                                    <View style={styles.timeGutter}>
                                                        <View style={styles.cornerCell} />
                                                        {Array.from({ length: END_HOUR - START_HOUR }).map((_, i) => (
                                                            <View key={i} style={styles.timeCell}>
                                                                <Text style={styles.timeText}>{(START_HOUR + i).toString().padStart(2, '0')}:00</Text>
                                                            </View>
                                                        ))}
                                                    </View>

                                                    {/* Day columns */}
                                                    {DAYS.map(day => {
                                                        const isToday = day.toLowerCase() === todayName.toLowerCase();
                                                        return (
                                                            <View key={day} style={styles.dayCol}>
                                                                <View style={[styles.dayHeader, isToday && styles.dayHeaderToday]}>
                                                                    <Text style={[styles.dayHeaderText, isToday && styles.dayHeaderTextToday]}>
                                                                        {day.substring(0, 3).toUpperCase()}
                                                                    </Text>
                                                                    {isToday && <View style={styles.todayDot} />}
                                                                </View>

                                                                {/* Hour grid lines */}
                                                                <View style={styles.dayContent}>
                                                                    {Array.from({ length: END_HOUR - START_HOUR }).map((_, i) => (
                                                                        <View key={i} style={[styles.hourRow, i % 2 === 0 && styles.hourRowAlt]} />
                                                                    ))}

                                                                    {/* Current time line */}
                                                                    {isToday && showNowLine && weekOffset === 0 && (
                                                                        <View style={[styles.nowLine, { top: nowTop }]}>
                                                                            <View style={styles.nowDot} />
                                                                        </View>
                                                                    )}

                                                                    {/* Lecture blocks */}
                                                                    {renderLectureBlocks(day)}
                                                                </View>
                                                            </View>
                                                        );
                                                    })}
                                                </View>
                                            </Animated.View>
                                        </Animated.View>
                                    </GestureDetector>
                                </GHScrollView>

                                {/* Zoom hint */}
                                <View style={styles.zoomHint}>
                                    <Ionicons name="expand-outline" size={12} color={THEME.textMuted} />
                                    <Text style={styles.zoomHintText}>Pinch to zoom · Double tap to reset</Text>
                                </View>

                                {/* Legend */}
                                {selectedCourses.length > 0 && (
                                    <View style={styles.legend}>
                                        <View style={styles.legendHeader}>
                                            <Text style={styles.legendTitle}>Course Legend</Text>
                                            <Text style={styles.legendHint}>Tap to view lecturer info</Text>
                                        </View>
                                        {selectedCourses.reduce((acc, c) => {
                                            if (!c) return acc;
                                            const code = c.code || c.courseCode;
                                            if (!acc.find(x => x.code === code)) acc.push({ id: c.id, code, name: c.name || c.courseName });
                                            return acc;
                                        }, []).map((item, idx) => {
                                            const currentMedium = selectedMediums[item.id] || 'EML';
                                            return (
                                                <View key={idx} style={styles.legendItemContainer}>
                                                    <TouchableOpacity
                                                        style={styles.legendItem}
                                                        onPress={async () => {
                                                            setSelectedLegendCourse(item);
                                                            setShowLecturerModal(true);
                                                            setLecturerModalLoading(true);
                                                            try {
                                                                let found = allLecturers.filter(l => l.savedCourses?.includes(item.id));
                                                                if (found.length === 0 && item.code) found = allLecturers.filter(l => l.savedCourses?.includes(item.code));
                                                                if (found.length === 0 && item.id) { const byId = await userService.getLecturersByCourse(item.id); if (byId.length > 0) found = byId; }
                                                                if (found.length === 0 && item.code) { const byCode = await userService.getLecturersByCourse(item.code); if (byCode.length > 0) found = byCode; }
                                                                setSelectedCourseLecturers(found);
                                                            } catch { setSelectedCourseLecturers([]); }
                                                            finally { setLecturerModalLoading(false); }
                                                        }}
                                                        activeOpacity={0.7}
                                                    >
                                                        <View style={styles.legendDot} />
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={styles.legendCode}>{item.code}</Text>
                                                            <Text style={styles.legendName} numberOfLines={1}>{item.name}</Text>
                                                        </View>
                                                        <Ionicons name="chevron-forward" size={13} color={THEME.textMuted} />
                                                    </TouchableOpacity>

                                                    {canCustomizeTimetable(userRole) && (
                                                        <View style={styles.legendMediumSelector}>
                                                            <Text style={styles.legendMediumLabel}>MEDIUM:</Text>
                                                            {['SML', 'EML', 'TML'].map(med => (
                                                                <TouchableOpacity
                                                                    key={med}
                                                                    style={[styles.legendMedBtn, currentMedium === med && styles.legendMedBtnActive]}
                                                                    onPress={() => handleUpdateCourseMedium(item.id, med)}
                                                                >
                                                                    <Text style={[styles.legendMedBtnText, currentMedium === med && styles.legendMedBtnTextActive]}>{med}</Text>
                                                                </TouchableOpacity>
                                                            ))}
                                                        </View>
                                                    )}
                                                </View>
                                            );
                                        })}
                                    </View>
                                )}
                                <View style={{ height: 40 }} />
                            </GHScrollView>
                        </View>
                    </View>
                )}

                {/* ── Lecturer Modal ── */}
                <Modal visible={showLecturerModal} transparent animationType="slide" onRequestClose={() => setShowLecturerModal(false)}>
                    <View style={styles.sheetOverlay}>
                        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setShowLecturerModal(false)} />
                        <View style={styles.sheet}>
                            <View style={styles.sheetHandle} />
                            <View style={styles.sheetTop}>
                                <View style={styles.sheetIconWrap}>
                                    <Ionicons name="school" size={20} color={THEME.secondary} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.sheetTitle}>Lecturer Info</Text>
                                    {selectedLegendCourse && <Text style={styles.sheetSubtitle} numberOfLines={1}>{selectedLegendCourse.code} — {selectedLegendCourse.name}</Text>}
                                </View>
                                <TouchableOpacity onPress={() => setShowLecturerModal(false)} style={styles.sheetClose}>
                                    <Ionicons name="close" size={18} color={THEME.textMuted} />
                                </TouchableOpacity>
                            </View>
                            <View style={styles.sheetDivider} />
                            {lecturerModalLoading ? (
                                <View style={styles.sheetLoading}>
                                    <ActivityIndicator color={THEME.secondary} />
                                    <Text style={styles.sheetLoadingText}>Looking up lecturer...</Text>
                                </View>
                            ) : selectedCourseLecturers.length === 0 ? (
                                <View style={styles.sheetEmpty}>
                                    <Ionicons name="person-outline" size={28} color={THEME.textMuted} />
                                    <Text style={styles.sheetEmptyTitle}>No Lecturer Assigned</Text>
                                    <Text style={styles.sheetEmptyDesc}>No lecturer has been assigned to this module yet.</Text>
                                </View>
                            ) : (
                                <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
                                    {selectedCourseLecturers.map((lec, i) => {
                                        const initials = (lec.name || 'L').split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
                                        return (
                                            <View key={lec.id || i} style={styles.lecCard}>
                                                <View style={styles.lecTop}>
                                                    <View style={styles.lecAvatar}><Text style={styles.lecInitials}>{initials}</Text></View>
                                                    <View style={{ flex: 1, marginLeft: 12 }}>
                                                        <Text style={styles.lecName}>{lec.name || 'Unknown'}</Text>
                                                        <Text style={styles.lecType}>{lec.lecturerType || 'Permanent Lecturer'}</Text>
                                                        <View style={styles.lecBadges}>
                                                            <View style={styles.lecBadge}><Text style={styles.lecBadgeText}>Assigned</Text></View>
                                                            {lec.isVerified && <View style={[styles.lecBadge, styles.lecBadgeGreen]}><Text style={[styles.lecBadgeText, { color: '#2ed573' }]}>Verified</Text></View>}
                                                        </View>
                                                    </View>
                                                </View>
                                                <View style={styles.lecRows}>
                                                    {lec.email && <View style={styles.lecRow}><Ionicons name="mail" size={13} color={THEME.secondary} /><Text style={styles.lecRowText}>{lec.email}</Text></View>}
                                                    {lec.phone && <View style={styles.lecRow}><Ionicons name="call" size={13} color={THEME.secondary} /><Text style={styles.lecRowText}>{lec.phone}</Text></View>}
                                                    <View style={styles.lecRow}><Ionicons name="business" size={13} color={THEME.secondary} /><Text style={styles.lecRowText}>{lec.organization || 'University of Sri Jayewardenepura'}</Text></View>
                                                    {lec.department && <View style={styles.lecRow}><Ionicons name="library-outline" size={13} color={THEME.secondary} /><Text style={styles.lecRowText}>{lec.department}</Text></View>}
                                                </View>
                                            </View>
                                        );
                                    })}
                                </ScrollView>
                            )}
                        </View>
                    </View>
                </Modal>

                {/* ── Download Modal ── */}
                <Modal visible={showDownloadModal} transparent animationType="slide">
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalCard}>
                            <Text style={styles.modalTitle}>Download Timetable</Text>
                            <Text style={styles.modalSub}>Choose a version to export</Text>
                            {[
                                { mode: 'nextWeek', icon: 'calendar', title: "Next Week's Schedule", desc: 'Includes reschedules and online sessions' },
                                { mode: 'semester', icon: 'book', title: 'Semester Timetable', desc: 'Official static schedule from admin' },
                            ].map(opt => (
                                <TouchableOpacity key={opt.mode} style={styles.modalOpt} onPress={() => { setShowDownloadModal(false); downloadPDF(opt.mode); }}>
                                    <View style={styles.modalOptIcon}><Ionicons name={opt.icon} size={22} color={THEME.secondary} /></View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.modalOptTitle}>{opt.title}</Text>
                                        <Text style={styles.modalOptDesc}>{opt.desc}</Text>
                                    </View>
                                    <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                                </TouchableOpacity>
                            ))}
                            <TouchableOpacity onPress={() => setShowDownloadModal(false)} style={styles.modalCancel}>
                                <Text style={styles.modalCancelText}>Cancel</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Modal>

                {/* ── Action Modal ── */}
                <Modal visible={showActionModal} transparent animationType="fade">
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalCard}>
                            <Text style={styles.modalTitle}>{isOnlineEntry ? '💻 Online Options' : 'Lecture Options'}</Text>
                            <Text style={styles.modalSub}>{actionLecture?.courseCode} · {actionLecture?.courseName}</Text>
                            {isOnlineEntry && actionLecture?.zoomLink && (
                                <TouchableOpacity 
                                    style={styles.joinZoomBtn} 
                                    onPress={() => {
                                        if (!actionLecture.zoomLink) {
                                            Alert.alert('Link Missing', 'No Zoom link is available.');
                                            return;
                                        }
                                        Linking.openURL(actionLecture.zoomLink).catch(() => {
                                            Alert.alert('Error', 'Could not open Zoom session.');
                                        });
                                    }}
                                >
                                    <Ionicons name="videocam" size={18} color="#e38305" />
                                    <Text style={styles.joinZoomText}>Join Zoom Session</Text>
                                </TouchableOpacity>
                            )}
                            <View style={{ gap: 10, marginTop: 14 }}>
                                {isOnlineEntry ? (<>
                                    <TouchableOpacity style={[styles.actionBtn, { borderColor: '#e74c3c' }]} onPress={() => { setShowActionModal(false); setIsOnlineMode(false); setCancellingLecture(actionLecture); setShowCancelModal(true); }}>
                                        <Ionicons name="close-circle-outline" size={20} color="#e74c3c" /><Text style={[styles.actionBtnText, { color: '#e74c3c' }]}>Cancel Online Lecture</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={[styles.actionBtn, { borderColor: '#e38305' }]} onPress={() => { setShowActionModal(false); setIsOnlineMode(true); setCancellingLecture(actionLecture); setShowCancelModal(true); }}>
                                        <Ionicons name="link-outline" size={20} color="#e38305" /><Text style={[styles.actionBtnText, { color: '#e38305' }]}>Update Zoom Link</Text>
                                    </TouchableOpacity>
                                </>) : (<>
                                    <TouchableOpacity style={[styles.actionBtn, { borderColor: '#e38305' }]} onPress={() => { setShowActionModal(false); setIsOnlineMode(true); setCancellingLecture(actionLecture); setZoomLink(''); setKeepHallReserved(false); setShowCancelModal(true); }}>
                                        <Ionicons name="videocam-outline" size={20} color="#e38305" /><Text style={[styles.actionBtnText, { color: '#e38305' }]}>Switch to Online</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={[styles.actionBtn, { borderColor: '#e74c3c' }]} onPress={() => { setShowActionModal(false); setIsOnlineMode(false); setCancellingLecture(actionLecture); setShowCancelModal(true); }}>
                                        <Ionicons name="close-circle-outline" size={20} color="#e74c3c" /><Text style={[styles.actionBtnText, { color: '#e74c3c' }]}>Cancel Lecture</Text>
                                    </TouchableOpacity>
                                </>)}
                                <TouchableOpacity style={[styles.actionBtn, { borderColor: THEME.border }]} onPress={() => { setShowActionModal(false); setIsOnlineEntry(false); setIsOnlineMode(false); setActionLecture(null); }}>
                                    <Text style={[styles.actionBtnText, { color: THEME.textDim }]}>Close</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>

                {/* ── Cancel / Online Modal ── */}
                <Modal visible={showCancelModal} transparent animationType="slide">
                    <View style={styles.modalOverlay}>
                        <RNKeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ width: '100%' }}>
                            <View style={styles.modalCard}>
                                <Text style={[styles.modalTitle, isOnlineMode && { color: '#e38305' }, (!isOnlineMode && isOnlineEntry) && { color: '#e74c3c' }]}>
                                    {isOnlineMode ? 'Setup Online Lecture' : isOnlineEntry ? 'Cancel Online Lecture' : 'Cancel Lecture'}
                                </Text>
                                <Text style={styles.modalSub}>{cancellingLecture?.courseCode} · {cancellingLecture?.dayOfWeek} {cancellingLecture?.startTime}–{cancellingLecture?.endTime}</Text>
                                {isOnlineMode ? (<>
                                    <TextInput style={styles.textInput} placeholder="Paste Zoom / Meeting link..." placeholderTextColor="#555" value={zoomLink} onChangeText={setZoomLink} autoCapitalize="none" />
                                    <TouchableOpacity style={styles.checkRow} onPress={() => setKeepHallReserved(!keepHallReserved)}>
                                        <Ionicons name={keepHallReserved ? 'checkbox' : 'square-outline'} size={22} color={keepHallReserved ? '#e38305' : '#555'} />
                                        <Text style={styles.checkLabel}>Keep physical hall reserved</Text>
                                    </TouchableOpacity>
                                </>) : (
                                    <TextInput style={[styles.textInput, { height: 90, textAlignVertical: 'top' }]} placeholder="Reason for cancellation..." placeholderTextColor="#555" value={cancellationReason} onChangeText={setCancellationReason} multiline />
                                )}
                                <View style={styles.modalBtns}>
                                    <TouchableOpacity style={styles.modalBtnSecondary} onPress={() => { setShowCancelModal(false); setCancellationReason(''); setZoomLink(''); setIsOnlineEntry(false); setIsOnlineMode(false); setKeepHallReserved(false); setActionLecture(null); }}>
                                        <Text style={styles.modalBtnSecondaryText}>Close</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.modalBtnPrimary, isOnlineMode && { backgroundColor: '#e38305' }, (!isOnlineMode && isOnlineEntry) && { backgroundColor: '#c0392b' }]}
                                        onPress={isOnlineMode ? handleSetOnlineLecture : (isOnlineEntry ? handleCancelOnlineLecture : handleCancelLecture)}
                                        disabled={isCancelling}
                                    >
                                        {isCancelling ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnPrimaryText}>{isOnlineMode ? 'Confirm' : isOnlineEntry ? 'Cancel Online' : 'Submit'}</Text>}
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </RNKeyboardAvoidingView>
                    </View>
                </Modal>

            </View>
        </GestureHandlerRootView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: THEME.background },

    // Header
    header: { paddingTop: Platform.OS === 'ios' ? 48 : 24, paddingBottom: 12, paddingHorizontal: 16 },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    headerTitle: { color: THEME.text, fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },
    headerActions: { flexDirection: 'row', gap: 8 },
    iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.2)' },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 10, paddingHorizontal: 12, height: 40, borderWidth: 1, borderColor: THEME.border },
    searchInput: { flex: 1, color: THEME.text, fontSize: 14 },

    // Loading
    loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    loadingText: { color: THEME.textMuted, marginTop: 10, fontSize: 13 },

    // Chips
    chipsBar: { backgroundColor: THEME.surface, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)', paddingVertical: 8 },
    chipsContent: { paddingHorizontal: 12, gap: 6, alignItems: 'center' },
    chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: THEME.primary, borderWidth: 1, borderColor: 'rgba(212,175,55,0.4)' },
    chipText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
    chipsPlaceholder: { color: THEME.textMuted, fontSize: 12, fontStyle: 'italic' },

    // Dropdown
    dropdown: { position: 'absolute', top: 115, left: 10, right: 10, zIndex: 999, backgroundColor: '#fff', borderRadius: 12, elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8 },
    dropdownHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
    dropdownTitle: { fontWeight: '700', color: THEME.primary, fontSize: 13 },
    dropdownDone: { color: THEME.primary, fontWeight: '700', fontSize: 13 },
    dropdownItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: '#f5f5f5' },
    dropdownCode: { fontWeight: '700', color: '#222', fontSize: 14 },
    dropdownName: { color: '#666', fontSize: 12, marginTop: 1 },
    dropdownEmpty: { padding: 20, textAlign: 'center', color: '#999', fontStyle: 'italic', fontSize: 13 },
    deptBadge: { backgroundColor: 'rgba(139,21,56,0.1)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    deptBadgeText: { fontSize: 9, fontWeight: '700', color: THEME.primary },

    // Grid
    grid: { flexDirection: 'row', backgroundColor: THEME.background },
    timeGutter: { width: TIME_GUTTER_WIDTH, backgroundColor: THEME.timeGutterBg, borderRightWidth: 1, borderRightColor: 'rgba(212,175,55,0.15)' },
    cornerCell: { height: DAY_HEADER_HEIGHT, borderBottomWidth: 1, borderBottomColor: 'rgba(212,175,55,0.15)' },
    timeCell: { height: HOUR_HEIGHT, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 4 },
    timeText: { fontSize: 9, color: THEME.textMuted, fontWeight: '600' },
    dayCol: { width: COLUMN_WIDTH, borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.05)' },
    dayHeader: { height: DAY_HEADER_HEIGHT, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.dayHeaderBg, borderBottomWidth: 1, borderBottomColor: 'rgba(212,175,55,0.15)', gap: 3 },
    dayHeaderToday: { backgroundColor: 'rgba(212,175,55,0.25)', borderBottomColor: THEME.secondary },
    dayHeaderText: { color: THEME.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
    dayHeaderTextToday: { color: THEME.secondary },
    todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: THEME.secondary },
    dayContent: { height: TIMETABLE_CONTENT_HEIGHT, position: 'relative' },
    hourRow: { height: HOUR_HEIGHT, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
    hourRowAlt: { backgroundColor: 'rgba(255,255,255,0.01)' },

    // Now indicator
    nowLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#ff6b6b', zIndex: 10 },
    nowDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#ff6b6b', marginTop: -3, marginLeft: -3.5 },

    // Lecture blocks — KEY FIX: use COLUMN_WIDTH - 4 and absolute positioning works because dayContent has height set
    lectureBlock: {
        position: 'absolute',
        left: 2,
        width: COLUMN_WIDTH - 4,
        borderRadius: 5,
        overflow: 'hidden',
        borderWidth: 1,
        zIndex: 5,
        elevation: 3,
    },
    statusStripe: { height: 2, width: '100%' },
    lectureContent: { padding: 4, flex: 1 },
    lectureCode: { color: '#fff', fontWeight: '800', fontSize: 9, letterSpacing: 0.3 },
    lectureName: { color: 'rgba(255,255,255,0.8)', fontSize: 7.5, marginTop: 1, lineHeight: 10 },
    hallRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
    lectureHall: { color: THEME.secondary, fontSize: 7, flex: 1 },
    lectureTime: { color: 'rgba(255,255,255,0.5)', fontSize: 7, marginTop: 2 },
    statusPill: { marginTop: 2, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3, borderWidth: 0.5, alignSelf: 'flex-start' },
    statusPillText: { fontSize: 6, fontWeight: '800', letterSpacing: 0.5 },

    // Zoom hint
    zoomHint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6 },
    zoomHintText: { color: THEME.textMuted, fontSize: 11 },

    // Legend
    legend: { margin: 12, padding: 14, backgroundColor: THEME.surface, borderRadius: 12, borderWidth: 1, borderColor: THEME.border },
    legendHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    legendTitle: { color: THEME.secondary, fontWeight: '700', fontSize: 14 },
    legendHint: { color: THEME.textMuted, fontSize: 10, fontStyle: 'italic' },
    legendItemContainer: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)', paddingBottom: 8 },
    legendItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
    legendMediumSelector: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, marginTop: 4, gap: 8 },
    legendMediumLabel: { fontSize: 10, color: THEME.textMuted, fontWeight: '700' },
    legendMedBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
    legendMedBtnActive: { backgroundColor: THEME.primary, borderColor: THEME.secondary },
    legendMedBtnText: { color: THEME.textMuted, fontSize: 9, fontWeight: '700' },
    legendMedBtnTextActive: { color: '#fff' },
    dropdownMediumSelector: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
    dropdownMediumLabel: { fontSize: 9, color: '#666', fontWeight: '700', marginRight: 2 },
    dropdownMedBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.05)', borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)' },
    dropdownMedBtnActive: { backgroundColor: THEME.primary, borderColor: THEME.primary },
    dropdownMedBtnText: { color: '#555', fontSize: 9, fontWeight: '700' },
    dropdownMedBtnTextActive: { color: '#fff' },
    legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: THEME.secondary, marginRight: 10 },
    legendCode: { color: THEME.secondary, fontWeight: '700', fontSize: 13 },
    legendName: { color: THEME.textMuted, fontSize: 11, marginTop: 1 },

    // Sheet (Lecturer Modal)
    sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#1e1e1e', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingBottom: 32, paddingTop: 10, borderTopWidth: 1, borderColor: THEME.border },
    sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.15)', alignSelf: 'center', marginBottom: 16 },
    sheetTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    sheetIconWrap: { width: 38, height: 38, borderRadius: 11, backgroundColor: 'rgba(212,175,55,0.1)', alignItems: 'center', justifyContent: 'center', marginRight: 10, borderWidth: 1, borderColor: THEME.border },
    sheetTitle: { color: '#fff', fontWeight: '700', fontSize: 16 },
    sheetSubtitle: { color: THEME.textMuted, fontSize: 11, marginTop: 1 },
    sheetClose: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center', justifyContent: 'center' },
    sheetDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.06)', marginBottom: 14 },
    sheetLoading: { alignItems: 'center', paddingVertical: 32, gap: 10 },
    sheetLoadingText: { color: THEME.textMuted, fontSize: 13 },
    sheetEmpty: { alignItems: 'center', paddingVertical: 32, gap: 8 },
    sheetEmptyTitle: { color: '#fff', fontWeight: '700', fontSize: 15 },
    sheetEmptyDesc: { color: THEME.textMuted, fontSize: 13, textAlign: 'center' },
    lecCard: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: THEME.border },
    lecTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    lecAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: THEME.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: THEME.secondary },
    lecInitials: { color: '#fff', fontWeight: '800', fontSize: 18 },
    lecName: { color: '#fff', fontWeight: '700', fontSize: 15 },
    lecType: { color: THEME.textMuted, fontSize: 11, marginBottom: 4 },
    lecBadges: { flexDirection: 'row', gap: 6 },
    lecBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(212,175,55,0.1)', borderWidth: 1, borderColor: THEME.border },
    lecBadgeGreen: { backgroundColor: 'rgba(46,213,115,0.1)', borderColor: 'rgba(46,213,115,0.3)' },
    lecBadgeText: { color: THEME.secondary, fontSize: 10, fontWeight: '600' },
    lecRows: { backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 8, paddingHorizontal: 8 },
    lecRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
    lecRowText: { color: '#ccc', fontSize: 12, flex: 1 },

    // Modals
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 18 },
    modalCard: { width: '100%', backgroundColor: '#1c1c1c', borderRadius: 18, padding: 22, borderWidth: 1, borderColor: THEME.border },
    modalTitle: { fontSize: 18, fontWeight: '700', color: THEME.secondary, marginBottom: 6, textAlign: 'center' },
    modalSub: { fontSize: 12, color: THEME.textMuted, marginBottom: 18, textAlign: 'center' },
    modalOpt: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.04)', padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', gap: 12 },
    modalOptIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(212,175,55,0.1)', alignItems: 'center', justifyContent: 'center' },
    modalOptTitle: { color: '#fff', fontSize: 14, fontWeight: '600' },
    modalOptDesc: { color: THEME.textMuted, fontSize: 11, marginTop: 2 },
    modalCancel: { paddingVertical: 14, alignItems: 'center' },
    modalCancelText: { color: THEME.textMuted, fontSize: 14, fontWeight: '600' },
    joinZoomBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(227,131,5,0.12)', borderRadius: 10, padding: 12, marginTop: 8, borderWidth: 1, borderColor: '#e38305' },
    joinZoomText: { color: '#ffcc80', fontWeight: '700', fontSize: 14 },
    actionBtn: { flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 12, borderWidth: 1.5, gap: 10 },
    actionBtnText: { fontSize: 14, fontWeight: '600' },
    textInput: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 10, padding: 12, color: '#ddd', backgroundColor: 'rgba(255,255,255,0.05)', marginBottom: 14, fontSize: 14 },
    checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
    checkLabel: { color: '#ccc', fontSize: 13 },
    modalBtns: { flexDirection: 'row', gap: 10 },
    modalBtnSecondary: { flex: 1, padding: 13, borderRadius: 10, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
    modalBtnSecondaryText: { color: THEME.textMuted, fontWeight: '600' },
    modalBtnPrimary: { flex: 1, padding: 13, borderRadius: 10, alignItems: 'center', backgroundColor: THEME.primary },
    modalBtnPrimaryText: { color: '#fff', fontWeight: '700' },
});

export default TimetableScreen;