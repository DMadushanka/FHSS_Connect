import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ImageBackground,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Image,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Modal,
  Dimensions
} from 'react-native';
import { hallService, miscService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Linking } from 'react-native';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import { uploadImageToCloudinary } from '../services/cloudinaryService';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const { width } = Dimensions.get('window');
const USJ_COORDS = { latitude: 6.8528, longitude: 79.9036 };

const THEME = {
  maroon: '#7B1113',
  maroonDeep: '#4A080A',
  gold: '#D4AF37',
  textMain: '#1E293B',
  textMuted: '#64748B',
  bgLight: '#F9FAFC'
};

const FEATURE_OPTIONS = [
  { key: 'fans', label: 'Fans', icon: 'sync-outline' },
  { key: 'ac', label: 'AC', icon: 'snow-outline' },
  { key: 'sound', label: 'Audio', icon: 'volume-high-outline' },
  { key: 'projector', label: 'Projector', icon: 'videocam-outline' },
  { key: 'wifi', label: 'Wi‑Fi', icon: 'wifi-outline' },
  { key: 'stage', label: 'Stage', icon: 'podium-outline' },
];

const HALL_TYPES = [
  { key: 'lecture', label: 'Lecture Hall', icon: 'school-outline' },
  { key: 'auditorium', label: 'Auditorium', icon: 'megaphone-outline' },
  { key: 'exam', label: 'Exam Hall', icon: 'create-outline' },
  { key: 'lab', label: 'Lab', icon: 'flask-outline' },
];

