import React, { useEffect, useState, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    StatusBar as RNStatusBar,
    Animated,
    ActivityIndicator,
    Platform,
    Dimensions
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../constants/Theme';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import {
    hallService,
    timetableService,
    bookingService,
    miscService
} from '../services/firestoreService';

const { width } = Dimensions.get('window');

// Calculates width for 3 columns:
// Total screen width minus total horizontal padding (20*2 = 40) and column gaps (6 * 2 = 12)
const COLUMN_WIDTH = (width - 52) / 3;

export default function VenueAvailabilityScreen() {
    const navigation = useNavigation();
    const [departments, setDepartments] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [selectedDept, setSelectedDept] = useState('All');
    const [availableHalls, setAvailableHalls] = useState([]);
    const [loading, setLoading] = useState(true);

    const hallCategories = ['All', 'Lecture Hall', 'Main Hall', 'Auditorium', 'Lab', 'Exam Hall'];
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.1, duration: 2500, useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1, duration: 2500, useNativeDriver: true })
            ])
        ).start();

        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true
        }).start();

        fetchHallAvailability();
    }, []);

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

    const fetchHallAvailability = async () => {
        try {
            setLoading(true);
            const today = new Date();
            const dateStr = today.toISOString().split('T')[0];
            const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const dayName = days[today.getDay()];
            const currentMinutes = today.getHours() * 60 + today.getMinutes();

            const [hallsData, allEntries, todayBooks, depts] = await Promise.all([
                hallService.getAllHalls(),
                timetableService.getAllTimetableEntries(),
                bookingService.getBookingsByDay(dayName, dateStr),
                miscService.getDepartments()
            ]);

            setDepartments(depts);

            const processedHalls = hallsData.map(hall => {
                const hallEntries = allEntries.filter(e => e.hallId === hall.id && e.dayOfWeek === dayName);
                const currentLecture = hallEntries.find(e => {
                    const start = parseTimeToMinutes(e.startTime);
                    const end = parseTimeToMinutes(e.endTime);
                    const isCancelled = e.cancelledDates && e.cancelledDates.some(c => c.date === dateStr);
                    return !isCancelled && currentMinutes >= start && currentMinutes < end;
                });

                const hallBookings = todayBooks.filter(b => b.hallId === hall.id && b.status !== 'cancelled');
                const currentBooking = hallBookings.find(b => {
                    const start = parseTimeToMinutes(b.startTime);
                    const end = parseTimeToMinutes(b.endTime);
                    return currentMinutes >= start && currentMinutes < end;
                });

                const isAvailable = !currentLecture && !currentBooking;
                let availableUntil = 'End of day';

                if (isAvailable) {
                    const futureEvents = [];
                    hallEntries.forEach(e => {
                        const start = parseTimeToMinutes(e.startTime);
                        const isCancelled = e.cancelledDates && e.cancelledDates.some(c => c.date === dateStr);
                        if (!isCancelled && start > currentMinutes) futureEvents.push({ time: e.startTime, minutes: start });
                    });
                    hallBookings.forEach(b => {
                        const start = parseTimeToMinutes(b.startTime);
                        if (start > currentMinutes) futureEvents.push({ time: b.startTime, minutes: start });
                    });

                    if (futureEvents.length > 0) {
                        futureEvents.sort((a, b) => a.minutes - b.minutes);
                        availableUntil = futureEvents[0].time;
                    }
                }

                return {
                    ...hall,
                    isAvailable,
                    availableUntil
                };
            });

            setAvailableHalls(processedHalls);
        } catch (error) {
            console.error("Error fetching hall availability:", error);
        } finally {
            setLoading(false);
        }
    };

    const getCategoryKey = (catStr) => {
        if (catStr === 'Lecture Hall') return 'lecture';
        if (catStr === 'Auditorium') return 'auditorium';
        if (catStr === 'Lab') return 'lab';
        if (catStr === 'Exam Hall') return 'exam';
        if (catStr === 'Main Hall') return 'main';
        return catStr.toLowerCase();
    };

    const filteredHalls = availableHalls
        .filter(h => h.isAvailable)
        .filter(h => {
            if (selectedCategory === 'All') return true;
            const targetKey = getCategoryKey(selectedCategory);
            if (h.type && h.type === selectedCategory) return true;
            if (h.types && Array.isArray(h.types) && h.types.includes(targetKey)) return true;
            return false;
        })
        .filter(h => selectedDept === 'All' || h.departmentId === selectedDept);

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />

            {/* Premium Header Gradient */}
            <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#FFF" />
                    </TouchableOpacity>
                    <View style={styles.titleContainer}>
                        <Text style={styles.headerTitle}>Facility Radar</Text>
                        <Text style={styles.headerSubtitle}>Real-time campus venue availability</Text>
                    </View>
                    <View style={styles.pulseBox}>
                        <Animated.View style={[styles.pulse, { transform: [{ scale: pulseAnim }] }]} />
                        <Text style={styles.liveText}>LIVE</Text>
                    </View>
                </View>

                {/* Compact Stats Dashboard */}
                <View style={styles.statsContainer}>
                    <View style={styles.statBox}>
                        <Text style={styles.statVal}>{availableHalls.length}</Text>
                        <Text style={styles.statLbl}>Total Venues</Text>
                    </View>
                    <View style={[styles.statBox, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
                        <Text style={[styles.statVal, { color: '#81C784' }]}>{filteredHalls.length}</Text>
                        <Text style={styles.statLbl}>Available Now</Text>
                    </View>
                    <View style={styles.statBox}>
                        <Text style={[styles.statVal, { color: '#FFD700' }]}>
                            {filteredHalls.filter(h => h.type === 'Lecture Hall' || (h.types && h.types.includes('lecture'))).length}
                        </Text>
                        <Text style={styles.statLbl}>Lecture Halls</Text>
                    </View>
                </View>

                {/* Filter Tags */}
                <View style={styles.filterSection}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
                        {hallCategories.map(cat => (
                            <TouchableOpacity
                                key={cat}
                                style={[styles.categoryChip, selectedCategory === cat && styles.activeChip]}
                                onPress={() => setSelectedCategory(cat)}
                            >
                                <Text style={[styles.chipText, selectedCategory === cat && styles.activeChipText]}>{cat}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.filterScroll, { marginTop: 8 }]}>
                        <TouchableOpacity
                            style={[styles.categoryChip, selectedDept === 'All' && styles.activeChipDept]}
                            onPress={() => setSelectedDept('All')}
                        >
                            <Text style={[styles.chipText, selectedDept === 'All' && styles.activeChipText]}>All Departments</Text>
                        </TouchableOpacity>
                        {departments.map(dept => (
                            <TouchableOpacity
                                key={dept.id}
                                style={[styles.categoryChip, selectedDept === dept.id && styles.activeChipDept]}
                                onPress={() => setSelectedDept(dept.id)}
                            >
                                <Text style={[styles.chipText, selectedDept === dept.id && styles.activeChipText]}>{dept.name}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </View>
            </LinearGradient>

            <Animated.ScrollView
                style={[styles.content, { opacity: fadeAnim }]}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                {loading ? (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator size="large" color="#7B1113" />
                        <Text style={styles.loadingText}>Scanning Facility Registry...</Text>
                    </View>
                ) : filteredHalls.length > 0 ? (
                    <View style={styles.grid}>
                        {filteredHalls.map(venue => {
                            const formattedTime = venue.availableUntil === 'End of day' 
                                ? 'Rest of Day' 
                                : `Till ${venue.availableUntil}`;

                            const categoryLabel = venue.type 
                                ? venue.type.replace('Hall', '').trim()
                                : (venue.types && venue.types.includes('lecture') ? 'Lecture' : 'Venue');

                            return (
                                <TouchableOpacity
                                    key={venue.id}
                                    style={styles.venueCard}
                                    activeOpacity={0.9}
                                    onPress={() => navigation.navigate('HallDetails', { hallId: venue.id })}
                                >
                                    {/* Compact Badges Row */}
                                    <View style={styles.cardHeader}>
                                        <View style={styles.typeBadge}>
                                            <Text style={styles.typeText} numberOfLines={1}>
                                                {categoryLabel.toUpperCase()}
                                            </Text>
                                        </View>
                                        <View style={styles.greenDot} />
                                    </View>

                                    {/* Bold Venue Title */}
                                    <Text style={styles.venueName} numberOfLines={1}>{venue.name}</Text>

                                    {/* Muted Dept/Location */}
                                    <Text style={styles.infoText} numberOfLines={1}>
                                        {departments.find(d => d.id === venue.departmentId)?.name || 'General Access'}
                                    </Text>

                                    {/* Light Availability Pill */}
                                    <LinearGradient
                                        colors={['#E8F5E9', '#C8E6C9']}
                                        style={styles.timeBanner}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 1 }}
                                    >
                                        <Ionicons name="time" size={10} color="#2E7D32" />
                                        <Text style={styles.timeText} numberOfLines={1}>
                                            {formattedTime}
                                        </Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                ) : (
                    <View style={styles.emptyContainer}>
                        <View style={styles.emptyIconBg}>
                            <Ionicons name="location-outline" size={44} color="#94A3B8" />
                        </View>
                        <Text style={styles.emptyTitle}>No Venues Available</Text>
                        <Text style={styles.emptySubtitle}>All facilities are currently occupied or scheduled.</Text>
                        <TouchableOpacity
                            style={styles.resetBtn}
                            onPress={() => { setSelectedCategory('All'); setSelectedDept('All'); }}
                        >
                            <Text style={styles.resetText}>Clear All Filters</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </Animated.ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8F9FA' },
    header: {
        paddingTop: Platform.OS === 'ios' ? 50 : 40,
        paddingBottom: 25,
        paddingHorizontal: 20,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
        elevation: 6,
        shadowColor: '#7B1113',
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
    },
    headerTop: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 15,
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.15)',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    titleContainer: {
        flex: 1,
    },
    headerTitle: {
        color: '#FFF',
        fontSize: 20,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    headerSubtitle: {
        color: 'rgba(255,255,255,0.7)',
        fontSize: 10,
        fontWeight: '700',
        marginTop: 2,
    },
    pulseBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.15)',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 10,
    },
    pulse: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#4CAF50',
        marginRight: 6,
    },
    liveText: {
        color: '#FFF',
        fontSize: 9,
        fontWeight: '900',
    },

    // Stats Dashboard inside Header
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: 'rgba(0,0,0,0.22)',
        borderRadius: 16,
        paddingVertical: 10,
        marginTop: 15,
        marginBottom: 15,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
    },
    statVal: {
        fontSize: 18,
        fontWeight: '900',
        color: '#FFF',
    },
    statLbl: {
        fontSize: 9,
        color: 'rgba(255,255,255,0.6)',
        marginTop: 2,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },

    filterSection: {
        marginTop: 5,
    },
    filterScroll: { paddingRight: 20 },
    categoryChip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.1)',
        marginRight: 8,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
    },
    activeChip: {
        backgroundColor: '#D4AF37',
        borderColor: '#D4AF37',
    },
    activeChipDept: {
        backgroundColor: '#FFF',
        borderColor: '#FFF',
    },
    chipText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#FFF',
    },
    activeChipText: {
        color: '#7B1113',
    },
    content: { flex: 1 },
    scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 50 },
    
    // Grid representing Three Columns
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },

    // Compact 3-Column Card
    venueCard: {
        width: COLUMN_WIDTH,
        backgroundColor: '#FFF',
        borderRadius: 18,
        padding: 10,
        marginBottom: 10,
        elevation: 3,
        shadowColor: '#7B1113',
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        borderWidth: 1,
        borderColor: 'rgba(123, 17, 19, 0.05)',
        justifyContent: 'space-between',
        height: 125, // Uniform height for perfect alignment
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },
    typeBadge: {
        backgroundColor: '#F1F5F9',
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 6,
        maxWidth: COLUMN_WIDTH - 24,
    },
    typeText: {
        fontSize: 7,
        color: '#475569',
        fontWeight: '900',
    },
    greenDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#4CAF50',
    },
    venueName: {
        fontSize: 13,
        fontWeight: '900',
        color: '#1E293B',
        marginBottom: 2,
    },
    infoText: {
        fontSize: 8,
        color: '#64748B',
        fontWeight: '700',
        marginBottom: 8,
    },
    timeBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderRadius: 8,
        gap: 4,
        alignSelf: 'stretch',
    },
    timeText: {
        fontSize: 8,
        fontWeight: '900',
        color: '#1B5E20',
        flex: 1,
    },
    loadingContainer: {
        paddingTop: 100,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadingText: {
        marginTop: 15,
        color: '#666',
        fontWeight: 'bold',
        fontSize: 14,
    },
    emptyContainer: {
        alignItems: 'center',
        paddingTop: 60,
    },
    emptyIconBg: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 15,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: '900',
        color: '#333',
        marginBottom: 6,
    },
    emptySubtitle: {
        fontSize: 12,
        color: '#64748B',
        textAlign: 'center',
        paddingHorizontal: 30,
        lineHeight: 18,
        marginBottom: 20,
    },
    resetBtn: {
        backgroundColor: '#7B1113',
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 12,
    },
    resetText: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 13,
    }
});
