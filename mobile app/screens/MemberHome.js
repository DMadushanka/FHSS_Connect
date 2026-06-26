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
  Platform,
  ActivityIndicator,
  Modal,
  ImageBackground,
  Alert,
  KeyboardAvoidingView,
  TextInput,
  Linking,
  Animated,
  Easing,
} from 'react-native';
import { db } from '../config/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { getSliderImages, hallService, reportingService, subscribeToNotificationsForUser, subscribeToNotificationsForRole, timetableService, courseService, bookingService, holidayService, createNotification } from '../services/firestoreService';
import { notificationService } from '../services/notificationService';
import { personalMarkerService } from '../services/personalMarkerService';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { authService } from '../services/authService';
import { Ionicons } from '@expo/vector-icons';
import { calculateNextLectureData, parseTimeToMinutes } from '../services/scheduleHelper';

import { THEME } from '../constants/Theme';
import CollaborateFAB from '../components/CollaborateFAB';
import { LinearGradient } from 'expo-linear-gradient';


const { width } = Dimensions.get('window');
const SLIDER_WIDTH = width * 0.94;
// logoImg removed

const mandalaImg = require('../assets/usj_mandala.png');
const appIcon = require('../assets/icon.png');

const MARQUEE_SPEED = 30; // ms per pixel

