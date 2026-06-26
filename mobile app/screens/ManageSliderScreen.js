import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    TextInput,
    Image,
    ActivityIndicator,
    Alert,
    Platform,
    FlatList,
    Dimensions
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import {
    getSliderImages,
    createSliderImage,
    updateSliderImage,
    deleteSliderImage
} from '../services/firestoreService';
import { uploadImageToCloudinary } from '../services/cloudinaryService';
import { THEME } from '../constants/Theme';
import { authService } from '../services/authService';
import * as ImageManipulator from 'expo-image-manipulator';

const { width } = Dimensions.get('window');

const ManageSliderScreen = () => {
    const navigation = useNavigation();
    const [user, setUser] = useState(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [images, setImages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [uploading, setUploading] = useState(false);

    const [newImage, setNewImage] = useState({
        title: '',
        subtitle: '',
        description: '',
        eventDate: '',
        location: '',
        linkType: 'none', // none, detail, external
        targetUrl: '',
        imageUrl: '',
        status: 'pending'
    });

    useEffect(() => {
        const checkUser = async () => {
            const currentUser = authService.getCurrentUser();
            if (currentUser) {
                const profile = await authService.getUserProfile(currentUser.uid);
                setUser(profile);
                const adminStatus = await authService.isAdmin(currentUser.uid);
                setIsAdmin(adminStatus);
                loadSlider(currentUser.uid, adminStatus);
            }
        };
        checkUser();
    }, []);

    const loadSlider = async (uid, admin) => {
        try {
            setLoading(true);
            // If admin, load everything. If student, load only their own.
            const data = await getSliderImages({ 
                isAdmin: admin || isAdmin, 
                createdBy: uid || (user ? user.uid : null) 
            });
            setImages(data || []);
        } catch (err) {
            console.warn('loadSlider error', err);
        } finally {
            setLoading(false);
        }
    };

    const pickImage = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert('Permission required', 'We need access to your gallery to upload images.');
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [16, 9],
                quality: 1,
            });

            if (!result.canceled) {
                setUploading(true);
                const asset = result.assets[0];
                
                // IMAGE COMPRESSION LOGIC
                // Target < 200KB
                let compressQuality = 0.7;
                let resizedImage = await ImageManipulator.manipulateAsync(
                    asset.uri,
                    [{ resize: { width: 1200 } }], // Resize to a reasonable width
                    { compress: compressQuality, format: ImageManipulator.SaveFormat.JPEG }
                );

                // If still too large, we could do another pass, but 0.7 with 1200px is usually < 200KB
                
                const url = await uploadImageToCloudinary(resizedImage.uri);
                setNewImage({ ...newImage, imageUrl: url });
            }
        } catch (err) {
            console.error('Pick image error:', err);
            Alert.alert('Upload Error', 'Failed to process image.');
        } finally {
            setUploading(false);
        }
    };

    const handleAdd = async () => {
        if (!newImage.imageUrl || !newImage.title) {
            Alert.alert('Missing Info', 'Headline and Image are required.');
            return;
        }

        setProcessing(true);
        try {
            const payload = { 
                ...newImage, 
                order: images.length,
                createdBy: user ? user.uid : 'anon',
                creatorName: user ? user.name : 'Anonymous',
                status: isAdmin ? 'approved' : 'pending' // Admins auto-approve their own
            };

            if (editingId) {
                await updateSliderImage(editingId, { 
                    ...payload, 
                    updatedAt: new Date(),
                    status: isAdmin ? payload.status : 'pending' // Re-verify on edit if not admin
                });
                Alert.alert('Success', 'Slide updated and sent for review!');
            } else {
                await createSliderImage(payload);
                Alert.alert('Success', isAdmin ? 'Slide added!' : 'Slide submitted for admin review!');
            }

            setNewImage({
                title: '',
                subtitle: '',
                description: '',
                eventDate: '',
                location: '',
                linkType: 'none',
                targetUrl: '',
                imageUrl: '',
                status: 'pending'
            });
            setEditingId(null);
            loadSlider();
        } catch (err) {
            Alert.alert('Error', err.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleEdit = (item) => {
        setNewImage({
            title: item.title,
            subtitle: item.subtitle || '',
            description: item.description || '',
            eventDate: item.eventDate || '',
            location: item.location || '',
            linkType: item.linkType || 'none',
            targetUrl: item.targetUrl || '',
            imageUrl: item.imageUrl,
            status: item.status || 'pending'
        });
        setEditingId(item.id);
        // Scroll to top to see the form
    };

    const handleStatusUpdate = async (id, status) => {
        try {
            setProcessing(true);
            await updateSliderImage(id, { status });
            Alert.alert('Updated', `Slide has been ${status}`);
            loadSlider();
        } catch (err) {
            Alert.alert('Error', 'Failed to update status.');
        } finally {
            setProcessing(false);
        }
    };

    const handleDelete = async (id) => {
        Alert.alert('Confirm Delete', 'Remove this slide?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await deleteSliderImage(id);
                        loadSlider();
                    } catch (err) {
                        Alert.alert('Error', 'Failed to delete slide.');
                    }
                }
            }
        ]);
    };

    const renderSlideItem = ({ item }) => (
        <View style={styles.slideCard}>
            <Image source={{ uri: item.imageUrl }} style={styles.slideThumb} />
            <View style={styles.slideInfo}>
                <View style={styles.titleRow}>
                    <Text style={styles.slideTitleText}>{item.title}</Text>
                    <View style={[
                        styles.statusBadge, 
                        { backgroundColor: item.status === 'approved' ? '#E8F5E9' : item.status === 'rejected' ? '#FFEBEE' : '#FFF3E0' }
                    ]}>
                        <Text style={[
                            styles.statusBadgeText,
                            { color: item.status === 'approved' ? '#2E7D32' : item.status === 'rejected' ? '#C62828' : '#EF6C00' }
                        ]}>{item.status ? item.status.toUpperCase() : 'PENDING'}</Text>
                    </View>
                </View>
                {item.subtitle ? <Text style={styles.slideSubtitleText}>{item.subtitle}</Text> : null}
                {isAdmin && item.creatorName && <Text style={styles.creatorText}>By: {item.creatorName}</Text>}
                
                <View style={styles.badgeRow}>
                    <View style={styles.typeBadge}>
                        <Text style={styles.typeBadgeText}>{item.linkType.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.orderText}>#{item.order + 1}</Text>
                </View>

                {isAdmin && item.status === 'pending' && (
                    <View style={styles.adminActionRow}>
                        <TouchableOpacity 
                            style={[styles.miniBtn, { backgroundColor: '#2E7D32' }]} 
                            onPress={() => handleStatusUpdate(item.id, 'approved')}
                        >
                            <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
                            <Text style={styles.miniBtnText}>Approve</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            style={[styles.miniBtn, { backgroundColor: '#C62828' }]} 
                            onPress={() => handleStatusUpdate(item.id, 'rejected')}
                        >
                            <Ionicons name="close-circle-outline" size={16} color="#fff" />
                            <Text style={styles.miniBtnText}>Reject</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
            
            <View style={styles.actionColumn}>
                <TouchableOpacity onPress={() => navigation.navigate('SliderDetail', { slideId: item.id })} style={styles.reviewBtn}>
                    <Ionicons name="eye-outline" size={20} color="#666" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleEdit(item)} style={styles.editBtn}>
                    <Ionicons name="create-outline" size={20} color="#7B1113" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item.id)} style={styles.deleteBtn}>
                    <Ionicons name="trash-outline" size={20} color="#E74C3C" />
                </TouchableOpacity>
            </View>
        </View>
    );

    return (
        <View style={styles.container}>
            <StatusBar style="light" />
            <LinearGradient colors={['#761113', '#5a0b0d']} style={styles.header}>
                <View style={styles.headerContent}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="arrow-back" size={24} color="#D4AF37" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Slider Manager</Text>
                    <View style={{ width: 40 }} />
                </View>
            </LinearGradient>

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {/* ADD NEW SLIDE FORM */}
                <View style={styles.formCard}>
                    <View style={styles.formHeaderRow}>
                        <Text style={styles.sectionTitle}>{editingId ? 'Edit Slide' : 'Add New Slide'}</Text>
                        {editingId && (
                            <TouchableOpacity onPress={() => {
                                setEditingId(null);
                                setNewImage({
                                    title: '', subtitle: '', description: '', eventDate: '', location: '', linkType: 'none', targetUrl: '', imageUrl: '', status: 'pending'
                                });
                            }}>
                                <Text style={styles.cancelLink}>Cancel Edit</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    <Text style={styles.label}>Headline (Main Title)*</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g., Annual Sports Meet"
                        placeholderTextColor="#999"
                        value={newImage.title}
                        onChangeText={(t) => setNewImage({ ...newImage, title: t })}
                    />

                    <Text style={styles.label}>Subtitle</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g., Join us for a day of teamwork"
                        placeholderTextColor="#999"
                        value={newImage.subtitle}
                        onChangeText={(t) => setNewImage({ ...newImage, subtitle: t })}
                    />

                    <View style={styles.row}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.label}>Event Date</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="2026-03-15"
                                placeholderTextColor="#999"
                                value={newImage.eventDate}
                                onChangeText={(t) => setNewImage({ ...newImage, eventDate: t })}
                            />
                        </View>
                        <View style={{ width: 15 }} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.label}>Location</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="Main Grounds"
                                placeholderTextColor="#999"
                                value={newImage.location}
                                onChangeText={(t) => setNewImage({ ...newImage, location: t })}
                            />
                        </View>
                    </View>

                    <Text style={styles.label}>Image Upload*</Text>
                    {newImage.imageUrl ? (
                        <View style={styles.imagePreviewContainer}>
                            <Image source={{ uri: newImage.imageUrl }} style={styles.imagePreview} />
                            <TouchableOpacity style={styles.removeImageBtn} onPress={() => setNewImage({ ...newImage, imageUrl: '' })}>
                                <Ionicons name="close" size={20} color="#fff" />
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <TouchableOpacity style={styles.uploadBox} onPress={pickImage} disabled={uploading}>
                            {uploading ? (
                                <ActivityIndicator color="#7B1113" />
                            ) : (
                                <>
                                    <Ionicons name="cloud-upload-outline" size={32} color="#7B1113" />
                                    <Text style={styles.uploadText}>Select Slide Image</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    )}

                    <Text style={styles.label}>Click Action</Text>
                    <View style={styles.linkTypeContainer}>
                        {['none', 'detail', 'external'].map((type) => (
                            <TouchableOpacity
                                key={type}
                                style={[styles.typeBtn, newImage.linkType === type && styles.typeBtnActive]}
                                onPress={() => setNewImage({ ...newImage, linkType: type })}
                            >
                                <Text style={[styles.typeBtnText, newImage.linkType === type && styles.typeBtnTextActive]}>
                                    {type === 'none' ? 'Static' : type === 'detail' ? 'Internal' : 'External'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    {newImage.linkType === 'external' && (
                        <>
                            <Text style={styles.label}>External URL</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="https://usj.ac.lk"
                                placeholderTextColor="#999"
                                value={newImage.targetUrl}
                                onChangeText={(t) => setNewImage({ ...newImage, targetUrl: t })}
                            />
                        </>
                    )}

                    <Text style={styles.label}>Description</Text>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Event details..."
                        placeholderTextColor="#999"
                        multiline
                        numberOfLines={4}
                        value={newImage.description}
                        onChangeText={(t) => setNewImage({ ...newImage, description: t })}
                    />

                    <TouchableOpacity
                        style={[styles.submitBtn, (!newImage.imageUrl || !newImage.title) && styles.submitBtnDisabled]}
                        onPress={handleAdd}
                        disabled={processing || !newImage.imageUrl || !newImage.title}
                    >
                        {processing ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Ionicons name={editingId ? "save-outline" : "add-circle-outline"} size={20} color="#fff" style={{ marginRight: 8 }} />
                                <Text style={styles.submitBtnText}>{editingId ? 'Update Slide' : 'Add New Slide'}</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                {/* LIST OF EXISTING SLIDES */}
                <View style={styles.listSection}>
                    <Text style={styles.sectionTitle}>Existing Slides</Text>
                    {loading ? (
                        <ActivityIndicator color="#7B1113" style={{ marginTop: 20 }} />
                    ) : images.length === 0 ? (
                        <View style={styles.emptyView}>
                            <Text style={styles.emptyText}>No slides found.</Text>
                        </View>
                    ) : (
                        images.map((img) => (
                            <View key={img.id}>
                                {renderSlideItem({ item: img })}
                            </View>
                        ))
                    )}
                </View>
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8F9FA',
    },
    header: {
        paddingTop: Platform.OS === 'ios' ? 50 : 40,
        paddingBottom: 20,
        paddingHorizontal: 20,
    },
    headerContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    headerTitle: {
        color: '#fff',
        fontSize: 20,
        fontWeight: 'bold',
    },
    backBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    scrollContent: {
        padding: 20,
        paddingBottom: 40,
    },
    formCard: {
        backgroundColor: '#fff',
        borderRadius: 20,
        padding: 20,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        marginBottom: 25,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#333',
        marginBottom: 15,
    },
    label: {
        fontSize: 13,
        color: '#666',
        fontWeight: '600',
        marginBottom: 8,
        marginTop: 15,
    },
    input: {
        backgroundColor: '#F3F5F7',
        borderRadius: 12,
        padding: 12,
        color: '#333',
        fontSize: 15,
        borderWidth: 1,
        borderColor: '#E1E4E8',
    },
    textArea: {
        height: 100,
        textAlignVertical: 'top',
    },
    row: {
        flexDirection: 'row',
    },
    uploadBox: {
        height: 140,
        borderWidth: 2,
        borderColor: '#7B1113',
        borderStyle: 'dashed',
        borderRadius: 12,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
    },
    uploadText: {
        color: '#7B1113',
        fontWeight: 'bold',
        marginTop: 8,
    },
    imagePreviewContainer: {
        height: 150,
        width: '100%',
        borderRadius: 12,
        overflow: 'hidden',
        position: 'relative',
    },
    imagePreview: {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
    },
    removeImageBtn: {
        position: 'absolute',
        top: 8,
        right: 8,
        backgroundColor: 'rgba(231, 76, 60, 0.9)',
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
    },
    linkTypeContainer: {
        flexDirection: 'row',
        gap: 8,
    },
    typeBtn: {
        flex: 1,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: '#F3F5F7',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E1E4E8',
    },
    typeBtnActive: {
        backgroundColor: '#7B1113',
        borderColor: '#7B1113',
    },
    typeBtnText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#666',
    },
    typeBtnTextActive: {
        color: '#fff',
    },
    submitBtn: {
        backgroundColor: '#7B1113',
        flexDirection: 'row',
        height: 52,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 25,
    },
    submitBtnDisabled: {
        backgroundColor: '#ccc',
    },
    submitBtnText: {
        color: '#fff',
        fontSize: 16,
        fontWeight: 'bold',
    },
    listSection: {
        marginTop: 5,
    },
    slideCard: {
        backgroundColor: '#fff',
        borderRadius: 16,
        padding: 12,
        flexDirection: 'row',
        marginBottom: 12,
        alignItems: 'center',
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 3,
    },
    slideThumb: {
        width: 100,
        height: 60,
        borderRadius: 8,
        backgroundColor: '#eee',
    },
    slideInfo: {
        flex: 1,
        marginLeft: 15,
    },
    slideTitleText: {
        fontSize: 15,
        fontWeight: 'bold',
        color: '#333',
    },
    slideSubtitleText: {
        fontSize: 12,
        color: '#888',
        marginTop: 2,
    },
    badgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
        gap: 10,
    },
    typeBadge: {
        backgroundColor: '#E3F2FD',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    typeBadgeText: {
        fontSize: 9,
        fontWeight: 'bold',
        color: '#1976D2',
    },
    orderText: {
        fontSize: 11,
        color: '#999',
        fontWeight: 'bold',
    },
    deleteBtn: {
        padding: 8,
    },
    emptyView: {
        padding: 40,
        alignItems: 'center',
    },
    emptyText: {
        color: '#999',
        fontSize: 14,
    },
    titleRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingRight: 10
    },
    statusBadge: {
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    statusBadgeText: {
        fontSize: 10,
        fontWeight: 'bold',
    },
    creatorText: {
        fontSize: 11,
        color: '#7B1113',
        fontWeight: '600',
        marginTop: 2,
    },
    adminActionRow: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 10,
    },
    miniBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
        gap: 4,
    },
    miniBtnText: {
        color: '#fff',
        fontSize: 11,
        fontWeight: 'bold',
    },
    actionColumn: {
        justifyContent: 'center',
        alignItems: 'center',
        gap: 15,
    },
    editBtn: {
        padding: 5,
    },
    formHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 15,
    },
    cancelLink: {
        color: '#7B1113',
        fontWeight: 'bold',
        fontSize: 14,
    }
});

export default ManageSliderScreen;