export default function AddHallScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const hallId = route?.params?.hallId || null;

  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('');
  const [address, setAddress] = useState('');
  const [charges, setCharges] = useState('');
  const [isCharged, setIsCharged] = useState(false);
  const [description, setDescription] = useState('');
  const [amenitiesText, setAmenitiesText] = useState('');
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState(null);
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [fetchingHall, setFetchingHall] = useState(false);

  const [images, setImages] = useState([]);
  const [features, setFeatures] = useState({});
  const [locationCoords, setLocationCoords] = useState(USJ_COORDS);
  const [isMapReady, setIsMapReady] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  const mapRef = useRef(null);
  const searchTimeout = useRef(null);

  useEffect(() => {
    const init = {};
    FEATURE_OPTIONS.forEach(f => init[f.key] = false);
    setFeatures(init);
    
    const checkRole = async () => {
      try {
        const user = authService.getCurrentUser();
        if (user) {
          const role = await authService.getUserRole(user.uid);
          setUserRole(role);
          loadDepartments(user, role);
        }
      } catch (e) {
        console.warn('Role check failed', e);
        loadDepartments();
      }
    };
    
    checkRole();
  }, []);

  // Fetch existing hall details if editing
  useEffect(() => {
    if (hallId) {
      const fetchHall = async () => {
        setFetchingHall(true);
        try {
          const hallData = await hallService.getHall(hallId);
          if (hallData) {
            setName(hallData.name || '');
            setCapacity(hallData.capacity ? String(hallData.capacity) : '');
            setAddress(hallData.address || hallData.location || '');
            setCharges(hallData.charges ? String(hallData.charges) : '');
            setIsCharged(hallData.isCharged || false);
            setDescription(hallData.description || '');
            
            const loadedFeatures = {};
            FEATURE_OPTIONS.forEach(f => {
              loadedFeatures[f.key] = (hallData.features || []).includes(f.key);
            });
            setFeatures(loadedFeatures);
            
            setAmenitiesText(hallData.amenities ? hallData.amenities.join(', ') : '');
            setSelectedTypes(hallData.types || []);
            
            if (hallData.departmentId) {
              setSelectedDept({ id: hallData.departmentId, name: hallData.departmentName || '' });
            }
            
            if (hallData.images) {
              setImages(hallData.images.map(url => ({ uri: url })));
            }
            
            let coords = USJ_COORDS;
            if (hallData.coords && hallData.coords.latitude != null && hallData.coords.longitude != null) {
              coords = {
                latitude: parseFloat(hallData.coords.latitude),
                longitude: parseFloat(hallData.coords.longitude)
              };
            } else if (hallData.latitude != null && hallData.longitude != null) {
              coords = {
                latitude: parseFloat(hallData.latitude),
                longitude: parseFloat(hallData.longitude)
              };
            }
            setLocationCoords(coords);
          }
        } catch (e) {
          console.error('Failed to load hall for editing', e);
          Alert.alert('Error', 'Failed to load venue details.');
        } finally {
          setFetchingHall(false);
        }
      };
      fetchHall();
    }
  }, [hallId]);

  const loadDepartments = async (user = null, role = null) => {
    try {
      const data = await miscService.getDepartments();
      setDepartments(data || []);

      if (user && role === 'Department_Admin') {
        const { authService: authS } = require('../services/authService');
        const profile = await authS.getUserProfile(user.uid);
        if (profile && profile.departmentId) {
          const myDept = data.find(d => d.id === profile.departmentId);
          if (myDept) {
            setSelectedDept(myDept);
          } else {
            setSelectedDept({ id: profile.departmentId, name: profile.department || profile.departmentName });
          }
        }
      }
    } catch (error) {
      console.warn('Error loading departments:', error);
    }
  };

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'Allow access to gallery to add images.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
        allowsMultipleSelection: true
      });

      if (!result.canceled) {
        const newImages = result.assets.map(asset => ({ uri: asset.uri }));
        setImages(prev => [...prev, ...newImages]);
      }
    } catch (err) {
      Alert.alert('Error', 'Could not pick image.');
    }
  };

  const removeImage = (idx) => {
    setImages(prev => prev.filter((_, i) => i !== idx));
  };

  const openGoogleMaps = async () => {
    try {
      const coords = locationCoords || USJ_COORDS;
      const url = `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`;
      const canOpen = await Linking.canOpenURL(url);

      if (canOpen) {
        await Linking.openURL(url);
        Alert.alert(
          'Find Your Location',
          'Use Google Maps to search and navigate to your desired location.\n\nWhen you\'re at the correct location, return to this app and tap "Use My Current Location" to capture the coordinates.',
          [{ text: 'Got it!' }]
        );
      } else {
        Alert.alert('Error', 'Cannot open Google Maps');
      }
    } catch (error) {
      console.error('Error opening Google Maps:', error);
      Alert.alert('Error', 'Failed to open Google Maps');
    }
  };

  const handleReverseGeocode = async (coords) => {
    setIsGeocoding(true);
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&addressdetails=1`,
        {
          headers: {
            'User-Agent': 'USJ-Hall-Booking-App/1.0'
          }
        }
      );

      if (response.ok) {
        const data = await response.json();
        if (data && data.address) {
          const addr = data.address;
          const parts = [
            addr.road || addr.street,
            addr.suburb || addr.neighbourhood,
            addr.city || addr.town || addr.village,
            addr.state
          ].filter(Boolean);

          setAddress(parts.join(', ') || data.display_name);
        }
      }
    } catch (e) {
      console.warn('Nominatim geocoding failed:', e);
    } finally {
      setIsGeocoding(false);
    }
  };

  const useCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'Location access is needed.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setLocationCoords(coords);
      handleReverseGeocode(coords);

      if (mapRef.current) {
        mapRef.current.animateToRegion({
          ...coords,
          latitudeDelta: 0.005,
          longitudeDelta: 0.005
        }, 1000);
      }
    } catch (err) {
      Alert.alert('Error', 'Could not fetch current location.');
    }
  };

  const handleMapPress = (e) => {
    const coords = e.nativeEvent.coordinate;
    setLocationCoords(coords);
    handleReverseGeocode(coords);
    setSearchResults([]);
  };

  const handleSearchLocation = async (query) => {
    setSearchQuery(query);

    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current);
    }

    if (!query || query.trim().length < 3) {
      setSearchResults([]);
      return;
    }

    searchTimeout.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?` +
          `format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=lk`,
          {
            headers: {
              'User-Agent': 'USJ-Hall-Booking-App/1.0'
            }
          }
        );

        if (response.ok) {
          const results = await response.json();
          setSearchResults(results);
        }
      } catch (e) {
        console.warn('Search failed:', e);
      } finally {
        setIsSearching(false);
      }
    }, 500);
  };

  const selectSearchResult = (result) => {
    const coords = { latitude: parseFloat(result.lat), longitude: parseFloat(result.lon) };
    setLocationCoords(coords);
    setAddress(result.display_name);
    setSearchQuery('');
    setSearchResults([]);

    if (mapRef.current) {
      mapRef.current.animateToRegion({
        ...coords,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01
      }, 1000);
    }
  };

  const toggleFeature = (key) => {
    setFeatures(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleType = (key) => {
    setSelectedTypes(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const handleCreate = async () => {
    if (!name.trim()) return Alert.alert('Required', 'Venue name is mandatory.');
    setLoading(true);
    try {
      let uploadedUrls = [];
      if (images.length > 0) {
        uploadedUrls = await Promise.all(images.map(async (img) => {
          if (img.uri.startsWith('http://') || img.uri.startsWith('https://')) {
            return img.uri;
          }
          return await uploadImageToCloudinary(img.uri);
        }));
      }

      const hallData = {
        name: name.trim(),
        capacity: capacity ? Number(capacity) : 0,
        charges: charges ? Number(charges) : 0,
        description: description.trim(),
        address: address.trim(),
        coords: locationCoords,
        location: address.trim(),
        latitude: locationCoords.latitude,
        longitude: locationCoords.longitude,
        images: uploadedUrls,
        isCharged: isCharged,
        features: Object.keys(features).filter(k => features[k]),
        types: selectedTypes,
        departmentId: selectedDept?.id || null,
        departmentName: selectedDept?.name || null,
        amenities: amenitiesText ? amenitiesText.split(',').map(s => s.trim()) : [],
        updatedAt: new Date(),
      };

      if (hallId) {
        await hallService.updateHall(hallId, hallData);
        Alert.alert('Success', 'Venue Configuration Updated Successfully!');
      } else {
        hallData.isActive = true;
        hallData.createdAt = new Date();
        await hallService.createHall(hallData);
        Alert.alert('Success', 'Space Added Successfully!');
      }
      navigation.goBack();
    } catch (err) {
      console.error(err);
      Alert.alert('Error', `Failed to ${hallId ? 'update' : 'create'} hall.`);
    } finally {
      setLoading(false);
    }
  };

  if (fetchingHall) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={THEME.maroon} />
        <Text style={{ marginTop: 10, color: THEME.textMuted }}>Loading Venue Details...</Text>
      </View>
    );
  }

  return (
    <View style={styles.mainContainer}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      <LinearGradient colors={[THEME.maroon, THEME.maroonDeep]} style={styles.fixedHeader}>
        <View style={styles.headerContent}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={20} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{hallId ? 'Edit Venue' : 'Add New Venue'}</Text>
          <View style={{ width: 36 }} />
        </View>
      </LinearGradient>

      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >

          {/* Photos Section */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>Venue Photos</Text>
              <TouchableOpacity onPress={pickImage} style={styles.addPhotoBtn}>
                <Ionicons name="camera-outline" size={16} color={THEME.maroon} />
                <Text style={styles.addPhotoText}>Add Photos</Text>
              </TouchableOpacity>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imageScroll}>
              {images.length === 0 ? (
                <TouchableOpacity onPress={pickImage} style={styles.emptyImagePlaceholder}>
                  <Ionicons name="image-outline" size={36} color="#94A3B8" />
                  <Text style={styles.placeholderText}>Tap to add photos</Text>
                </TouchableOpacity>
              ) : (
                images.map((img, idx) => (
                  <View key={idx} style={styles.imageWrap}>
                    <Image source={{ uri: img.uri }} style={styles.previewImage} />
                    <TouchableOpacity style={styles.removeBtn} onPress={() => removeImage(idx)}>
                      <Ionicons name="close-circle" size={22} color={THEME.maroon} />
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>
          </View>

          {/* Form Fields */}
          <View style={styles.card}>
            <Text style={[styles.sectionLabel, { marginBottom: 16 }]}>Venue Details</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Venue Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Auditorium Complex"
                placeholderTextColor="#94A3B8"
                value={name}
                onChangeText={setName}
              />
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.chargeToggleRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.fieldLabel, { marginBottom: 2, marginLeft: 0 }]}>Institutional Pricing</Text>
                  <Text style={styles.subLabel}>Apply standard official rates for this venue</Text>
                </View>
                <TouchableOpacity 
                  onPress={() => setIsCharged(!isCharged)}
                  style={[styles.toggleSwitch, isCharged && styles.toggleSwitchActive]}
                  activeOpacity={0.8}
                >
                  <View style={[styles.toggleHandle, isCharged && styles.toggleHandleActive]} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.fieldLabel}>Capacity</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Seats"
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  value={capacity}
                  onChangeText={setCapacity}
                />
              </View>
              {!isCharged && (
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>Fixed Charge (Rs.)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Price"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    value={charges}
                    onChangeText={setCharges}
                  />
                </View>
              )}
            </View>

            {isCharged && (
              <View style={styles.chargedNotice}>
                <Ionicons name="information-circle" size={18} color="#C0392B" />
                <Text style={styles.chargedNoticeText}>
                  Pricing will be automatically calculated based on global settings (Half Day/Full Day rates).
                </Text>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Write something about this venue..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Venue Types</Text>
              <View style={styles.typesRow}>
                {HALL_TYPES.map(type => {
                  const isSelected = selectedTypes.includes(type.key);
                  return (
                    <TouchableOpacity
                      key={type.key}
                      style={[styles.typeChip, isSelected && styles.typeChipActive]}
                      onPress={() => toggleType(type.key)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name={type.icon} size={14} color={isSelected ? '#FFF' : THEME.maroon} />
                      <Text style={[styles.typeChipText, isSelected && styles.whiteText]}>{type.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Allocated Department</Text>
              <TouchableOpacity
                style={[
                  styles.dropdownTrigger,
                  userRole === 'Department_Admin' && styles.disabledDropdown
                ]}
                onPress={() => {
                  if (userRole === 'Department_Admin') {
                    Alert.alert('Restricted', 'As a Department Admin, you can only add venues to your own department.');
                    return;
                  }
                  setShowDeptModal(true);
                }}
                activeOpacity={0.8}
              >
                <Text style={[
                  styles.dropdownText, 
                  !selectedDept && { color: '#94A3B8' },
                  userRole === 'Department_Admin' && { color: '#64748B' }
                ]}>
                  {selectedDept ? selectedDept.name : 'Select Department...'}
                </Text>
                <Ionicons name="chevron-down" size={18} color={THEME.maroon} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Features Grid */}
          <View style={styles.card}>
            <Text style={[styles.sectionLabel, { marginBottom: 12 }]}>Amenities</Text>
            <View style={styles.featuresGrid}>
              {FEATURE_OPTIONS.map(opt => (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.featureItem, features[opt.key] && styles.featureActive]}
                  onPress={() => toggleFeature(opt.key)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={opt.icon}
                    size={22}
                    color={features[opt.key] ? '#FFF' : THEME.maroon}
                  />
                  <Text style={[styles.featureText, features[opt.key] && styles.whiteText]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[styles.input, { marginTop: 16 }]}
              placeholder="Other amenities (comma separated)"
              placeholderTextColor="#94A3B8"
              value={amenitiesText}
              onChangeText={setAmenitiesText}
            />
          </View>

          {/* Map Location */}
          <View style={styles.card}>
            <Text style={[styles.sectionLabel, { marginBottom: 4 }]}>Location Settings</Text>
            <Text style={[styles.subLabel, { marginBottom: 16 }]}>Search, use GPS, or tap on the map</Text>

            {/* Search Input */}
            <View style={styles.searchContainer}>
              <Ionicons name="search-outline" size={18} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search for a place..."
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={handleSearchLocation}
              />
              {isSearching && <ActivityIndicator size="small" color={THEME.maroon} />}
            </View>

            {/* Search Results Dropdown */}
            {searchResults.length > 0 && (
              <View style={styles.searchResults}>
                {searchResults.map((result, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.searchResultItem}
                    onPress={() => selectSearchResult(result)}
                  >
                    <Ionicons name="location-outline" size={15} color={THEME.maroon} />
                    <Text style={styles.searchResultText} numberOfLines={2}>
                      {result.display_name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Open Google Maps Button */}
            <TouchableOpacity onPress={openGoogleMaps} style={styles.mapsReferenceButton} activeOpacity={0.8}>
              <Ionicons name="map-outline" size={18} color={THEME.maroon} />
              <Text style={styles.mapsReferenceText}>Open Google Maps Helper</Text>
            </TouchableOpacity>

            {/* Use Current Location Button */}
            <TouchableOpacity onPress={useCurrentLocation} style={styles.gpsButton} activeOpacity={0.8}>
              <Ionicons name="navigate-outline" size={18} color="#FFF" />
              <Text style={styles.gpsButtonText}>Capture Current GPS Location</Text>
            </TouchableOpacity>

            <Text style={styles.workflowHint}>
              💡 Tip: Open Google Maps to get your exact spot coordinates, then return and tap GPS to capture coordinates.
            </Text>

            <View style={styles.mapContainer}>
              <MapView
                ref={mapRef}
                key={`${locationCoords?.latitude}-${locationCoords?.longitude}`}
                style={styles.map}
                initialRegion={{
                  ...(locationCoords || USJ_COORDS),
                  latitudeDelta: 0.005,
                  longitudeDelta: 0.005,
                }}
                onPress={handleMapPress}
                onMapReady={() => setIsMapReady(true)}
              >
                <UrlTile
                  urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maximumZ={19}
                  shouldReplaceMapContent={true}
                />
                {locationCoords && (
                  <Marker
                    coordinate={locationCoords}
                    pinColor={THEME.maroon}
                  />
                )}
              </MapView>
              {isGeocoding && (
                <View style={styles.mapLoading}>
                  <ActivityIndicator color={THEME.maroon} />
                </View>
              )}
            </View>

            <View style={styles.addressBox}>
              <Ionicons name="map-outline" size={18} color={THEME.gold} />
              <TextInput
                style={styles.addressInput}
                placeholder="Pick on map or enter official address..."
                value={address}
                onChangeText={setAddress}
                multiline
                placeholderTextColor="#94A3B8"
              />
            </View>
          </View>

          {/* Submit Action */}
          <TouchableOpacity
            style={[styles.submitBtn, loading && styles.disabledBtn]}
            onPress={handleCreate}
            disabled={loading}
            activeOpacity={0.9}
          >
            {loading ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.submitText}>{hallId ? 'Save Changes' : 'Save Venue Configuration'}</Text>
            )}
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>

      {/* Department Picker Modal */}
      <Modal
        visible={showDeptModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowDeptModal(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBlur}
            activeOpacity={1}
            onPress={() => setShowDeptModal(false)}
          />
          <View style={styles.deptModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Department</Text>
              <TouchableOpacity onPress={() => setShowDeptModal(false)}>
                <Ionicons name="close" size={22} color={THEME.maroon} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={departments}
              keyExtractor={item => item.id}
              contentContainerStyle={{ paddingVertical: 12 }}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.deptItem, selectedDept?.id === item.id && styles.deptItemActive]}
                  onPress={() => {
                    setSelectedDept(item);
                    setShowDeptModal(false);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.deptItemText, selectedDept?.id === item.id && styles.whiteText]}>
                    {item.name}
                  </Text>
                  {selectedDept?.id === item.id && <Ionicons name="checkmark-circle" size={18} color="#FFF" />}
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  mainContainer: { flex: 1, backgroundColor: '#F9FAFC' },
  fixedHeader: {
    paddingTop: Platform.OS === 'ios' ? 60 : 45,
    paddingBottom: 20,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  headerContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold', letterSpacing: 0.5 },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', justifyContent: 'center', alignItems: 'center' },

  scrollContent: { padding: 16, paddingBottom: 50 },

  section: { marginBottom: 20 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionLabel: { fontSize: 12, color: '#7B1113', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 1, marginLeft: 4 },
  addPhotoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 20, backgroundColor: '#FDF2F2', borderWidth: 1, borderColor: '#FADBD8' },
  addPhotoText: { color: '#7B1113', fontWeight: 'bold', fontSize: 12 },

  imageScroll: { marginHorizontal: -5 },
  emptyImagePlaceholder: {
    width: width - 32,
    height: 140,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: { color: '#94A3B8', marginTop: 10, fontWeight: 'bold', fontSize: 13 },
  imageWrap: { position: 'relative', marginHorizontal: 5 },
  previewImage: { width: 120, height: 120, borderRadius: 12, backgroundColor: '#E2E8F0', borderWidth: 1, borderColor: '#EEF2F5' },
  removeBtn: { position: 'absolute', top: -8, right: -8, backgroundColor: '#FFF', borderRadius: 12, elevation: 2 },

  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#EEF2F5',
  },
  inputGroup: { marginBottom: 16 },
  fieldLabel: { fontSize: 11, color: '#7B1113', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6, marginLeft: 4 },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    padding: 12,
    fontSize: 14,
    color: '#1E293B',
    fontWeight: '600',
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  chargeToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#EEF2F5',
    marginBottom: 4,
  },
  subLabel: { fontSize: 11, color: '#64748B', marginTop: 2, fontWeight: '500' },
  toggleSwitch: {
    width: 48,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#E2E8F0',
    padding: 2,
    justifyContent: 'center',
  },
  toggleSwitchActive: {
    backgroundColor: '#7B1113',
  },
  toggleHandle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFF',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  toggleHandleActive: {
    transform: [{ translateX: 22 }],
  },
  chargedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFDF0',
    borderWidth: 1,
    borderColor: '#FCE4D6',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    gap: 8,
  },
  chargedNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#C0392B',
    fontWeight: '600',
    lineHeight: 16,
  },
  row: { flexDirection: 'row', gap: 12 },
  typesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
    borderWidth: 1.5,
    borderColor: '#E2E8F0'
  },
  typeChipActive: { backgroundColor: '#7B1113', borderColor: '#7B1113' },
  typeChipText: { fontSize: 12, fontWeight: 'bold', color: '#475569' },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    marginTop: 4,
  },
  disabledDropdown: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
    opacity: 0.8
  },
  dropdownText: { fontSize: 14, color: '#1E293B', fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalBlur: { ...StyleSheet.absoluteFillObject },
  deptModalContent: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '60%', padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 16, borderBottomWidth: 1.5, borderBottomColor: '#F2F4F7' },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#7B1113' },
  deptItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 12, marginBottom: 8, backgroundColor: '#F8F9FA' },
  deptItemActive: { backgroundColor: '#7B1113' },
  deptItemText: { fontSize: 14, fontWeight: 'bold', color: '#475569' },

  featuresGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  featureItem: {
    width: '31%',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  featureActive: { backgroundColor: '#7B1113', borderColor: '#7B1113' },
  featureText: { fontSize: 12, fontWeight: 'bold', color: '#475569', marginTop: 8 },
  whiteText: { color: '#FFF' },

  workflowHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    fontStyle: 'italic',
    marginVertical: 12,
    paddingHorizontal: 8,
    lineHeight: 18,
  },

  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '600',
  },
  searchResults: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#EEF2F5',
    marginBottom: 12,
    maxHeight: 200,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  searchResultText: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '600',
  },
  mapsReferenceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF',
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 10,
    gap: 8,
    borderWidth: 1.5,
    borderColor: '#7B1113',
  },
  mapsReferenceText: {
    color: '#7B1113',
    fontSize: 14,
    fontWeight: 'bold',
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2E7D32',
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 10,
    gap: 8,
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  gpsButtonText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },

  mapContainer: { height: 180, borderRadius: 16, overflow: 'hidden', backgroundColor: '#E2E8F0', marginBottom: 16, borderWidth: 1, borderColor: '#EEF2F5' },
  map: { flex: 1 },
  mapLoading: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.6)', justifyContent: 'center', alignItems: 'center' },

  addressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#D0D5DD',
  },
  addressInput: { flex: 1, marginLeft: 8, fontSize: 13, color: '#1E293B', fontWeight: '600', minHeight: 40, textAlignVertical: 'top' },

  submitBtn: {
    backgroundColor: '#7B1113',
    paddingVertical: 15,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    shadowColor: '#7B1113',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  disabledBtn: { opacity: 0.7 },
  submitText: { color: '#FFF', fontSize: 15, fontWeight: 'bold', letterSpacing: 0.5 },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F9FAFC'
  },
});