const MarqueeText = ({ text, style, isCancelled }) => {
  const [textWidth, setTextWidth] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const scrollAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isMounted = true;
    scrollAnim.setValue(0);
    
    if (textWidth > containerWidth - 2 && containerWidth > 0) {
      const duration = textWidth * MARQUEE_SPEED;
      
      const animate = () => {
        if (!isMounted) return;
        
        scrollAnim.setValue(0);
        Animated.sequence([
          Animated.delay(800),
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
        ]).start(() => {
          if (isMounted) animate();
        });
      };
      
      animate();
    }
    
    return () => {
      isMounted = false;
      scrollAnim.stopAnimation();
    };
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
          justifyContent: textWidth > containerWidth ? 'flex-start' : 'center',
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

// Module-level variable to track session greeting



// Refined Animated Mandala


export default function MemberHome() {
  const navigation = useNavigation();
  const [userName, setUserName] = useState('');
  const [userDegree, setUserDegree] = useState('');
  const [profileInitial, setProfileInitial] = useState('?');
  const [slider, setSlider] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const scrollRef = useRef(null);
  const [greeting, setGreeting] = useState('');

  const [personalUnread, setPersonalUnread] = useState(0);
  const [roleUnread, setRoleUnread] = useState(0);
  const unreadCount = personalUnread + roleUnread;
  
  useEffect(() => {
    notificationService.setBadgeCount(unreadCount);
  }, [unreadCount]);
  
  const [todayLectures, setTodayLectures] = useState([]);
  const [todayOnlyLectures, setTodayOnlyLectures] = useState([]);
  const [loadingLectures, setLoadingLectures] = useState(true);
  const [nextLecture, setNextLecture] = useState(null);
  const [timeLeft, setTimeLeft] = useState('');
  const [upcomingReschedules, setUpcomingReschedules] = useState([]);

  // Header Animations
  const scrollX = useRef(new Animated.Value(0)).current;
  const headerFade = useRef(new Animated.Value(0)).current;
  const headerSlide = useRef(new Animated.Value(20)).current;
  const logoRotate = useRef(new Animated.Value(0)).current;
  const logoRotateCounter = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current; // Pulse for mandalas
  const shimmerAnim = useRef(new Animated.Value(-1)).current; // Shimmer for header highlight
  const textShimmer = useRef(new Animated.Value(0.7)).current; // Shimmer for greeting text

  // Reporting State
  const [showReportModal, setShowReportModal] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [halls, setHalls] = useState([]);
  const [selectedHall, setSelectedHall] = useState('');
  const [reportCategory, setReportCategory] = useState('');
  const [reportDesc, setReportDesc] = useState('');
  const reportCategories = ['Fan', 'AC', 'Multimedia', 'Furniture', 'Other'];

  // Lecturer Registration State
  const [showLecturerRegModal, setShowLecturerRegModal] = useState(false);
  const [lecturerEmpId, setLecturerEmpId] = useState('');
  const [lecturerDept, setLecturerDept] = useState('');
  const [lecturerPhone, setLecturerPhone] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);
  const [lecturerPhoneError, setLecturerPhoneError] = useState('');
  const [showLecturerPromptModal, setShowLecturerPromptModal] = useState(false);

  const handleLecturerPhoneChange = (text) => {
    const formatted = text.replace(/[^0-9+]/g, '');
    setLecturerPhone(formatted);
    const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
    if (formatted && !phoneRegex.test(formatted.trim())) {
      setLecturerPhoneError('Please enter a valid Sri Lankan phone number');
    } else {
      setLecturerPhoneError('');
    }
  };

  // Header Greeting & Transitions
  const updateGreetingFunc = () => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting('Good Morning');
    else if (hour < 17) setGreeting('Good Afternoon');
    else setGreeting('Good Evening');

    Animated.parallel([
      Animated.timing(headerFade, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.timing(headerSlide, { toValue: 0, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: true })
    ]).start();

    // Loop Animations
    Animated.loop(
      Animated.timing(logoRotate, { toValue: 1, duration: 15000, easing: Easing.linear, useNativeDriver: true })
    ).start();
    Animated.loop(
      Animated.timing(logoRotateCounter, { toValue: 1, duration: 22000, easing: Easing.linear, useNativeDriver: true })
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])
    ).start();
    Animated.loop(
      Animated.timing(shimmerAnim, { toValue: 2, duration: 3500, easing: Easing.linear, useNativeDriver: true })
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(textShimmer, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(textShimmer, { toValue: 0.7, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])
    ).start();
  };


  // Verification State
  const [userRole, setUserRole] = useState('student');
  const [isVerified, setIsVerified] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(true);

  // If Verified Lecturer, we check this condition at render time, NOT via early return
  const showLecturerDashboard = userRole === 'lecturer' && isVerified && !checkingVerification;

  // 0. Countdown Logic
  useEffect(() => {
    const timer = setInterval(() => {
      calculateNextLecture();
    }, 60000); // 1 minute is enough for background updates

    calculateNextLecture();
    return () => clearInterval(timer);
  }, [todayLectures]);

  const calculateNextLecture = () => {
    const next = calculateNextLectureData(todayLectures);
    if (next) {
      setNextLecture(next);
      setTimeLeft(next.timeLeft);
    } else {
      setNextLecture(null);
    }
  };


  // 1. Setup - Animations and Tickers
  useEffect(() => {
    updateGreetingFunc();

    // Loop Animations
    Animated.loop(
      Animated.timing(logoRotate, { toValue: 1, duration: 15000, easing: Easing.linear, useNativeDriver: true })
    ).start();
    Animated.loop(
      Animated.timing(logoRotateCounter, { toValue: 1, duration: 22000, easing: Easing.linear, useNativeDriver: true })
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ])
    ).start();
  }, []);

  // 2. Slider Ticker - Independent interval
  useEffect(() => {
    if (slider.length <= 1) return;

    const ticker = setInterval(() => {
      setCurrentIndex(prev => {
        const next = (prev + 1) % slider.length;
        scrollRef.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, 5500);

    return () => clearInterval(ticker);
  }, [slider.length]);

  useFocusEffect(
    React.useCallback(() => {
      let mounted = true;
      let unsubPersonal = null;
      let unsubRole = null;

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

          // Check if admin/board for role notifications
          const isAdmin = await authService.isAdmin(uid);
          if (isAdmin) {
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
              const count = filtered.filter(p => !p.read).length;
              setRoleUnread(count);
            });
          }
        } catch (e) {
          console.warn('Error setting up notifications:', e);
        }
      };

      const loadUserData = async () => {
        try {
          const user = authService.getCurrentUser();
          if (user && mounted) {
            const name = user.displayName || user.email?.split('@')[0] || '';
            setUserName(name);
            setProfileInitial(name.charAt(0).toUpperCase());

            // Try loading from AsyncStorage cache first for instant load
            try {
              const cacheKey = `@MemberHomeCache:${user.uid}`;
              const cachedStr = await AsyncStorage.getItem(cacheKey);
              if (cachedStr) {
                const cachedData = JSON.parse(cachedStr);
                if (cachedData) {
                  setTodayLectures(cachedData.todayLectures || []);
                  setTodayOnlyLectures(cachedData.todayOnlyLectures || []);
                  setNextLecture(cachedData.nextLecture || null);
                  setTimeLeft(cachedData.timeLeft || '');
                  setUpcomingReschedules(cachedData.upcomingReschedules || []);
                  setLoadingLectures(false);
                }
              }
            } catch (cacheErr) {
              console.warn("Failed to load MemberHome cache:", cacheErr);
            }

            // Initialize notifications for the current user session
            setupNotifications(user.uid);

            try {
              const p = await authService.getUserProfile(user.uid);
              if (p && mounted) {
                if (p.name) {
                  setUserName(p.name);
                  setProfileInitial(p.name.charAt(0).toUpperCase());
                }
                if (p.degree) {
                  setUserDegree(p.degree);
                }

                setUserRole(p.role || 'student');
                setIsVerified(p.isVerified === true);
                setCheckingVerification(false);

                // Prompt for lecturing tasks if not a student or lecturer, and hasn't filled form or dismissed prompt
                if (p.role !== 'student' && p.role !== 'lecturer' && !p.isLecturerRegistered && !p.lecturerDetails && !p.lecturerPromptDismissed) {
                    setShowLecturerPromptModal(true);
                }

                // Check if lecturer needs to register
                if (p.role === 'lecturer' && !p.isVerified && !p.isLecturerRegistered) {
                  setShowLecturerRegModal(true);
                }

                await fetchTodayLectures(p.savedCourses || [], p);
              }
            } catch (e) {
              setCheckingVerification(false);
            }
          }
        } catch (err) { }
      };

      const fetchTodayLectures = async (savedCourseIds, profileData = null) => {
        if (!savedCourseIds || savedCourseIds.length === 0) {
          setTodayLectures([]);
          setLoadingLectures(false);
          return;
        }

        try {
          if (mounted) setLoadingLectures(true);
           const today = new Date();
           const todayDateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
           const [hallsData, allEntries, allCourses, allBookings] = await Promise.all([
             hallService.getAllHalls(),
             timetableService.getAllTimetableEntries(),
             courseService.getAllCourses(),
             bookingService.getFutureBookings(todayDateStr)
           ]);

           const savedCoursesInfo = allCourses.filter(c => savedCourseIds.includes(c.id));
           const savedCoursesMediums = (profileData && profileData.savedCoursesMediums) || {};
           const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
           const todayIdx = today.getDay();
           const todayDay = days[todayIdx];

           // 1. Regular Timetable Entries
           const filteredLectures = allEntries
             .filter(entry => {
               const matchedCourse = savedCoursesInfo.find(course =>
                 (entry.courseIds && Array.isArray(entry.courseIds) && entry.courseIds.includes(course.id)) ||
                 entry.courseId === course.id ||
                 (entry.courseName && course.name && entry.courseName.toLowerCase().replace(/\s+/g, '') === course.name.toLowerCase().replace(/\s+/g, '')) ||
                 (entry.courseName && course.code && entry.courseName.toLowerCase().replace(/\s+/g, '').includes(course.code.toLowerCase().replace(/\s+/g, ''))) ||
                 (entry.courseCode && entry.courseCode.toLowerCase().replace(/\s+/g, '').includes(course.code.toLowerCase().replace(/\s+/g, ''))) ||
                 entry.courseCode?.toLowerCase() === course.code?.toLowerCase()
               );

               if (!matchedCourse) return false;

               // Filter by medium
               const userSelectedMedium = savedCoursesMediums[matchedCourse.id];
               const entryMedium = entry.medium || 'EML';
               if (userSelectedMedium) {
                 const mediums = Array.isArray(userSelectedMedium)
                     ? userSelectedMedium
                     : (typeof userSelectedMedium === 'string' ? userSelectedMedium.split(',').map(m => m.trim()) : [userSelectedMedium]);
                 if (!mediums.some(m => m.toUpperCase() === entryMedium.toUpperCase())) {
                   return false;
                 }
               }
               return true;
             })
             .map(entry => {
               const hall = hallsData.find(h => h.id === entry.hallId);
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

                const resolvedCode = matchedCourses.length > 0 ? matchedCourses.map(c => c.code).join(', ') : (entry.courseCode || '');
                const resolvedName = entry.courseName || (matchedCourses.length > 0 ? matchedCourses.map(c => c.name).join(' / ') : 'Unknown Course');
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

           // 2. Rescheduled Bookings (using flexible matching matching TimetableScreen.js)
            const reschedules = (allBookings || [])
              .filter(b => {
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
              })
              .map(b => {
                const parts = b.timeSlot ? b.timeSlot.split('-') : [];
                const start = parts[0]?.trim() || '00:00';
                const end = parts[1]?.trim() || '00:00';
                
                let dayOfWeek = 'Monday';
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
                if (dateStr) {
                  const dateParts = dateStr.split('-');
                  if (dateParts.length === 3) {
                    const yr = Number(dateParts[0]);
                    const mo = Number(dateParts[1]);
                    const dy = Number(dateParts[2]);
                    const dateObj = new Date(yr, mo - 1, dy);
                    dayOfWeek = days[dateObj.getDay()];
                  }
                }

                const mediumSuffix = ` (${b.medium || 'EML'})`;

                return {
                  ...b,
                  date: dateStr,
                  isReschedule: true,
                  startTime: start,
                  endTime: end,
                  dayOfWeek: dayOfWeek,
                  isSpecificDate: true,
                  courseCode: (b.courseCode || '') + mediumSuffix
                };
              });

           const combinedForCountdown = [...filteredLectures, ...reschedules];
           const todayRegular = filteredLectures.filter(l => {
             if (l.isReschedule && l.date !== todayDateStr) return false;
             return l.dayOfWeek === todayDay;
           });
           const todayReschedules = reschedules.filter(r => r.date === todayDateStr);
          
          // Filter out completed/passed lectures so they dynamically disappear from dashboard list
          const now = new Date();
          const currentMinutes = now.getHours() * 60 + now.getMinutes();
          
          const todayOnly = [...todayRegular, ...todayReschedules]
            .filter(l => {
              const endMins = parseTimeToMinutes(l.endTime);
              return endMins > currentMinutes;
            });
          todayOnly.sort((a, b) => a.startTime.localeCompare(b.startTime));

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

          if (mounted) {
            setTodayLectures(combinedForCountdown);
            setTodayOnlyLectures(todayOnly);
            setUpcomingReschedules(futureReschedules);

            const user = authService.getCurrentUser();
            if (user) {
              // Save to AsyncStorage cache
              try {
                const cacheKey = `@MemberHomeCache:${user.uid}`;
                const next = calculateNextLectureData(combinedForCountdown);
                const cachePayload = {
                  todayLectures: combinedForCountdown,
                  todayOnlyLectures: todayOnly,
                  nextLecture: next,
                  timeLeft: next ? next.timeLeft : '',
                  upcomingReschedules: futureReschedules
                };
                AsyncStorage.setItem(cacheKey, JSON.stringify(cachePayload)).catch(err => console.warn(err));
              } catch (cacheErr) {
                console.warn("Failed to save MemberHome cache:", cacheErr);
              }

              await notificationService.registerForPushNotificationsAsync(user.uid);
            }

            try {
              await notificationService.syncRemindersForUser(user.uid);
            } catch (syncErr) {
              console.warn('Silent failure during reminder sync:', syncErr);
            }
          }
        } catch (err) {
          console.error('Error fetching today lectures:', err);
        } finally {
          if (mounted) setLoadingLectures(false);
        }
      };

      const loadSlider = async () => {
        try {
          const imgs = await getSliderImages();
          if (mounted) setSlider(imgs || []);
        } catch (e) { }
      };

      // Execute all fresh data loading
      loadUserData();
      loadSlider();
      updateGreetingFunc();

      return () => {
        mounted = false;
        if (unsubPersonal) unsubPersonal();
        if (unsubRole) unsubRole();
      };
    }, [])
  );

  const handleOpenReport = async () => {
    setShowReportModal(true);
    try {
      const h = await hallService.getAllHalls();
      setHalls(h || []);
    } catch (e) {
      console.warn('Failed to load halls for reporting', e);
    }
  };

  const submitReport = async () => {
    if (!selectedHall || !reportCategory || !reportDesc) {
      Alert.alert('Missing Info', 'Please select a hall, category and describe the problem.');
      return;
    }

    setReporting(true);
    try {
      const user = authService.getCurrentUser();
      const hall = halls.find(h => h.id === selectedHall);

      await reportingService.createReport({
        hallId: selectedHall,
        hallName: hall ? hall.name : 'Unknown Hall',
        category: reportCategory,
        description: reportDesc,
        userId: user ? user.uid : 'anon',
        userEmail: user ? user.email : 'anonymous'
      });

      Alert.alert('Success', 'Problem reported successfully. Maintenance will look into it.');
      setShowReportModal(false);
      setReportDesc('');
      setReportCategory('');
      setSelectedHall('');
    } catch (e) {
      Alert.alert('Error', 'Failed to submit report. Please try again.');
    } finally {
      setReporting(false);
    }
  };

  const submitLecturerRegistration = async () => {
    if (!lecturerEmpId || !lecturerDept || !lecturerPhone) {
      Alert.alert('Missing Info', 'Please fill all fields.');
      return;
    }

    const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
    if (!phoneRegex.test(lecturerPhone.trim())) {
      Alert.alert('Invalid Phone', 'Please enter a valid Sri Lankan phone number (e.g., 0771234567).');
      return;
    }

    setSubmittingReg(true);
    try {
      const user = authService.getCurrentUser();
      if (!user) return;

      await updateDoc(doc(db, 'users', user.uid), {
        isLecturerRegistered: true,
        lecturerDetails: {
          empId: lecturerEmpId,
          department: lecturerDept,
          phone: lecturerPhone,
          registeredAt: new Date().toISOString()
        },
        updatedAt: serverTimestamp()
      });

      // Send notification to admins
      try {
        await createNotification({
          recipientId: null,
          forRole: 'admin',
          title: 'Lecturer Registration Request 🎓',
          body: `${userName} has requested access to the Lecturer Console.`,
          createdBy: user.uid
        });
      } catch (notifyErr) {
        console.warn('Failed to send admin notification for lecturer registration:', notifyErr);
      }

      Alert.alert('Success', 'Registration submitted. Admin will verify your account.');
      setShowLecturerRegModal(false);
    } catch (e) {
      console.error('Error submitting registration:', e);
      Alert.alert('Error', 'Failed to submit registration. Please try again.');
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleSlidePress = (item) => {
    if (item.linkType === 'detail') {
      navigation.navigate('SliderDetail', { slideId: item.id });
    } else if (item.linkType === 'external' && item.targetUrl) {
      Linking.openURL(item.targetUrl);
    }
  };

  const ServiceBtn = ({ icon, title, target, color, onPress }) => (
    <TouchableOpacity
      style={styles.serviceItem}
      onPress={onPress ? onPress : () => navigation.navigate(target)}
      activeOpacity={0.7}
    >
      <LinearGradient
        colors={[color, color + 'CC']}
        style={styles.serviceIconWrap}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <Ionicons name={icon} size={28} color="#FFF" />
      </LinearGradient>
      <Text style={styles.serviceTitle}>{title}</Text>
    </TouchableOpacity>
  );

  const ServiceCard = ({ icon, title, target, color, onPress }) => (
    <TouchableOpacity
      style={styles.quickAccessCard}
      onPress={onPress ? onPress : () => navigation.navigate(target)}
      activeOpacity={0.85}
    >
      <View style={[styles.quickAccessIconWrap, { backgroundColor: color + '12' }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={styles.quickAccessTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
    </TouchableOpacity>
  );



  if (showLecturerDashboard) {
    const LecturerDashboardScreen = require('./LecturerDashboardScreen').default;
    return <LecturerDashboardScreen />;
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={THEME.maroon} translucent={false} />



      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>

        {/* Header Section */}
        <LinearGradient
          colors={[THEME.maroon, THEME.maroonDeep]}
          style={styles.headerSection}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
        >
          {/* Top Bar */}
          <View style={styles.topBar}>
            <View style={styles.headerLogoContainer}>
              <Image source={appIcon} style={styles.headerLogo} resizeMode="contain" />
            </View>
            <View style={styles.topRightActions}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Notifications')}>
                <Ionicons name="notifications-outline" size={24} color="#FFF" />
                {unreadCount > 0 && (
                  <View style={styles.notifBadge}>
                    <Text style={styles.notifBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.profileBtn} onPress={() => navigation.navigate('Profile')}>
                <Text style={styles.profileInitialText}>{profileInitial}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* User Info */}
          <View style={styles.userInfoRow}>
            <View style={styles.userInfoSection}>
              <Text style={styles.greetingText}>{greeting},</Text>
              <Text style={styles.userNameText}>{userName || ''}</Text>
              <Text style={styles.deptText}>{userDegree}</Text>
            </View>

            {nextLecture && (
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
                    <Animated.View style={[
                      styles.pulseDot,
                      { transform: [{ scale: pulseAnim }] },
                      nextLecture.isCancelled ? { backgroundColor: '#ff4d4d' } :
                        (nextLecture.isOnline && !nextLecture.isCancelled) ? { backgroundColor: '#e38305' } :
                          nextLecture.isReschedule ? { backgroundColor: '#2ecc71' } : { backgroundColor: THEME.gold }
                    ]}>
                      {nextLecture.isCancelled && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#ff4d4d', borderRadius: 4, opacity: 0.5 }]} />}
                    </Animated.View>
                    <Text style={[
                      styles.timeLeftText,
                      nextLecture.isReschedule && !nextLecture.isOnline && !nextLecture.isCancelled && { color: '#7dffb3' },
                      nextLecture.isOnline && !nextLecture.isCancelled && { color: '#e38305' },
                      nextLecture.isCancelled && { color: '#ff4d4d', fontSize: 13 }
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
            )}
          </View>
        </LinearGradient>

        {/* Hero Slider Section */}
        <View style={styles.heroSection}>
          <Animated.ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { x: scrollX } } }],
              { useNativeDriver: false }
            )}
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
                  outputRange: [0.96, 1, 0.96],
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
                          colors={['transparent', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.85)']}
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
              <View style={[styles.heroCard, { marginLeft: 20, backgroundColor: '#1E293B', justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator color={THEME.gold} size="large" />
              </View>
            )}
          </Animated.ScrollView>

          {/* Professional Pagination Dots */}
          <View style={styles.paginationContainer}>
            {slider.map((_, i) => {
              const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
              const dotWidth = scrollX.interpolate({
                inputRange,
                outputRange: [8, 20, 8],
                extrapolate: 'clamp',
              });
              const opacity = scrollX.interpolate({
                inputRange,
                outputRange: [0.4, 1, 0.4],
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
        </View>

        {/* Pending Verification Banner */}
        {userRole === 'lecturer' && !isVerified && !checkingVerification && (
          <View style={styles.verificationBanner}>
            <View style={styles.verificationBannerHeader}>
              <Ionicons name="warning" size={20} color="#B45309" style={{ marginRight: 8 }} />
              <Text style={styles.verificationBannerTitle}>Verification Pending</Text>
            </View>
            <Text style={styles.verificationBannerText}>
              Your lecturer account is pending admin approval. You can currently browse as a guest/student.
              The Lecturer Console will automatically unlock once verified.
            </Text>
          </View>
        )}

        {/* Quick Access Grid */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionHeaderTitle}>Quick Access</Text>
          <View style={styles.quickAccessGrid}>
            <ServiceCard icon="calendar" title="Timetable" target="Timetable" color={THEME.maroon} />
            <ServiceCard icon="location" title="Venues" target="HallList" color="#FFB703" />

            {/* Show Attendance ONLY for Students. Lecturers access it via dedicated Dashboard */}
            {userRole !== 'lecturer' && (
              <ServiceCard
                icon="qr-code-outline"
                title="Attendance"
                color="#2196F3"
                subTitle="Mark Attendance"
                onPress={() => navigation.navigate('StudentAttendance')}
              />
            )}
            <ServiceCard
              icon="pulse-outline"
              title="Live Venues"
              target="VenueAvailability"
              color="#4CAF50"
              subTitle="Free Halls"
            />

            <ServiceCard
              icon="briefcase-outline"
              title="Equipments"
              color="#9B59B6"
              subTitle="Under dev"
              onPress={() => Alert.alert('Coming Soon', 'Equipment booking system is under development.')}
            />

            <ServiceCard
              icon="images-outline"
              title="Slider"
              target="ManageSlider"
              color="#E91E63"
              subTitle="Add Content"
            />
            <ServiceCard
              icon="bus-outline"
              title="Bus Booking"
              color="#E67E22"
              subTitle="Transport"
              onPress={() => Alert.alert('Coming Soon', 'University bus booking system is under development and will be available in a future update.')}
            />
            <ServiceCard
              icon="people-outline"
              title="Participation"
              target="EventParticipation"
              color="#8B5CF6"
            />
          </View>
        </View>

        {/* Today's Lectures */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionRowHeader}>
            <Text style={styles.sectionHeaderTitle}>Today's Lectures</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Timetable')}>
              <Text style={styles.viewAllBtn}>View All</Text>
            </TouchableOpacity>
          </View>

          {loadingLectures ? (
            <ActivityIndicator color={THEME.maroon} style={{ marginVertical: 20 }} />
          ) : todayOnlyLectures.length > 0 ? (
            todayOnlyLectures.map((lecture, idx) => {
              const today = new Date().toISOString().split('T')[0];
              const isReschedule = lecture.isReschedule;
              const isCancelledToday = lecture.cancelledDates ? lecture.cancelledDates.some(c => c.date === today) : (lecture.status === 'cancelled');
              const onlineInfo = lecture.onlineDates && lecture.onlineDates.find(o => o.date === today);
              const isOnlineToday = lecture.isOnline || !!onlineInfo;

              let cardLeftStripeColor = THEME.maroon;
              let statusBadgeBg = THEME.maroon + '12';
              let statusBadgeTextColor = THEME.maroon;
              let statusLabel = 'Lecture';

              if (isCancelledToday) {
                cardLeftStripeColor = '#EF4444';
                statusBadgeBg = 'rgba(239, 68, 68, 0.1)';
                statusBadgeTextColor = '#EF4444';
                statusLabel = 'Cancelled';
              } else if (isOnlineToday) {
                cardLeftStripeColor = '#F59E0B';
                statusBadgeBg = 'rgba(255, 183, 3, 0.15)';
                statusBadgeTextColor = '#D97706';
                statusLabel = 'Online';
              } else if (isReschedule) {
                cardLeftStripeColor = '#10B981';
                statusBadgeBg = 'rgba(16, 185, 129, 0.1)';
                statusBadgeTextColor = '#059669';
                statusLabel = 'Rescheduled';
              }

              return (
                <TouchableOpacity
                  key={idx}
                  style={[styles.classCard, { marginBottom: 12 }]}
                  onPress={() => {
                    if (isCancelledToday) {
                      const cancelInfo = lecture.cancelledDates.find(c => c.date === today);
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
                  <View style={[styles.classLeftStripe, { backgroundColor: cardLeftStripeColor }]} />
                  <View style={styles.classCardContent}>
                    <View style={styles.classMainInfo}>
                      <Text style={[
                        styles.className,
                        isCancelledToday && { textDecorationLine: 'line-through', color: '#94A3B8' },
                        isReschedule && !isOnlineToday && !isCancelledToday && { color: '#059669' },
                        isOnlineToday && !isCancelledToday && { color: '#D97706' }
                      ]}>
                        {lecture.courseCode || lecture.courseName}
                      </Text>
                      <View style={styles.classMetaRow}>
                        <Ionicons name="time-outline" size={13} color="#64748B" />
                        <Text style={styles.classDetails}>
                          {lecture.startTime} - {lecture.endTime}
                        </Text>
                        <Text style={styles.classDetailsDivider}>|</Text>
                        <Ionicons name={isOnlineToday ? "videocam-outline" : "location-outline"} size={13} color="#64748B" />
                        <Text style={[styles.classDetails, isOnlineToday && { color: '#D97706', fontWeight: '700' }]}>
                          {isOnlineToday ? 'ONLINE' : lecture.hallName}
                        </Text>
                      </View>
                      {isCancelledToday && (
                        <Text style={styles.cancelReasonText}>
                          Reason: {lecture.cancelledDates?.find(c => c.date === today)?.reason || 'Cancelled today'}
                        </Text>
                      )}
                    </View>
                    <View style={[styles.classBadge, { backgroundColor: statusBadgeBg }]}>
                      <Text style={[styles.classBadgeText, { color: statusBadgeTextColor }]}>
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={styles.noLecturesCard}>
              <Ionicons name="calendar-clear-outline" size={32} color="#94A3B8" />
              <Text style={styles.noLecturesText}>No lectures scheduled for today</Text>
            </View>
          )}
        </View>

        {/* Upcoming Rescheduled Lectures */}
        {upcomingReschedules.length > 0 && (
          <View style={[styles.sectionContainer, { marginTop: 10 }]}>
            <View style={styles.sectionRowHeader}>
              <Text style={styles.sectionHeaderTitle}>Rescheduled Lectures</Text>
            </View>
            
            {upcomingReschedules.map((lecture, idx) => {
              const dateObj = new Date(lecture.date);
              const formattedDate = dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
              
              return (
                <View 
                  key={idx} 
                  style={[styles.classCard, { marginBottom: 12 }]}
                >
                  <View style={[styles.classLeftStripe, { backgroundColor: '#10B981' }]} />
                  <View style={styles.classCardContent}>
                    <View style={styles.classMainInfo}>
                      <Text style={[styles.className, { color: '#059669' }]}>
                        {lecture.courseCode || lecture.courseName}
                      </Text>
                      <View style={styles.classMetaRow}>
                        <Ionicons name="calendar-outline" size={13} color="#64748B" />
                        <Text style={styles.classDetails}>{formattedDate}</Text>
                        <Text style={styles.classDetailsDivider}>|</Text>
                        <Ionicons name="time-outline" size={13} color="#64748B" />
                        <Text style={styles.classDetails}>{lecture.startTime} - {lecture.endTime}</Text>
                      </View>
                      <View style={styles.classMetaRow}>
                        <Ionicons name="location-outline" size={13} color="#64748B" />
                        <Text style={[styles.classDetails, { fontWeight: '700' }]}>{lecture.hallName}</Text>
                      </View>
                    </View>
                    <View style={[styles.classBadge, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
                      <Text style={[styles.classBadgeText, { color: '#059669' }]}>Rescheduled</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Report Problem (Hidden button or bottom link as per UI) */}
        <TouchableOpacity style={styles.reportGhostBtn} onPress={handleOpenReport}>
          <Ionicons name="construct-outline" size={16} color="#475569" />
          <Text style={styles.reportGhostText}>Report Facility Issue</Text>
        </TouchableOpacity>

      </ScrollView>

      {/* Preservation of Report Modal */}
      {/* Report Problem Modal */}
      <Modal
        visible={showReportModal}
        transparent={true}
        animationType="slide"
        statusBarTranslucent
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowReportModal(false)}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '100%', alignItems: 'center' }}
          >
            <View style={styles.reportModalContainer}>
              <View style={styles.reportModalHeader}>
                <Text style={styles.reportModalTitle}>Report a Problem</Text>
                <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setShowReportModal(false)}>
                  <Ionicons name="close" size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ width: '100%' }}
                contentContainerStyle={{ paddingBottom: 20 }}
              >
                <Text style={styles.inputLabel}>Select Hall</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                  {halls.map(h => (
                    <TouchableOpacity
                      key={h.id}
                      style={[styles.chip, selectedHall === h.id && styles.chipActive]}
                      onPress={() => setSelectedHall(h.id)}
                    >
                      <Text style={[styles.chipText, selectedHall === h.id && styles.chipTextActive]}>{h.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.inputLabel}>Issue Category</Text>
                <View style={styles.categoryGrid}>
                  {reportCategories.map(cat => (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.catBtn, reportCategory === cat && styles.catBtnActive]}
                      onPress={() => setReportCategory(cat)}
                    >
                      <Text style={[styles.catBtnText, reportCategory === cat && styles.catBtnTextActive]}>{cat}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.inputLabel}>Description</Text>
                <TextInput
                  style={styles.textArea}
                  placeholder="Describe the problem (e.g. Fan making noise, AC not cooling)"
                  multiline
                  numberOfLines={4}
                  value={reportDesc}
                  onChangeText={setReportDesc}
                  textAlignVertical="top"
                />

                <TouchableOpacity
                  style={[styles.submitBtn, reporting && { opacity: 0.7 }]}
                  onPress={submitReport}
                  disabled={reporting}
                >
                  {reporting ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>Submit Report</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Lecturer Prompt Modal */}
      <Modal
        visible={showLecturerPromptModal}
        transparent={true}
        animationType="fade"
        statusBarTranslucent
      >
        <View style={styles.modalOverlayCenter}>
          <View style={styles.promptModalContainer}>
            <Text style={[styles.reportModalTitle, { textAlign: 'center', marginBottom: 10 }]}>Lecturing Tasks</Text>
            <Text style={styles.modalSubText}>Are you also performing lecturing tasks in this system?</Text>
            
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 24, gap: 12 }}>
              <TouchableOpacity
                style={[styles.submitBtn, { flex: 1, backgroundColor: THEME.maroon, marginTop: 0 }]}
                onPress={() => {
                  setShowLecturerPromptModal(false);
                  setShowLecturerRegModal(true);
                }}
              >
                <Text style={styles.submitBtnText}>Yes</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.submitBtn, { flex: 1, backgroundColor: '#64748B', marginTop: 0 }]}
                onPress={async () => {
                  setShowLecturerPromptModal(false);
                  // Save dismiss state to Firestore
                  const user = authService.getCurrentUser();
                  if (user) {
                    await updateDoc(doc(db, 'users', user.uid), {
                      lecturerPromptDismissed: true,
                      updatedAt: serverTimestamp()
                    });
                  }
                }}
              >
                <Text style={styles.submitBtnText}>No</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Lecturer Registration Modal */}
      <Modal
        visible={showLecturerRegModal}
        transparent={true}
        animationType="slide"
        statusBarTranslucent
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '100%', alignItems: 'center' }}
          >
            <View style={styles.reportModalContainer}>
              <View style={styles.reportModalHeader}>
                <Text style={styles.reportModalTitle}>Lecturer Registration</Text>
                <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setShowLecturerRegModal(false)}>
                  <Ionicons name="close" size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ width: '100%' }}
                contentContainerStyle={{ paddingBottom: 20 }}
              >
                <Text style={styles.modalSubText}>Please fill this form to request access to the Lecturer Console.</Text>

                <Text style={styles.inputLabel}>Full Name</Text>
                <TextInput
                  style={[styles.textArea, { height: 50, minHeight: 50 }]}
                  value={userName}
                  editable={false}
                  placeholder="Your Name"
                />

                <Text style={styles.inputLabel}>Employee / Lecturer ID</Text>
                <TextInput
                  style={[styles.textArea, { height: 50, minHeight: 50 }]}
                  placeholder="Enter your Employee ID"
                  value={lecturerEmpId}
                  onChangeText={setLecturerEmpId}
                />

                <Text style={styles.inputLabel}>Department</Text>
                <TextInput
                  style={[styles.textArea, { height: 50, minHeight: 50 }]}
                  placeholder="Enter your Department"
                  value={lecturerDept}
                  onChangeText={setLecturerDept}
                />

                <Text style={styles.inputLabel}>Contact Number</Text>
                <TextInput
                  style={[styles.textArea, { height: 50, minHeight: 50 }, lecturerPhoneError ? { borderColor: '#EF4444' } : null]}
                  placeholder="Enter your Phone Number"
                  value={lecturerPhone}
                  onChangeText={handleLecturerPhoneChange}
                  keyboardType="phone-pad"
                />
                {lecturerPhoneError ? <Text style={{ color: '#EF4444', fontSize: 11, marginTop: 4 }}>{lecturerPhoneError}</Text> : null}

                <TouchableOpacity
                  style={[styles.submitBtn, submittingReg && { opacity: 0.7 }, { marginTop: 20 }]}
                  onPress={submitLecturerRegistration}
                  disabled={submittingReg}
                >
                  {submittingReg ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>Submit Registration</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
      <CollaborateFAB />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.background },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)', // Slate 900 translucent
    justifyContent: 'flex-end',
  },
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    borderRadius: 30,
    padding: 35,
    alignItems: 'center',
  },
  reportModalContainer: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: '#FFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    overflow: 'hidden',
  },
  promptModalContainer: {
    width: '100%',
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    elevation: 20,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  modalGreeting: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 18,
    fontWeight: '500',
  },
  modalName: {
    color: '#FFF',
    fontSize: 28,
    fontWeight: '900',
    marginTop: 5,
  },
  modalSubText: {
    color: '#475569',
    fontSize: 14,
    marginTop: 8,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 20,
  },
  modalBtn: {
    backgroundColor: THEME.gold,
    paddingHorizontal: 35,
    paddingVertical: 12,
    borderRadius: 15,
    marginTop: 25,
  },
  modalBtnText: {
    color: THEME.maroonDeep,
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Header 
  headerSection: {
    paddingTop: Platform.OS === 'ios' ? 25 : 15,
    paddingBottom: 22,
    borderBottomLeftRadius: 35,
    borderBottomRightRadius: 35,
    paddingHorizontal: 22,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerLogoContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerLogo: {
    width: '140%',
    height: '140%',
  },
  menuBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  profileBtn: {
    width: 44,
    height: 44,
    borderRadius: 22, // Perfectly circular
    backgroundColor: THEME.gold,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    overflow: 'hidden',
  },
  profileInitialText: {
    color: THEME.maroonDeep,
    fontSize: 20,
    fontWeight: '900',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: THEME.gold,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: THEME.maroon,
  },
  notifBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#000',
  },

  // User info
  userInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  userInfoSection: {
    flex: 1,
    marginRight: 15,
  },
  nextLectureBadge: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 110,
    maxWidth: 160,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: THEME.gold,
  },
  timeLeftText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '900',
  },
  nextCourseText: {
    color: THEME.gold,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 1,
  },
  nextLabelText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  greetingText: {
    color: THEME.gold,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 1,
  },
  userNameText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  deptText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 0,
  },

  // Hero Section
  heroSection: {
    marginTop: -8,
    paddingBottom: 8,
  },
  heroCard: {
    width: width * 0.92,
    height: 180,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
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
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.5)',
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
    height: 12,
    backgroundColor: THEME.gold,
    marginRight: 6,
    borderRadius: 1.5,
  },
  heroSubTitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  paginationContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  paginationDot: {
    height: 5,
    borderRadius: 2.5,
    backgroundColor: THEME.gold,
  },

  // Section Generic
  sectionContainer: {
    paddingHorizontal: 22,
    marginTop: 18,
  },
  sectionRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A', // Slate 900
    marginBottom: 12,
  },
  viewAllBtn: {
    color: THEME.maroon,
    fontSize: 13,
    fontWeight: '700',
  },

  // Verification Banner
  verificationBanner: {
    marginHorizontal: 22,
    marginTop: 15,
    padding: 16,
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  verificationBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  verificationBannerTitle: {
    fontWeight: '700',
    color: '#B45309',
    fontSize: 14,
  },
  verificationBannerText: {
    color: '#B45309',
    fontSize: 11,
    lineHeight: 16,
    opacity: 0.9,
  },

  // Quick Access
  quickAccessGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  quickAccessCard: {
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
  },
  quickAccessIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickAccessTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155', // Slate 700
    marginTop: 6,
    textAlign: 'center',
  },

  // Class Card
  classCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.03)',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  classLeftStripe: {
    width: 6,
  },
  classCardContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  classMainInfo: {
    flex: 1,
    marginRight: 10,
  },
  className: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  classMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 4,
  },
  classDetailsDivider: {
    color: '#CBD5E1',
    marginHorizontal: 4,
    fontSize: 11,
  },
  classDetails: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  cancelReasonText: {
    color: '#EF4444',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
  },
  classBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  classBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  noLecturesCard: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    backgroundColor: '#FFF',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    marginTop: 4,
  },
  noLecturesText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
  },

  // Ghost btn
  reportGhostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 35,
    marginBottom: 40,
    gap: 8,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#FFF',
  },
  reportGhostText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
  },

  // Report Modal / General Modals
  reportModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 20,
  },
  reportModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 10,
    marginTop: 16,
  },
  chipScroll: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
  },
  chipText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#FFF',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 4,
  },
  catBtn: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  catBtnActive: {
    backgroundColor: THEME.maroon + '12',
    borderColor: THEME.maroon,
  },
  catBtnText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  catBtnTextActive: {
    color: THEME.maroon,
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 15,
    fontSize: 14,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    minHeight: 100,
    marginTop: 4,
  },
  submitBtn: {
    backgroundColor: THEME.maroon,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

