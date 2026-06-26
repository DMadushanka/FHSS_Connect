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
    KeyboardAvoidingView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { miscService } from '../services/firestoreService';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const ManageDepartmentsScreen = () => {
    const navigation = useNavigation();
    const [departments, setDepartments] = useState([]);
    const [filteredDepartments, setFilteredDepartments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');

    // Modal State
    const [showModal, setShowModal] = useState(false);
    const [editingDept, setEditingDept] = useState(null);
    const [formData, setFormData] = useState({ name: '' });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        loadDepartments();
    }, []);

    useEffect(() => {
        filterDepartments();
    }, [departments, searchQuery]);

    const loadDepartments = async () => {
        setLoading(true);
        try {
            const data = await miscService.getDepartments();
            setDepartments(data || []);
        } catch (error) {
            console.error('Error loading departments:', error);
            Alert.alert('Error', 'Failed to load departments.');
        } finally {
            setLoading(false);
        }
    };

    const filterDepartments = () => {
        if (!searchQuery.trim()) {
            setFilteredDepartments(departments);
        } else {
            const q = searchQuery.toLowerCase();
            setFilteredDepartments(
                departments.filter(d => d.name.toLowerCase().includes(q))
            );
        }
    };

    const openModal = (dept = null) => {
        if (dept) {
            setEditingDept(dept);
            setFormData({ name: dept.name });
        } else {
            setEditingDept(null);
            setFormData({ name: '' });
        }
        setShowModal(true);
    };

    const handleSave = async () => {
        if (!formData.name.trim()) {
            Alert.alert('Validation', 'Please enter a department name.');
            return;
        }

        setSaving(true);
        try {
            if (editingDept) {
                await miscService.updateDepartment(editingDept.id, formData);
                Alert.alert('Success', 'Department updated successfully.');
            } else {
                await miscService.addDepartment(formData);
                Alert.alert('Success', 'Department added successfully.');
            }
            loadDepartments();
            setShowModal(false);
        } catch (error) {
            console.error('Save error:', error);
            Alert.alert('Error', 'Failed to save department.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (id) => {
        Alert.alert(
            'Delete Department',
            'Are you sure you want to delete this department?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await miscService.deleteDepartment(id);
                            loadDepartments();
                        } catch (error) {
                            Alert.alert('Error', 'Failed to delete department.');
                        }
                    }
                }
            ]
        );
    };

    const renderItem = ({ item }) => (
        <View style={styles.card}>
            <View style={styles.cardInfo}>
                <Ionicons name="business-outline" size={24} color="#7B1113" style={{ marginRight: 12 }} />
                <Text style={styles.deptName}>{item.name}</Text>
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
                        <Text style={styles.headerTitle}>Departments</Text>
                        <TouchableOpacity onPress={() => openModal()} style={styles.addBtn}>
                            <Ionicons name="add" size={24} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.searchContainer}>
                        <Ionicons name="search" size={20} color="#999" style={{ marginRight: 8 }} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search departments..."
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
                        data={filteredDepartments}
                        renderItem={renderItem}
                        keyExtractor={item => item.id}
                        contentContainerStyle={styles.listContent}
                        ListEmptyComponent={
                            <View style={styles.emptyContainer}>
                                <Ionicons name="business-outline" size={48} color="#ccc" />
                                <Text style={styles.emptyText}>No departments found.</Text>
                            </View>
                        }
                    />
                )}
            </View>

            <Modal visible={showModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <KeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                        style={{ width: '100%' }}
                    >
                        <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>{editingDept ? 'Edit Department' : 'Add Department'}</Text>

                        <View style={styles.formGroup}>
                            <Text style={styles.label}>Department Name</Text>
                            <TextInput
                                style={styles.input}
                                value={formData.name}
                                onChangeText={text => setFormData({ ...formData, name: text })}
                                placeholder="e.g. Computing"
                            />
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
    searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 12, paddingHorizontal: 12, height: 44 },
    searchInput: { flex: 1, color: '#fff', fontSize: 15 },
    content: { flex: 1 },
    listContent: { padding: 16 },
    card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
    cardInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    deptName: { fontSize: 16, fontWeight: '600', color: '#333' },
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
    emptyText: { marginTop: 12, color: '#999', fontSize: 16 }
});

export default ManageDepartmentsScreen;
