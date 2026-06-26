import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  StatusBar,
  SafeAreaView,
  TextInput,
  RefreshControl,
  Dimensions,
  Animated,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { chatService } from '../services/firestoreService';
import { THEME } from '../constants/Theme';

const { width } = Dimensions.get('window');

const CollaborateScreen = () => {
  const navigation = useNavigation();
  const [groups, setGroups] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadMap, setUnreadMap] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // all, faculty, department, course
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('all'); // department filters for courses

  // Pulse/Shimmer animation for the skeleton loader
  const [shimmerAnim] = useState(new Animated.Value(0.3));

  useEffect(() => {
    let unsubscribeUnread = () => {};
    let isMounted = true;
    
    const init = async () => {
      try {
        const user = authService.getCurrentUser();
        if (user) {
          // Serves instantly from memory cache if active
          const profileData = await authService.getUserProfile(user.uid);
          if (isMounted) setProfile(profileData);
          
          const userGroups = await chatService.getGroupsForUser(profileData);
          if (isMounted) {
            setGroups(userGroups);
          }
          
          unsubscribeUnread = chatService.subscribeToGroupsUnread(user.uid, userGroups, (counts) => {
            if (isMounted) setUnreadMap(counts);
          });
        }
      } catch (error) {
        console.error('Error fetching chat groups:', error);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    init();
    return () => {
      isMounted = false;
      unsubscribeUnread();
    };
  }, []);

  // Control skeleton loader shimmering loop
  useEffect(() => {
    if (loading) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(shimmerAnim, {
            toValue: 1.0,
            duration: 850,
            useNativeDriver: true
          }),
          Animated.timing(shimmerAnim, {
            toValue: 0.3,
            duration: 850,
            useNativeDriver: true
          })
        ])
      ).start();
    } else {
      shimmerAnim.stopAnimation();
    }
  }, [loading]);

  // Reset sub-department filter when shifting primary filter tabs
  useEffect(() => {
    setSelectedDeptFilter('all');
  }, [activeFilter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const user = authService.getCurrentUser();
      if (user) {
        const profileData = await authService.getUserProfile(user.uid, true); // Force cache bypass to refresh
        setProfile(profileData);
        const userGroups = await chatService.getGroupsForUser(profileData);
        setGroups(userGroups);
      }
    } catch (error) {
      console.warn('Error refreshing collaborate screen:', error);
    } finally {
      setRefreshing(false);
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case 'faculty': return 'school';
      case 'department': return 'business';
      case 'course': return 'book';
      default: return 'chatbubbles';
    }
  };

  const getColor = (type) => {
    switch (type) {
      case 'faculty': return '#7B1113';
      case 'department': return '#2980B9';
      case 'course': return '#27AE60';
      default: return '#8E44AD';
    }
  };

  const getLightColor = (type) => {
    switch (type) {
      case 'faculty': return 'rgba(123, 17, 19, 0.08)';
      case 'department': return 'rgba(41, 128, 185, 0.08)';
      case 'course': return 'rgba(39, 174, 96, 0.08)';
      default: return 'rgba(142, 68, 173, 0.08)';
    }
  };

  const getLabelColor = (type) => {
    switch (type) {
      case 'faculty': return '#7B1113';
      case 'department': return '#1F618D';
      case 'course': return '#1E8449';
      default: return '#7D3C98';
    }
  };

  // Dynamically extract unique departments from enrolled course groups to enable sub-filtering
  const uniqueDepts = useMemo(() => {
    const depts = [];
    const seen = new Set();
    groups.forEach(g => {
      if (g.type === 'course' && g.departmentId && g.departmentName) {
        if (!seen.has(g.departmentId)) {
          seen.add(g.departmentId);
          depts.push({ id: g.departmentId, name: g.departmentName });
        }
      }
    });
    return depts;
  }, [groups]);

  // Combined Search and Multi-level Filter computation
  const filteredGroups = useMemo(() => {
    return groups.filter(group => {
      // 1. Search Query check
      const queryStr = searchQuery.toLowerCase();
      const matchesSearch = (group.name || '').toLowerCase().includes(queryStr) ||
                            (group.description || '').toLowerCase().includes(queryStr);
      
      // 2. Primary Tab filter check
      const matchesPrimary = activeFilter === 'all' || group.type === activeFilter;

      // 3. Secondary Department Sub-filter check (only triggers if courses are active or all selected)
      let matchesSecondary = true;
      if (selectedDeptFilter !== 'all') {
        if (group.type === 'course') {
          matchesSecondary = group.departmentId === selectedDeptFilter;
        } else {
          // Hide non-courses if we have a department sub-filter active
          matchesSecondary = false;
        }
      }

      return matchesSearch && matchesPrimary && matchesSecondary;
    });
  }, [groups, searchQuery, activeFilter, selectedDeptFilter]);

  // Statistics memoization
  const stats = useMemo(() => {
    const totalCount = groups.length;
    const totalUnread = Object.values(unreadMap).reduce((sum, count) => sum + count, 0);
    return { totalCount, totalUnread };
  }, [groups, unreadMap]);

  // Shimmer skeleton layout item representation
  const SkeletonCard = () => (
    <Animated.View style={[styles.card, { opacity: shimmerAnim, borderLeftWidth: 4, borderLeftColor: '#E2E8F0' }]}>
      <View style={styles.cardBody}>
        <View style={[styles.cardIconBox, { backgroundColor: '#E2E8F0' }]} />
        <View style={styles.cardContent}>
          <View style={[styles.skeletonLine, { width: '55%', height: 12, marginBottom: 5 }]} />
          <View style={[styles.skeletonLine, { width: '80%', height: 8, marginBottom: 8 }]} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={[styles.skeletonLine, { width: 75, height: 14, borderRadius: 6 }]} />
            <View style={[styles.skeletonLine, { width: 30, height: 12, borderRadius: 6 }]} />
          </View>
        </View>
      </View>
    </Animated.View>
  );

  const renderGroupItem = ({ item }) => {
    const unreadCount = unreadMap[item.id] || 0;
    const lightBg = getLightColor(item.type);
    const labelColor = getLabelColor(item.type);
    
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate('Chat', { 
          groupId: item.id, 
          groupName: item.name,
          groupType: item.type,
          relatedId: item.relatedId
        })}
        activeOpacity={0.9}
      >
        {/* Colorful left strip indicator */}
        <View style={[styles.cardAccent, { backgroundColor: labelColor }]} />

        <View style={styles.cardBody}>
          {/* Pastel themed compact Icon */}
          <View style={[styles.cardIconBox, { backgroundColor: lightBg }]}>
            <Ionicons name={getIcon(item.type)} size={18} color={labelColor} />
          </View>
          
          <View style={styles.cardContent}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
              
              {unreadCount > 0 && (
                <LinearGradient
                  colors={['#D4AF37', '#B8972D']}
                  style={styles.unreadTag}
                >
                  <Text style={styles.unreadTagText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </LinearGradient>
              )}
            </View>
            
            <Text style={styles.cardDesc} numberOfLines={1}>
              {item.description || 'Access course discussions and study help.'}
            </Text>

            <View style={styles.cardFooter}>
              {/* Tight-fit member stats */}
              <View style={styles.memberCapsule}>
                <Ionicons name="people-outline" size={10} color="#7B1113" style={styles.memberIcon} />
                <Text style={styles.memberText}>{item.memberCount || 0} members</Text>
              </View>

              {/* simulated overlapping initials stack */}
              <View style={styles.avatarStack}>
                <View style={[styles.avatarStackItem, { backgroundColor: '#FF8D91', zIndex: 3 }]}>
                  <Text style={styles.avatarStackText}>L</Text>
                </View>
                <View style={[styles.avatarStackItem, { backgroundColor: '#76D7C4', zIndex: 2, marginLeft: -5 }]}>
                  <Text style={styles.avatarStackText}>S</Text>
                </View>
                <View style={[styles.avatarStackItem, { backgroundColor: '#F7DC6F', zIndex: 1, marginLeft: -5 }]}>
                  <Text style={styles.avatarStackText}>+</Text>
                </View>
              </View>
            </View>
          </View>
          
          <Ionicons name="chevron-forward" size={14} color="#CBD5E1" style={styles.cardArrow} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      
      {/* 75% Space Reduction: Ultra-Compact Linear Navbar */}
      <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.headerCompact}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtnCompact}>
            <Ionicons name="chevron-back" size={20} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitleCompact}>Collaborate</Text>
          {stats.totalUnread > 0 ? (
            <LinearGradient colors={['#D4AF37', '#B8972D']} style={styles.headerBadge}>
              <Text style={styles.headerBadgeText}>{stats.totalUnread}</Text>
            </LinearGradient>
          ) : (
            <View style={{ width: 32 }} />
          )}
        </View>
      </LinearGradient>

      {/* Integrated Flat Search and Filter panel directly below */}
      <View style={styles.filterSectionCompact}>
        <View style={styles.searchBarContainer}>
          <Ionicons name="search-outline" size={18} color="#7B1113" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search channels, course codes..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
          {searchQuery !== '' && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Primary Filter Tabs - Compact scroll */}
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.categoryScroll}
          style={styles.categoryScrollContainer}
        >
          {[
            { id: 'all', label: 'All Chats', icon: 'chatbubbles' },
            { id: 'faculty', label: 'Faculty Hub', icon: 'school' },
            { id: 'department', label: 'Departments', icon: 'business' },
            { id: 'course', label: 'My Courses', icon: 'book' }
          ].map(chip => {
            const isActive = activeFilter === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                style={[styles.chip, isActive ? styles.activeChip : null]}
                onPress={() => setActiveFilter(chip.id)}
                activeOpacity={0.8}
              >
                <Ionicons 
                  name={isActive ? chip.icon : `${chip.icon}-outline`} 
                  size={12} 
                  color={isActive ? '#7B1113' : '#64748B'} 
                  style={styles.chipIcon}
                />
                <Text style={[styles.chipText, isActive ? styles.activeChipText : null]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Dynamic Secondary Department Sub-Filter (shown only when 'Courses' or 'All' is active and depts exist) */}
        {(activeFilter === 'course' || (activeFilter === 'all' && searchQuery !== '')) && uniqueDepts.length > 0 && (
          <View style={styles.subFilterDividerContainer}>
            <View style={styles.subFilterDivider} />
            <ScrollView 
              horizontal 
              showsHorizontalScrollIndicator={false} 
              contentContainerStyle={styles.subCategoryScroll}
            >
              <TouchableOpacity
                style={[styles.subChip, selectedDeptFilter === 'all' ? styles.activeSubChip : null]}
                onPress={() => setSelectedDeptFilter('all')}
                activeOpacity={0.8}
              >
                <Text style={[styles.subChipText, selectedDeptFilter === 'all' ? styles.activeSubChipText : null]}>
                  All Departments
                </Text>
              </TouchableOpacity>
              {uniqueDepts.map(dept => {
                const isActive = selectedDeptFilter === dept.id;
                return (
                  <TouchableOpacity
                    key={dept.id}
                    style={[styles.subChip, isActive ? styles.activeSubChip : null]}
                    onPress={() => setSelectedDeptFilter(dept.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.subChipText, isActive ? styles.activeSubChipText : null]}>
                      {dept.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>

      {loading ? (
        <FlatList
          data={[1, 2, 3, 4, 5]}
          renderItem={() => <SkeletonCard />}
          keyExtractor={(item) => item.toString()}
          contentContainerStyle={styles.listContent}
        />
      ) : (
        <FlatList
          data={filteredGroups}
          renderItem={renderGroupItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={['#7B1113']}
              tintColor="#7B1113"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyViewCompact}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="chatbubbles-outline" size={36} color="#7B1113" />
              </View>
              <Text style={styles.emptyTextTitle}>No Workspace Found</Text>
              <Text style={styles.emptyTextDesc}>
                {searchQuery !== ''
                  ? "No matching groups in this view. Try adjusting search queries or selected department tags."
                  : 'You are not enrolled in any study groups or courses yet.'}
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  // Compact, space-saving linear top bar
  headerCompact: {
    paddingTop: StatusBar.currentHeight ? StatusBar.currentHeight + 8 : 45,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCompact: {
    color: '#FFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  headerBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 5,
  },
  headerBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
  },
  // Flat filters container
  filterSectionCompact: {
    backgroundColor: '#FFF',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 1,
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '500',
    padding: 0,
  },
  categoryScrollContainer: {
    marginTop: 8,
    maxHeight: 32,
  },
  categoryScroll: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activeChip: {
    backgroundColor: '#FDF2F2',
    borderColor: '#7B1113',
  },
  chipIcon: {
    marginRight: 4,
  },
  chipText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  activeChipText: {
    color: '#7B1113',
    fontWeight: '700',
  },
  // Sub-filter formatting
  subFilterDividerContainer: {
    marginTop: 8,
  },
  subFilterDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 8,
  },
  subCategoryScroll: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 10,
  },
  subChip: {
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeSubChip: {
    backgroundColor: '#FAF7EE',
    borderColor: '#D4AF37',
  },
  subChipText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  activeSubChipText: {
    color: '#B8860B',
    fontWeight: '700',
  },
  // Compact, high density card grid list
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 25,
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginBottom: 8,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: '#F1F5F9',
  },
  cardAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    paddingLeft: 12,
  },
  cardIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardContent: {
    flex: 1,
    marginLeft: 10,
    marginRight: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    flex: 1,
    marginRight: 4,
  },
  unreadTag: {
    paddingHorizontal: 5,
    height: 14,
    borderRadius: 7,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 14,
  },
  unreadTagText: {
    color: '#FFF',
    fontSize: 8,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 1,
    lineHeight: 13,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  memberCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDF2F2',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 0.5,
    borderColor: '#FDE2E2',
  },
  memberIcon: {
    marginRight: 3,
  },
  memberText: {
    fontSize: 9,
    color: '#7B1113',
    fontWeight: '600',
  },
  // simulated overlapping initials stack
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarStackItem: {
    width: 14,
    height: 14,
    borderRadius: 7,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: '#FFF',
  },
  avatarStackText: {
    fontSize: 7,
    color: '#FFF',
    fontWeight: '700',
    textAlign: 'center',
  },
  cardArrow: {
    marginLeft: 4,
  },
  // Shimmer skeleton structures
  skeletonLine: {
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
  },
  emptyViewCompact: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 25,
    marginTop: 80,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(123, 17, 19, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyTextTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  emptyTextDesc: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 16,
  }
});

export default CollaborateScreen;
