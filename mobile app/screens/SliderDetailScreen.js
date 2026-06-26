import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Image,
    TouchableOpacity,
    StatusBar,
    Linking,
    ActivityIndicator,
    Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getSliderImage, updateSliderImage } from '../services/firestoreService';
import { authService } from '../services/authService';

const { width } = Dimensions.get('window');

export default function SliderDetailScreen({ route, navigation }) {
    const { slideId } = route.params;
    const [slide, setSlide] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isAdmin, setIsAdmin] = useState(false);
    const [updating, setUpdating] = useState(false);

    useEffect(() => {
        const fetchSlide = async () => {
            try {
                const found = await getSliderImage(slideId);
                setSlide(found);

                const user = authService.getCurrentUser();
                if (user) {
                    const adminStatus = await authService.isAdmin(user.uid);
                    setIsAdmin(adminStatus);
                }
            } catch (error) {
                console.error('Error fetching slide detail:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchSlide();
    }, [slideId]);

    const handleStatusUpdate = async (status) => {
        Alert.alert('Confirm Status', `Mark this slide as ${status}?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Confirm',
                onPress: async () => {
                    setUpdating(true);
                    try {
                        await updateSliderImage(slideId, { status });
                        setSlide({ ...slide, status });
                        Alert.alert('Success', `Slide has been ${status}`);
                    } catch (err) {
                        Alert.alert('Error', 'Failed to update status');
                    } finally {
                        setUpdating(false);
                    }
                }
            }
        ]);
    };

    const handleExternalLink = () => {
        if (slide?.targetUrl) {
            Linking.openURL(slide.targetUrl);
        }
    };

    if (loading) {
        return (
            <View style={styles.loaderContainer}>
                <ActivityIndicator size="large" color="#7B1113" />
            </View>
        );
    }

    if (!slide) {
        return (
            <View style={styles.errorContainer}>
                <Text style={styles.errorText}>Slide not found</Text>
                <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
                    <Text style={styles.backBtnText}>Go Back</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
                {/* Hero Image Section */}
                <View style={styles.heroContainer}>
                    <Image source={{ uri: slide.imageUrl }} style={styles.heroImg} />
                    <LinearGradient
                        colors={['transparent', 'rgba(0,0,0,0.8)']}
                        style={styles.heroOverlay}
                    >
                        <TouchableOpacity style={styles.closeBtn} onPress={() => navigation.goBack()}>
                            <Ionicons name="chevron-back" size={28} color="#FFF" />
                        </TouchableOpacity>

                        <View style={styles.titleWrap}>
                            <Text style={styles.title}>{slide.title}</Text>
                            {slide.subtitle && <Text style={styles.subtitle}>{slide.subtitle}</Text>}
                        </View>
                    </LinearGradient>
                </View>

                {/* Content Section */}
                <View style={styles.content}>
                    {(slide.eventDate || slide.location) && (
                        <View style={styles.detailsRow}>
                            {slide.eventDate && (
                                <View style={styles.detailItem}>
                                    <View style={styles.iconCircle}>
                                        <Ionicons name="calendar-outline" size={20} color="#D4AF37" />
                                    </View>
                                    <View>
                                        <Text style={styles.detailLabel}>DATE</Text>
                                        <Text style={styles.detailValue}>{slide.eventDate}</Text>
                                    </View>
                                </View>
                            )}
                            {slide.location && (
                                <View style={styles.detailItem}>
                                    <View style={styles.iconCircle}>
                                        <Ionicons name="location-outline" size={20} color="#D4AF37" />
                                    </View>
                                    <View>
                                        <Text style={styles.detailLabel}>LOCATION</Text>
                                        <Text style={styles.detailValue}>{slide.location}</Text>
                                    </View>
                                </View>
                            )}
                        </View>
                    )}

                    <View style={styles.descSection}>
                        <Text style={styles.sectionTitle}>About</Text>
                        <Text style={styles.description}>
                            {slide.description || 'No detailed description available for this item.'}
                        </Text>
                    </View>

                    {slide.linkType === 'external' && slide.targetUrl && (
                        <TouchableOpacity style={styles.linkBtn} onPress={handleExternalLink}>
                            <LinearGradient
                                colors={['#7B1113', '#4A080A']}
                                style={styles.linkBtnGradient}
                            >
                                <Ionicons name="link-outline" size={20} color="#FFF" style={{ marginRight: 10 }} />
                                <Text style={styles.linkBtnText}>Visit Official Website</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    )}

                    {isAdmin && (
                        <View style={styles.adminReviewSection}>
                            <Text style={styles.sectionTitle}>Admin Review</Text>
                            <View style={styles.statusInfoRow}>
                                <Text style={styles.detailLabel}>CURRENT STATUS:</Text>
                                <View style={[
                                    styles.statusBadge, 
                                    { backgroundColor: slide.status?.toLowerCase() === 'approved' ? '#E8F5E9' : slide.status?.toLowerCase() === 'rejected' ? '#FFEBEE' : '#FFF3E0' }
                                ]}>
                                    <Text style={[
                                        styles.statusBadgeText,
                                        { color: slide.status?.toLowerCase() === 'approved' ? '#2E7D32' : slide.status?.toLowerCase() === 'rejected' ? '#C62828' : '#EF6C00' }
                                    ]}>{slide.status?.toUpperCase() || 'PENDING'}</Text>
                                </View>
                            </View>
                            
                            {slide.creatorName && (
                                <View style={styles.creatorRow}>
                                    <Ionicons name="person-outline" size={14} color="#666" />
                                    <Text style={styles.creatorNameText}>By: {slide.creatorName}</Text>
                                </View>
                            )}

                            <View style={styles.adminActionButtons}>
                                <TouchableOpacity 
                                    style={[styles.actionBtn, styles.approveBtn, (updating || slide.status?.toLowerCase() === 'approved') && styles.disabledBtn]}
                                    onPress={() => handleStatusUpdate('approved')}
                                    disabled={updating || slide.status?.toLowerCase() === 'approved'}
                                >
                                    {updating ? <ActivityIndicator color="#fff" size="small" /> : (
                                        <>
                                            <Ionicons name="checkmark-circle" size={20} color="#fff" />
                                            <Text style={styles.actionBtnText}>Approve</Text>
                                        </>
                                    )}
                                </TouchableOpacity>

                                <TouchableOpacity 
                                    style={[styles.actionBtn, styles.rejectBtn, (updating || slide.status?.toLowerCase() === 'rejected') && styles.disabledBtn]}
                                    onPress={() => handleStatusUpdate('rejected')}
                                    disabled={updating || slide.status?.toLowerCase() === 'rejected'}
                                >
                                    <Ionicons name="close-circle" size={20} color="#fff" />
                                    <Text style={styles.actionBtnText}>Reject</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FFF' },
    loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
    errorText: { fontSize: 18, color: '#666', marginBottom: 20 },
    heroContainer: { height: 400, width: '100%' },
    heroImg: { width: '100%', height: '100%' },
    heroOverlay: {
        position: 'absolute',
        top: 0, left: 0, right: 0, bottom: 0,
        padding: 20,
        justifyContent: 'space-between'
    },
    closeBtn: {
        marginTop: 40,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(0,0,0,0.3)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    titleWrap: { marginBottom: 10 },
    title: { fontSize: 32, fontWeight: '900', color: '#FFF', lineHeight: 38 },
    subtitle: { fontSize: 18, color: '#D4AF37', fontWeight: '600', marginTop: 5 },
    content: { padding: 25 },
    detailsRow: {
        flexDirection: 'row',
        marginBottom: 30,
        backgroundColor: '#F9F9F9',
        padding: 20,
        borderRadius: 20,
        gap: 20
    },
    detailItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconCircle: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(212, 175, 55, 0.1)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    detailLabel: { fontSize: 10, color: '#999', fontWeight: '700', letterSpacing: 1 },
    detailValue: { fontSize: 14, color: '#333', fontWeight: '600', marginTop: 2 },
    descSection: { marginBottom: 30 },
    sectionTitle: { fontSize: 20, fontWeight: '800', color: '#1A1A1A', marginBottom: 15 },
    description: { fontSize: 16, color: '#555', lineHeight: 26 },
    linkBtn: { marginTop: 10 },
    linkBtnGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 18,
        borderRadius: 15,
    },
    linkBtnText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
    backBtn: { padding: 15, backgroundColor: '#7B1113', borderRadius: 10 },
    backBtnText: { color: '#FFF', fontWeight: 'bold' },
    adminReviewSection: {
        marginTop: 30,
        paddingTop: 30,
        borderTopWidth: 1,
        borderTopColor: '#EEE',
    },
    statusInfoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 15,
    },
    statusBadge: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 6,
    },
    statusBadgeText: {
        fontSize: 12,
        fontWeight: 'bold',
    },
    creatorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 20,
    },
    creatorNameText: {
        fontSize: 13,
        color: '#666',
        fontWeight: '500',
    },
    adminActionButtons: {
        flexDirection: 'row',
        gap: 12,
    },
    actionBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 50,
        borderRadius: 12,
        gap: 8,
    },
    approveBtn: {
        backgroundColor: '#2E7D32',
    },
    rejectBtn: {
        backgroundColor: '#C62828',
    },
    actionBtnText: {
        color: '#fff',
        fontSize: 15,
        fontWeight: 'bold',
    },
    disabledBtn: {
        opacity: 0.5,
    }
});
