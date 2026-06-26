import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
  ScrollView,
  StatusBar as RNStatusBar,
  Animated
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import DateTimePicker from '@react-native-community/datetimepicker';
import { db } from '../config/firebase';
import { authService } from '../services/authService';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  onSnapshot,
  serverTimestamp 
} from 'firebase/firestore';

const THEME = {
  maroon: '#7B1113',
  gold: '#D4AF37',
};

const CATEGORIES = [
  { id: 'bookings', name: 'Bookings', icon: 'clipboard-outline', bg: 'rgba(212,175,55,0.12)', color: '#D4AF37' },
  { id: 'halls', name: 'Halls', icon: 'business-outline', bg: 'rgba(39,174,96,0.12)', color: '#27AE60' },
  { id: 'timetable', name: 'Timetable', icon: 'calendar-outline', bg: 'rgba(41,128,185,0.12)', color: '#2980B9' },
  { id: 'maintenance', name: 'Maintenance', icon: 'construct-outline', bg: 'rgba(231,76,60,0.12)', color: '#E74C3C' },
  { id: 'meetings', name: 'Meetings', icon: 'people-outline', bg: 'rgba(142,68,173,0.12)', color: '#8E44AD' }
];

const PRIORITIES = [
  { level: 'low', name: 'Low', color: '#3498DB', bg: 'rgba(52,152,219,0.1)' },
  { level: 'medium', name: 'Medium', color: '#F39C12', bg: 'rgba(243,156,18,0.1)' },
  { level: 'high', name: 'High', color: '#E74C3C', bg: 'rgba(231,76,60,0.1)' }
];

