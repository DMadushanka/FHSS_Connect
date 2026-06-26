import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    TextInput,
    FlatList,
    ActivityIndicator,
    Alert,
    Modal,
    SafeAreaView,
    Dimensions,
    KeyboardAvoidingView,
    Platform,
    StatusBar
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import * as XLSX from 'xlsx';
import { Asset } from 'expo-asset';

import { THEME } from '../constants/Theme';
import { authService } from '../services/authService';
import { eventParticipationService } from '../services/eventParticipationService';

const { width, height } = Dimensions.get('window');

const SYSTEM_FIELDS_CONFIG = [
    { key: 'name', label: 'Full Name', getVal: (u) => u?.name || u?.displayName || '' },
    { key: 'afNumber', label: 'AF Number', getVal: (u) => u?.afNumber || u?.afNo || u?.indexNo || u?.regNo || '' },
    { key: 'arNumber', label: 'AR Number', getVal: (u) => u?.arNumber || u?.arNo || '' },
    { key: 'phone', label: 'Telephone', getVal: (u) => u?.phone || u?.telephone || '' },
    { key: 'email', label: 'Email', getVal: (u) => u?.email || '' },
    { key: 'degree', label: 'Degree Program', getVal: (u) => u?.degree || u?.degreeProgram || '' },
    { key: 'department', label: 'Department', getVal: (u) => u?.department || u?.departmentName || '' }
];

