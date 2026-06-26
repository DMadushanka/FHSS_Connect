import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    ScrollView,
    Alert,
    ActivityIndicator,
    StatusBar as RNStatusBar,
    KeyboardAvoidingView,
    Platform,
    Dimensions
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../constants/Theme';
import { broadcastNotification, miscService } from '../services/firestoreService';
import { StatusBar } from 'expo-status-bar';

const { width } = Dimensions.get('window');

const ROLE_ICONS = {
    all: 'people-outline',
    student: 'school-outline',
    lecturer: 'briefcase-outline',
    admin: 'shield-checkmark-outline'
};

export default function BroadcastScreen({ navigation }) {
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [targetRole, setTargetRole] = useState('all'); // all, student, lecturer, admin
    const [selectedDept, setSelectedDept] = useState('all');
    const [departments, setDepartments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [fetchingDepts, setFetchingDepts] = useState(true);

    useEffect(() => {
        loadDepts();
    }, []);

    const loadDepts = async () => {
        try {
            const data = await miscService.getDepartments();
            setDepartments(data || []);
        } catch (e) {
            console.warn('Failed to load depts', e);
        } finally {
            setFetchingDepts(false);
        }
    };

    const handleSend = async () => {
        if (!title.trim() || !body.trim()) {
            Alert.alert('Missing Information ⚠️', 'Please provide both a title and message body.');
            return;
        }

        const audienceRole = targetRole === 'all' ? 'everyone' : `${targetRole}s`;
        const audienceDept = selectedDept === 'all' ? 'all departments' : 'the selected department';

        Alert.alert(
            'Confirm Campus Dispatch 📢',
            `Are you sure you want to broadcast this notification to ${audienceRole} in ${audienceDept}? This action cannot be revoked.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Dispatch Now',
                    onPress: async () => {
                        setLoading(true);
                        try {
                            const success = await broadcastNotification({
                                title: title.trim(),
                                body: body.trim(),
                                forRole: targetRole === 'all' ? null : targetRole,
                                departmentId: selectedDept === 'all' ? null : selectedDept,
                                data: { type: 'broadcast', screen: 'Notifications' }
                            });

                            if (success) {
                                Alert.alert('Success 🎉', 'Broadcast dispatched successfully!');
                                setTitle('');
                                setBody('');
                                navigation.goBack();
                            } else {
                                throw new Error('Broadcast failed');
                            }
                        } catch (e) {
                            Alert.alert('Error ⚠️', 'Failed to send broadcast. Please try again.');
                        } finally {
                            setLoading(false);
                        }
                    }
                }
            ]
        );
    };

    return (
        <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.container}
        >
            <StatusBar style="light" backgroundColor="#7B1113" />
            
            {/* Header */}
            <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#FFF" />
                    </TouchableOpacity>
                    <View style={styles.titleContainer}>
                        <Text style={styles.headerTitle}>Broadcast Console</Text>
                        <Text style={styles.headerSubtitle}>Dispatch campus-wide alert notifications</Text>
                    </View>
                </View>
            </LinearGradient>

            <ScrollView 
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                {/* Audience Selection Card */}
                <View style={styles.card}>
                    <View style={styles.cardHeaderIcon}>
                        <Ionicons name="people" size={18} color="#7B1113" />
                        <Text style={styles.label}>Audience Settings</Text>
                    </View>
                    
                    <Text style={styles.subLabel}>Target Role Group</Text>
                    <View style={styles.chipRow}>
                        {['all', 'student', 'lecturer', 'admin'].map(role => {
                            const isActive = targetRole === role;
                            return (
                                <TouchableOpacity 
                                    key={role}
                                    style={[styles.chip, isActive && styles.chipActive]}
                                    onPress={() => setTargetRole(role)}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons 
                                        name={ROLE_ICONS[role]} 
                                        size={14} 
                                        color={isActive ? '#FFF' : '#666'} 
                                        style={{ marginRight: 6 }}
                                    />
                                    <Text style={[styles.chipText, isActive && styles.whiteText]}>
                                        {role === 'all' ? 'Everyone' : role.charAt(0).toUpperCase() + role.slice(1)}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <Text style={styles.subLabel}>Target Faculty/Dept</Text>
                    {fetchingDepts ? (
                        <View style={styles.loaderWrap}>
                            <ActivityIndicator color="#7B1113" size="small" />
                        </View>
                    ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRowScroll}>
                            <TouchableOpacity 
                                style={[styles.chip, selectedDept === 'all' && styles.chipActive]}
                                onPress={() => setSelectedDept('all')}
                                activeOpacity={0.8}
                            >
                                <Ionicons 
                                    name="globe-outline" 
                                    size={14} 
                                    color={selectedDept === 'all' ? '#FFF' : '#666'} 
                                    style={{ marginRight: 6 }} 
                                />
                                <Text style={[styles.chipText, selectedDept === 'all' && styles.whiteText]}>All Depts</Text>
                            </TouchableOpacity>
                            {departments.map(dept => {
                                const isDeptActive = selectedDept === dept.id;
                                return (
                                    <TouchableOpacity 
                                        key={dept.id}
                                        style={[styles.chip, isDeptActive && styles.chipActive]}
                                        onPress={() => setSelectedDept(dept.id)}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons 
                                            name="business-outline" 
                                            size={14} 
                                            color={isDeptActive ? '#FFF' : '#666'} 
                                            style={{ marginRight: 6 }} 
                                        />
                                        <Text style={[styles.chipText, isDeptActive && styles.whiteText]}>{dept.name}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    )}
                </View>

                {/* Compositor Card */}
                <View style={styles.card}>
                    <View style={styles.cardHeaderIcon}>
                        <Ionicons name="chatbubbles" size={18} color="#7B1113" />
                        <Text style={styles.label}>Compose Alert</Text>
                    </View>
                    
                    <TextInput
                        style={styles.input}
                        placeholder="Notification Heading (e.g., Exam Postponement)"
                        value={title}
                        onChangeText={setTitle}
                        placeholderTextColor="#94A3B8"
                    />

                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Type alert body message details here..."
                        value={body}
                        onChangeText={setBody}
                        multiline
                        numberOfLines={4}
                        placeholderTextColor="#94A3B8"
                        textAlignVertical="top"
                    />
                </View>

                {/* Real-time Notification Mock Simulator Preview */}
                <View style={styles.card}>
                    <View style={styles.cardHeaderIcon}>
                        <Ionicons name="phone-portrait-outline" size={18} color="#7B1113" />
                        <Text style={styles.label}>Live Dispatch Simulator</Text>
                    </View>
                    <Text style={styles.simulatorDesc}>How the notification appears on recipient devices:</Text>
                    
                    {/* Live simulator phone notification view */}
                    <View style={styles.phoneLockScreen}>
                        <View style={styles.phoneHeader}>
                            <View style={styles.appBadgeRow}>
                                <LinearGradient colors={['#7B1113', '#4a080a']} style={styles.appIconMock}>
                                    <Ionicons name="school" size={10} color="#FFF" />
                                </LinearGradient>
                                <Text style={styles.appNameMock}>ACADEMIC CONSOLE</Text>
                            </View>
                            <Text style={styles.appTimeMock}>now</Text>
                        </View>
                        
                        <View style={styles.phoneBody}>
                            <Text style={styles.previewTitle} numberOfLines={1}>
                                {title.trim() || 'Example Notification Title'}
                            </Text>
                            <Text style={styles.previewBody} numberOfLines={2}>
                                {body.trim() || 'This simulator will display the text body of your alert live as you compose it. Complete inputs above to preview.'}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Dispatch Trigger Button */}
                <TouchableOpacity 
                    style={[styles.sendBtn, loading && styles.disabledBtn]} 
                    onPress={handleSend}
                    disabled={loading}
                >
                    <LinearGradient
                        colors={['#7B1113', '#9E2A2B']}
                        style={styles.sendBtnGradient}
                    >
                        {loading ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <>
                                <Ionicons name="megaphone" size={20} color="#FFF" style={{ marginRight: 8 }} />
                                <Text style={styles.sendBtnText}>Broadcast Live Notification</Text>
                            </>
                        )}
                    </LinearGradient>
                </TouchableOpacity>
            </ScrollView>
        </KeyboardAvoidingView>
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
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.15)',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15,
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
    scrollContent: { padding: 20, paddingBottom: 40 },
    
    // Cards
    card: {
        backgroundColor: '#FFF',
        borderRadius: 20,
        padding: 18,
        marginBottom: 18,
        elevation: 3,
        shadowColor: '#7B1113',
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        borderWidth: 1,
        borderColor: 'rgba(123, 17, 19, 0.05)',
    },
    cardHeaderIcon: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 15,
    },
    label: { fontSize: 16, fontWeight: '800', color: '#333' },
    subLabel: { fontSize: 11, fontWeight: '800', color: '#888', textTransform: 'uppercase', marginBottom: 10, marginTop: 5 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 15 },
    chipRowScroll: { flexDirection: 'row', gap: 8, paddingBottom: 5 },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 12,
        backgroundColor: '#F3F4F6',
        borderWidth: 1,
        borderColor: '#E5E7EB',
        marginRight: 6,
    },
    chipActive: {
        backgroundColor: '#7B1113',
        borderColor: '#7B1113',
    },
    chipText: { fontSize: 12, color: '#4b5563', fontWeight: '700' },
    whiteText: { color: '#FFF' },
    loaderWrap: { marginVertical: 10, alignSelf: 'flex-start' },

    // Inputs
    input: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        paddingHorizontal: 15,
        paddingVertical: 12,
        marginBottom: 15,
        fontSize: 14,
        color: '#333',
        fontWeight: '500',
    },
    textArea: {
        height: 110,
    },

    // simulator mockup view
    simulatorDesc: {
        fontSize: 11,
        color: '#64748B',
        marginBottom: 12,
        fontWeight: '600',
    },
    phoneLockScreen: {
        backgroundColor: '#F1F5F9',
        borderRadius: 15,
        padding: 12,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        shadowColor: '#000',
        shadowOpacity: 0.02,
        shadowRadius: 5,
    },
    phoneHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },
    appBadgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    appIconMock: {
        width: 18,
        height: 18,
        borderRadius: 5,
        justifyContent: 'center',
        alignItems: 'center',
    },
    appNameMock: {
        fontSize: 9,
        fontWeight: '900',
        color: '#475569',
        letterSpacing: 0.3,
    },
    appTimeMock: {
        fontSize: 9,
        color: '#94A3B8',
        fontWeight: '700',
    },
    phoneBody: {
        paddingLeft: 4,
    },
    previewTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#1E293B',
    },
    previewBody: {
        fontSize: 11,
        color: '#475569',
        marginTop: 2,
        lineHeight: 15,
    },

    // Trigger Button
    sendBtn: {
        marginBottom: 20,
    },
    sendBtnGradient: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: 15,
        borderRadius: 15,
        elevation: 4,
        shadowColor: '#7B1113',
        shadowOpacity: 0.2,
        shadowRadius: 5,
    },
    sendBtnText: { color: '#FFF', fontSize: 15, fontWeight: '900' },
    disabledBtn: { opacity: 0.7 },
});
