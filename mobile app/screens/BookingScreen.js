import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  TextInput,
  Animated,
  Easing,
  Dimensions,
  Platform,
  StatusBar as RNStatusBar,
  Keyboard,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  Modal
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Calendar } from 'react-native-calendars';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  bookingService,
  hallService,
  holidayService,
  timetableService,
  courseService,
  settingsService,
  miscService,
  broadcastNotification
} from '../services/firestoreService';
import { authService } from '../services/authService';
import { THEME } from '../constants/Theme';

const { width, height } = Dimensions.get('window');

const MARQUEE_SPEED = 30; // ms per pixel

const MarqueeText = ({ text, style, color }) => {
  const [textWidth, setTextWidth] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const scrollAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    scrollAnim.setValue(0);
    if (textWidth > containerWidth && containerWidth > 0) {
      const duration = textWidth * MARQUEE_SPEED;
      const animate = () => {
        Animated.sequence([
          Animated.delay(1000),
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
        ]).start(() => animate());
      };
      animate();
    }
    return () => scrollAnim.stopAnimation();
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
            { color: color || THEME.maroon },
            { transform: [{ translateX: scrollAnim }] }
          ]}
        >
          {text}
        </Animated.Text>
      </ScrollView>
    </View>
  );
};

const TIME_SLOTS = [
  '08:00-10:00', '10:00-12:00', '12:00-14:00',
  '14:00-16:00', '16:00-18:00', '18:00-20:00', '20:00-22:00'
];

// Constants for Visual Timeline
const START_HOUR = 8;
const END_HOUR = 22;
const HOUR_HEIGHT = 60;
const DAY_START_MINUTES = START_HOUR * 60;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const HALL_TYPES = [
  { key: 'lecture', label: 'Lecture Hall', icon: 'school-outline' },
  { key: 'auditorium', label: 'Auditorium', icon: 'megaphone-outline' },
  { key: 'exam', label: 'Exam Hall', icon: 'create-outline' },
  { key: 'lab', label: 'Lab', icon: 'flask-outline' },
];

