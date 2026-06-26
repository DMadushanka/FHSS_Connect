import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    Modal,
    StyleSheet,
    Alert,
    ActivityIndicator,
    TextInput,
    ScrollView,
    Platform,
    Dimensions
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { timetableService, courseService, hallService, miscService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const START_HOUR = 8;
const END_HOUR = 21;
const BASE_HOUR_HEIGHT = 60;
const DAY_START_MINUTES = START_HOUR * 60;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const BASE_COLUMN_WIDTH = 120;
const TIME_GUTTER_WIDTH = 50;

const THEME = {
    primary: '#7B1113',
    secondary: '#D4AF37',
    background: '#F5F7FA',
    gridLine: '#E0E0E0',
    dayHeaderBg: '#fff',
    timeGutterBg: '#fff',
    text: '#333',
    textMuted: '#888'
};

const TimetableManagementScreen = () => {
    const navigation = useNavigation();
    const [entries, setEntries] = useState([]);
    const [filteredEntries, setFilteredEntries] = useState([]);
    const [allHalls, setAllHalls] = useState([]);
    const [halls, setHalls] = useState([]);
    const [courses, setCourses] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [selectedHall, setSelectedHall] = useState(null);
    const [loading, setLoading] = useState(true);
    const [deptLoading, setDeptLoading] = useState(false);
    const [zoomLevel, setZoomLevel] = useState(1.0);
    const [activeTab, setActiveTab] = useState('grid'); // 'grid' or 'list'
    const [searchQuery, setSearchQuery] = useState('');
    const [userProfile, setUserProfile] = useState(null);
    const [selectedDept, setSelectedDept] = useState(null);

    const HOUR_HEIGHT = BASE_HOUR_HEIGHT * zoomLevel;
    const COLUMN_WIDTH = BASE_COLUMN_WIDTH * zoomLevel;

    // Modal State
    const [showModal, setShowModal] = useState(false);
    const [showHallPicker, setShowHallPicker] = useState(false);
    const [showCoursePicker, setShowCoursePicker] = useState(false);
    const [showDeptPicker, setShowDeptPicker] = useState(false);
    const [saving, setSaving] = useState(false);

    const [formData, setFormData] = useState({
        id: null,
        dayOfWeek: 'Monday',
        startTime: '08:00',
        endTime: '10:00',
        courseName: '',
        courseCode: '',
        faculty: '', // This will store the Department Name
        departmentId: '',
        courseId: '',
        medium: 'EML' // Default language medium
    });

    useEffect(() => {
        loadInitialData();
    }, []);

    useEffect(() => {
        filterEntries();
    }, [searchQuery, entries, selectedHall, activeTab, selectedDept]);

    useEffect(() => {
        if (selectedDept) {
            loadDepartmentData(selectedDept);
        } else {
            setCourses([]);
            setEntries([]);
        }
    }, [selectedDept]);

    const loadInitialData = async () => {
        setLoading(true);
        try {
            const currentUser = authService.getCurrentUser();
            let profile = null;
            if (currentUser) {
                profile = await authService.getUserProfile(currentUser.uid);
                setUserProfile(profile);
            }

            const [hallsData, deptsData] = await Promise.all([
                hallService.getAllHalls(),
                miscService.getDepartments()
            ]);

            setAllHalls(hallsData || []);
            setDepartments(deptsData || []);

            // Handle pre-selection if Dept Admin or general Admin
            let initialDept = null;
            if (profile?.role === 'Department_Admin') {
                const deptId = profile.departmentId;
                const deptObj = deptsData.find(d => d.id === deptId);
                initialDept = deptObj || { id: deptId, name: profile.department || profile.departmentName };
            } else if (deptsData && deptsData.length > 0) {
                initialDept = deptsData[0];
            }
            setSelectedDept(initialDept);

            // Hall list will be handled by the useEffect watching selectedDept
        } catch (error) {
            console.error('Error loading data:', error);
            Alert.alert('Error', 'Failed to load data.');
        } finally {
            setLoading(false);
        }
    };

    const loadDepartmentData = async (dept) => {
        setDeptLoading(true);
        try {
            const [coursesData, entriesData] = await Promise.all([
                courseService.getCoursesByDepartment(dept.id),
                timetableService.getTimetableByDepartment(dept.id, dept.name)
            ]);
            setCourses(coursesData || []);
            setEntries(entriesData || []);
        } catch (error) {
            console.error('Error loading department data:', error);
            Alert.alert('Error', 'Failed to load department courses and timetable.');
        } finally {
            setDeptLoading(false);
        }
    };

    // Update halls when department changes
    useEffect(() => {
        if (!selectedDept) {
            setHalls([]);
            setSelectedHall(null);
            return;
        }

        const filtered = allHalls.filter(h => h.departmentId === selectedDept.id);
        setHalls(filtered);
        
        // Only auto-select first hall if none selected or current selection not in filtered list
        if (filtered.length > 0 && (!selectedHall || !filtered.find(h => h.id === selectedHall.id))) {
            setSelectedHall(filtered[0]);
        } else if (filtered.length === 0) {
            setSelectedHall(null);
        }
    }, [selectedDept, allHalls]);

    const filterEntries = () => {
        let result = entries;
        
        // Filter by Department first if selected
        if (selectedDept) {
            const deptName = selectedDept.name;
            result = result.filter(e => e.faculty === deptName);
        }

        // If in grid view, further filter by selected hall
        if (activeTab === 'grid' && selectedHall) {
            result = result.filter(e => 
                e.hallId === selectedHall.id || 
                (e.hallName && e.hallName === selectedHall.name)
            );
        }

        if (searchQuery) {
            const lowQuery = searchQuery.toLowerCase();
            result = result.filter(e => 
                e.courseName.toLowerCase().includes(lowQuery) || 
                e.hallName?.toLowerCase().includes(lowQuery) ||
                e.dayOfWeek.toLowerCase().includes(lowQuery) ||
                e.faculty?.toLowerCase().includes(lowQuery)
            );
        }

        setFilteredEntries(result);
    };

    const handleCellPress = (day, hour) => {
        if (!selectedHall) return;
        const startTime = `${hour.toString().padStart(2, '0')}:00`;
        const endTime = `${(hour + 1).toString().padStart(2, '0')}:00`;

        setFormData({
            id: null,
            dayOfWeek: day,
            startTime,
            endTime,
            courseName: '',
            courseCode: '',
            faculty: selectedDept ? selectedDept.name : (userProfile?.role === 'Department_Admin' ? (userProfile.department || userProfile.departmentName) : ''),
            departmentId: selectedDept ? selectedDept.id : (userProfile?.role === 'Department_Admin' ? userProfile.departmentId : ''),
            courseId: '',
            medium: 'EML'
        });
        setShowModal(true);
    };

    const handleBlockPress = (entry) => {
        // Find the hall object from allHalls to set selectedHall state for preview/saving
        const entryHall = allHalls.find(h => h.id === entry.hallId || h.name === entry.hallName);
        if (entryHall) {
            setSelectedHall(entryHall);
        }

        // Fallback to active selectedDept or userProfile department if entry is missing it
        const fallbackDeptId = entry.departmentId || selectedDept?.id || (userProfile?.role === 'Department_Admin' ? userProfile.departmentId : '');
        const fallbackFaculty = entry.faculty || selectedDept?.name || (userProfile?.role === 'Department_Admin' ? (userProfile.department || userProfile.departmentName) : '');

        setFormData({
            id: entry.id,
            dayOfWeek: entry.dayOfWeek,
            startTime: entry.startTime,
            endTime: entry.endTime,
            courseName: entry.courseName,
            courseCode: entry.courseCode || '', // Copy courseCode to avoid undefined display
            faculty: fallbackFaculty,
            departmentId: fallbackDeptId,
            courseId: entry.courseId || '',
            medium: entry.medium || 'EML'
        });
        setShowModal(true);
    };

    const refreshData = async () => {
        if (!selectedDept) return;
        try {
            const deptEntries = await timetableService.getTimetableByDepartment(selectedDept.id, selectedDept.name);
            setEntries(deptEntries || []);
        } catch (error) {
            console.error('Refresh error:', error);
        }
    };

    const handleSave = async () => {
        if (!selectedHall || !formData.courseName || !formData.startTime || !formData.endTime || !formData.faculty) {
            Alert.alert('Validation', 'Please fill in all required fields, including Department.');
            return;
        }

        setSaving(true);
        try {
            // Check conflicts
            const conflict = await timetableService.checkTimetableConflict(
                selectedHall.id,
                formData.dayOfWeek,
                formData.startTime,
                formData.endTime
            );

            if (conflict && conflict.id !== formData.id) {
                Alert.alert('Conflict', `This slot overlaps with ${conflict.courseName}`);
                setSaving(false);
                return;
            }

            const dataToSave = {
                ...formData,
                hallId: selectedHall.id,
                hallName: selectedHall.name,
                source: 'manual'
            };

            if (formData.id) {
                await timetableService.deleteTimetableEntry(formData.id);
            }

            await timetableService.addTimetableEntry(dataToSave);

            await refreshData();

            setShowModal(false);
            Alert.alert('Success', 'Timetable saved.');
        } catch (error) {
            console.error(error);
            Alert.alert('Error', 'Failed to save entry.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = () => {
        if (!formData.id) return;
        Alert.alert('Delete', 'Are you sure?', [
            { text: 'Cancel' },
            {
                text: 'Delete', style: 'destructive', onPress: async () => {
                    try {
                        await timetableService.deleteTimetableEntry(formData.id);
                        await refreshData();
                        setShowModal(false);
                    } catch (e) {
                        Alert.alert('Error', 'Failed to delete.');
                    }
                }
            }
        ]);
    };

    const timeToMinutes = (timeStr) => {
        if (!timeStr) return 0;
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
    };

    const renderLectureBlocks = (day) => {
        if (!selectedHall) return null;

        const dayEntries = entries.filter(e => e.hallId === selectedHall.id && e.dayOfWeek === day);

        return dayEntries.map((entry, index) => {
            const startMins = timeToMinutes(entry.startTime);
            const endMins = timeToMinutes(entry.endTime);
            const duration = endMins - startMins;
            const top = (startMins - DAY_START_MINUTES);

            if (top < 0) return null;

            return (
                <TouchableOpacity
                    key={entry.id || index}
                    style={[styles.lectureBlock, {
                        top: (startMins - DAY_START_MINUTES) * zoomLevel,
                        height: duration * zoomLevel,
                        width: COLUMN_WIDTH - 4,
                        backgroundColor: index % 2 === 0 ? '#7B1113' : '#9a1a1c'
                    }]}
                    onPress={() => handleBlockPress(entry)}
                >
                    <Text style={styles.blockTitle} numberOfLines={2}>{entry.courseName} ({entry.medium || 'EML'})</Text>
                    <Text style={styles.blockTime} numberOfLines={1}>
                        <Ionicons name="time-outline" size={8} color="#fff" /> {entry.startTime}-{entry.endTime}
                    </Text>
                </TouchableOpacity>
            );
        });
    };

    const renderListView = () => {
        const groupedByDay = DAYS.reduce((acc, day) => {
            const dayEntries = filteredEntries.filter(e => e.dayOfWeek === day);
            if (dayEntries.length > 0) acc.push({ day, entries: dayEntries });
            return acc;
        }, []);

        if (filteredEntries.length === 0) {
            return (
                <View style={styles.emptyState}>
                    <Ionicons name="calendar-outline" size={64} color="#ccc" />
                    <Text style={styles.emptyText}>No timetable entries found</Text>
                    {searchQuery && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Text style={styles.clearSearchText}>Clear Search</Text>
                        </TouchableOpacity>
                    )}
                </View>
            );
        }

        return (
            <ScrollView style={styles.listContainer} showsVerticalScrollIndicator={false}>
                {groupedByDay.map(group => (
                    <View key={group.day} style={styles.dayGroup}>
                        <View style={styles.dayGroupHeader}>
                            <Text style={styles.dayGroupTitle}>{group.day}</Text>
                            <View style={styles.dayBadge}>
                                <Text style={styles.dayBadgeText}>{group.entries.length} Lectures</Text>
                            </View>
                        </View>
                        {group.entries.map(entry => (
                            <TouchableOpacity
                                key={entry.id}
                                style={styles.listCard}
                                onPress={() => handleBlockPress(entry)}
                            >
                                <View style={styles.cardAccent} />
                                <View style={styles.cardContent}>
                                    <View style={styles.cardHeader}>
                                        <Text style={styles.cardCourseName}>{entry.courseName} ({entry.medium || 'EML'})</Text>
                                        <View style={styles.sourceBadge}>
                                            <Text style={styles.sourceText}>{entry.source || 'manual'}</Text>
                                        </View>
                                    </View>
                                    
                                    <View style={styles.cardDetails}>
                                        <View style={styles.detailItem}>
                                            <Ionicons name="location-outline" size={14} color="#7B1113" />
                                            <Text style={styles.detailText}>{entry.hallName}</Text>
                                        </View>
                                        <View style={styles.detailItem}>
                                            <Ionicons name="time-outline" size={14} color="#7B1113" />
                                            <Text style={styles.detailText}>{entry.startTime} - {entry.endTime}</Text>
                                        </View>
                                    </View>
                                    
                                    {entry.faculty && (
                                        <View style={styles.deptItem}>
                                            <Ionicons name="business-outline" size={12} color="#888" />
                                            <Text style={styles.deptText}>{entry.faculty}</Text>
                                        </View>
                                    )}
                                </View>
                                <Ionicons name="chevron-forward" size={20} color="#ccc" />
                            </TouchableOpacity>
                        ))}
                    </View>
                ))}
                <View style={{ height: 100 }} />
            </ScrollView>
        );
    };

    const renderGridView = () => (
        <ScrollView style={styles.container}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.gridContainer}>
                    {/* Time Column */}
                    <View style={styles.timeColumn}>
                        <View style={styles.cornerCell} />
                        {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => (
                            <View key={i} style={[styles.timeLabelCell, { height: HOUR_HEIGHT }]}>
                                <Text style={styles.timeLabelText}>{(START_HOUR + i).toString().padStart(2, '0')}:00</Text>
                            </View>
                        ))}
                    </View>

                    {/* Day Columns */}
                    {DAYS.map(day => (
                        <View key={day} style={[styles.dayColumn, { width: COLUMN_WIDTH }]}>
                            <View style={styles.dayHeader}>
                                <Text style={styles.dayHeaderText}>{day.substring(0, 3)}</Text>
                            </View>
                            <View style={styles.gridBackground}>
                                {Array.from({ length: END_HOUR - START_HOUR + 1 }).map((_, i) => (
                                    <TouchableOpacity
                                        key={i}
                                        style={[styles.gridCell, { height: HOUR_HEIGHT }]}
                                        onPress={() => handleCellPress(day, START_HOUR + i)}
                                    />
                                ))}
                            </View>
                            <View style={styles.blocksContainer}>
                                {renderLectureBlocks(day)}
                            </View>
                        </View>
                    ))}
                </View>
            </ScrollView>
        </ScrollView>
    );

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />

            {/* Premium Header */}
            <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#fff" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Timetable</Text>
                    <TouchableOpacity
                        style={styles.headerActionBtn}
                        onPress={() => {
                            setFormData({
                                id: null,
                                dayOfWeek: 'Monday',
                                startTime: '08:00',
                                endTime: '10:00',
                                courseName: '',
                                courseCode: '',
                                faculty: selectedDept ? selectedDept.name : (userProfile?.role === 'Department_Admin' ? (userProfile.department || userProfile.departmentName) : ''),
                                departmentId: selectedDept ? selectedDept.id : (userProfile?.role === 'Department_Admin' ? userProfile.departmentId : ''),
                                courseId: '',
                                medium: 'EML'
                            });
                            setShowModal(true);
                        }}
                    >
                        <Ionicons name="add" size={28} color="#fff" />
                    </TouchableOpacity>
                </View>

                {/* Tabs */}
                <View style={styles.tabBar}>
                    <TouchableOpacity
                        style={[styles.tabItem, activeTab === 'grid' && styles.activeTabItem]}
                        onPress={() => setActiveTab('grid')}
                    >
                        <MaterialCommunityIcons 
                            name="grid" 
                            size={18} 
                            color={activeTab === 'grid' ? '#D4AF37' : '#fff'} 
                        />
                        <Text style={[styles.tabText, activeTab === 'grid' && styles.activeTabText]}>Grid View</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.tabItem, activeTab === 'list' && styles.activeTabItem]}
                        onPress={() => setActiveTab('list')}
                    >
                        <MaterialCommunityIcons 
                            name="format-list-bulleted" 
                            size={18} 
                            color={activeTab === 'list' ? '#D4AF37' : '#fff'} 
                        />
                        <Text style={[styles.tabText, activeTab === 'list' && styles.activeTabText]}>List View</Text>
                    </TouchableOpacity>
                </View>

                {/* Search Bar */}
                <View style={styles.searchContainer}>
                    <Ionicons name="search" size={18} color="#999" style={styles.searchIcon} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search courses, halls, or days..."
                        placeholderTextColor="#999"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={18} color="#999" />
                        </TouchableOpacity>
                    )}
                </View>
            </LinearGradient>

            {/* Department Selector */}
            {!loading && (
                <View style={styles.deptSelectorContainer}>
                    <View style={styles.selectorLabelRow}>
                        <Ionicons name="business" size={14} color="#7B1113" />
                        <Text style={styles.selectorLabel}>Select Department</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hallScroll}>
                        {departments.map(dept => (
                            <TouchableOpacity
                                key={dept.id}
                                style={[styles.deptChip, selectedDept?.id === dept.id && styles.activeDeptChip]}
                                onPress={() => setSelectedDept(dept)}
                                disabled={userProfile?.role === 'Department_Admin'} // Dept admins can't switch
                            >
                                <Text style={[styles.deptChipText, selectedDept?.id === dept.id && styles.activeDeptChipText]}>
                                    {dept.name}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </View>
            )}

            {/* Hall Selector (Only in Grid View) */}
            {activeTab === 'grid' && !loading && (
                <View style={styles.hallSelectorContainer}>
                    <View style={styles.selectorLabelRow}>
                        <Ionicons name="location" size={14} color="#7B1113" />
                        <Text style={styles.selectorLabel}>Available Halls</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hallScroll}>
                        {halls.length === 0 ? (
                            <Text style={styles.noHallsText}>No halls found for this department</Text>
                        ) : (
                            halls.map(hall => (
                                <TouchableOpacity
                                    key={hall.id}
                                    style={[styles.hallChip, selectedHall?.id === hall.id && styles.activeHallChip]}
                                    onPress={() => setSelectedHall(hall)}
                                >
                                    <Text style={[styles.hallChipText, selectedHall?.id === hall.id && styles.activeHallChipText]}>
                                        {hall.name}
                                    </Text>
                                </TouchableOpacity>
                            ))
                        )}
                    </ScrollView>
                </View>
            )}

            {loading ? (
                <View style={styles.loadingBox}>
                    <ActivityIndicator size="large" color="#7B1113" />
                    <Text style={styles.loadingText}>Synchronizing Timetable...</Text>
                </View>
            ) : (
                <View style={{ flex: 1 }}>
                    {deptLoading ? (
                        <View style={styles.loadingBox}>
                            <ActivityIndicator size="large" color="#7B1113" />
                            <Text style={styles.loadingText}>Loading Department Data...</Text>
                        </View>
                    ) : (
                        activeTab === 'grid' ? renderGridView() : renderListView()
                    )}
                </View>
            )}

            {/* Zoom Controls */}
            {!loading && (
                <View style={styles.zoomControls}>
                    <TouchableOpacity
                        style={styles.zoomBtn}
                        onPress={() => setZoomLevel(prev => Math.min(prev + 0.1, 2.0))}
                    >
                        <Ionicons name="add" size={24} color="#fff" />
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.zoomBtn, { marginTop: 10 }]}
                        onPress={() => setZoomLevel(prev => Math.max(prev - 0.1, 0.5))}
                    >
                        <Ionicons name="remove" size={24} color="#fff" />
                    </TouchableOpacity>
                </View>
            )}

            {/* Add/Edit Modal */}
            <Modal visible={showModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>{formData.id ? 'Modify Schedule' : 'Schedule New Lecture'}</Text>
                            <TouchableOpacity onPress={() => setShowModal(false)} style={styles.closeModalBtn}>
                                <Ionicons name="close" size={24} color="#666" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
                            {/* Step 1: Department */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>1. Select Department</Text>
                                <TouchableOpacity 
                                    style={[styles.pickerTrigger, userProfile?.role === 'Department_Admin' && { opacity: 0.7 }]} 
                                    onPress={() => userProfile?.role !== 'Department_Admin' && setShowDeptPicker(true)}
                                >
                                    <View style={styles.pickerLabelRow}>
                                        <Ionicons name="business-outline" size={18} color={THEME.primary} />
                                        <Text style={[styles.pickerText, !formData.faculty && { color: '#999' }]}>
                                            {formData.faculty || 'Choose Department'}
                                        </Text>
                                    </View>
                                    {userProfile?.role !== 'Department_Admin' && <Ionicons name="chevron-down" size={20} color="#666" />}
                                </TouchableOpacity>
                            </View>

                            {/* Step 2: Course */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>2. Select Course</Text>
                                <TouchableOpacity 
                                    style={[styles.pickerTrigger, !formData.departmentId && { opacity: 0.5 }]} 
                                    onPress={() => {
                                        if (!formData.departmentId) {
                                            Alert.alert('Required', 'Please select a department first.');
                                            return;
                                        }
                                        setShowCoursePicker(true);
                                    }}
                                >
                                    <View style={styles.pickerLabelRow}>
                                        <Ionicons name="book-outline" size={18} color={THEME.primary} />
                                        <Text style={[styles.pickerText, !formData.courseName && { color: '#999' }]}>
                                            {formData.courseName ? `${formData.courseCode} - ${formData.courseName}` : 'Choose Course'}
                                        </Text>
                                    </View>
                                    <Ionicons name="chevron-down" size={20} color="#666" />
                                </TouchableOpacity>
                            </View>

                            {/* Step 3: Hall */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>3. Select Hall</Text>
                                <TouchableOpacity 
                                    style={[styles.pickerTrigger, !formData.departmentId && { opacity: 0.5 }]} 
                                    onPress={() => {
                                        if (!formData.departmentId) {
                                            Alert.alert('Required', 'Please select a department first.');
                                            return;
                                        }
                                        setShowHallPicker(true);
                                    }}
                                >
                                    <View style={styles.pickerLabelRow}>
                                        <Ionicons name="location-outline" size={18} color={THEME.primary} />
                                        <Text style={[styles.pickerText, !selectedHall && { color: '#999' }]}>
                                            {selectedHall?.name || 'Choose Hall'}
                                        </Text>
                                    </View>
                                    <Ionicons name="chevron-down" size={20} color="#666" />
                                </TouchableOpacity>
                            </View>

                            {/* Step 4: Day of Week Buttons */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>4. Day of the Week</Text>
                                <View style={styles.dayBtnRow}>
                                    {DAYS.map(day => (
                                        <TouchableOpacity 
                                            key={day}
                                            style={[styles.dayBtn, formData.dayOfWeek === day && styles.activeDayBtn]}
                                            onPress={() => setFormData({ ...formData, dayOfWeek: day })}
                                        >
                                            <Text style={[styles.dayBtnText, formData.dayOfWeek === day && styles.activeDayBtnText]}>
                                                {day.substring(0, 3)}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {/* Step 4.5: Language Medium */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>4.5 Language Medium</Text>
                                <View style={styles.dayBtnRow}>
                                    {[
                                        { key: 'SML', label: 'Sinhala' },
                                        { key: 'EML', label: 'English' },
                                        { key: 'TML', label: 'Tamil' }
                                    ].map(med => (
                                        <TouchableOpacity 
                                            key={med.key}
                                            style={[styles.dayBtn, formData.medium === med.key && styles.activeDayBtn, { flex: 1 }]}
                                            onPress={() => setFormData({ ...formData, medium: med.key })}
                                        >
                                            <Text style={[styles.dayBtnText, formData.medium === med.key && styles.activeDayBtnText]}>
                                                {med.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {/* Step 5: Time Selection Chart */}
                            <View style={styles.formSection}>
                                <Text style={styles.sectionLabel}>5. Select Time Slot</Text>
                                <View style={styles.timeChartContainer}>
                                    <View style={styles.timeInputsRow}>
                                        <View style={styles.timeInputBox}>
                                            <Text style={styles.timeInputLabel}>Start</Text>
                                            <TextInput 
                                                style={styles.timeTextInput} 
                                                value={formData.startTime}
                                                onChangeText={t => setFormData({ ...formData, startTime: t })}
                                                placeholder="08:00"
                                            />
                                        </View>
                                        <Ionicons name="arrow-forward" size={16} color="#666" />
                                        <View style={styles.timeInputBox}>
                                            <Text style={styles.timeInputLabel}>End</Text>
                                            <TextInput 
                                                style={styles.timeTextInput} 
                                                value={formData.endTime}
                                                onChangeText={t => setFormData({ ...formData, endTime: t })}
                                                placeholder="10:00"
                                            />
                                        </View>
                                    </View>

                                    {/* Visual Availability Chart */}
                                    {selectedHall && (
                                        <View style={styles.availabilityPreview}>
                                            <Text style={styles.previewTitle}>Hall Availability ({formData.dayOfWeek})</Text>
                                            <View style={styles.previewChart}>
                                                {/* Time Indicators */}
                                                <View style={styles.chartTimeRow}>
                                                    {[8, 10, 12, 14, 16, 18, 20].map(h => (
                                                        <Text key={h} style={styles.chartTimeText}>{h}:00</Text>
                                                    ))}
                                                </View>
                                                {/* The Actual Bar */}
                                                <View style={styles.chartBar}>
                                                    {/* Background Slots */}
                                                    {Array.from({ length: (END_HOUR - START_HOUR) * 2 }).map((_, i) => (
                                                        <View key={i} style={styles.chartSlot} />
                                                    ))}
                                                    
                                                    {/* Busy Blocks */}
                                                    {entries
                                                        .filter(e => e.hallId === selectedHall.id && e.dayOfWeek === formData.dayOfWeek && e.id !== formData.id)
                                                        .map(e => {
                                                            const start = timeToMinutes(e.startTime);
                                                            const end = timeToMinutes(e.endTime);
                                                            const totalMins = (END_HOUR - START_HOUR) * 60;
                                                            const leftPct = ((start - DAY_START_MINUTES) / totalMins) * 100;
                                                            const widthPct = ((end - start) / totalMins) * 100;
                                                            
                                                            return (
                                                                <View 
                                                                    key={e.id} 
                                                                    style={[styles.busyBlock, { left: `${leftPct}%`, width: `${widthPct}%` }]} 
                                                                />
                                                            );
                                                        })
                                                    }

                                                    {/* Current Selection Highlight */}
                                                    {formData.startTime && formData.endTime && (
                                                        (() => {
                                                            const start = timeToMinutes(formData.startTime);
                                                            const end = timeToMinutes(formData.endTime);
                                                            const totalMins = (END_HOUR - START_HOUR) * 60;
                                                            const leftPct = ((start - DAY_START_MINUTES) / totalMins) * 100;
                                                            const widthPct = ((end - start) / totalMins) * 100;
                                                            
                                                            if (start >= DAY_START_MINUTES && end <= END_HOUR * 60 && end > start) {
                                                                return (
                                                                    <View 
                                                                        style={[styles.selectionBlock, { left: `${leftPct}%`, width: `${widthPct}%` }]} 
                                                                    />
                                                                );
                                                            }
                                                            return null;
                                                        })()
                                                    )}
                                                </View>
                                                <View style={styles.chartLegend}>
                                                    <View style={styles.legendItem}>
                                                        <View style={[styles.legendDot, { backgroundColor: '#FFEBEE', borderColor: '#EF5350' }]} />
                                                        <Text style={styles.legendText}>Booked</Text>
                                                    </View>
                                                    <View style={styles.legendItem}>
                                                        <View style={[styles.legendDot, { backgroundColor: '#E8F5E9', borderColor: '#4CAF50' }]} />
                                                        <Text style={styles.legendText}>Selected</Text>
                                                    </View>
                                                </View>
                                            </View>
                                        </View>
                                    )}
                                </View>
                            </View>
                        </ScrollView>

                        <View style={styles.modalFooter}>
                            {formData.id && (
                                <TouchableOpacity onPress={handleDelete} style={styles.deleteCircleBtn}>
                                    <Ionicons name="trash-outline" size={22} color="#F44336" />
                                </TouchableOpacity>
                            )}
                            <View style={{ flex: 1 }} />
                            <TouchableOpacity onPress={() => setShowModal(false)} style={styles.cancelLink}>
                                <Text style={styles.cancelLinkText}>Discard</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleSave} style={styles.mainSaveBtn} disabled={saving}>
                                <LinearGradient colors={[THEME.primary, '#5A0B0D']} style={styles.saveGradient}>
                                    {saving ? <ActivityIndicator color="#fff" size="small" /> : (
                                        <>
                                            <Text style={styles.saveBtnText}>Save Entry</Text>
                                            <Ionicons name="checkmark-circle" size={18} color="#fff" style={{ marginLeft: 8 }} />
                                        </>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Hall Picker Modal */}
            <Modal visible={showHallPicker} transparent animationType="fade">
                <View style={styles.pickerOverlay}>
                    <View style={styles.pickerContent}>
                        <Text style={styles.pickerTitle}>Select Hall</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {allHalls
                                .filter(hall => hall.departmentId === formData.departmentId)
                                .map(hall => (
                                    <TouchableOpacity
                                        key={hall.id}
                                        style={styles.pickerItem}
                                        onPress={() => {
                                            setSelectedHall(hall); // Update for preview
                                            setShowHallPicker(false);
                                        }}
                                    >
                                        <Text style={styles.pickerItemText}>{hall.name}</Text>
                                        {selectedHall?.id === hall.id && <Ionicons name="checkmark" size={20} color="#7B1113" />}
                                    </TouchableOpacity>
                                ))}
                            {allHalls.filter(hall => hall.departmentId === formData.departmentId).length === 0 && (
                                <Text style={styles.noResults}>No halls found for this department.</Text>
                            )}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowHallPicker(false)} style={styles.closeBtn}>
                            <Text style={styles.closeBtnText}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Course Picker Modal */}
            <Modal visible={showCoursePicker} transparent animationType="fade">
                <View style={styles.pickerOverlay}>
                    <View style={styles.pickerContent}>
                        <Text style={styles.pickerTitle}>Select Course</Text>
                        <Text style={styles.pickerSubTitle}>Department: {formData.faculty}</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {courses
                                .filter(course => course.departmentId === formData.departmentId)
                                .map(course => (
                                    <TouchableOpacity
                                        key={course.id}
                                        style={styles.pickerItem}
                                        onPress={() => {
                                            setFormData({
                                                ...formData,
                                                courseName: course.name,
                                                courseCode: course.code,
                                                courseId: course.id
                                            });
                                            setShowCoursePicker(false);
                                        }}
                                    >
                                        <View>
                                            <Text style={styles.courseCodeText}>{course.code}</Text>
                                            <Text style={styles.pickerItemText}>{course.name}</Text>
                                        </View>
                                        {formData.courseId === course.id && <Ionicons name="checkmark" size={20} color="#7B1113" />}
                                    </TouchableOpacity>
                                ))}
                            {courses.filter(course => course.departmentId === formData.departmentId).length === 0 && (
                                <Text style={styles.noResults}>No courses found for this department.</Text>
                            )}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowCoursePicker(false)} style={styles.closeBtn}>
                            <Text style={styles.closeBtnText}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Department Picker Modal */}
            <Modal visible={showDeptPicker} transparent animationType="fade">
                <View style={styles.pickerOverlay}>
                    <View style={styles.pickerContent}>
                        <Text style={styles.pickerTitle}>Select Department</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {departments.length === 0 ? (
                                <Text style={styles.noResults}>No departments found.</Text>
                            ) : (
                                departments.map(dept => (
                                    <TouchableOpacity
                                        key={dept.id}
                                        style={styles.pickerItem}
                                        onPress={() => {
                                            setFormData({
                                                ...formData,
                                                faculty: dept.name,
                                                departmentId: dept.id,
                                                courseName: '', // Reset course when dept changes
                                                courseCode: '',
                                                courseId: ''
                                            });
                                            setShowDeptPicker(false);
                                        }}
                                    >
                                        <Text style={styles.pickerItemText}>{dept.name}</Text>
                                        {formData.departmentId === dept.id && <Ionicons name="checkmark" size={20} color="#7B1113" />}
                                    </TouchableOpacity>
                                ))
                            )}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowDeptPicker(false)} style={styles.closeBtn}>
                            <Text style={styles.closeBtnText}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8F9FB' },
    header: { paddingTop: 40, paddingHorizontal: 16, paddingBottom: 10, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
    headerActionBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
    backBtn: { padding: 4 },
    
    tabBar: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.1)', borderRadius: 10, padding: 2, marginBottom: 10 },
    tabItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 6, borderRadius: 8, gap: 4 },
    activeTabItem: { backgroundColor: 'rgba(255,255,255,0.15)' },
    tabText: { color: '#eee', fontSize: 12, fontWeight: '600' },
    activeTabText: { color: '#D4AF37' },

    searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, height: 38, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
    searchIcon: { marginRight: 6 },
    searchInput: { flex: 1, fontSize: 13, color: '#333' },

    deptSelectorContainer: { backgroundColor: '#fff', paddingTop: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
    selectorLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, marginBottom: 4 },
    selectorLabel: { fontSize: 10, fontWeight: 'bold', color: '#7B1113', textTransform: 'uppercase', letterSpacing: 0.3 },
    deptChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15, backgroundColor: '#F0F2F5', marginRight: 8, borderWidth: 1, borderColor: '#e0e0e0' },
    activeDeptChip: { backgroundColor: '#7B1113', borderColor: '#7B1113' },
    deptChipText: { fontSize: 11, color: '#666', fontWeight: '600' },
    activeDeptChipText: { color: '#fff' },

    hallSelectorContainer: { backgroundColor: '#fff', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee' },
    hallScroll: { paddingHorizontal: 16 },
    hallChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15, backgroundColor: '#f0f0f0', marginRight: 8, borderWidth: 1, borderColor: '#e0e0e0' },
    activeHallChip: { backgroundColor: '#D4AF37', borderColor: '#D4AF37' },
    hallChipText: { fontSize: 12, color: '#666', fontWeight: '600' },
    activeHallChipText: { color: '#fff' },
    noHallsText: { fontSize: 11, color: '#999', fontStyle: 'italic', paddingVertical: 4 },

    loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    loadingText: { marginTop: 15, fontSize: 14, color: '#7B1113', fontWeight: '500' },

    gridContainer: { flexDirection: 'row', paddingBottom: 100 },
    timeColumn: { width: TIME_GUTTER_WIDTH, borderRightWidth: 1, borderColor: THEME.gridLine, backgroundColor: '#f9f9f9' },
    cornerCell: { height: 40, borderBottomWidth: 1, borderColor: THEME.gridLine },
    timeLabelCell: { justifyContent: 'center', alignItems: 'center' },
    timeLabelText: { fontSize: 10, color: '#666' },

    dayColumn: { borderRightWidth: 1, borderColor: THEME.gridLine },
    dayHeader: { height: 40, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderColor: THEME.gridLine, backgroundColor: '#f9f9f9' },
    dayHeaderText: { fontWeight: 'bold', color: '#333', fontSize: 14 },
    gridCell: { borderBottomWidth: 1, borderColor: '#eee' },

    blocksContainer: { position: 'absolute', top: 40, left: 0, right: 0, bottom: 0 },
    lectureBlock: { position: 'absolute', left: 2, borderRadius: 6, padding: 6, overflow: 'hidden', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1 },
    blockTitle: { color: '#fff', fontSize: 9, fontWeight: '900', lineHeight: 11 },
    blockTime: { color: '#fff', fontSize: 8, marginTop: 2, fontWeight: '500' },

    // List View Styles
    listContainer: { flex: 1, padding: 16 },
    dayGroup: { marginBottom: 25 },
    dayGroupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 4 },
    dayGroupTitle: { fontSize: 18, fontWeight: '900', color: '#333' },
    dayBadge: { backgroundColor: '#7B1113', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
    dayBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
    listCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 12, elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8 },
    cardAccent: { width: 4, height: '80%', backgroundColor: '#7B1113', borderRadius: 2, marginRight: 12 },
    cardContent: { flex: 1 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
    cardCourseName: { fontSize: 15, fontWeight: 'bold', color: '#333', flex: 1, marginRight: 8 },
    sourceBadge: { backgroundColor: '#f0f0f0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    sourceText: { fontSize: 9, color: '#888', fontWeight: 'bold', textTransform: 'uppercase' },
    cardDetails: { flexDirection: 'row', gap: 15, marginBottom: 4 },
    detailItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    detailText: { fontSize: 12, color: '#555', fontWeight: '500' },
    deptItem: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    deptText: { fontSize: 10, color: '#999' },

    emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 100 },
    emptyText: { marginTop: 15, fontSize: 16, color: '#999', fontWeight: '500' },
    clearSearchText: { marginTop: 10, color: '#7B1113', fontWeight: 'bold', fontSize: 14 },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
    modalContent: { 
        backgroundColor: '#fff', 
        borderTopLeftRadius: 30, 
        borderTopRightRadius: 30, 
        paddingHorizontal: 24, 
        paddingTop: 24, 
        maxHeight: SCREEN_HEIGHT * 0.9 
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1A1A1A' },
    closeModalBtn: { padding: 4 },
    
    formSection: { marginBottom: 20 },
    sectionLabel: { fontSize: 13, fontWeight: '700', color: '#666', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
    
    pickerTrigger: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        backgroundColor: '#F5F7FA', 
        borderRadius: 12, 
        paddingHorizontal: 16, 
        paddingVertical: 14,
        borderWidth: 1,
        borderColor: '#E1E8ED'
    },
    pickerLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    pickerText: { fontSize: 15, color: '#333', fontWeight: '500' },
    
    dayBtnRow: { flexDirection: 'row', justifyContent: 'space-between' },
    dayBtn: { 
        flex: 1, 
        marginHorizontal: 3, 
        paddingVertical: 10, 
        borderRadius: 10, 
        backgroundColor: '#F5F7FA', 
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E1E8ED'
    },
    activeDayBtn: { backgroundColor: THEME.primary, borderColor: THEME.primary },
    dayBtnText: { fontSize: 12, fontWeight: 'bold', color: '#666' },
    activeDayBtnText: { color: '#fff' },
    
    timeChartContainer: { 
        backgroundColor: '#F5F7FA', 
        borderRadius: 16, 
        padding: 16,
        borderWidth: 1,
        borderColor: '#E1E8ED'
    },
    timeInputsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
    timeInputBox: { flex: 1, alignItems: 'center' },
    timeInputLabel: { fontSize: 10, fontWeight: 'bold', color: '#888', marginBottom: 4, textTransform: 'uppercase' },
    timeTextInput: { 
        fontSize: 18, 
        fontWeight: '700', 
        color: THEME.primary, 
        paddingVertical: 4, 
        textAlign: 'center',
        width: '80%',
        borderBottomWidth: 2,
        borderBottomColor: THEME.secondary
    },
    
    availabilityPreview: { marginTop: 5 },
    previewTitle: { fontSize: 11, fontWeight: 'bold', color: '#555', marginBottom: 12 },
    previewChart: { height: 70, justifyContent: 'flex-end' },
    chartTimeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 2 },
    chartTimeText: { fontSize: 9, color: '#999', fontWeight: 'bold' },
    chartBar: { height: 24, backgroundColor: '#E1E8ED', borderRadius: 12, overflow: 'hidden', flexDirection: 'row', position: 'relative' },
    chartSlot: { flex: 1, borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.3)' },
    busyBlock: { position: 'absolute', height: '100%', backgroundColor: '#FFEBEE', borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#EF5350' },
    selectionBlock: { position: 'absolute', height: '100%', backgroundColor: '#E8F5E9', borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#4CAF50', zIndex: 5 },
    
    chartLegend: { flexDirection: 'row', gap: 15, marginTop: 10 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    legendDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1 },
    legendText: { fontSize: 10, color: '#777', fontWeight: '600' },
    
    modalFooter: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        paddingVertical: 20, 
        borderTopWidth: 1, 
        borderTopColor: '#F0F0F0',
        marginTop: 10
    },
    deleteCircleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFEBEE', justifyContent: 'center', alignItems: 'center' },
    cancelLink: { paddingHorizontal: 20 },
    cancelLinkText: { fontSize: 15, color: '#666', fontWeight: '600' },
    mainSaveBtn: { flex: 2, borderRadius: 12, overflow: 'hidden' },
    saveGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
    saveBtnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    
    pickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
    pickerContent: { backgroundColor: '#fff', borderRadius: 20, padding: 20, maxHeight: 450 },
    pickerTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15 },
    pickerSubTitle: { fontSize: 13, color: '#888', marginBottom: 10 },
    pickerItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
    pickerItemText: { fontSize: 15, color: '#333' },
    courseCodeText: { fontSize: 11, color: THEME.primary, fontWeight: 'bold', marginBottom: 2 },
    closeBtn: { marginTop: 15, paddingVertical: 12, alignItems: 'center' },
    closeBtnText: { fontSize: 15, color: THEME.primary, fontWeight: 'bold' },
    noResults: { textAlign: 'center', padding: 20, color: '#999', fontStyle: 'italic' },
    
    emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 80 },
    emptyText: { marginTop: 16, fontSize: 16, color: '#999' },
    clearSearchText: { marginTop: 12, color: THEME.primary, fontWeight: 'bold' },
    
    loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { marginTop: 15, color: '#666', fontSize: 15 },

    zoomControls: { position: 'absolute', bottom: 30, right: 20, zIndex: 100 },
    zoomBtn: { backgroundColor: '#7B1113', width: 48, height: 48, borderRadius: 16, justifyContent: 'center', alignItems: 'center', elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 4.65 },
});

export default TimetableManagementScreen;
