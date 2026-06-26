import React, { useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    Alert,
    ActivityIndicator,
    ScrollView,
    Platform,
    Linking
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { holidayService } from '../services/firestoreService';
import { THEME } from '../constants/Theme';

const ManageHolidaysScreen = () => {
    const navigation = useNavigation();
    const [loading, setLoading] = useState(false);
    const [parsedData, setParsedData] = useState(null);
    const [selectedFileName, setSelectedFileName] = useState('');
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());

    const pickDocument = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: 'text/csv',
                copyToCacheDirectory: true
            });

            if (result.canceled) return;

            const file = result.assets[0];
            setSelectedFileName(file.name);

            let content = '';
            if (Platform.OS === 'web') {
                // On web, we might need a different approach if FileSystem isn't available
                // But usually DocumentPicker result on web has the file blob/content
                const response = await fetch(file.uri);
                content = await response.text();
            } else {
                content = await FileSystem.readAsStringAsync(file.uri);
            }

            parseCSV(content);
        } catch (err) {
            console.error('Error picking document:', err);
            Alert.alert('Error', 'Failed to pick or read the file.');
        }
    };

    const parseCSV = (content) => {
        try {
            const lines = content.split('\n');
            if (lines.length < 2) {
                Alert.alert('Error', 'Invalid CSV format.');
                return;
            }

            const headers = lines[0].split(',').map(h => h.trim());
            // Expecting: UID,Summary,Categories,Start,End

            const holidays = [];
            for (let i = 1; i < lines.length; i++) {
                if (!lines[i].trim()) continue;

                // Simple CSV parser (doesn't handle commas inside quotes well, but good for this format)
                // Adjust if categories has quoted commas
                const parts = lines[i].match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g) || lines[i].split(',');

                if (parts.length < 5) continue;

                const holiday = {
                    uid: parts[0].replace(/"/g, '').trim(),
                    summary: parts[1].replace(/"/g, '').trim(),
                    categories: parts[2].replace(/"/g, '').trim(),
                    date: parts[3].replace(/"/g, '').trim(), // Use 'Start' as the primary date
                    end: parts[4].replace(/"/g, '').trim()
                };
                holidays.push(holiday);
            }

            if (holidays.length === 0) {
                Alert.alert('Error', 'No valid holiday entries found.');
                return;
            }

            setParsedData(holidays);

            // Auto-detect year from first entry if possible
            const yearMatch = holidays[0].date.match(/^(\d{4})/);
            if (yearMatch) {
                setSelectedYear(yearMatch[1]);
            }

        } catch (err) {
            console.error('Error parsing CSV:', err);
            Alert.alert('Error', 'Failed to parse CSV content.');
        }
    };

    const handleUpload = async () => {
        if (!parsedData || parsedData.length === 0) {
            Alert.alert('Error', 'Please select and parse a CSV file first.');
            return;
        }

        setLoading(true);
        try {
            await holidayService.uploadHolidays(parsedData, selectedYear);
            Alert.alert('Success', `Successfully uploaded ${parsedData.length} holidays for ${selectedYear}.`);
            setParsedData(null);
            setSelectedFileName('');
        } catch (err) {
            console.error('Error uploading holidays:', err);
            Alert.alert('Error', 'Failed to upload holidays to database.');
        } finally {
            setLoading(false);
        }
    };

    const handleDownloadPress = () => {
        Linking.openURL('https://github.com/Dilshan-H/srilanka-holidays/tree/main/csv');
    };

    return (
        <View style={styles.container}>
            <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#fff" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Holiday Management</Text>
                    <View style={{ width: 40 }} />
                </View>
            </LinearGradient>

            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Upload Holidays (CSV)</Text>
                    <Text style={styles.cardSub}>Upload the yearly university holiday calendar file.</Text>

                    <TouchableOpacity style={styles.uploadBox} onPress={pickDocument}>
                        <MaterialCommunityIcons name="file-upload-outline" size={48} color={THEME.maroon} />
                        <Text style={styles.uploadText}>
                            {selectedFileName ? selectedFileName : 'Tap to select CSV file'}
                        </Text>
                        {selectedFileName ? (
                            <Text style={styles.changeText}>Tap to change file</Text>
                        ) : null}
                    </TouchableOpacity>

                    {parsedData && (
                        <View style={styles.previewContainer}>
                            <View style={styles.infoRow}>
                                <Text style={styles.infoLabel}>Year Identified:</Text>
                                <Text style={styles.infoValue}>{selectedYear}</Text>
                            </View>
                            <View style={styles.infoRow}>
                                <Text style={styles.infoLabel}>Items to Upload:</Text>
                                <Text style={styles.infoValue}>{parsedData.length}</Text>
                            </View>

                            <View style={styles.previewList}>
                                <Text style={styles.previewTitle}>Preview (First 5):</Text>
                                {parsedData.slice(0, 5).map((h, i) => (
                                    <View key={i} style={styles.previewItem}>
                                        <Text style={styles.previewItemDate}>{h.date}</Text>
                                        <Text style={styles.previewItemName} numberOfLines={1}>{h.summary}</Text>
                                    </View>
                                ))}
                            </View>

                            <TouchableOpacity
                                style={[styles.saveBtn, loading && styles.disabledBtn]}
                                onPress={handleUpload}
                                disabled={loading}
                            >
                                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save to Database</Text>}
                            </TouchableOpacity>
                        </View>
                    )}
                </View>

                <View style={styles.downloadCard}>
                    <LinearGradient
                        colors={['#E3F2FD', '#BBDEFB']}
                        style={styles.downloadGradient}
                    >
                        <View style={styles.downloadHeader}>
                            <MaterialCommunityIcons name="cloud-download" size={32} color="#1565C0" />
                            <Text style={styles.downloadTitle}>Need Holiday Data?</Text>
                        </View>
                        <Text style={styles.downloadSub}>
                            Download official Sri Lankan holiday CSV files for the upcoming years from our repository.
                        </Text>
                        <TouchableOpacity
                            style={styles.downloadBtn}
                            onPress={handleDownloadPress}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="logo-github" size={20} color="#fff" />
                            <Text style={styles.downloadBtnText}>Download Holidays for Next Year</Text>
                        </TouchableOpacity>
                    </LinearGradient>
                </View>

                <View style={styles.instructionCard}>
                    <Text style={styles.instructionTitle}>CSV Format Requirements:</Text>
                    <Text style={styles.instructionText}>
                        The file must be a CSV with the following columns:
                    </Text>
                    <View style={styles.formatBox}>
                        <Text style={styles.formatCode}>UID, Summary, Categories, Start, End</Text>
                    </View>
                    <Text style={styles.instructionNote}>
                        * The 'Start' column is used for the holiday date (YYYY-MM-DD).
                    </Text>
                    <Text style={styles.instructionNote}>
                        * Categories containing 'Poya' will be highlighted as Poya days.
                    </Text>
                </View>
            </ScrollView >
        </View >
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F7FA' },
    header: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 20, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    backBtn: { padding: 4 },
    headerTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
    content: { padding: 20 },
    card: { backgroundColor: '#fff', borderRadius: 16, padding: 20, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
    cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 6 },
    cardSub: { fontSize: 13, color: '#666', marginBottom: 20 },
    uploadBox: { borderStyle: 'dashed', borderWidth: 2, borderColor: '#7B111350', borderRadius: 12, padding: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF9F9' },
    uploadText: { marginTop: 12, fontSize: 15, color: '#444', fontWeight: '600', textAlign: 'center' },
    changeText: { marginTop: 4, fontSize: 12, color: '#7B1113' },
    previewContainer: { marginTop: 25, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#eee' },
    infoRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    infoLabel: { fontSize: 14, color: '#666' },
    infoValue: { fontSize: 14, fontWeight: 'bold', color: '#333' },
    previewList: { marginTop: 15, backgroundColor: '#f9f9f9', borderRadius: 8, padding: 12 },
    previewTitle: { fontSize: 13, fontWeight: 'bold', color: '#444', marginBottom: 8 },
    previewItem: { flexDirection: 'row', marginBottom: 6, gap: 10 },
    previewItemDate: { fontSize: 12, color: '#7B1113', width: 80 },
    previewItemName: { fontSize: 12, color: '#444', flex: 1 },
    saveBtn: { backgroundColor: '#7B1113', borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 20 },
    saveBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
    disabledBtn: { opacity: 0.7 },
    instructionCard: { marginTop: 20, backgroundColor: '#E3F2FD', borderRadius: 16, padding: 20 },
    instructionTitle: { fontSize: 15, fontWeight: 'bold', color: '#1565C0', marginBottom: 8 },
    instructionText: { fontSize: 13, color: '#444', marginBottom: 10 },
    formatBox: { backgroundColor: '#fff', padding: 10, borderRadius: 8, marginBottom: 10 },
    formatCode: { fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', color: '#C62828' },
    instructionNote: { fontSize: 12, color: '#666', marginTop: 4, fontStyle: 'italic' },
    downloadCard: {
        marginTop: 20,
        borderRadius: 16,
        overflow: 'hidden',
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
    },
    downloadGradient: {
        padding: 20,
    },
    downloadHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        gap: 12,
    },
    downloadTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#1565C0',
    },
    downloadSub: {
        fontSize: 13,
        color: '#455A64',
        marginBottom: 16,
        lineHeight: 18,
    },
    downloadBtn: {
        backgroundColor: '#1565C0',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        borderRadius: 10,
        gap: 10,
    },
    downloadBtnText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 14,
    },
});

export default ManageHolidaysScreen;
