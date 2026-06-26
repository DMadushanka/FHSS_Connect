import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    StatusBar,
    Dimensions
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import { THEME } from '../constants/Theme';
import { attendanceService } from '../services/attendanceService';

const { width } = Dimensions.get('window');

export default function StudentAttendanceScreen({ navigation }) {
    const [permission, requestPermission] = useCameraPermissions();
    const [scanned, setScanned] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [locPermission, setLocPermission] = useState(false);

    useEffect(() => {
        (async () => {
            const { status } = await Location.requestForegroundPermissionsAsync();
            setLocPermission(status === 'granted');
        })();
    }, []);

    if (!permission) {
        // Camera permissions are still loading.
        return <View style={styles.container} />;
    }

    if (!permission.granted) {
        return (
            <View style={styles.container}>
                <Text style={styles.message}>We need your permission to show the camera</Text>
                <TouchableOpacity onPress={requestPermission} style={styles.btn}>
                    <Text style={styles.btnText}>Grant Permission</Text>
                </TouchableOpacity>
            </View>
        );
    }

    const handleBarCodeScanned = async ({ type, data }) => {
        if (scanned || submitting) return;
        setScanned(true);

        try {
            // Data format expected: "sessionId:token"
            if (!data.includes(':')) {
                throw new Error('Invalid QR Code format.');
            }

            const [sessionId, token] = data.split(':');
            if (!sessionId || !token) {
                throw new Error('Invalid QR Code content.');
            }

            // Check Location
            if (!locPermission) {
                Alert.alert('Permission Required', 'Location permission is needed to mark attendance.');
                setScanned(false);
                return;
            }

            setSubmitting(true);

            // GPS WARM-UP & ACCURACY ENFORCEMENT
            let location = null;
            let attempts = 0;
            const MAX_ATTEMPTS = 5;

            while (attempts < MAX_ATTEMPTS) {

                location = await Location.getCurrentPositionAsync({
                    accuracy: Location.Accuracy.BestForNavigation
                });

                // If accuracy is good enough (<50m), break early
                if (location.coords.accuracy && location.coords.accuracy < 50) {

                    break;
                }

                attempts++;
                if (attempts < MAX_ATTEMPTS) {
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }

            const deviceId = `${Device.brand}-${Device.modelName}-${Device.osBuildId}`;

            await attendanceService.submitAttendance(
                sessionId,
                token,
                {
                    latitude: location.coords.latitude,
                    longitude: location.coords.longitude,
                    accuracy: location.coords.accuracy
                },
                deviceId
            );

            Alert.alert('Success', 'Attendance marked successfully!', [
                { text: 'OK', onPress: () => navigation.goBack() }
            ]);

        } catch (error) {
            console.error(error);
            let msg = 'Failed to mark attendance.';
            if (error.code === 'permission-denied') msg = error.message;
            if (error.code === 'invalid-argument') msg = 'Invalid or expired QR code.';
            if (error.code === 'already-exists') msg = 'You have already marked attendance.';
            if (error.code === 'resource-exhausted') msg = 'This device has already been used.';

            Alert.alert('Error', msg, [
                {
                    text: 'Try Again', onPress: () => {
                        setScanned(false);
                        setSubmitting(false);
                    }
                }
            ]);
        } finally {
            if (submitting) {
                setSubmitting(false);
            }
        }
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />
            <LinearGradient
                colors={[THEME.maroon, THEME.maroonDeep]}
                style={styles.header}
            >
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Scan Attendance</Text>
            </LinearGradient>

            <View style={styles.scannerWrapper}>
                <View style={styles.cameraBox}>
                    <CameraView
                        style={StyleSheet.absoluteFillObject}
                        facing="back"
                        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
                        barCodeScannerSettings={{
                            barCodeTypes: ["qr"],
                        }}
                    />
                    {/* Overlay Guide */}
                    <View style={styles.overlay}>
                        <View style={styles.unfocusedContainer}></View>
                        <View style={styles.middleContainer}>
                            <View style={styles.unfocusedContainer}></View>
                            <View style={styles.focusedContainer}>
                                {!scanned && <View style={styles.scanLine} />}
                            </View>
                            <View style={styles.unfocusedContainer}></View>
                        </View>
                        <View style={styles.unfocusedContainer}></View>
                    </View>
                </View>

                {submitting && (
                    <View style={styles.loadingOverlay}>
                        <ActivityIndicator size="large" color={THEME.maroon} />
                        <Text style={styles.loadingText}>Calibrating GPS Accuracy...</Text>
                        <Text style={{ fontSize: 10, color: '#999', marginTop: 5 }}>Enforcing satellite lock for high precision</Text>
                    </View>
                )}
            </View>

            <View style={styles.footer}>
                <Ionicons name="information-circle-outline" size={24} color="#666" />
                <Text style={styles.footerText}>Ensure you are inside the lecture hall.</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    header: {
        paddingTop: 50,
        paddingBottom: 20,
        paddingHorizontal: 20,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 10
    },
    backBtn: { marginRight: 15 },
    headerTitle: {
        fontSize: 20,
        color: '#FFF',
        fontWeight: 'bold'
    },
    scannerWrapper: {
        flex: 1,
        overflow: 'hidden',
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        backgroundColor: '#000'
    },
    cameraBox: {
        flex: 1,
        borderRadius: 30,
        overflow: 'hidden'
    },
    message: {
        textAlign: 'center',
        paddingBottom: 10,
        color: 'white'
    },
    btn: {
        alignSelf: 'center',
        backgroundColor: THEME.maroon,
        padding: 10,
        borderRadius: 5
    },
    btnText: { color: 'white' },
    overlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
    },
    unfocusedContainer: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.6)',
    },
    middleContainer: {
        flexDirection: 'row',
        height: 250,
    },
    focusedContainer: {
        flex: 6,
        borderWidth: 2,
        borderColor: THEME.gold,
        borderRadius: 4,
        backgroundColor: 'transparent'
    },
    scanLine: {
        height: 2,
        backgroundColor: 'red',
        width: '100%',
        position: 'absolute',
        top: '50%'
    },
    loadingOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(255,255,255,0.9)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 20
    },
    loadingText: {
        marginTop: 10,
        fontSize: 16,
        fontWeight: '600',
        color: THEME.maroon
    },
    footer: {
        padding: 20,
        backgroundColor: '#FFF',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center'
    },
    footerText: {
        marginLeft: 10,
        color: '#666'
    }
});
