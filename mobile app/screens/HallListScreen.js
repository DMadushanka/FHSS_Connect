import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  TextInput,
  Platform,
  StatusBar as RNStatusBar,
  Modal,
  ScrollView
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { hallService, miscService } from '../services/firestoreService';
import { authService } from '../services/authService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { THEME } from '../constants/Theme';


const { width, height } = Dimensions.get('window');
const CARD_MARGIN = 10;
const CARD_WIDTH = (width - (CARD_MARGIN * 4)) / 3;

const FEATURE_OPTIONS = [
  { key: 'ac', label: 'A/C', icon: 'snow-outline' },
  { key: 'sound', label: 'Sound System', icon: 'volume-high-outline' },
  { key: 'projector', label: 'Projector', icon: 'videocam-outline' },
  { key: 'wifi', label: 'Wi-Fi', icon: 'wifi-outline' },
  { key: 'stage', label: 'Stage', icon: 'podium-outline' },
];

const HALL_TYPES = [
  { key: 'lecture', label: 'Lecture Hall', icon: 'school-outline' },
  { key: 'auditorium', label: 'Auditorium', icon: 'megaphone-outline' },
  { key: 'exam', label: 'Exam Hall', icon: 'create-outline' },
  { key: 'lab', label: 'Lab', icon: 'flask-outline' },
];

