import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { settingsService } from '../services/firestoreService';
import { THEME } from '../constants/Theme';

const ManagePricingScreen = () => {
    const navigation = useNavigation();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [pricing, setPricing] = useState({
        internal: {
            half_day: { refundable: 3000, non_refundable: 5000, full: 8000 },
            full_day: { refundable: 7000, non_refundable: 10000, full: 17000 },
            additional_hour: 1000,
            rehearsal_hour: 2500,
            weekend_overtime: 6000
        },
        external: {
            half_day: { refundable: 10000, non_refundable: 25000, full: 35000 },
            full_day: { refundable: 10000, non_refundable: 40000, full: 50000 },
            additional_hour: 2000,
            rehearsal_hour: 2500,
            weekend_overtime: 6000
        }
    });

    useEffect(() => {
        fetchPricing();
    }, []);

    const fetchPricing = async () => {
        try {
            const data = await settingsService.getSettings('hall_charges');
            if (data) {
                // Merge with defaults to ensure all fields exist
                setPricing({
                    internal: { ...pricing.internal, ...(data.internal || {}) },
                    external: { ...pricing.external, ...(data.external || {}) }
                });
            }
        } catch (error) {
            console.error('Error fetching pricing:', error);
            Alert.alert('Error', 'Failed to load pricing data.');
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (category, type, field, value) => {
        const val = parseInt(value) || 0;
        setPricing(prev => {
            const newData = JSON.parse(JSON.stringify(prev));
            if (field) {
                newData[category][type][field] = val;
            } else {
                newData[category][type] = val;
            }
            return newData;
        });
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const success = await settingsService.updateSettings('hall_charges', pricing);
            if (success) {
                Alert.alert('Success', 'Pricing updated successfully!');
            } else {
                Alert.alert('Error', 'Failed to save pricing.');
            }
        } catch (error) {
            console.error('Error saving pricing:', error);
            Alert.alert('Error', 'An unexpected error occurred.');
        } finally {
            setSaving(false);
        }
    };

    const renderInput = (label, value, onChange) => (
        <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{label}</Text>
            <TextInput
                style={styles.input}
                value={value.toString()}
                onChangeText={onChange}
                keyboardType="numeric"
                placeholder="0"
            />
        </View>
    );

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color={THEME.maroon} />
                <Text style={styles.loadingText}>Loading pricing data...</Text>
            </View>
        );
    }

    return (
        <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.container}
        >
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#FFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Hall Booking Charges</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                <Text style={styles.description}>
                    Configure the standard booking rates for halls marked as "Charged". These rates apply to all charged halls across the system.
                </Text>

                {/* INTERNAL FUNCTIONS */}
                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Ionicons name="cash" size={20} color={THEME.maroon} />
                        <Text style={styles.sectionTitle}>Internal Functions</Text>
                    </View>

                    <Text style={styles.subSectionTitle}>Half Day (4 hrs)</Text>
                    <View style={styles.row}>
                        {renderInput('Refundable', pricing.internal.half_day.refundable, (v) => handleChange('internal', 'half_day', 'refundable', v))}
                        {renderInput('Non-Ref.', pricing.internal.half_day.non_refundable, (v) => handleChange('internal', 'half_day', 'non_refundable', v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Full Payment', pricing.internal.half_day.full, (v) => handleChange('internal', 'half_day', 'full', v))}
                    </View>

                    <Text style={styles.subSectionTitle}>Full Day (8 hrs)</Text>
                    <View style={styles.row}>
                        {renderInput('Refundable', pricing.internal.full_day.refundable, (v) => handleChange('internal', 'full_day', 'refundable', v))}
                        {renderInput('Non-Ref.', pricing.internal.full_day.non_refundable, (v) => handleChange('internal', 'full_day', 'non_refundable', v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Full Payment', pricing.internal.full_day.full, (v) => handleChange('internal', 'full_day', 'full', v))}
                    </View>

                    <Text style={styles.subSectionTitle}>Other Rates</Text>
                    <View style={styles.row}>
                        {renderInput('Add. Hour', pricing.internal.additional_hour, (v) => handleChange('internal', 'additional_hour', null, v))}
                        {renderInput('Rehearsal', pricing.internal.rehearsal_hour, (v) => handleChange('internal', 'rehearsal_hour', null, v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Weekend OT', pricing.internal.weekend_overtime, (v) => handleChange('internal', 'weekend_overtime', null, v))}
                    </View>
                </View>

                {/* EXTERNAL FUNCTIONS */}
                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Ionicons name="globe" size={20} color={THEME.maroon} />
                        <Text style={styles.sectionTitle}>External Functions</Text>
                    </View>

                    <Text style={styles.subSectionTitle}>Half Day (4 hrs)</Text>
                    <View style={styles.row}>
                        {renderInput('Refundable', pricing.external.half_day.refundable, (v) => handleChange('external', 'half_day', 'refundable', v))}
                        {renderInput('Non-Ref.', pricing.external.half_day.non_refundable, (v) => handleChange('external', 'half_day', 'non_refundable', v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Full Payment', pricing.external.half_day.full, (v) => handleChange('external', 'half_day', 'full', v))}
                    </View>

                    <Text style={styles.subSectionTitle}>Full Day (8 hrs)</Text>
                    <View style={styles.row}>
                        {renderInput('Refundable', pricing.external.full_day.refundable, (v) => handleChange('external', 'full_day', 'refundable', v))}
                        {renderInput('Non-Ref.', pricing.external.full_day.non_refundable, (v) => handleChange('external', 'full_day', 'non_refundable', v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Full Payment', pricing.external.full_day.full, (v) => handleChange('external', 'full_day', 'full', v))}
                    </View>

                    <Text style={styles.subSectionTitle}>Other Rates</Text>
                    <View style={styles.row}>
                        {renderInput('Add. Hour', pricing.external.additional_hour, (v) => handleChange('external', 'additional_hour', null, v))}
                        {renderInput('Rehearsal', pricing.external.rehearsal_hour, (v) => handleChange('external', 'rehearsal_hour', null, v))}
                    </View>
                    <View style={styles.row}>
                        {renderInput('Weekend OT', pricing.external.weekend_overtime, (v) => handleChange('external', 'weekend_overtime', null, v))}
                    </View>
                </View>

                <TouchableOpacity 
                    style={[styles.saveBtn, saving && styles.disabledBtn]} 
                    onPress={handleSave}
                    disabled={saving}
                >
                    {saving ? (
                        <ActivityIndicator color="#FFF" />
                    ) : (
                        <>
                            <Ionicons name="save" size={20} color="#FFF" />
                            <Text style={styles.saveBtnText}>Save Pricing Rates</Text>
                        </>
                    )}
                </TouchableOpacity>
            </ScrollView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8F9FB',
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F8F9FB',
    },
    loadingText: {
        marginTop: 10,
        color: '#666',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: Platform.OS === 'ios' ? 50 : 40,
        paddingBottom: 20,
        paddingHorizontal: 20,
        backgroundColor: THEME.maroon,
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#FFF',
    },
    scrollContent: {
        padding: 20,
    },
    description: {
        fontSize: 14,
        color: '#666',
        lineHeight: 20,
        marginBottom: 20,
    },
    section: {
        backgroundColor: '#FFF',
        borderRadius: 16,
        padding: 20,
        marginBottom: 20,
        elevation: 2,
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowOffset: { width: 0, height: 2 },
        shadowRadius: 4,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 15,
        gap: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#F0F0F0',
        paddingBottom: 10,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: THEME.maroon,
    },
    subSectionTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#444',
        marginTop: 10,
        marginBottom: 10,
    },
    row: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 10,
    },
    inputGroup: {
        flex: 1,
    },
    inputLabel: {
        fontSize: 12,
        color: '#888',
        marginBottom: 5,
    },
    input: {
        backgroundColor: '#F5F5F5',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
        color: '#333',
        borderWidth: 1,
        borderColor: '#EEE',
    },
    saveBtn: {
        backgroundColor: THEME.maroon,
        borderRadius: 12,
        paddingVertical: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        marginTop: 10,
        marginBottom: 40,
        elevation: 4,
        shadowColor: THEME.maroon,
        shadowOpacity: 0.3,
        shadowOffset: { width: 0, height: 4 },
        shadowRadius: 8,
    },
    disabledBtn: {
        opacity: 0.7,
    },
    saveBtnText: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: 'bold',
    }
});

export default ManagePricingScreen;
