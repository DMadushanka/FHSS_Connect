import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    Dimensions,
    Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { timetableService, hallService } from '../services/firestoreService';
import { THEME } from '../constants/Theme';

const { width } = Dimensions.get('window');

const LectureDetailsScreen = ({ route, navigation }) => {
    const { lectureId, date, status, reason, zoomLink } = route.params || {};
    const [loading, setLoading] = useState(true);
    const [lecture, setLecture] = useState(null);

    useEffect(() => {
        fetchLectureDetails();
    }, [lectureId]);

    const fetchLectureDetails = async () => {
        if (!lectureId) {
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            const allEntries = await timetableService.getAllTimetableEntries();
            const entry = allEntries.find(e => e.id === lectureId);

            if (entry) {
                const halls = await hallService.getAllHalls();
                const hall = halls.find(h => h.id === entry.hallId);
                setLecture({
                    ...entry,
                    hallName: hall ? hall.name : 'Unknown Hall',
                    hallLocation: hall?.location || ''
                });
            }
        } catch (error) {
            console.error('Error fetching lecture details:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={THEME.maroon} />
            </View>
        );
    }

    if (!lecture) {
        return (
            <View style={styles.errorContainer}>
                <Ionicons name="alert-circle-outline" size={64} color="#ccc" />
                <Text style={styles.errorText}>Lecture details not found</Text>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Text style={styles.backBtnText}>Go Back</Text>
                </TouchableOpacity>
            </View>
        );
    }

    const isCancelled = status === 'cancelled' || (lecture.cancelledDates && lecture.cancelledDates.some(c => c.date === date));
    const cancelReason = reason || (lecture.cancelledDates && lecture.cancelledDates.find(c => c.date === date)?.reason);
    const isOnline = status === 'online' || (lecture.onlineDates && lecture.onlineDates.some(o => o.date === date));
    const currentZoomLink = zoomLink || (lecture.onlineDates && lecture.onlineDates.find(o => o.date === date)?.zoomLink);

    return (
        <View style={styles.container}>
            <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Lecture Details</Text>
                <View style={{ width: 40 }} />
            </LinearGradient>

            <ScrollView contentContainerStyle={styles.content}>
                {isCancelled && (
                    <View style={styles.cancelledBanner}>
                        <View style={styles.cancelledHeader}>
                            <Ionicons name="warning" size={24} color="#FFF" />
                            <Text style={styles.cancelledTitle}>LECTURE CANCELLED</Text>
                        </View>
                        <Text style={styles.cancelledDate}>{date || 'Today'}</Text>
                        {cancelReason && (
                            <View style={styles.reasonContainer}>
                                <Text style={styles.reasonLabel}>Reason:</Text>
                                <Text style={styles.reasonText}>{cancelReason}</Text>
                            </View>
                        )}
                    </View>
                )}

                {isOnline && !isCancelled && (
                    <View style={[styles.cancelledBanner, { backgroundColor: '#e38305' }]}>
                        <View style={styles.cancelledHeader}>
                            <Ionicons name="videocam" size={24} color="#FFF" />
                            <Text style={styles.cancelledTitle}>ONLINE LECTURE</Text>
                        </View>
                        <Text style={styles.cancelledDate}>{date || 'Today'}</Text>
                        {currentZoomLink && (
                            <TouchableOpacity 
                                style={[styles.reasonContainer, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
                                onPress={() => Linking.openURL(currentZoomLink).catch(() => Alert.alert('Error', 'Invalid link'))}
                            >
                                <Text style={styles.reasonLabel}>Meeting Link (Tap to Join):</Text>
                                <Text style={[styles.reasonText, { textDecorationLine: 'underline' }]}>{currentZoomLink}</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                <View style={styles.detailCard}>
                    <View style={styles.courseHeader}>
                        <Text style={styles.courseCode}>{lecture.courseCode}</Text>
                        <Text style={styles.courseName}>{lecture.courseName}</Text>
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.infoRow}>
                        <Ionicons name="time-outline" size={20} color={THEME.maroon} />
                        <View style={styles.infoTextContainer}>
                            <Text style={styles.infoLabel}>Time</Text>
                            <Text style={styles.infoValue}>{lecture.startTime} - {lecture.endTime}</Text>
                            <Text style={styles.infoSubValue}>{lecture.dayOfWeek}</Text>
                        </View>
                    </View>

                    <View style={styles.infoRow}>
                        <Ionicons name="location-outline" size={20} color={THEME.maroon} />
                        <View style={styles.infoTextContainer}>
                            <Text style={styles.infoLabel}>Location</Text>
                            <Text style={styles.infoValue}>{lecture.hallName}</Text>
                            {lecture.hallLocation ? <Text style={styles.infoSubValue}>{lecture.hallLocation}</Text> : null}
                        </View>
                    </View>

                    <View style={styles.infoRow}>
                        <Ionicons name="person-outline" size={20} color={THEME.maroon} />
                        <View style={styles.infoTextContainer}>
                            <Text style={styles.infoLabel}>Lecturer</Text>
                            <Text style={styles.infoValue}>{lecture.lecturerName || 'Assigned Lecturer'}</Text>
                        </View>
                    </View>

                    {isOnline && (
                        <View style={styles.infoRow}>
                            <Ionicons name="globe-outline" size={20} color="#e38305" />
                            <View style={styles.infoTextContainer}>
                                <Text style={[styles.infoLabel, { color: '#e38305' }]}>Mode</Text>
                                <Text style={styles.infoValue}>Virtual / Online Session</Text>
                            </View>
                        </View>
                    )}
                </View>

                {!isCancelled && (
                    <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => navigation.navigate('Timetable')}
                    >
                        <Text style={styles.actionBtnText}>View in Timetable</Text>
                    </TouchableOpacity>
                )}
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8f9fa' },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
    errorText: { fontSize: 18, color: '#666', marginTop: 10, marginBottom: 20 },
    backBtn: { backgroundColor: THEME.maroon, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
    backBtnText: { color: '#fff', fontWeight: 'bold' },
    header: {
        paddingTop: Platform.OS === 'ios' ? 50 : 30,
        paddingBottom: 20,
        paddingHorizontal: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    backButton: { padding: 8 },
    headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
    content: { padding: 20 },
    cancelledBanner: {
        backgroundColor: '#ff4d4d',
        borderRadius: 15,
        padding: 20,
        marginBottom: 20,
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
    },
    cancelledHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
    cancelledTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', marginLeft: 10 },
    cancelledDate: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600' },
    reasonContainer: { marginTop: 15, backgroundColor: 'rgba(0,0,0,0.1)', padding: 10, borderRadius: 8 },
    reasonLabel: { color: '#FFF', fontWeight: 'bold', fontSize: 12, marginBottom: 2 },
    reasonText: { color: '#FFF', fontSize: 14 },
    detailCard: {
        backgroundColor: '#FFF',
        borderRadius: 15,
        padding: 20,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
    },
    courseHeader: { marginBottom: 15 },
    courseCode: { fontSize: 14, fontWeight: 'bold', color: THEME.maroon, marginBottom: 2 },
    courseName: { fontSize: 22, fontWeight: 'bold', color: '#333' },
    divider: { height: 1, backgroundColor: '#eee', marginBottom: 20 },
    infoRow: { flexDirection: 'row', marginBottom: 20 },
    infoTextContainer: { marginLeft: 15, flex: 1 },
    infoLabel: { fontSize: 12, color: '#999', textTransform: 'uppercase', letterSpacing: 1 },
    infoValue: { fontSize: 16, fontWeight: '700', color: '#333', marginTop: 2 },
    infoSubValue: { fontSize: 14, color: '#666', marginTop: 2 },
    actionBtn: {
        backgroundColor: THEME.maroon,
        padding: 18,
        borderRadius: 12,
        alignItems: 'center',
        marginTop: 20,
    },
    actionBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
});

export default LectureDetailsScreen;