export default function EventParticipationScreen({ navigation }) {
    // Current user context
    const [currentUser, setCurrentUser] = useState(null);
    const [userProfile, setUserProfile] = useState(null);

    // Navigation/Tab states: 'host' or 'scan'
    const [activeTab, setActiveTab] = useState('host');

    // Host - setup states
    const [bookings, setBookings] = useState([]);
    const [loadingBookings, setLoadingBookings] = useState(true);
    const [selectedBooking, setSelectedBooking] = useState(null);
    const [selectedSystemFields, setSelectedSystemFields] = useState({
        name: true,
        afNumber: true,
        email: true
    });
    const [customColumns, setCustomColumns] = useState([]);
    const [newCustomColumn, setNewCustomColumn] = useState('');

    // Host - active session states
    const [activeSession, setActiveSession] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [loadingSession, setLoadingSession] = useState(false);

    // Participant - scanning states
    const [cameraPermission, requestCameraPermission] = useCameraPermissions();
    const [locationPermission, setLocationPermission] = useState(false);
    const [scanned, setScanned] = useState(false);
    const [calibratingGps, setCalibratingGps] = useState(false);
    const [gpsAccuracyMsg, setGpsAccuracyMsg] = useState('Acquiring location...');

    // Participant - form submission states
    const [showFormModal, setShowFormModal] = useState(false);
    const [scannedSession, setScannedSession] = useState(null);
    const [formValues, setFormValues] = useState({});
    const [submittingForm, setSubmittingForm] = useState(false);
    const [userCoords, setUserCoords] = useState(null);

    // Fetch initial user and bookings info
    useEffect(() => {
        const user = authService.getCurrentUser();
        if (user) {
            setCurrentUser(user);
            authService.getUserProfile(user.uid).then(setUserProfile);
            loadOrganizerBookings(user.uid);
        } else {
            navigation.navigate('Auth');
        }

        // Request Location Permissions upfront for scanner convenience
        (async () => {
            const { status } = await Location.requestForegroundPermissionsAsync();
            setLocationPermission(status === 'granted');
        })();
    }, []);

    // Load user's bookings and check if any session is already active for them
    const loadOrganizerBookings = async (uid) => {
        setLoadingBookings(true);
        try {
            const list = await eventParticipationService.getBookingsForOrganizer(uid);
            setBookings(list);
        } catch (error) {
            console.error('Error loading bookings:', error);
            Alert.alert('Error', 'Could not load your bookings');
        } finally {
            setLoadingBookings(false);
        }
    };

    // Subscriptions listener for active session
    useEffect(() => {
        let unsubSession = null;
        let unsubSubmissions = null;

        if (activeSession && activeSession.id) {
            // Subscribe to active session state changes
            unsubSession = eventParticipationService.subscribeToSession(activeSession.id, (sess) => {
                if (sess) {
                    setActiveSession(sess);
                } else {
                    setActiveSession(null);
                }
            });

            // Subscribe to real-time submissions
            unsubSubmissions = eventParticipationService.subscribeToSubmissions(activeSession.id, (subs) => {
                setParticipants(subs);
            });
        }

        return () => {
            if (unsubSession) unsubSession();
            if (unsubSubmissions) unsubSubmissions();
        };
    }, [activeSession?.id]);

    // Handle booking selection: if session already exists, load it directly
    const handleSelectBooking = async (booking) => {
        setLoadingSession(true);
        try {
            const existing = await eventParticipationService.getSession(booking.id);
            if (existing) {
                setActiveSession(existing);
                setSelectedBooking(booking);
            } else {
                setSelectedBooking(booking);
                setActiveSession(null);
            }
        } catch (error) {
            console.error('Error checking existing session:', error);
        } finally {
            setLoadingSession(false);
        }
    };

    // Add custom field to host list
    const handleAddCustomColumn = () => {
        const fieldName = newCustomColumn.trim();
        if (!fieldName) return;

        const isSysDuplicate = SYSTEM_FIELDS_CONFIG.some(f => f.label.toLowerCase() === fieldName.toLowerCase());
        const isCustomDuplicate = customColumns.some(c => c.toLowerCase() === fieldName.toLowerCase());

        if (isSysDuplicate || isCustomDuplicate) {
            Alert.alert('Duplicate Field', 'This field is already added.');
            return;
        }

        setCustomColumns([...customColumns, fieldName]);
        setNewCustomColumn('');
    };

    // Remove custom field from host list
    const handleRemoveCustomColumn = (index) => {
        setCustomColumns(customColumns.filter((_, i) => i !== index));
    };

    // Launch Session (Generate QR Code)
    const handleStartSession = async () => {
        if (!selectedBooking) {
            Alert.alert('Selection Required', 'Please select a booking first.');
            return;
        }

        // Gather all fields to collect
        const activeSysLabels = SYSTEM_FIELDS_CONFIG.filter(f => selectedSystemFields[f.key]).map(f => f.label);
        const allColumns = [...activeSysLabels, ...customColumns];

        if (allColumns.length === 0) {
            Alert.alert('Configuration Required', 'Please select or add at least one field to collect.');
            return;
        }

        setLoadingSession(true);
        try {
            const { sessionId } = await eventParticipationService.createSession(selectedBooking, allColumns);
            const sessionObj = await eventParticipationService.getSession(sessionId);
            setActiveSession(sessionObj);
        } catch (error) {
            console.error('Error starting session:', error);
            Alert.alert('Error', 'Failed to create participation session');
        } finally {
            setLoadingSession(false);
        }
    };

    // Close/End active session
    const handleEndSession = async () => {
        if (!activeSession) return;

        Alert.alert(
            'End Session',
            'Are you sure you want to close this participation collection? Scanning will be deactivated.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'End Session',
                    style: 'destructive',
                    onPress: async () => {
                        setLoadingSession(true);
                        try {
                            await eventParticipationService.endSession(activeSession.id);
                            // Keep selection but set session inactive
                            setActiveSession(null);
                            setParticipants([]);
                        } catch (error) {
                            Alert.alert('Error', 'Failed to end session');
                        } finally {
                            setLoadingSession(false);
                        }
                    }
                }
            ]
        );
    };

    // PDF Export of QR Code
    const handleDownloadPDF = async () => {
        if (!activeSession) return;
        
        try {
            // Load logo as base64
            let logoUri = '';
            try {
                const asset = Asset.fromModule(require('../assets/icon.png'));
                if (!asset.localUri) {
                    await asset.downloadAsync();
                }
                const base64 = await FileSystem.readAsStringAsync(asset.localUri || asset.uri, {
                    encoding: FileSystem.EncodingType.Base64,
                });
                logoUri = `data:image/png;base64,${base64}`;
            } catch (logoErr) {
                console.warn('Failed to load logo base64:', logoErr.message);
            }

            const qrValue = `event_participation:${activeSession.id}`;
            const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qrValue)}`;

            const htmlContent = `
                <html>
                <head>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <style>
                        body { font-family: 'Segoe UI', 'Helvetica', 'Arial', sans-serif; padding: 40px; color: #1e293b; background: #ffffff; line-height: 1.5; }
                        .header { text-align: center; border-bottom: 2px solid #7B1113; padding-bottom: 20px; margin-bottom: 30px; }
                        .logo { width: 80px; height: 80px; object-fit: contain; margin-bottom: 12px; display: block; margin-left: auto; margin-right: auto; }
                        .title { color: #7B1113; font-size: 24px; font-weight: 800; margin: 0; text-transform: uppercase; letter-spacing: 1px; }
                        .subtitle { font-size: 14px; color: #475569; margin-top: 6px; font-weight: 600; }
                        .card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 25px; background: #f8fafc; text-align: center; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
                        .qr-image { width: 220px; height: 220px; margin: 20px auto; display: block; border: 4px solid #fff; border-radius: 8px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1); }
                        .label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 4px; letter-spacing: 0.5px; }
                        .value { font-size: 15px; margin-bottom: 16px; color: #0f172a; font-weight: 600; }
                        .value-bold { font-size: 18px; color: #7B1113; font-weight: 800; margin-bottom: 20px; }
                        .footer { margin-top: 50px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 20px; }
                        .footer-bold { font-weight: 700; color: #7B1113; }
                    </style>
                </head>
                <body>
                    <div class="header">
                        ${logoUri ? `<img class="logo" src="${logoUri}" alt="App Logo" />` : ''}
                        <h1 class="title">UNIVERSITY OF SRI JAYEWARDENEPURA</h1>
                        <p class="subtitle">Official Event Participation QR Stub</p>
                    </div>
                    
                    <div class="card">
                        <div class="label">EVENT / PURPOSE</div>
                        <div class="value value-bold">${activeSession.bookingPurpose || 'N/A'}</div>
                        
                        <div class="label">VENUE / VENUE HALL</div>
                        <div class="value">${activeSession.hallName || 'N/A'}</div>
                        
                        <div class="label">PARTICIPATION QR CODE</div>
                        <img class="qr-image" src="${qrImageUrl}" alt="Participation QR Code" />
                        
                        <div class="label">SECURE SESSION REFERENCE</div>
                        <div style="font-family: monospace; font-size: 12px; margin-top: 5px; color: #334155;">
                            ${activeSession.id}
                        </div>
                    </div>
                    
                    <div class="footer">
                        <p>Generated electronically on <span class="footer-bold">${new Date().toLocaleString()}</span></p>
                        <p>Instruct participants to scan this QR code inside the app to check-in.</p>
                        <p><i>Note: Participants must be within 120m proximity of the hall to register.</i></p>
                    </div>
                </body>
                </html>
            `;

            const { uri } = await Print.printToFileAsync({ html: htmlContent });
            await Sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf' });
        } catch (error) {
            console.error('PDF Generation failed:', error);
            Alert.alert('Error', 'Failed to generate QR Code PDF slip.');
        }
    };

    // Excel Export
    const handleExportExcel = async () => {
        if (!activeSession || participants.length === 0) {
            Alert.alert('No Data', 'There are no participant submissions to export yet.');
            return;
        }

        try {
            const columns = activeSession.columns || [];

            // 1. Prepare Data for Excel (Array of Arrays)
            const data = [];

            // Header Row
            const headerRow = [...columns, 'Submission Date', 'Submission Time'];
            data.push(headerRow);

            // Participant Rows
            participants.forEach(p => {
                const row = [];
                columns.forEach(col => {
                    row.push(p.values[col] || '');
                });

                // Add timestamp details
                if (p.timestamp?.toDate) {
                    const dateObj = p.timestamp.toDate();
                    row.push(dateObj.toLocaleDateString());
                    row.push(dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
                } else {
                    row.push('Just now');
                    row.push('Just now');
                }

                data.push(row);
            });

            // 2. Create Workbook and Worksheet
            const ws = XLSX.utils.aoa_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Participation Report");

            // 3. Generate Excel File
            const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
            const sanitizedTitle = (activeSession.bookingPurpose || 'Event_Participation').replace(/[^a-z0-9]/gi, '_').toLowerCase();
            const fileName = `${sanitizedTitle}_submissions_${Date.now()}.xlsx`;
            const fileUri = FileSystem.documentDirectory + fileName;

            await FileSystem.writeAsStringAsync(fileUri, wbout, {
                encoding: FileSystem.EncodingType.Base64
            });

            // 4. Share / Save File
            await Sharing.shareAsync(fileUri, {
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                dialogTitle: `Export Excel - ${activeSession.bookingPurpose}`,
                UTI: 'com.microsoft.excel.xlsx'
            });

        } catch (error) {
            console.error('Excel Export Error:', error);
            Alert.alert('Export Failed', 'Could not export Excel: ' + error.message);
        }
    };

    // Camera Scan Callback
    const handleBarCodeScanned = async ({ type, data }) => {
        if (scanned || calibratingGps || showFormModal) return;

        if (!data.startsWith('event_participation:')) {
            Alert.alert('Invalid QR Code', 'This is not an event participation QR code.');
            return;
        }

        setScanned(true);

        const sessionId = data.split(':')[1];
        if (!sessionId) {
            Alert.alert('Invalid QR Code', 'Session ID is missing in scanned content.');
            setScanned(false);
            return;
        }

        setCalibratingGps(true);
        try {
            // Get Session Details
            const session = await eventParticipationService.getSession(sessionId);
            if (!session) {
                throw new Error('This event participation session could not be found.');
            }

            if (session.status !== 'ACTIVE') {
                throw new Error('This event participation session is closed.');
            }

            // Check location coordinates requirement
            let currentLoc = null;
            if (session.location) {
                if (!locationPermission) {
                    const { status } = await Location.requestForegroundPermissionsAsync();
                    if (status !== 'granted') {
                        throw new Error('Location permission is required to verify your proximity.');
                    }
                    setLocationPermission(true);
                }

                setGpsAccuracyMsg('Starting GPS lock...');
                let attempts = 0;
                const MAX_ATTEMPTS = 5;
                while (attempts < MAX_ATTEMPTS) {
                    setGpsAccuracyMsg(`Locating... Attempt ${attempts + 1}/${MAX_ATTEMPTS}`);
                    try {
                        currentLoc = await Location.getCurrentPositionAsync({
                            accuracy: Location.Accuracy.Highest
                        });
                        if (currentLoc && currentLoc.coords) {
                            const acc = currentLoc.coords.accuracy;
                            console.log(`GPS attempt ${attempts + 1}: Lat=${currentLoc.coords.latitude}, Lng=${currentLoc.coords.longitude}, Acc=${acc}m`);
                            setGpsAccuracyMsg(`Accuracy: ${Math.round(acc)}m (Target: <30m)`);
                            
                            // Stop looping if we achieved high accuracy lock (< 30m)
                            if (acc && acc < 30) {
                                break;
                            }
                        }
                    } catch (err) {
                        console.warn(`GPS attempt ${attempts + 1} failed:`, err.message);
                    }
                    
                    attempts++;
                    if (attempts < MAX_ATTEMPTS) {
                        await new Promise(r => setTimeout(r, 1200));
                    }
                }

                // If high accuracy failed or timed out, fallback to balanced or last known position
                if (!currentLoc || !currentLoc.coords) {
                    try {
                        currentLoc = await Location.getCurrentPositionAsync({
                            accuracy: Location.Accuracy.Balanced
                        });
                    } catch (e) {
                        currentLoc = await Location.getLastKnownPositionAsync();
                    }
                }

                if (!currentLoc) {
                    throw new Error('Location could not be acquired. Please ensure GPS is enabled on your device.');
                }

                setUserCoords({
                    latitude: currentLoc.coords.latitude,
                    longitude: currentLoc.coords.longitude
                });
            }

            // Check Duplicate submission limits (Device and User)
            const deviceId = `${Device.brand}-${Device.modelName}-${Device.osBuildId}`;

            // Run verification validations
            await eventParticipationService.submitParticipation(
                sessionId,
                {}, // Empty check values first
                currentLoc ? { latitude: currentLoc.coords.latitude, longitude: currentLoc.coords.longitude } : null,
                deviceId,
                true // dryRun = true
            ).catch(err => {
                // If it fails because of duplicate/location, let it bubble up,
                // BUT if it fails because values are missing (which is expected on empty submission verification check), we ignore
                if (err.message.includes('already submitted') || 
                    err.message.includes('already been used') || 
                    err.message.includes('must be inside the hall') ||
                    err.message.includes('closed') ||
                    err.message.includes('not found')) {
                    throw err;
                }
            });

            // If we get here, they are validated to open the questionnaire form
            setScannedSession(session);
            
            // Prefill standard system fields
            const initialValues = {};
            const profile = userProfile || {};
            session.columns.forEach(col => {
                const matchedSysField = SYSTEM_FIELDS_CONFIG.find(f => f.label === col);
                if (matchedSysField) {
                    initialValues[col] = matchedSysField.getVal(profile);
                } else {
                    initialValues[col] = '';
                }
            });

            setFormValues(initialValues);
            setShowFormModal(true);

        } catch (error) {
            Alert.alert('Scan Failed', error.message, [
                { text: 'Try Again', onPress: () => setScanned(false) }
            ]);
        } finally {
            setCalibratingGps(false);
        }
    };

    // Participant Form Submit
    const handleFormSubmit = async () => {
        if (!scannedSession) return;

        // Check if any fields are empty
        const missing = scannedSession.columns.filter(col => !formValues[col]?.trim());
        if (missing.length > 0) {
            Alert.alert('Incomplete Form', `Please fill out all requested fields: ${missing.join(', ')}`);
            return;
        }

        setSubmittingForm(true);
        try {
            const deviceId = `${Device.brand}-${Device.modelName}-${Device.osBuildId}`;
            await eventParticipationService.submitParticipation(
                scannedSession.id,
                formValues,
                userCoords,
                deviceId
            );

            Alert.alert('Success 🎉', 'Your participation details have been submitted successfully!', [
                {
                    text: 'OK',
                    onPress: () => {
                        setShowFormModal(false);
                        setScanned(false);
                        setScannedSession(null);
                        setFormValues({});
                    }
                }
            ]);
        } catch (error) {
            Alert.alert('Submission Error', error.message);
        } finally {
            setSubmittingForm(false);
        }
    };

    // Render Host Panel Configurator
    const renderHostConfig = () => {
        if (loadingBookings) {
            return (
                <View style={styles.centerSection}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                    <Text style={styles.loadingText}>Fetching confirmed bookings...</Text>
                </View>
            );
        }

        if (bookings.length === 0) {
            return (
                <View style={styles.emptyCard}>
                    <Ionicons name="calendar-outline" size={48} color="#94A3B8" />
                    <Text style={styles.emptyCardText}>No approved bookings found.</Text>
                    <Text style={styles.emptyCardSubtext}>
                        To host participation, you must have an approved venue hall booking first.
                    </Text>
                    <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => navigation.navigate('HallList')}
                    >
                        <Text style={styles.actionBtnText}>Book Venue Now</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        return (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
                {/* 1. Selection Card */}
                <Text style={styles.label}>Select Event Booking</Text>
                <View style={styles.dropdownContainer}>
                    {bookings.map(b => {
                        const isSelected = selectedBooking?.id === b.id;
                        return (
                            <TouchableOpacity
                                key={b.id}
                                style={[styles.bookingSelectorCard, isSelected && styles.bookingSelectedCard]}
                                onPress={() => handleSelectBooking(b)}
                            >
                                <View style={styles.bookingCardHeader}>
                                    <Text style={styles.bookingCardTitle} numberOfLines={1}>{b.purpose}</Text>
                                    <View style={[styles.capsuleBadge, isSelected ? { backgroundColor: '#FFF' } : { backgroundColor: '#F1F5F9' }]}>
                                        <Text style={[styles.capsuleBadgeText, isSelected && { color: THEME.maroon }]}>
                                            {b.hallName}
                                        </Text>
                                    </View>
                                </View>
                                <Text style={styles.bookingCardMeta}>Date: {b.date}  •  Time: {b.timeSlot || 'All Day'}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {selectedBooking && (
                    <View style={styles.builderArea}>
                        {/* 2. System fields checklist */}
                        <Text style={styles.label}>Collect Profile Info (Autofill)</Text>
                        <Text style={styles.subLabel}>These fields will be prefilled automatically from the scanner's user profile.</Text>
                        <View style={styles.checklistGrid}>
                            {SYSTEM_FIELDS_CONFIG.map(f => {
                                const isChecked = selectedSystemFields[f.key];
                                return (
                                    <TouchableOpacity
                                        key={f.key}
                                        style={styles.checkItem}
                                        onPress={() => setSelectedSystemFields(prev => ({ ...prev, [f.key]: !prev[f.key] }))}
                                    >
                                        <Ionicons
                                            name={isChecked ? "checkbox" : "square-outline"}
                                            size={20}
                                            color={isChecked ? THEME.maroon : "#64748B"}
                                            style={{ marginRight: 8 }}
                                        />
                                        <Text style={styles.checkText}>{f.label}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* 3. Custom columns setup */}
                        <Text style={styles.label}>Custom Fields (Questions)</Text>
                        <Text style={styles.subLabel}>Ask custom questions that participants must type in answers for.</Text>
                        <View style={styles.customFieldRow}>
                            <TextInput
                                style={styles.customFieldInput}
                                placeholder="e.g. T-Shirt Size, Lab Group..."
                                placeholderTextColor="#94A3B8"
                                value={newCustomColumn}
                                onChangeText={setNewCustomColumn}
                            />
                            <TouchableOpacity style={styles.customAddBtn} onPress={handleAddCustomColumn}>
                                <Ionicons name="add" size={24} color="#FFF" />
                            </TouchableOpacity>
                        </View>

                        {/* Columns Preview */}
                        <Text style={styles.label}>Configured Fields Preview</Text>
                        <View style={styles.previewContainer}>
                            {SYSTEM_FIELDS_CONFIG.filter(f => selectedSystemFields[f.key]).map(f => (
                                <View key={`sys-${f.key}`} style={[styles.pill, styles.pillSys]}>
                                    <Text style={styles.pillTextSys}>{f.label} (Autofilled)</Text>
                                </View>
                            ))}
                            {customColumns.map((col, idx) => (
                                <View key={`custom-${idx}`} style={styles.pill}>
                                    <Text style={styles.pillText}>{col}</Text>
                                    <TouchableOpacity style={styles.pillRemove} onPress={() => handleRemoveCustomColumn(idx)}>
                                        <Ionicons name="close-circle" size={16} color="#EF4444" />
                                    </TouchableOpacity>
                                </View>
                            ))}
                            {SYSTEM_FIELDS_CONFIG.filter(f => selectedSystemFields[f.key]).length === 0 && customColumns.length === 0 && (
                                <Text style={styles.helpText}>Configure fields above to show preview</Text>
                            )}
                        </View>

                        {/* Launch Trigger */}
                        <TouchableOpacity style={styles.submitBtn} onPress={handleStartSession}>
                            <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.submitGradient}>
                                <Ionicons name="qr-code-outline" size={20} color="#FFF" style={{ marginRight: 8 }} />
                                <Text style={styles.submitText}>Generate QR Code</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                )}
            </ScrollView>
        );
    };

    // Render Host Live Dashboard
    const renderHostActiveSession = () => {
        const qrValue = `event_participation:${activeSession.id}`;

        return (
            <FlatList
                data={participants}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={
                    <View style={styles.activeSessionHeader}>
                        {/* Event details card */}
                        <View style={styles.activeDetailsCard}>
                            <Text style={styles.activePurpose}>{activeSession.bookingPurpose}</Text>
                            <View style={styles.activeDetailsRow}>
                                <Ionicons name="location-outline" size={16} color="#64748B" />
                                <Text style={styles.activeDetailsText}>{activeSession.hallName}</Text>
                            </View>
                            <View style={styles.activeDetailsRow}>
                                <Ionicons name="people-outline" size={16} color="#64748B" />
                                <Text style={styles.activeDetailsText}>{participants.length} Scanned / Joined</Text>
                            </View>
                            
                            {activeSession.location ? (
                                <View style={styles.activeDetailsRow}>
                                    <Ionicons name="navigate-outline" size={16} color="#10B981" />
                                    <Text style={[styles.activeDetailsText, { color: '#10B981', fontWeight: '600' }]}>
                                        Proximity Validation (120m) Active
                                    </Text>
                                </View>
                            ) : null}
                        </View>

                        {/* QR Code Container */}
                        <View style={styles.qrCard}>
                            <QRCode
                                value={qrValue}
                                size={180}
                                color="black"
                                backgroundColor="white"
                            />
                            <Text style={styles.qrCardHelp}>Instruct attendees to scan this QR code using their mobile app</Text>
                            <TouchableOpacity style={styles.qrPdfBtn} onPress={handleDownloadPDF}>
                                <Ionicons name="document-text-outline" size={16} color="#7B1113" style={{ marginRight: 6 }} />
                                <Text style={styles.qrPdfBtnText}>Save QR Code as PDF</Text>
                            </TouchableOpacity>
                        </View>

                        {/* Dashboard Actions */}
                        <View style={styles.dashActions}>
                            <TouchableOpacity style={styles.exportBtn} onPress={handleExportExcel}>
                                <Ionicons name="cloud-download-outline" size={20} color="#7B1113" style={{ marginRight: 6 }} />
                                <Text style={styles.exportBtnText}>Export Excel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity style={styles.closeSessionBtn} onPress={handleEndSession}>
                                <Ionicons name="power-outline" size={20} color="#FFF" style={{ marginRight: 6 }} />
                                <Text style={styles.closeSessionBtnText}>End Session</Text>
                            </TouchableOpacity>
                        </View>

                        <Text style={styles.participantHeaderTitle}>Recent Submissions</Text>
                    </View>
                }
                renderItem={({ item }) => (
                    <View style={styles.participantRowCard}>
                        <View style={styles.participantProfileRow}>
                            <View style={styles.participantAvatar}>
                                <Text style={styles.avatarText}>
                                    {(item.submittedByName || '?').charAt(0).toUpperCase()}
                                </Text>
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.participantName}>{item.submittedByName}</Text>
                                <Text style={styles.participantTime}>
                                    {item.timestamp?.toDate ? item.timestamp.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now'}
                                </Text>
                            </View>
                        </View>
                        
                        <View style={styles.valuesGrid}>
                            {Object.entries(item.values || {}).map(([col, val]) => (
                                <View key={col} style={styles.valueField}>
                                    <Text style={styles.valueFieldLabel}>{col}:</Text>
                                    <Text style={styles.valueFieldValue}>{val || 'N/A'}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                )}
                ListEmptyComponent={
                    <View style={styles.noParticipantsCard}>
                        <Ionicons name="people" size={36} color="#CBD5E1" />
                        <Text style={styles.noParticipantsText}>Awaiting first submission...</Text>
                    </View>
                }
                contentContainerStyle={{ paddingBottom: 60 }}
            />
        );
    };

    // Render Participant Scanner UI
    const renderParticipantScanner = () => {
        if (!cameraPermission) {
            return (
                <View style={styles.centerSection}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                </View>
            );
        }

        if (!cameraPermission.granted) {
            return (
                <View style={styles.cameraPermissionCard}>
                    <Ionicons name="camera-outline" size={64} color="#94A3B8" />
                    <Text style={styles.emptyCardText}>Camera Permission Required</Text>
                    <Text style={styles.emptyCardSubtext}>
                        We need access to your camera to scan the organizer's participation QR code.
                    </Text>
                    <TouchableOpacity style={styles.actionBtn} onPress={requestCameraPermission}>
                        <Text style={styles.actionBtnText}>Grant Camera Access</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        return (
            <View style={styles.scannerContainer}>
                <View style={styles.cameraBox}>
                    <CameraView
                        style={StyleSheet.absoluteFillObject}
                        facing="back"
                        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
                        barCodeScannerSettings={{
                            barCodeTypes: ["qr"],
                        }}
                    />
                    {/* Scanner Guide Overlay */}
                    <View style={styles.scannerOverlay}>
                        <View style={styles.scannerBorderBox}>
                            {!scanned && <View style={styles.scanLine} />}
                        </View>
                    </View>
                </View>

                {calibratingGps && (
                    <View style={styles.loadingOverlay}>
                        <ActivityIndicator size="large" color={THEME.maroon} />
                        <Text style={styles.loadingText}>Calibrating Proximity Verification...</Text>
                        <Text style={styles.loadingSubText}>{gpsAccuracyMsg}</Text>
                    </View>
                )}

                <View style={styles.scannerFooter}>
                    <Ionicons name="location-outline" size={18} color="#64748B" style={{ marginRight: 6 }} />
                    <Text style={styles.scannerFooterText}>You must be inside the reserved hall to submit.</Text>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor={THEME.maroon} />

            {/* Premium Header */}
            <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.header}>
                <SafeAreaView style={styles.headerSafeArea}>
                    <View style={styles.headerRow}>
                        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                            <Ionicons name="chevron-back" size={24} color="#FFF" />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>Event Participation</Text>
                        <View style={{ width: 32 }} />
                    </View>
                </SafeAreaView>
            </LinearGradient>

            {/* Segment Controls (Tab Switches) */}
            <View style={styles.tabContainer}>
                <TouchableOpacity
                    style={[styles.tabBtn, activeTab === 'host' && styles.activeTabBtn]}
                    onPress={() => {
                        setActiveTab('host');
                        setScanned(false);
                    }}
                >
                    <Ionicons name="people-outline" size={18} color={activeTab === 'host' ? '#FFF' : '#64748B'} style={{ marginRight: 6 }} />
                    <Text style={[styles.tabBtnText, activeTab === 'host' && styles.activeTabBtnText]}>Host Event</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.tabBtn, activeTab === 'scan' && styles.activeTabBtn]}
                    onPress={() => setActiveTab('scan')}
                >
                    <Ionicons name="scan-outline" size={18} color={activeTab === 'scan' ? '#FFF' : '#64748B'} style={{ marginRight: 6 }} />
                    <Text style={[styles.tabBtnText, activeTab === 'scan' && styles.activeTabBtnText]}>Scan QR</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.mainContent}>
                {activeTab === 'host' ? (
                    activeSession ? renderHostActiveSession() : renderHostConfig()
                ) : (
                    renderParticipantScanner()
                )}
            </View>

            {/* Host loading/transition state */}
            {loadingSession && (
                <View style={styles.globalLoaderOverlay}>
                    <ActivityIndicator size="large" color={THEME.maroon} />
                </View>
            )}

            {/* Questionnaire Modal Form for Participant submission */}
            <Modal
                visible={showFormModal}
                animationType="slide"
                transparent={false}
                onRequestClose={() => {
                    setShowFormModal(false);
                    setScanned(false);
                }}
            >
                <SafeAreaView style={styles.modalSafeArea}>
                    <KeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                        style={{ flex: 1 }}
                    >
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={styles.modalHeaderTitle} numberOfLines={1}>
                                    {scannedSession?.bookingPurpose}
                                </Text>
                                <Text style={styles.modalHeaderSubtitle}>
                                    Submit your participation details
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={styles.modalCloseBtn}
                                onPress={() => {
                                    setShowFormModal(false);
                                    setScanned(false);
                                }}
                            >
                                <Ionicons name="close" size={24} color="#1E293B" />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={styles.modalFormContent} showsVerticalScrollIndicator={false}>
                            <View style={styles.infoAlert}>
                                <Ionicons name="information-circle-outline" size={20} color="#0284C7" style={{ marginRight: 8 }} />
                                <Text style={styles.infoAlertText}>
                                    Profile information autofills automatically. Verify and complete custom inputs below.
                                </Text>
                            </View>

                            {scannedSession?.columns.map(col => {
                                const isSystemField = SYSTEM_FIELDS_CONFIG.some(f => f.label === col);
                                return (
                                    <View key={col} style={styles.formGroup}>
                                        <Text style={styles.formLabel}>
                                            {col} {isSystemField && <Text style={{ color: '#B8972D', fontSize: 10 }}>(Autofilled)</Text>}
                                        </Text>
                                        <TextInput
                                            style={[styles.formInput, isSystemField && styles.formInputPrefilled]}
                                            value={formValues[col] || ''}
                                            onChangeText={(text) => setFormValues({ ...formValues, [col]: text })}
                                            placeholder={`Enter ${col}...`}
                                            placeholderTextColor="#94A3B8"
                                            editable={!isSystemField || !formValues[col]} // Let them edit only if empty
                                        />
                                    </View>
                                );
                            })}
                        </ScrollView>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity
                                style={styles.formSubmitBtn}
                                onPress={handleFormSubmit}
                                disabled={submittingForm}
                            >
                                <LinearGradient
                                    colors={[THEME.maroon, THEME.maroonDeep]}
                                    style={styles.formSubmitGradient}
                                >
                                    {submittingForm ? (
                                        <ActivityIndicator color="#FFF" />
                                    ) : (
                                        <>
                                            <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" style={{ marginRight: 8 }} />
                                            <Text style={styles.formSubmitText}>Submit Details</Text>
                                        </>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>
                    </KeyboardAvoidingView>
                </SafeAreaView>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8F9FA'
    },
    header: {
        paddingTop: Platform.OS === 'ios' ? 44 : 20,
        paddingBottom: 16,
    },
    headerSafeArea: {
        width: '100%',
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
    },
    backBtn: {
        padding: 4,
    },
    headerTitle: {
        color: '#FFF',
        fontSize: 18,
        fontWeight: 'bold',
        letterSpacing: 0.5,
    },
    tabContainer: {
        flexDirection: 'row',
        backgroundColor: '#FFF',
        padding: 6,
        marginHorizontal: 16,
        marginTop: 16,
        borderRadius: 12,
        elevation: 2,
        shadowColor: '#000',
        shadowOpacity: 0.04,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
    },
    tabBtn: {
        flex: 1,
        flexDirection: 'row',
        paddingVertical: 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
    },
    activeTabBtn: {
        backgroundColor: THEME.maroon,
    },
    tabBtnText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#64748B',
    },
    activeTabBtnText: {
        color: '#FFF',
    },
    mainContent: {
        flex: 1,
        paddingHorizontal: 16,
        paddingTop: 16,
    },
    centerSection: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: '#475569',
        fontWeight: '600',
    },
    emptyCard: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 30,
        alignItems: 'center',
        marginTop: 40,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        elevation: 2,
    },
    emptyCardText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#1E293B',
        marginTop: 16,
    },
    emptyCardSubtext: {
        fontSize: 12,
        color: '#64748B',
        textAlign: 'center',
        marginTop: 6,
        lineHeight: 18,
        paddingHorizontal: 10,
    },
    actionBtn: {
        marginTop: 20,
        backgroundColor: THEME.maroon,
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
    },
    actionBtnText: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 13,
    },
    label: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#1E293B',
        marginTop: 16,
        marginBottom: 8,
    },
    subLabel: {
        fontSize: 11,
        color: '#64748B',
        marginBottom: 10,
    },
    dropdownContainer: {
        backgroundColor: '#FFF',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    bookingSelectorCard: {
        padding: 12,
        borderRadius: 8,
        backgroundColor: '#F8F9FA',
        marginBottom: 8,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    bookingSelectedCard: {
        backgroundColor: 'rgba(123, 17, 19, 0.08)',
        borderColor: THEME.maroon,
    },
    bookingCardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },
    bookingCardTitle: {
        fontSize: 13,
        fontWeight: 'bold',
        color: '#1E293B',
        flex: 1,
        marginRight: 10,
    },
    capsuleBadge: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 12,
    },
    capsuleBadgeText: {
        fontSize: 10,
        fontWeight: 'bold',
        color: '#64748B',
    },
    bookingCardMeta: {
        fontSize: 10,
        color: '#64748B',
    },
    builderArea: {
        marginTop: 12,
    },
    checklistGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        backgroundColor: '#FFF',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    checkItem: {
        width: '50%',
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 6,
    },
    checkText: {
        fontSize: 12,
        color: '#334155',
    },
    customFieldRow: {
        flexDirection: 'row',
        marginBottom: 12,
    },
    customFieldInput: {
        flex: 1,
        backgroundColor: '#FFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 8,
        paddingHorizontal: 12,
        height: 44,
        fontSize: 13,
        color: '#1E293B',
        marginRight: 8,
    },
    customAddBtn: {
        width: 44,
        height: 44,
        borderRadius: 8,
        backgroundColor: THEME.maroon,
        alignItems: 'center',
        justifyContent: 'center',
    },
    previewContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        backgroundColor: '#FFF',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        minHeight: 60,
        alignItems: 'center',
    },
    helpText: {
        fontSize: 11,
        color: '#94A3B8',
        textAlign: 'center',
        width: '100%',
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 16,
        paddingHorizontal: 10,
        paddingVertical: 4,
        margin: 4,
    },
    pillSys: {
        backgroundColor: 'rgba(212, 175, 55, 0.08)',
        borderColor: 'rgba(212, 175, 55, 0.25)',
    },
    pillTextSys: {
        fontSize: 11,
        color: '#B8972D',
        fontWeight: '600',
    },
    pillText: {
        fontSize: 11,
        color: '#475569',
        fontWeight: '600',
    },
    pillRemove: {
        marginLeft: 6,
    },
    submitBtn: {
        marginTop: 24,
        borderRadius: 10,
        overflow: 'hidden',
    },
    submitGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
    },
    submitText: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 14,
    },
    globalLoaderOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.3)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    activeSessionHeader: {
        alignItems: 'center',
        marginBottom: 16,
    },
    activeDetailsCard: {
        backgroundColor: '#FFF',
        width: '100%',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        elevation: 2,
    },
    activePurpose: {
        fontSize: 15,
        fontWeight: 'bold',
        color: '#1E293B',
        marginBottom: 8,
    },
    activeDetailsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },
    activeDetailsText: {
        fontSize: 12,
        color: '#64748B',
        marginLeft: 6,
    },
    qrCard: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 24,
        alignItems: 'center',
        marginTop: 16,
        width: '100%',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        elevation: 2,
    },
    qrCardHelp: {
        fontSize: 11,
        color: '#64748B',
        textAlign: 'center',
        marginTop: 12,
        paddingHorizontal: 20,
    },
    dashActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '100%',
        marginTop: 16,
        marginBottom: 24,
    },
    exportBtn: {
        flex: 1.1,
        flexDirection: 'row',
        backgroundColor: '#FFF',
        borderWidth: 1.5,
        borderColor: THEME.maroon,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        marginRight: 8,
    },
    exportBtnText: {
        color: THEME.maroon,
        fontWeight: 'bold',
        fontSize: 13,
    },
    closeSessionBtn: {
        flex: 0.9,
        flexDirection: 'row',
        backgroundColor: '#EF4444',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        marginLeft: 8,
    },
    closeSessionBtnText: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 13,
    },
    participantHeaderTitle: {
        width: '100%',
        fontSize: 14,
        fontWeight: 'bold',
        color: '#1E293B',
        marginBottom: 10,
    },
    participantRowCard: {
        backgroundColor: '#FFF',
        borderRadius: 12,
        padding: 12,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    participantProfileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
    },
    participantAvatar: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: 'rgba(123, 17, 19, 0.1)',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    avatarText: {
        color: THEME.maroon,
        fontWeight: 'bold',
        fontSize: 14,
    },
    participantName: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#1E293B',
    },
    participantTime: {
        fontSize: 9,
        color: '#94A3B8',
    },
    valuesGrid: {
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9',
        paddingTop: 8,
    },
    valueField: {
        flexDirection: 'row',
        marginVertical: 1,
    },
    valueFieldLabel: {
        fontSize: 10.5,
        fontWeight: '600',
        color: '#64748B',
        width: 100,
    },
    valueFieldValue: {
        fontSize: 10.5,
        color: '#334155',
        flex: 1,
    },
    noParticipantsCard: {
        backgroundColor: '#FFF',
        borderRadius: 12,
        padding: 24,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    noParticipantsText: {
        fontSize: 12,
        color: '#94A3B8',
        marginTop: 8,
    },
    scannerContainer: {
        flex: 1,
        overflow: 'hidden',
        borderRadius: 20,
        backgroundColor: '#000',
    },
    cameraBox: {
        flex: 1,
    },
    scannerOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    scannerBorderBox: {
        width: 240,
        height: 240,
        borderWidth: 2,
        borderColor: THEME.gold,
        borderRadius: 12,
        backgroundColor: 'transparent',
    },
    scanLine: {
        height: 2,
        backgroundColor: 'red',
        width: '100%',
        position: 'absolute',
        top: '50%',
    },
    loadingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10,
    },
    loadingSubText: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 4,
    },
    scannerFooter: {
        backgroundColor: '#FFF',
        flexDirection: 'row',
        padding: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    scannerFooterText: {
        fontSize: 11,
        color: '#475569',
    },
    cameraPermissionCard: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 30,
        alignItems: 'center',
        marginTop: 40,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    modalSafeArea: {
        flex: 1,
        backgroundColor: '#FFF',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    modalHeaderTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#1E293B',
        maxWidth: width - 80,
    },
    modalHeaderSubtitle: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 2,
    },
    modalCloseBtn: {
        padding: 4,
    },
    modalFormContent: {
        flex: 1,
        padding: 16,
    },
    infoAlert: {
        flexDirection: 'row',
        backgroundColor: '#F0F9FF',
        borderWidth: 1,
        borderColor: '#BAE6FD',
        borderRadius: 8,
        padding: 10,
        marginBottom: 20,
    },
    infoAlertText: {
        flex: 1,
        fontSize: 11,
        color: '#0369A1',
        lineHeight: 16,
    },
    formGroup: {
        marginBottom: 16,
    },
    formLabel: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#334155',
        marginBottom: 6,
    },
    formInput: {
        backgroundColor: '#F8F9FA',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 8,
        paddingHorizontal: 12,
        height: 44,
        fontSize: 13,
        color: '#1E293B',
    },
    formInputPrefilled: {
        backgroundColor: '#F1F5F9',
        color: '#64748B',
    },
    modalFooter: {
        padding: 16,
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
        backgroundColor: '#FFF',
    },
    formSubmitBtn: {
        borderRadius: 10,
        overflow: 'hidden',
    },
    formSubmitGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
    },
    formSubmitText: {
        color: '#FFF',
        fontWeight: 'bold',
        fontSize: 14,
    },
    qrPdfBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 14,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#7B1113',
        backgroundColor: 'rgba(123, 17, 19, 0.04)',
    },
    qrPdfBtnText: {
        color: '#7B1113',
        fontSize: 12,
        fontWeight: '700',
    }
});
