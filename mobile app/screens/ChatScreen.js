import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar,
  Linking,
  Modal,
  ScrollView,
  Alert,
  Switch
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRoute, useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { chatService } from '../services/firestoreService';
import { notificationService } from '../services/notificationService';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const SYSTEM_FIELDS_CONFIG = [
  { key: 'name', label: 'Full Name', getVal: (u) => u?.name || u?.displayName || '' },
  { key: 'afNumber', label: 'AF Number', getVal: (u) => u?.afNumber || u?.afNo || u?.indexNo || u?.regNo || '' },
  { key: 'arNumber', label: 'AR Number', getVal: (u) => u?.arNumber || u?.arNo || '' },
  { key: 'phone', label: 'Telephone', getVal: (u) => u?.phone || u?.telephone || '' },
  { key: 'email', label: 'Email', getVal: (u) => u?.email || '' },
  { key: 'degree', label: 'Degree Program', getVal: (u) => u?.degree || u?.degreeProgram || '' },
  { key: 'department', label: 'Department', getVal: (u) => u?.department || u?.departmentName || '' }
];

const ChatScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { groupId, groupName, groupType, relatedId } = route.params;
  
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [editingMessage, setEditingMessage] = useState(null);
  const [user, setUser] = useState(null);
  const flatListRef = useRef(null);

  // Group Collaboration States
  const [showActionMenu, setShowActionMenu] = useState(false);
  const [showTableBuilder, setShowTableBuilder] = useState(false);
  const [builderTitle, setBuilderTitle] = useState('');
  const [builderColumns, setBuilderColumns] = useState([]);
  const [newColInput, setNewColInput] = useState('');
  const [builderLimitToOne, setBuilderLimitToOne] = useState(true);
  const [builderDeadline, setBuilderDeadline] = useState('none');
  const [timeTick, setTimeTick] = useState(Date.now());
  const [showDeadlinePicker, setShowDeadlinePicker] = useState(false);
  const [builderSystemFields, setBuilderSystemFields] = useState({
    name: true,
    afNumber: true,
    arNumber: false,
    phone: false,
    email: false,
    degree: false,
    department: false
  });

  // Active Interactive Table States
  const [selectedTableMessage, setSelectedTableMessage] = useState(null);
  const [showRowEditor, setShowRowEditor] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [rowInputValues, setRowInputValues] = useState({});
  const [showSpreadsheetGrid, setShowSpreadsheetGrid] = useState(false);
  const [showAddColumnModal, setShowAddColumnModal] = useState(false);
  const [newTableColName, setNewTableColName] = useState('');

  useEffect(() => {
    const currentUser = authService.getCurrentUser();
    if (currentUser) {
      authService.getUserProfile(currentUser.uid).then(setUser);
    }

    const unsubscribe = chatService.subscribeToMessages(groupId, (msgs) => {
      setMessages(msgs);
      // Update last read when new messages arrive while in chat
      if (currentUser) {
        chatService.updateLastRead(currentUser.uid, groupId);
        
        // Mark incoming unseen messages from others as seen
        msgs.forEach(msg => {
          if (msg.senderId !== currentUser.uid && !msg.seen && !msg.isDeleted) {
            chatService.markMessageAsSeen(msg.id);
          }
        });
      }
    });

    // Initial update when entering
    if (currentUser) {
      chatService.updateLastRead(currentUser.uid, groupId);
    }

    return () => unsubscribe();
  }, [groupId]);

  useEffect(() => {
    // Keep selectedTableMessage state updated in real-time when new snapshot messages arrive
    if (selectedTableMessage) {
      const updatedMsg = messages.find(m => m.id === selectedTableMessage.id);
      if (updatedMsg) {
        setSelectedTableMessage(updatedMsg);
      }
    }
  }, [messages]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeTick(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const getDeadlineStatus = (deadline) => {
    if (!deadline) return { isExpired: false, label: '' };
    const msLeft = new Date(deadline).getTime() - Date.now();
    if (msLeft <= 0) {
      return { isExpired: true, label: '🚫 Closed (Expired)' };
    }
    const minutes = Math.floor((msLeft / (1000 * 60)) % 60);
    const hours = Math.floor((msLeft / (1000 * 60 * 60)) % 24);
    const days = Math.floor(msLeft / (1000 * 60 * 60 * 24));
    
    let parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0 || (days === 0 && hours === 0)) parts.push(`${minutes}m`);
    
    return { isExpired: false, label: `⏰ Closes in: ${parts.join(' ')}` };
  };

  const handleSend = async () => {
    if (!newMessage.trim() || !user) return;

    if (editingMessage) {
      const msgToEdit = editingMessage;
      setEditingMessage(null);
      const textToEdit = newMessage.trim();
      setNewMessage('');
      try {
        await chatService.editMessage(msgToEdit.id, textToEdit);
      } catch (error) {
        console.error('Error editing message:', error);
        Alert.alert('Error', 'Could not edit message: ' + error.message);
      }
    } else {
      const messageData = {
        text: newMessage.trim(),
        senderId: user.uid,
        senderName: user.name,
        senderRole: user.role,
      };

      const textToPush = newMessage.trim();
      setNewMessage('');

      try {
        await chatService.sendMessage(groupId, messageData);
        
        // Send Push Notifications to other members
        const members = await chatService.getGroupMembers(groupType, relatedId);
        const otherMemberTokens = members
          .filter(m => m.id !== user.uid && (m.pushToken || m.expoPushToken))
          .map(m => m.pushToken || m.expoPushToken);

        if (otherMemberTokens.length > 0) {
          notificationService.sendPushNotification(
            otherMemberTokens,
            `💬 ${groupName}`,
            `${user.name}: ${textToPush}`,
            { screen: 'Chat', groupId, groupName, groupType, relatedId }
          );
        }
      } catch (error) {
        console.error('Error sending message:', error);
      }
    }
  };

  const handlePublishTable = async () => {
    if (!builderTitle.trim()) {
      Alert.alert('Validation Error', 'Please enter a spreadsheet title');
      return;
    }
    const activeSystemFields = SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map(f => f.label);
    const finalColumns = [...activeSystemFields, ...builderColumns.map(c => c.trim())];

    if (finalColumns.length === 0) {
      Alert.alert('Validation Error', 'Please select at least one system field or add a custom column');
      return;
    }

    const durationMsMap = {
      '30m': 30 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '12h': 12 * 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '2d': 2 * 24 * 60 * 60 * 1000,
      '3d': 3 * 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000
    };

    const deadline = builderDeadline !== 'none'
      ? new Date(Date.now() + durationMsMap[builderDeadline]).toISOString()
      : null;

    const tableConfig = {
      title: builderTitle.trim(),
      columns: finalColumns,
      limitToOne: builderLimitToOne,
      creatorId: user.uid,
      deadline: deadline,
      rows: []
    };

    const messageData = {
      text: `📊 Data Table Collection: "${builderTitle.trim()}"`,
      type: 'table',
      senderId: user.uid,
      senderName: user.name,
      senderRole: user.role,
      tableConfig: tableConfig
    };

    try {
      setShowTableBuilder(false);
      // Reset builder states
      setBuilderTitle('');
      setBuilderColumns([]);
      setBuilderSystemFields({
        name: true,
        afNumber: true,
        arNumber: false,
        phone: false,
        email: false,
        degree: false,
        department: false
      });
      setBuilderLimitToOne(true);
      setBuilderDeadline('none');

      await chatService.sendMessage(groupId, messageData);
      
      // Notify other members
      const members = await chatService.getGroupMembers(groupType, relatedId);
      const otherMemberTokens = members
        .filter(m => m.id !== user.uid && (m.pushToken || m.expoPushToken))
        .map(m => m.pushToken || m.expoPushToken);

      if (otherMemberTokens.length > 0) {
        notificationService.sendPushNotification(
          otherMemberTokens,
          `📊 New Data Table in ${groupName}`,
          `${user.name} created table: "${tableConfig.title}"`,
          { screen: 'Chat', groupId, groupName, groupType, relatedId }
        );
      }
    } catch (error) {
      console.error('Error publishing table:', error);
      Alert.alert('Publish Error', 'Could not create table: ' + error.message);
    }
  };

  const handleSaveRowEntry = async () => {
    if (!selectedTableMessage) return;
    
    const deadline = selectedTableMessage.tableConfig?.deadline;
    const isCreator = user?.uid === selectedTableMessage.tableConfig?.creatorId;
    const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
    if (isExpired && !isCreator) {
      Alert.alert('Table Closed', 'This table is closed for submissions.');
      return;
    }

    // Check if at least one field has data
    const hasData = Object.values(rowInputValues).some(v => v && v.trim());
    if (!hasData) {
      Alert.alert('Validation Error', 'Please fill in at least one input field');
      return;
    }

    const messageId = selectedTableMessage.id;
    const currentConfig = { ...selectedTableMessage.tableConfig };
    let rows = [...(currentConfig.rows || [])];

    if (editingRow) {
      // Edit existing row
      rows = rows.map(r => r.id === editingRow.id ? {
        ...r,
        values: { ...r.values, ...rowInputValues },
        updatedAt: new Date().toISOString()
      } : r);
    } else {
      // Add new row
      // Make sure values contains keys for all columns to prevent blank states
      const values = {};
      currentConfig.columns.forEach(col => {
        values[col] = rowInputValues[col] ? rowInputValues[col].trim() : '';
      });

      const newRow = {
        id: `row_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        submittedBy: user.uid,
        submittedByName: user.name,
        values: values,
        createdAt: new Date().toISOString()
      };
      rows.push(newRow);
    }

    const updatedConfig = {
      ...currentConfig,
      rows: rows
    };

    try {
      setShowRowEditor(false);
      setEditingRow(null);
      setRowInputValues({});
      await chatService.updateTableData(messageId, updatedConfig);
    } catch (error) {
      console.error('Error saving row entry:', error);
      Alert.alert('Error', 'Could not save entry: ' + error.message);
    }
  };

  const handleAddTableColumn = async () => {
    if (!newTableColName.trim()) {
      Alert.alert('Validation Error', 'Please enter a column field name');
      return;
    }
    if (!selectedTableMessage) return;

    const messageId = selectedTableMessage.id;
    const columnName = newTableColName.trim();
    const currentConfig = { ...selectedTableMessage.tableConfig };
    const columns = [...(currentConfig.columns || [])];

    if (columns.includes(columnName)) {
      Alert.alert('Validation Error', 'A column field with this name already exists.');
      return;
    }

    columns.push(columnName);
    const updatedConfig = {
      ...currentConfig,
      columns: columns
    };

    try {
      setShowAddColumnModal(false);
      setNewTableColName('');
      await chatService.updateTableData(messageId, updatedConfig);
    } catch (error) {
      console.error('Error adding table column:', error);
      Alert.alert('Error', 'Could not add column: ' + error.message);
    }
  };

  const handleDeleteRow = async (messageId, rowId) => {
    Alert.alert(
      'Delete Row Entry',
      'Are you sure you want to delete this row entry?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const msg = messages.find(m => m.id === messageId);
            if (!msg) return;

            const deadline = msg.tableConfig?.deadline;
            const isCreator = user?.uid === msg.tableConfig?.creatorId;
            const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
            if (isExpired && !isCreator) {
              Alert.alert('Table Closed', 'Cannot delete entries after the deadline has passed.');
              return;
            }

            const currentConfig = { ...msg.tableConfig };
            const rows = (currentConfig.rows || []).filter(r => r.id !== rowId);

            const updatedConfig = {
              ...currentConfig,
              rows: rows
            };

            try {
              await chatService.updateTableData(messageId, updatedConfig);
            } catch (error) {
              Alert.alert('Error', 'Failed to delete row: ' + error.message);
            }
          }
        }
      ]
    );
  };

  const handleExportCSV = async (tableConfig) => {
    try {
      const { title, columns, rows } = tableConfig;
      
      // Create CSV header
      // Escaping columns: Wrap in double quotes, double up any existing double quotes
      const headerRowString = columns.map(col => `"${col.replace(/"/g, '""')}"`).join(',') + '\n';
      
      // Create CSV rows
      const dataRowsStrings = rows.map(row => {
        return columns.map(col => {
          const val = row.values[col] || '';
          return `"${val.replace(/"/g, '""')}"`;
        }).join(',');
      }).join('\n');
      
      const csvContent = headerRowString + dataRowsStrings;
      
      // Define file name
      const sanitizedTitle = title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'table_export';
      const fileUri = `${FileSystem.documentDirectory}${sanitizedTitle}_${Date.now()}.csv`;
      
      // Write to local file system
      await FileSystem.writeAsStringAsync(fileUri, csvContent, {
        encoding: FileSystem.EncodingType.UTF8
      });
      
      // Share with user
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          dialogTitle: `Download ${title}`,
          UTI: 'public.comma-separated-values-text'
        });
      } else {
        Alert.alert('Error', 'Sharing is not available on this device');
      }
    } catch (error) {
      console.error('Error exporting CSV:', error);
      Alert.alert('Export Failed', 'Unable to export CSV: ' + error.message);
    }
  };

  const getGroupInitials = () => {
    if (groupName) {
      return groupName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }
    return 'GP';
  };

  const getSubtitle = () => {
    switch (groupType) {
      case 'faculty': return 'Faculty Hub • Discussion';
      case 'department': return 'Department Circle • Official';
      case 'course': return 'Study Group • Peer Learning';
      default: return 'Active Community';
    }
  };

  const renderRowEditorFields = () => {
    if (!selectedTableMessage || !selectedTableMessage.tableConfig) return null;
    const columns = selectedTableMessage.tableConfig.columns || [];

    return columns.map((col, idx) => {
      const isSystemField = SYSTEM_FIELDS_CONFIG.some(f => f.label === col);
      return (
        <View key={idx} style={styles.editorFieldContainer}>
          <Text style={styles.editorFieldLabel}>
            {col} {isSystemField && <Text style={{ color: '#D4AF37', fontSize: 10 }}> (Autofilled)</Text>}
          </Text>
          <TextInput
            style={[styles.editorTextInput, isSystemField && { backgroundColor: '#F1F5F9', color: '#64748B' }]}
            placeholder={isSystemField ? "No data in system" : `Enter ${col.toLowerCase()}...`}
            placeholderTextColor="#94A3B8"
            value={rowInputValues[col] || ''}
            onChangeText={(val) => setRowInputValues(prev => ({ ...prev, [col]: val }))}
            editable={!isSystemField}
          />
        </View>
      );
    });
  };

  const renderMessage = ({ item }) => {
    const isMe = item.senderId === user?.uid;
    const isLecturer = item.senderRole === 'lecturer';
    const isSpecial = isLecturer || item.senderRole === 'admin';
    const initial = item.senderName ? item.senderName.charAt(0).toUpperCase() : '?';

    if (item.isDeleted) {
      return (
        <View style={[styles.messageWrapper, isMe ? styles.myMessageWrapper : styles.otherMessageWrapper]}>
          <View style={[styles.messageRow, isMe && { flexDirection: 'row-reverse' }]}>
            {!isMe && (
              <View style={[styles.avatar, isSpecial ? styles.specialAvatar : styles.otherAvatar]}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
            )}
            <View style={[styles.messageContent, isMe ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
              {!isMe && (
                <View style={styles.nameRow}>
                  <Text style={[styles.senderName, isLecturer && styles.lecturerName]}>
                    {item.senderName}
                  </Text>
                </View>
              )}
              <View style={[
                styles.messageBubble,
                isMe ? styles.myBubble : styles.otherBubble,
                { backgroundColor: 'rgba(255, 255, 255, 0.05)', borderColor: 'rgba(255, 255, 255, 0.1)', borderWidth: 1 }
              ]}>
                <Text style={[styles.messageText, { color: '#94A3B8', fontStyle: 'italic' }]}>
                  🚫 This message was deleted
                </Text>
              </View>
              <Text style={styles.timeText}>
                {item.createdAt?.toDate 
                  ? item.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : new Date(item.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          </View>
        </View>
      );
    }

    // 1. Interactive Cooperative Spreadsheet Card Interceptor
    if (item.type === 'table') {
      const config = item.tableConfig || {};
      const rows = config.rows || [];
      const columns = config.columns || [];
      const title = config.title || 'Data Table';
      const limitToOne = config.limitToOne || false;
      const creatorId = config.creatorId;

      // Check if current user has already submitted a row in this table
      const userRow = rows.find(r => r.submittedBy === user?.uid);

      const deadlineStatus = getDeadlineStatus(config.deadline);
      const isExpired = deadlineStatus.isExpired;
      const isCreator = user?.uid === creatorId;
      const canModify = !isExpired || isCreator;

      return (
        <View style={styles.tableCardContainer}>
          <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.tableCardHeader}>
            <View style={styles.tableHeaderRow}>
              <View style={styles.tableTitleCol}>
                <Text style={styles.tableCardTypeLabel}>📊 COOPERATIVE SPREADSHEET</Text>
                <Text style={styles.tableCardTitle} numberOfLines={1}>{title}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                {limitToOne && (
                  <View style={[styles.tableLimitBadge, { marginBottom: 4 }]}>
                    <Ionicons name="lock-closed" size={10} color="#D4AF37" style={{ marginRight: 4 }} />
                    <Text style={styles.tableLimitBadgeText}>1/user</Text>
                  </View>
                )}
                {deadlineStatus.label && (
                  <View style={[
                    styles.tableLimitBadge, 
                    { backgroundColor: isExpired ? 'rgba(231, 76, 60, 0.15)' : 'rgba(52, 152, 219, 0.15)', borderColor: isExpired ? 'rgba(231, 76, 60, 0.3)' : 'rgba(52, 152, 219, 0.3)' }
                  ]}>
                    <Ionicons name={isExpired ? "close-circle" : "time-outline"} size={10} color={isExpired ? "#E74C3C" : "#60a5fa"} style={{ marginRight: 4 }} />
                    <Text style={[styles.tableLimitBadgeText, { color: isExpired ? "#E74C3C" : "#60a5fa" }]}>
                      {isExpired ? "Closed" : deadlineStatus.label.replace('⏰ Closes in: ', '')}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </LinearGradient>

          <View style={styles.tableCardBody}>
            {/* Grid stats overview */}
            <View style={styles.tableMetaGrid}>
              <View style={styles.tableMetaCell}>
                <Text style={styles.tableMetaValue}>{columns.length}</Text>
                <Text style={styles.tableMetaLabel}>Fields</Text>
              </View>
              <View style={styles.tableVerticalDivider} />
              <View style={styles.tableMetaCell}>
                <Text style={styles.tableMetaValue}>{rows.length}</Text>
                <Text style={styles.tableMetaLabel}>Entries</Text>
              </View>
              <View style={styles.tableVerticalDivider} />
              <View style={styles.tableMetaCell}>
                <Text style={styles.tableMetaValue} numberOfLines={1}>
                  {item.senderName?.split(' ')[0] || 'Lecturer'}
                </Text>
                <Text style={styles.tableMetaLabel}>Creator</Text>
              </View>
            </View>

            {/* Quick summary of column names */}
            <Text style={styles.tableColumnsTitle}>Fields:</Text>
            <View style={styles.tableColumnsPillsContainer}>
              {columns.map((col, idx) => (
                <View key={idx} style={styles.tableColumnPill}>
                  <Text style={styles.tableColumnPillText}>{col}</Text>
                </View>
              ))}
            </View>

            {/* Status of current user submission */}
            {limitToOne && userRow ? (
              <View style={styles.userStatusBannerSuccess}>
                <Ionicons name="checkmark-circle" size={14} color="#27AE60" />
                <Text style={styles.userStatusBannerTextSuccess} numberOfLines={1}>
                  You submitted: "{Object.values(userRow.values).filter(v => v).slice(0, 2).join(', ')}"
                </Text>
              </View>
            ) : limitToOne ? (
              <View style={styles.userStatusBannerPending}>
                <Ionicons name="information-circle" size={14} color="#D4AF37" />
                <Text style={styles.userStatusBannerTextPending}>
                  Required: Please submit your details.
                </Text>
              </View>
            ) : null}

            {/* Action buttons */}
            <View style={styles.tableActionButtonsRow}>
              <TouchableOpacity 
                style={[styles.tableBtn, styles.tableBtnOutline]} 
                onPress={() => {
                  setSelectedTableMessage(item);
                  setShowSpreadsheetGrid(true);
                }}
              >
                <Ionicons name="eye-outline" size={14} color="#7B1113" style={{ marginRight: 4 }} />
                <Text style={styles.tableBtnTextOutline}>View Sheet</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                disabled={!canModify}
                style={[
                  styles.tableBtn, 
                  canModify ? styles.tableBtnFill : { backgroundColor: '#CBD5E1', borderColor: '#CBD5E1' }
                ]} 
                onPress={() => {
                  if (!canModify) return;
                  setSelectedTableMessage(item);
                  if (limitToOne && userRow) {
                    setEditingRow(userRow);
                    setRowInputValues(userRow.values);
                  } else {
                    setEditingRow(null);
                    // Pre-fill system fields from user profile
                    const initialValues = {};
                    columns.forEach(col => {
                      const sysField = SYSTEM_FIELDS_CONFIG.find(f => f.label === col);
                      if (sysField) {
                        initialValues[col] = sysField.getVal(user);
                      } else {
                        initialValues[col] = '';
                      }
                    });
                    setRowInputValues(initialValues);
                  }
                  setShowRowEditor(true);
                }}
              >
                <Ionicons name={isExpired && !isCreator ? "ban-outline" : (limitToOne && userRow ? "create" : "add-circle")} size={14} color={canModify ? "#FFF" : "#64748B"} style={{ marginRight: 4 }} />
                <Text style={[styles.tableBtnTextFill, !canModify && { color: '#64748B' }]}>
                  {isExpired && !isCreator ? "Closed" : (limitToOne && userRow ? "Edit Row" : "Add Entry")}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Creator actions: Add Column, Delete Table & Download CSV */}
            {user?.uid === creatorId && (
              <View style={styles.tableCreatorSection}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TouchableOpacity 
                    style={[styles.tableCreatorActionBtn, { marginRight: 6 }]}
                    onPress={() => {
                      setSelectedTableMessage(item);
                      setNewTableColName('');
                      setShowAddColumnModal(true);
                    }}
                  >
                    <Ionicons name="add" size={12} color="#7B1113" />
                    <Text style={styles.tableCreatorActionText}>Add Column</Text>
                  </TouchableOpacity>

                  <TouchableOpacity 
                    style={[styles.tableCreatorActionBtn, { borderColor: '#E74C3C' }]}
                    onPress={() => {
                      Alert.alert(
                        'Delete Spreadsheet',
                        'Are you sure you want to delete this spreadsheet?',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { 
                            text: 'Delete', 
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await chatService.deleteMessage(item.id);
                              } catch (err) {
                                Alert.alert('Error', 'Failed to delete table: ' + err.message);
                              }
                            }
                          }
                        ]
                      );
                    }}
                  >
                    <Ionicons name="trash-outline" size={12} color="#E74C3C" />
                    <Text style={[styles.tableCreatorActionText, { color: '#E74C3C' }]}>Delete Table</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity 
                  style={[
                    styles.tableCreatorActionBtn, 
                    { borderColor: '#D4AF37' }
                  ]}
                  onPress={() => handleExportCSV(config)}
                >
                  <Ionicons name="download-outline" size={12} color="#D4AF37" />
                  <Text style={[styles.tableCreatorActionText, { color: '#B8972D' }]}>Download CSV</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      );
    }
    
    // 2. Regular Text Chat Bubble Renderer
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = item.text ? item.text.split(urlRegex) : [];

    return (
      <View style={[styles.messageWrapper, isMe ? styles.myMessageWrapper : styles.otherMessageWrapper]}>
        <View style={[styles.messageRow, isMe && { flexDirection: 'row-reverse' }]}>
          
          {/* Avatar - ONLY rendered for received messages to save space and align cleanly */}
          {!isMe && (
            <View style={[styles.avatar, isSpecial ? styles.specialAvatar : styles.otherAvatar]}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          )}

          <View style={[styles.messageContent, isMe ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
            {/* Sender Name - ONLY rendered for received messages inside group chats */}
            {!isMe && (
              <View style={styles.nameRow}>
                <Text style={[styles.senderName, isLecturer && styles.lecturerName]}>
                  {item.senderName}
                </Text>
                {isSpecial && (
                  <View style={[styles.roleBadge, isLecturer ? styles.lecturerBadge : styles.adminBadge]}>
                    <Text style={styles.roleText}>{item.senderRole?.toUpperCase()}</Text>
                  </View>
                )}
              </View>
            )}

            {/* Asymmetric Chat Bubble with micro-radii details */}
            <TouchableOpacity 
              activeOpacity={isMe ? 0.75 : 1}
              onLongPress={() => {
                if (!isMe) return;
                
                const options = [];
                const canEdit = !item.seen && item.type !== 'table';
                
                if (canEdit) {
                  options.push({
                    text: '✏️ Edit Message',
                    onPress: () => {
                      setEditingMessage(item);
                      setNewMessage(item.text);
                    }
                  });
                }
                
                options.push({
                  text: '🗑 Delete Message',
                  style: 'destructive',
                  onPress: () => {
                    Alert.alert(
                      'Delete Message',
                      'Are you sure you want to delete this message?',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { 
                          text: 'Delete', 
                          style: 'destructive',
                          onPress: async () => {
                            try {
                              await chatService.deleteMessage(item.id);
                            } catch (err) {
                              Alert.alert('Error', 'Failed to delete message: ' + err.message);
                            }
                          }
                        }
                      ]
                    );
                  }
                });

                options.push({
                  text: 'Cancel',
                  style: 'cancel'
                });

                Alert.alert(
                  'Message Options',
                  'Select an action for this message',
                  options
                );
              }}
              style={[
                styles.messageBubble,
                isMe ? styles.myBubble : styles.otherBubble,
                !isMe && isSpecial && styles.specialBubble
              ]}
            >
              <Text style={[styles.messageText, isMe ? styles.myText : styles.otherText]}>
                {parts.map((part, i) => {
                  if (urlRegex.test(part)) {
                    return (
                      <Text 
                        key={i} 
                        style={{ textDecorationLine: 'underline', color: isMe ? '#FFF' : '#2980B9' }}
                        onPress={() => Linking.openURL(part)}
                      >
                        {part}
                      </Text>
                    );
                  }
                  return part;
                })}
              </Text>
            </TouchableOpacity>
            
            {/* Timestamp underneath bubble */}
            <Text style={styles.timeText}>
              {item.createdAt?.toDate 
                ? item.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : new Date(item.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {item.isEdited && ' (edited)'}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const renderEmptyComponent = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIconCircle}>
        <Ionicons name="chatbubbles-outline" size={32} color="#7B1113" />
      </View>
      <Text style={styles.emptyTitle}>Welcome to {groupName}!</Text>
      <Text style={styles.emptySubtitle}>
        This is the start of your discussion workspace. Type a message below to share thoughts, reschedule updates, or study resources.
      </Text>
    </View>
  );

  const renderTableBuilder = () => {
    return (
      <Modal
        visible={showTableBuilder}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowTableBuilder(false)}
      >
        <SafeAreaView style={styles.modalSafeArea}>
          <StatusBar barStyle="dark-content" />
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>📊 Create Data Collection Table</Text>
            <TouchableOpacity onPress={() => setShowTableBuilder(false)}>
              <Ionicons name="close" size={24} color="#1E293B" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalContent}>
            {/* Table Title Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Spreadsheet Title</Text>
              <TextInput
                style={styles.modalTextInput}
                placeholder="e.g. Practical Lab Group A Attendance"
                placeholderTextColor="#94A3B8"
                value={builderTitle}
                onChangeText={setBuilderTitle}
              />
            </View>

            {/* System Autofill Fields (Checkboxes) */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>System Autofill Fields</Text>
              <Text style={styles.helpText}>
                Choose which profile information should be collected automatically and securely from users.
              </Text>
              <View style={styles.systemFieldsGrid}>
                {SYSTEM_FIELDS_CONFIG.map(f => (
                  <TouchableOpacity
                    key={f.key}
                    style={styles.systemFieldCheckbox}
                    activeOpacity={0.7}
                    onPress={() => {
                      setBuilderSystemFields(prev => ({
                        ...prev,
                        [f.key]: !prev[f.key]
                      }));
                    }}
                  >
                    <Ionicons
                      name={builderSystemFields[f.key] ? "checkbox" : "square-outline"}
                      size={18}
                      color={builderSystemFields[f.key] ? "#7B1113" : "#64748B"}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.systemFieldLabel}>{f.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Columns (Fields) Preview */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Columns (Fields) Preview</Text>
              <View style={styles.builderPillsRow}>
                {/* System autofill fields */}
                {SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map((f, idx) => (
                  <View key={`sys-${idx}`} style={[styles.builderPill, { backgroundColor: 'rgba(212, 175, 55, 0.1)', borderColor: 'rgba(212, 175, 55, 0.3)' }]}>
                    <Text style={[styles.builderPillText, { color: '#B8972D' }]}>{f.label} (Auto)</Text>
                  </View>
                ))}

                {/* Custom columns */}
                {builderColumns.map((col, idx) => (
                  <View key={`custom-${idx}`} style={styles.builderPill}>
                    <Text style={styles.builderPillText}>{col}</Text>
                    <TouchableOpacity 
                      style={styles.builderPillDelete}
                      onPress={() => setBuilderColumns(prev => prev.filter((_, i) => i !== idx))}
                    >
                      <Ionicons name="close-circle" size={14} color="#E74C3C" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>

            {/* Dynamic Add Column form */}
            <View style={styles.inputGroup}>
              <View style={styles.addColumnRow}>
                <TextInput
                  style={styles.addColumnInput}
                  placeholder="Add custom column (e.g. Lab Group, Room)..."
                  placeholderTextColor="#94A3B8"
                  value={newColInput}
                  onChangeText={setNewColInput}
                />
                <TouchableOpacity 
                  style={styles.addColumnBtn}
                  onPress={() => {
                    if (!newColInput.trim()) return;
                    const val = newColInput.trim();
                    const activeSysLabels = SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map(f => f.label);
                    if (activeSysLabels.includes(val) || builderColumns.includes(val)) {
                      Alert.alert('Duplicate column', 'This column field already exists');
                      return;
                    }
                    setBuilderColumns(prev => [...prev, val]);
                    setNewColInput('');
                  }}
                >
                  <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.addColumnBtnGradient}>
                    <Ionicons name="add" size={16} color="#FFF" />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>

            {/* Checkbox Options */}
            <View style={styles.switchGroup}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Limit to One Entry per User</Text>
                <Text style={styles.switchHelpText}>
                  Restricts students/staff to submitting exactly one row in this sheet. Recommended for attendance/signups.
                </Text>
              </View>
              <Switch
                value={builderLimitToOne}
                onValueChange={setBuilderLimitToOne}
                trackColor={{ false: '#CBD5E1', true: 'rgba(123, 17, 19, 0.3)' }}
                thumbColor={builderLimitToOne ? '#7B1113' : '#F1F5F9'}
              />
            </View>

            <View style={styles.switchGroup}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>Submission Deadline</Text>
                <Text style={styles.switchHelpText}>
                  Table closes after selected duration. No new entries/edits allowed.
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.pickerTrigger, { width: 140 }]}
                onPress={() => setShowDeadlinePicker(true)}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.pickerText}>
                    {builderDeadline === 'none' ? 'No deadline' : 
                     builderDeadline === '30m' ? '30 Minutes' :
                     builderDeadline === '1h' ? '1 Hour' :
                     builderDeadline === '4h' ? '4 Hours' :
                     builderDeadline === '12h' ? '12 Hours' :
                     builderDeadline === '24h' ? '1 Day' :
                     builderDeadline === '2d' ? '2 Days' :
                     builderDeadline === '3d' ? '3 Days' :
                     builderDeadline === '7d' ? '1 Week' : 'No deadline'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color="#64748B" />
                </View>
              </TouchableOpacity>
            </View>

            {/* Publish Actions */}
            <TouchableOpacity 
              style={styles.modalPublishBtn} 
              activeOpacity={0.8}
              onPress={handlePublishTable}
            >
              <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.modalPublishBtnGradient}>
                <Ionicons name="checkmark-circle" size={16} color="#FFF" style={{ marginRight: 6 }} />
                <Text style={styles.modalPublishBtnText}>Publish to Chat Workspace</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity 
              style={styles.modalCancelBtn}
              onPress={() => setShowTableBuilder(false)}
            >
              <Text style={styles.modalCancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    );
  };

  const renderRowEditor = () => {
    if (!selectedTableMessage) return null;
    const title = selectedTableMessage.tableConfig?.title || 'Data Table';
    
    return (
      <Modal
        visible={showRowEditor}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          setShowRowEditor(false);
          setEditingRow(null);
          setRowInputValues({});
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.centeredModalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle} numberOfLines={1}>
                {editingRow ? `Edit entry in ${title}` : `Add entry to ${title}`}
              </Text>
              <TouchableOpacity 
                onPress={() => {
                  setShowRowEditor(false);
                  setEditingRow(null);
                  setRowInputValues({});
                }}
              >
                <Ionicons name="close" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalCardBody}>
              {renderRowEditorFields()}
            </ScrollView>

            <View style={styles.modalCardFooter}>
              <TouchableOpacity 
                style={styles.modalCardCancelBtn}
                onPress={() => {
                  setShowRowEditor(false);
                  setEditingRow(null);
                  setRowInputValues({});
                }}
              >
                <Text style={styles.modalCardCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.modalCardSubmitBtn}
                onPress={handleSaveRowEntry}
              >
                <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.modalCardSubmitGradient}>
                  <Text style={styles.modalCardSubmitBtnText}>Submit Entry</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  };

  const renderSpreadsheetGrid = () => {
    if (!selectedTableMessage || !selectedTableMessage.tableConfig) return null;
    const { title, columns, rows } = selectedTableMessage.tableConfig;

    const deadline = selectedTableMessage.tableConfig.deadline;
    const isCreator = user?.uid === selectedTableMessage.tableConfig.creatorId;
    const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
    const canEditRow = (row) => row.submittedBy === user?.uid && (!isExpired || isCreator);
    const canDeleteRow = (row) => isCreator || (row.submittedBy === user?.uid && !isExpired);
    
    return (
      <Modal
        visible={showSpreadsheetGrid}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowSpreadsheetGrid(false)}
      >
        <SafeAreaView style={styles.gridModalContainer}>
          <StatusBar barStyle="dark-content" />
          
          {/* Header */}
          <View style={styles.gridModalHeader}>
            <TouchableOpacity 
              style={styles.gridModalCloseBtn}
              onPress={() => setShowSpreadsheetGrid(false)}
            >
              <Ionicons name="close" size={24} color="#1E293B" />
            </TouchableOpacity>
            <View style={styles.gridModalHeaderTitleCol}>
              <Text style={styles.gridModalSubtitle}>COLLABORATIVE SHEET VIEW</Text>
              <Text style={styles.gridModalTitle} numberOfLines={1}>{title}</Text>
            </View>
            
            {user?.uid === selectedTableMessage.tableConfig.creatorId && (
              <TouchableOpacity 
                style={styles.gridModalDownloadBtn}
                onPress={() => handleExportCSV(selectedTableMessage.tableConfig)}
              >
                <Ionicons name="download-outline" size={20} color="#7B1113" />
              </TouchableOpacity>
            )}
          </View>

          {/* Body with horizontal and vertical scrollable spreadsheet grid */}
          <View style={styles.gridModalBody}>
            <View style={styles.gridEntriesCountContainer}>
              <Ionicons name="list" size={14} color="#64748B" />
              <Text style={styles.gridEntriesCountText}>
                {rows.length} total entries • {columns.length} columns
              </Text>
            </View>

            {rows.length === 0 ? (
              <View style={styles.gridEmptyContainer}>
                <Ionicons name="file-tray-outline" size={48} color="#CBD5E1" />
                <Text style={styles.gridEmptyTitle}>No Data Entries Yet</Text>
                <Text style={styles.gridEmptySubtitle}>
                  Tap "Add Entry" in the chat room to submit details to this spreadsheet.
                </Text>
              </View>
            ) : (
              <ScrollView style={styles.gridVerticalScroll}>
                <ScrollView horizontal={true} style={styles.gridHorizontalScroll}>
                  <View style={styles.tableGridContainer}>
                    {/* Header Row */}
                    <View style={styles.gridHeaderRow}>
                      {columns.map((col, cIdx) => (
                        <View key={cIdx} style={[styles.gridHeaderCell, { width: 120 }]}>
                          <Text style={styles.gridHeaderCellText} numberOfLines={1}>
                            {col}
                          </Text>
                        </View>
                      ))}
                      <View style={[styles.gridHeaderCell, { width: 100, backgroundColor: '#FAF7EE' }]}>
                        <Text style={[styles.gridHeaderCellText, { color: '#B8972D' }]} numberOfLines={1}>
                          Submitted By
                        </Text>
                      </View>
                      {/* Manage action column header */}
                      <View style={[styles.gridHeaderCell, { width: 90, backgroundColor: '#FDF2F2' }]}>
                        <Text style={[styles.gridHeaderCellText, { color: '#7B1113' }]} numberOfLines={1}>
                          Actions
                        </Text>
                      </View>
                    </View>

                    {/* Data Rows */}
                    {rows.map((row, rIdx) => {
                      const isMyRow = row.submittedBy === user?.uid;
                      return (
                        <View 
                          key={row.id} 
                          style={[
                            styles.gridDataRow, 
                            isMyRow && styles.gridDataRowMine,
                            rIdx % 2 === 1 && !isMyRow && styles.gridDataRowAlt
                          ]}
                        >
                          {columns.map((col, cIdx) => (
                            <View key={cIdx} style={[styles.gridDataCell, { width: 120 }]}>
                              <Text style={styles.gridDataCellText} numberOfLines={1}>
                                {row.values[col] || '-'}
                              </Text>
                            </View>
                          ))}
                          <View style={[styles.gridDataCell, { width: 100, backgroundColor: 'rgba(212, 175, 55, 0.03)' }]}>
                            <Text style={styles.gridDataCellTextSubmitter} numberOfLines={1}>
                              {row.submittedByName?.split(' ')[0] || 'Student'}
                            </Text>
                          </View>
                          {/* Manage action cell */}
                          <View style={[styles.gridDataCell, { width: 90, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }]}>
                            {canEditRow(row) && (
                              <TouchableOpacity 
                                onPress={() => {
                                  setShowSpreadsheetGrid(false);
                                  setEditingRow(row);
                                  setRowInputValues(row.values);
                                  setShowRowEditor(true);
                                }}
                                style={{ marginRight: 10 }}
                              >
                                <Ionicons name="create-outline" size={16} color="#B8972D" />
                              </TouchableOpacity>
                            )}
                            {canDeleteRow(row) && (
                              <TouchableOpacity 
                                onPress={() => handleDeleteRow(selectedTableMessage.id, row.id)}
                              >
                                <Ionicons name="trash-outline" size={16} color="#7B1113" />
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </ScrollView>
            )}
          </View>
        </SafeAreaView>
      </Modal>
    );
  };

  const renderAddColumnModal = () => {
    if (!selectedTableMessage) return null;
    
    return (
      <Modal
        visible={showAddColumnModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowAddColumnModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.centeredModalOverlay}
        >
          <View style={styles.smallModalCard}>
            <View style={styles.modalCardHeader}>
              <Text style={styles.modalCardTitle}>➕ Add Column Field</Text>
              <TouchableOpacity onPress={() => setShowAddColumnModal(false)}>
                <Ionicons name="close" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.smallModalCardBody}>
              <Text style={styles.smallModalLabel}>New Column Name</Text>
              <TextInput
                style={styles.editorTextInput}
                placeholder="e.g. Email Address, Lab Hours..."
                placeholderTextColor="#94A3B8"
                value={newTableColName}
                onChangeText={setNewTableColName}
                autoFocus={true}
              />
              <Text style={styles.smallModalHelpText}>
                This will append a new field column to the spreadsheet. Existing rows will have blank values for this column until updated.
              </Text>
            </View>

            <View style={styles.modalCardFooter}>
              <TouchableOpacity 
                style={styles.modalCardCancelBtn}
                onPress={() => setShowAddColumnModal(false)}
              >
                <Text style={styles.modalCardCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.modalCardSubmitBtn}
                onPress={handleAddTableColumn}
              >
                <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.modalCardSubmitGradient}>
                  <Text style={styles.modalCardSubmitBtnText}>Add Field</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  };

  const renderDeadlinePicker = () => {
    const options = [
      { key: 'none', label: 'No deadline' },
      { key: '30m', label: '30 Minutes' },
      { key: '1h', label: '1 Hour' },
      { key: '4h', label: '4 Hours' },
      { key: '12h', label: '12 Hours' },
      { key: '24h', label: '1 Day' },
      { key: '2d', label: '2 Days' },
      { key: '3d', label: '3 Days' },
      { key: '7d', label: '1 Week' }
    ];

    return (
      <Modal
        visible={showDeadlinePicker}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowDeadlinePicker(false)}
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerContent}>
            <Text style={styles.pickerTitle}>Select Submission Deadline</Text>
            <ScrollView>
              {options.map(opt => (
                <TouchableOpacity
                  key={opt.key}
                  style={styles.pickerItem}
                  onPress={() => {
                    setBuilderDeadline(opt.key);
                    setShowDeadlinePicker(false);
                  }}
                >
                  <Text style={[
                    styles.pickerItemText,
                    builderDeadline === opt.key && { color: '#7B1113', fontWeight: 'bold' }
                  ]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.pickerCloseBtn}
              onPress={() => setShowDeadlinePicker(false)}
            >
              <Text style={styles.pickerCloseBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      
      {/* Premium Maroon Cohesive Header */}
      <LinearGradient colors={['#7B1113', '#5A0B0D']} style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color="#FFF" />
          </TouchableOpacity>
          
          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerTitle} numberOfLines={1}>{groupName}</Text>
            <Text style={styles.headerSubtitle}>{getSubtitle()}</Text>
          </View>

          {/* Dinamyc Group Initials Badge */}
          <LinearGradient colors={['#D4AF37', '#B8972D']} style={styles.groupBadge}>
            <Text style={styles.groupBadgeText}>{getGroupInitials()}</Text>
          </LinearGradient>
        </View>
      </LinearGradient>

      {/* Messages Feed */}
      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={renderEmptyComponent}
      />

      {/* Floating Pill Input Bar */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <View style={styles.inputFloatingContainer}>
          {editingMessage && (
            <View style={{ 
              backgroundColor: '#FFF8E7', 
              borderWidth: 1,
              borderColor: 'rgba(212, 175, 55, 0.3)',
              borderRadius: 12, 
              paddingHorizontal: 12,
              paddingVertical: 8, 
              marginBottom: 6, 
              flexDirection: 'row', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              elevation: 2,
              shadowColor: '#7B1113',
              shadowOffset: { width: 0, height: 1 },
              shadowOpacity: 0.05,
              shadowRadius: 2,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <Ionicons name="create-outline" size={16} color="#7B1113" style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 12, color: '#7B1113', fontWeight: '600', flex: 1 }} numberOfLines={1}>
                  Editing: "{editingMessage.text}"
                </Text>
              </View>
              <TouchableOpacity onPress={() => { setEditingMessage(null); setNewMessage(''); }}>
                <Ionicons name="close" size={16} color="#7B1113" />
              </TouchableOpacity>
            </View>
          )}
          {/* Overlay Menu for the + Button */}
          {showActionMenu && (
            <View style={styles.actionMenuOverlay}>
              <Text style={styles.actionMenuHeader}>GROUP COLLABORATION TOOLS</Text>
              <TouchableOpacity 
                style={styles.actionMenuItem} 
                onPress={() => {
                  setShowActionMenu(false);
                  setShowTableBuilder(true);
                }}
              >
                <View style={styles.actionIconCircle}>
                  <Ionicons name="table" size={16} color="#FFF" />
                </View>
                <View style={styles.actionMenuTextContainer}>
                  <Text style={styles.actionMenuTitle}>📊 Data Collection Table</Text>
                  <Text style={styles.actionMenuDesc}>Create a collaborative spreadsheet to gather attendance, feedback, index lists, etc.</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputFloatingPill}>
            <TouchableOpacity 
              style={styles.addMediaBtn} 
              activeOpacity={0.7}
              onPress={() => setShowActionMenu(!showActionMenu)}
            >
              <Ionicons 
                name={showActionMenu ? "close-circle" : "add-circle"} 
                size={22} 
                color="#7B1113" 
              />
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Type a message..."
              placeholderTextColor="#94A3B8"
              value={newMessage}
              onChangeText={setNewMessage}
              multiline
            />

            <TouchableOpacity 
              style={[
                styles.sendBtn, 
                newMessage.trim() ? styles.sendBtnActive : styles.sendBtnDisabled
              ]} 
              onPress={handleSend}
              disabled={!newMessage.trim()}
              activeOpacity={0.8}
            >
              {newMessage.trim() ? (
                <LinearGradient 
                  colors={['#D4AF37', '#B8972D']} 
                  style={styles.sendGradient}
                >
                  <Ionicons name="send" size={14} color="#FFF" />
                </LinearGradient>
              ) : (
                <View style={styles.sendGradientDisabled}>
                  <Ionicons name="send" size={14} color="#CBD5E1" />
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Collaboration Modals */}
      {renderTableBuilder()}
      {renderRowEditor()}
      {renderSpreadsheetGrid()}
      {renderAddColumnModal()}
      {renderDeadlinePicker()}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  // Cohesive maroon linear header
  header: {
    paddingTop: StatusBar.currentHeight ? StatusBar.currentHeight + 8 : 45,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleContainer: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  headerTitle: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  headerSubtitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 10,
    marginTop: 1,
    fontWeight: '600',
  },
  groupBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#FFF',
  },
  groupBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
  },
  // Messages List
  listContent: {
    padding: 12,
    paddingBottom: 20,
  },
  messageWrapper: {
    marginBottom: 10,
    width: '100%',
  },
  myMessageWrapper: {
    alignItems: 'flex-end',
  },
  otherMessageWrapper: {
    alignItems: 'flex-start',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    maxWidth: '85%',
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
    marginBottom: 4,
  },
  otherAvatar: {
    backgroundColor: '#E2E8F0',
  },
  specialAvatar: {
    backgroundColor: '#FAF7EE',
    borderWidth: 1,
    borderColor: '#D4AF37',
  },
  avatarText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#7B1113',
  },
  messageContent: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  senderName: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    marginRight: 4,
  },
  lecturerName: {
    color: '#B8860B',
  },
  roleBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 0.5,
  },
  lecturerBadge: {
    backgroundColor: '#FAF7EE',
    borderColor: '#D4AF37',
  },
  adminBadge: {
    backgroundColor: '#FDF2F2',
    borderColor: '#7B1113',
  },
  roleText: {
    fontSize: 7,
    fontWeight: '800',
    color: '#7B1113',
  },
  // Asymmetric bubble tails
  messageBubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  myBubble: {
    backgroundColor: '#7B1113',
    borderBottomRightRadius: 4,
  },
  otherBubble: {
    backgroundColor: '#FFF',
    borderBottomLeftRadius: 4,
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
  },
  specialBubble: {
    backgroundColor: '#FFFDF5',
    borderColor: 'rgba(212, 175, 55, 0.25)',
    borderWidth: 1,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  myText: {
    color: '#FFF',
  },
  otherText: {
    color: '#1E293B',
  },
  timeText: {
    fontSize: 8,
    color: '#94A3B8',
    marginTop: 2,
    marginHorizontal: 4,
  },
  // Floating input styles
  inputFloatingContainer: {
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingBottom: Platform.OS === 'ios' ? 12 : 8,
    paddingTop: 4,
  },
  inputFloatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 22,
    paddingHorizontal: 8,
    height: 44,
    elevation: 3,
    shadowColor: '#7B1113',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  addMediaBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxHeight: 80,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  sendBtnActive: {
    elevation: 2,
  },
  sendBtnDisabled: {
    backgroundColor: '#F1F5F9',
  },
  sendGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendGradientDisabled: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  // Empty State illustration formatting
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    marginTop: 100,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(123, 17, 19, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
  },
  // Floating Action menu overlay styles
  actionMenuOverlay: {
    position: 'absolute',
    bottom: 60,
    left: 12,
    right: 12,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#7B1113',
    elevation: 6,
    shadowColor: '#7B1113',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    zIndex: 1000,
  },
  actionMenuHeader: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1.2,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  actionMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(123, 17, 19, 0.03)',
  },
  actionIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#7B1113',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  actionMenuTextContainer: {
    flex: 1,
  },
  actionMenuTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7B1113',
  },
  actionMenuDesc: {
    fontSize: 9,
    color: '#64748B',
    marginTop: 2,
  },
  // Table Card Styles
  tableCardContainer: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    marginVertical: 8,
    marginHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#7B1113',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
    width: '95%',
    alignSelf: 'center',
  },
  tableCardHeader: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tableTitleCol: {
    flex: 1,
  },
  tableCardTypeLabel: {
    color: '#D4AF37',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  tableCardTitle: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  tableLimitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 0.8,
    borderColor: '#D4AF37',
    marginLeft: 8,
  },
  tableLimitBadgeText: {
    color: '#D4AF37',
    fontSize: 8,
    fontWeight: '800',
    marginLeft: 3,
    textTransform: 'uppercase',
  },
  tableCardBody: {
    padding: 14,
  },
  tableMetaGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#F8F9FA',
    borderRadius: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  tableMetaCell: {
    alignItems: 'center',
    flex: 1,
  },
  tableMetaValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7B1113',
  },
  tableMetaLabel: {
    fontSize: 9,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '600',
  },
  tableVerticalDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
  },
  tableColumnsTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 12,
    marginBottom: 6,
  },
  tableColumnsPillsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  tableColumnPill: {
    backgroundColor: '#F1F5F9',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 6,
    marginBottom: 6,
    borderWidth: 0.5,
    borderColor: '#CBD5E1',
  },
  tableColumnPillText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#475569',
  },
  userStatusBannerSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F8F5',
    borderColor: '#A3E4D7',
    borderWidth: 0.8,
    borderRadius: 8,
    padding: 8,
    marginVertical: 6,
  },
  userStatusBannerTextSuccess: {
    fontSize: 9,
    fontWeight: '600',
    color: '#117A65',
    marginLeft: 6,
    flex: 1,
  },
  userStatusBannerPending: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFDF5',
    borderColor: 'rgba(212, 175, 55, 0.3)',
    borderWidth: 0.8,
    borderRadius: 8,
    padding: 8,
    marginVertical: 6,
  },
  userStatusBannerTextPending: {
    fontSize: 9,
    fontWeight: '600',
    color: '#B8972D',
    marginLeft: 6,
    flex: 1,
  },
  tableActionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  tableBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  tableBtnOutline: {
    borderColor: '#7B1113',
    backgroundColor: 'transparent',
    marginRight: 6,
  },
  tableBtnFill: {
    borderColor: '#7B1113',
    backgroundColor: '#7B1113',
    marginLeft: 6,
  },
  tableBtnTextOutline: {
    color: '#7B1113',
    fontSize: 11,
    fontWeight: '700',
  },
  tableBtnTextFill: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  tableCreatorSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: '#E2E8F0',
  },
  tableCreatorActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: '#E2E8F0',
    borderWidth: 0.8,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tableCreatorActionText: {
    fontSize: 9,
    color: '#7B1113',
    fontWeight: '600',
    marginLeft: 4,
  },
  // Modals Core Layout styles
  modalSafeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFF',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#7B1113',
  },
  modalContent: {
    flex: 1,
    padding: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 8,
  },
  modalTextInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#1E293B',
  },
  builderPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 10,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 8,
    minHeight: 50,
  },
  builderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(123, 17, 19, 0.05)',
    borderWidth: 0.8,
    borderColor: '#7B1113',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 6,
    marginBottom: 6,
  },
  builderPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#7B1113',
  },
  builderPillDelete: {
    marginLeft: 6,
  },
  addColumnRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addColumnInput: {
    flex: 1,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: '#1E293B',
    marginRight: 8,
  },
  addColumnBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    overflow: 'hidden',
  },
  addColumnBtnGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 24,
  },
  switchTextCol: {
    flex: 1,
    marginRight: 12,
  },
  switchLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  switchHelpText: {
    fontSize: 9,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 13,
  },
  modalPublishBtn: {
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 10,
    elevation: 2,
  },
  modalPublishBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  modalPublishBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  modalCancelBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 30,
  },
  modalCancelBtnText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  // Centered Modals (Row Editor, Add Column)
  centeredModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    width: '100%',
    maxHeight: '80%',
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  smallModalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    width: '90%',
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  modalCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
  },
  modalCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#7B1113',
  },
  modalCardBody: {
    padding: 14,
    maxHeight: 250,
  },
  smallModalCardBody: {
    padding: 14,
  },
  smallModalLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 6,
  },
  smallModalHelpText: {
    fontSize: 9,
    color: '#64748B',
    marginTop: 8,
    lineHeight: 13,
  },
  editorFieldContainer: {
    marginBottom: 12,
  },
  editorFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 6,
  },
  editorTextInput: {
    backgroundColor: '#F8F9FA',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: '#1E293B',
  },
  modalCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: 12,
    borderTopWidth: 0.5,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8F9FA',
  },
  modalCardCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginRight: 8,
  },
  modalCardCancelBtnText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  modalCardSubmitBtn: {
    borderRadius: 6,
    overflow: 'hidden',
  },
  modalCardSubmitGradient: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  modalCardSubmitBtnText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '700',
  },
  // Spreadsheet Grid View
  gridModalContainer: {
    flex: 1,
    backgroundColor: '#FFF',
  },
  gridModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  gridModalCloseBtn: {
    padding: 4,
  },
  gridModalHeaderTitleCol: {
    flex: 1,
    marginLeft: 12,
  },
  gridModalSubtitle: {
    fontSize: 8,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1.1,
  },
  gridModalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#7B1113',
    marginTop: 1,
  },
  gridModalDownloadBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(123, 17, 19, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gridModalBody: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  gridEntriesCountContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFF',
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
  },
  gridEntriesCountText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
    marginLeft: 6,
  },
  gridEmptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  gridEmptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
    marginTop: 12,
  },
  gridEmptySubtitle: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 16,
  },
  gridVerticalScroll: {
    flex: 1,
  },
  gridHorizontalScroll: {
    padding: 12,
  },
  tableGridContainer: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    overflow: 'hidden',
  },
  gridHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderBottomWidth: 1.5,
    borderBottomColor: '#CBD5E1',
  },
  gridHeaderCell: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#CBD5E1',
  },
  gridHeaderCellText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#475569',
  },
  gridDataRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  gridDataRowAlt: {
    backgroundColor: '#F8F9FA',
  },
  gridDataRowMine: {
    backgroundColor: '#FFFDF0',
    borderLeftWidth: 3,
    borderLeftColor: '#D4AF37',
  },
  gridDataCell: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  gridDataCellText: {
    fontSize: 10,
    color: '#334155',
    fontWeight: '500',
  },
  gridDataCellTextSubmitter: {
    fontSize: 9,
    color: '#B8972D',
    fontWeight: '700',
  },
  helpText: {
    fontSize: 10,
    color: '#64748B',
    marginBottom: 8,
    lineHeight: 14,
  },
  systemFieldsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  systemFieldCheckbox: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    paddingVertical: 6,
  },
  systemFieldLabel: {
    fontSize: 11,
    color: '#1E293B',
    fontWeight: '500',
  },
  pickerTrigger: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  pickerText: {
    fontSize: 13,
    color: '#1E293B',
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  pickerContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    maxHeight: 450,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 15,
  },
  pickerItem: {
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: '#F1F5F9',
  },
  pickerItemText: {
    fontSize: 14,
    color: '#334155',
  },
  pickerCloseBtn: {
    marginTop: 15,
    padding: 10,
    backgroundColor: '#7B1113',
    borderRadius: 8,
    alignItems: 'center',
  },
  pickerCloseBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 13,
  }
});

export default ChatScreen;
