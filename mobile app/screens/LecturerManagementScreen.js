import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    RefreshControl,
    StatusBar,
    Modal,
    TextInput,
    Platform,
    KeyboardAvoidingView
} from 'react-native';
import { authService } from '../services/authService';
import { db } from '../config/firebase';
import { collection, query, where, getDocs, doc, updateDoc, serverTimestamp, orderBy } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../constants/Theme';
import { LinearGradient } from 'expo-linear-gradient';

export default function LecturerManagementScreen({ navigation }) {
    const [lecturers, setLecturers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [processing, setProcessing] = useState(null); // ID of lecturer being processed
    const [allCourses, setAllCourses] = useState([]);
    const [isCourseModalVisible, setIsCourseModalVisible] = useState(false);
    const [selectedLecturer, setSelectedLecturer] = useState(null);
    const [selectedCoursesForLecturer, setSelectedCoursesForLecturer] = useState([]);
    const [selectedMediumsForLecturer, setSelectedMediumsForLecturer] = useState({});
    const [courseSearchQuery, setCourseSearchQuery] = useState('');
    
    // UI Enhancements
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'pending' | 'verified'

    useEffect(() => {
        fetchLecturers();
    }, []);

    const fetchLecturers = async () => {
        try {
            setLoading(true);

            const currentUser = authService.getCurrentUser();
            let role = 'student';
            let profile = null;
            if (currentUser) {
                role = await authService.getUserRole(currentUser.uid);
                profile = await authService.getUserProfile(currentUser.uid);
            }

            const q = query(collection(db, 'users'));
            const [usersSnapshot, coursesSnapshot] = await Promise.all([
                getDocs(q),
                getDocs(query(collection(db, 'courses'), orderBy('code')))
            ]);

            let data = usersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
                .filter(u => u.role === 'lecturer' || (u.lecturerDetails && Object.keys(u.lecturerDetails).length > 0));
            let coursesData = coursesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            // If department admin, filter by department boundaries
            if (role === 'Department_Admin' && profile) {
                const targetDeptId = profile.departmentId;
                const targetDeptName = (profile.department || profile.departmentName || '').toLowerCase().trim();

                data = data.filter(l => 
                    l.departmentId === targetDeptId ||
                    (l.department || '').toLowerCase().trim() === targetDeptName ||
                    (l.lecturerDetails?.department || '').toLowerCase().trim() === targetDeptName
                );

                coursesData = coursesData.filter(c => c.departmentId === targetDeptId);
            }

            // Sort: Pending first, then verified
            data.sort((a, b) => {
                if (a.isVerified === b.isVerified) return 0;
                return a.isVerified ? 1 : -1;
            });

            setLecturers(data);
            setAllCourses(coursesData);
        } catch (error) {
            console.error('Error fetching data:', error);
            Alert.alert('Error', 'Failed to load lecturers or courses.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const handleVerify = async (lecturer) => {
        Alert.alert(
            'Confirm Verification 🎓',
            `Are you sure you want to verify ${lecturer.name}? They will gain full access to the Lecturer Console.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Verify Access',
                    onPress: async () => {
                        try {
                            setProcessing(lecturer.id);
                            const currentRoles = lecturer.roles || (lecturer.role ? [lecturer.role] : []) || [];
                            const newRoles = [...new Set([...currentRoles, 'Lecturer'])];
                            
                            await updateDoc(doc(db, 'users', lecturer.id), {
                                isVerified: true,
                                roles: newRoles,
                                updatedAt: serverTimestamp()
                            });
                            Alert.alert('Access Granted 🎉', `${lecturer.name} has been verified as a lecturer.`);
                            fetchLecturers(); // Refresh list
                        } catch (error) {
                            Alert.alert('Error', 'Failed to verify lecturer.');
                        } finally {
                            setProcessing(null);
                        }
                    }
                }
            ]
        );
    };

    const handleRevoke = async (lecturer) => {
        Alert.alert(
            'Revoke Verification ⚠️',
            `This will restrict ${lecturer.name}'s access immediately. Continue?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Revoke Access',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setProcessing(lecturer.id);
                            await updateDoc(doc(db, 'users', lecturer.id), {
                                isVerified: false,
                                updatedAt: serverTimestamp()
                            });
                            Alert.alert('Access Revoked', `${lecturer.name} is no longer verified.`);
                            fetchLecturers();
                        } catch (error) {
                            Alert.alert('Error', 'Failed to revoke status.');
                        } finally {
                            setProcessing(null);
                        }
                    }
                }
            ]
        );
    };

    const openCourseModal = (lecturer) => {
        setSelectedLecturer(lecturer);
        setSelectedCoursesForLecturer(lecturer.savedCourses || []);
        setSelectedMediumsForLecturer(lecturer.savedCoursesMediums || {});
        setIsCourseModalVisible(true);
    };

    const toggleCourseSelection = (courseId) => {
        setSelectedCoursesForLecturer(prev => {
            const isSelected = prev.includes(courseId);
            if (isSelected) {
                setSelectedMediumsForLecturer(prevM => {
                    const next = { ...prevM };
                    delete next[courseId];
                    return next;
                });
                return prev.filter(id => id !== courseId);
            } else {
                setSelectedMediumsForLecturer(prevM => ({
                    ...prevM,
                    [courseId]: ['EML']
                }));
                return [...prev, courseId];
            }
        });
    };

    const handleUpdateMedium = (courseId, medium) => {
        setSelectedMediumsForLecturer(prev => {
            const current = prev[courseId];
            let nextMediums = [];
            if (Array.isArray(current)) {
                nextMediums = current.includes(medium)
                    ? current.filter(m => m !== medium)
                    : [...current, medium];
            } else if (typeof current === 'string') {
                const list = current.split(',').map(m => m.trim());
                nextMediums = list.includes(medium)
                    ? list.filter(m => m !== medium)
                    : [...list, medium];
            } else {
                nextMediums = [medium];
            }
            if (nextMediums.length === 0) {
                nextMediums = ['EML'];
            }
            return {
                ...prev,
                [courseId]: nextMediums
            };
        });
    };

    const handleUpdateCourses = async () => {
        if (!selectedLecturer) return;

        try {
            setProcessing(selectedLecturer.id);
            await updateDoc(doc(db, 'users', selectedLecturer.id), {
                savedCourses: selectedCoursesForLecturer,
                savedCoursesMediums: selectedMediumsForLecturer,
                updatedAt: serverTimestamp()
            });
            Alert.alert('Success 🎉', `Courses updated for ${selectedLecturer.name}.`);
            setIsCourseModalVisible(false);
            fetchLecturers();
        } catch (error) {
            Alert.alert('Error', 'Failed to update courses.');
            console.error(error);
        } finally {
            setProcessing(null);
        }
    };

    // Filter Lecturers
    const filteredLecturers = lecturers.filter(item => {
        const matchesSearch = 
            (item.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.department || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.lecturerDetails?.department || '').toLowerCase().includes(searchQuery.toLowerCase());
        
        if (activeFilter === 'pending') return matchesSearch && !item.isVerified;
        if (activeFilter === 'verified') return matchesSearch && item.isVerified;
        return matchesSearch;
    });

    const filteredCourses = allCourses.filter(course =>
        course.code.toLowerCase().includes(courseSearchQuery.toLowerCase()) ||
        course.name.toLowerCase().includes(courseSearchQuery.toLowerCase()) ||
        (course.departmentName || '').toLowerCase().includes(courseSearchQuery.toLowerCase())
    );

    // Stats calculations
    const pendingCount = lecturers.filter(l => !l.isVerified).length;
    const verifiedCount = lecturers.filter(l => l.isVerified).length;

    const renderItem = ({ item }) => {
        const initials = item.name ? item.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : '?';
        const assignedCoursesCount = item.savedCourses ? item.savedCourses.length : 0;
        
        return (
            <View style={styles.card}>
                {/* Header Section */}
                <View style={styles.cardHeader}>
                    <View style={styles.avatarContainer}>
                        <LinearGradient 
                            colors={item.isVerified ? ['#D4AF37', '#AA7C11'] : ['#E0E0E0', '#9E9E9E']}
                            style={styles.avatar}
                        >
                            <Text style={styles.avatarText}>{initials}</Text>
                        </LinearGradient>
                        {item.isVerified && (
                            <View style={styles.avatarBadge}>
                                <Ionicons name="checkmark-circle" size={14} color="#FFF" />
                            </View>
                        )}
                    </View>
                    
                    <View style={styles.lecturerMeta}>
                        <Text style={styles.name} numberOfLines={1}>{item.name || 'Academic User'}</Text>
                        <Text style={styles.email} numberOfLines={1}>{item.email}</Text>
                        
                        <View style={styles.roleContainer}>
                            <Ionicons name="shield-outline" size={12} color="#666" />
                            <Text style={styles.roleText}>
                                {item.roles ? item.roles.join(' & ') : item.role}
                            </Text>
                        </View>
                    </View>

                    <View style={[
                        styles.statusBadge, 
                        { backgroundColor: item.isVerified ? 'rgba(46, 125, 50, 0.1)' : 'rgba(230, 81, 0, 0.1)' }
                    ]}>
                        <Ionicons 
                            name={item.isVerified ? "shield-checkmark" : "time-outline"} 
                            size={12} 
                            color={item.isVerified ? '#2E7D32' : '#E65100'} 
                        />
                        <Text style={[styles.statusBadgeText, { color: item.isVerified ? '#2E7D32' : '#E65100' }]}>
                            {item.isVerified ? 'ACTIVE' : 'PENDING'}
                        </Text>
                    </View>
                </View>

                {/* Details Section */}
                <View style={styles.cardDivider} />

                <View style={styles.infoGrid}>
                    <View style={styles.infoRow}>
                        <Ionicons name="business" size={15} color="#888" />
                        <Text style={styles.infoText} numberOfLines={1}>
                            Dept: {item.lecturerDetails?.department || item.department || 'General Academic'}
                        </Text>
                    </View>

                    <View style={styles.infoRow}>
                        <Ionicons name="card" size={15} color="#888" />
                        <Text style={styles.infoText}>
                            Emp ID: {item.lecturerDetails?.empId || 'N/A'}
                        </Text>
                    </View>

                    <View style={styles.infoRow}>
                        <Ionicons name="briefcase" size={15} color="#888" />
                        <Text style={styles.infoText} numberOfLines={1}>
                            Type: {item.lecturerType || item.lecturerDetails?.lecturerType || 'Permanent'}
                        </Text>
                    </View>

                    <View style={styles.infoRow}>
                        <Ionicons name="book" size={15} color="#888" />
                        <Text style={styles.infoText}>
                            Courses: <Text style={styles.coursesCountText}>{assignedCoursesCount} assigned</Text>
                        </Text>
                    </View>
                </View>

                {/* Actions Section */}
                <View style={styles.actionContainer}>
                    <TouchableOpacity
                        style={[styles.btn, styles.assignBtn]}
                        onPress={() => openCourseModal(item)}
                    >
                        <Ionicons name="add" size={16} color="#7B1113" />
                        <Text style={styles.assignBtnText}>Assign Courses</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[
                            styles.btn, 
                            item.isVerified ? styles.btnRevoke : styles.btnVerify
                        ]}
                        onPress={() => item.isVerified ? handleRevoke(item) : handleVerify(item)}
                        disabled={processing === item.id}
                    >
                        {processing === item.id ? (
                            <ActivityIndicator color="#FFF" size="small" />
                        ) : (
                            <>
                                <Ionicons 
                                    name={item.isVerified ? "close-circle-outline" : "checkmark-circle-outline"} 
                                    size={16} 
                                    color="#FFF" 
                                />
                                <Text style={styles.btnTextWhite}>
                                    {item.isVerified ? 'Revoke' : 'Verify'}
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="#7B1113" />
            
            {/* Header Gradient */}
            <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#FFF" />
                    </TouchableOpacity>
                    <View style={styles.headerTitleContainer}>
                        <Text style={styles.title}>Academic Board</Text>
                        <Text style={styles.subtitle}>Verify credentials & manage lecturer resources</Text>
                    </View>
                </View>

                {/* Dynamic Stats Row */}
                <View style={styles.statsContainer}>
                    <View style={styles.statBox}>
                        <Text style={styles.statVal}>{lecturers.length}</Text>
                        <Text style={styles.statLbl}>Registered</Text>
                    </View>
                    <View style={[styles.statBox, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
                        <Text style={[styles.statVal, { color: '#FFD700' }]}>{pendingCount}</Text>
                        <Text style={styles.statLbl}>Pending</Text>
                    </View>
                    <View style={styles.statBox}>
                        <Text style={[styles.statVal, { color: '#81C784' }]}>{verifiedCount}</Text>
                        <Text style={styles.statLbl}>Active</Text>
                    </View>
                </View>
            </LinearGradient>

            {/* Sticky Search & Filters Section */}
            <View style={styles.searchFilterWrapper}>
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={18} color="#999" style={styles.searchIcon} />
                    <TextInput
                        style={styles.searchInputField}
                        placeholder="Search by name, email, department..."
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholderTextColor="#999"
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={18} color="#999" />
                        </TouchableOpacity>
                    )}
                </View>

                {/* Filter Chips */}
                <View style={styles.chipsContainer}>
                    <TouchableOpacity 
                        style={[styles.chip, activeFilter === 'all' && styles.chipActive]}
                        onPress={() => setActiveFilter('all')}
                    >
                        <Text style={[styles.chipText, activeFilter === 'all' && styles.chipTextActive]}>
                            All ({lecturers.length})
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity 
                        style={[styles.chip, activeFilter === 'pending' && styles.chipActive]}
                        onPress={() => setActiveFilter('pending')}
                    >
                        <View style={[styles.dot, { backgroundColor: '#E65100' }]} />
                        <Text style={[styles.chipText, activeFilter === 'pending' && styles.chipTextActive]}>
                            Pending ({pendingCount})
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity 
                        style={[styles.chip, activeFilter === 'verified' && styles.chipActive]}
                        onPress={() => setActiveFilter('verified')}
                    >
                        <View style={[styles.dot, { backgroundColor: '#2E7D32' }]} />
                        <Text style={[styles.chipText, activeFilter === 'verified' && styles.chipTextActive]}>
                            Active ({verifiedCount})
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* List */}
            <FlatList
                data={filteredLecturers}
                renderItem={renderItem}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl 
                        refreshing={refreshing} 
                        onRefresh={() => { setRefreshing(true); fetchLecturers(); }} 
                        colors={['#7B1113']} 
                    />
                }
                ListEmptyComponent={
                    !loading && (
                        <View style={styles.emptyContainer}>
                            <Ionicons name="people-outline" size={64} color="#CCC" />
                            <Text style={styles.emptyText}>No lecturers found</Text>
                            <Text style={styles.emptySub}>Try adjusting your search query or filters</Text>
                        </View>
                    )
                }
            />

            {loading && !refreshing && (
                <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color="#7B1113" />
                </View>
            )}

            {/* Course Assignment Modal */}
            <Modal 
                visible={isCourseModalVisible} 
                animationType="slide" 
                transparent={true}
                onRequestClose={() => setIsCourseModalVisible(false)}
            >
                <KeyboardAvoidingView 
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
                    style={styles.modalOverlay}
                >
                    <View style={styles.modalContent}>
                        <View style={styles.modalIndicator} />
                        
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={styles.modalTitle}>Assign Courses</Text>
                                <Text style={styles.modalSubtitle}>Lecturer: {selectedLecturer?.name}</Text>
                            </View>
                            <TouchableOpacity 
                                onPress={() => setIsCourseModalVisible(false)}
                                style={styles.modalCloseBtn}
                            >
                                <Ionicons name="close" size={24} color="#333" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.searchBox}>
                            <Ionicons name="search" size={20} color="#999" />
                            <TextInput
                                style={styles.searchInput}
                                placeholder="Search courses by code or name..."
                                value={courseSearchQuery}
                                onChangeText={setCourseSearchQuery}
                                placeholderTextColor="#999"
                            />
                            {courseSearchQuery.length > 0 && (
                                <TouchableOpacity onPress={() => setCourseSearchQuery('')}>
                                    <Ionicons name="close-circle" size={18} color="#999" />
                                </TouchableOpacity>
                            )}
                        </View>

                        <FlatList
                            data={filteredCourses}
                            keyExtractor={item => item.id}
                            showsVerticalScrollIndicator={false}
                            renderItem={({ item }) => {
                                const isSelected = selectedCoursesForLecturer.includes(item.id);
                                const currentMedium = selectedMediumsForLecturer[item.id] || 'EML';
                                return (
                                    <TouchableOpacity
                                        style={[styles.courseItem, isSelected && styles.courseItemActive]}
                                        onPress={() => toggleCourseSelection(item.id)}
                                        activeOpacity={0.8}
                                    >
                                        <View style={{ flex: 1 }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                                <Text style={[styles.courseItemCode, isSelected && styles.textWhite]}>
                                                    {item.code}
                                                </Text>
                                                {item.departmentName && (
                                                    <View style={[
                                                        styles.deptBadge, 
                                                        isSelected ? { backgroundColor: 'rgba(255,255,255,0.25)', borderColor: '#fff' } : { backgroundColor: 'rgba(123, 17, 19, 0.08)', borderColor: '#7B1113' }
                                                    ]}>
                                                        <Text style={[styles.deptBadgeText, isSelected && { color: '#fff' }]}>
                                                            {item.departmentName}
                                                        </Text>
                                                    </View>
                                                )}
                                            </View>
                                            <Text style={[styles.courseItemName, isSelected && styles.textWhite]}>
                                                {item.name}
                                            </Text>

                                            {isSelected && (
                                                <View style={styles.mediumSelectorContainer}>
                                                    <Text style={styles.mediumLabel}>MEDIUM:</Text>
                                                    {['SML', 'EML', 'TML'].map(med => {
                                                        const current = currentMedium;
                                                        const isMedSelected = Array.isArray(current) 
                                                            ? current.includes(med)
                                                            : (typeof current === 'string' ? current.split(',').map(m => m.trim()).includes(med) : current === med);
                                                        return (
                                                            <TouchableOpacity
                                                                key={med}
                                                                style={[
                                                                    styles.mediumBtn,
                                                                    isMedSelected && styles.mediumBtnActive
                                                                ]}
                                                                onPress={() => handleUpdateMedium(item.id, med)}
                                                            >
                                                                <Text style={[
                                                                    styles.mediumBtnText,
                                                                    isMedSelected && styles.mediumBtnTextActive
                                                                ]}>
                                                                    {med}
                                                                </Text>
                                                            </TouchableOpacity>
                                                        );
                                                    })}
                                                </View>
                                            )}
                                        </View>
                                        <Ionicons 
                                            name={isSelected ? "checkbox" : "square-outline"} 
                                            size={22} 
                                            color={isSelected ? "#FFF" : "#7B1113"} 
                                        />
                                    </TouchableOpacity>
                                );
                            }}
                            contentContainerStyle={{ paddingBottom: 20 }}
                            ListEmptyComponent={
                                <View style={styles.emptyContainer}>
                                    <Ionicons name="book-outline" size={48} color="#CCC" />
                                    <Text style={styles.emptyText}>No courses found</Text>
                                </View>
                            }
                        />

                        <TouchableOpacity
                            style={[styles.saveBtn, processing && { opacity: 0.7 }]}
                            onPress={handleUpdateCourses}
                            disabled={!!processing}
                        >
                            {processing ? (
                                <ActivityIndicator color="#FFF" />
                            ) : (
                                <Text style={styles.saveBtnText}>
                                    Save Course Assignments ({selectedCoursesForLecturer.length})
                                </Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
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
    headerTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
    backBtn: { 
        width: 40, 
        height: 40, 
        borderRadius: 12, 
        backgroundColor: 'rgba(255,255,255,0.15)', 
        alignItems: 'center', 
        justifyContent: 'center',
        marginRight: 15 
    },
    headerTitleContainer: { flex: 1 },
    title: { fontSize: 22, fontWeight: '900', color: '#FFF', letterSpacing: 0.5 },
    subtitle: { fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
    
    // Stats Dashboard inside Header
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: 'rgba(0,0,0,0.25)',
        borderRadius: 18,
        paddingVertical: 12,
        marginTop: 5,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
    },
    statVal: {
        fontSize: 20,
        fontWeight: '900',
        color: '#FFF',
    },
    statLbl: {
        fontSize: 10,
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
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF',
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
    searchIcon: { marginRight: 10 },
    searchInputField: { flex: 1, fontSize: 14, color: '#333', fontWeight: '500' },

    // Chips
    chipsContainer: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
    },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#EAEAEA',
    },
    chipActive: {
        backgroundColor: '#7B1113',
        borderColor: '#7B1113',
    },
    dot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        marginRight: 6,
    },
    chipText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#666',
    },
    chipTextActive: {
        color: '#FFF',
    },

    // List & Cards
    listContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 30 },
    card: {
        backgroundColor: '#FFF',
        borderRadius: 20,
        padding: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: 'rgba(123, 17, 19, 0.06)',
        shadowColor: '#7B1113',
        shadowOpacity: 0.06,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 3,
    },
    cardHeader: { flexDirection: 'row', alignItems: 'center' },
    avatarContainer: {
        position: 'relative',
        marginRight: 15,
    },
    avatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 2,
    },
    avatarText: { fontSize: 18, fontWeight: '900', color: '#FFF' },
    avatarBadge: {
        position: 'absolute',
        bottom: -2,
        right: -2,
        backgroundColor: '#4CAF50',
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: '#FFF',
    },
    lecturerMeta: { flex: 1 },
    name: { fontSize: 16, fontWeight: '800', color: '#333' },
    email: { fontSize: 12, color: '#888', marginTop: 2 },
    roleContainer: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    roleText: { fontSize: 10, color: '#666', fontWeight: 'bold', textTransform: 'uppercase' },

    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 20,
        gap: 4,
    },
    statusBadgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },

    cardDivider: { height: 1, backgroundColor: '#F1F3F5', marginVertical: 12 },

    // Info Grid details
    infoGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    infoRow: {
        width: '48%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginVertical: 4,
    },
    infoText: {
        fontSize: 12,
        color: '#555',
        fontWeight: '600',
        flex: 1,
    },
    coursesCountText: {
        color: '#7B1113',
        fontWeight: 'bold',
    },

    // Actions
    actionContainer: {
        flexDirection: 'row',
        marginTop: 15,
        borderTopWidth: 1,
        borderTopColor: '#F1F3F5',
        paddingTop: 12,
        gap: 10,
    },
    btn: {
        flex: 1,
        flexDirection: 'row',
        height: 40,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
    },
    assignBtn: {
        backgroundColor: 'rgba(123, 17, 19, 0.08)',
        borderWidth: 1,
        borderColor: '#7B1113',
    },
    assignBtnText: {
        color: '#7B1113',
        fontWeight: 'bold',
        fontSize: 12,
    },
    btnVerify: {
        backgroundColor: '#7B1113',
    },
    btnRevoke: {
        backgroundColor: '#d32f2f',
    },
    btnTextWhite: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 12,
    },

    emptyContainer: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
    emptyText: { color: '#666', fontSize: 16, fontWeight: 'bold', marginTop: 10 },
    emptySub: { color: '#999', fontSize: 12, marginTop: 4, textAlign: 'center' },
    loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.75)', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },

    // Modal Styles
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalContent: {
        backgroundColor: '#FFF',
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        padding: 20,
        height: '80%',
        elevation: 20,
        shadowColor: '#000',
        shadowOpacity: 0.15,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: -5 },
    },
    modalIndicator: {
        width: 40,
        height: 5,
        borderRadius: 3,
        backgroundColor: '#E0E0E0',
        alignSelf: 'center',
        marginBottom: 15,
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
    modalTitle: { fontSize: 20, fontWeight: '900', color: '#333' },
    modalSubtitle: { fontSize: 12, color: '#7B1113', fontWeight: '700', marginTop: 2 },
    modalCloseBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F5F5F5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F5F7FA',
        borderRadius: 15,
        paddingHorizontal: 15,
        marginBottom: 15,
        borderWidth: 1,
        borderColor: '#EAEAEA',
        height: 46,
    },
    searchInput: { flex: 1, fontSize: 14, color: '#333', marginLeft: 10, fontWeight: '500' },
    
    // Course list items
    courseItem: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
        borderRadius: 15,
        marginBottom: 10,
        backgroundColor: '#F9F9F9',
        borderWidth: 1,
        borderColor: '#EEE'
    },
    courseItemActive: { 
        backgroundColor: '#7B1113', 
        borderColor: '#7B1113',
        shadowColor: '#7B1113',
        shadowOpacity: 0.15,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
    },
    courseItemCode: { fontSize: 14, fontWeight: '900', color: '#7B1113', marginBottom: 2 },
    courseItemName: { fontSize: 13, color: '#555', fontWeight: '500', marginTop: 2 },
    textWhite: { color: '#FFF' },
    
    deptBadge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 5,
        borderWidth: 0.5,
    },
    deptBadgeText: {
        fontSize: 9,
        fontWeight: 'bold',
        color: '#7B1113',
        textTransform: 'uppercase'
    },
    
    saveBtn: {
        backgroundColor: '#7B1113',
        paddingVertical: 16,
        borderRadius: 15,
        alignItems: 'center',
        marginTop: 10,
        shadowColor: '#7B1113',
        shadowOpacity: 0.3,
        shadowRadius: 5,
        elevation: 5
    },
    saveBtnText: { color: '#FFF', fontSize: 15, fontWeight: '900' },
    mediumSelectorContainer: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 },
    mediumLabel: { fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: 'bold' },
    mediumBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
    mediumBtnActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
    mediumBtnText: { color: 'rgba(255,255,255,0.8)', fontSize: 9, fontWeight: 'bold' },
    mediumBtnTextActive: { color: '#7B1113' },
});
