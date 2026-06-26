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
    Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { THEME } from '../constants/Theme';
import { collection, query, where, getDocs, getDoc, doc } from 'firebase/firestore';
import { db } from '../config/firebase';

const { width } = Dimensions.get('window');

export default function AttendanceVerificationScreen({ navigation, route }) {
    const { sessionId } = route.params || {};
    const [attendanceRecords, setAttendanceRecords] = useState([]);
    const [sessionInfo, setSessionInfo] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (sessionId) {
            fetchAttendanceDetails();
        }
    }, [sessionId]);

    const fetchAttendanceDetails = async () => {
        try {
            setLoading(true);

            // 1. Fetch session details
            const sessionRef = doc(db, 'sessions', sessionId);
            const sessionSnap = await getDoc(sessionRef);

            if (!sessionSnap.exists()) {
                Alert.alert('Error', 'Session not found');
                return;
            }

            const sessionData = sessionSnap.data();
            setSessionInfo(sessionData);

            // 2. Fetch all attendance records for this session
            const attendanceRef = collection(db, 'attendance');
            const attendanceQ = query(attendanceRef, where('sessionId', '==', sessionId));
            const attendanceSnap = await getDocs(attendanceQ);

            // 3. Fetch student details and calculate distance
            const records = [];
            const deviceMap = new Map(); // Track device usage

            for (const attDoc of attendanceSnap.docs) {
                const attData = attDoc.data();

                // Fetch student profile
                const userRef = doc(db, 'users', attData.studentId);
                const userSnap = await getDoc(userRef);
                const userData = userSnap.exists() ? userSnap.data() : {};

                // Calculate distance from lecturer
                let distance = null;
                if (sessionData.location && attData.location) {
                    distance = calculateDistance(
                        sessionData.location.latitude,
                        sessionData.location.longitude,
                        attData.location.latitude,
                        attData.location.longitude
                    );
                }

                // Track device usage
                const deviceId = attData.deviceId || 'unknown';
                if (deviceMap.has(deviceId)) {
                    deviceMap.set(deviceId, deviceMap.get(deviceId) + 1);
                } else {
                    deviceMap.set(deviceId, 1);
                }

                records.push({
                    id: attDoc.id,
                    studentId: attData.studentId,
                    name: userData.name || userData.displayName || 'Unknown',
                    afNumber: userData.afNumber || 'N/A',
                    arNumber: userData.arNumber || 'N/A',
                    email: userData.email || attData.studentEmail || 'N/A',
                    distance: distance,
                    deviceId: deviceId,
                    timestamp: attData.timestamp?.toDate ? attData.timestamp.toDate() : new Date(),
                    location: attData.location,
                    accuracy: attData.location?.accuracy || 'N/A'
                });
            }

            // Mark suspicious device usage
            records.forEach(record => {
                record.deviceReused = deviceMap.get(record.deviceId) > 1;
                record.deviceCount = deviceMap.get(record.deviceId);
            });

            // Sort by timestamp
            records.sort((a, b) => b.timestamp - a.timestamp);

            setAttendanceRecords(records);
        } catch (error) {
            console.error('Error fetching attendance details:', error);
            Alert.alert('Error', 'Failed to load attendance verification data');
        } finally {
            setLoading(false);
        }
    };

    const calculateDistance = (lat1, lon1, lat2, lon2) => {
        const R = 6371e3; // Earth radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return Math.round(R * c); // Distance in meters
    };

    const getFlagStatus = (record) => {
        const flags = [];

        if (record.distance && record.distance > 100) {
            flags.push({ type: 'distance', label: 'Too Far', color: '#E74C3C' });
        }

        if (record.deviceReused) {
            flags.push({ type: 'device', label: `Device Reused (${record.deviceCount}x)`, color: '#E67E22' });
        }

        if (record.accuracy !== 'N/A' && record.accuracy > 100) {
            flags.push({ type: 'accuracy', label: 'Low GPS Accuracy', color: '#F39C12' });
        }

        return flags;
    };

    const renderHeader = () => (
        <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.header}>
            <View style={styles.headerTop}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Attendance Verification</Text>
                <View style={styles.badge}>
                    <Ionicons name="shield-checkmark" size={16} color={THEME.maroon} />
                </View>
            </View>
            <Text style={styles.headerSubtitle}>Fraud detection & attendance integrity monitoring</Text>

            {sessionInfo && (
                <View style={styles.sessionInfoBox}>
                    <Text style={styles.sessionInfoText}>
                        Session ID: {sessionId.substring(0, 8)}... • {attendanceRecords.length} submissions
                    </Text>
                </View>
            )}
        </LinearGradient>
    );

    const renderTable = () => {
        if (loading) {
            return (
                <View style={styles.centerBox}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                    <Text style={styles.loadingText}>Loading verification data...</Text>
                </View>
            );
        }

        if (attendanceRecords.length === 0) {
            return (
                <View style={styles.centerBox}>
                    <Ionicons name="document-text-outline" size={60} color="#DDD" />
                    <Text style={styles.emptyText}>No attendance records found for this session.</Text>
                </View>
            );
        }

        return (
            <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                <View>
                    {/* Table Header */}
                    <View style={styles.tableRow}>
                        <View style={[styles.cell, styles.stickyCell, styles.headerCell, { width: 150 }]}>
                            <Text style={styles.headerCellText}>Student Name</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 120 }]}>
                            <Text style={styles.headerCellText}>AF Number</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 120 }]}>
                            <Text style={styles.headerCellText}>AR Number</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 200 }]}>
                            <Text style={styles.headerCellText}>Email</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 100 }]}>
                            <Text style={styles.headerCellText}>Distance (m)</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 180 }]}>
                            <Text style={styles.headerCellText}>Device ID</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 100 }]}>
                            <Text style={styles.headerCellText}>GPS Accuracy</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 150 }]}>
                            <Text style={styles.headerCellText}>Timestamp</Text>
                        </View>
                        <View style={[styles.cell, styles.headerCell, { width: 200 }]}>
                            <Text style={styles.headerCellText}>Flags</Text>
                        </View>
                    </View>

                    {/* Table Body */}
                    <ScrollView vertical showsVerticalScrollIndicator={false}>
                        {attendanceRecords.map((record, index) => {
                            const flags = getFlagStatus(record);
                            const isSuspicious = flags.length > 0;

                            return (
                                <View
                                    key={record.id}
                                    style={[
                                        styles.tableRow,
                                        index % 2 === 1 && styles.alternateRow,
                                        isSuspicious && styles.suspiciousRow
                                    ]}
                                >
                                    <View style={[styles.cell, styles.stickyCell, styles.nameCell, { width: 150 }]}>
                                        <Text style={styles.studentName} numberOfLines={2}>{record.name}</Text>
                                    </View>
                                    <View style={[styles.cell, { width: 120 }]}>
                                        <Text style={styles.cellText}>{record.afNumber}</Text>
                                    </View>
                                    <View style={[styles.cell, { width: 120 }]}>
                                        <Text style={styles.cellText}>{record.arNumber}</Text>
                                    </View>
                                    <View style={[styles.cell, { width: 200 }]}>
                                        <Text style={styles.emailText} numberOfLines={1}>{record.email}</Text>
                                    </View>
                                    <View style={[styles.cell, { width: 100 }]}>
                                        <Text style={[
                                            styles.distanceText,
                                            record.distance && record.distance > 100 && styles.warningText
                                        ]}>
                                            {record.distance !== null ? `${record.distance}m` : 'N/A'}
                                        </Text>
                                    </View>
                                    <View style={[styles.cell, { width: 180 }]}>
                                        <Text style={styles.deviceText} numberOfLines={1}>{record.deviceId}</Text>
                                        {record.deviceReused && (
                                            <View style={styles.reusedBadge}>
                                                <Text style={styles.reusedText}>⚠ Reused {record.deviceCount}x</Text>
                                            </View>
                                        )}
                                    </View>
                                    <View style={[styles.cell, { width: 100 }]}>
                                        <Text style={styles.cellText}>
                                            {record.accuracy !== 'N/A' ? `±${record.accuracy}m` : 'N/A'}
                                        </Text>
                                    </View>
                                    <View style={[styles.cell, { width: 150 }]}>
                                        <Text style={styles.timestampText}>
                                            {record.timestamp.toLocaleTimeString()}
                                        </Text>
                                    </View>
                                    <View style={[styles.cell, { width: 200 }]}>
                                        {flags.length > 0 ? (
                                            <View style={styles.flagsContainer}>
                                                {flags.map((flag, i) => (
                                                    <View key={i} style={[styles.flagBadge, { backgroundColor: flag.color + '20' }]}>
                                                        <Text style={[styles.flagText, { color: flag.color }]}>
                                                            {flag.label}
                                                        </Text>
                                                    </View>
                                                ))}
                                            </View>
                                        ) : (
                                            <View style={styles.okBadge}>
                                                <Ionicons name="checkmark-circle" size={16} color="#2ECC71" />
                                                <Text style={styles.okText}>Valid</Text>
                                            </View>
                                        )}
                                    </View>
                                </View>
                            );
                        })}
                    </ScrollView>
                </View>
            </ScrollView>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />
            {renderHeader()}

            <View style={styles.reportContainer}>
                {renderTable()}
            </View>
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
    headerTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
    backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: '900', color: '#FFF' },
    badge: { width: 32, height: 32, borderRadius: 16, backgroundColor: THEME.gold, justifyContent: 'center', alignItems: 'center' },
    headerSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.7)', lineHeight: 18, marginBottom: 12 },
    sessionInfoBox: { backgroundColor: 'rgba(255,255,255,0.15)', padding: 10, borderRadius: 12, marginTop: 8 },
    sessionInfoText: { fontSize: 12, color: '#FFF', fontWeight: '600' },

    reportContainer: { flex: 1, marginTop: 15, backgroundColor: '#FFF', borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: 'hidden' },
    centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    loadingText: { marginTop: 15, fontSize: 15, color: '#666', fontWeight: '600' },
    emptyText: { marginTop: 15, fontSize: 14, color: '#999', textAlign: 'center' },

    tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
    alternateRow: { backgroundColor: '#F9FAFB' },
    suspiciousRow: { backgroundColor: '#FFF3E0' },
    cell: { padding: 12, justifyContent: 'center', alignItems: 'center', minHeight: 60 },
    stickyCell: { backgroundColor: '#FFF', borderRightWidth: 1, borderRightColor: '#EEE', elevation: 2 },
    headerCell: { backgroundColor: '#F4F6F8', minHeight: 70 },
    headerCellText: { fontSize: 11, fontWeight: '900', color: '#555', textTransform: 'uppercase', textAlign: 'center' },
    nameCell: { alignItems: 'flex-start' },
    studentName: { fontSize: 13, fontWeight: '800', color: '#333' },
    cellText: { fontSize: 12, color: '#333', fontWeight: '600', textAlign: 'center' },
    emailText: { fontSize: 11, color: '#666', fontWeight: '500' },
    distanceText: { fontSize: 13, fontWeight: '800', color: '#2ECC71' },
    warningText: { color: '#E74C3C' },
    deviceText: { fontSize: 10, color: '#666', fontWeight: '600' },
    reusedBadge: { backgroundColor: '#E67E22', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 4 },
    reusedText: { fontSize: 9, color: '#FFF', fontWeight: '900' },
    timestampText: { fontSize: 11, color: '#888' },
    flagsContainer: { flexDirection: 'column', gap: 4 },
    flagBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
    flagText: { fontSize: 10, fontWeight: '800' },
    okBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    okText: { fontSize: 11, color: '#2ECC71', fontWeight: '700' }
});