export default function BookingScreen({ navigation, route }) {
  const [currentStep, setCurrentStep] = useState(0); // 0: Date, 1: Hall, 2: Slot, 3: Form, 4: Success
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Selection State
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [selectedHall, setSelectedHall] = useState(null);

  // Form State
  const [purpose, setPurpose] = useState('');
  const [organization, setOrganization] = useState('');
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

  // Data State
  const [allBookings, setAllBookings] = useState([]);
  const [dbHolidays, setDbHolidays] = useState({});
  const [availableHalls, setAvailableHalls] = useState([]);
  const [allHalls, setAllHalls] = useState([]);
  const [hallBookings, setHallBookings] = useState([]);
  const [hallLectures, setHallLectures] = useState([]);
  const [selectionStart, setSelectionStart] = useState(null); // Minutes from 00:00
  const [selectionEnd, setSelectionEnd] = useState(null); // Minutes from 00:00
  const [visibleMonth, setVisibleMonth] = useState(new Date().getMonth() + 1);
  const [visibleYear, setVisibleYear] = useState(new Date().getFullYear());
  const [allTimetable, setAllTimetable] = useState([]);
  const [allCourses, setAllCourses] = useState([]);
  const [filteredCourses, setFilteredCourses] = useState([]);
  const [hasFetchedCourses, setHasFetchedCourses] = useState(false); // Track if we attempted fetch
  const [searchCourseQuery, setSearchCourseQuery] = useState('');
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [purposeType, setPurposeType] = useState(null); // 'lecture' or 'other'
  const [typeFilter, setTypeFilter] = useState('all');
  const [departments, setDepartments] = useState([]);
  const [deptFilter, setDeptFilter] = useState('all');
  const [hallSearchQuery, setHallSearchQuery] = useState('');
  const [showHallSearch, setShowHallSearch] = useState(false);
  const [assignedCourseIds, setAssignedCourseIds] = useState([]);
  
  // Online/Physical Session Selection
  const [isOnline, setIsOnline] = useState(false);
  const [zoomLink, setZoomLink] = useState('');
  const [keepHall, setKeepHall] = useState(false);
  
  // Pricing State
  const [pricingSettings, setPricingSettings] = useState(null);
  const [bookingPackage, setBookingPackage] = useState('half_day');
  const [calculatedCost, setCalculatedCost] = useState(0);
  const [userCategory, setUserCategory] = useState('external');
  const [userRole, setUserRole] = useState('student');
  const processedRouteParamsRef = useRef(null);

  // Animations
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    loadInitialData();
    startPulse();
  }, [visibleYear]);

  // Handle Reschedule/Hall Params and Reset Flow
  useEffect(() => {
    if (!loading && allCourses.length > 0) {
      if (processedRouteParamsRef.current === route?.params) {
        return;
      }
      processedRouteParamsRef.current = route?.params;

      const params = route?.params || {};
      
      // Reset flow to clean up any state bleed
      setCurrentStep(0);
      setSelectedDate('');
      setSelectedSlot('');
      setSelectionStart(null);
      setSelectionEnd(null);
      setPurpose('');
      setOrganization('');
      setResponsiblePersons([]);
      setIsOnline(false);
      setZoomLink('');
      setKeepHall(false);
      setCalculatedCost(0);

      if (params.rescheduleMode) {
        setPurposeType('lecture');
        setOrganization('Academic Department');
        
        const course = allCourses.find(c => c.id === params.courseId || c.code === params.courseCode);
        if (course) {
          setSelectedCourse(course);
        }
      } else {
        setPurposeType(null);
        setSelectedCourse(null);
      }

      if (params.hallId) {
        const hall = allHalls.find(h => h.id === params.hallId);
        if (hall) {
          setSelectedHall(hall);
        } else {
          loadSpecificHall(params.hallId);
        }
      } else {
        setSelectedHall(null);
      }
    }
  }, [route?.params, loading, allCourses, allHalls]);

  useEffect(() => {
    if (currentStep === 4 && allCourses.length === 0 && !hasFetchedCourses && !loading) {
      loadInitialData();
    }
  }, [currentStep, allCourses.length, hasFetchedCourses, loading]);

  const loadSpecificHall = async (id) => {
    try {
      const hallData = await hallService.getHall(id);
      if (hallData) {
        setSelectedHall(hallData);
      }
    } catch (error) {
      console.error('Error loading specific hall:', error);
    }
  };

  const startPulse = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true })
      ])
    ).start();
  };

  const loadInitialData = async () => {
    if (hasFetchedCourses && allHalls.length > 0) return; // Already have core data

    try {
      setLoading(true);
      const [bookings, holidays, courses, halls, timetable] = await Promise.all([
        bookingService.getAllBookings(),
        holidayService.getHolidaysByYear(visibleYear),
        courseService.getAllCourses(),
        hallService.getAllHalls(),
        timetableService.getAllTimetableEntries()
      ]);

      setAllBookings(bookings || []);
      setDbHolidays(holidays || {});
      setAllCourses(courses || []);
      setFilteredCourses(courses || []);
      setAllHalls(halls || []);
      setAllTimetable(timetable || []);
      setHasFetchedCourses(true);

      loadDepartments();

      // Fetch pricing settings and determine user category
      const [charges, userProfile] = await Promise.all([
        settingsService.getSettings('hall_charges'),
        authService.getUserProfile(authService.getCurrentUser()?.uid)
      ]);
      setPricingSettings(charges);
      
      if (userProfile) {
        setUserRole(userProfile.role || 'student');
        const isInternal = ['student', 'lecturer', 'staff', 'admin', 'board'].includes(userProfile.role);
        setUserCategory(isInternal ? 'internal' : 'external');
        setAssignedCourseIds(userProfile.savedCourses || []);
      }
    } catch (error) {
      console.error('Error loading initial data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Auto-update booking package based on selected time duration
  useEffect(() => {
    if (selectionStart !== null && selectionEnd !== null) {
      const duration = selectionEnd - selectionStart;
      
      if (duration <= 60) {
        setBookingPackage('rehearsal');
      } else if (duration <= 240) {
        setBookingPackage('half_day');
      } else {
        setBookingPackage('full_day');
      }
    }
  }, [selectionStart, selectionEnd]);

  useEffect(() => {
    if (selectedHall?.isCharged && pricingSettings) {
      calculateCost();
    } else {
      setCalculatedCost(0);
    }
  }, [selectedHall, bookingPackage, selectedDate, pricingSettings, userCategory]);

  const calculateCost = () => {
    if (!pricingSettings || !userCategory) return;
    
    const rates = pricingSettings[userCategory];
    if (!rates) return;

    let cost = 0;
    if (bookingPackage === 'half_day') {
      cost = rates.half_day?.full || 0;
    } else if (bookingPackage === 'full_day') {
      cost = rates.full_day?.full || 0;
    } else if (bookingPackage === 'rehearsal') {
      cost = rates.rehearsal_hour || 0;
    }

    // Add weekend overtime
    const dateObj = new Date(selectedDate);
    const day = dateObj.getDay();
    if (day === 0 || day === 6) {
      cost += rates.weekend_overtime || 0;
    }

    setCalculatedCost(cost);
  };

  const loadHalls = async () => {
    // Redundant now as loadInitialData fetches everything on mount
    if (allHalls.length > 0) return;
    await loadInitialData();
  };

  const loadDepartments = async () => {
    try {
      const data = await miscService.getDepartments();
      setDepartments(data || []);
    } catch (error) {
      console.warn('Error loading departments:', error);
    }
  };

  const handleSearchCourses = (q) => {
    setSearchCourseQuery(q);
    const baseCourses = (authService.getCurrentUser()?.uid && userRole === 'lecturer') 
      ? allCourses.filter(c => assignedCourseIds.includes(c.id)) 
      : allCourses;

    if (!q || !q.trim()) {
      setFilteredCourses(baseCourses || []);
    } else {
      const lower = q.toLowerCase().trim();
      const filtered = (baseCourses || []).filter(c =>
        (c.name && c.name.toLowerCase().includes(lower)) ||
        (c.code && c.code.toLowerCase().includes(lower))
      );
      setFilteredCourses(filtered);
    }
  };

  const getHallAvailabilityStatus = (hallId, dateStr) => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const isToday = dateStr === todayStr;

    let currentTimeMins;
    if (isToday) {
      currentTimeMins = now.getHours() * 60 + now.getMinutes();
    } else {
      currentTimeMins = START_HOUR * 60; // 08:00
    }

    const startMins = START_HOUR * 60;
    const endMins = END_HOUR * 60;

    if (currentTimeMins < startMins) currentTimeMins = startMins;

    const dateObj = new Date(dateStr);
    const dayName = DAYS[dateObj.getDay()];

    const bookings = allBookings.filter(b => b.hallId === hallId && b.date === dateStr && b.status === 'approved');
    const lectures = allTimetable.filter(l => l.hallId === hallId && l.dayOfWeek === dayName);

    const activeLectures = lectures.filter(l => {
      const isCancelled = l.cancelledDates && l.cancelledDates.some(c => c.date === dateStr);
      const onlineInfo = l.onlineDates && l.onlineDates.find(o => o.date === dateStr);
      const isHallFree = onlineInfo && onlineInfo.keepHall === false;
      return !isCancelled && !isHallFree;
    });

    const busyPeriods = [
      ...bookings.filter(b => !(b.isOnline && b.keepHall === false)).map(b => b.timeSlot.split('-').map(timeToMins)),
      ...activeLectures.map(l => [timeToMins(l.startTime), timeToMins(l.endTime)])
    ].sort((a, b) => a[0] - b[0]);

    if (currentTimeMins >= endMins) return { status: 'Closed', color: '#666' };

    const currentBusy = busyPeriods.find(p => currentTimeMins >= p[0] && currentTimeMins < p[1]);

    if (currentBusy) {
      let freeAt = currentBusy[1];
      for (const p of busyPeriods) {
        if (p[0] <= freeAt && p[1] > freeAt) {
          freeAt = p[1];
        }
      }

      if (freeAt >= endMins) return { status: 'Not available today', color: '#E53935' };
      return { status: `Busy until ${formatMinutes(freeAt)}`, color: '#E53935' };
    }

    const nextBusy = busyPeriods.find(p => p[0] > currentTimeMins);
    if (!nextBusy) {
      return { status: 'Available for the day', color: '#2E7D32' };
    }

    return { status: `Available until ${formatMinutes(nextBusy[0])}`, color: '#2E7D32' };
  };

  const fetchHallAvailability = (hallId, dateStr) => {
    // Optimization: Don't refetch all entries, use the ones we already have
    const date = new Date(dateStr);
    const dayName = DAYS[date.getDay()];
    
    const relevantLectures = allTimetable.filter(entry =>
      entry.hallId === hallId &&
      entry.dayOfWeek === dayName &&
      !(entry.cancelledDates && entry.cancelledDates.some(c => c.date === dateStr)) &&
      !(entry.onlineDates && entry.onlineDates.some(o => o.date === dateStr && o.keepHall === false))
    );
    setHallLectures(relevantLectures);

    const relevantBookings = allBookings.filter(b => 
        b.hallId === hallId && 
        b.date === dateStr && 
        b.status !== 'rejected' &&
        b.status !== 'cancelled' &&
        !(b.isOnline && b.keepHall === false)
    );
    setHallBookings(relevantBookings);
  };

  const goToStep = (step) => {
    Keyboard.dismiss(); // Dismiss keyboard to prevent layout shift/lag during transition
    Animated.sequence([
      Animated.timing(fadeAnim, { toValue: 0, duration: 100, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: step > currentStep ? 15 : -15, duration: 0, useNativeDriver: true })
    ]).start(() => {
      setCurrentStep(step);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 150, useNativeDriver: true }),
        Animated.timing(slideAnim, { toValue: 0, duration: 150, useNativeDriver: true })
      ]).start();
    });
  };

  const handleDateSelect = (day) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (new Date(day.dateString) < today) {
      Alert.alert('Invalid Date', 'You cannot book for past dates.');
      return;
    }
    setSelectedDate(day.dateString);
  };

  const handleConfirmBooking = async () => {
    if (purposeType !== 'lecture' && (!purpose || !organization || responsiblePersons.length === 0)) {
      Alert.alert('Missing Info', 'Please fill in all the details including at least one responsible person.');
      return;
    }

    try {
      setSubmitting(true);
      const user = authService.getCurrentUser();

      const bookingData = {
        hallId: selectedHall?.id || 'online',
        hallName: selectedHall?.name || 'Online (Virtual)',
        date: selectedDate,
        timeSlot: selectedSlot.replace(/\s+/g, ''), // Ensure no spaces
        purpose: purposeType === 'lecture' 
          ? `Rescheduled: ${selectedCourse?.name}${isOnline && !keepHall ? ' (Online Makeup)' : ''}` 
          : (purpose || 'Other Event'),
        organization: purposeType === 'lecture' ? 'Academic Department' : (organization || 'Individual'),
        responsiblePersons: purposeType === 'lecture' ? [user?.displayName || 'Lecturer'] : responsiblePersons,
        userId: user?.uid || 'anonymous',
        bookedBy: user?.displayName || user?.email || 'User',
        status: (isOnline && !keepHall && purposeType === 'lecture') ? 'approved' : 'pending',
        type: purposeType === 'lecture' ? 'reschedule' : 'other',
        courseId: selectedCourse?.id || null,
        courseCode: selectedCourse?.code || null,
        courseName: selectedCourse?.name || null,
        isOnline: isOnline,
        zoomLink: isOnline ? zoomLink : null,
        keepHall: isOnline ? keepHall : true,
        originalDate: route?.params?.originalDate || null, // Capture the date being replaced
        charges: calculatedCost || 0,
        package: selectedHall?.isCharged ? bookingPackage : 'fixed',
        createdAt: new Date().toISOString()
      };

      await bookingService.createBooking(bookingData);

      // If automatically approved, send notification to students immediately
      if (bookingData.status === 'approved') {
        try {
          // 1. Send Push Notification
          await broadcastNotification({
            title: 'New Online Makeup Class 💻',
            body: `A makeup class for ${selectedCourse?.code} has been scheduled online for ${selectedDate} at ${selectedSlot}. Check your timetable for details.`,
            data: { 
              type: 'reschedule_approved', 
              courseId: selectedCourse?.id,
              date: selectedDate,
              zoomLink: zoomLink 
            }
          });

          // 2. Update the ORIGINAL timetable entry to include this online makeup
          // This ensures the "directly update timetable" requirement is met 
          // and students see it on the original card too.
          if (route?.params?.rescheduleMode) {
             const cancelledDate = route?.params?.originalDate;
             if (cancelledDate && selectedCourse?.id) {
                // Find the timetable entry and add to onlineDates
                const timetableEntries = await timetableService.getTimetableByCourses([selectedCourse.id]);
                const originalEntry = timetableEntries.find(e => 
                   e.cancelledDates && e.cancelledDates.some(c => c.date === cancelledDate)
                );

                if (originalEntry) {
                   const onlineDates = originalEntry.onlineDates || [];
                   const updatedOnlineDates = [...onlineDates, {
                      date: selectedDate,
                      startTime: selectedSlot.split('-')[0],
                      endTime: selectedSlot.split('-')[1],
                      link: zoomLink,
                      keepHall: false,
                      isMakeup: true,
                      rescheduledFrom: cancelledDate
                   }];
                   
                   await timetableService.updateTimetableEntry(originalEntry.id, {
                      onlineDates: updatedOnlineDates
                   });
                }
             }
          }
        } catch (notifErr) {
          console.warn('Failed to perform auto-updates for approved reschedule:', notifErr);
        }
      }

      // NOTE: Timetable update and student notifications for PENDING bookings 
      // will happen ONLY when admin approves the booking (in ManageBookingsScreen)
      // This ensures proper oversight for all physical hall requests

      goToStep(6);
    } catch (error) {
      Alert.alert('Booking Error', error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const markedDates = React.useMemo(() => {
    const marked = {};

    allBookings.forEach(b => {
      if (!marked[b.date]) marked[b.date] = { dots: [] };
      const dotColor = b.status === 'approved' ? '#2196F3' : '#E53935';
      const key = b.status === 'approved' ? 'approved' : 'pending';
      if (!marked[b.date].dots.find(d => d.key === key)) {
        marked[b.date].dots.push({ key, color: dotColor });
      }
    });

    Object.keys(dbHolidays).forEach(date => {
      const h = dbHolidays[date];
      if (!marked[date]) marked[date] = { dots: [] };
      if (h.type === 'holiday') {
        marked[date].customStyles = {
          container: { backgroundColor: '#E8F5E9', borderRadius: 8, borderWidth: 1, borderColor: '#C8E6C9' },
          text: { color: '#2E7D32', fontWeight: 'bold' }
        };
      } else if (h.type === 'poya' || h.type === 'full-poya') {
        marked[date].customStyles = {
          container: { backgroundColor: '#FFF176', borderRadius: 20 },
          text: { color: '#E67E22', fontWeight: 'bold' }
        };
      }
    });

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (!marked[todayStr]) marked[todayStr] = { dots: [] };
    marked[todayStr] = {
      ...marked[todayStr],
      isToday: true,
      customStyles: {
        ...marked[todayStr]?.customStyles,
        text: {
          ...marked[todayStr]?.customStyles?.text,
          color: THEME.maroon,
          fontWeight: 'bold'
        }
      }
    };

    if (selectedDate) {
      marked[selectedDate] = {
        ...marked[selectedDate],
        selected: true,
        selectedColor: THEME.maroon,
        selectedTextColor: '#FFF'
      };
    }
    return marked;
  }, [allBookings, dbHolidays, selectedDate]);

  // --- Render Steps ---

  const renderHeader = () => {
    const steps = ['Date', 'Hall', 'Time', 'Type', 'Details', 'Confirm', 'Finish'];
    return (
      <View style={styles.header}>
        <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.headerGrad}>
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => {
              if (currentStep === 5 && purposeType === 'other') goToStep(3);
              else if (currentStep > 0 && currentStep < 6) goToStep(currentStep - 1);
              else navigation.goBack();
            }}>
              <Ionicons name="arrow-back" size={24} color={THEME.gold} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>New Booking</Text>
            <View style={{ width: 24 }} />
          </View>
          {currentStep < 6 ? (
            <View style={styles.progressContainer}>
              {steps.map((s, i) => (
                <View key={i} style={styles.progressItem}>
                  <View style={[styles.progressDot, i <= currentStep && styles.progressDotActive]} />
                  <Text style={[styles.progressLabel, i === currentStep && styles.progressLabelActive]}>{s}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </LinearGradient>
      </View>
    );
  };

  const renderCalendarStep = () => (
    <ScrollView style={styles.stepContent} showsVerticalScrollIndicator={false}>
      <Text style={styles.stepTitle}>Pick a Date</Text>
      <View style={styles.calendarCard}>
        <Calendar
          onDayPress={handleDateSelect}
          onMonthChange={(m) => { setVisibleMonth(m.month); setVisibleYear(m.year); }}
          markedDates={markedDates}
          markingType={'custom'}
          dayComponent={({ date, state, marking }) => {
            const dots = marking?.dots || [];
            const isToday = marking?.isToday;

            return (
              <TouchableOpacity
                onPress={() => handleDateSelect(date)}
                style={[
                  marking?.customStyles?.container,
                  {
                    width: 32,
                    height: 32,
                    justifyContent: 'center',
                    alignItems: 'center',
                    overflow: 'visible',
                  },
                  marking?.selected && { backgroundColor: THEME.maroon, borderRadius: 16 }
                ]}
              >
                {isToday && !marking?.selected && (
                  <Animated.View
                    style={{
                      position: 'absolute',
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: THEME.maroon + '25',
                      borderWidth: 2,
                      borderColor: THEME.maroon + '60',
                      transform: [{ scale: pulseAnim }],
                      zIndex: -1,
                    }}
                  />
                )}
                <Text style={[
                  { fontSize: 14 },
                  marking?.customStyles?.text,
                  marking?.selected && { color: '#fff', fontWeight: 'bold' },
                  state === 'disabled' && { color: '#d9e1e8' }
                ]}>
                  {date.day}
                </Text>
                {dots.length > 0 && (
                  <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 2 }}>
                    {dots.map((dot, index) => (
                      <View
                        key={index}
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: dot.color,
                          marginHorizontal: 1
                        }}
                      />
                    ))}
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
          theme={{
            selectedDayBackgroundColor: THEME.maroon,
            todayTextColor: THEME.maroon,
            arrowColor: THEME.maroon,
            monthTextColor: '#333',
            textMonthFontWeight: '900',
          }}
        />
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#2196F3' }]} /><Text style={styles.legendText}>Approved</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#E53935' }]} /><Text style={styles.legendText}>Pending</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendBox, { backgroundColor: '#E8F5E9' }]} /><Text style={styles.legendText}>Holiday</Text></View>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#FFF176', borderRadius: 4 }]} /><Text style={styles.legendText}>Poya</Text></View>
      </View>

      {selectedDate !== '' ? (() => {
          const selHoliday = dbHolidays[selectedDate];
          const selBookings = allBookings.filter(b => b.date === selectedDate);
          return (
              <View style={{ marginTop: 24, padding: 20, backgroundColor: '#FFFFFF', borderRadius: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 4, marginHorizontal: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: (selHoliday || selBookings.length > 0) ? 20 : 0 }}>
                      <Ionicons name="calendar-outline" size={20} color={THEME.maroon} style={{ marginRight: 8 }} />
                      <Text style={{ color: THEME.maroon, fontWeight: '800', fontSize: 16 }}>
                          {new Date(selectedDate).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
                      </Text>
                  </View>
                  
                  {selHoliday && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: '#F0FDF4', borderRadius: 12, marginBottom: 16, borderLeftWidth: 4, borderLeftColor: '#2ecc71', borderWidth: 1, borderColor: '#DCFCE7' }}>
                          <Ionicons name="sparkles" size={24} color="#2ecc71" style={{ marginRight: 12 }} />
                          <View style={{ flex: 1 }}>
                              <Text style={{ color: '#166534', fontWeight: 'bold', fontSize: 14, marginBottom: 2, flexWrap: 'wrap' }}>{selHoliday.name}</Text>
                              <Text style={{ color: '#22C55E', fontSize: 12, fontWeight: '600' }}>{selHoliday.type === 'holiday' ? 'University Holiday' : 'Poya Day'}</Text>
                          </View>
                      </View>
                  )}
                  
                  {selBookings.length > 0 && (
                      <View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                              <Ionicons name="time-outline" size={16} color="#666" style={{ marginRight: 6 }} />
                              <Text style={{ fontSize: 12, color: '#666', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.5 }}>Scheduled Bookings</Text>
                          </View>
                          <View style={{ gap: 10 }}>
                              {selBookings.map((b, i) => (
                                  <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: '#FAFAFA', borderRadius: 12, borderWidth: 1, borderColor: '#EEE', borderLeftWidth: 4, borderLeftColor: b.status === 'approved' ? '#3498db' : '#e74c3c' }}>
                                      <View style={{ flex: 1, paddingRight: 10 }}>
                                          <Text style={{ color: '#333', fontSize: 15, fontWeight: 'bold', marginBottom: 4 }} numberOfLines={1}>{b.hallName}</Text>
                                          <Text style={{ color: '#666', fontSize: 12 }} numberOfLines={1}>{b.purpose || 'Reserved'}</Text>
                                      </View>
                                      <View style={{ alignItems: 'flex-end', backgroundColor: '#FFF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 }}>
                                          <Text style={{ color: '#333', fontSize: 13, fontWeight: '800' }}>{b.timeSlot}</Text>
                                          <Text style={{ color: b.status === 'approved' ? '#3498db' : '#e74c3c', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginTop: 2 }}>{b.status}</Text>
                                      </View>
                                  </View>
                              ))}
                          </View>
                      </View>
                  )}
              </View>
          );
      })() : null}
      <View style={styles.navRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, { flex: 1 }, !selectedDate && styles.btnDisabled]}
          onPress={() => {
            if (selectedDate) {
              if (route?.params?.hallId) {
                fetchHallAvailability(route.params.hallId, selectedDate);
                goToStep(2);
              } else {
                loadHalls();
                goToStep(1);
              }
            }
          }}
          disabled={!selectedDate}
        >
          <Text style={styles.primaryBtnText}>
            {route?.params?.hallId ? 'Next: Select Time' : 'Next: Select Venue'}
          </Text>
          <Ionicons name="arrow-forward" size={18} color="#FFF" />
        </TouchableOpacity>
      </View>
      <View style={{ height: 20 }} />
    </ScrollView>
  );


  const renderHallStep = () => {
    return (
      <View style={[styles.stepContent, { flex: 1, paddingTop: 10 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 5 }}>
          <View>
            <Text style={[styles.stepTitle, { fontSize: 22, marginBottom: 5 }]}>Available Venues</Text>
            <Text style={[styles.stepSubTitle, { fontSize: 14 }]}>{selectedDate}</Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              setShowHallSearch(!showHallSearch);
              if (showHallSearch) setHallSearchQuery('');
            }}
            style={{ padding: 8, backgroundColor: '#F5F5F5', borderRadius: 20 }}
          >
            <Ionicons name={showHallSearch ? "close" : "search"} size={20} color={THEME.maroon} />
          </TouchableOpacity>
        </View>

        <ScrollView 
          style={{ flex: 1, marginBottom: 10 }} 
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 300 }}
        >
          {showHallSearch ? (
            <TextInput
              style={[styles.searchBar, { marginTop: 5, marginBottom: 15 }]}
              placeholder="Search hall name..."
              value={hallSearchQuery}
              onChangeText={setHallSearchQuery}
              autoFocus={true}
              placeholderTextColor="#999"
            />
          ) : null}
          
          {loading ? (
            <ActivityIndicator color={THEME.maroon} size="large" style={{ marginTop: 40 }} />
          ) : (
            <View style={{ flex: 1 }}>
              {purposeType === 'lecture' ? (
                <View style={styles.sessionModeCard}>
                  <Text style={styles.sessionModeTitle}>Session Mode</Text>
                  <View style={styles.modeToggleRow}>
                    <TouchableOpacity 
                      style={[styles.modeToggleBtn, !isOnline && styles.modeToggleBtnActive]} 
                      onPress={() => setIsOnline(false)}
                    >
                      <Ionicons name="business" size={20} color={!isOnline ? "#FFF" : "#7B1113"} />
                      <Text style={[styles.modeToggleText, !isOnline && styles.modeToggleTextActive]}>Physical</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={[styles.modeToggleBtn, isOnline && styles.modeToggleBtnActive]} 
                      onPress={() => setIsOnline(true)}
                    >
                      <Ionicons name="videocam" size={20} color={isOnline ? "#FFF" : "#7B1113"} />
                      <Text style={[styles.modeToggleText, isOnline && styles.modeToggleTextActive]}>Online</Text>
                    </TouchableOpacity>
                  </View>
                  {isOnline ? (
                    <Animated.View style={styles.onlineDetails}>
                      <View style={styles.inputWrap}>
                        <Text style={styles.inputLabel}>Meeting Link (Zoom / Teams)</Text>
                        <TextInput
                          style={styles.modeInput}
                          placeholder="https://zoom.us/j/..."
                          value={zoomLink}
                          onChangeText={setZoomLink}
                          placeholderTextColor="#AAA"
                        />
                      </View>
                      <TouchableOpacity 
                        style={styles.checkboxRow} 
                        onPress={() => setKeepHall(!keepHall)}
                        activeOpacity={0.7}
                      >
                        <Ionicons 
                          name={keepHall ? "checkbox" : "square-outline"} 
                          size={24} 
                          color={THEME.maroon} 
                        />
                        <Text style={styles.checkboxLabel}>Keep physical hall reserved for students?</Text>
                      </TouchableOpacity>
                    </Animated.View>
                  ) : null}
                </View>
              ) : null}

              {(isOnline && !keepHall && purposeType === 'lecture') ? (
                <View style={styles.onlineOnlyInfo}>
                  <View style={styles.onlineInfoIcon}>
                    <Ionicons name="cloud-done-outline" size={48} color={THEME.maroon} />
                  </View>
                  <Text style={styles.onlineInfoTitle}>Virtual Session Confirmed</Text>
                  <Text style={styles.onlineInfoSub}>
                    You have opted for an online-only session without reserving a physical hall. 
                    Students will be notified of the meeting link provided.
                  </Text>
                  <View style={styles.onlineInfoHint}>
                    <Ionicons name="information-circle-outline" size={20} color="#666" />
                    <Text style={styles.onlineInfoHintText}>Proceed to pick a suitable time slot for this session.</Text>
                  </View>
                </View>
              ) : allHalls.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="alert-circle-outline" size={60} color="#CCC" />
                  <Text style={styles.emptyText}>No halls found.</Text>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.typeFilterScroll, { marginBottom: 5 }]}>
                    <TouchableOpacity
                      style={[styles.typeChip, typeFilter === 'all' && styles.typeChipActive]}
                      onPress={() => setTypeFilter('all')}
                    >
                      <Text style={[styles.typeChipText, typeFilter === 'all' && styles.whiteText]}>All Venues</Text>
                    </TouchableOpacity>
                    {HALL_TYPES.map(t => (
                      <TouchableOpacity
                        key={t.key}
                        style={[styles.typeChip, typeFilter === t.key && styles.typeChipActive]}
                        onPress={() => setTypeFilter(t.key)}
                      >
                        <Ionicons name={t.icon} size={14} color={typeFilter === t.key ? '#FFF' : '#666'} />
                        <Text style={[styles.typeChipText, typeFilter === t.key && styles.whiteText]}>{t.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {typeFilter === 'lecture' ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.typeFilterScroll, { borderTopWidth: 1, borderTopColor: '#EEE', paddingTop: 5, marginTop: 0 }]}>
                      <TouchableOpacity
                        style={[styles.typeChip, { height: 30 }, deptFilter === 'all' && styles.typeChipActive]}
                        onPress={() => setDeptFilter('all')}
                      >
                        <Text style={[styles.typeChipText, { fontSize: 11 }, deptFilter === 'all' && styles.whiteText]}>All Departments</Text>
                      </TouchableOpacity>
                      {departments.map(d => (
                        <TouchableOpacity
                          key={d.id}
                          style={[styles.typeChip, { height: 30 }, deptFilter === d.id && styles.typeChipActive]}
                          onPress={() => setDeptFilter(d.id)}
                        >
                          <Text style={[styles.typeChipText, { fontSize: 11 }, deptFilter === d.id && styles.whiteText]}>{d.name}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  ) : null}

                  <View style={{ marginTop: 5 }}>
                    {allHalls
                      .filter(h => {
                        const matchesType = typeFilter === 'all' || (h.types && h.types.includes(typeFilter));
                        const matchesDept = typeFilter !== 'lecture' || deptFilter === 'all' || h.departmentId === deptFilter;
                        const matchesSearch = !hallSearchQuery || (h.name && h.name.toLowerCase().includes(hallSearchQuery.toLowerCase()));
                        return matchesType && matchesDept && matchesSearch;
                      })
                      .map(hall => {
                        const avail = getHallAvailabilityStatus(hall.id, selectedDate);
                        const isSelected = selectedHall?.id === hall.id;
                        return (
                          <TouchableOpacity
                            key={hall.id}
                            style={[styles.hallItem, isSelected && styles.hallItemActive]}
                            onPress={() => setSelectedHall(hall)}
                          >
                            <View style={[styles.hallIcon, { backgroundColor: isSelected ? THEME.gold : '#F0F0F0' }]}>
                              <Ionicons name="business" size={22} color={isSelected ? THEME.maroon : '#666'} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.hallName, isSelected && { color: '#FFF' }]}>{hall.name}</Text>
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                                <Text style={[styles.hallCapacity, isSelected && { color: 'rgba(255,255,255,0.7)' }]}>
                                  Cap: {hall.capacity || 'N/A'} Seats
                                </Text>
                                <View style={{ flex: 1, paddingLeft: 10 }}>
                                  <Text 
                                    numberOfLines={1} 
                                    style={[styles.availabilityStatus, { color: isSelected ? '#FFF' : avail.color }]}
                                  >
                                    {avail.status}
                                  </Text>
                                </View>
                              </View>
                            </View>
                            {isSelected ? <Ionicons name="checkmark-circle" size={24} color={THEME.gold} /> : null}
                          </TouchableOpacity>
                        );
                      })}
                  </View>
                </View>
              )}
            </View>
          )}

          <View style={[styles.navRow, { marginTop: 30 }]}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => goToStep(0)}
            >
              <Ionicons name="arrow-back" size={18} color="#666" />
              <Text style={styles.backBtnText}>Back</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.primaryBtn, 
                (!selectedHall && !(isOnline && !keepHall && purposeType === 'lecture')) && styles.btnDisabled
              ]}
              onPress={() => {
                if (selectedHall || (isOnline && !keepHall && purposeType === 'lecture')) {
                  if (selectedHall) {
                    fetchHallAvailability(selectedHall.id, selectedDate);
                  }
                  goToStep(2);
                }
              }}
              disabled={!selectedHall && !(isOnline && !keepHall && purposeType === 'lecture')}
            >
              <Text style={styles.primaryBtnText}>
                {isOnline && !keepHall && purposeType === 'lecture' ? 'Next: Select Time' : 'Next: Select Time'}
              </Text>
              <Ionicons name="arrow-forward" size={18} color="#FFF" />
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  };

  const timeToMins = (timeStr) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const formatMinutes = (mins) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  };

  const renderSlotStep = () => {
    const handleTimelinePress = (mins) => {
      // Round to nearest 15 mins
      const roundedMins = Math.round(mins / 15) * 15;

      if (selectionStart === null || (selectionStart !== null && selectionEnd !== null)) {
        setSelectionStart(roundedMins);
        setSelectionEnd(null);
      } else {
        if (roundedMins > selectionStart) {
          // Check for clashes in the range
          const hasClash = hallBookings.some(b => {
            const [start, end] = b.timeSlot.split('-').map(timeToMins);
            // Check if this booking is online and NOT keeping the hall
            if (b.isOnline && b.keepHall === false) return false;
            return (selectionStart < end && roundedMins > start);
          }) || hallLectures.some(l => {
            const start = timeToMins(l.startTime);
            const end = timeToMins(l.endTime);

            // Check if this lecture is cancelled for the selected date
            const isCancelled = l.cancelledDates && l.cancelledDates.some(c => c.date === selectedDate);
            if (isCancelled) return false;

            // Check if this lecture is online and NOT keeping the hall
            const onlineInfo = l.onlineDates && l.onlineDates.find(o => o.date === selectedDate);
            if (onlineInfo && onlineInfo.keepHall === false) return false;

            return (selectionStart < end && roundedMins > start);
          });

          if (hasClash) {
            Alert.alert('Time Clash', 'The selected range overlaps with an existing booking or lecture.');
            return;
          }
          setSelectionEnd(roundedMins);
          setSelectedSlot(`${formatMinutes(selectionStart)} - ${formatMinutes(roundedMins)}`);
        } else {
          setSelectionStart(roundedMins);
        }
      }
    };

    return (
      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.stepContent}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 40 }}
        >
          <View style={{ padding: 20, paddingBottom: 10 }}>
            <Text style={styles.stepTitle}>Schedule Time</Text>
            <Text style={styles.stepSubTitle}>{selectedHall?.name} | {selectedDate}</Text>

            <View style={styles.selectionPreview}>
              <View style={styles.previewBox}>
                <Text style={styles.previewLabel}>START</Text>
                <Text style={styles.previewValue}>{selectionStart !== null ? formatMinutes(selectionStart) : '--:--'}</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#CCC" />
              <View style={styles.previewBox}>
                <Text style={styles.previewLabel}>END</Text>
                <Text style={styles.previewValue}>{selectionEnd !== null ? formatMinutes(selectionEnd) : '--:--'}</Text>
              </View>
            </View>
          </View>

          <View style={styles.timelineContainer}>
            {/* Time Indicators */}
            <View style={styles.timeColumn}>
              {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => (
                <View key={i} style={styles.hourMarker}>
                  <Text style={styles.hourText}>{(START_HOUR + i).toString().padStart(2, '0')}:00</Text>
                </View>
              ))}
            </View>

            {/* Content Area */}
            <View style={styles.timelineGrid}>
              {/* Background Lines */}
              {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => (
                <View key={i} style={styles.timelineLine} />
              ))}

              {/* Busy Blocks (Lectures) */}
              {hallLectures.map((lecture, idx) => {
                const startMins = timeToMins(lecture.startTime);
                const endMins = timeToMins(lecture.endTime);
                return (
                  <View
                    key={`lec-${idx}`}
                    style={[styles.busyBlock, styles.lectureBlock, {
                      top: (startMins - DAY_START_MINUTES),
                      height: (endMins - startMins)
                    }]}
                  >
                    <Text style={styles.busyLabel} numberOfLines={1}>Lecture: {lecture.courseCode}</Text>
                  </View>
                );
              })}

              {/* Busy Blocks (Bookings) */}
              {hallBookings.map((booking, idx) => {
                const [start, end] = booking.timeSlot.split('-').map(timeToMins);
                return (
                  <View
                    key={`book-${idx}`}
                    style={[styles.busyBlock, styles.bookingBlock, {
                      top: (start - DAY_START_MINUTES),
                      height: (end - start)
                    }]}
                  >
                    <Text style={styles.busyLabel} numberOfLines={1}>Booked: {booking.purpose}</Text>
                  </View>
                );
              })}

              {/* Selection Highlight */}
              {selectionStart !== null && (
                <View style={[styles.selectionDot, { top: selectionStart - DAY_START_MINUTES - 4 }]} />
              )}
              {selectionStart !== null && selectionEnd !== null && (
                <View style={[styles.selectionRange, {
                  top: selectionStart - DAY_START_MINUTES,
                  height: selectionEnd - selectionStart
                }]} />
              )}

              {/* Interaction Overlay */}
              <TouchableOpacity
                activeOpacity={1}
                onPress={(e) => {
                  const clickY = e.nativeEvent.locationY;
                  handleTimelinePress(clickY + DAY_START_MINUTES);
                }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          </View>

          <View style={{ padding: 20 }}>
            <View style={styles.timelineLegend}>
              <View style={styles.legendItem}><View style={[styles.legendBox, { backgroundColor: 'rgba(123, 17, 19, 0.2)' }]} /><Text style={styles.legendText}>Lecture</Text></View>
              <View style={styles.legendItem}><View style={[styles.legendBox, { backgroundColor: 'rgba(68, 68, 68, 0.1)' }]} /><Text style={styles.legendText}>Booked</Text></View>
              <View style={styles.legendItem}><View style={[styles.legendBox, { backgroundColor: THEME.gold + '40', borderWidth: 1, borderColor: THEME.gold }]} /><Text style={styles.legendText}>Your Select</Text></View>
            </View>

            <View style={styles.navRow}>
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => {
                  if (route?.params?.hallId) {
                    goToStep(0);
                  } else {
                    goToStep(1);
                  }
                }}
              >
                <Ionicons name="arrow-back" size={18} color="#666" />
                <Text style={styles.backBtnText}>Back</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, (!selectionStart || !selectionEnd) && styles.btnDisabled]}
                onPress={() => { 
                  if (selectionStart && selectionEnd) {
                    goToStep(route?.params?.rescheduleMode ? 5 : 3); 
                  }
                }}
                disabled={!selectionStart || !selectionEnd}
              >
                <Text style={styles.primaryBtnText} numberOfLines={1} adjustsFontSizeToFit>Next</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFF" />
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  };

  const renderPurposeStep = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Booking Purpose</Text>
      <Text style={styles.stepSubTitle}>Is this an official academic lecture?</Text>

      <View style={{ padding: 20 }}>
        <TouchableOpacity
          style={[styles.purposeOption, purposeType === 'lecture' && styles.purposeOptionActive]}
          onPress={() => setPurposeType('lecture')}
        >
          <View style={[styles.purposeIconWrap, purposeType === 'lecture' && { backgroundColor: THEME.maroon }]}>
            <Ionicons name="school" size={24} color={purposeType === 'lecture' ? '#FFF' : THEME.maroon} />
          </View>
          <View>
            <Text style={styles.purposeTitle}>Extra Lecture</Text>
            <Text style={styles.purposeSub}>Rescheduling or extra lecture</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.purposeOption, purposeType === 'other' && styles.purposeOptionActive]}
          onPress={() => setPurposeType('other')}
        >
          <View style={[styles.purposeIconWrap, purposeType === 'other' && { backgroundColor: THEME.maroon }]}>
            <Ionicons name="people" size={24} color={purposeType === 'other' ? '#FFF' : THEME.maroon} />
          </View>
          <View>
            <Text style={styles.purposeTitle}>Other Event</Text>
            <Text style={styles.purposeSub}>Clubs, societies, or general events</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.navRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => goToStep(2)}>
            <Ionicons name="arrow-back" size={18} color="#666" />
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primaryBtn, !purposeType && styles.btnDisabled]}
            onPress={() => {
              if (purposeType === 'lecture') goToStep(4);
              else goToStep(5);
            }}
            disabled={!purposeType}
          >
            <Text style={styles.primaryBtnText}>Continue</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFF" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderCourseStep = () => (
    <ScrollView 
      style={styles.stepContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, paddingBottom: 120 }}
    >
      <Text style={[styles.stepSubTitle, { marginBottom: 10, fontSize: 16, fontWeight: 'bold' }]}>Which course is this lecture for?</Text>

      <TextInput
        style={styles.searchBar}
        placeholder="Search by course name or code..."
        value={searchCourseQuery}
        onChangeText={handleSearchCourses}
        placeholderTextColor="#999"
      />

      <View style={[styles.courseListCard, { minHeight: 300 }]}>
        {loading && allCourses.length === 0 ? (
          <ActivityIndicator color={THEME.maroon} style={{ marginTop: 50 }} />
        ) : (filteredCourses.length === 0 && searchCourseQuery !== '') || (userRole === 'lecturer' && allCourses.filter(c => assignedCourseIds.includes(c.id)).length === 0 && searchCourseQuery === '') ? (
          <View style={{ alignItems: 'center', marginTop: 50 }}>
            <Ionicons name="search-outline" size={48} color="#CCC" />
            <Text style={{ color: '#999', marginTop: 10 }}>{searchCourseQuery ? 'No courses match your search' : 'No courses assigned to you'}</Text>
            <TouchableOpacity onPress={loadInitialData} style={{ marginTop: 15, padding: 10 }}>
              <Text style={{ color: THEME.maroon, fontWeight: 'bold' }}>Reload List</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            {(searchCourseQuery ? filteredCourses : (userRole === 'lecturer' ? allCourses.filter(c => assignedCourseIds.includes(c.id)) : allCourses)).map(course => (
              <TouchableOpacity
                key={course.id}
                style={[styles.courseCard, selectedCourse?.id === course.id && styles.courseCardActive]}
                onPress={() => setSelectedCourse(course)}
              >
                <View style={[styles.courseIcon, { backgroundColor: selectedCourse?.id === course.id ? THEME.gold : '#F5F5F5' }]}>
                  <Ionicons name="book" size={16} color={selectedCourse?.id === course.id ? THEME.maroon : '#666'} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.courseCodeText, selectedCourse?.id === course.id && { color: '#FFF' }]}>{course.code}</Text>
                  <Text style={[styles.courseNameText, selectedCourse?.id === course.id && { color: 'rgba(255,255,255,0.8)' }]} numberOfLines={1}>
                    {course.name}
                  </Text>
                </View>
                {selectedCourse?.id === course.id ? <Ionicons name="checkmark-circle" size={18} color={THEME.gold} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={styles.navRow}>
        <TouchableOpacity style={styles.backBtn} onPress={() => goToStep(3)}>
          <Ionicons name="arrow-back" size={18} color="#666" />
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.primaryBtn, !selectedCourse && styles.btnDisabled]}
          onPress={() => goToStep(5)}
          disabled={!selectedCourse}
        >
          <Text style={styles.primaryBtnText}>DONE</Text>
          <Ionicons name="checkmark" size={18} color="#FFF" />
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  const renderFormStep = () => (
    <ScrollView 
      style={styles.stepContent} 
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, paddingBottom: 120 }}
    >
      <Text style={styles.stepTitle}>Final Details</Text>
      
      <View style={styles.formGroup}>
        <Text style={styles.inputLabel}>Booking Category</Text>
        <View style={styles.toggleContainer}>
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
        <Text style={styles.inputSub}>Internal: Students/Staff | External: Outside parties</Text>
      </View>

      {purposeType === 'lecture' ? (
        <View style={styles.formGroup}>
          <Text style={styles.inputLabel}>Session Mode</Text>
          <View style={styles.toggleContainer}>
            <TouchableOpacity 
              style={[styles.toggleBtn, !isOnline && styles.toggleBtnActive]} 
              onPress={() => setIsOnline(false)}
            >
              <Ionicons name="business-outline" size={18} color={!isOnline ? "#FFF" : THEME.maroon} />
              <Text style={[styles.toggleBtnText, !isOnline && styles.toggleBtnTextActive]}>Physical</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.toggleBtn, isOnline && styles.toggleBtnActive]} 
              onPress={() => setIsOnline(true)}
            >
              <Ionicons name="videocam-outline" size={18} color={isOnline ? "#FFF" : THEME.maroon} />
              <Text style={[styles.toggleBtnText, isOnline && styles.toggleBtnTextActive]}>Online</Text>
            </TouchableOpacity>
          </View>
          {isOnline ? (
            <View style={styles.onlineFields}>
              <View style={styles.innerFormGroup}>
                <Text style={styles.innerLabel}>Meeting Link (Zoom / Teams)</Text>
                <TextInput
                  style={styles.innerInput}
                  placeholder="https://zoom.us/j/..."
                  value={zoomLink}
                  onChangeText={setZoomLink}
                  placeholderTextColor="#AAA"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <TouchableOpacity 
                style={styles.checkboxRow} 
                onPress={() => setKeepHall(!keepHall)}
                activeOpacity={0.7}
              >
                <Ionicons 
                  name={keepHall ? "checkbox" : "square-outline"} 
                  size={24} 
                  color={keepHall ? THEME.maroon : "#999"} 
                />
                <Text style={styles.checkboxLabel}>Keep physical hall reserved for students?</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : null}

      {purposeType === 'lecture' ? (
        <View style={styles.summaryCard}>
          <Text style={[styles.inputLabel, { marginBottom: 10 }]}>Academic Booking Summary</Text>
          <Text style={styles.summaryItem}>📚 Course: {selectedCourse?.code} - {selectedCourse?.name}</Text>
          <Text style={styles.summaryItem}>🏫 Venue: {selectedHall?.name}</Text>
          <Text style={styles.summaryItem}>🕒 Time: {selectedSlot} ({selectedDate})</Text>
          <Text style={styles.summaryItem}>💻 Mode: {isOnline ? 'Online Session' : 'Physical Session'}</Text>
          {isOnline && zoomLink ? <Text style={styles.summaryItem}>🔗 Link: {zoomLink}</Text> : null}
          {isOnline && <Text style={styles.summaryItem}>🏛️ Hall Reserved: {keepHall ? 'YES' : 'NO'}</Text>}
          <Text style={[styles.summaryItem, { color: '#2ECC71', marginTop: 10 }]}>✓ Will be added to student timetables</Text>
          <Text style={[styles.summaryItem, { color: '#2ECC71' }]}>✓ Students will receive push notifications</Text>
        </View>
      ) : (
        <>
          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>Purpose of Booking</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Annual General Meeting"
              value={purpose}
              onChangeText={setPurpose}
            />
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>Organization / Club</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Rotaract Club of USJ"
              value={organization}
              onChangeText={setOrganization}
            />
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.inputLabel}>Responsible Person (Max 1)</Text>
            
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
                <Ionicons name="scan-circle-outline" size={20} color={THEME.maroon} />
                <Text style={styles.addPersonBtnText}>Scan QR / Add Profile Code</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}

      {selectedHall?.isCharged && (
        <View style={styles.pricingSection}>
          <Text style={styles.pricingTitle}>Applied Package</Text>
          <Text style={styles.pricingSub}>Rates for {userCategory} users based on duration</Text>
          
          <View style={styles.packageRow}>
            {[
              { id: 'half_day', label: 'Half Day', sub: '4 hrs', icon: 'time-outline' },
              { id: 'full_day', label: 'Full Day', sub: '8 hrs', icon: 'calendar-outline' },
              { id: 'rehearsal', label: 'Rehearsal', sub: 'Hourly', icon: 'musical-notes-outline' },
            ].map((pkg) => {
              const isActive = bookingPackage === pkg.id;
              return (
                <View
                  key={pkg.id}
                  style={[
                    styles.packageCard, 
                    isActive ? styles.packageCardActive : styles.packageCardInactive
                  ]}
                >
                  <View style={[styles.packageIconWrap, isActive && styles.packageIconWrapActive]}>
                    <Ionicons 
                      name={pkg.icon} 
                      size={24} 
                      color={isActive ? '#FFF' : '#DDD'} 
                    />
                  </View>
                  <Text style={[styles.packageLabel, isActive && styles.whiteText]}>{pkg.label}</Text>
                  <Text style={[styles.packageSub, isActive && styles.whiteTextOp]}>{pkg.sub}</Text>
                </View>
              );
            })}
          </View>

          {calculatedCost > 0 ? (
            <View style={styles.costBanner}>
              <View style={styles.costTextColumn}>
                <Text style={styles.costLabel}>Total Estimated Cost</Text>
                <Text style={styles.costSub}>Includes weekend charges if applicable</Text>
              </View>
              <Text style={styles.costValue}>Rs. {calculatedCost}</Text>
            </View>
          ) : null}
        </View>
      )}
      <View style={styles.navRow}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (purposeType === 'lecture') goToStep(4);
            else goToStep(3);
          }}
          disabled={submitting}
        >
          <Ionicons name="arrow-back" size={18} color="#666" />
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.primaryBtn, submitting && styles.btnDisabled]}
          onPress={handleConfirmBooking}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Text style={styles.primaryBtnText}>Confirm Booking</Text>
              <Ionicons name="checkmark-circle" size={18} color="#FFF" />
            </>
          )}
        </TouchableOpacity>
      </View>
      <View style={{ height: 180 }} />
    </ScrollView>
  );

  const renderSuccessStep = () => (
    <View style={styles.successContainer}>
      <Animated.View style={{ transform: [{ scale: pulseAnim }], alignItems: 'center' }}>
        <View style={styles.successCircle}>
          <Ionicons name="checkmark" size={60} color="#FFF" />
        </View>
      </Animated.View>
      <Text style={styles.successTitle}>Booking Request Submitted!</Text>
      <Text style={styles.successSub}>
        {purposeType === 'lecture'
          ? (isOnline && !keepHall 
              ? 'Your online makeup session has been scheduled and approved! Students have been notified.' 
              : 'Your reschedule request is pending admin approval. Students will be notified once approved.')
          : 'Your booking request is pending administrative approval.'}
      </Text>
      <View style={styles.summaryCard}>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Venue:</Text>
          <Text style={styles.summaryValue}>{selectedHall?.name || 'Online (Virtual)'}</Text>
        </View>
        {isOnline ? (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Session Mode:</Text>
            <Text style={styles.summaryValue}>Online {keepHall ? '+ Physical Hall' : '(Cloud Only)'}</Text>
          </View>
        ) : null}
        <Text style={styles.summaryItem}>🗓 {selectedDate}</Text>
        <Text style={styles.summaryItem}>⏰ {selectedSlot}</Text>
      </View>
      <TouchableOpacity 
        style={styles.homeBtn} 
        onPress={() => navigation.navigate(purposeType === 'lecture' ? 'RescheduleLectures' : 'MemberHome')}
      >
        <Text style={styles.homeBtnText}>
          {purposeType === 'lecture' ? 'View Reschedule History' : 'Return to Home'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 0: return renderCalendarStep();
      case 1: return renderHallStep();
      case 2: return renderSlotStep();
      case 3: return renderPurposeStep();
      case 4: return renderCourseStep();
      case 5: return renderFormStep();
      case 6: return renderSuccessStep();
      default: return null;
    }
  };

  return (
    <View style={styles.container}>
      <RNStatusBar barStyle="light-content" />
      {renderHeader()}
      <RNKeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <View style={styles.main}>
          <Animated.View style={[{ flex: 1, opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
            {renderCurrentStep()}
          </Animated.View>
        </View>
      </RNKeyboardAvoidingView>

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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA'
  },
  header: {
    height: 115,
    overflow: 'hidden',
    borderBottomLeftRadius: 25,
    borderBottomRightRadius: 25,
  },
  headerGrad: {
    flex: 1,
    paddingTop: Platform.OS === 'ios' ? 50 : 25,
    paddingHorizontal: 20,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  headerTitle: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  progressContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  progressItem: {
    alignItems: 'center',
  },
  progressDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginBottom: 3,
  },
  progressDotActive: {
    backgroundColor: THEME.gold,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  progressLabel: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 9,
    fontWeight: '700',
  },
  progressLabelActive: {
    color: '#FFF',
  },
  main: {
    flex: 1,
    padding: 15,
    marginTop: -35,
  },
  stepContent: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 15,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  stepTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1A1A1A',
    marginBottom: 5,
  },
  stepSubTitle: {
    fontSize: 14,
    color: '#666',
    fontWeight: '600',
    marginBottom: 20,
  },
  calendarCard: {
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#F0F0F0',
    marginBottom: 15,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendBox: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  deptChipText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600'
  },

  // Session Mode Selector Styles
  sessionModeCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
    marginHorizontal: 2
  },
  sessionModeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#333',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12
  },
  modeToggleRow: {
    flexDirection: 'row',
    gap: 12
  },
  modeToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    gap: 8,
    backgroundColor: '#F9F9F9'
  },
  modeToggleBtnActive: {
    backgroundColor: '#7B1113',
    borderColor: '#7B1113',
  },
  modeToggleText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#7B1113'
  },
  modeToggleTextActive: {
    color: '#FFF'
  },
  onlineDetails: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0'
  },
  inputWrap: {
    marginBottom: 12
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666',
    marginBottom: 6
  },
  modeInput: {
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#333',
    borderWidth: 1,
    borderColor: '#EEE'
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    paddingVertical: 8
  },
  checkboxLabel: {
    fontSize: 13,
    color: '#444',
    fontWeight: '500'
  },
  legendText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '600',
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  slotBtn: {
    width: (width - 100) / 2,
    paddingVertical: 15,
    borderRadius: 15,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#EEE',
  },
  slotBtnActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
  },
  slotBtnText: {
    color: '#444',
    fontWeight: '800',
    fontSize: 13,
  },
  slotBtnTextActive: {
    color: '#FFF',
  },
  hallItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 16,
    backgroundColor: '#F8F9FA',
    marginBottom: 8,
    borderWidth: 1.2,
    borderColor: '#EEE',
  },
  hallItemActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
  },
  courseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#F8F9FA',
    marginBottom: 6,
    borderWidth: 1.2,
    borderColor: '#EEE',
  },
  courseCardActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
  },
  courseIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  courseCodeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#333',
  },
  courseNameText: {
    fontSize: 11,
    color: '#666',
  },
  hallIcon: {
    width: 45,
    height: 45,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  hallName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#333',
  },
  hallCapacity: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  formGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#444',
    marginBottom: 8,
    marginLeft: 4,
  },
  input: {
    backgroundColor: '#F8F9FA',
    borderRadius: 15,
    padding: 15,
    fontSize: 15,
    borderWidth: 1.5,
    borderColor: '#EEE',
    color: '#1A1A1A',
  },
  nextBtn: {
    backgroundColor: THEME.maroon,
    paddingVertical: 18,
    borderRadius: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  submitBtn: {
    backgroundColor: THEME.maroon,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '900',
  },
  nextBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
  },
  btnDisabled: {
    opacity: 0.5,
    backgroundColor: '#CCC',
    borderColor: '#CCC'
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
  },
  emptyText: {
    marginTop: 15,
    color: '#999',
    textAlign: 'center',
    fontSize: 15,
  },
  successContainer: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  successCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#2ECC71',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 25,
    elevation: 10,
  },
  successTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: THEME.maroon,
    marginBottom: 10,
  },
  successSub: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    paddingHorizontal: 30,
    marginBottom: 30,
  },
  summaryCard: {
    backgroundColor: '#F0F0F0',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    marginBottom: 30,
    gap: 10,
  },
  courseListCard: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 15,
    marginBottom: 20,
    height: 200,
    borderWidth: 1.5,
    borderColor: '#EEE',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  summaryItem: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
  },
  homeBtn: {
    width: '100%',
    backgroundColor: THEME.maroon,
    paddingVertical: 18,
    borderRadius: 20,
    alignItems: 'center',
  },
  homeBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '800',
  },
  // Pricing Styles
  pricingSection: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 15,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  pricingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1A1A1A',
  },
  pricingSub: {
    fontSize: 11,
    color: '#888',
    marginBottom: 15,
  },
  packageRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  pricingTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1A1A1A',
    marginBottom: 4,
  },
  pricingSub: {
    fontSize: 12,
    color: '#999',
    marginBottom: 20,
    fontWeight: '500',
  },
  packageRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 25,
  },
  packageCard: {
    flex: 1,
    borderRadius: 22,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  packageCardActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
    elevation: 8,
    shadowColor: THEME.maroon,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  packageCardInactive: {
    backgroundColor: '#FFF',
    borderColor: '#F0F0F0',
    opacity: 0.5,
  },
  packageIconWrap: {
    marginBottom: 10,
    opacity: 0.5,
  },
  packageIconWrapActive: {
    opacity: 1,
  },
  packageLabel: {
    fontSize: 13,
    fontWeight: '900',
    color: '#333',
    marginBottom: 2,
  },
  packageSub: {
    fontSize: 10,
    color: '#888',
    fontWeight: '600',
  },
  whiteText: {
    color: '#FFF',
  },
  whiteTextOp: {
    color: 'rgba(255,255,255,0.7)',
  },
  costBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#EDF6FF',
    padding: 20,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#D4E9FF',
    marginBottom: 10,
  },
  costTextColumn: {
    flex: 1,
  },
  costLabel: {
    fontSize: 14,
    fontWeight: '900',
    color: '#1976D2',
    marginBottom: 2,
  },
  costSub: {
    fontSize: 10,
    color: '#64B5F6',
    fontWeight: '600',
  },
  costValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1565C0',
  },
  // Visual Picker Styles
  selectionPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 15,
    backgroundColor: '#F8F9FA',
    padding: 15,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#EEE',
  },
  searchBar: {
    backgroundColor: '#FFF',
    borderWidth: 1.5,
    borderColor: '#EEE',
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 15,
    marginBottom: 20,
    fontSize: 14,
    color: '#333',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  previewBox: {
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: '#999',
    marginBottom: 4,
  },
  previewValue: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.maroon,
  },
  timelineContainer: {
    flexDirection: 'row',
    paddingRight: 20,
    minHeight: (END_HOUR - START_HOUR + 1) * HOUR_HEIGHT,
  },
  hourMarker: {
    height: HOUR_HEIGHT,
    paddingRight: 10,
    paddingTop: -5,
  },
  hourText: {
    fontSize: 11,
    color: '#999',
    fontWeight: '800',
    textAlign: 'right',
  },
  timelineGrid: {
    flex: 1,
    borderLeftWidth: 1,
    borderLeftColor: '#EEE',
    position: 'relative',
  },
  timelineLine: {
    height: HOUR_HEIGHT,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  busyBlock: {
    position: 'absolute',
    left: 5,
    right: 5,
    borderRadius: 8,
    padding: 8,
    justifyContent: 'center',
    zIndex: 5,
  },
  lectureBlock: {
    backgroundColor: 'rgba(123, 17, 19, 0.15)',
    borderLeftWidth: 4,
    borderLeftColor: THEME.maroon,
  },
  bookingBlock: {
    backgroundColor: 'rgba(68, 68, 68, 0.1)',
    borderLeftWidth: 4,
    borderLeftColor: '#444',
  },
  busyLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#444',
  },
  selectionDot: {
    position: 'absolute',
    left: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: THEME.gold,
    zIndex: 15,
  },
  selectionRange: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: THEME.gold + '25',
    borderLeftWidth: 4,
    borderLeftColor: THEME.gold,
    zIndex: 10,
  },
  timelineLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 15,
    marginBottom: 10,
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#F0F0F0',
    borderRadius: 12,
    padding: 4,
    marginTop: 8,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  toggleBtnActive: {
    backgroundColor: '#FFF',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  toggleBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#666',
  },
  toggleBtnTextActive: {
    color: THEME.maroon,
  },
  onlineFields: {
    marginTop: 15,
    backgroundColor: '#F9F9F9',
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  innerFormGroup: {
    marginBottom: 12,
  },
  innerLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#666',
    marginBottom: 6,
  },
  innerInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#333',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 5,
  },
  checkboxLabel: {
    fontSize: 13,
    color: '#444',
    fontWeight: '700',
  },
  inputSub: {
    fontSize: 11,
    color: '#999',
    marginTop: 6,
    fontStyle: 'italic',
  },
  navRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 15,
  },
  backBtn: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    paddingVertical: 14,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  backBtnText: {
    color: '#666',
    fontSize: 14,
    fontWeight: '800',
  },
  primaryBtn: {
    flex: 2,
    backgroundColor: THEME.maroon,
    paddingVertical: 14,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    elevation: 4,
    shadowColor: THEME.maroon,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  primaryBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '900',
  },
  whiteText: { color: '#FFF' },
  typeFilterScroll: {
    maxHeight: 50,
    marginVertical: 10,
    paddingLeft: 5
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F0F0',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 10,
    height: 36,
    gap: 6,
    borderWidth: 1,
    borderColor: '#EEE'
  },
  typeChipActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
    elevation: 3
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666'
  },
  availabilityStatus: {
    fontSize: 10,
    fontWeight: '800',
  },
  purposeOption: {
    padding: 15,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: '#EEE',
    backgroundColor: '#FFF',
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  purposeOptionActive: {
    borderColor: THEME.maroon,
    backgroundColor: THEME.maroon + '05',
  },
  purposeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  purposeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#333',
  },
  purposeSub: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
  // Online Only Info Styles
  onlineOnlyInfo: {
    backgroundColor: '#F9F9F9',
    borderRadius: 24,
    padding: 30,
    alignItems: 'center',
    marginTop: 20,
    borderWidth: 1.5,
    borderColor: '#EEE',
    borderStyle: 'dashed',
  },
  onlineInfoIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: THEME.maroon + '10',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  onlineInfoTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: THEME.maroon,
    marginBottom: 10,
    textAlign: 'center',
  },
  onlineInfoSub: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 25,
    paddingHorizontal: 10,
  },
  onlineInfoHint: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#DDD',
  },
  onlineInfoHintText: {
    fontSize: 12,
    color: '#666',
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
    borderColor: THEME.maroon,
    borderRadius: 10,
    backgroundColor: '#fffafb',
    marginTop: 10,
    gap: 8,
  },
  addPersonBtnText: {
    color: THEME.maroon,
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
    backgroundColor: THEME.maroon,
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
    borderColor: THEME.gold,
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
    backgroundColor: THEME.maroon,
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
