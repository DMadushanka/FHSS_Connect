import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    ScrollView,
    StatusBar,
    TextInput,
    Modal,
    FlatList,
    CheckBox
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Picker } from '@react-native-picker/picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { attendanceService } from '../services/attendanceService';
import { hallService, courseService, timetableService, bookingService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { THEME } from '../constants/Theme';
import * as Location from 'expo-location';

export default function LecturerAttendanceScreen({ navigation }) {
    const [loading, setLoading] = useState(false);
    const [sessionActive, setSessionActive] = useState(false);
    const [courses, setCourses] = useState([]);
    const [halls, setHalls] = useState([]);
    const [selectedCourse, setSelectedCourse] = useState('');
    const [selectedHall, setSelectedHall] = useState('');
    const [selectedMedium, setSelectedMedium] = useState('EML');
    const [qrValue, setQrValue] = useState('');
    const [secret, setSecret] = useState('');
    const [sessionId, setSessionId] = useState('');
    const [timeLeft, setTimeLeft] = useState(30);

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCourses, setSelectedCourses] = useState([]); // Array of course objects
    const [showCoursePicker, setShowCoursePicker] = useState(false);

    // Load initial data on focus
    useFocusEffect(
        React.useCallback(() => {
            loadData();
        }, [])
    );

    // Timer for refreshing QR Code (every 30s)
    useEffect(() => {
        let interval;
        if (sessionActive && secret) {
            updateQr(); // Initial update
            interval = setInterval(() => {
                updateQr();
            }, 1000); // Check every second for countdown, but update token based on period
        }
        return () => clearInterval(interval);
    }, [sessionActive, secret]);

    const updateQr = () => {
        // Determine seconds remaining in current 30s epoch
        const epoch = Math.floor(Date.now() / 1000);
        const period = 30;
        const remaining = period - (epoch % period);
        setTimeLeft(remaining);

        // Generate token
        const token = attendanceService.generateToken(secret);
        // QR Content: sessionId + ":" + token
        // The student app will split this.
        // NOTE: We embed sessionId so student knows where to submit.
        if (sessionId) {
            setQrValue(`${sessionId}:${token}`);
        }
    };

    const filteredCourses = courses.filter(course => {
        const matchesSearch = course.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
            course.name.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesSearch;
    });

    const toggleCourse = (course) => {
        setSelectedCourses(prev => {
            const isSelected = prev.find(c => c.id === course.id);
            if (isSelected) {
                return prev.filter(c => c.id !== course.id);
            } else {
                return [...prev, course];
            }
        });
    };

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

    const isTimeInRange = (nowMins, range, buffer = 0) => {
        if (!range) return false;
        let startStr, endStr;
        if (range.includes(' - ')) [startStr, endStr] = range.split(' - ');
        else [startStr, endStr] = range.split('-');
        if (!startStr || !endStr) return false;
        
        const start = parseTimeToMinutes(startStr);
        const end = parseTimeToMinutes(endStr);
        return nowMins >= (start - buffer) && nowMins <= end;
    };

    const checkCurrentLecture = async (allCourses, allHalls) => {
        try {
            const user = authService.getCurrentUser();
            if (!user) return;

            const profile = await authService.getUserProfile(user.uid);
            const savedCourseIds = profile?.savedCourses || [];
            
            const now = new Date();
            const todayStr = now.toISOString().split('T')[0];
            const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const todayName = days[now.getDay()];
            const currentMinutes = now.getHours() * 60 + now.getMinutes();

            // 1. Check for approved reschedules happening NOW
            const bookings = await bookingService.getFutureBookings(todayStr);
            const activeBooking = bookings.find(b => 
                b.date === todayStr && 
                b.status === 'approved' &&
                b.userId === user.uid &&
                isTimeInRange(currentMinutes, b.timeSlot, 15) // 15 mins buffer
            );

            if (activeBooking) {
                const matchedCourse = allCourses.find(c => c.id === activeBooking.courseId);
                if (matchedCourse) {
                    setSelectedCourses([matchedCourse]);
                    setSelectedHall(activeBooking.hallId || '');
                    if (activeBooking.medium) {
                        setSelectedMedium(activeBooking.medium);
                    }
                    return;
                }
            }

            // 2. Check for regular timetable entries happening NOW
            const timetable = await timetableService.getAllTimetableEntries();
            const activeTT = timetable.find(entry => {
                const isToday = entry.dayOfWeek === todayName;
                if (!isToday) return false;

                // Skip if cancelled on this specific date
                const isCancelled = entry.cancelledDates && entry.cancelledDates.some(c => c.date === todayStr);
                if (isCancelled) return false;

                // Check if assigned to this lecturer
                const isAssigned = entry.lecturerId === user.uid || savedCourseIds.includes(entry.courseId);
                if (!isAssigned) return false;

                return isTimeInRange(currentMinutes, `${entry.startTime}-${entry.endTime}`, 15);
            });

            if (activeTT) {
                const matchedCourse = allCourses.find(c => c.id === activeTT.courseId) ||
                    allCourses.find(c => c.code === activeTT.courseCode);

                if (matchedCourse) {
                    setSelectedCourses([matchedCourse]);
                    setSelectedHall(activeTT.hallId || '');
                    if (activeTT.medium) {
                        setSelectedMedium(activeTT.medium);
                    }
                }
            }
        } catch (error) {
            console.error('Auto-fill error:', error);
        }
    };

    const loadData = async () => {
        try {
            setLoading(true);
            const [allCourses, allHalls] = await Promise.all([
                courseService.getAllCourses(),
                hallService.getAllHalls()
            ]);
            setCourses(allCourses);
            setHalls(allHalls);

            // Check for current lecture to auto-fill
            await checkCurrentLecture(allCourses, allHalls);
        } catch (error) {
            Alert.alert('Error', 'Failed to load courses/halls');
        } finally {
            setLoading(false);
        }
    };

    const verifyLocationPermission = async () => {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Denied', 'Location permission is required to start a session.');
            return false;
        }
        return true;
    };

    const handleStartSession = async () => {
        if (selectedCourses.length === 0 || !selectedHall) {
            Alert.alert('Selection Missing', 'Please select at least one course and a hall.');
            return;
        }

        const hasLoc = await verifyLocationPermission();
        if (!hasLoc) return;

        setLoading(true);
        try {
            // GPS WARM-UP & ACCURACY ENFORCEMENT
            let location = null;
            let attempts = 0;
            const MAX_ATTEMPTS = 5;

            while (attempts < MAX_ATTEMPTS) {

                location = await Location.getCurrentPositionAsync({
                    accuracy: Location.Accuracy.BestForNavigation
                });

                // If accuracy is good enough (<50m), break early
                if (location.coords.accuracy && location.coords.accuracy < 50) {

                    break;
                }

                // Otherwise wait a bit and try again to let GPS hardware warm up
                attempts++;
                if (attempts < MAX_ATTEMPTS) {
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }

            if (!location || (location.coords.accuracy && location.coords.accuracy > 100)) {
                Alert.alert(
                    'Weak GPS Signal',
                    `Accuracy is currently too low (${Math.round(location?.coords?.accuracy || 0)}m). Please move near a window or outdoors to get a better satellite lock.`
                );
                setLoading(false);
                return;
            }

            const locData = {
                latitude: location.coords.latitude,
                longitude: location.coords.longitude,
                accuracy: location.coords.accuracy
            };

            const result = await attendanceService.startSession(
                selectedCourses.map(c => c.id),
                selectedHall,
                locData,
                selectedMedium
            );

            setSessionId(result.sessionId);
            setSecret(result.secret);
            setSessionActive(true);
            Alert.alert('Session Started', 'Ask students to scan the QR code.');

        } catch (error) {
            console.error(error);
            Alert.alert('Error', 'Failed to start session. Check console.');
        } finally {
            setLoading(false);
        }
    };

    const handleEndSession = () => {
        // Ideally call a function to close session on backend, but for now just local reset
        Alert.alert(
            'End Session',
            'Are you sure? Students wont be able to scan anymore.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'End',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            if (sessionId) {
                                await attendanceService.endSession(sessionId);
                            }
                        } catch (e) {
                            console.error("Failed to close session remotely", e);
                        } finally {
                            setSessionActive(false);
                            setSecret('');
                            setSessionId('');
                            setQrValue('');
                            setSelectedMedium('EML');
                        }
                    }
                }
            ]
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />
            <LinearGradient
                colors={[THEME.maroon, THEME.maroonDeep]}
                style={styles.header}
            >
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Attendance Session</Text>
            </LinearGradient>

            <ScrollView contentContainerStyle={styles.content}>
                {!sessionActive ? (
                    <View style={styles.formCard}>

                        <Text style={styles.label}>Courses</Text>
                        {selectedCourses.length > 0 && (
                            <View style={styles.selectedCoursesList}>
                                {selectedCourses.map(course => (
                                    <View key={course.id} style={styles.courseChip}>
                                        <Text style={styles.courseChipText}>{course.code}</Text>
                                        <TouchableOpacity onPress={() => toggleCourse(course)}>
                                            <Ionicons name="close-circle" size={20} color={THEME.maroon} />
                                        </TouchableOpacity>
                                    </View>
                                ))}
                            </View>
                        )}
                        <TouchableOpacity
                            style={styles.courseSelectBtn}
                            onPress={() => setShowCoursePicker(true)}
                        >
                            <Ionicons name="search" size={20} color="#666" style={{ marginRight: 10 }} />
                            <Text style={styles.courseSelectBtnText}>
                                {selectedCourses.length > 0
                                    ? `Select More (${selectedCourses.length} selected)`
                                    : 'Search & Select Courses...'}
                            </Text>
                        </TouchableOpacity>

                        <Text style={styles.label}>Select Hall</Text>
                        <View style={styles.pickerWrap}>
                            <Picker
                                selectedValue={selectedHall}
                                onValueChange={(itemValue) => setSelectedHall(itemValue)}
                            >
                                <Picker.Item label="Select Hall..." value="" />
                                {halls.map(h => (
                                    <Picker.Item key={h.id} label={h.name} value={h.id} />
                                ))}
                            </Picker>
                        </View>

                        <Text style={styles.label}>Select Medium</Text>
                        <View style={styles.pickerWrap}>
                            <Picker
                                selectedValue={selectedMedium}
                                onValueChange={(itemValue) => setSelectedMedium(itemValue)}
                            >
                                <Picker.Item label="English Medium (EML)" value="EML" />
                                <Picker.Item label="Sinhala Medium (SML)" value="SML" />
                                <Picker.Item label="Tamil Medium (TML)" value="TML" />
                            </Picker>
                        </View>

                        <TouchableOpacity
                            style={styles.startBtn}
                            onPress={handleStartSession}
                            disabled={loading}
                        >
                            {loading ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                    <ActivityIndicator color="#FFF" />
                                    <Text style={[styles.startBtnText, { fontSize: 14 }]}>Calibrating GPS Accuracy...</Text>
                                </View>
                            ) : (
                                <Text style={styles.startBtnText}>Start Session</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.qrCard}>
                        <Text style={styles.qrTitle}>Scan to Mark Attendance</Text>
                        <Text style={styles.qrSub}>Code refreshes in {timeLeft}s</Text>

                        <View style={styles.qrContainer}>
                            {qrValue ? (
                                <QRCode
                                    value={qrValue}
                                    size={250}
                                    color="black"
                                    backgroundColor="white"
                                />
                            ) : <ActivityIndicator />}
                        </View>

                        <View style={styles.infoRow}>
                            <Ionicons name="location" size={20} color={THEME.maroon} />
                            <Text style={styles.infoText}>Geo-fencing Active</Text>
                        </View>
                        <View style={styles.infoRow}>
                            <Ionicons name="phone-portrait" size={20} color={THEME.maroon} />
                            <Text style={styles.infoText}>Device ID Check Active</Text>
                        </View>

                        <TouchableOpacity
                            style={styles.verifyBtn}
                            onPress={() => navigation.navigate('AttendanceVerification', { sessionId })}
                        >
                            <Ionicons name="shield-checkmark" size={20} color="#FFF" style={{ marginRight: 8 }} />
                            <Text style={styles.verifyBtnText}>Verify Attendance</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.endBtn}
                            onPress={handleEndSession}
                        >
                            <Text style={styles.endBtnText}>End Session</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </ScrollView>

            {/* Searchable Multi-Select Course Picker Modal */}
            <Modal visible={showCoursePicker} animationType="slide" transparent={true}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Select Courses</Text>
                            <TouchableOpacity onPress={() => setShowCoursePicker(false)}>
                                <Ionicons name="close" size={28} color="#333" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.searchBox}>
                            <Ionicons name="search" size={20} color="#999" />
                            <TextInput
                                style={styles.searchInput}
                                placeholder="Search by code or name..."
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                autoCapitalize="none"
                            />
                            {searchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setSearchQuery('')}>
                                    <Ionicons name="close-circle" size={20} color="#999" />
                                </TouchableOpacity>
                            )}
                        </View>

                        <FlatList
                            data={filteredCourses}
                            keyExtractor={(item) => item.id}
                            renderItem={({ item }) => {
                                const isSelected = selectedCourses.some(c => c.id === item.id);
                                return (
                                    <TouchableOpacity
                                        style={[styles.courseItem, isSelected && styles.courseItemActive]}
                                        onPress={() => toggleCourse(item)}
                                    >
                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.courseItemCode, isSelected && styles.textWhite]}>{item.code}</Text>
                                            <Text style={[styles.courseItemName, isSelected && styles.textWhite]} numberOfLines={1}>{item.name}</Text>
                                        </View>
                                        {isSelected && <Ionicons name="checkmark-circle" size={24} color="#FFF" />}
                                    </TouchableOpacity>
                                );
                            }}
                            ListEmptyComponent={
                                <View style={styles.emptyContainer}>
                                    <Ionicons name="search-outline" size={50} color="#DDD" />
                                    <Text style={styles.emptyText}>No courses found matching your search.</Text>
                                </View>
                            }
                        />

                        <TouchableOpacity
                            style={styles.doneBtn}
                            onPress={() => setShowCoursePicker(false)}
                        >
                            <Text style={styles.doneBtnText}>Done ({selectedCourses.length} selected)</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F5' },
    header: {
        paddingTop: 50,
        paddingBottom: 20,
        paddingHorizontal: 20,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 4
    },
    backBtn: { marginRight: 15 },
    headerTitle: {
        fontSize: 20,
        color: '#FFF',
        fontWeight: 'bold'
    },
    content: { padding: 20 },
    formCard: {
        backgroundColor: '#FFF',
        borderRadius: 15,
        padding: 20,
        elevation: 3,
    },
    label: {
        fontSize: 16,
        fontWeight: '600',
        color: '#333',
        marginBottom: 8,
        marginTop: 10
    },
    pickerWrap: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        marginBottom: 15
    },
    startBtn: {
        backgroundColor: THEME.maroon,
        borderRadius: 12,
        paddingVertical: 15,
        alignItems: 'center',
        marginTop: 20,
        shadowColor: THEME.maroon,
        shadowOpacity: 0.3,
        shadowRadius: 5,
        elevation: 5
    },
    startBtnText: {
        color: '#FFF',
        fontSize: 18,
        fontWeight: 'bold'
    },
    qrCard: {
        backgroundColor: '#FFF',
        borderRadius: 20,
        padding: 30,
        alignItems: 'center',
        elevation: 5
    },
    qrTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        color: THEME.maroon,
        marginBottom: 5
    },
    qrSub: {
        fontSize: 14,
        color: '#666',
        marginBottom: 20
    },
    qrContainer: {
        padding: 10,
        backgroundColor: '#FFF',
        borderRadius: 10,
        elevation: 2,
        marginBottom: 20
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 5
    },
    infoText: {
        marginLeft: 8,
        color: '#444',
        fontSize: 14
    },
    endBtn: {
        marginTop: 30,
        backgroundColor: '#D32F2F',
        paddingVertical: 12,
        paddingHorizontal: 40,
        borderRadius: 30
    },
    endBtnText: {
        color: '#FFF',
        fontWeight: '600',
        fontSize: 16
    },
    verifyBtn: {
        marginTop: 15,
        backgroundColor: '#8E44AD',
        paddingVertical: 12,
        paddingHorizontal: 30,
        borderRadius: 30,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center'
    },
    verifyBtnText: {
        color: '#FFF',
        fontWeight: '700',
        fontSize: 16
    },
    // New Styles
    selectedCoursesList: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 10
    },
    courseChip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF0F0',
        borderWidth: 1,
        borderColor: THEME.maroon,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 20,
        gap: 5
    },
    courseChipText: {
        color: THEME.maroon,
        fontWeight: 'bold',
        fontSize: 12
    },
    courseSelectBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: '#999',
        borderRadius: 10,
        padding: 12,
        backgroundColor: '#FCFCFC',
        marginBottom: 15
    },
    courseSelectBtnText: {
        color: '#666',
        fontSize: 14
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'flex-end'
    },
    modalContent: {
        backgroundColor: '#FFF',
        borderTopLeftRadius: 25,
        borderTopRightRadius: 25,
        padding: 20,
        height: '80%'
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#333'
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F5F5F5',
        borderRadius: 12,
        paddingHorizontal: 15,
        marginBottom: 20
    },
    searchInput: {
        flex: 1,
        paddingVertical: 12,
        paddingHorizontal: 10,
        fontSize: 16,
        color: '#333'
    },
    courseItem: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
        borderRadius: 12,
        marginBottom: 10,
        backgroundColor: '#F9F9F9',
        borderWidth: 1,
        borderColor: '#EEE'
    },
    courseItemActive: {
        backgroundColor: THEME.maroon,
        borderColor: THEME.maroon
    },
    courseItemCode: {
        fontSize: 16,
        fontWeight: 'bold',
        color: THEME.maroon,
        marginBottom: 2
    },
    courseItemName: {
        fontSize: 14,
        color: '#666'
    },
    textWhite: {
        color: '#FFF'
    },
    emptyContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 50
    },
    emptyText: {
        marginTop: 10,
        color: '#999',
        textAlign: 'center'
    },
    doneBtn: {
        backgroundColor: THEME.maroon,
        paddingVertical: 15,
        borderRadius: 12,
        alignItems: 'center',
        marginTop: 10
    },
    doneBtnText: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: 'bold'
    }
});
