import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    ActivityIndicator,
    StatusBar,
} from 'react-native';
import { reportingService } from '../services/firestoreService';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

export default function MaintenanceScreen({ navigation, route }) {
    const { reportId } = route.params || {};
    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const unsub = reportingService.subscribeToReports((data) => {
            setReports(data);
            setLoading(false);
        });
        return () => unsub();
    }, []);

    const updateStatus = async (id, status) => {
        try {
            await reportingService.updateReportStatus(id, status);
        } catch (e) {
            console.warn('Update failed', e);
        }
    };

    const getStatusInfo = (status) => {
        switch (status) {
            case 'resolved': return { color: '#2E7D32', bg: '#E8F5E9', icon: 'checkmark-circle' };
            case 'in-progress': return { color: '#F57C00', bg: '#FFF3E0', icon: 'time' };
            default: return { color: '#C62828', bg: '#FFEBEE', icon: 'alert-circle' };
        }
    };

    const renderItem = ({ item }) => {
        const s = getStatusInfo(item.status);
        const isHighlighted = reportId === item.id;
        
        return (
            <View style={[styles.card, isHighlighted && styles.highlightedCard]}>
                <View style={[styles.statusLine, { backgroundColor: isHighlighted ? '#7B1113' : s.color }]} />
                <View style={styles.cardContent}>
                    <View style={styles.cardHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.hallName}>{item.hallName}</Text>
                            {isHighlighted && <View style={styles.newBadge}><Text style={styles.newBadgeText}>SELECTED</Text></View>}
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: s.bg }]}>
                            <Ionicons name={s.icon} size={14} color={s.color} />
                            <Text style={[styles.statusText, { color: s.color }]}>{(item.status || 'pending').toUpperCase()}</Text>
                        </View>
                    </View>

                    <Text style={styles.category}>{item.category}</Text>
                    <Text style={styles.desc}>{item.description}</Text>
                    <Text style={styles.meta}>By: {item.userEmail} • {item.createdAt?.toDate ? item.createdAt.toDate().toLocaleDateString() : 'Now'}</Text>

                    <View style={styles.actions}>
                        {item.status !== 'pending' && (
                            <TouchableOpacity onPress={() => updateStatus(item.id, 'pending')} style={[styles.actionBtn, { borderColor: '#666' }]}>
                                <Text style={[styles.actionBtnText, { color: '#666' }]}>Pending</Text>
                            </TouchableOpacity>
                        )}
                        {item.status !== 'in-progress' && (
                            <TouchableOpacity onPress={() => updateStatus(item.id, 'in-progress')} style={[styles.actionBtn, { borderColor: '#F57C00' }]}>
                                <Text style={[styles.actionBtnText, { color: '#F57C00' }]}>In Progress</Text>
                            </TouchableOpacity>
                        )}
                        {item.status !== 'resolved' && (
                            <TouchableOpacity onPress={() => updateStatus(item.id, 'resolved')} style={[styles.actionBtn, { borderColor: '#2E7D32', backgroundColor: '#E8F5E9' }]}>
                                <Text style={[styles.actionBtnText, { color: '#2E7D32' }]}>Resolve</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="#7B1113" />
            <LinearGradient colors={['#7B1113', '#4A080A']} style={styles.header}>
                <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Maintenance Hub</Text>
            </LinearGradient>

            {loading ? (
                <ActivityIndicator style={{ marginTop: 50 }} color="#7B1113" />
            ) : (
                <FlatList
                    data={reports}
                    keyExtractor={item => item.id}
                    renderItem={renderItem}
                    contentContainerStyle={{ padding: 15 }}
                    ListEmptyComponent={
                        <View style={styles.empty}>
                            <Ionicons name="construct-outline" size={60} color="#CCC" />
                            <Text style={styles.emptyText}>No facilities issues reported.</Text>
                        </View>
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F8F9FB' },
    header: {
        paddingTop: 50,
        paddingBottom: 25,
        paddingHorizontal: 20,
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomLeftRadius: 25,
        borderBottomRightRadius: 25,
    },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFF', marginLeft: 15 },
    card: {
        backgroundColor: '#FFF',
        borderRadius: 15,
        marginBottom: 15,
        flexDirection: 'row',
        overflow: 'hidden',
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.1,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
    },
    statusLine: { width: 5 },
    cardContent: { flex: 1, padding: 15 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    hallName: { fontSize: 16, fontWeight: 'bold', color: '#333' },
    statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, gap: 5 },
    statusText: { fontSize: 10, fontWeight: 'bold' },
    category: { fontSize: 13, color: '#7B1113', fontWeight: '700', marginTop: 4 },
    desc: { fontSize: 14, color: '#555', marginTop: 8, lineHeight: 20 },
    meta: { fontSize: 12, color: '#999', marginTop: 12 },
    actions: { flexDirection: 'row', gap: 10, marginTop: 15, justifyContent: 'flex-end' },
    actionBtn: { paddingHorizontal: 15, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
    actionBtnText: { fontSize: 13, fontWeight: '600' },
    empty: { alignItems: 'center', marginTop: 100 },
    emptyText: { color: '#999', marginTop: 15 },
    highlightedCard: {
        borderColor: '#7B1113',
        borderWidth: 2,
        backgroundColor: '#FFF8F8',
    },
    newBadge: {
        backgroundColor: '#7B1113',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    newBadgeText: {
        color: '#FFF',
        fontSize: 8,
        fontWeight: 'bold',
    },
});
