import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    StatusBar,
    Dimensions,
    Alert,
    TextInput,
    Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { THEME } from '../constants/Theme';
import { attendanceService } from '../services/attendanceService';
import { courseService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { db } from '../config/firebase';
import { doc, getDoc } from 'firebase/firestore';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';

const { width } = Dimensions.get('window');

export default function AttendanceReportScreen({ navigation, route }) {
    const [courses, setCourses] = useState([]);
    const [selectedCourse, setSelectedCourse] = useState(null);
    const [reportData, setReportData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [fetchingReport, setFetchingReport] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchVisible, setIsSearchVisible] = useState(false);
    const [selectedMedium, setSelectedMedium] = useState('EML');
    const [userProfile, setUserProfile] = useState(null);

    useEffect(() => {
        fetchInitialData();
    }, []);

    const fetchInitialData = async () => {
        try {
            setLoading(true);
            const currentUser = authService.getCurrentUser();
            if (!currentUser) {
                Alert.alert('Error', 'User not authenticated');
                setLoading(false);
                return;
            }

            const profile = await authService.getUserProfile(currentUser.uid);
            setUserProfile(profile);
            const userRole = profile?.role || 'student';
            const permissions = await authService.getUserPermissions(currentUser.uid);
            const isFullAccess = userRole === 'admin' || userRole === 'board' || permissions?.manage_users;

            let coursesList = [];
            if (isFullAccess) {
                coursesList = await courseService.getAllCourses();
            } else {
                // Lecturer: only their assigned courses
                const assignedIds = profile?.savedCourses || [];
                if (assignedIds.length > 0) {
                    const coursesSnap = await Promise.all(
                        assignedIds.map(id => getDoc(doc(db, 'courses', id)))
                    );
                    coursesList = coursesSnap
                        .filter(s => s.exists())
                        .map(s => ({ id: s.id, ...s.data() }));
                    // Sort by code as in courseService
                    coursesList.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
                }
            }
            setCourses(coursesList);

            // If passed via params (e.g. from a specific course view)
            if (route.params?.courseId) {
                const found = coursesList.find(c => c.id === route.params.courseId);
                if (found) {
                    setSelectedCourse(found);
                    let med = 'EML';
                    if (!isFullAccess && profile?.savedCoursesMediums) {
                        const assigned = profile.savedCoursesMediums[found.id];
                        if (assigned) {
                            const list = Array.isArray(assigned) 
                                ? assigned 
                                : (typeof assigned === 'string' ? assigned.split(',').map(m => m.trim()) : [assigned]);
                            if (list.length > 0) {
                                med = list[0];
                            }
                        }
                    }
                    setSelectedMedium(med);
                    handleFetchReport(found.id, med);
                }
            }
        } catch (error) {
            console.error('Error fetching initial data:', error);
            Alert.alert('Error', 'Failed to load courses');
        } finally {
            setLoading(false);
        }
    };

    const handleFetchReport = async (courseId, medium = selectedMedium) => {
        try {
            setFetchingReport(true);
            const data = await attendanceService.getCourseReportData(courseId, medium);
            setReportData(data);
        } catch (error) {
            Alert.alert('Error', 'Failed to generate attendance report');
        } finally {
            setFetchingReport(false);
        }
    };

    const downloadExcel = async () => {
        if (!reportData || !selectedCourse) return;

        try {
            setLoading(true);

            // 1. Prepare Data for Excel
            const data = [];

            // Header Row
            const headerRow = ['Student Name', 'AR Number', 'AF Number'];
            reportData.sessions.forEach((s, i) => {
                headerRow.push(`Lec ${i + 1} (${s.date || '-'})`);
            });
            headerRow.push('Total Present');
            headerRow.push('Percentage');
            data.push(headerRow);

            // Student Rows
            reportData.students.forEach(student => {
                let presentCount = 0;
                const row = [
                    student.name,
                    student.arNumber,
                    student.afNumber
                ];

                // Session Attendance
                reportData.sessions.forEach((_, index) => {
                    const att = student.attendance[index];
                    if (att && att.isPresent) {
                        row.push('P'); // Present
                        presentCount++;
                    } else if (att && att.isPresent === false) {
                        row.push('A'); // Absent
                    } else {
                        row.push('-'); // Not Recorded
                    }
                });

                // Stats
                const percentage = reportData.sessions.length > 0
                    ? Math.round((presentCount / reportData.sessions.length) * 100) + '%'
                    : '0%';

                row.push(presentCount);
                row.push(percentage);
                data.push(row);
            });

            // 2. Create Workbook and Worksheet
            const ws = XLSX.utils.aoa_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, `Attendance (${selectedMedium})`);

            // 3. Generate Excel File
            const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
            const fileName = `${selectedCourse.code}_${selectedMedium}_Attendance_${new Date().toISOString().split('T')[0]}.xlsx`;
            const fileUri = FileSystem.documentDirectory + fileName;

            await FileSystem.writeAsStringAsync(fileUri, wbout, {
                encoding: FileSystem.EncodingType.Base64
            });

            // 4. Share / Save File
            await Sharing.shareAsync(fileUri, {
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                dialogTitle: 'Download Attendance Report',
                UTI: 'com.microsoft.excel.xlsx'
            });

        } catch (error) {
            console.error('Download error:', error);
            Alert.alert('Error', 'Failed to download Excel file');
        } finally {
            setLoading(false);
        }
    };

    const renderHeader = () => (
        <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.header}>
            <View style={styles.headerTop}>
                <View style={styles.headerLeft}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#FFF" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Attendance Sheet</Text>
                    <View style={styles.badge}>
                        <Text style={styles.badgeText}>BETA</Text>
                    </View>
                </View>
                {reportData && (
                    <TouchableOpacity onPress={downloadExcel} style={styles.searchIconBtn}>
                        <Ionicons name="download-outline" size={22} color="#FFF" />
                    </TouchableOpacity>
                )}
            </View>
            
        </LinearGradient>
    );

    const renderCoursePicker = () => {
        const filteredCourses = searchQuery ? courses.filter(c =>
            c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (c.name && c.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
            (c.departmentName && c.departmentName.toLowerCase().includes(searchQuery.toLowerCase()))
        ) : courses;

        return (
            <View style={styles.pickerSection}>
                <View style={styles.pickerHeaderRow}>
                    {!isSearchVisible ? (
                        <>
                            <Text style={styles.pickerLabel}>SELECT COURSE UNIT</Text>
                            <TouchableOpacity
                                onPress={() => setIsSearchVisible(true)}
                                style={styles.searchToggleData}
                            >
                                <Ionicons name="search" size={18} color="#666" />
                            </TouchableOpacity>
                        </>
                    ) : (
                        <View style={styles.inlineSearchContainer}>
                            <Ionicons name="search" size={16} color="#999" style={{ marginRight: 6 }} />
                            <TextInput
                                style={styles.inlineSearchInput}
                                placeholder="Search Code..."
                                placeholderTextColor="#999"
                                value={searchQuery}
                                onChangeText={setSearchQuery}
                                autoFocus
                            />
                            <TouchableOpacity onPress={() => {
                                setIsSearchVisible(false);
                                setSearchQuery('');
                            }}>
                                <Ionicons name="close-circle" size={20} color="#999" />
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.courseScroll}>
                    {filteredCourses.map(course => (
                        <TouchableOpacity
                            key={course.id}
                            style={[styles.courseChip, selectedCourse?.id === course.id && styles.activeChip]}
                            onPress={async () => {
                                setSelectedCourse(course);
                                // Determine medium
                                const currentUser = authService.getCurrentUser();
                                const permissions = await authService.getUserPermissions(currentUser.uid);
                                const isFullAccess = userProfile?.role === 'admin' || userProfile?.role === 'board' || permissions?.manage_users;
                                let med = 'EML';
                                if (!isFullAccess && userProfile?.savedCoursesMediums) {
                                    const assigned = userProfile.savedCoursesMediums[course.id];
                                    if (assigned) {
                                        const list = Array.isArray(assigned)
                                            ? assigned
                                            : (typeof assigned === 'string' ? assigned.split(',').map(m => m.trim()) : [assigned]);
                                        if (list.length > 0) med = list[0];
                                    }
                                }
                                setSelectedMedium(med);
                                handleFetchReport(course.id, med);
                            }}
                        >
                            <Text style={[styles.chipText, selectedCourse?.id === course.id && styles.activeChipText]}>
                                {course.code}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View>
        );
    };

    const handleMediumChange = (medium) => {
        setSelectedMedium(medium);
        if (selectedCourse) {
            handleFetchReport(selectedCourse.id, medium);
        }
    };

    const renderMediumPicker = () => {
        if (!selectedCourse) return null;

        const isFullAccess = userProfile?.role === 'admin' || userProfile?.role === 'board';
        
        let allowedMediums = ['EML', 'SML', 'TML'];
        if (!isFullAccess && userProfile?.savedCoursesMediums) {
            const assigned = userProfile.savedCoursesMediums[selectedCourse.id];
            if (assigned) {
                allowedMediums = Array.isArray(assigned) 
                    ? assigned 
                    : (typeof assigned === 'string' ? assigned.split(',').map(m => m.trim()) : [assigned]);
            } else {
                allowedMediums = ['EML']; // default fallback
            }
        }

        // If regular lecturer has only 1 medium assigned, do not show the picker
        if (!isFullAccess && allowedMediums.length <= 1) {
            return null;
        }

        const mediums = [
            { label: 'English (EML)', value: 'EML' },
            { label: 'Sinhala (SML)', value: 'SML' },
            { label: 'Tamil (TML)', value: 'TML' }
        ].filter(med => allowedMediums.includes(med.value));

        return (
            <View style={styles.mediumPickerSection}>
                <Text style={styles.mediumPickerLabel}>SELECT MEDIUM</Text>
                <View style={styles.mediumTabsContainer}>
                    {mediums.map(med => (
                        <TouchableOpacity
                            key={med.value}
                            style={[
                                styles.mediumTab,
                                selectedMedium === med.value && styles.activeMediumTab
                            ]}
                            onPress={() => handleMediumChange(med.value)}
                        >
                            <Text style={[
                                styles.mediumTabText,
                                selectedMedium === med.value && styles.activeMediumTabText
                            ]}>
                                {med.label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
        );
    };

    const renderReportTable = () => {
        if (fetchingReport) {
            return (
                <View style={styles.centerBox}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                    <Text style={styles.loadingText}>Compiling attendance logs...</Text>
                </View>
            );
        }

        if (!reportData || reportData.students.length === 0) {
            return (
                <View style={styles.centerBox}>
                    <Ionicons name="document-text-outline" size={60} color="#DDD" />
                    <Text style={styles.emptyText}>No subscriptions found for this course and medium.</Text>
                </View>
            );
        }

        return (
            <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                <View>
                    {/* Table Header */}
                    <View style={styles.tableRow}>
                        {/* Buffer view for sticky column space */}
                        <View style={{ width: 220 }} />

                        <View style={[styles.cell, styles.headerCell, { width: 110 }]}>
                            <Text style={styles.headerCellText}>AR Number</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 110 }]}>
                            <Text style={styles.headerCellText}>AF Number</Text>
                        </View>
                        {Array.from({ length: 15 }).map((_, i) => (
                            <View key={i} style={[styles.cell, styles.headerCell, { width: 85 }]}>
                                <Text style={styles.sessionLabel}>Lec {i + 1}</Text>
                                <Text style={styles.dateLabel}>{reportData.sessions[i]?.date || '-'}</Text>
                            </View>
                        ))}

                        {/* Sticky Column Overlay */}
                        <View style={[styles.cell, styles.stickyCell, styles.headerCell]}>
                            <Text style={styles.headerCellText}>Student Name</Text>
                        </View>
                    </View>

                    {/* Table Body */}
                    <ScrollView vertical showsVerticalScrollIndicator={false}>
                        {reportData.students.map((student, index) => (
                            <View key={student.studentId} style={[styles.tableRow, index % 2 === 1 && styles.alternateRow]}>
                                {/* Buffer view for sticky column */}
                                <View style={{ width: 220 }} />

                                <View style={[styles.cell, { width: 110 }]}>
                                    <Text style={styles.arNumberText}>{student.arNumber}</Text>
                                </View>
                                <View style={[styles.cell, { width: 110 }]}>
                                    <Text style={styles.afNumberText}>{student.afNumber}</Text>
                                </View>
                                {student.attendance.map((att, i) => (
                                    <View key={i} style={[styles.cell, { width: 85 }]}>
                                        {att.isPresent === true ? (
                                            <Ionicons name="checkmark-circle" size={22} color="#2ECC71" />
                                        ) : att.isPresent === false ? (
                                            <Ionicons name="close-circle" size={22} color="#E74C3C" />
                                        ) : (
                                            <View style={styles.dash} />
                                        )}
                                    </View>
                                ))}

                                {/* Sticky Column Content */}
                                <View style={[styles.cell, styles.stickyCell, styles.nameCell]}>
                                    <Text style={styles.studentName}>{student.name}</Text>
                                </View>
                            </View>
                        ))}
                    </ScrollView>
                </View>
            </ScrollView>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />
            {renderHeader()}

            {loading ? (
                <View style={styles.centerBox}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                </View>
            ) : (
                <>
                    {renderCoursePicker()}
                    {renderMediumPicker()}
                    <View style={styles.reportContainer}>
                        {selectedCourse ? (
                            renderReportTable()
                        ) : (
                            <View style={styles.centerBox}>
                                <View style={styles.instructionBox}>
                                    <Ionicons name="arrow-up" size={30} color={THEME.maroon} />
                                    <Text style={styles.instructionText}>Select a course to generate the report</Text>
                                </View>
                            </View>
                        )}
                    </View>
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8F9FA' },
    header: {
        paddingTop: 50,
        paddingBottom: 25,
        paddingHorizontal: 20,
        borderBottomLeftRadius: 30,
        borderBottomRightRadius: 30,
        elevation: 8,
    },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, height: 40 },
    headerLeft: { flexDirection: 'row', alignItems: 'center' },
    backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    headerTitle: { fontSize: 20, fontWeight: '900', color: '#FFF' },
    badge: { marginLeft: 10, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: THEME.gold },
    badgeText: { fontSize: 10, fontWeight: '900', color: THEME.maroon },
    headerSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.7)', lineHeight: 18 },
    searchIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },

    // Course Picker & Search
    pickerSection: { marginTop: 20, paddingBottom: 10 },
    pickerHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 15, height: 40 },
    pickerLabel: { fontSize: 12, fontWeight: '800', color: '#666', letterSpacing: 0.5 },

    searchToggleData: { padding: 8, backgroundColor: '#F0F0F0', borderRadius: 8 },
    inlineSearchContainer: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F5F5F7', borderRadius: 10, paddingHorizontal: 10, height: 38 },
    inlineSearchInput: { flex: 1, fontSize: 13, color: '#333', fontWeight: '600' },

    courseScroll: { paddingHorizontal: 5, paddingBottom: 5 },
    courseChip: {
        paddingHorizontal: 16,
        paddingVertical: 2,
        borderRadius: 16,
        backgroundColor: '#FFF',
        marginRight: 12,
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.05)',
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
        minWidth: 100,
        alignItems: 'center',
        justifyContent: 'center'
    },
    activeChip: {
        backgroundColor: THEME.maroon,
        borderColor: THEME.maroon,
        transform: [{ scale: 1.05 }]
    },
    chipText: { fontSize: 14, fontWeight: '700', color: '#444' },
    activeChipText: { color: '#FFF' },

    // Medium Picker Styles
    mediumPickerSection: {
        paddingHorizontal: 20,
        marginBottom: 10,
        marginTop: 5,
    },
    mediumPickerLabel: {
        fontSize: 11,
        fontWeight: '800',
        color: '#666',
        letterSpacing: 0.5,
        marginBottom: 8,
    },
    mediumTabsContainer: {
        flexDirection: 'row',
        backgroundColor: '#EAEAEA',
        borderRadius: 10,
        padding: 3,
    },
    mediumTab: {
        flex: 1,
        paddingVertical: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
    },
    activeMediumTab: {
        backgroundColor: THEME.maroon,
        elevation: 2,
        shadowColor: '#000',
        shadowOpacity: 0.1,
        shadowRadius: 2,
        shadowOffset: { width: 0, height: 1 }
    },
    mediumTabText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#666',
    },
    activeMediumTabText: {
        color: '#FFF',
    },

    reportContainer: { flex: 1, marginTop: 10, backgroundColor: '#FFF', borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: 'hidden', elevation: 4 },
    centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    loadingText: { marginTop: 15, fontSize: 14, color: '#666', fontWeight: 'bold' },
    emptyText: { marginTop: 15, fontSize: 15, color: '#888', textAlign: 'center', lineHeight: 22 },
    instructionBox: { alignItems: 'center', opacity: 0.6 },
    instructionText: { marginTop: 15, fontSize: 16, color: '#444', textAlign: 'center', fontWeight: '600' },

    tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F0F0F0', minHeight: 60 },
    alternateRow: { backgroundColor: '#F8F9FA' },
    cell: { padding: 10, justifyContent: 'center', alignItems: 'center', width: 90 },

    // Sticky Column Styles
    stickyCell: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        backgroundColor: '#FFF',
        borderRightWidth: 1,
        borderRightColor: '#E0E0E0',
        elevation: 4,
        shadowColor: '#000',
        shadowOpacity: 0.1,
        shadowRadius: 4,
        shadowOffset: { width: 2, height: 0 },
        zIndex: 10,
        width: 220, // Fixed width for sticky column
        paddingLeft: 16
    },
    nameCell: { alignItems: 'flex-start' },

    headerCell: { backgroundColor: '#F1F3F5', height: 65, borderTopWidth: 1, borderTopColor: '#EEE' },
    headerCellText: { fontSize: 11, fontWeight: '800', color: '#555', textTransform: 'uppercase', textAlign: 'center' },

    sessionLabel: { fontSize: 11, fontWeight: '800', color: THEME.maroon },
    dateLabel: { fontSize: 9, color: '#888', marginTop: 3, fontWeight: '500' },

    studentName: { fontSize: 13, fontWeight: '700', color: '#222' },
    afTextSmall: { fontSize: 9, color: '#888', marginTop: 2 },
    afNumberText: { fontSize: 12, color: '#444', fontWeight: '600', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },
    arNumberText: { fontSize: 12, color: '#444', fontWeight: '600', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' },

    dash: { width: 12, height: 2, backgroundColor: '#E0E0E0', borderRadius: 1 }
});
