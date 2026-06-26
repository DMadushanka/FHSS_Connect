import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    Modal,
    StyleSheet,
    Alert,
    ActivityIndicator,
    FlatList,
    TextInput,
    Dimensions,
    Platform,
    StatusBar as RNStatusBar,
    KeyboardAvoidingView as RNKeyboardAvoidingView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { courseService, miscService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const ManageCoursesScreen = () => {
    const navigation = useNavigation();
    const [courses, setCourses] = useState([]);
    const [filteredCourses, setFilteredCourses] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');

    const [userRole, setUserRole] = useState(null);
    const [userProfile, setUserProfile] = useState(null);

    // Modal State
    const [showModal, setShowModal] = useState(false);
    const [showDeptPicker, setShowDeptPicker] = useState(false);
    const [editingCourse, setEditingCourse] = useState(null);
    const [formData, setFormData] = useState({ code: '', name: '', departmentId: '', departmentName: '' });
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);

    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        filterCourses();
    }, [courses, searchQuery]);

    const loadData = async () => {
        setLoading(true);
        try {
            const currentUser = authService.getCurrentUser();
            let role = 'student';
            let profile = null;
            if (currentUser) {
                role = await authService.getUserRole(currentUser.uid);
                profile = await authService.getUserProfile(currentUser.uid);
                setUserRole(role);
                setUserProfile(profile);
            }

            const [coursesData, deptsData] = await Promise.all([
                courseService.getAllCourses(),
                miscService.getDepartments()
            ]);

            setDepartments(deptsData || []);

            let loadedCourses = coursesData || [];
            if (role === 'Department_Admin' && profile && profile.departmentId) {
                loadedCourses = loadedCourses.filter(c => c.departmentId === profile.departmentId);
            }
            setCourses(loadedCourses);
        } catch (error) {
            console.error('Error loading data:', error);
            Alert.alert('Error', 'Failed to load courses or departments.');
        } finally {
            setLoading(false);
        }
    };

    const filterCourses = () => {
        if (!searchQuery.trim()) {
            setFilteredCourses(courses);
        } else {
            const q = searchQuery.toLowerCase();
            setFilteredCourses(
                courses.filter(c =>
                    c.name.toLowerCase().includes(q) ||
                    c.code.toLowerCase().includes(q)
                )
            );
        }
    };

    const openModal = (course = null) => {
        if (course) {
            setEditingCourse(course);
            setFormData({
                code: course.code,
                name: course.name,
                departmentId: course.departmentId || '',
                departmentName: course.departmentName || ''
            });
        } else {
            setEditingCourse(null);
            setFormData({
                code: '',
                name: '',
                departmentId: userRole === 'Department_Admin' ? userProfile?.departmentId : '',
                departmentName: userRole === 'Department_Admin' ? (userProfile?.department || userProfile?.departmentName) : ''
            });
        }
        setShowModal(true);
    };

    const handleSave = async () => {
        if (!formData.code.trim() || !formData.name.trim() || !formData.departmentId) {
            Alert.alert('Validation', 'Please fill in all fields including Department.');
            return;
        }

        setSaving(true);
        try {
            if (editingCourse) {
                await courseService.updateCourse(editingCourse.id, formData);
                Alert.alert('Success', 'Course updated successfully.');
            } else {
                await courseService.addCourse(formData);
                Alert.alert('Success', 'Course added successfully.');
            }
            loadData();
            setShowModal(false);
        } catch (error) {
            console.error('Save error:', error);
            Alert.alert('Error', 'Failed to save course.');
        } finally {
            setSaving(false);
        }
    };

    const handleBulkUpload = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
                copyToCacheDirectory: true
            });

            if (result.canceled) return;

            setUploading(true);
            const asset = result.assets ? result.assets[0] : result;
            const fileUri = asset.uri;
            
            let content = await FileSystem.readAsStringAsync(fileUri);
            
            // Remove BOM if present
            if (content.charCodeAt(0) === 0xFEFF) {
                content = content.substring(1);
            }

            const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
            if (lines.length <= 1) {
                Alert.alert('Error', 'The CSV file is empty or only contains a header.');
                setUploading(false);
                return;
            }

            const newCourses = [];
            let skipped = 0;

            // Simple CSV parser that handles commas inside quotes
            const parseCSVLine = (line) => {
                const result = [];
                let cur = '';
                let inQuotes = false;
                for (let i = 0; i < line.length; i++) {
                    const char = line[i];
                    const nextChar = line[i+1];
                    if (char === '"' && inQuotes && nextChar === '"') {
                        cur += '"';
                        i++;
                    } else if (char === '"') {
                        inQuotes = !inQuotes;
                    } else if (char === ',' && !inQuotes) {
                        result.push(cur.trim());
                        cur = '';
                    } else {
                        cur += char;
                    }
                }
                result.push(cur.trim());
                return result;
            };

            for (let i = 1; i < lines.length; i++) {
                const parts = parseCSVLine(lines[i]);
                
                if (parts.length >= 3) {
                    const code = parts[0];
                    const name = parts[1];
                    const deptName = parts[2];

                    if (!code || !name || !deptName) {
                        skipped++;
                        continue;
                    }

                    const dept = departments.find(d => 
                        d.name.trim().toLowerCase() === deptName.toLowerCase()
                    );
                    
                    newCourses.push({
                        code,
                        name,
                        departmentName: dept ? dept.name : deptName,
                        departmentId: dept ? dept.id : 'unknown',
                        source: 'bulk'
                    });
                } else {
                    skipped++;
                }
            }

            if (newCourses.length === 0) {
                Alert.alert('Error', 'No valid courses found. Ensure your CSV has 3 columns: Unit No., Description, Department');
            } else {
                // Use bulk add for better performance
                const BATCH_SIZE = 450;
                for (let i = 0; i < newCourses.length; i += BATCH_SIZE) {
                    const batch = newCourses.slice(i, i + BATCH_SIZE);
                    await courseService.addCoursesBulk(batch);
                }
                
                Alert.alert('Success', `Imported ${newCourses.length} courses.${skipped > 0 ? ` Skipped ${skipped} invalid rows.` : ''}`);
                loadData();
            }
        } catch (error) {
            console.error('Upload error:', error);
            Alert.alert('Upload Failed', error.message);
        } finally {
            setUploading(false);
        }
    };

    const handleDelete = (id) => {
        Alert.alert(
            'Delete Course',
            'Are you sure you want to delete this course?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await courseService.deleteCourse(id);
                            loadData();
                        } catch (error) {
                            Alert.alert('Error', 'Failed to delete course.');
                        }
                    }
                }
            ]
        );
    };



    const renderItem = ({ item }) => (
        <View style={styles.card}>
            <View style={styles.cardInfo}>
                <View style={styles.courseIcon}>
                    <Text style={styles.courseIconText}>{item.code.substring(0, 2).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.courseCode}>{item.code}</Text>
                    <Text style={styles.courseName}>{item.name}</Text>
                    <Text style={styles.deptTag}>{item.departmentName}</Text>
                </View>
            </View>
            <View style={styles.cardActions}>
                <TouchableOpacity onPress={() => openModal(item)} style={styles.actionBtn}>
                    <Ionicons name="create-outline" size={20} color="#1976D2" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item.id)} style={styles.actionBtn}>
                    <Ionicons name="trash-outline" size={20} color="#D32F2F" />
                </TouchableOpacity>
            </View>
        </View>
    );

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />

            <View style={styles.headerContainer}>
                <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.headerGradient}>
                    <View style={styles.headerTop}>
                        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                            <Ionicons name="arrow-back" size={24} color="#fff" />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>Courses</Text>
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity onPress={handleBulkUpload} style={styles.addBtn} disabled={uploading}>
                                {uploading ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="cloud-upload-outline" size={22} color="#fff" />}
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => openModal()} style={styles.addBtn}>
                                <Ionicons name="add" size={24} color="#fff" />
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View style={styles.searchContainer}>
                        <Ionicons name="search" size={20} color="#999" style={{ marginRight: 8 }} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search course code or name..."
                            placeholderTextColor="#ccc"
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                </LinearGradient>
            </View>

            <View style={styles.content}>
                {loading ? (
                    <View style={styles.center}>
                        <ActivityIndicator size="large" color="#7B1113" />
                    </View>
                ) : (
                    <FlatList
                        data={filteredCourses}
                        renderItem={renderItem}
                        keyExtractor={item => item.id}
                        contentContainerStyle={styles.listContent}
                        ListEmptyComponent={
                            <View style={styles.emptyContainer}>
                                <Ionicons name="book-outline" size={48} color="#ccc" />
                                <Text style={styles.emptyText}>No courses found.</Text>
                            </View>
                        }
                    />
                )}
            </View>

            <Modal visible={showModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <RNKeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                        style={{ width: '100%' }}
                    >
                        <View style={styles.modalContent}>
                            <Text style={styles.modalTitle}>{editingCourse ? 'Edit Course' : 'Add Course'}</Text>

                            <View style={styles.formGroup}>
                                <Text style={styles.label}>Course Code</Text>
                                <TextInput
                                    style={styles.input}
                                    value={formData.code}
                                    onChangeText={text => setFormData({ ...formData, code: text })}
                                    placeholder="e.g. SENG 11112"
                                />
                            </View>

                            <View style={styles.formGroup}>
                                <Text style={styles.label}>Course Name</Text>
                                <TextInput
                                    style={styles.input}
                                    value={formData.name}
                                    onChangeText={text => setFormData({ ...formData, name: text })}
                                    placeholder="e.g. Intro to Programing"
                                />
                            </View>

                             <View style={styles.formGroup}>
                                <Text style={styles.label}>Department</Text>
                                <TouchableOpacity 
                                    style={[styles.pickerTrigger, userRole === 'Department_Admin' && { backgroundColor: '#F1F5F9' }]} 
                                    onPress={() => {
                                        if (userRole === 'Department_Admin') {
                                            Alert.alert('Restricted', 'As a Department Admin, you can only manage courses in your own department.');
                                            return;
                                        }
                                        setShowDeptPicker(true);
                                    }}
                                    activeOpacity={userRole === 'Department_Admin' ? 1 : 0.7}
                                >
                                    <Text style={[
                                        styles.pickerText, 
                                        !formData.departmentName && { color: '#999' },
                                        userRole === 'Department_Admin' && { color: '#64748B' }
                                    ]}>
                                        {formData.departmentName || 'Select Department'}
                                    </Text>
                                    <Ionicons name="chevron-down" size={20} color={userRole === 'Department_Admin' ? '#94A3B8' : '#666'} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.modalBtnContainer}>
                                <TouchableOpacity onPress={() => setShowModal(false)} style={styles.cancelBtn}>
                                    <Text style={styles.cancelBtnText}>Cancel</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={handleSave} style={styles.saveBtn} disabled={saving}>
                                    {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </RNKeyboardAvoidingView>
                </View>
            </Modal>

            {/* Department Picker Modal */}
            <Modal visible={showDeptPicker} transparent animationType="fade">
                <View style={styles.deptPickerOverlay}>
                    <View style={styles.deptPickerContent}>
                        <Text style={styles.pickerTitle}>Select Department</Text>
                        <FlatList
                            data={departments}
                            keyExtractor={item => item.id}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    style={styles.deptItem}
                                    onPress={() => {
                                        setFormData({ ...formData, departmentId: item.id, departmentName: item.name });
                                        setShowDeptPicker(false);
                                    }}
                                >
                                    <Text style={styles.deptItemText}>{item.name}</Text>
                                    {formData.departmentId === item.id && <Ionicons name="checkmark" size={20} color="#7B1113" />}
                                </TouchableOpacity>
                            )}
                        />
                        <TouchableOpacity onPress={() => setShowDeptPicker(false)} style={styles.closePickerBtn}>
                            <Text style={styles.closePickerText}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F7FA' },
    headerContainer: { borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' },
    headerGradient: { paddingTop: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 10 : 40, paddingHorizontal: 16, paddingBottom: 20 },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    headerTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
    backBtn: { padding: 4 },
    addBtn: { backgroundColor: 'rgba(255,255,255,0.2)', padding: 8, borderRadius: 20 },
    searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 12, paddingHorizontal: 12, height: 44 },
    searchInput: { flex: 1, color: '#fff', fontSize: 15 },
    content: { flex: 1 },
    listContent: { padding: 16 },
    card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
    cardInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    courseIcon: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#F5E6CC', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    courseIconText: { color: '#B8860B', fontWeight: 'bold', fontSize: 14 },
    courseCode: { fontSize: 14, fontWeight: 'bold', color: '#7B1113' },
    courseName: { fontSize: 16, color: '#333', marginTop: 2 },
    deptTag: { fontSize: 11, color: '#666', marginTop: 4, backgroundColor: '#f0f0f0', alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    cardActions: { flexDirection: 'row' },
    actionBtn: { padding: 8, marginLeft: 8 },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', borderRadius: 20, padding: 24 },
    modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginBottom: 20 },
    formGroup: { marginBottom: 16 },
    label: { fontSize: 13, color: '#666', marginBottom: 6 },
    input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 12, padding: 12, fontSize: 15 },
    pickerTrigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: '#ddd', borderRadius: 12, padding: 12 },
    pickerText: { fontSize: 15, color: '#333' },
    modalBtnContainer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 10 },
    cancelBtn: { paddingVertical: 12, paddingHorizontal: 20 },
    cancelBtnText: { color: '#666', fontSize: 16, fontWeight: '600' },
    saveBtn: { backgroundColor: '#7B1113', paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12, minWidth: 100, alignItems: 'center' },
    saveBtnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    emptyContainer: { alignItems: 'center', marginTop: 100 },
    emptyText: { marginTop: 12, color: '#999', fontSize: 16 },
    deptPickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
    deptPickerContent: { backgroundColor: '#fff', width: '80%', borderRadius: 16, padding: 20, maxHeight: '70%' },
    pickerTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15, textAlign: 'center' },
    deptItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#eee' },
    deptItemText: { fontSize: 16, color: '#444' },
    closePickerBtn: { marginTop: 15, alignItems: 'center' },
    closePickerText: { color: '#7B1113', fontWeight: 'bold', fontSize: 16 },
    emptyWarning: { textAlign: 'center', color: '#B71C1C', padding: 20 }
});

export default ManageCoursesScreen;
