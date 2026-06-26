import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    FlatList,
    Modal,
    TextInput,
    Alert,
    ScrollView,
    ActivityIndicator,
    Switch,
    Platform,
    KeyboardAvoidingView,
    StatusBar as RNStatusBar
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { roleService } from '../services/firestoreService';
import { db } from '../config/firebase';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { StatusBar } from 'expo-status-bar';

const STANDARD_ROLES = [
    'Hall_Manager',
    'Booking_Manager',
    'Slider_manager',
    'Department_Admin',
    'Admin_Assistant'
];

export default function ManageRolesScreen() {
    const navigation = useNavigation();
    const [roles, setRoles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [processing, setProcessing] = useState(false);

    // Form State
    const [fullName, setFullName] = useState('');
    const [roleTitle, setRoleTitle] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [editingRole, setEditingRole] = useState(null);

    // UI Search & Filter State
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedRoleFilter, setSelectedRoleFilter] = useState('All');

    const [permissions, setPermissions] = useState({
        manage_bookings: false,
        manage_halls: false,
        manage_degrees: false,
        manage_users: false,
        manage_lecturers: false,
        manage_departments: false,
        manage_courses: false,
        manage_timetable: false,
        manage_maintenance: false,
        manage_holidays: false,
        manage_slider: false,
        access_lecture_console: false,
        view_attendance: false,
        access_tester: false,
        view_dashboard: true
    });

    useEffect(() => {
        loadRoles();
    }, []);

    const loadRoles = async () => {
        setLoading(true);
        try {
            const [roleTemplates, allUsers] = await Promise.all([
                roleService.getAllRoles(),
                authService.getAllUsers()
            ]);

            const staffUsers = allUsers.filter(u => {
                const r = (u.role || '').toLowerCase();
                return r !== 'student' && r !== 'guest';
            });

            // Merge template configurations and staff users
            const mergedRoles = [...roleTemplates.map(r => ({ ...r, isTemplate: true }))];

            staffUsers.forEach(user => {
                const existingIndex = mergedRoles.findIndex(r =>
                    (r.email && r.email.toLowerCase() === user.email?.toLowerCase()) ||
                    (r.uid === user.uid)
                );

                if (existingIndex > -1) {
                    mergedRoles[existingIndex] = { ...mergedRoles[existingIndex], ...user, isTemplate: false };
                } else {
                    mergedRoles.push({ ...user, isTemplate: false });
                }
            });

            setRoles(mergedRoles);
        } catch (error) {
            console.error(error);
            Alert.alert('Error', 'Failed to load roles');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!fullName || !roleTitle) {
            Alert.alert('Missing Info ⚠️', 'Full Name and Role Title are required.');
            return;
        }

        setProcessing(true);
        try {
            if (editingRole) {
                const docId = editingRole.id || editingRole.uid;
                
                // 1. Update in the customized role templates
                if (editingRole.isTemplate && editingRole.id) {
                    await roleService.updateRole(editingRole.id, {
                        name: roleTitle,
                        fullName: fullName,
                        permissions: permissions
                    });
                }

                // 2. Update Firestore user details if user exists
                const userUid = editingRole.uid || editingRole.id;
                if (userUid) {
                    await updateDoc(doc(db, 'users', userUid), {
                        name: fullName,
                        role: roleTitle,
                        roles: [roleTitle],
                        permissions: permissions,
                        updatedAt: serverTimestamp()
                    });
                }

                Alert.alert('Success 🎉', 'Staff role updated successfully.');
            } else {
                // Create new
                if (!email || !password) {
                    Alert.alert('Missing Info ⚠️', 'Email and Password are required for new accounts.');
                    setProcessing(false);
                    return;
                }

                // 1. Create Staff Account in Auth & Firestore
                await authService.createStaffAccount(email, password, {
                    name: fullName,
                    role: roleTitle,
                    roles: [roleTitle],
                    permissions: permissions
                });

                // 2. Create Role Template for general assignments
                await roleService.createRole({
                    name: roleTitle,
                    fullName: fullName,
                    permissions: permissions,
                    email: email
                });

                Alert.alert('Success 🎉', 'Staff account created successfully!');
            }
            closeModal();
            loadRoles();
        } catch (error) {
            Alert.alert('Error', error.message);
        } finally {
            setProcessing(false);
        }
    };

    const closeModal = () => {
        setShowModal(false);
        setEditingRole(null);
        setFullName('');
        setRoleTitle('');
        setEmail('');
        setPassword('');
        setPermissions({
            manage_bookings: false,
            manage_halls: false,
            manage_degrees: false,
            manage_users: false,
            manage_lecturers: false,
            manage_departments: false,
            manage_courses: false,
            manage_timetable: false,
            manage_maintenance: false,
            manage_holidays: false,
            manage_slider: false,
            access_lecture_console: false,
            view_attendance: false,
            access_tester: false,
            view_dashboard: true
        });
    };

    const openEdit = (role) => {
        setEditingRole(role);
        setFullName(role.name || role.fullName || '');
        setRoleTitle(role.role || role.name || '');
        setEmail(role.email || '');
        setPermissions(role.permissions || { view_dashboard: true });
        setShowModal(true);
    };

    const handleDelete = async (role) => {
        Alert.alert(
            'Confirm Role Deletion ⚠️',
            `Are you sure you want to permanently delete ${role.name || role.fullName || 'this role'}? This will delete the template and restrict user access.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete Permanently',
                    style: 'destructive',
                    onPress: async () => {
                        setLoading(true);
                        try {
                            // 1. Delete template if applicable
                            if (role.id) {
                                await roleService.deleteRole(role.id);
                            }
                            // 2. Delete user account from authentication and users collection
                            const targetUid = role.uid || role.id;
                            if (targetUid) {
                                await authService.deleteUser(targetUid);
                            }
                            Alert.alert('Success', 'Role and account removed successfully.');
                            loadRoles();
                        } catch (e) {
                            Alert.alert('Error', 'Failed to delete role and user.');
                            console.error(e);
                        } finally {
                            setLoading(false);
                        }
                    }
                }
            ]
        );
    };

    const togglePermission = (key) => {
        setPermissions(prev => ({ ...prev, [key]: !prev[key] }));
    };

    // Filter logic
    const filteredRoles = roles.filter(item => {
        const matchesSearch = 
            (item.name || item.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (item.role || item.name || '').toLowerCase().includes(searchQuery.toLowerCase());
        
        const matchesRole = 
            selectedRoleFilter === 'All' || 
            (item.role || item.name || '').replace(/_/g, ' ').toLowerCase() === selectedRoleFilter.replace(/_/g, ' ').toLowerCase();

        return matchesSearch && matchesRole;
    });

    const onlineCount = roles.filter(r => r.lastActive && (new Date() - r.lastActive.toDate()) < 5 * 60 * 1000).length;

    const renderItem = ({ item }) => {
        const isOnline = item.lastActive && (new Date() - item.lastActive.toDate()) < 5 * 60 * 1000;
        const roleLabel = (item.role || item.name || 'Staff').replace(/_/g, ' ');
        const initials = (item.name || item.fullName || 'ST').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

        return (
            <View style={styles.card}>
                <View style={styles.cardHeader}>
                    <View style={styles.avatarContainer}>
                        <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.avatar}>
                            <Text style={styles.avatarText}>{initials}</Text>
                        </LinearGradient>
                        <View style={[styles.statusDot, { backgroundColor: isOnline ? '#2ecc71' : '#bdc3c7' }]} />
                    </View>
                    
                    <View style={styles.cardMeta}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.userName} numberOfLines={1}>{item.name || item.fullName || 'No Name'}</Text>
                            <View style={styles.roleBadge}>
                                <Text style={styles.roleBadgeText}>{roleLabel}</Text>
                            </View>
                        </View>
                        <Text style={styles.userEmail} numberOfLines={1}>{item.email}</Text>
                        <Text style={styles.statusText}>
                            Status: <Text style={{ color: isOnline ? '#2ecc71' : '#888', fontWeight: 'bold' }}>{isOnline ? 'Online' : 'Offline'}</Text>
                        </Text>
                    </View>

                    <View style={styles.actions}>
                        <TouchableOpacity onPress={() => openEdit(item)} style={styles.actionBtn}>
                            <Ionicons name="create-outline" size={20} color="#7B1113" />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDelete(item)} style={styles.actionBtn}>
                            <Ionicons name="trash-outline" size={20} color="#e74c3c" />
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.cardDivider} />

                {/* Permissions Tray */}
                <View style={styles.permSection}>
                    <Text style={styles.permSectionTitle}>Assigned Permissions:</Text>
                    <View style={styles.permList}>
                        {Object.entries(item.permissions || {}).some(([_, val]) => val) ? (
                            Object.entries(item.permissions || {}).map(([key, val]) => val && (
                                <View key={key} style={styles.permBadge}>
                                    <Ionicons name="shield-checkmark-outline" size={10} color="#856404" />
                                    <Text style={styles.permText}>
                                        {key.replace('manage_', '').replace('view_', '').replace('access_', '').replace(/_/g, ' ')}
                                    </Text>
                                </View>
                            ))
                        ) : (
                            <Text style={styles.noPermText}>No custom permissions assigned.</Text>
                        )}
                    </View>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar style="light" backgroundColor="#7B1113" />

            {/* Premium Header */}
            <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#FFF" />
                    </TouchableOpacity>
                    <View style={styles.headerTitleContainer}>
                        <Text style={styles.title}>Staff Board</Text>
                        <Text style={styles.subtitle}>Configure administrative roles & account privileges</Text>
                    </View>
                </View>

                {/* Stat Metric Grid */}
                <View style={styles.statsContainer}>
                    <View style={styles.statBox}>
                        <Text style={styles.statVal}>{roles.length}</Text>
                        <Text style={styles.statLbl}>Staff Pool</Text>
                    </View>
                    <View style={[styles.statBox, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
                        <Text style={[styles.statVal, { color: '#81C784' }]}>{onlineCount}</Text>
                        <Text style={styles.statLbl}>Online</Text>
                    </View>
                    <View style={styles.statBox}>
                        <Text style={[styles.statVal, { color: '#FFD700' }]}>
                            {roles.filter(r => r.isTemplate).length}
                        </Text>
                        <Text style={styles.statLbl}>Templates</Text>
                    </View>
                </View>
            </LinearGradient>

            {/* Sticky Search & Role Filters */}
            <View style={styles.searchFilterWrapper}>
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={18} color="#999" style={styles.searchIcon} />
                    <TextInput
                        style={styles.searchInputField}
                        placeholder="Search by name, email or role title..."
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

                {/* Role Chips */}
                <ScrollView 
                    horizontal 
                    showsHorizontalScrollIndicator={false} 
                    contentContainerStyle={styles.chipsContainer}
                >
                    <TouchableOpacity 
                        style={[styles.chip, selectedRoleFilter === 'All' && styles.chipActive]}
                        onPress={() => setSelectedRoleFilter('All')}
                    >
                        <Text style={[styles.chipText, selectedRoleFilter === 'All' && styles.chipTextActive]}>
                            All ({roles.length})
                        </Text>
                    </TouchableOpacity>
                    
                    {STANDARD_ROLES.map(r => {
                        const count = roles.filter(role => (role.role || role.name || '') === r).length;
                        return (
                            <TouchableOpacity 
                                key={r}
                                style={[styles.chip, selectedRoleFilter === r && styles.chipActive]}
                                onPress={() => setSelectedRoleFilter(r)}
                            >
                                <Text style={[styles.chipText, selectedRoleFilter === r && styles.chipTextActive]}>
                                    {r.replace('_', ' ')} ({count})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* Main Content List */}
            {loading ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#7B1113" />
                    <Text style={styles.loadingText}>Synchronizing role directory...</Text>
                </View>
            ) : (
                <FlatList
                    data={filteredRoles}
                    renderItem={renderItem}
                    keyExtractor={item => item.id || item.uid}
                    contentContainerStyle={styles.list}
                    showsVerticalScrollIndicator={false}
                    ListHeaderComponent={
                        <TouchableOpacity style={styles.addBtn} onPress={() => setShowModal(true)}>
                            <LinearGradient
                                colors={['#7B1113', '#9E2A2B']}
                                style={styles.addBtnGradient}
                            >
                                <Ionicons name="person-add" size={18} color="#FFF" />
                                <Text style={styles.addBtnText}>Create New Staff Account</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyContainer}>
                            <Ionicons name="shield-outline" size={60} color="#CCC" />
                            <Text style={styles.emptyText}>No matching staff templates found</Text>
                            <Text style={styles.emptySubText}>Ensure the keywords are correct or register a new staff member.</Text>
                        </View>
                    }
                />
            )}

            {/* Modal sheet for Edit & Create */}
            <Modal 
                visible={showModal} 
                animationType="slide" 
                transparent={true}
                onRequestClose={closeModal}
            >
                <KeyboardAvoidingView 
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
                    style={styles.modalOverlay}
                >
                    <View style={styles.modalContent}>
                        <View style={styles.modalIndicator} />
                        
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>
                                {editingRole ? 'Edit Staff Privileges' : 'New Staff Account'}
                            </Text>
                            <TouchableOpacity onPress={closeModal} style={styles.modalCloseBtn}>
                                <Ionicons name="close" size={22} color="#333" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
                            <Text style={styles.label}>Full Name</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="e.g., Sarath Kumara"
                                value={fullName}
                                onChangeText={setFullName}
                                placeholderTextColor="#999"
                            />

                            <Text style={styles.label}>Role Title Designation</Text>
                            <View style={styles.roleTags}>
                                {STANDARD_ROLES.map(r => (
                                    <TouchableOpacity
                                        key={r}
                                        style={[styles.roleTag, roleTitle === r && styles.roleTagActive]}
                                        onPress={() => setRoleTitle(r)}
                                    >
                                        <Text style={[styles.roleTagText, roleTitle === r && styles.roleTagTextActive]}>
                                            {r.replace('_', ' ')}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {!editingRole && (
                                <>
                                    <Text style={styles.label}>Email Address</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="staff@university.lk"
                                        value={email}
                                        onChangeText={setEmail}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        placeholderTextColor="#999"
                                    />

                                    <Text style={styles.label}>Password</Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Minimum 6 characters"
                                        value={password}
                                        onChangeText={setPassword}
                                        secureTextEntry
                                        placeholderTextColor="#999"
                                    />
                                </>
                            )}

                            <Text style={styles.label}>Custom Feature Access Permits</Text>
                            <View style={styles.permSwitches}>
                                {Object.keys(permissions).map(key => (
                                    <View key={key} style={styles.permRow}>
                                        <Text style={styles.permLabel}>
                                            {key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                                        </Text>
                                        <Switch
                                            value={permissions[key]}
                                            onValueChange={() => togglePermission(key)}
                                            trackColor={{ false: '#E2E8F0', true: '#7B1113' }}
                                            thumbColor={permissions[key] ? '#FFF' : '#f4f3f4'}
                                        />
                                    </View>
                                ))}
                            </View>

                            <TouchableOpacity
                                style={[styles.saveBtn, processing && { opacity: 0.7 }]}
                                onPress={handleSave}
                                disabled={processing}
                            >
                                <LinearGradient
                                    colors={['#7B1113', '#4a080a']}
                                    style={styles.saveBtnGradient}
                                >
                                    {processing ? (
                                        <ActivityIndicator color="#FFF" />
                                    ) : (
                                        <Text style={styles.saveBtnText}>
                                            {editingRole ? 'Update Profile & Permits' : 'Create Staff Member'}
                                        </Text>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </ScrollView>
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
    
    // Stats
    statsContainer: {
        flexDirection: 'row',
        backgroundColor: 'rgba(0,0,0,0.25)',
        borderRadius: 18,
        paddingVertical: 12,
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

    // Sticky search/filter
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

    chipsContainer: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
        paddingBottom: 5,
    },
    chip: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FFF',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#EAEAEA',
        marginRight: 6,
    },
    chipActive: {
        backgroundColor: '#7B1113',
        borderColor: '#7B1113',
    },
    chipText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#666',
    },
    chipTextActive: {
        color: '#FFF',
    },

    // List
    list: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 40 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 50 },
    loadingText: { color: '#666', fontSize: 14, fontWeight: 'bold', marginTop: 10 },
    
    // Add Button
    addBtn: { marginBottom: 20 },
    addBtnGradient: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'center', 
        paddingVertical: 14, 
        borderRadius: 15, 
        gap: 10,
        shadowColor: '#7B1113',
        shadowOpacity: 0.2,
        shadowRadius: 5,
        elevation: 3,
    },
    addBtnText: { color: '#FFF', fontWeight: '900', fontSize: 14 },

    // Card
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
        width: 50,
        height: 50,
        borderRadius: 25,
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarText: { fontSize: 16, fontWeight: '900', color: '#FFF' },
    statusDot: {
        position: 'absolute',
        bottom: 0,
        right: 0,
        width: 14,
        height: 14,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: '#FFF',
    },
    cardMeta: { flex: 1 },
    userName: { fontSize: 16, fontWeight: '800', color: '#333' },
    roleBadge: {
        backgroundColor: 'rgba(123, 17, 19, 0.08)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    roleBadgeText: {
        color: '#7B1113',
        fontSize: 9,
        fontWeight: '900',
        textTransform: 'uppercase',
    },
    userEmail: { fontSize: 12, color: '#888', marginTop: 3 },
    statusText: { fontSize: 11, color: '#666', marginTop: 4 },
    
    actions: { flexDirection: 'row', gap: 6 },
    actionBtn: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: '#F5F5F5',
        alignItems: 'center',
        justifyContent: 'center',
    },

    cardDivider: { height: 1, backgroundColor: '#F1F3F5', marginVertical: 12 },
    
    // Permissions list in Card
    permSection: { marginTop: 4 },
    permSectionTitle: { fontSize: 11, fontWeight: '800', color: '#888', textTransform: 'uppercase', marginBottom: 6 },
    permList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    permBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF3C7',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        gap: 4,
    },
    permText: { fontSize: 10, color: '#92400E', fontWeight: 'bold', textTransform: 'uppercase' },
    noPermText: { fontSize: 11, color: '#999', fontStyle: 'italic' },

    emptyContainer: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
    emptyText: { color: '#666', fontSize: 16, fontWeight: 'bold', marginTop: 10 },
    emptySubText: { color: '#999', fontSize: 12, marginTop: 4, textAlign: 'center' },

    // Modal Sheet
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalContent: {
        backgroundColor: '#FFF',
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        padding: 20,
        maxHeight: '90%',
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
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
    modalTitle: { fontSize: 20, fontWeight: '900', color: '#333' },
    modalCloseBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F5F5F5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: { fontSize: 13, fontWeight: '700', color: '#666', marginTop: 15, marginBottom: 8 },
    input: { backgroundColor: '#F5F7FA', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#EAEAEA', fontSize: 14, color: '#333', fontWeight: '500' },
    roleTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    roleTag: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: '#F0F0F0', borderWidth: 1, borderColor: '#DDD' },
    roleTagActive: { backgroundColor: 'rgba(123, 17, 19, 0.08)', borderColor: '#7B1113' },
    roleTagText: { fontSize: 11, color: '#666', fontWeight: '600' },
    roleTagTextActive: { color: '#7B1113', fontWeight: 'bold' },
    permSwitches: { marginTop: 5 },
    permRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: '#EEE' },
    permLabel: { fontSize: 13, color: '#444', fontWeight: '600' },
    
    saveBtn: { marginTop: 30, marginBottom: 20 },
    saveBtnGradient: { paddingVertical: 16, borderRadius: 15, alignItems: 'center' },
    saveBtnText: { color: '#FFF', fontWeight: '900', fontSize: 15 }
});
