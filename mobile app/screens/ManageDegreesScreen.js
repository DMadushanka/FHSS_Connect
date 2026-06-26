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
    ScrollView,
    KeyboardAvoidingView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { miscService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width, height } = Dimensions.get('window');

const ManageDegreesScreen = () => {
    const navigation = useNavigation();
    const [departments, setDepartments] = useState([]);
    const [selectedDept, setSelectedDept] = useState(null);
    const [degrees, setDegrees] = useState([]);
    const [filteredDegrees, setFilteredDegrees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [degreesLoading, setDegreesLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isDeptAdmin, setIsDeptAdmin] = useState(false);

    // Modal States
    const [showDeptPicker, setShowDeptPicker] = useState(false);
    const [showDegreeModal, setShowDegreeModal] = useState(false);
    const [editingDegree, setEditingDegree] = useState(null);
    const [formData, setFormData] = useState({ name: '' });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        loadDepartments();
    }, []);

    useEffect(() => {
        if (selectedDept) {
            loadDegrees(selectedDept.id);
        } else {
            setDegrees([]);
            setFilteredDegrees([]);
        }
    }, [selectedDept]);

    useEffect(() => {
        filterDegrees();
    }, [degrees, searchQuery]);

    const loadDepartments = async () => {
        setLoading(true);
        try {
            const data = await miscService.getDepartments();
            setDepartments(data || []);

            const currentUser = authService.getCurrentUser();
            if (currentUser) {
                const role = await authService.getUserRole(currentUser.uid);
                const profile = await authService.getUserProfile(currentUser.uid);
                if (role === 'Department_Admin' && profile && profile.departmentId) {
                    setIsDeptAdmin(true);
                    const myDept = data.find(d => d.id === profile.departmentId);
                    if (myDept) {
                        setSelectedDept(myDept);
                    } else {
                        setSelectedDept({ id: profile.departmentId, name: profile.department || profile.departmentName });
                    }
                }
            }
        } catch (error) {
            console.error('Error loading departments:', error);
            Alert.alert('Error', 'Failed to load departments.');
        } finally {
            setLoading(false);
        }
    };

    const loadDegrees = async (deptId) => {
        setDegreesLoading(true);
        try {
            const data = await miscService.getDegrees(deptId);
            setDegrees(data || []);
        } catch (error) {
            console.error('Error loading degrees:', error);
            Alert.alert('Error', 'Failed to load degrees.');
        } finally {
            setDegreesLoading(false);
        }
    };

    const filterDegrees = () => {
        if (!searchQuery.trim()) {
            setFilteredDegrees(degrees);
        } else {
            const q = searchQuery.toLowerCase();
            setFilteredDegrees(
                degrees.filter(d => d.name.toLowerCase().includes(q))
            );
        }
    };

    const openDegreeModal = (degree = null) => {
        if (degree) {
            setEditingDegree(degree);
            setFormData({ name: degree.name });
        } else {
            setEditingDegree(null);
            setFormData({ name: '' });
        }
        setShowDegreeModal(true);
    };

    const handleSaveDegree = async () => {
        if (!selectedDept) {
            Alert.alert('Error', 'Please select a department first.');
            return;
        }
        if (!formData.name.trim()) {
            Alert.alert('Validation', 'Please enter a degree name.');
            return;
        }

        setSaving(true);
        try {
            if (editingDegree) {
                await miscService.updateDegree(selectedDept.id, editingDegree.id, formData);
                Alert.alert('Success', 'Degree updated successfully.');
            } else {
                await miscService.addDegree(selectedDept.id, formData);
                Alert.alert('Success', 'Degree added successfully.');
            }
            loadDegrees(selectedDept.id);
            setShowDegreeModal(false);
        } catch (error) {
            console.error('Save error:', error);
            Alert.alert('Error', 'Failed to save degree.');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteDegree = (id) => {
        Alert.alert(
            'Delete Degree',
            'Are you sure you want to delete this degree?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await miscService.deleteDegree(selectedDept.id, id);
                            loadDegrees(selectedDept.id);
                        } catch (error) {
                            Alert.alert('Error', 'Failed to delete degree.');
                        }
                    }
                }
            ]
        );
    };

    const renderDegreeItem = ({ item }) => (
        <View style={styles.card}>
            <View style={styles.cardInfo}>
                <Ionicons name="school-outline" size={24} color="#7B1113" style={{ marginRight: 12 }} />
                <Text style={styles.degreeName}>{item.name}</Text>
            </View>
            <View style={styles.cardActions}>
                <TouchableOpacity onPress={() => openDegreeModal(item)} style={styles.actionBtn}>
                    <Ionicons name="create-outline" size={20} color="#1976D2" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteDegree(item.id)} style={styles.actionBtn}>
                    <Ionicons name="trash-outline" size={20} color="#D32F2F" />
                </TouchableOpacity>
            </View>
        </View>
    );

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color="#7B1113" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />

            <View style={styles.headerContainer}>
                <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.headerGradient}>
                    <View style={styles.headerTop}>
                        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                            <Ionicons name="arrow-back" size={24} color="#fff" />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>Manage Degrees</Text>
                        <TouchableOpacity onPress={() => openDegreeModal()} style={styles.addBtn}>
                            <Ionicons name="add" size={24} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    {/* Department Selector */}
                    <TouchableOpacity
                        style={[styles.deptSelector, isDeptAdmin && { opacity: 0.8 }]}
                        onPress={() => {
                            if (isDeptAdmin) {
                                Alert.alert('Restricted', 'As a Department Admin, you can only view and manage degrees in your own department.');
                                return;
                            }
                            setShowDeptPicker(true);
                        }}
                        activeOpacity={isDeptAdmin ? 1 : 0.7}
                    >
                        <View style={styles.deptSelectorContent}>
                            <Ionicons name="business" size={20} color="#fff" style={{ marginRight: 8 }} />
                            <Text style={styles.deptSelectorText}>
                                {selectedDept ? selectedDept.name : 'Select Department'}
                            </Text>
                        </View>
                        <Ionicons name="chevron-down" size={20} color={isDeptAdmin ? 'rgba(255,255,255,0.4)' : '#fff'} />
                    </TouchableOpacity>

                    <View style={styles.searchContainer}>
                        <Ionicons name="search" size={20} color="#999" style={{ marginRight: 8 }} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search degrees..."
                            placeholderTextColor="#ccc"
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                </LinearGradient>
            </View>

            <View style={styles.content}>
                {degreesLoading ? (
                    <View style={styles.center}>
                        <ActivityIndicator size="large" color="#7B1113" />
                    </View>
                ) : (
                    <FlatList
                        data={filteredDegrees}
                        renderItem={renderDegreeItem}
                        keyExtractor={item => item.id}
                        contentContainerStyle={styles.listContent}
                        ListEmptyComponent={
                            <View style={styles.emptyContainer}>
                                <Ionicons name="school-outline" size={48} color="#ccc" />
                                <Text style={styles.emptyText}>
                                    {selectedDept ? 'No degrees found for this department.' : 'Please select a department.'}
                                </Text>
                            </View>
                        }
                    />
                )}
            </View>

            {/* Department Picker Modal */}
            <Modal visible={showDeptPicker} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.pickerContent}>
                        <View style={styles.pickerHeader}>
                            <Text style={styles.pickerTitle}>Select Department</Text>
                            <TouchableOpacity onPress={() => setShowDeptPicker(false)}>
                                <Ionicons name="close" size={24} color="#333" />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={styles.pickerList}>
                            {departments.map((dept) => (
                                <TouchableOpacity
                                    key={dept.id}
                                    style={[
                                        styles.pickerItem,
                                        selectedDept?.id === dept.id && styles.pickerItemActive
                                    ]}
                                    onPress={() => {
                                        setSelectedDept(dept);
                                        setShowDeptPicker(false);
                                    }}
                                >
                                    <Text style={[
                                        styles.pickerItemText,
                                        selectedDept?.id === dept.id && styles.pickerItemTextActive
                                    ]}>
                                        {dept.name}
                                    </Text>
                                    {selectedDept?.id === dept.id && (
                                        <Ionicons name="checkmark" size={20} color="#7B1113" />
                                    )}
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Degree Add/Edit Modal */}
            <Modal visible={showDegreeModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <KeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                        style={{ width: '100%' }}
                    >
                        <View style={styles.modalContent}>
                            <Text style={styles.modalTitle}>{editingDegree ? 'Edit Degree' : 'Add Degree'}</Text>

                            <View style={styles.formGroup}>
                                <Text style={styles.label}>Degree Name</Text>
                                <TextInput
                                    style={styles.input}
                                    value={formData.name}
                                    onChangeText={text => setFormData({ ...formData, name: text })}
                                    placeholder="e.g. B.Sc. in Computer Science"
                                />
                            </View>

                            <View style={styles.modalBtnContainer}>
                                <TouchableOpacity onPress={() => setShowDegreeModal(false)} style={styles.cancelBtn}>
                                    <Text style={styles.cancelBtnText}>Cancel</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={handleSaveDegree} style={styles.saveBtn} disabled={saving}>
                                    {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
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
    deptSelector: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255,255,255,0.2)',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12
    },
    deptSelectorContent: { flexDirection: 'row', alignItems: 'center' },
    deptSelectorText: { color: '#fff', fontSize: 16, fontWeight: '600' },
    searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 12, paddingHorizontal: 12, height: 44 },
    searchInput: { flex: 1, color: '#fff', fontSize: 15 },
    content: { flex: 1 },
    listContent: { padding: 16 },
    card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
    cardInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    degreeName: { fontSize: 16, fontWeight: '600', color: '#333' },
    cardActions: { flexDirection: 'row' },
    actionBtn: { padding: 8, marginLeft: 8 },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', borderRadius: 20, padding: 24 },
    modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginBottom: 20 },
    formGroup: { marginBottom: 20 },
    label: { fontSize: 14, color: '#666', marginBottom: 8 },
    input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 12, padding: 12, fontSize: 16 },
    modalBtnContainer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
    cancelBtn: { paddingVertical: 12, paddingHorizontal: 20 },
    cancelBtnText: { color: '#666', fontSize: 16, fontWeight: '600' },
    saveBtn: { backgroundColor: '#7B1113', paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12, minWidth: 100, alignItems: 'center' },
    saveBtnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
    emptyContainer: { alignItems: 'center', marginTop: 100 },
    emptyText: { marginTop: 12, color: '#999', fontSize: 16, textAlign: 'center', paddingHorizontal: 40 },
    pickerContent: { backgroundColor: '#fff', borderRadius: 20, padding: 20, maxHeight: height * 0.7 },
    pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: '#eee', paddingBottom: 10 },
    pickerTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
    pickerList: { marginBottom: 10 },
    pickerItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#f9f9f9', borderRadius: 8 },
    pickerItemActive: { backgroundColor: '#fdf3f3' },
    pickerItemText: { fontSize: 16, color: '#444' },
    pickerItemTextActive: { color: '#7B1113', fontWeight: 'bold' }
});

export default ManageDegreesScreen;
