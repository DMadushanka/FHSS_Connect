import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar as RNStatusBar,
  Linking
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { hallService } from '../services/firestoreService';
import { authService } from '../services/authService';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';


// BackButton internal component to ensure it matches the new style
const BackButton = ({ onPress }) => (
  <TouchableOpacity onPress={onPress} style={styles.backButton}>
    <Ionicons name="arrow-back" size={24} color="#D4AF37" />
  </TouchableOpacity>
);

const { width } = Dimensions.get('window');

const HallDetailsScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();

  const hallId = route?.params?.hallId || route?.params?.id || (route?.params?.hall && route.params.hall.id) || null;

  const [hall, setHall] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [userLocation, setUserLocation] = useState(null);
  const locationWatcherRef = useRef(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!hallId) {
      Alert.alert('Missing data', 'No hall selected.');
      navigation.goBack();
      return;
    }
    loadHallDetails();

    const unsubscribe = navigation.addListener('focus', () => {
      loadHallDetails();
    });

    return unsubscribe;
  }, [hallId, navigation]);

  useEffect(() => {
    const checkAdminStatus = async () => {
      try {
        const user = authService.getCurrentUser();
        if (user) {
          const adminStatus = await authService.isAdmin(user.uid);
          setIsAdmin(adminStatus);
        }
      } catch (error) {
        console.error('Error checking admin status in HallDetailsScreen:', error);
      }
    };
    checkAdminStatus();
  }, []);

  const loadHallDetails = async () => {
    try {
      setLoading(true);
      const hallData = await hallService.getHall(hallId);
      setHall(hallData);
    } catch (error) {
      console.error('Error loading hall details:', error);
      Alert.alert('Error', 'Failed to load hall details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        const watcher = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 2 },
          (loc) => {
            if (mounted) setUserLocation(loc.coords);
          }
        );
        locationWatcherRef.current = watcher;
      } catch (err) {
        // console.warn('Location watcher error', err);
      }
    })();
    return () => { mounted = false; locationWatcherRef.current?.remove(); };
  }, []);

  const handleBookHall = () => {
    navigation.navigate('MyBookings', { hallId: hall.id });
  };

  const renderImageCarousel = () => {
    if (!hall.images || hall.images.length === 0) {
      return (
        <View style={styles.placeholderContainer}>
          <Ionicons name="image-outline" size={64} color="#ccc" />
          <Text style={styles.placeholderText}>No Image Available</Text>
        </View>
      );
    }

    return (
      <View style={styles.carouselWrapper}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            const index = Math.round(event.nativeEvent.contentOffset.x / width);
            setCurrentImageIndex(index);
          }}
        >
          {hall.images.map((img, index) => (
            <View key={index} style={styles.carouselItem}>
              <Image source={{ uri: img }} style={styles.carouselImage} resizeMode="cover" />
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.4)', 'rgba(0,0,0,0.7)']}
                style={styles.carouselOverlay}
              />
            </View>
          ))}
        </ScrollView>
        {hall.images.length > 1 ? (
          <View style={styles.indicatorWrapper}>
            {hall.images.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  i === currentImageIndex ? styles.activeDot : styles.inactiveDot
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  const renderFeatures = () => {
    let available = [];
    if (Array.isArray(hall.features)) available = hall.features;
    else if (hall.features && typeof hall.features === 'object') available = Object.keys(hall.features).filter(k => hall.features[k]);

    const featureDefs = [
      { key: 'ac', label: 'Air Conditioning', icon: 'snow-outline' },
      { key: 'fans', label: 'Fans', icon: 'sync-outline' }, // closest to fan
      { key: 'sound', label: 'Sound System', icon: 'volume-high-outline' },
      { key: 'projector', label: 'Projector', icon: 'videocam-outline' },
      { key: 'wifi', label: 'Wi-Fi', icon: 'wifi-outline' },
      { key: 'stage', label: 'Stage', icon: 'home-outline' }, // generic stage
    ];

    const seatItem = hall.capacity ? [{ key: 'seats', label: `Capacity: ${hall.capacity}`, icon: 'people-outline', highlight: true }] : [];
    const activeFeatures = featureDefs.filter(f => available.includes(f.key));
    const allItems = seatItem.concat(activeFeatures);

    if (allItems.length === 0) return null;

    return (
      <View style={styles.glassSection}>
        <View style={styles.sectionHeader}>
          <Ionicons name="apps-outline" size={20} color="#7B1113" />
          <Text style={styles.sectionTitle}>Amenities & Features</Text>
        </View>
        <View style={styles.featuresGrid}>
          {allItems.map(f => (
            <View key={f.key} style={[styles.featureBadge, f.highlight && styles.highlightBadge]}>
              <Ionicons name={f.icon} size={16} color={f.highlight ? '#7B1113' : '#666'} />
              <Text style={[styles.featureText, f.highlight && styles.highlightText]}>{f.label}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderLocation = () => {
    // Handle both mobile format (coords object) and web format (flat lat/lng)
    let coords = null;

    if (hall.coords && hall.coords.latitude != null && hall.coords.longitude != null) {
      // Mobile format
      coords = {
        latitude: parseFloat(hall.coords.latitude),
        longitude: parseFloat(hall.coords.longitude)
      };
    } else if (hall.latitude != null && hall.longitude != null) {
      // Web format - convert to coords object
      coords = {
        latitude: parseFloat(hall.latitude),
        longitude: parseFloat(hall.longitude)
      };
    }

    const address = hall.address || hall.location || null;

    if (!coords && !address) return null;

    return (
      <View style={styles.glassSection}>
        <View style={styles.sectionHeader}>
          <Ionicons name="map-outline" size={20} color="#7B1113" />
          <Text style={styles.sectionTitle}>Hall Location</Text>
        </View>
        <View style={styles.locationCard}>
          {coords && !isNaN(coords.latitude) && !isNaN(coords.longitude) ? (
            <View style={styles.mapWrapper}>
              <Image
                source={{
                  uri: `https://static-maps.yandex.ru/1.x/?ll=${coords.longitude},${coords.latitude}&z=16&l=map&size=450,180&pt=${coords.longitude},${coords.latitude},pm2rdm&lang=en_US`
                }}
                style={styles.map}
                resizeMode="cover"
              />
              <TouchableOpacity
                style={styles.openMapBtn}
                onPress={() => {
                  const url = Platform.select({
                    ios: `maps:0,0?q=${hall.name}@${coords.latitude},${coords.longitude}`,
                    android: `geo:0,0?q=${coords.latitude},${coords.longitude}(${hall.name})`
                  });
                  Linking.openURL(url);
                }}
                activeOpacity={0.7}
              >
                <Ionicons name="navigate-outline" size={14} color="#7B1113" />
                <Text style={styles.openMapText}>Directions</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={styles.addressRow}>
            <View style={styles.addressIconBox}>
              <Ionicons name="location" size={16} color="#FFF" />
            </View>
            <Text style={styles.addressText}>{address || 'No address provided'}</Text>
          </View>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#7B1113" />
        <Text style={{ marginTop: 10, color: '#555' }}>Loading Hall Details...</Text>
      </View>
    );
  }

  if (!hall) return null;

  return (
    <View style={styles.container}>
      <StatusBar style="light" translucent />

      {/* Floating Header */}
      <View style={styles.floatingHeader}>
        <TouchableOpacity
          style={styles.glassBackButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      {/* Floating Edit Header for Admins */}
      {isAdmin && (
        <View style={styles.floatingEditHeader}>
          <TouchableOpacity
            style={styles.glassEditButton}
            onPress={() => navigation.navigate('AddHall', { hallId: hall.id })}
            activeOpacity={0.8}
          >
            <Ionicons name="pencil" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {renderImageCarousel()}

        <View style={styles.mainContent}>
          <View style={styles.titleRow}>
            <Text style={styles.hallTitle}>{hall.name}</Text>
            {Boolean(hall.charges && hall.charges !== '0' && hall.charges !== 0) && (
              <View style={styles.priceTag}>
                <Text style={styles.priceSymbol}>Rs.</Text>
                <Text style={styles.priceValue}>{hall.charges}</Text>
              </View>
            )}
          </View>

          {renderFeatures()}

          {hall.description ? (
            <View style={styles.glassSection}>
              <View style={styles.sectionHeader}>
                <Ionicons name="information-circle-outline" size={20} color="#7B1113" />
                <Text style={styles.sectionTitle}>About Venue</Text>
              </View>
              <Text style={styles.descriptionText}>{hall.description}</Text>
            </View>
          ) : null}

          {renderLocation()}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Floating Book Button */}
      <View style={styles.bottomBar}>
        {hall.charges && hall.charges !== '0' && hall.charges !== 0 ? (
          <View style={styles.priceInfo}>
            <Text style={styles.priceLabel}>Total Price</Text>
            <Text style={styles.bottomPrice}>Rs. {hall.charges}</Text>
          </View>
        ) : (
          <View style={styles.priceInfo}>
            <Text style={styles.priceLabel}>Booking</Text>
            <Text style={styles.bottomPrice}>Free of Charge</Text>
          </View>
        )}
        <TouchableOpacity style={styles.bookBtn} onPress={handleBookHall} activeOpacity={0.8}>
          <Text style={styles.bookBtnText}>Book Now</Text>
          <Ionicons name="arrow-forward" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  floatingHeader: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : RNStatusBar.currentHeight + 10,
    left: 20,
    zIndex: 100,
  },
  floatingEditHeader: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : RNStatusBar.currentHeight + 10,
    right: 20,
    zIndex: 100,
  },
  glassBackButton: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  glassEditButton: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F7FA'
  },
  scrollContent: {
    paddingTop: 0,
  },

  // Carousel
  carouselWrapper: {
    height: 320,
    width: width,
    position: 'relative',
    backgroundColor: '#F5F5F5',
    overflow: 'hidden',
  },
  carouselItem: {
    width: width,
    height: 320,
  },
  carouselImage: {
    width: width,
    height: 320,
  },
  carouselOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 120,
  },
  indicatorWrapper: {
    position: 'absolute',
    bottom: 30,
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 8,
  },
  dot: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
  activeDot: {
    width: 20,
    backgroundColor: '#D4AF37', // Gold
  },
  inactiveDot: {
    width: 6,
    opacity: 0.5,
  },
  // Placeholder
  placeholderContainer: {
    height: 320,
    width: width,
    backgroundColor: '#F0F0F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    marginTop: 10,
    color: '#999',
    fontWeight: '700',
  },

  // Main Content
  mainContent: {
    marginTop: -40,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    backgroundColor: '#F5F7FA',
    padding: 24,
    paddingTop: 30,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },
  hallTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: '#1A1A1A',
    flex: 1,
    marginRight: 10,
    letterSpacing: -0.5,
  },
  priceTag: {
    backgroundColor: 'rgba(212,175,55,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    alignItems: 'center',
  },
  priceSymbol: {
    fontSize: 12,
    color: '#B8860B',
    fontWeight: '800',
    marginBottom: -2,
  },
  priceValue: {
    fontSize: 22,
    color: '#B8860B',
    fontWeight: '900',
  },

  // Glass Sections
  glassSection: {
    marginBottom: 20,
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.03)',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#333',
    letterSpacing: 0.2,
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 25,
    color: '#555',
    fontWeight: '500',
  },

  // Features
  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  featureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#F0F0F0',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  highlightBadge: {
    backgroundColor: 'rgba(123, 17, 19, 0.03)',
    borderColor: 'rgba(123, 17, 19, 0.1)',
  },
  featureText: {
    fontSize: 13,
    color: '#444',
    fontWeight: '700',
  },
  highlightText: {
    color: '#7B1113',
  },

  // Location
  locationCard: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  mapWrapper: {
    height: 180,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 16,
    backgroundColor: '#eee',
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  openMapBtn: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: '#fff',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    elevation: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  openMapText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7B1113',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8F9FA',
    padding: 12,
    borderRadius: 16,
  },
  addressIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#7B1113',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addressText: {
    flex: 1,
    fontSize: 14,
    color: '#555',
    lineHeight: 20,
    fontWeight: '600',
  },

  // Bottom Bar
  bottomBar: {
    position: 'absolute',
    bottom: 30,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 25,
    paddingHorizontal: 20,
    paddingVertical: 12,
    elevation: 20,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  priceInfo: {
    flex: 1,
  },
  priceLabel: {
    fontSize: 11,
    color: '#999',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  bottomPrice: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1A1A1A',
  },
  bookBtn: {
    backgroundColor: '#7B1113',
    paddingVertical: 15,
    paddingHorizontal: 24,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 10,
    shadowColor: '#7B1113',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  bookBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
  }
});

export default HallDetailsScreen;
