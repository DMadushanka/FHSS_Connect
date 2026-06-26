import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    FlatList,
    Dimensions,
    RefreshControl,
    Animated,
    Easing,
    TextInput,
    Platform,
    ScrollView,
    StatusBar as RNStatusBar
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import {
    bookingService,
    hallService
} from '../services/firestoreService';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const normalizeStatus = (status) => {
    const s = (status || '').toString().toLowerCase();
    if (s.includes('approv')) return 'approved';
    if (s.includes('pend')) return 'pending';
    if (s.includes('reject') || s.includes('cancel')) return 'rejected';
    return 'unknown';
};

const getStatusColor = (status) => {
    const n = normalizeStatus(status);
    if (n === 'approved') return '#2E7D32'; // Premium Green
    if (n === 'pending') return '#E65100'; // Amber/Gold
    if (n === 'rejected') return '#C62828'; // Crimson Red
    return '#475569'; // Slate Grey
};

const getStatusBadgeBg = (status) => {
    const n = normalizeStatus(status);
    if (n === 'approved') return 'rgba(46, 125, 50, 0.08)';
    if (n === 'pending') return 'rgba(230, 81, 0, 0.08)';
    if (n === 'rejected') return 'rgba(198, 40, 40, 0.08)';
    return 'rgba(71, 85, 105, 0.08)';
};

const getStatusIconName = (status) => {
    const n = normalizeStatus(status);
    if (n === 'approved') return 'checkmark-circle';
    if (n === 'pending') return 'time';
    if (n === 'rejected') return 'close-circle';
    return 'help-circle';
};

const FilterChip = ({ filter, label, isActive, onSelect }) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;

    const handlePress = () => {
        Animated.sequence([
            Animated.timing(scaleAnim, { toValue: 0.95, duration: 80, useNativeDriver: true }),
            Animated.timing(scaleAnim, { toValue: 1, duration: 80, useNativeDriver: true }),
        ]).start();
        onSelect(filter);
    };

    return (
        <TouchableOpacity
            onPress={handlePress}
            activeOpacity={0.8}
        >
            <Animated.View style={[
                styles.filterChip, 
                isActive && styles.filterChipActive,
                { transform: [{ scale: scaleAnim }] }
            ]}>
                <Text style={[styles.filterText, isActive && styles.filterTextActive]}>
                    {label}
                </Text>
            </Animated.View>
        </TouchableOpacity>
    );
};

const BookingCard = ({ item, index, navigation }) => {
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const translateY = useRef(new Animated.Value(15)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 350,
                delay: Math.min(index * 40, 500),
                useNativeDriver: true,
            }),
            Animated.timing(translateY, {
                toValue: 0,
                duration: 350,
                delay: Math.min(index * 40, 500),
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
        ]).start();
    }, []);

    const statusColor = getStatusColor(item.status);
    const badgeBg = getStatusBadgeBg(item.status);

    return (
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY }] }}>
            <TouchableOpacity
                style={styles.card}
                onPress={() => navigation.navigate('BookingDetail', { booking: item })}
                activeOpacity={0.9}
            >
                <View style={[styles.cardStatusStrip, { backgroundColor: statusColor }]} />
                <View style={styles.cardContent}>
                    <View style={styles.cardHeader}>
                        <Text style={styles.hallName} numberOfLines={1}>{item.hallName}</Text>
                        <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
                            <Ionicons name={getStatusIconName(item.status)} size={11} color={statusColor} />
                            <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                                {normalizeStatus(item.status).toUpperCase()}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.cardInfoContainer}>
                        <View style={styles.cardRow}>
                            <Ionicons name="person-circle-outline" size={15} color="#64748B" style={styles.icon} />
                            <Text style={styles.cardText} numberOfLines={1}>{item.userEmail}</Text>
                        </View>
                        <View style={styles.cardRow}>
                            <Ionicons name="calendar-outline" size={14} color="#64748B" style={styles.icon} />
                            <Text style={styles.cardText}>{item.date}</Text>
                            <View style={styles.separatorDot} />
                            <Ionicons name="time-outline" size={14} color="#64748B" style={styles.icon} />
                            <Text style={styles.cardText}>{item.timeSlot}</Text>
                        </View>
                    </View>

                    <View style={styles.cardFooter}>
                        <Text style={styles.tapToView}>Review Request Detail</Text>
                        <Ionicons name="arrow-forward-outline" size={14} color="#7B1113" />
                    </View>
                </View>
            </TouchableOpacity>
        </Animated.View>
    );
};