export default function StaffScheduleScreen() {
  const navigation = useNavigation();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('pending'); // pending, completed

  // Modal & Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [selectedCat, setSelectedCat] = useState('bookings');
  const [selectedPriority, setSelectedPriority] = useState('medium');
  
  // Date/Time Picker State
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date(); d.setHours(9, 0, 0, 0); return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [timeLeft, setTimeLeft] = useState('');
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Filter tasks to find the closest incomplete task
  const pendingTasks = tasks.filter(t => t.status === 'pending');
  const urgentTask = pendingTasks.length > 0 ? pendingTasks[0] : null;

  // Pulsing micro-animation for countdown badge
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        })
      ])
    ).start();
  }, []);

  // Real-time ticking remaining time countdown
  useEffect(() => {
    if (!urgentTask) {
      setTimeLeft('');
      return;
    }

    const updateTimer = () => {
      const diff = urgentTask.dueTimestamp - Date.now();
      if (diff <= 0) {
        setTimeLeft('Overdue!');
        return;
      }

      const secs = Math.floor(diff / 1000);
      const mins = Math.floor(secs / 60);
      const hours = Math.floor(mins / 60);
      const days = Math.floor(hours / 24);

      if (days > 0) {
        setTimeLeft(`${days}d ${hours % 24}h remaining`);
      } else if (hours > 0) {
        setTimeLeft(`${hours}h ${mins % 60}m remaining`);
      } else if (mins > 0) {
        setTimeLeft(`${mins}m ${secs % 60}s remaining`);
      } else {
        setTimeLeft(`${secs}s remaining`);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [urgentTask]);

  useEffect(() => {
    const user = authService.getCurrentUser();
    if (!user) {
      setLoading(false);
      return;
    }

    const tasksRef = collection(db, 'tasks');
    // Fetch all tasks for this user (composite indexes avoided by doing simple single field query)
    const q = query(tasksRef, where('userId', '==', user.uid));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = [];
      snapshot.forEach((docSnap) => {
        list.push({ ...docSnap.data(), id: docSnap.id });
      });
      // Sort on client side so closest deadline comes first
      list.sort((a, b) => (a.dueTimestamp || 0) - (b.dueTimestamp || 0));
      setTasks(list);
      setLoading(false);
    }, (error) => {
      console.error("Error reading staff tasks:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleCreateTask = async () => {
    if (!taskTitle.trim()) {
      Alert.alert('Required Field', 'Please enter a task title.');
      return;
    }
    if (selectedDate <= new Date()) {
      Alert.alert('Invalid Time', 'Please pick a future date and time for the task.');
      return;
    }

    setSubmitting(true);
    try {
      const user = authService.getCurrentUser();

      const yr = selectedDate.getFullYear();
      const mo = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const dy = String(selectedDate.getDate()).padStart(2, '0');
      const hh = String(selectedDate.getHours()).padStart(2, '0');
      const mm = String(selectedDate.getMinutes()).padStart(2, '0');
      const dueDateStr = `${yr}-${mo}-${dy}`;
      const dueTimeStr = `${hh}:${mm}`;

      const payload = {
        userId: user.uid,
        title: taskTitle.trim(),
        category: selectedCat,
        priority: selectedPriority,
        dueDate: dueDateStr,
        dueTime: dueTimeStr,
        dueTimestamp: selectedDate.getTime(),
        status: 'pending',
        createdAt: serverTimestamp()
      };

      const tasksRef = collection(db, 'tasks');
      await addDoc(tasksRef, payload);

      // Reset & Close
      setTaskTitle('');
      setSelectedCat('bookings');
      setSelectedPriority('medium');
      const d = new Date(); d.setHours(9, 0, 0, 0);
      setSelectedDate(d);
      setShowAddModal(false);
    } catch (err) {
      console.error("Error creating task:", err);
      Alert.alert('Error', 'Failed to schedule task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleComplete = async (task) => {
    try {
      const taskRef = doc(db, 'tasks', task.id);
      const newStatus = task.status === 'pending' ? 'completed' : 'pending';
      
      await updateDoc(taskRef, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });
    } catch (e) {
      console.error(e);
      Alert.alert('Error', 'Failed to update task.');
    }
  };

  const handleDeleteTask = async (task) => {
    Alert.alert(
      'Confirm Deletion',
      'Are you sure you want to remove this scheduled task?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const taskRef = doc(db, 'tasks', task.id);
              await deleteDoc(taskRef);
            } catch (err) {
              console.error(err);
              Alert.alert('Error', 'Failed to delete task.');
            }
          }
        }
      ]
    );
  };

  const formatPickedDate = (d) => {
    const today = new Date();
    const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const formatPickedTime = (d) => 
    d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const filteredData = tasks.filter(t => t.status === activeTab);

  const renderTaskItem = ({ item }) => {
    const cat = CATEGORIES.find(c => c.id === item.category) || CATEGORIES[0];
    const pri = PRIORITIES.find(p => p.level === item.priority) || PRIORITIES[1];
    const isOverdue = item.status === 'pending' && item.dueTimestamp < Date.now();

    // Format deadline label
    const now = new Date();
    const taskDate = new Date(item.dueTimestamp);
    let timeLabel = `${item.dueDate} @ ${item.dueTime}`;
    if (taskDate.toDateString() === now.toDateString()) {
      timeLabel = `Today @ ${item.dueTime}`;
    }

    return (
      <View style={[styles.taskCard, item.status === 'completed' && styles.taskCardCompleted]}>
        <View style={styles.taskHeader}>
          {/* Complete Checklist Circle */}
          <TouchableOpacity 
            style={[styles.checkCircle, item.status === 'completed' && styles.checkCircleActive]} 
            onPress={() => handleToggleComplete(item)}
          >
            {item.status === 'completed' && <Ionicons name="checkmark" size={14} color="#FFF" />}
          </TouchableOpacity>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[
              styles.taskTitle, 
              item.status === 'completed' && styles.taskTitleCompleted,
              isOverdue && { color: '#E74C3C' }
            ]}>
              {item.title}
            </Text>

            {/* Sub-row */}
            <View style={styles.taskMetaRow}>
              <View style={[styles.catBadge, { backgroundColor: cat.bg }]}>
                <Ionicons name={cat.icon} size={11} color={cat.color} style={{ marginRight: 4 }} />
                <Text style={[styles.catBadgeText, { color: cat.color }]}>{cat.name}</Text>
              </View>

              <View style={[styles.priorityBadge, { backgroundColor: pri.bg }]}>
                <Text style={[styles.priorityText, { color: pri.color }]}>{pri.name}</Text>
              </View>
            </View>
          </View>

          {/* Delete Action */}
          <TouchableOpacity onPress={() => handleDeleteTask(item)} style={styles.deleteBtn}>
            <Ionicons name="trash-outline" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* Card Footer: Deadline */}
        <View style={styles.taskFooter}>
          <Ionicons name="time-outline" size={13} color={isOverdue ? '#E74C3C' : '#64748B'} style={{ marginRight: 4 }} />
          <Text style={[styles.deadlineText, isOverdue && { color: '#E74C3C', fontWeight: 'bold' }]}>
            {isOverdue ? `Overdue: ${timeLabel}` : `Scheduled: ${timeLabel}`}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={THEME.maroon} />

      {/* Header */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={[THEME.maroon, '#4A080A']}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={20} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Task Planner</Text>
            <TouchableOpacity
              style={styles.addTaskHeaderBtn}
              onPress={() => setShowAddModal(true)}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={['#10B981', '#059669']}
                style={styles.addTaskHeaderBtnGradient}
              >
                <Ionicons name="add" size={22} color="#FFF" />
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {urgentTask && timeLeft && (
            <Animated.View style={[
              styles.urgentBadgeContainer, 
              { transform: [{ scale: pulseAnim }] }
            ]}>
              <LinearGradient
                colors={['rgba(212, 175, 55, 0.15)', 'rgba(212, 175, 55, 0.35)']}
                style={styles.urgentBadge}
              >
                <Ionicons name="alarm-outline" size={14} color="#D4AF37" style={{ marginRight: 6 }} />
                <Text style={styles.urgentBadgeText} numberOfLines={1}>
                  Next Task: "{urgentTask.title}" • {timeLeft}
                </Text>
              </LinearGradient>
            </Animated.View>
          )}

          {/* Tab Filter buttons */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'pending' && styles.tabButtonActive]}
              onPress={() => setActiveTab('pending')}
            >
              <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>
                Pending
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'completed' && styles.tabButtonActive]}
              onPress={() => setActiveTab('completed')}
            >
              <Text style={[styles.tabText, activeTab === 'completed' && styles.tabTextActive]}>
                Completed
              </Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </View>

      {/* Content */}
      <View style={styles.content}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={THEME.maroon} />
            <Text style={styles.loadingText}>Syncing Tasks...</Text>
          </View>
        ) : (
          <FlatList
            data={filteredData}
            renderItem={renderTaskItem}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="checkbox-outline" size={48} color="#CBD5E1" />
                <Text style={styles.emptyText}>
                  {activeTab === 'pending' 
                    ? 'No pending scheduled tasks! Add one below.' 
                    : 'No completed tasks yet.'}
                </Text>
              </View>
            }
          />
        )}
      </View>

      {/* Add Task Modal */}
      <Modal visible={showAddModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Schedule Administrative Task</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Ionicons name="close" size={24} color="#1E293B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>What do you want to schedule?</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Approve new bookings or Call Dean"
                  placeholderTextColor="#94A3B8"
                  value={taskTitle}
                  onChangeText={setTaskTitle}
                />
              </View>

              <Text style={styles.label}>Task Category</Text>
              <View style={styles.catRow}>
                {CATEGORIES.map(cat => (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.catCard, 
                      selectedCat === cat.id && { borderColor: cat.color, backgroundColor: cat.bg }
                    ]}
                    onPress={() => setSelectedCat(cat.id)}
                  >
                    <Ionicons name={cat.icon} size={18} color={selectedCat === cat.id ? cat.color : '#64748B'} />
                    <Text style={[
                      styles.catCardText, 
                      { color: selectedCat === cat.id ? cat.color : '#64748B' }
                    ]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Priority Level</Text>
              <View style={styles.priorityRow}>
                {PRIORITIES.map(pri => (
                  <TouchableOpacity
                    key={pri.level}
                    style={[
                      styles.priorityOption,
                      selectedPriority === pri.level && { borderColor: pri.color, backgroundColor: pri.bg }
                    ]}
                    onPress={() => setSelectedPriority(pri.level)}
                  >
                    <Text style={[
                      styles.priorityOptionText,
                      { color: selectedPriority === pri.level ? pri.color : '#64748B' }
                    ]}>
                      {pri.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Date & Time</Text>

              {/* Selected date+time summary card */}
              <View style={styles.dateTimeCard}>
                <Ionicons name="calendar-outline" size={20} color={THEME.maroon} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.dateTimeCardDate}>{formatPickedDate(selectedDate)}</Text>
                  <Text style={styles.dateTimeCardTime}>{formatPickedTime(selectedDate)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
              </View>

              {/* Picker Buttons Row */}
              <View style={styles.pickerButtonRow}>
                <TouchableOpacity
                  style={styles.pickerBtn}
                  onPress={() => { setShowTimePicker(false); setShowDatePicker(true); }}
                >
                  <LinearGradient
                    colors={['rgba(123,17,19,0.08)', 'rgba(123,17,19,0.15)']}
                    style={styles.pickerBtnInner}
                  >
                    <Ionicons name="calendar" size={20} color={THEME.maroon} />
                    <Text style={styles.pickerBtnText}>Pick Date</Text>
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.pickerBtn}
                  onPress={() => { setShowDatePicker(false); setShowTimePicker(true); }}
                >
                  <LinearGradient
                    colors={['rgba(212,175,55,0.1)', 'rgba(212,175,55,0.2)']}
                    style={styles.pickerBtnInner}
                  >
                    <Ionicons name="time" size={20} color="#B78A00" />
                    <Text style={[styles.pickerBtnText, { color: '#B78A00' }]}>Pick Time</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>

              {/* Native Date Picker (calendar) */}
              {showDatePicker && (
                <View style={styles.nativePickerWrapper}>
                  <DateTimePicker
                    value={selectedDate}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'calendar'}
                    minimumDate={new Date()}
                    onChange={(event, date) => {
                      if (Platform.OS === 'android') setShowDatePicker(false);
                      if (date) {
                        const merged = new Date(date);
                        merged.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
                        setSelectedDate(merged);
                      }
                    }}
                    style={{ backgroundColor: 'white' }}
                  />
                  {Platform.OS === 'ios' && (
                    <TouchableOpacity
                      style={styles.pickerDoneBtn}
                      onPress={() => setShowDatePicker(false)}
                    >
                      <Text style={styles.pickerDoneBtnText}>Done</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* Native Time Picker (clock) */}
              {showTimePicker && (
                <View style={styles.nativePickerWrapper}>
                  <DateTimePicker
                    value={selectedDate}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'spinner' : 'clock'}
                    is24Hour={false}
                    onChange={(event, date) => {
                      if (Platform.OS === 'android') setShowTimePicker(false);
                      if (date) {
                        const merged = new Date(selectedDate);
                        merged.setHours(date.getHours(), date.getMinutes(), 0, 0);
                        setSelectedDate(merged);
                      }
                    }}
                    style={{ backgroundColor: 'white' }}
                  />
                  {Platform.OS === 'ios' && (
                    <TouchableOpacity
                      style={styles.pickerDoneBtn}
                      onPress={() => setShowTimePicker(false)}
                    >
                      <Text style={styles.pickerDoneBtnText}>Done</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <TouchableOpacity 
                style={styles.saveBtn} 
                onPress={handleCreateTask}
                disabled={submitting}
              >
                <LinearGradient
                  colors={[THEME.maroon, '#4A080A']}
                  style={styles.saveBtnGradient}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.saveBtnText}>SCHEDULE PLAN</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  
  // Header
  headerContainer: {
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 5,
  },
  headerGradient: {
    paddingTop: Platform.OS === 'ios' ? 55 : 40,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 10,
    padding: 3,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabButtonActive: {
    backgroundColor: '#FFF',
  },
  tabText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#7B1113',
    fontWeight: '800',
  },

  // Content
  content: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 80,
    gap: 12,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 30,
  },

  // Task Card
  taskCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EEF2F5',
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  taskCardCompleted: {
    opacity: 0.65,
    backgroundColor: '#FAFCFE',
  },
  taskHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkCircleActive: {
    backgroundColor: '#27AE60',
    borderColor: '#27AE60',
  },
  taskTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E293B',
    lineHeight: 20,
  },
  taskTitleCompleted: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  taskMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: '700',
  },
  deleteBtn: {
    padding: 4,
  },
  taskFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    marginTop: 12,
    paddingTop: 10,
  },
  deadlineText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },

  // Add Task Header Button
  addTaskHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#10B981',
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 4,
  },
  addTaskHeaderBtnGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 12,
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#7B1113',
  },
  label: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputWrapper: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    height: 48,
    justifyContent: 'center',
  },
  input: {
    color: '#1E293B',
    fontSize: 14,
    fontWeight: '500',
  },
  catRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  catCardText: {
    fontSize: 12,
    fontWeight: '600',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityOption: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  priorityOptionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  dateTimeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  dateTimeCardDate: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  dateTimeCardTime: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
  },
  pickerButtonRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  pickerBtn: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pickerBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  pickerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.maroon,
  },
  nativePickerWrapper: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  pickerDoneBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: THEME.maroon,
    margin: 8,
    borderRadius: 10,
  },
  pickerDoneBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    marginTop: 24,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 20,
  },
  saveBtnGradient: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  urgentBadgeContainer: {
    alignSelf: 'center',
    marginTop: 8,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    maxWidth: '90%',
  },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  urgentBadgeText: {
    color: '#FFEA85',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  }
});