export default function HallListScreen() {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [halls, setHalls] = useState([]);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');

  // Filter state
  const [filteredHalls, setFilteredHalls] = useState([]);
  const [showFilters, setShowFilters] = useState(false);
  const [minCapacity, setMinCapacity] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selectedDeptId, setSelectedDeptId] = useState('all');

  // ML Recommendation state


  useEffect(() => {
    loadHalls();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [searchQuery, minCapacity, selectedFeatures, selectedTypes, selectedDeptId, halls]);

  const loadHalls = async () => {
    try {
      setLoading(true);

      const currentUser = authService.getCurrentUser();
      let role = 'student';
      let profile = null;
      if (currentUser) {
        role = await authService.getUserRole(currentUser.uid);
        profile = await authService.getUserProfile(currentUser.uid);
      }

      const [list, depts] = await Promise.all([
        hallService.getAllHalls(),
        miscService.getDepartments()
      ]);
      setDepartments(depts || []);
      let data = Array.isArray(list) ? list : [];

      if (role === 'Department_Admin' && profile && profile.departmentId) {
        data = data.filter(h => h.departmentId === profile.departmentId);
      }

      setHalls(data);
      setFilteredHalls(data);


    } catch (e) {
      console.warn('Failed to load halls', e);
      setHalls([]);
    } finally {
      setLoading(false);
    }
  };

  const applyFilters = () => {
    let result = halls;

    // 1. Search Query
    if (searchQuery.trim() !== '') {
      const lower = searchQuery.toLowerCase();
      result = result.filter(h =>
        (h.name && h.name.toLowerCase().includes(lower)) ||
        (h.location && h.location.toLowerCase().includes(lower))
      );
    }

    // 2. Capacity
    if (minCapacity.trim() !== '') {
      const min = parseInt(minCapacity, 10);
      if (!isNaN(min)) {
        result = result.filter(h => {
          const cap = parseInt(h.capacity, 10);
          return !isNaN(cap) && cap >= min;
        });
      }
    }

    // 3. Features
    if (selectedFeatures.length > 0) {
      result = result.filter(h => {
        const f = h.features || {};
        return selectedFeatures.every(featKey => {
          if (Array.isArray(f)) return f.includes(featKey);
          return !!f[featKey];
        });
      });
    }

    // 4. Hall Types
    if (selectedTypes.length > 0) {
      result = result.filter(h => {
        const types = h.types || [];
        return selectedTypes.some(typeKey => types.includes(typeKey));
      });
    }

    // 5. Department Filter (only if lecture is selected and filter is not 'all')
    if (selectedTypes.includes('lecture') && selectedDeptId !== 'all') {
      result = result.filter(h => h.departmentId === selectedDeptId);
    }

    setFilteredHalls(result);


  };

  const toggleFeature = (key) => {
    if (selectedFeatures.includes(key)) {
      setSelectedFeatures(selectedFeatures.filter(k => k !== key));
    } else {
      setSelectedFeatures([...selectedFeatures, key]);
    }
  };

  const toggleType = (key) => {
    if (selectedTypes.includes(key)) {
      setSelectedTypes(selectedTypes.filter(k => k !== key));
    } else {
      setSelectedTypes([...selectedTypes, key]);
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setMinCapacity('');
    setSelectedFeatures([]);
    setSelectedTypes([]);
    setSelectedDeptId('all');
    setShowFilters(false);
  };

  const renderItem = ({ item }) => {
    const img = item.images && item.images.length > 0 ? { uri: item.images[0] } : null;

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate('HallDetails', { hallId: item.id })}
        activeOpacity={0.9}
      >

        <View style={styles.imageContainer}>
          {img ? (
            <Image source={img} style={styles.image} resizeMode="cover" />
          ) : (
            <View style={[styles.image, styles.imagePlaceholder]}>
              <Ionicons name="school-outline" size={32} color="#ccc" />
            </View>
          )}
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.6)']}
            style={styles.imageOverlay}
          />
          <View style={styles.capacityOverlay}>
            <Ionicons name="people" size={10} color="#FFF" />
            <Text style={styles.capacityOverlayText}>{item.capacity || 'N/A'}</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.name || 'Unnamed Hall'}</Text>

          <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={12} color="#666" />
            <Text style={styles.locationText} numberOfLines={1}>
              {item.location || 'USJ'}
            </Text>
          </View>

          <View style={styles.viewBadge}>
            <Text style={styles.viewBadgeText}>VIEW VENUE</Text>
            <Ionicons name="chevron-forward" size={10} color={THEME.maroon} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" translucent={true} />

      {/* Search Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#5A0B0D']}
          style={styles.headerGradient}
        >
          <View style={styles.headerTopRow}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Find Your Venue</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Floating Search Bar */}
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color="#999" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search halls, auditoriums..."
              placeholderTextColor="#999"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={{ marginRight: 8 }}>
                <Ionicons name="close-circle" size={18} color="#999" />
              </TouchableOpacity>
            )}
            <View style={styles.vertDivider} />
            <TouchableOpacity onPress={() => setShowFilters(true)} style={styles.filterBtn}>
              <Ionicons name="options" size={20} color={selectedFeatures.length || minCapacity ? '#7B1113' : '#666'} />
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </View>

      {/* AI Recommendation Banner */}


      {/* Content */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#7B1113" />
          <Text style={{ marginTop: 10, color: '#666' }}>Loading Venues...</Text>
        </View>
      ) : (
        <FlatList
          key="halls-grid-3"
          data={filteredHalls}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          numColumns={3}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="search-outline" size={48} color="#ccc" />
              <Text style={styles.emptyText}>No halls found matching your filters.</Text>
              {(minCapacity !== '' || selectedFeatures.length > 0) && (
                <TouchableOpacity onPress={clearFilters} style={styles.clearFiltersBtn}>
                  <Text style={styles.clearFiltersText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </View>
          }
          refreshing={loading}
          onRefresh={loadHalls}
        />
      )}

      {/* Filter Modal */}
      <Modal
        visible={showFilters}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowFilters(false)}
        statusBarTranslucent
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowFilters(false)}
          />
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <LinearGradient
              colors={[THEME.maroon, THEME.maroonDeep]}
              style={styles.premiumModalHeader}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              <View>
                <Text style={styles.premiumModalTitle}>Filter Venues</Text>
                <Text style={styles.premiumModalSub}>Refine your search results</Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseCircle}
                onPress={() => setShowFilters(false)}
              >
                <Ionicons name="close" size={24} color="#FFF" />
              </TouchableOpacity>
            </LinearGradient>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Hall Types Section */}
              <View style={styles.filterGroup}>
                <View style={styles.filterGroupHeader}>
                  <Ionicons name="business-outline" size={22} color={THEME.maroon} />
                  <Text style={styles.filterGroupTitle}>Hall Category</Text>
                </View>
                <View style={styles.featuresFlex}>
                  {HALL_TYPES.map((type) => {
                    const isSelected = selectedTypes.includes(type.key);
                    return (
                      <TouchableOpacity
                        key={type.key}
                        style={[styles.premiumChip, isSelected && styles.premiumChipActive]}
                        onPress={() => toggleType(type.key)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={type.icon}
                          size={18}
                          color={isSelected ? THEME.gold : '#666'}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={[styles.premiumChipText, isSelected && styles.premiumChipTextActive]}>
                          {type.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Conditional Department Section */}
              {selectedTypes.includes('lecture') && (
                <View style={styles.filterGroup}>
                  <View style={styles.filterGroupHeader}>
                    <Ionicons name="school-outline" size={22} color={THEME.maroon} />
                    <Text style={styles.filterGroupTitle}>Teaching Department</Text>
                  </View>
                  <View style={styles.pickerContainer}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <TouchableOpacity
                        style={[styles.premiumChip, selectedDeptId === 'all' && styles.premiumChipActive]}
                        onPress={() => setSelectedDeptId('all')}
                      >
                        <Text style={[styles.premiumChipText, selectedDeptId === 'all' && styles.premiumChipTextActive]}>All Depts</Text>
                      </TouchableOpacity>
                      {departments.map(dept => (
                        <TouchableOpacity
                          key={dept.id}
                          style={[styles.premiumChip, selectedDeptId === dept.id && styles.premiumChipActive, { marginLeft: 10 }]}
                          onPress={() => setSelectedDeptId(dept.id)}
                        >
                          <Text style={[styles.premiumChipText, selectedDeptId === dept.id && styles.premiumChipTextActive]}>{dept.name}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                </View>
              )}

              {/* Capacity Section */}
              <View style={styles.filterGroup}>
                <View style={styles.filterGroupHeader}>
                  <Ionicons name="people-circle-outline" size={22} color={THEME.maroon} />
                  <Text style={styles.filterGroupTitle}>Attendance Capacity</Text>
                </View>
                <View style={styles.capacityInputBox}>
                  <Text style={styles.capacityInputPrefix}>At least</Text>
                  <TextInput
                    style={styles.capacityInputMain}
                    placeholder="250"
                    placeholderTextColor="#AAA"
                    keyboardType="numeric"
                    value={minCapacity}
                    onChangeText={setMinCapacity}
                  />
                  <Text style={styles.capacityInputSuffix}>Seats</Text>
                </View>
              </View>

              {/* Features Section */}
              <View style={styles.filterGroup}>
                <View style={styles.filterGroupHeader}>
                  <Ionicons name="options-outline" size={22} color={THEME.maroon} />
                  <Text style={styles.filterGroupTitle}>Required Amenities</Text>
                </View>
                <View style={styles.featuresFlex}>
                  {FEATURE_OPTIONS.map((feat) => {
                    const isSelected = selectedFeatures.includes(feat.key);
                    return (
                      <TouchableOpacity
                        key={feat.key}
                        style={[styles.premiumChip, isSelected && styles.premiumChipActive]}
                        onPress={() => toggleFeature(feat.key)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={feat.icon}
                          size={18}
                          color={isSelected ? THEME.gold : '#666'}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={[styles.premiumChipText, isSelected && styles.premiumChipTextActive]}>
                          {feat.label}
                        </Text>
                        {isSelected && (
                          <Ionicons name="checkmark-circle" size={14} color={THEME.gold} style={{ marginLeft: 6 }} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={{ height: 30 }} />
            </ScrollView>

            {/* Modal Footer */}
            <View style={styles.premiumModalFooter}>
              <TouchableOpacity style={styles.resetOutlinedBtn} onPress={clearFilters}>
                <Ionicons name="refresh-outline" size={18} color="#666" style={{ marginRight: 6 }} />
                <Text style={styles.resetOutlinedBtnText}>Reset</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.applySolidBtn}
                onPress={() => setShowFilters(false)}
                activeOpacity={0.9}
              >
                <LinearGradient
                  colors={[THEME.maroon, THEME.maroonDeep]}
                  style={styles.applySolidBtnGrad}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={styles.applySolidBtnText}>Show Venues</Text>
                  <View style={styles.countBubble}>
                    <Text style={styles.countBubbleText}>{filteredHalls.length}</Text>
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FB'
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },

  // Header
  headerContainer: {
    height: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 120 : 150,
    zIndex: 10,
  },
  headerGradient: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: RNStatusBar.currentHeight ? RNStatusBar.currentHeight + 15 : 45,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1.2,
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  backButton: {
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 15,
    paddingHorizontal: 16,
    height: 52,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#1A1A1A',
    fontWeight: '600',
    height: '100%',
  },
  vertDivider: {
    width: 1.2,
    height: 24,
    backgroundColor: '#EEE',
    marginHorizontal: 12,
  },
  filterBtn: {
    padding: 6,
  },

  // List
  listContent: {
    paddingHorizontal: CARD_MARGIN,
    paddingTop: 15,
    paddingBottom: 120
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: CARD_MARGIN,
  },

  // Card
  card: {
    width: CARD_WIDTH,
    backgroundColor: '#fff',
    borderRadius: 15,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  imageContainer: {
    height: 95,
    width: '100%',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%'
  },
  imagePlaceholder: {
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center'
  },
  imageOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  capacityOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  capacityOverlayText: {
    color: '#FFF',
    fontSize: 8,
    fontWeight: '800',
  },

  cardBody: {
    padding: 8,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1A1A1A',
    marginBottom: 2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 3,
  },
  locationText: {
    fontSize: 9,
    color: '#777',
    fontWeight: '500',
    flex: 1,
  },
  viewBadge: {
    backgroundColor: 'rgba(123, 17, 19, 0.08)',
    paddingVertical: 5,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  viewBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: THEME.maroon,
    letterSpacing: 0.3,
  },

  // Filter Modal
  // Filter Modal (Professional Redesign)
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 35,
    borderTopRightRadius: 35,
    height: '75%',
    overflow: 'hidden',
  },
  premiumModalHeader: {
    paddingHorizontal: 25,
    paddingVertical: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  premiumModalTitle: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  premiumModalSub: {
    color: THEME.gold,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
    opacity: 0.9,
  },
  modalCloseCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: {
    flex: 1,
    paddingHorizontal: 25,
    paddingTop: 25,
  },
  filterGroup: {
    marginBottom: 30,
  },
  filterGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 15,
    gap: 8,
  },
  filterGroupTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1A1A1A',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  capacityInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    borderRadius: 18,
    paddingHorizontal: 20,
    height: 60,
    borderWidth: 1.5,
    borderColor: '#F0F0F0',
  },
  capacityInputPrefix: {
    fontSize: 15,
    color: '#888',
    fontWeight: '600',
    marginRight: 15,
  },
  capacityInputMain: {
    flex: 1,
    fontSize: 20,
    color: THEME.maroon,
    fontWeight: '900',
  },
  capacityInputSuffix: {
    fontSize: 15,
    color: '#888',
    fontWeight: '600',
    marginLeft: 10,
  },
  featuresFlex: {
    flexDirection: 'column',
    gap: 12,
  },
  premiumChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 15,
    paddingHorizontal: 15,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: '#F0F0F0',
  },
  premiumChipActive: {
    backgroundColor: THEME.maroon,
    borderColor: THEME.maroon,
    elevation: 4,
    shadowColor: THEME.maroon,
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 4 },
  },
  premiumChipText: {
    fontSize: 14,
    color: '#555',
    fontWeight: '700',
    flex: 1,
  },
  premiumChipTextActive: {
    color: '#FFF',
  },
  premiumModalFooter: {
    padding: 25,
    flexDirection: 'row',
    gap: 15,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  resetOutlinedBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#DDD',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9F9F9',
  },
  resetOutlinedBtnText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '800',
  },
  applySolidBtn: {
    flex: 2,
    height: 56,
    borderRadius: 18,
    overflow: 'hidden',
  },
  applySolidBtnGrad: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 15,
  },
  applySolidBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '900',
    marginRight: 10,
  },
  countBubble: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    minWidth: 28,
    alignItems: 'center',
  },
  countBubbleText: {
    color: THEME.gold,
    fontSize: 12,
    fontWeight: '900',
  },
  // Empty State
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyText: {
    marginTop: 15,
    color: '#999',
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: 40,
    lineHeight: 22,
  },
  clearFiltersBtn: {
    marginTop: 20,
    backgroundColor: THEME.maroon,
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 5,
  },
  clearFiltersText: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 14,
  },
  pickerContainer: {
    marginTop: 5,
  },

});