const ManageBookingsScreen = () => {
    const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
    const [bookings, setBookings] = useState([]);
    const [filteredBookings, setFilteredBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [selectedFilter, setSelectedFilter] = useState('all');
    const [searchText, setSearchText] = useState('');
    const [userDeptId, setUserDeptId] = useState(null);
    const [isDeptAdmin, setIsDeptAdmin] = useState(false);
    const [isSearchFocused, setIsSearchFocused] = useState(false);

    const navigation = useNavigation();

    useEffect(() => {
        loadBookings();
    }, []);

    useEffect(() => {
        applyFilter();
    }, [bookings, selectedFilter, searchText]);

    const calculateStats = (data) => {
        const s = { pending: 0, approved: 0, rejected: 0, total: data.length };
        data.forEach(b => {
            const ns = normalizeStatus(b.status);
            if (s[ns] !== undefined) s[ns]++;
        });
        setStats(s);
    };

    const loadBookings = async () => {
        try {
            setLoading(true);
            const currentUser = authService.getCurrentUser();
            if (!currentUser) throw new Error('Not authenticated');

            const profile = await authService.getUserProfile(currentUser.uid);
            let deptId = null;
            
            if (profile && profile.role === 'Department_Admin') {
                setIsDeptAdmin(true);
                deptId = profile.departmentId;
                setUserDeptId(deptId);
                
                if (!deptId) {
                    setBookings([]);
                    calculateStats([]);
                    return;
                }
            }

            const [allBookings, allHalls] = await Promise.all([
                bookingService.getAllBookings(),
                hallService.getAllHalls()
            ]);
            
            let filteredByDept = allBookings;
            
            if (profile && profile.role === 'Department_Admin') {
                setIsDeptAdmin(true);
                const deptId = profile.departmentId;
                setUserDeptId(deptId);
                
                if (deptId) {
                    const deptHallIds = allHalls
                        .filter(h => h.departmentId === deptId)
                        .map(h => h.id);

                    filteredByDept = allBookings.filter(b => 
                        b.departmentId === deptId || 
                        deptHallIds.includes(b.hallId)
                    );
                } else {
                    filteredByDept = [];
                }
            }

            filteredByDept.sort((a, b) => new Date(b.date) - new Date(a.date));
            setBookings(filteredByDept);
            calculateStats(filteredByDept);
        } catch (error) {
            console.error('Error loading bookings:', error);
            Alert.alert('Error', 'Failed to load bookings.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const onRefresh = () => {
        setRefreshing(true);
        loadBookings();
    };

    const applyFilter = () => {
        let filtered = bookings;

        if (selectedFilter && selectedFilter !== 'all') {
            filtered = filtered.filter(b => normalizeStatus(b.status) === selectedFilter);
        }

        if (searchText) {
            const lowText = searchText.toLowerCase();
            filtered = filtered.filter(b =>
                (b.hallName || '').toLowerCase().includes(lowText) ||
                (b.userEmail || '').toLowerCase().includes(lowText)
            );
        }

        setFilteredBookings(filtered);
    };

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#7B1113" />
                <Text style={styles.loadingText}>Synchronizing booking requests...</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />
            
            {/* Curved Premium Header Gradient */}
            <LinearGradient
                colors={['#7B1113', '#4a080a']}
                style={styles.header}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
            >
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                        <Ionicons name="arrow-back" size={24} color="#fff" />
                    </TouchableOpacity>
                    
                    <View style={styles.headerTitleContainer}>
                        <Text style={styles.headerTitle}>Booking Review Board</Text>
                        <Text style={styles.headerSubtitle}>
                            {isDeptAdmin ? 'Department Registry' : 'Official Administration Terminal'}
                        </Text>
                    </View>
                    
                    <View style={styles.activePulse}>
                        <View style={styles.pulseDot} />
                        <Text style={styles.activeText}>Live</Text>
                    </View>
                </View>

                {/* Dashboard Metrics Horizontal Row */}
                <View style={styles.statsContainer}>
                    <View style={styles.statBox}>
                        <View style={[styles.statIconBadge, { backgroundColor: 'rgba(230, 81, 0, 0.12)' }]}>
                            <Ionicons name="time" size={14} color="#E65100" />
                        </View>
                        <Text style={styles.statVal}>{stats.pending}</Text>
                        <Text style={styles.statLbl}>Pending</Text>
                    </View>
                    <View style={[styles.statBox, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
                        <View style={[styles.statIconBadge, { backgroundColor: 'rgba(46, 125, 50, 0.12)' }]}>
                            <Ionicons name="checkmark-circle" size={14} color="#2E7D32" />
                        </View>
                        <Text style={styles.statVal}>{stats.approved}</Text>
                        <Text style={styles.statLbl}>Approved</Text>
                    </View>
                    <View style={[styles.statBox, { borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
                        <View style={[styles.statIconBadge, { backgroundColor: 'rgba(198, 40, 40, 0.12)' }]}>
                            <Ionicons name="close-circle" size={14} color="#C62828" />
                        </View>
                        <Text style={styles.statVal}>{stats.rejected}</Text>
                        <Text style={styles.statLbl}>Rejected</Text>
                    </View>
                    <View style={styles.statBox}>
                        <View style={[styles.statIconBadge, { backgroundColor: 'rgba(123, 17, 19, 0.12)' }]}>
                            <Ionicons name="layers" size={14} color="#7B1113" />
                        </View>
                        <Text style={styles.statVal}>{stats.total}</Text>
                        <Text style={styles.statLbl}>Total Requests</Text>
                    </View>
                </View>
            </LinearGradient>

            {/* Sticky Search & Tab Filters */}
            <View style={styles.searchFilterWrapper}>
                <View style={[
                    styles.searchContainer,
                    isSearchFocused && styles.searchContainerFocused
                ]}>
                    <Ionicons name="search" size={18} color="#999" style={styles.searchIcon} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search by hall or requester email..."
                        value={searchText}
                        onChangeText={setSearchText}
                        placeholderTextColor="#999"
                        onFocus={() => setIsSearchFocused(true)}
                        onBlur={() => setIsSearchFocused(false)}
                    />
                    {searchText !== '' && (
                        <TouchableOpacity onPress={() => setSearchText('')}>
                            <Ionicons name="close-circle" size={18} color="#999" />
                        </TouchableOpacity>
                    )}
                </View>

                {/* Filter Chips Horizontal Panel */}
                <View style={styles.filterContainer}>
                    <FilterChip filter="all" label={`All (${bookings.length})`} isActive={selectedFilter === 'all'} onSelect={setSelectedFilter} />
                    <FilterChip filter="pending" label={`Pending (${stats.pending})`} isActive={selectedFilter === 'pending'} onSelect={setSelectedFilter} />
                    <FilterChip filter="approved" label={`Approved (${stats.approved})`} isActive={selectedFilter === 'approved'} onSelect={setSelectedFilter} />
                    <FilterChip filter="rejected" label={`Rejected (${stats.rejected})`} isActive={selectedFilter === 'rejected'} onSelect={setSelectedFilter} />
                </View>

                <View style={styles.listHeaderRow}>
                    <Ionicons name="list" size={14} color="#64748B" />
                    <Text style={styles.listTitle}>
                        {filteredBookings.length} REQUESTS RETRIEVED
                    </Text>
                </View>
            </View>

            {/* Main FlatList Container */}
            <View style={styles.contentContainer}>
                <FlatList
                    data={filteredBookings}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item, index }) => (
                        <BookingCard 
                            item={item} 
                            index={index} 
                            navigation={navigation}
                        />
                    )}
                    refreshControl={
                        <RefreshControl 
                            refreshing={refreshing} 
                            onRefresh={onRefresh} 
                            colors={['#7B1113']} 
                            tintColor="#7B1113"
                        />
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyState}>
                            <Ionicons name="document-text-outline" size={54} color="#CBD5E1" />
                            <Text style={styles.emptyText}>No requests match these parameters.</Text>
                            <Text style={styles.emptySubText}>Pull down to refresh the server state.</Text>
                        </View>
                    }
                    contentContainerStyle={{ paddingBottom: 60 }}
                    showsVerticalScrollIndicator={false}
                />
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8F9FA',
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F8F9FA',
    },
    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: '#64748B',
        fontWeight: 'bold',
    },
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
        marginBottom: 20,
    },
    backButton: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.15)',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15,
    },
    headerTitleContainer: {
        flex: 1,
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: '900',
        color: '#fff',
        letterSpacing: 0.5,
    },
    headerSubtitle: {
        fontSize: 10,
        color: 'rgba(255,255,255,0.7)',
        fontWeight: '700',
        marginTop: 3,
    },
    activePulse: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(76, 175, 80, 0.15)',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 20,
    },
    pulseDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#4CAF50',
        marginRight: 6,
    },
    activeText: {
        fontSize: 9,
        color: '#4CAF50',
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },

    // Stats Grid inside Header
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: 'rgba(0,0,0,0.25)',
        borderRadius: 18,
        paddingVertical: 12,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statIconBadge: {
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 4,
    },
    statVal: {
        fontSize: 16,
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

    // Sticky search/filter wrapper
    searchFilterWrapper: {
        backgroundColor: '#F8F9FA',
        paddingHorizontal: 20,
        paddingTop: 15,
        paddingBottom: 8,
    },
    searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 15,
        paddingHorizontal: 15,
        height: 46,
        borderWidth: 1,
        borderColor: '#EAEAEA',
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.04,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
    },
    searchContainerFocused: {
        borderColor: '#7B1113',
    },
    searchIcon: {
        marginRight: 10,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: '#333',
        fontWeight: '500',
    },

    filterContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 12,
    },
    filterChip: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#EAEAEA',
    },
    filterChipActive: {
        backgroundColor: '#7B1113',
        borderColor: '#7B1113',
    },
    filterText: {
        fontSize: 11,
        color: '#666',
        fontWeight: '700',
    },
    filterTextActive: {
        color: '#FFFFFF',
    },

    listHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 15,
        paddingLeft: 4,
        gap: 5,
    },
    listTitle: {
        fontSize: 10,
        color: '#64748B',
        fontWeight: '900',
        letterSpacing: 0.5,
    },

    contentContainer: {
        flex: 1,
        paddingHorizontal: 20,
        paddingTop: 5,
    },

    // Card Styling
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        marginBottom: 16,
        flexDirection: 'row',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(123, 17, 19, 0.06)',
        shadowColor: '#7B1113',
        shadowOpacity: 0.06,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 3,
    },
    cardStatusStrip: {
        width: 5,
        height: '100%',
    },
    cardContent: {
        flex: 1,
        padding: 16,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    hallName: {
        fontSize: 16,
        fontWeight: '800',
        color: '#333',
        flex: 1,
        marginRight: 8,
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 20,
        gap: 4,
    },
    statusBadgeText: {
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 0.3,
    },
    cardInfoContainer: {
        gap: 6,
    },
    cardRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    icon: {
        marginRight: 6,
    },
    cardText: {
        fontSize: 12,
        color: '#555',
        fontWeight: '600',
    },
    separatorDot: {
        width: 4,
        height: 4,
        borderRadius: 2,
        backgroundColor: '#CBD5E1',
        marginHorizontal: 8,
    },
    cardFooter: {
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: '#F1F3F5',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    tapToView: {
        fontSize: 11,
        color: '#7B1113',
        fontWeight: '800',
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
    },
    emptyText: {
        marginTop: 10,
        color: '#666',
        fontSize: 15,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    emptySubText: {
        color: '#999',
        fontSize: 12,
        marginTop: 4,
        textAlign: 'center',
    },
});

export default ManageBookingsScreen;
