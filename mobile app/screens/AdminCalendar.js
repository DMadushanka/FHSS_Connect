import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  Platform,
  StatusBar as RNStatusBar,
  Animated
} from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Calendar } from 'react-native-calendars';
import { hallService, bookingService, holidayService } from '../services/firestoreService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { THEME } from '../constants/Theme';
import { personalMarkerService } from '../services/personalMarkerService';
import { Modal, TextInput } from 'react-native';
import { notificationService } from '../services/notificationService';
import { timetableService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { Audio } from 'expo-av';

// Global session cache to prevent loading lags and redundant Firestore transactions when navigating/swiping
let generalBookingsCache = null;
let generalBookingsCacheRange = { start: '', end: '' };

const AdminCalendar = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { hallId } = route.params || {};

  const [hall, setHall] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [availableSlots, setAvailableSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [allBookings, setAllBookings] = useState([]); // For general view
  const [dbHolidays, setDbHolidays] = useState({}); // Holidays from Firestore

  // Track visible month/year for dynamic weekend calculation
  const today = new Date();
  const [visibleMonth, setVisibleMonth] = useState(today.getMonth() + 1);
  const [visibleYear, setVisibleYear] = useState(today.getFullYear());

  const [personalMarkers, setPersonalMarkers] = useState({});
  const [isMarkerModalVisible, setIsMarkerModalVisible] = useState(false);
  const [markerLabel, setMarkerLabel] = useState('');
  const [markerColor, setMarkerColor] = useState('#7B1113');
  const [tempDate, setTempDate] = useState('');

  // Audio Recording State
  const [recording, setRecording] = useState(null);
  const [sound, setSound] = useState(null);
  const [recordingUri, setRecordingUri] = useState(null);
  const [inputMode, setInputMode] = useState('text'); // 'text' | 'voice'
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [animationStyle, setAnimationStyle] = useState('pulse'); // 'pulse' | 'bounce' | 'none'

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.4)).current;
  const swingAnim = useRef(new Animated.Value(0)).current;
  const rippleAnim = useRef(new Animated.Value(1)).current;
  const rippleOpacity = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    // Pulse & Ripple Logic
    const startAnimations = () => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      ).start();

      Animated.loop(
        Animated.parallel([
          Animated.timing(rippleAnim, {
            toValue: 1.8,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(rippleOpacity, {
              toValue: 0,
              duration: 2000,
              useNativeDriver: true,
            }),
            Animated.timing(rippleOpacity, {
              toValue: 0.6,
              duration: 0,
              useNativeDriver: true,
            })
          ])
        ])
      ).start();

      Animated.loop(
        Animated.sequence([
          Animated.timing(floatAnim, {
            toValue: -4,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(floatAnim, {
            toValue: 0,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      ).start();

      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 1200,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.4,
            duration: 1200,
            useNativeDriver: true,
          }),
        ])
      ).start();

      Animated.loop(
        Animated.sequence([
          Animated.timing(swingAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(swingAnim, {
            toValue: -1,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(swingAnim, {
            toValue: 0,
            duration: 500,
            useNativeDriver: true,
          }),
        ])
      ).start();
    };

    startAnimations();

    return () => {
      if (recording) recording.stopAndUnloadAsync();
      if (sound) sound.unloadAsync();
    };
  }, [recording, sound]);

  // Dynamic University Events & Holidays (Fetched from Firestore)
  const universityEvents = {}; // Currently relying on dbHolidays

  const timeSlots = [
    '08:00-10:00',
    '10:00-12:00',
    '12:00-14:00',
    '14:00-16:00',
    '16:00-18:00',
    '18:00-20:00',
    '20:00-22:00',
  ];

  useEffect(() => {
    if (hallId) {
      loadHallAndBookings();
    } else {
      loadGeneralCalendarData();
    }
  }, [hallId, visibleYear, visibleMonth]);

  useFocusEffect(
    React.useCallback(() => {
      loadDbHolidays();
      loadPersonalMarkers();
    }, [visibleYear])
  );

  const loadPersonalMarkers = async () => {
    const markers = await personalMarkerService.getMarkers();
    setPersonalMarkers(markers || {});
  };

  const loadDbHolidays = async () => {
    try {
      const holidays = await holidayService.getHolidaysByYear(visibleYear);
      setDbHolidays(holidays || {});
    } catch (error) {
      console.error('Error loading DB holidays:', error);
    }
  };

  useEffect(() => {
    if (selectedDate) {
      loadAvailableSlots();
    }
  }, [selectedDate, bookings]);

  const loadHallAndBookings = async () => {
    try {
      setLoading(true);
      const hallData = await hallService.getHall(hallId);
      setHall(hallData);
      const bookingsData = await bookingService.getBookingsByHall(hallId);
      setBookings(bookingsData || []);
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Error', 'Failed to load hall data.');
    } finally {
      setLoading(false);
    }
  };

  const loadGeneralCalendarData = async () => {
    try {
      setLoading(true);
      
      // Calculate date range dynamically: 3 months ago to 6 months in the future from the currently visible month
      const currentDate = new Date(visibleYear, visibleMonth - 1, 1);
      
      const startRange = new Date(currentDate);
      startRange.setMonth(startRange.getMonth() - 3);
      const startStr = `${startRange.getFullYear()}-${String(startRange.getMonth() + 1).padStart(2, '0')}-01`;
      
      const endRange = new Date(currentDate);
      endRange.setMonth(endRange.getMonth() + 6);
      const endYear = endRange.getFullYear();
      const endMonth = endRange.getMonth() + 1;
      const lastDay = new Date(endYear, endMonth, 0).getDate();
      const endStr = `${endYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

      // Check if generalBookingsCache already covers the requested date range
      if (generalBookingsCache && 
          generalBookingsCacheRange.start <= startStr && 
          generalBookingsCacheRange.end >= endStr) {
        setAllBookings(generalBookingsCache);
        setLoading(false);
        return;
      }

      // Fetch range-bounded bookings instead of loading all historic records
      const allData = await bookingService.getBookingsByDateRange(startStr, endStr);
      const listData = allData || [];
      
      setAllBookings(listData);
      
      // Update global session cache boundaries
      generalBookingsCache = listData;
      generalBookingsCacheRange = { start: startStr, end: endStr };
    } catch (error) {
      console.error('Error loading general data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadAvailableSlots = () => {
    if (!selectedDate) return;

    const dateStr = selectedDate;
    const dayBookings = bookings.filter(booking =>
      booking.date === dateStr && booking.status === 'approved'
    );

    const bookedSlots = dayBookings.map(booking => booking.timeSlot);
    const available = timeSlots.filter(slot => !bookedSlots.includes(slot));

    setAvailableSlots(available);
  };

  // Memoize marked dates calculations using useMemo to eliminate swipe transition frame stuttering
  const markedDates = useMemo(() => {
    const marked = {};

    // 1. Process Bookings FIRST (Hall Specific or All)
    const dataSource = hallId ? bookings : allBookings;

    dataSource.forEach(booking => {
      const isApproved = booking.status === 'approved';
      const isPending = booking.status === 'pending';

      if (isApproved || isPending) {
        if (!marked[booking.date]) marked[booking.date] = { dots: [] };
        if (!marked[booking.date].dots) marked[booking.date].dots = [];

        const dotKey = isApproved ? 'booking' : 'pending';
        const dotColor = isApproved ? '#2196F3' : '#E53935'; // Blue for approved, Red for pending

        if (!marked[booking.date].dots.find(d => d.key === dotKey)) {
          marked[booking.date].dots.push({ key: dotKey, color: dotColor });
        }
      }
    });

    // 2. Process University Events, Holidays, and Poya Days (preserve dots)
    const allEvents = { ...universityEvents, ...dbHolidays };
    Object.keys(allEvents).forEach(date => {
      const item = allEvents[date];
      const existingDots = marked[date]?.dots || [];

      if (item.type === 'holiday') {
        marked[date] = {
          ...marked[date],
          dots: existingDots,
          customStyles: {
            container: { backgroundColor: '#E8F5E9', borderRadius: 8, borderWidth: 1, borderColor: '#C8E6C9' },
            text: { color: '#2E7D32', fontWeight: 'bold' }
          }
        };
      } else if (item.type === 'poya' || item.type === 'full-poya') {
        const isFull = item.type === 'full-poya';
        marked[date] = {
          ...marked[date],
          dots: existingDots,
          customStyles: {
            container: {
              backgroundColor: '#FFF176',
              borderRadius: 20,
              borderWidth: isFull ? 2 : 1,
              borderColor: isFull ? '#E67E22' : '#FBC02D'
            },
            text: { color: isFull ? '#D35400' : '#F57F17', fontWeight: 'bold' }
          }
        };
      } else {
        marked[date] = {
          ...marked[date],
          dots: existingDots.length > 0 ? existingDots : [{ key: 'event', color: '#2196F3' }]
        };
      }
    });

    // 3. Process Weekends (Saturdays and Sundays) - preserve dots
    for (let i = -1; i <= 1; i++) {
      const date = new Date(visibleYear, visibleMonth - 1 + i, 1);
      const year = date.getFullYear();
      const month = date.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();

      for (let day = 1; day <= daysInMonth; day++) {
        const d = new Date(year, month, day);
        const dayOfWeek = d.getDay(); // 0 = Sunday, 6 = Saturday

        if (dayOfWeek === 0 || dayOfWeek === 6) {
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const existingDots = marked[dateStr]?.dots || [];

          if (!marked[dateStr]?.customStyles) {
            marked[dateStr] = {
              ...marked[dateStr],
              dots: existingDots,
              customStyles: {
                container: { backgroundColor: dayOfWeek === 0 ? '#FFF5F5' : '#F0F7FF', borderRadius: 8 },
                text: { color: dayOfWeek === 0 ? '#E53935' : '#1976D2', fontWeight: '600' }
              }
            };
          }
        }
      }
    }

    // 4. Mark today (preserve dots)
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayDots = marked[todayStr]?.dots || [];
    if (!marked[todayStr]) marked[todayStr] = {};
    marked[todayStr] = {
      ...marked[todayStr],
      isToday: true, // Custom flag for dayComponent
      dots: todayDots,
      customStyles: {
        ...marked[todayStr]?.customStyles,
        text: {
          ...marked[todayStr]?.customStyles?.text,
          color: '#7B1113',
          fontWeight: 'bold'
        }
      }
    };

    // 5. Mark selected date (preserve everything)
    if (selectedDate) {
      marked[selectedDate] = {
        ...marked[selectedDate],
        selected: true,
        selectedColor: (isMarkerModalVisible && selectedDate === tempDate) ? markerColor : '#7B1113',
        selectedTextColor: '#fff',
      };
    }

    // 6. Process Personal Markers (Overlay everything)
    Object.keys(personalMarkers).forEach(date => {
      const marker = personalMarkers[date];
      const existingDots = marked[date]?.dots || [];

      marked[date] = {
        ...marked[date],
        personal: true,
        personalColor: marker.color || '#7B1113',
        personalLabel: marker.label,
        dots: existingDots,
        // Make individual container style if not already holiday/weekend etc.
        customStyles: marked[date]?.customStyles || {
          container: { borderRadius: 8 },
          text: { fontWeight: 'bold' }
        }
      };
    });

    return marked;
  }, [
    hallId,
    bookings,
    allBookings,
    universityEvents,
    dbHolidays,
    visibleYear,
    visibleMonth,
    selectedDate,
    isMarkerModalVisible,
    tempDate,
    markerColor,
    personalMarkers
  ]);

  const handleDateSelect = (day) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selectedDateObj = new Date(day.dateString);

    // Check if selected date is in the past
    if (selectedDateObj < today) {
      Alert.alert('Invalid Date', 'Please select a future date.');
      return;
    }

    setSelectedDate(day.dateString);
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status === 'granted') {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });

        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );
        setRecording(recording);
        setIsRecording(true);
        // await recording.startAsync(); // removed redundant startAsync
      } else {
        Alert.alert('Permission Denied', 'Microphone permission is required to record voice notes.');
      }
    } catch (err) {
      console.error('Failed to start recording', err);
      Alert.alert('Error', 'Could not start recording.');
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setIsRecording(false);
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    setRecordingUri(uri);
    setRecording(null);
  };

  const playSound = async (uri) => {
    if (!uri) return;
    try {
      if (sound) {
        await sound.unloadAsync();
      }
      const { sound: newSound } = await Audio.Sound.createAsync({ uri });
      setSound(newSound);
      setIsPlaying(true);
      await newSound.playAsync();
      newSound.setOnPlaybackStatusUpdate((status) => {
        if (status.didJustFinish) {
          setIsPlaying(false);
        }
      });
    } catch (error) {
      console.error('Error playing sound', error);
    }
  };

  const handleSaveMarker = async () => {
    if (inputMode === 'text' && !markerLabel.trim()) {
      Alert.alert('Error', 'Please enter a label for your marker.');
      return;
    }
    if (inputMode === 'voice' && !recordingUri) {
      Alert.alert('Error', 'Please record a voice note.');
      return;
    }

    const markerData = {
      label: inputMode === 'text' ? markerLabel : 'Voice Note',
      color: markerColor,
      type: inputMode,
      audioUri: inputMode === 'voice' ? recordingUri : null,
      animation: animationStyle
    };

    const success = await personalMarkerService.saveMarker(tempDate, markerData);

    if (success) {
      setIsMarkerModalVisible(false);
      // Reset states
      setMarkerLabel('');
      setRecordingUri(null);
      setInputMode('text');
      loadPersonalMarkers();

      // Sync notifications
      try {
        const user = authService.getCurrentUser();
        if (user) {
          await notificationService.syncRemindersForUser(user.uid);
        }
      } catch (e) { }
    } else {
      Alert.alert('Error', 'Failed to save marker.');
    }
  };

  const handleDeleteMarker = (date) => {
    Alert.alert(
      'Delete Marker',
      'Are you sure you want to delete this personal marker?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await personalMarkerService.deleteMarker(date);
            loadPersonalMarkers();

            // Sync notifications
            try {
              const user = authService.getCurrentUser();
              if (user) {
                await notificationService.syncRemindersForUser(user.uid);
              }
            } catch (e) { }
          }
        }
      ]
    );
  };

  const handleSlotSelect = (slot) => {
    if (!selectedDate) {
      Alert.alert('Select Date', 'Please select a date first.');
      return;
    }

    navigation.navigate('CreateBooking', {
      hallId: hallId,
      hallName: hall.name,
      date: selectedDate,
      timeSlot: slot,
      charges: hall.charges,
      isCharged: hall.isCharged
    });
  };

  const renderDayDetail = () => {
    if (!selectedDate) {
      return (
        <View style={styles.emptyContainer}>
          <Ionicons name="calendar-outline" size={48} color="#ccc" />
          <Text style={styles.emptyText}>Select a date to see what's happening</Text>
        </View>
      );
    }

    const allEvents = { ...universityEvents, ...dbHolidays };
    const holiday = allEvents[selectedDate]?.type === 'holiday' ? allEvents[selectedDate] : null;
    const poya = (allEvents[selectedDate]?.type === 'poya' || allEvents[selectedDate]?.type === 'full-poya') ? allEvents[selectedDate] : null;
    const event = allEvents[selectedDate]?.type === 'event' ? allEvents[selectedDate] : null;
    const personal = personalMarkers[selectedDate];
    const dayBookings = (hallId ? bookings : allBookings).filter(b => b.date === selectedDate && (b.status === 'approved' || b.status === 'pending'));

    return (
      <View style={styles.sectionContainer}>
        {personal && (
          <View style={[styles.detailCard, { borderLeftColor: personal.color }]}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: personal.color, marginRight: 0 }} />
            <View style={styles.detailTextContainer}>
              <Text style={styles.detailTitle}>{personal.label}</Text>
              <Text style={styles.detailSub}>My Personal Marker</Text>
            </View>
            <TouchableOpacity onPress={() => handleDeleteMarker(selectedDate)}>
              <Ionicons name="trash-outline" size={20} color="#E53935" />
            </TouchableOpacity>
            {personal.audioUri && (
              <TouchableOpacity onPress={() => playSound(personal.audioUri)} style={{ marginLeft: 10 }}>
                <Ionicons name={isPlaying ? "pause-circle" : "play-circle"} size={26} color={personal.color} />
              </TouchableOpacity>
            )}
          </View>
        )}
        <TouchableOpacity
          style={styles.addMarkerBtn}
          onPress={() => {
            setTempDate(selectedDate);
            setMarkerLabel(personal?.label || '');
            setMarkerColor(personal?.color || THEME.maroon);
            setAnimationStyle(personal?.animation || 'pulse');
            setInputMode(personal?.type || 'text');
            setRecordingUri(personal?.audioUri || null);
            setIsMarkerModalVisible(true);
          }}
        >
          <Ionicons name="add-circle" size={20} color={THEME.maroon} />
          <Text style={styles.addMarkerBtnText}>{personal ? 'Edit Personal Marker' : 'Mark this Day'}</Text>
        </TouchableOpacity>

        {holiday && (
          <View style={[styles.detailCard, { borderLeftColor: '#2ecc71' }]}>
            <Ionicons name="sunny" size={20} color="#2ecc71" />
            <View style={styles.detailTextContainer}>
              <Text style={styles.detailTitle}>{holiday.name}</Text>
              <Text style={styles.detailSub}>University Holiday</Text>
              {holiday.categories ? <Text style={styles.categoryBadge}>{holiday.categories}</Text> : null}
            </View>
          </View>
        )}
        {poya && (
          <View style={[styles.detailCard, { borderLeftColor: poya.type === 'full-poya' ? '#E67E22' : '#FDD835' }]}>
            <Ionicons name="moon" size={20} color={poya.type === 'full-poya' ? '#E67E22' : '#FBC02D'} />
            <View style={styles.detailTextContainer}>
              <Text style={styles.detailTitle}>{poya.name}</Text>
              <Text style={styles.detailSub}>{poya.type === 'full-poya' ? 'Full Moon Poya Day' : 'Poya Day'}</Text>
              {poya.categories ? <Text style={styles.categoryBadge}>{poya.categories}</Text> : null}
            </View>
          </View>
        )}
        {event && (
          <View style={[styles.detailCard, { borderLeftColor: '#2196F3' }]}>
            <Ionicons name="sparkles" size={20} color="#2196F3" />
            <View style={styles.detailTextContainer}>
              <Text style={styles.detailTitle}>{event.name}</Text>
              <Text style={styles.detailSub}>Campus Event</Text>
            </View>
          </View>
        )}
        {dayBookings.length > 0 && (
          <View>
            <Text style={styles.subSectionTitle}>Hall Bookings</Text>
            {dayBookings.map((b, i) => {
              const isApproved = b.status === 'approved';
              const isPending = b.status === 'pending';
              const borderColor = isApproved ? '#2196F3' : '#E53935';
              const iconColor = isApproved ? '#2196F3' : '#E53935';

              return (
                <View key={i} style={[styles.detailCard, { borderLeftColor: borderColor }]}>
                  <Ionicons name="business" size={20} color={iconColor} />
                  <View style={styles.detailTextContainer}>
                    <Text style={styles.detailTitle}>{b.hallName}</Text>
                    <Text style={styles.detailSub}>
                      {b.timeSlot} | {b.purpose || 'Reserved'}
                      {isPending && ' (Pending Approval)'}
                    </Text>
                    {b.userEmail && (
                      <Text style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{b.userEmail}</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
        {!holiday && !poya && !event && dayBookings.length === 0 && (
          <View style={styles.emptyContainer}>
            <Ionicons name="leaf-outline" size={40} color="#ccc" />
            <Text style={styles.emptyText}>No events or bookings on this day</Text>
          </View>
        )}
      </View>
    );
  };

  const renderTimeSlots = () => {
    if (!selectedDate) return null;
    if (availableSlots.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Ionicons name="close-circle-outline" size={48} color="#e74c3c" />
          <Text style={styles.emptyText}>No slots available for this date</Text>
        </View>
      );
    }
    return (
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>Available Slots</Text>
        <Text style={styles.sectionSubtitle}>Tap a slot to book for {hall?.name}</Text>
        <View style={styles.slotsGrid}>
          {availableSlots.map((slot, index) => (
            <TouchableOpacity
              key={index}
              style={styles.slotButton}
              onPress={() => handleSlotSelect(slot)}
              activeOpacity={0.8}
            >
              <Text style={styles.slotText}>{slot}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#7B1113" />
        <Text style={styles.loadingText}>Loading calendar...</Text>
      </View>
    );
  }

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
            <Text style={styles.headerTitle}>{hallId ? 'Select Date & Time' : 'University Calendar'}</Text>
            <View style={{ width: 40 }} />
          </View>
        </LinearGradient>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Calendar */}
        <View style={styles.calendarCard}>
          <Calendar
            onDayPress={handleDateSelect}
            onMonthChange={(month) => {
              setVisibleMonth(month.month);
              setVisibleYear(month.year);
            }}
            markedDates={markedDates}
            markingType={'custom'}
            dayComponent={({ date, state, marking }) => {
              const dots = marking?.dots || [];
              const isToday = marking?.isToday;
              const isPersonal = marking?.personal;
              const personalColor = marking?.personalColor;
              const markerAnim = personalMarkers[date.dateString]?.animation;

              const isSelected = marking?.selected;
              const isActiveEditing = isMarkerModalVisible && date.dateString === tempDate;

              // Determine active visual settings
              const activeColor = isActiveEditing ? markerColor : (isPersonal ? personalColor : '#7B1113');
              const activeAnim = isActiveEditing ? animationStyle : (isPersonal ? markerAnim : (isToday ? 'pulse' : 'none'));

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
                    isSelected && { backgroundColor: activeColor, borderRadius: 16 }
                  ]}
                >
                  {/* Animation Overlays (Visible if Today, Personal, or Active Editing) */}
                  {(isToday || isPersonal || isActiveEditing) && !isSelected && (
                    <View style={{ position: 'absolute', width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                      {/* Pulse Logic */}
                      {(activeAnim === 'pulse' || (!activeAnim && isToday)) && (
                        <Animated.View
                          style={{
                            position: 'absolute',
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            backgroundColor: activeColor + '20',
                            borderWidth: 1.5,
                            borderColor: activeColor + '40',
                            transform: [{ scale: pulseAnim }],
                            zIndex: -1,
                          }}
                        />
                      )}

                      {/* Ripple Logic */}
                      {activeAnim === 'ripple' && (
                        <Animated.View
                          style={{
                            position: 'absolute',
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            backgroundColor: activeColor + '15',
                            borderWidth: 1,
                            borderColor: activeColor + '30',
                            transform: [{ scale: rippleAnim }],
                            opacity: rippleOpacity,
                            zIndex: -1,
                          }}
                        />
                      )}

                      {/* Float / Swing Logic wrappers handled by main text container below */}
                    </View>
                  )}

                  <Animated.View style={[
                    { alignItems: 'center', justifyContent: 'center' },
                    activeAnim === 'float' && { transform: [{ translateY: floatAnim }] },
                    activeAnim === 'swing' && {
                      transform: [{
                        rotate: swingAnim.interpolate({
                          inputRange: [-1, 1],
                          outputRange: ['-10deg', '10deg']
                        })
                      }]
                    },
                    activeAnim === 'glow' && { opacity: glowAnim }
                  ]}>
                    <Text style={[
                      { fontSize: 14 },
                      marking?.customStyles?.text,
                      isPersonal && !isSelected && { color: activeColor, fontWeight: '700' },
                      isSelected && { color: '#fff', fontWeight: 'bold' },
                      state === 'disabled' && { color: '#d9e1e8' }
                    ]}>
                      {date.day}
                    </Text>
                  </Animated.View>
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
              backgroundColor: '#ffffff',
              calendarBackground: '#ffffff',
              textSectionTitleColor: '#b6c1cd',
              selectedDayBackgroundColor: '#7B1113',
              selectedDayTextColor: '#ffffff',
              todayTextColor: '#7B1113',
              dayTextColor: '#2d4150',
              textDisabledColor: '#d9e1e8',
              dotColor: '#D4AF37',
              selectedDotColor: '#ffffff',
              arrowColor: '#7B1113',
              disabledArrowColor: '#d9e1e8',
              monthTextColor: '#333',
              indicatorColor: '#7B1113',
              textDayFontWeight: '500',
              textMonthFontWeight: 'bold',
              textDayHeaderFontWeight: '600',
              textDayFontSize: 14,
              textMonthFontSize: 16,
              textDayHeaderFontSize: 12,
            }}
            style={styles.calendar}
          />
        </View>

        {/* Legend */}
        {!hallId && (
          <View style={styles.legendContainer}>
            <View style={styles.legendWrapper}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#2196F3' }]} />
                <Text style={styles.legendText}>Approved</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#E53935' }]} />
                <Text style={styles.legendText}>Pending</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendBox, { backgroundColor: '#E8F5E9', borderStyle: 'solid', borderColor: '#C8E6C9', borderWidth: 1 }]} />
                <Text style={styles.legendText}>Holiday</Text>
              </View>
            </View>
            <View style={styles.legendWrapper}>
              <View style={styles.legendItem}>
                <View style={[styles.legendBox, { backgroundColor: '#F0F7FF' }]} />
                <Text style={styles.legendText}>Saturday</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendBox, { backgroundColor: '#FFF5F5' }]} />
                <Text style={styles.legendText}>Sunday</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendBox, { backgroundColor: '#FFF176', borderRadius: 8 }]} />
                <Text style={styles.legendText}>Poya</Text>
              </View>
            </View>
          </View>
        )}

        {/* Day Details */}
        {renderDayDetail()}

        {/* Time Slots (Only if hallId is present) */}
        {hallId && renderTimeSlots()}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Personal Marker Modal */}
      <Modal
        visible={isMarkerModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsMarkerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView contentContainerStyle={styles.modalScrollContent} showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Mark this Day</Text>
              <Text style={styles.modalSub}>{tempDate}</Text>

              <View style={styles.inputToggleContainer}>
                <TouchableOpacity
                  style={[styles.toggleBtn, inputMode === 'text' && styles.activeToggle]}
                  onPress={() => setInputMode('text')}
                >
                  <Ionicons name="text" size={16} color={inputMode === 'text' ? '#FFF' : '#666'} />
                  <Text style={[styles.toggleText, inputMode === 'text' && { color: '#FFF' }]}>Text</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleBtn, inputMode === 'voice' && styles.activeToggle]}
                  onPress={() => setInputMode('voice')}
                >
                  <Ionicons name="mic" size={16} color={inputMode === 'voice' ? '#FFF' : '#666'} />
                  <Text style={[styles.toggleText, inputMode === 'voice' && { color: '#FFF' }]}>Voice</Text>
                </TouchableOpacity>
              </View>

              {inputMode === 'text' ? (
                <TextInput
                  style={styles.markerInput}
                  placeholder="E.g. My Birthday, Exam Day..."
                  value={markerLabel}
                  onChangeText={setMarkerLabel}
                  placeholderTextColor="#999"
                />
              ) : (
                <View style={styles.voiceRecorderContainer}>
                  {isRecording ? (
                    <TouchableOpacity onPress={stopRecording} style={styles.recordBtnActive}>
                      <View style={styles.stopIcon} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity onPress={startRecording} style={styles.recordBtn}>
                      <Ionicons name="mic" size={28} color="#FFF" />
                    </TouchableOpacity>
                  )}

                  <View style={styles.recordingTextContainer}>
                    <Text style={styles.recordingStatus}>
                      {isRecording ? 'Recording...' : (recordingUri ? 'Voice Note Recorded' : 'Tap to Record')}
                    </Text>
                    {recordingUri && !isRecording && (
                      <TouchableOpacity onPress={() => playSound(recordingUri)} style={styles.playPreviewBtn}>
                        <Ionicons name="play-circle" size={24} color={THEME.maroon} />
                        <Text style={styles.playPreviewText}>Play Preview</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              )}

              <Text style={styles.sectionHeader}>Animation Style</Text>
              <View style={styles.animationPicker}>
                {['pulse', 'ripple', 'float', 'glow', 'swing', 'none'].map(anim => (
                  <TouchableOpacity
                    key={anim}
                    style={[styles.animOption, animationStyle === anim && styles.activeAnimOption]}
                    onPress={() => setAnimationStyle(anim)}
                  >
                    <Text style={[styles.animText, animationStyle === anim && { color: '#FFF' }]}>{anim.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.sectionHeader}>Marker Color</Text>
              <View style={styles.colorPicker}>
                {['#7B1113', '#2196F3', '#2ECC71', '#F1C40F', '#E67E22', '#9B59B6', '#34495E'].map((color) => (
                  <TouchableOpacity
                    key={color}
                    style={[
                      styles.colorCircle,
                      { backgroundColor: color },
                      markerColor === color && styles.colorCircleSelected
                    ]}
                    onPress={() => setMarkerColor(color)}
                  >
                    {markerColor === color && <Ionicons name="checkmark" size={18} color="#FFF" />}
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setIsMarkerModalVisible(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSaveMarker}
                >
                  <Text style={styles.saveBtnText}>Save Marker</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>



    </View>
  );
};

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F7FA',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#666',
  },

  // Header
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
    padding: 16,
  },

  // Hall Card
  hallCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  hallHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  hallIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#7B1113',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  hallName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  hallSub: {
    fontSize: 13,
    color: '#666',
  },
  priceTag: {
    backgroundColor: 'rgba(212,175,55,0.1)',
    borderRadius: 8,
    padding: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: {
    fontSize: 13,
    color: '#856404',
    fontWeight: '600',
  },
  priceValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#B8860B',
  },

  // Calendar
  calendarCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  calendar: {
    borderRadius: 16,
  },

  // Time Slots
  sectionContainer: {
    marginVertical: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 2,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#888',
    marginBottom: 12,
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  slotButton: {
    width: '31%', // roughly 3 per row
    backgroundColor: '#F5F7FA',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    elevation: 1,
  },
  slotText: {
    color: '#333',
    fontSize: 13,
    fontWeight: '600',
  },

  // Empty States
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    borderColor: '#e0e0e0',
    marginTop: 10,
  },
  emptyText: {
    marginTop: 10,
    fontSize: 15,
    color: '#888',
    textAlign: 'center',
  },
  detailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 12,
    marginBottom: 10,
    borderLeftWidth: 4,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  detailTextContainer: {
    marginLeft: 15,
    flex: 1,
  },
  detailTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  detailSub: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  categoryBadge: {
    fontSize: 11,
    color: '#888',
    backgroundColor: '#f0f0f0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
    alignSelf: 'flex-start'
  },
  subSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#666',
    marginBottom: 8,
    marginTop: 5,
    textTransform: 'uppercase',
  },
  legendContainer: {
    backgroundColor: '#fff',
    marginHorizontal: 4,
    marginBottom: 15,
    padding: 12,
    borderRadius: 12,
    elevation: 1,
  },
  legendWrapper: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 15,
    marginVertical: 4,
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
  legendText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600',
  },
  addMarkerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: THEME.maroon + '20',
    borderStyle: 'dashed',
    marginBottom: 15,
    justifyContent: 'center',
    gap: 8,
  },
  addMarkerBtnText: {
    color: THEME.maroon,
    fontWeight: 'bold',
    fontSize: 14,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    width: '100%',
    maxHeight: '85%',
    borderRadius: 24,
    padding: 24,
    paddingBottom: 16,
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
  },
  modalScrollContent: {
    paddingBottom: 20,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#333',
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSub: {
    fontSize: 15,
    color: THEME.maroon,
    textAlign: 'center',
    marginBottom: 20,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  markerInput: {
    backgroundColor: '#F5F7FA',
    borderRadius: 14,
    padding: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginBottom: 20,
    color: '#333',
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#666',
    marginBottom: 10,
    marginTop: 5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  colorPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    marginBottom: 24,
  },
  colorCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorCircleSelected: {
    borderColor: '#333',
    transform: [{ scale: 1.15 }],
    elevation: 3,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#F5F7FA',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  cancelBtnText: {
    color: '#666',
    fontWeight: '700',
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: THEME.maroon,
    alignItems: 'center',
    elevation: 2,
  },
  saveBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },

  // Voice Input Styles
  inputToggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F5',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6
  },
  activeToggle: {
    backgroundColor: THEME.maroon,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 }
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666'
  },

  voiceRecorderContainer: {
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#FAFAFA',
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#EEE',
    borderStyle: 'dashed'
  },
  recordBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.maroon,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: THEME.maroon,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 }
  },
  recordBtnActive: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#E53935',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6
  },
  stopIcon: {
    width: 24,
    height: 24,
    borderRadius: 4,
    backgroundColor: '#FFF'
  },
  recordingTextContainer: {
    alignItems: 'center',
    marginTop: 12
  },
  recordingStatus: {
    color: '#666',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8
  },
  playPreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFF0F0',
    borderRadius: 20,
    gap: 6,
    marginTop: 4
  },
  playPreviewText: {
    color: THEME.maroon,
    fontWeight: '700',
    fontSize: 13
  },

  animationPicker: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20
  },
  animOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F0F2F5',
    borderWidth: 1,
    borderColor: 'transparent'
  },
  activeAnimOption: {
    backgroundColor: THEME.maroon,
    elevation: 2
  },
  animText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#666'
  },
});


export default AdminCalendar;