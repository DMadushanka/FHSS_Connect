import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Alert,
  ActivityIndicator,
  FlatList,
  TextInput,
  Dimensions,
  Platform,
  ScrollView,
  StatusBar as RNStatusBar
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { authService } from '../services/authService';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { THEME } from '../constants/Theme';

const { width } = Dimensions.get('window');

const ROLES = ['student', 'lecturer', 'board', 'admin'];

const ROLE_DESCRIPTIONS = {
  admin: {
    title: 'System Administrator',
    desc: 'Full read & write access to system configurations, logs, and accounts.',
    color: '#7B1113'
  },
  board: {
    title: 'Academic Board Member',
    desc: 'Access to academic planning, timetabling control, and hall reviews.',
    color: '#D4AF37'
  },
  lecturer: {
    title: 'Verified Lecturer',
    desc: 'Can manage courses, mark student attendance, and request hall reschedules.',
    color: '#2E7D32'
  },
  student: {
    title: 'Undergraduate Student',
    desc: 'Standard booking requests and viewing personal lecture schedules.',
    color: '#475569'
  }
};

const AssignRoleScreen = () => {
  const navigation = useNavigation();
  const [users, setUsers] = useState([]);
  const [filteredUsers, setFilteredUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Tabs / Quick Filters
  const [activeFilter, setActiveFilter] = useState('All');

  // Modal State
  const [selectedUser, setSelectedUser] = useState(null);
  const [tempRole, setTempRole] = useState('student');
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    filterUsers();
  }, [users, searchQuery, activeFilter]);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const currentUser = authService.getCurrentUser();
      if (!currentUser) {
        navigation.goBack();
        return;
      }

      const allUsers = await authService.getAllUsers();
      // Sort: Admin first, then Board, Lecturer, then Student
      const sorted = (allUsers || []).sort((a, b) => {
        const roleOrder = { admin: 1, board: 2, lecturer: 3, student: 4 };
        return (roleOrder[a.role] || 99) - (roleOrder[b.role] || 99);
      });
      setUsers(sorted);
    } catch (error) {
      console.error('Error loading users:', error);
      Alert.alert('Error', 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  const filterUsers = () => {
    let filtered = [...users];
    
    // Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(u =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    }

    // Role Tab Filter
    if (activeFilter !== 'All') {
      filtered = filtered.filter(u => (u.role || 'student').toLowerCase() === activeFilter.toLowerCase());
    }

    setFilteredUsers(filtered);
  };

  const handleToggleBlock = async (user) => {
    const action = user.isBlocked ? 'unblock' : 'block';
    Alert.alert(
      'Account Protection 🔒',
      `Are you sure you want to ${action} ${user.name || user.email}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Confirm ${action}`,
          style: action === 'block' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await authService.toggleUserBlock(user.uid, !user.isBlocked);
              setUsers(prev => prev.map(u => u.uid === user.uid ? { ...u, isBlocked: !user.isBlocked } : u));
              Alert.alert('Success 🎉', `User account ${action}ed successfully.`);
            } catch (err) {
              console.error(err);
              Alert.alert('Error', `Failed to ${action} user.`);
            }
          }
        }
      ]
    );
  };

  const handleDeleteUser = async (user) => {
    Alert.alert(
      'Permanent Deletion ⚠️',
      `Are you sure you want to delete ${user.name || 'this user'}? This action is permanent and cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await authService.deleteUser(user.uid);
              setUsers(prev => prev.filter(u => u.uid !== user.uid));
              Alert.alert('Success 🎉', 'User deleted successfully.');
            } catch (err) {
              console.error(err);
              Alert.alert('Error', 'Failed to delete user.');
            }
          }
        }
      ]
    );
  };

  const openRoleSelection = (user) => {
    setSelectedUser(user);
    setTempRole(user.role || 'student');
    setShowRoleModal(true);
  };

  const handleAssignRole = async () => {
    if (!selectedUser) return;
    setUpdating(true);
    try {
      await authService.updateUserRole(selectedUser.uid, tempRole);
      
      // Update state locally
      setUsers(prev => prev.map(u => u.uid === selectedUser.uid ? { ...u, role: tempRole } : u));
      Alert.alert('Success 🎉', `${selectedUser.name || 'User'}'s role is now configured as ${tempRole.toUpperCase()}.`);
      setShowRoleModal(false);
      setSelectedUser(null);
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Failed to update user designation.');
    } finally {
      setUpdating(false);
    }
  };

  const getRoleBadge = (role) => {
    const r = (role || 'student').toLowerCase();
    switch (r) {
      case 'admin': return { bg: 'rgba(123, 17, 19, 0.1)', color: '#7B1113', label: 'ADMIN' };
      case 'board': return { bg: 'rgba(212, 175, 55, 0.1)', color: '#D4AF37', label: 'BOARD' };
      case 'lecturer': return { bg: 'rgba(46, 125, 50, 0.1)', color: '#2E7D32', label: 'LECTURER' };
      default: return { bg: 'rgba(71, 85, 105, 0.1)', color: '#475569', label: 'STUDENT' };
    }
  };

  const renderUserItem = ({ item }) => {
    const badge = getRoleBadge(item.role);
    const initials = item.name ? item.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : '?';

    return (
      <View style={styles.userCard}>
        <View style={styles.userRow}>
          {/* Avatar with dynamic outline colors based on role */}
          <View style={styles.avatarContainer}>
            <LinearGradient 
              colors={item.role === 'admin' ? ['#7B1113', '#4A080A'] : ['#EEEEEE', '#CCCCCC']}
              style={styles.avatar}
            >
              <Text style={[styles.avatarText, item.role === 'admin' && { color: '#FFF' }]}>{initials}</Text>
            </LinearGradient>
            {item.isBlocked && (
              <View style={styles.blockedBadgeAbsolute}>
                <Ionicons name="ban" size={10} color="#FFF" />
              </View>
            )}
          </View>

          {/* User Meta Information */}
          <View style={styles.userInfo}>
            <View style={styles.nameBadgeRow}>
              <Text style={styles.userName} numberOfLines={1}>{item.name || 'Academic User'}</Text>
              <View style={[styles.inlineBadge, { backgroundColor: badge.bg }]}>
                <Text style={[styles.inlineBadgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </View>
            <Text style={styles.userEmail} numberOfLines={1}>{item.email}</Text>
            
            <View style={styles.deptMetaRow}>
              <Ionicons name="business" size={13} color="#94A3B8" />
              <Text style={styles.deptText} numberOfLines={1}>
                Dept: {item.department || 'General Academic'}
              </Text>
            </View>
          </View>
        </View>

        {/* User Card Action Tray */}
        <View style={styles.actionsContainer}>
          {/* Toggle Block Account */}
          <TouchableOpacity
            style={[
              styles.actionIconBtn,
              { 
                backgroundColor: item.isBlocked ? 'rgba(76, 175, 80, 0.08)' : 'rgba(244, 67, 54, 0.08)',
                borderColor: item.isBlocked ? 'rgba(76, 175, 80, 0.2)' : 'rgba(244, 67, 54, 0.2)'
              }
            ]}
            onPress={() => handleToggleBlock(item)}
            activeOpacity={0.8}
          >
            <Ionicons 
              name={item.isBlocked ? "lock-open-outline" : "ban-outline"} 
              size={16} 
              color={item.isBlocked ? "#4CAF50" : "#F44336"} 
            />
          </TouchableOpacity>

          {/* Delete Account */}
          <TouchableOpacity
            style={[styles.actionIconBtn, styles.deleteBtn]}
            onPress={() => handleDeleteUser(item)}
            activeOpacity={0.8}
          >
            <Ionicons name="trash-outline" size={16} color="#F44336" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Stats Counters
  const totalCount = users.length;
  const adminCount = users.filter(u => u.role === 'admin').length;
  const boardCount = users.filter(u => u.role === 'board').length;
  const lecturerCount = users.filter(u => u.role === 'lecturer').length;
  const studentCount = users.filter(u => u.role === 'student').length;

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#7B1113" />

      {/* Premium Header Dashboard */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['#7B1113', '#4A080A']}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <View style={styles.titleContainer}>
              <Text style={styles.headerTitle}>User Directories</Text>
              <Text style={styles.headerSubtitle}>Monitor academic users & configure system hierarchy</Text>
            </View>
          </View>

          {/* Quick Metrics */}
          <View style={styles.statsRow}>
            <View style={styles.statMetric}>
              <Text style={styles.statMetricVal}>{totalCount}</Text>
              <Text style={styles.statMetricLbl}>Total Users</Text>
            </View>
            <View style={[styles.statMetric, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
              <Text style={[styles.statMetricVal, { color: '#81C784' }]}>{lecturerCount}</Text>
              <Text style={styles.statMetricLbl}>Lecturers</Text>
            </View>
            <View style={styles.statMetric}>
              <Text style={[styles.statMetricVal, { color: '#FFD700' }]}>{adminCount + boardCount}</Text>
              <Text style={styles.statMetricLbl}>Board/Admin</Text>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* Sticky Search & Filter Chips */}
      <View style={styles.stickyPanel}>
        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={18} color="#999" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, email, department..."
            placeholderTextColor="#999"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#999" />
            </TouchableOpacity>
          )}
        </View>

        {/* Filters Chips horizontal scroll */}
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          {['All', 'Admin', 'Board', 'Lecturer', 'Student'].map(filter => {
            let countBadge = totalCount;
            if (filter === 'Admin') countBadge = adminCount;
            if (filter === 'Board') countBadge = boardCount;
            if (filter === 'Lecturer') countBadge = lecturerCount;
            if (filter === 'Student') countBadge = studentCount;

            const isActive = activeFilter === filter;
            return (
              <TouchableOpacity
                key={filter}
                style={[styles.chip, isActive && styles.chipActive]}
                onPress={() => setActiveFilter(filter)}
              >
                <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                  {filter} ({countBadge})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Content List */}
      <View style={styles.content}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#7B1113" />
            <Text style={styles.loadingText}>Synchronizing user directories...</Text>
          </View>
        ) : (
          <FlatList
            data={filteredUsers}
            renderItem={renderUserItem}
            keyExtractor={item => item.uid || item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="people-outline" size={54} color="#94A3B8" />
                <Text style={styles.emptyText}>No users matched your search criteria.</Text>
                <Text style={styles.emptySubText}>Ensure the filters are selected correctly or modify search keywords.</Text>
              </View>
            }
          />
        )}
      </View>

      {/* Modern bottom-sheet Modal for Role Assignment */}
      <Modal
        visible={showRoleModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowRoleModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalIndicator} />
            
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Manage Access Designation</Text>
                <Text style={styles.modalSubtitle}>User: {selectedUser?.name || selectedUser?.email}</Text>
              </View>
              <TouchableOpacity 
                onPress={() => setShowRoleModal(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color="#333" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.roleList}>
                {ROLES.map(roleKey => {
                  const details = ROLE_DESCRIPTIONS[roleKey];
                  const isSelected = tempRole === roleKey;

                  return (
                    <TouchableOpacity
                      key={roleKey}
                      style={[
                        styles.roleOption,
                        isSelected && { borderColor: details.color, backgroundColor: 'rgba(123, 17, 19, 0.02)' }
                      ]}
                      onPress={() => setTempRole(roleKey)}
                      activeOpacity={0.8}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <View style={[styles.roleDot, { backgroundColor: details.color }]} />
                          <Text style={[styles.roleOptionTitle, isSelected && { color: details.color, fontWeight: 'bold' }]}>
                            {details.title}
                          </Text>
                        </View>
                        <Text style={styles.roleOptionDesc}>{details.desc}</Text>
                      </View>

                      <Ionicons 
                        name={isSelected ? "checkmark-circle" : "ellipse-outline"} 
                        size={22} 
                        color={isSelected ? details.color : "#CBD5E1"} 
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={[styles.saveBtn, updating && { opacity: 0.7 }]}
                onPress={handleAssignRole}
                disabled={updating}
              >
                <LinearGradient
                  colors={['#7B1113', '#4A080A']}
                  style={styles.saveBtnGradient}
                >
                  {updating ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.saveBtnText}>Apply Access Config</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA'
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    marginTop: 50,
  },
  loadingText: {
    marginTop: 12,
    color: '#64748B',
    fontSize: 14,
    fontWeight: 'bold',
  },

  // Header
  headerContainer: {
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: 'hidden',
    elevation: 6,
    shadowColor: '#7B1113',
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
  },
  headerGradient: {
    paddingTop: Platform.OS === 'ios' ? 50 : 40,
    paddingHorizontal: 20,
    paddingBottom: 25,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  titleContainer: {
    flex: 1,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    marginTop: 2,
  },

  // Stats Metrics Row
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderRadius: 18,
    paddingVertical: 12,
  },
  statMetric: {
    flex: 1,
    alignItems: 'center',
  },
  statMetricVal: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFF',
  },
  statMetricLbl: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.6)',
    marginTop: 2,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },

  // Sticky Filters/Search Panel
  stickyPanel: {
    backgroundColor: '#F8F9FA',
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 8,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 15,
    paddingHorizontal: 15,
    height: 46,
    borderWidth: 1,
    borderColor: '#EAEAEA',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  searchInput: {
    flex: 1,
    color: '#333',
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  chipsScroll: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingBottom: 5,
  },
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EAEAEA',
    marginRight: 6,
  },
  chipActive: {
    backgroundColor: '#7B1113',
    borderColor: '#7B1113',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#666',
  },
  chipTextActive: {
    color: '#FFF',
  },

  // List Content
  content: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },

  // User Card
  userCard: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(123, 17, 19, 0.06)',
    shadowColor: '#7B1113',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 15,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#7B1113',
    fontSize: 16,
    fontWeight: '900',
  },
  blockedBadgeAbsolute: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#F44336',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFF',
  },
  userInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#333',
  },
  userEmail: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  deptMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  deptText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  inlineBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  inlineBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  
  // Card Actions Tray
  actionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#F1F3F5',
    marginTop: 15,
    paddingTop: 12,
    gap: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 12,
    gap: 6,
  },
  assignRoleBtn: {
    backgroundColor: 'rgba(123, 17, 19, 0.08)',
    borderWidth: 1,
    borderColor: '#7B1113',
    marginRight: 'auto',
  },
  assignRoleBtnText: {
    color: '#7B1113',
    fontSize: 12,
    fontWeight: 'bold',
  },
  actionIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  deleteBtn: {
    backgroundColor: 'rgba(244, 67, 54, 0.08)',
    borderColor: 'rgba(244, 67, 54, 0.2)',
  },

  // Empty state styling
  emptyContainer: {
    alignItems: 'center',
    marginTop: 50,
    paddingHorizontal: 20,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: 'bold',
    marginTop: 10,
    textAlign: 'center',
  },
  emptySubText: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },

  // Modal Sheet
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 20,
    maxHeight: '85%',
    elevation: 25,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: -5 },
  },
  modalIndicator: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E0E0E0',
    alignSelf: 'center',
    marginBottom: 15,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#333',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#7B1113',
    fontWeight: '700',
    marginTop: 3,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleList: {
    gap: 12,
    marginBottom: 20,
  },
  roleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderRadius: 15,
    backgroundColor: '#F8F9FA',
    borderWidth: 1.5,
    borderColor: '#EAEAEA',
  },
  roleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  roleOptionTitle: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
  },
  roleOptionDesc: {
    fontSize: 11,
    color: '#666',
    marginTop: 2,
    lineHeight: 15,
  },
  saveBtn: {
    marginTop: 15,
    marginBottom: 20,
  },
  saveBtnGradient: {
    paddingVertical: 16,
    borderRadius: 15,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '900',
  }
});

export default AssignRoleScreen;