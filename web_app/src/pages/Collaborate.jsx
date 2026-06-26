import React, { useState, useEffect, useRef, useMemo } from 'react';
import { firestoreService, userService, chatService } from '../services/firestore';
import { authService } from '../services/auth';
import { useNavigate } from 'react-router-dom';
import { 
    FaUsers, FaHashtag, FaPaperPlane, FaArrowLeft, 
    FaUserGraduate, FaChalkboardTeacher, FaLink, FaClock, FaSearch,
    FaEdit, FaTrash
} from 'react-icons/fa';
const SYSTEM_FIELDS_CONFIG = [
    { key: 'name', label: 'Full Name', getVal: (u) => u?.name || u?.displayName || '' },
    { key: 'afNumber', label: 'AF Number', getVal: (u) => u?.afNumber || u?.afNo || u?.indexNo || u?.regNo || '' },
    { key: 'arNumber', label: 'AR Number', getVal: (u) => u?.arNumber || u?.arNo || '' },
    { key: 'phone', label: 'Telephone', getVal: (u) => u?.phone || u?.telephone || '' },
    { key: 'email', label: 'Email', getVal: (u) => u?.email || '' },
    { key: 'degree', label: 'Degree Program', getVal: (u) => u?.degree || u?.degreeProgram || '' },
    { key: 'department', label: 'Department', getVal: (u) => u?.department || u?.departmentName || '' }
];

const Collaborate = () => {
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [groups, setGroups] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [editingMessage, setEditingMessage] = useState(null);
    const [loading, setLoading] = useState(true);
    const messagesContainerRef = useRef(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // all, faculty, department, course
    const [selectedDeptFilter, setSelectedDeptFilter] = useState('all');

    // Reset sub-department filter when shifting primary filter tabs
    useEffect(() => {
        setSelectedDeptFilter('all');
    }, [activeFilter]);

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
                    matchesSecondary = false;
                }
            }

            return matchesSearch && matchesPrimary && matchesSecondary;
        });
    }, [groups, searchQuery, activeFilter, selectedDeptFilter]);

    // Cooperative Spreadsheet states
    const [showTableBuilder, setShowTableBuilder] = useState(false);
    const [builderTitle, setBuilderTitle] = useState('');
    const [builderSystemFields, setBuilderSystemFields] = useState({
        name: true,
        afNumber: true,
        arNumber: false,
        phone: false,
        email: false,
        degree: false,
        department: false
    });
    const [builderColumns, setBuilderColumns] = useState([]);
    const [newColInput, setNewColInput] = useState('');
    const [builderLimitToOne, setBuilderLimitToOne] = useState(true);
    const [builderDeadline, setBuilderDeadline] = useState('none');
    const [timeTick, setTimeTick] = useState(Date.now());

    // Active Interactive Table States
    const [selectedTableMessage, setSelectedTableMessage] = useState(null);
    const [showRowEditor, setShowRowEditor] = useState(false);
    const [editingRow, setEditingRow] = useState(null);
    const [rowInputValues, setRowInputValues] = useState({});
    const [showSpreadsheetGrid, setShowSpreadsheetGrid] = useState(false);
    const [showAddColumnModal, setShowAddColumnModal] = useState(false);
    const [newTableColName, setNewTableColName] = useState('');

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

    useEffect(() => {
        const initChat = async () => {
            const currentUser = authService.auth.currentUser;
            if (!currentUser) {
                navigate('/login');
                return;
            }

            try {
                const profile = await userService.getUserProfile(currentUser.uid);
                setUser(profile);
                const userGroups = await chatService.getGroupsForUser(profile);
                setGroups(userGroups);
                if (userGroups.length > 0) {
                    setSelectedGroup(userGroups[0]);
                }
            } catch (err) {
                console.error("Chat init error:", err);
            } finally {
                setLoading(false);
            }
        };

        initChat();
    }, []);

    useEffect(() => {
        if (selectedGroup) {
            const unsubscribe = chatService.subscribeToMessages(selectedGroup.id, (msgs) => {
                setMessages(msgs);
                scrollToBottom();
                
                // Mark incoming unseen messages from others as seen
                const currentUser = authService.auth.currentUser;
                if (currentUser) {
                    msgs.forEach(msg => {
                        if (msg.senderId !== currentUser.uid && !msg.seen && !msg.isDeleted) {
                            chatService.markMessageAsSeen(msg.id);
                        }
                    });
                }
            });
            return () => unsubscribe();
        }
    }, [selectedGroup]);

    const scrollToBottom = () => {
        setTimeout(() => {
            if (messagesContainerRef.current) {
                messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
            }
        }, 50);
    };

    useEffect(() => {
        // Keep selectedTableMessage state updated in real-time when new snapshot messages arrive
        if (selectedTableMessage) {
            const updatedMsg = messages.find(m => m.id === selectedTableMessage.id);
            if (updatedMsg) {
                setSelectedTableMessage(updatedMsg);
            }
        }
    }, [messages]);

    const handlePublishTable = async () => {
        if (!builderTitle.trim()) {
            alert('Please enter a spreadsheet title');
            return;
        }

        const activeSystemFields = SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map(f => f.label);
        const finalColumns = [...activeSystemFields, ...builderColumns.map(c => c.trim())];

        if (finalColumns.length === 0) {
            alert('Please select at least one system field or add a custom column field');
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

            await chatService.sendMessage(
                selectedGroup.id, 
                messageData, 
                selectedGroup.type, 
                selectedGroup.relatedId, 
                selectedGroup.name
            );
        } catch (error) {
            console.error('Error publishing table:', error);
            alert('Could not create table: ' + error.message);
        }
    };

    const handleSaveRowEntry = async () => {
        if (!selectedTableMessage) return;

        const deadline = selectedTableMessage.tableConfig?.deadline;
        const isCreator = user?.uid === selectedTableMessage.tableConfig?.creatorId;
        const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
        if (isExpired && !isCreator) {
            alert('This table is closed for submissions.');
            return;
        }
        
        // Check if at least one field has data
        const hasData = Object.values(rowInputValues).some(v => v && v.trim());
        if (!hasData) {
            alert('Please fill in at least one input field');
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
            alert('Could not save entry: ' + error.message);
        }
    };

    const handleAddTableColumn = async () => {
        if (!newTableColName.trim()) {
            alert('Please enter a column field name');
            return;
        }
        if (!selectedTableMessage) return;

        const messageId = selectedTableMessage.id;
        const columnName = newTableColName.trim();
        const currentConfig = { ...selectedTableMessage.tableConfig };
        const columns = [...(currentConfig.columns || [])];

        if (columns.includes(columnName)) {
            alert('A column field with this name already exists.');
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
            alert('Could not add column: ' + error.message);
        }
    };

    const handleDeleteRow = async (messageId, rowId) => {
        if (!window.confirm('Are you sure you want to delete this row entry?')) return;

        const msg = messages.find(m => m.id === messageId);
        if (!msg) return;

        const deadline = msg.tableConfig?.deadline;
        const isCreator = user?.uid === msg.tableConfig?.creatorId;
        const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
        if (isExpired && !isCreator) {
            alert('Cannot delete entries after the deadline has passed.');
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
            alert('Failed to delete row: ' + error.message);
        }
    };

    const handleExportCSV = (tableConfig, customRows) => {
        try {
            const { title, columns } = tableConfig;
            const rows = customRows || tableConfig.rows || [];
            
            // Create CSV header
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
            
            // Download as blob
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `${sanitizedTitle}_${Date.now()}.csv`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (error) {
            console.error('Error exporting CSV:', error);
            alert('Unable to export CSV: ' + error.message);
        }
    };

    const handleSendMessage = async (e) => {
        e.preventDefault();
        if (!newMessage.trim() || !selectedGroup || !user) return;

        if (editingMessage) {
            const msgToEdit = editingMessage;
            setEditingMessage(null);
            setNewMessage('');
            try {
                await chatService.editMessage(msgToEdit.id, newMessage.trim());
            } catch (err) {
                console.error("Edit error:", err);
                alert("Failed to edit message: " + err.message);
            }
        } else {
            const messageData = {
                text: newMessage.trim(),
                senderId: user.uid,
                senderName: user.name,
                senderRole: user.role,
            };

            setNewMessage('');
            try {
                await chatService.sendMessage(
                    selectedGroup.id, 
                    messageData, 
                    selectedGroup.type, 
                    selectedGroup.relatedId, 
                    selectedGroup.name
                );
            } catch (err) {
                console.error("Send error:", err);
            }
        }
    };

    const renderMessage = (msg) => {
        const isMe = msg.senderId === user?.uid;

        if (msg.isDeleted) {
            const senderInitial = msg.senderName ? msg.senderName.charAt(0).toUpperCase() : '?';
            return (
                <div key={msg.id} style={{
                    display: 'flex',
                    gap: '12px',
                    marginBottom: '20px',
                    flexDirection: isMe ? 'row-reverse' : 'row',
                    width: '100%'
                }}>
                    {/* Avatar */}
                    <div style={{
                        width: '35px',
                        height: '35px',
                        borderRadius: '50%',
                        backgroundColor: isMe ? 'var(--accent-gold)' : 'rgba(255,255,255,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.9rem',
                        fontWeight: 'bold',
                        color: isMe ? 'var(--primary-maroon)' : 'white',
                        flexShrink: 0,
                        border: '1px solid rgba(255,255,255,0.1)'
                    }}>
                        {senderInitial}
                    </div>

                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isMe ? 'flex-end' : 'flex-start',
                        maxWidth: '70%'
                    }}>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            marginBottom: '4px'
                        }}>
                            <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: isMe ? 'white' : 'var(--accent-gold)' }}>
                                {msg.senderName}
                            </span>
                            <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)' }}>
                                {msg.createdAt?.toDate ? msg.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                        </div>
                        <div className="glass-panel" style={{
                            padding: '10px 15px',
                            borderRadius: isMe ? '15px 2px 15px 15px' : '2px 15px 15px 15px',
                            backgroundColor: 'rgba(255, 255, 255, 0.02)',
                            border: '1px solid rgba(255, 255, 255, 0.05)',
                            wordBreak: 'break-word',
                            fontStyle: 'italic',
                            color: 'rgba(255, 255, 255, 0.4)'
                        }}>
                            <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: '1.4' }}>
                                🚫 This message was deleted
                            </p>
                        </div>
                    </div>
                </div>
            );
        }

        // 1. Cooperative Spreadsheet Card Interceptor
        if (msg.type === 'table') {
            const config = msg.tableConfig || {};
            const rows = config.rows || [];
            const columns = config.columns || [];
            const title = config.title || 'Data Table';
            const limitToOne = config.limitToOne || false;
            const creatorId = config.creatorId;

            // Check if current user has already submitted a row safely
            const userRow = user?.uid && Array.isArray(rows) ? rows.find(r => r && r.submittedBy === user.uid) : null;

            const deadlineStatus = getDeadlineStatus(config.deadline);
            const isExpired = deadlineStatus.isExpired;
            const isCreator = user?.uid === creatorId;
            const canModify = !isExpired || isCreator;

            const senderInitial = msg.senderName ? msg.senderName.charAt(0).toUpperCase() : '?';
            const roleColor = msg.senderRole === 'lecturer' || msg.senderRole === 'admin' ? 'var(--accent-gold)' : 'rgba(255,255,255,0.6)';

            return (
                <div key={msg.id} style={{
                    display: 'flex',
                    gap: '12px',
                    marginBottom: '20px',
                    flexDirection: isMe ? 'row-reverse' : 'row',
                    width: '100%'
                }}>
                    {/* Avatar */}
                    <div style={{
                        width: '35px',
                        height: '35px',
                        borderRadius: '50%',
                        backgroundColor: isMe ? 'var(--accent-gold)' : 'rgba(255,255,255,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.9rem',
                        fontWeight: 'bold',
                        color: isMe ? 'var(--primary-maroon)' : 'white',
                        flexShrink: 0,
                        border: '1px solid rgba(255,255,255,0.1)'
                    }}>
                        {senderInitial}
                    </div>

                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isMe ? 'flex-end' : 'flex-start',
                        maxWidth: '70%',
                        width: '100%'
                    }}>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            marginBottom: '4px'
                        }}>
                            <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: isMe ? 'white' : 'var(--accent-gold)' }}>
                                {msg.senderName}
                            </span>
                            <span style={{ fontSize: '0.65rem', color: roleColor, textTransform: 'capitalize' }}>
                                {msg.senderRole || 'Student'}
                            </span>
                        </div>

                        {/* Card Container */}
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            background: 'rgba(255, 255, 255, 0.03)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: '12px',
                            overflow: 'hidden',
                            width: '100%',
                            maxWidth: '450px',
                            boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
                        }}>
                            {/* Header */}
                            <div style={{
                                background: 'linear-gradient(135deg, var(--primary-maroon), #5A0B0D)',
                                padding: '12px 16px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                borderBottom: '1px solid rgba(255,255,255,0.1)'
                            }}>
                                <div>
                                    <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--accent-gold)', letterSpacing: '0.05em' }}>📊 COOPERATIVE SPREADSHEET</div>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'white', marginTop: 2 }}>{title}</div>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                                    {limitToOne && (
                                        <div style={{
                                            display: 'flex', alignItems: 'center', gap: 4,
                                            background: 'rgba(212, 175, 55, 0.15)', border: '1px solid rgba(212, 175, 55, 0.3)',
                                            borderRadius: '12px', padding: '3px 8px', fontSize: '0.65rem', color: 'var(--accent-gold)'
                                        }}>
                                            🔒 1 entry/user
                                        </div>
                                    )}
                                    {deadlineStatus.label && (
                                        <div style={{
                                            display: 'flex', alignItems: 'center', gap: 4,
                                            background: isExpired ? 'rgba(231, 76, 60, 0.15)' : 'rgba(52, 152, 219, 0.15)',
                                            border: isExpired ? '1px solid rgba(231, 76, 60, 0.3)' : '1px solid rgba(52, 152, 219, 0.3)',
                                            borderRadius: '12px', padding: '3px 8px', fontSize: '0.65rem',
                                            color: isExpired ? '#f87171' : '#60a5fa', fontWeight: 700
                                        }}>
                                            {deadlineStatus.label}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Body */}
                            <div style={{ padding: '14px 16px' }}>
                                <div style={{ display: 'flex', gap: '15px', marginBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '8px' }}>
                                    <div style={{ flex: 1, textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'white' }}>{columns.length}</div>
                                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>Fields</div>
                                    </div>
                                    <div style={{ width: 1, background: 'rgba(255,255,255,0.1)' }} />
                                    <div style={{ flex: 1, textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'white' }}>{rows.length}</div>
                                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>Entries</div>
                                    </div>
                                    <div style={{ width: 1, background: 'rgba(255,255,255,0.1)' }} />
                                    <div style={{ flex: 1, textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'white', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {msg.senderName?.split(' ')[0]}
                                        </div>
                                        <div style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)' }}>Creator</div>
                                    </div>
                                </div>

                                {/* Fields preview */}
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: '6px' }}>Columns:</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '12px' }}>
                                    {columns.map((col, idx) => (
                                        <span key={idx} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.65rem', color: 'rgba(255,255,255,0.8)' }}>
                                            {col}
                                        </span>
                                    ))}
                                </div>

                                {/* Status banner */}
                                {limitToOne && userRow ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.2)', padding: '6px 10px', borderRadius: '6px', fontSize: '0.75rem', color: '#4ade80', marginBottom: '12px' }}>
                                        ✓ You submitted: "{Object.values(userRow.values || {}).filter(v => v).slice(0, 2).join(', ')}"
                                    </div>
                                ) : limitToOne ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.2)', padding: '6px 10px', borderRadius: '6px', fontSize: '0.75rem', color: '#fbbf24', marginBottom: '12px' }}>
                                        ⚠ Submission required: Please submit your details.
                                    </div>
                                ) : null}

                                {/* Action buttons */}
                                <div style={{ display: 'flex', gap: '10px' }}>
                                    <button
                                        onClick={() => {
                                            setSelectedTableMessage(msg);
                                            setShowSpreadsheetGrid(true);
                                        }}
                                        style={{
                                            flex: 1, padding: '8px 12px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                            borderRadius: '6px', color: 'white', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px'
                                        }}
                                    >
                                        View Sheet
                                    </button>
                                    <button
                                        disabled={!canModify}
                                        onClick={() => {
                                            if (!canModify) return;
                                            setSelectedTableMessage(msg);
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
                                        style={{
                                            flex: 1, padding: '8px 12px',
                                            background: canModify ? 'var(--accent-gold)' : '#7f8c8d',
                                            border: 'none',
                                            borderRadius: '6px',
                                            color: canModify ? 'black' : 'rgba(255,255,255,0.6)',
                                            fontSize: '0.75rem', fontWeight: 700,
                                            cursor: canModify ? 'pointer' : 'not-allowed',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
                                            opacity: canModify ? 1 : 0.6
                                        }}
                                    >
                                        {isExpired && !isCreator ? 'Closed' : (limitToOne && userRow ? 'Edit Entry' : 'Add Entry')}
                                    </button>
                                </div>

                                {/* Export / Add Column (Creator only) */}
                                {user?.uid === creatorId && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                                        <div style={{ display: 'flex', gap: '12px' }}>
                                            <button
                                                onClick={() => {
                                                    setSelectedTableMessage(msg);
                                                    setNewTableColName('');
                                                    setShowAddColumnModal(true);
                                                }}
                                                style={{ background: 'none', border: 'none', color: 'var(--accent-gold)', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                                            >
                                                + Add Column
                                            </button>
                                            <button
                                                onClick={async () => {
                                                    if (window.confirm("Are you sure you want to delete this spreadsheet?")) {
                                                        try {
                                                            await chatService.deleteMessage(msg.id);
                                                        } catch (err) {
                                                            alert("Error deleting spreadsheet: " + err.message);
                                                        }
                                                    }
                                                }}
                                                style={{ background: 'none', border: 'none', color: '#e74c3c', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                                            >
                                                🗑 Delete Table
                                            </button>
                                        </div>
                                        <button
                                            onClick={() => handleExportCSV(config)}
                                            style={{ background: 'none', border: 'none', color: '#3498db', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', padding: 0, marginLeft: 'auto' }}
                                        >
                                            📥 Download CSV
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            );
        }
        
        // 2. Regular Text Chat Bubble Renderer
        const isLecturer = msg.senderRole === 'lecturer';
        
        // Basic link detection
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const parts = msg.text ? msg.text.split(urlRegex) : [];

        const senderInitial = msg.senderName ? msg.senderName.charAt(0).toUpperCase() : '?';
        const roleColor = msg.senderRole === 'lecturer' || msg.senderRole === 'admin' ? 'var(--accent-gold)' : 'rgba(255,255,255,0.6)';

        return (
            <div key={msg.id} style={{
                display: 'flex',
                gap: '12px',
                marginBottom: '20px',
                flexDirection: isMe ? 'row-reverse' : 'row',
                width: '100%'
            }}>
                {/* Avatar */}
                <div style={{
                    width: '35px',
                    height: '35px',
                    borderRadius: '50%',
                    backgroundColor: isMe ? 'var(--accent-gold)' : 'rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.9rem',
                    fontWeight: 'bold',
                    color: isMe ? 'var(--primary-maroon)' : 'white',
                    flexShrink: 0,
                    border: '1px solid rgba(255,255,255,0.1)'
                }}>
                    {senderInitial}
                </div>

                <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isMe ? 'flex-end' : 'flex-start',
                    maxWidth: '70%'
                }}>
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        marginBottom: '4px'
                    }}>
                        <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: isMe ? 'white' : 'var(--accent-gold)' }}>
                            {msg.senderName}
                        </span>
                        <span style={{ 
                            fontSize: '0.6rem', 
                            padding: '2px 6px', 
                            borderRadius: '4px', 
                            backgroundColor: 'rgba(255,255,255,0.05)',
                            color: roleColor,
                            fontWeight: 'bold',
                            border: `1px solid ${roleColor}33`
                        }}>
                            {msg.senderRole?.toUpperCase()}
                        </span>
                        <span style={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)' }}>
                            {msg.createdAt?.toDate ? msg.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                            {msg.isEdited && <span style={{ marginLeft: '6px', fontStyle: 'italic', color: 'rgba(255,255,255,0.3)' }}>(edited)</span>}
                        </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexDirection: isMe ? 'row-reverse' : 'row', width: '100%' }}>
                        <div className="glass-panel" style={{
                            padding: '10px 15px',
                            borderRadius: isMe ? '15px 2px 15px 15px' : '2px 15px 15px 15px',
                            backgroundColor: isMe ? 'rgba(212, 175, 55, 0.15)' : 'rgba(255,255,255,0.05)',
                            border: isMe ? '1px solid rgba(212, 175, 55, 0.3)' : '1px solid var(--glass-border)',
                            wordBreak: 'break-word'
                        }}>
                            <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: '1.4' }}>
                                {parts.map((part, i) => 
                                    urlRegex.test(part) ? (
                                        <a key={i} href={part} target="_blank" rel="noopener noreferrer" style={{ color: '#3498db', textDecoration: 'underline' }}>
                                            {part}
                                        </a>
                                    ) : part
                                )}
                            </p>
                        </div>
                        {isMe && (
                            <div style={{ display: 'flex', gap: '6px', opacity: 0.5, flexShrink: 0 }}>
                                {!msg.seen && msg.type !== 'table' && (
                                    <button 
                                        onClick={() => {
                                            setEditingMessage(msg);
                                            setNewMessage(msg.text);
                                        }}
                                        title="Edit message"
                                        style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center' }}
                                        onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-gold)'}
                                        onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.8)'}
                                    >
                                        <FaEdit size={13} />
                                    </button>
                                )}
                                <button 
                                    onClick={async () => {
                                        if (window.confirm("Are you sure you want to delete this message?")) {
                                            try {
                                                await chatService.deleteMessage(msg.id);
                                            } catch (err) {
                                                alert("Error deleting message: " + err.message);
                                            }
                                        }
                                    }}
                                    title="Delete message"
                                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.8)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center' }}
                                    onMouseEnter={e => e.currentTarget.style.color = '#e74c3c'}
                                    onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.8)'}
                                >
                                    <FaTrash size={13} />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
                <div className="loader"></div>
            </div>
        );
    }

    return (
        <div style={{ 
            display: 'grid', 
            gridTemplateColumns: '300px 1fr', 
            height: 'calc(100vh - 120px)',
            gap: '20px',
            maxWidth: '1200px',
            margin: '0 auto',
            padding: '10px'
        }}>
            {/* Sidebar - Group List */}
            <div className="glass-panel" style={{ borderRadius: '20px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ padding: '20px', borderBottom: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.02)' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.2rem' }}>
                        <FaUsers color="var(--accent-gold)" /> Collaborate
                    </h3>
                </div>

                {/* Flat Search and Multi-level Filter controls block */}
                <div style={{ padding: '12px 15px', borderBottom: '1px solid var(--glass-border)', background: 'rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {/* Search Input Bar */}
                    <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '8px', padding: '6px 10px', gap: '8px' }}>
                        <FaSearch size={12} color="var(--accent-gold)" style={{ flexShrink: 0 }} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Search channels, courses..."
                            style={{ background: 'transparent', border: 'none', color: 'white', outline: 'none', fontSize: '0.82rem', width: '100%', fontFamily: 'inherit' }}
                        />
                        {searchQuery && (
                            <button 
                                onClick={() => setSearchQuery('')} 
                                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: '0.75rem', padding: 0, display: 'flex', alignItems: 'center' }}
                            >✕</button>
                        )}
                    </div>

                    {/* Primary Filter Tabs */}
                    <div style={{ display: 'flex', gap: '5px', overflowX: 'auto', paddingBottom: '2px', scrollbarWidth: 'none' }} className="hide-scrollbar">
                        {[
                            { id: 'all', label: 'All Chats' },
                            { id: 'faculty', label: 'Faculty' },
                            { id: 'department', label: 'Depts' },
                            { id: 'course', label: 'Courses' }
                        ].map(chip => {
                            const isActive = activeFilter === chip.id;
                            return (
                                <button
                                    key={chip.id}
                                    onClick={() => setActiveFilter(chip.id)}
                                    style={{
                                        padding: '4px 8px',
                                        borderRadius: '6px',
                                        border: `1px solid ${isActive ? 'rgba(212, 175, 55, 0.4)' : 'rgba(255, 255, 255, 0.08)'}`,
                                        background: isActive ? 'rgba(212, 175, 55, 0.12)' : 'transparent',
                                        color: isActive ? 'var(--accent-gold)' : 'rgba(255, 255, 255, 0.6)',
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    {chip.label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Secondary Dept Dropdown Filter (only if courses or all search active, and depts loaded) */}
                    {(activeFilter === 'course' || (activeFilter === 'all' && searchQuery !== '')) && uniqueDepts.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <select
                                value={selectedDeptFilter}
                                onChange={e => setSelectedDeptFilter(e.target.value)}
                                style={{
                                    width: '100%',
                                    background: 'rgba(255, 255, 255, 0.05)',
                                    border: '1px solid var(--glass-border)',
                                    borderRadius: '6px',
                                    padding: '4px 6px',
                                    color: 'white',
                                    fontSize: '0.75rem',
                                    outline: 'none',
                                    cursor: 'pointer'
                                }}
                            >
                                <option value="all" style={{ color: 'black' }}>All Departments</option>
                                {uniqueDepts.map(dept => (
                                    <option key={dept.id} value={dept.id} style={{ color: 'black' }}>{dept.name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>
                
                <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
                    {filteredGroups.length === 0 ? (
                        <div style={{ padding: '40px 20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '0.85rem' }}>
                            No matching workspaces found
                        </div>
                    ) : (
                        filteredGroups.map(group => (
                            <div 
                                key={group.id}
                                onClick={() => setSelectedGroup(group)}
                                style={{
                                    padding: '15px',
                                    borderRadius: '12px',
                                    marginBottom: '8px',
                                    cursor: 'pointer',
                                    transition: 'all 0.3s',
                                    backgroundColor: selectedGroup?.id === group.id ? 'rgba(212, 175, 55, 0.1)' : 'transparent',
                                    border: selectedGroup?.id === group.id ? '1px solid rgba(212, 175, 55, 0.3)' : '1px solid transparent'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                    <div style={{ 
                                        width: '36px', height: '36px', borderRadius: '10px', 
                                        background: group.type === 'faculty' ? '#e74c3c' : group.type === 'department' ? '#3498db' : '#2ecc71',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white'
                                    }}>
                                        {group.type === 'faculty' ? <FaUserGraduate /> : group.type === 'department' ? <FaChalkboardTeacher /> : <FaHashtag />}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>{group.name}</div>
                                        <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                            {group.type.toUpperCase()} • <FaUsers size={10} /> {group.memberCount || 0}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Chat Window */}
            <div className="glass-panel" style={{ borderRadius: '20px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {selectedGroup ? (
                    <>
                        {/* Chat Header */}
                        <div style={{ padding: '15px 25px', borderBottom: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.02)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <h4 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    {selectedGroup.name}
                                    <span style={{ fontSize: '0.75rem', fontWeight: 'normal', color: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        <FaUsers size={12} /> {selectedGroup.memberCount || 0} members
                                    </span>
                                </h4>
                                <p style={{ margin: 0, fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)' }}>{selectedGroup.description}</p>
                            </div>
                            <button
                                onClick={() => {
                                    setBuilderTitle('');
                                    setBuilderColumns([]);
                                    setBuilderLimitToOne(true);
                                    setShowTableBuilder(true);
                                }}
                                style={{
                                    background: 'rgba(212, 175, 55, 0.12)',
                                    border: '1px solid rgba(212, 175, 55, 0.3)',
                                    borderRadius: '8px',
                                    padding: '6px 12px',
                                    color: 'var(--accent-gold)',
                                    fontSize: '0.8rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    transition: 'background 0.2s',
                                    flexShrink: 0
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.25)'}
                                onMouseLeave={e => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.12)'}
                            >
                                📊 Create Table
                            </button>
                        </div>

                        {/* Messages Area */}
                        <div ref={messagesContainerRef} style={{ flex: 1, overflowY: 'auto', padding: '25px', display: 'flex', flexDirection: 'column' }}>
                            {messages.length === 0 ? (
                                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.3)' }}>
                                    <FaPaperPlane size={40} style={{ marginBottom: '15px' }} />
                                    <p>No messages yet. Start the conversation!</p>
                                </div>
                            ) : (
                                messages.map(msg => renderMessage(msg))
                            )}
                        </div>

                        {/* Input Area */}
                        {editingMessage && (
                            <div style={{
                                padding: '8px 20px',
                                background: 'rgba(212, 175, 55, 0.08)',
                                borderTop: '1px solid rgba(212, 175, 55, 0.2)',
                                borderBottom: '1px solid rgba(212, 175, 55, 0.2)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <span style={{ fontSize: '0.8rem', color: 'var(--accent-gold)' }}>
                                    ✏️ Editing message: <span style={{ color: 'white', fontStyle: 'italic' }}>"{editingMessage.text}"</span>
                                </span>
                                <button type="button" onClick={() => { setEditingMessage(null); setNewMessage(''); }}
                                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: '1rem', display: 'flex', alignItems: 'center' }}>
                                    ✕
                                </button>
                            </div>
                        )}
                        <form onSubmit={handleSendMessage} style={{ padding: '20px', background: 'rgba(255,255,255,0.02)', borderTop: '1px solid var(--glass-border)' }}>
                            <div style={{ display: 'flex', gap: '10px' }}>
                                <input 
                                    type="text" 
                                    value={newMessage}
                                    onChange={(e) => setNewMessage(e.target.value)}
                                    placeholder="Type your message..."
                                    style={{
                                        flex: 1,
                                        background: 'rgba(255,255,255,0.05)',
                                        border: '1px solid var(--glass-border)',
                                        borderRadius: '12px',
                                        padding: '12px 20px',
                                        color: 'white',
                                        outline: 'none'
                                    }}
                                />
                                <button 
                                    type="submit" 
                                    disabled={!newMessage.trim()}
                                    style={{
                                        background: 'var(--accent-gold)',
                                        color: 'black',
                                        border: 'none',
                                        borderRadius: '12px',
                                        width: '48px',
                                        height: '48px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s',
                                        opacity: !newMessage.trim() ? 0.5 : 1
                                    }}
                                >
                                    <FaPaperPlane />
                                </button>
                            </div>
                        </form>
                    </>
                ) : (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.3)' }}>
                        Select a workspace to start chatting
                    </div>
                )}
            </div>

            {/* Table Builder Modal */}
            {showTableBuilder && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
                }}>
                    <div className="glass-panel" style={{
                        width: '90%', maxWidth: '500px', maxHeight: '90vh', overflowY: 'auto', background: '#1b1b1f', border: '1px solid var(--glass-border)',
                        borderRadius: '16px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '15px'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'white' }}>📊 Create Data Collection Table</h3>
                            <button onClick={() => setShowTableBuilder(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: '1.3rem', cursor: 'pointer' }}>✕</button>
                        </div>
                        
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-gold)' }}>Spreadsheet Title</label>
                            <input
                                type="text"
                                placeholder="e.g. Practical Lab Group Attendance"
                                value={builderTitle}
                                onChange={e => setBuilderTitle(e.target.value)}
                                style={{
                                    background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                    borderRadius: '8px', padding: '10px 14px', color: 'white', outline: 'none'
                                }}
                            />
                        </div>

                        {/* System Autofill Checkboxes */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-gold)' }}>System Autofill Fields</label>
                            <p style={{ margin: 0, fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', lineHeight: 1.3 }}>
                                Choose which profile information should be collected automatically and securely from users.
                            </p>
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                                gap: '8px',
                                background: 'rgba(255,255,255,0.02)',
                                border: '1px solid var(--glass-border)',
                                borderRadius: '8px',
                                padding: '12px'
                            }}>
                                {SYSTEM_FIELDS_CONFIG.map(f => (
                                    <label key={f.key} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', color: 'white', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={!!builderSystemFields[f.key]}
                                            onChange={e => setBuilderSystemFields(prev => ({ ...prev, [f.key]: e.target.checked }))}
                                            style={{ cursor: 'pointer', accentColor: 'var(--accent-gold)' }}
                                        />
                                        {f.label}
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-gold)' }}>Columns (Fields) Preview</label>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', minHeight: '30px' }}>
                                {/* System Columns Preview (Read-only tags) */}
                                {SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map((f, idx) => (
                                    <span key={`sys-${idx}`} style={{
                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                        background: 'rgba(212, 175, 55, 0.08)', border: '1px solid rgba(212, 175, 55, 0.25)',
                                        padding: '4px 10px', borderRadius: '6px', fontSize: '0.75rem', color: 'var(--accent-gold)'
                                    }}>
                                        {f.label} <span style={{ fontSize: '0.6rem', opacity: 0.7 }}>(Auto)</span>
                                    </span>
                                ))}

                                {/* Custom Columns */}
                                {builderColumns.map((col, idx) => (
                                    <span key={`custom-${idx}`} style={{
                                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                                        background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                                        padding: '4px 10px', borderRadius: '6px', fontSize: '0.75rem', color: 'white'
                                    }}>
                                        {col}
                                        <button 
                                            onClick={() => setBuilderColumns(prev => prev.filter((_, i) => i !== idx))}
                                            style={{ background: 'none', border: 'none', color: 'var(--accent-gold)', cursor: 'pointer', padding: 0 }}
                                        >✕</button>
                                    </span>
                                ))}
                            </div>
                            
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <input
                                    type="text"
                                    placeholder="Add custom column (e.g. Lab Group, Room)..."
                                    value={newColInput}
                                    onChange={e => setNewColInput(e.target.value)}
                                    style={{
                                        flex: 1, background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                        borderRadius: '8px', padding: '8px 12px', color: 'white', outline: 'none', fontSize: '0.8rem'
                                    }}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            const val = newColInput.trim();
                                            if (!val) return;
                                            const activeSysLabels = SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map(f => f.label);
                                            if (activeSysLabels.includes(val) || builderColumns.includes(val)) {
                                                alert('This column field already exists');
                                                return;
                                            }
                                            setBuilderColumns(prev => [...prev, val]);
                                            setNewColInput('');
                                        }
                                    }}
                                />
                                <button
                                    onClick={() => {
                                        const val = newColInput.trim();
                                        if (!val) return;
                                        const activeSysLabels = SYSTEM_FIELDS_CONFIG.filter(f => builderSystemFields[f.key]).map(f => f.label);
                                        if (activeSysLabels.includes(val) || builderColumns.includes(val)) {
                                            alert('This column field already exists');
                                            return;
                                        }
                                        setBuilderColumns(prev => [...prev, val]);
                                        setNewColInput('');
                                    }}
                                    style={{
                                        padding: '8px 16px', background: 'var(--accent-gold)', border: 'none',
                                        borderRadius: '8px', color: 'black', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer'
                                    }}
                                >
                                    + Add
                                </button>
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                            <div>
                                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'white' }}>Limit to One Entry per User</div>
                                <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)' }}>Restricts members to submitting exactly one row.</div>
                            </div>
                            <input
                                type="checkbox"
                                checked={builderLimitToOne}
                                onChange={e => setBuilderLimitToOne(e.target.checked)}
                                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent-gold)' }}
                            />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                            <div>
                                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'white' }}>Submission Deadline</div>
                                <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)' }}>After this time, table will be closed for new submissions.</div>
                            </div>
                            <select
                                value={builderDeadline}
                                onChange={e => setBuilderDeadline(e.target.value)}
                                style={{
                                    background: 'rgba(255, 255, 255, 0.05)',
                                    border: '1px solid var(--glass-border)',
                                    borderRadius: '6px',
                                    padding: '6px 10px',
                                    color: 'white',
                                    fontSize: '0.8rem',
                                    outline: 'none',
                                    cursor: 'pointer'
                                }}
                            >
                                <option value="none" style={{ color: 'black' }}>No deadline</option>
                                <option value="30m" style={{ color: 'black' }}>30 Minutes</option>
                                <option value="1h" style={{ color: 'black' }}>1 Hour</option>
                                <option value="4h" style={{ color: 'black' }}>4 Hours</option>
                                <option value="12h" style={{ color: 'black' }}>12 Hours</option>
                                <option value="24h" style={{ color: 'black' }}>1 Day</option>
                                <option value="2d" style={{ color: 'black' }}>2 Days</option>
                                <option value="3d" style={{ color: 'black' }}>3 Days</option>
                                <option value="7d" style={{ color: 'black' }}>1 Week</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                            <button
                                onClick={() => setShowTableBuilder(false)}
                                style={{
                                    flex: 1, padding: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                    borderRadius: '8px', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handlePublishTable}
                                style={{
                                    flex: 1, padding: '10px', background: 'var(--accent-gold)', border: 'none',
                                    borderRadius: '8px', color: 'black', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Publish Table
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Row Editor Modal */}
            {showRowEditor && selectedTableMessage && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
                }}>
                    <div className="glass-panel" style={{
                        width: '90%', maxWidth: '450px', background: '#1b1b1f', border: '1px solid var(--glass-border)',
                        borderRadius: '16px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '15px'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'white' }}>
                                {editingRow ? `Edit entry in ${selectedTableMessage.tableConfig.title}` : `Add entry to ${selectedTableMessage.tableConfig.title}`}
                            </h3>
                            <button onClick={() => { setShowRowEditor(false); setEditingRow(null); setRowInputValues({}); }} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: '1.3rem', cursor: 'pointer' }}>✕</button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '300px', overflowY: 'auto', paddingRight: '4px' }}>
                            {selectedTableMessage.tableConfig.columns.map((col, idx) => {
                                const isSystemField = SYSTEM_FIELDS_CONFIG.some(f => f.label === col);
                                return (
                                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-gold)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span>{col}</span>
                                            {isSystemField && (
                                                <span style={{ fontSize: '0.65rem', color: 'var(--accent-gold)', background: 'rgba(212, 175, 55, 0.15)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                                                    Autofilled
                                                </span>
                                            )}
                                        </label>
                                        <input
                                            type="text"
                                            placeholder={isSystemField ? `No data found in system` : `Enter ${col.toLowerCase()}...`}
                                            value={rowInputValues[col] || ''}
                                            onChange={e => setRowInputValues(prev => ({ ...prev, [col]: e.target.value }))}
                                            disabled={isSystemField}
                                            style={{
                                                background: isSystemField ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.05)',
                                                border: isSystemField ? '1px solid rgba(255,255,255,0.05)' : '1px solid var(--glass-border)',
                                                borderRadius: '8px',
                                                padding: '8px 12px',
                                                color: isSystemField ? 'rgba(255,255,255,0.5)' : 'white',
                                                outline: 'none',
                                                fontSize: '0.85rem',
                                                cursor: isSystemField ? 'not-allowed' : 'text'
                                            }}
                                        />
                                    </div>
                                );
                            })}
                        </div>

                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                            <button
                                onClick={() => { setShowRowEditor(false); setEditingRow(null); setRowInputValues({}); }}
                                style={{
                                    flex: 1, padding: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                    borderRadius: '8px', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleSaveRowEntry}
                                style={{
                                    flex: 1, padding: '10px', background: 'var(--accent-gold)', border: 'none',
                                    borderRadius: '8px', color: 'black', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Submit Entry
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Spreadsheet Grid Modal */}
            {showSpreadsheetGrid && selectedTableMessage && (() => {
                const isPrivileged = user?.uid === selectedTableMessage.tableConfig.creatorId || user?.role === 'lecturer' || user?.role === 'admin';
                const visibleRows = isPrivileged 
                    ? (selectedTableMessage.tableConfig.rows || [])
                    : (selectedTableMessage.tableConfig.rows || []).filter(r => r.submittedBy === user?.uid);

                const deadline = selectedTableMessage.tableConfig.deadline;
                const isCreator = user?.uid === selectedTableMessage.tableConfig.creatorId;
                const isExpired = deadline && (new Date(deadline).getTime() < Date.now());
                const canEditRow = (row) => row.submittedBy === user?.uid && (!isExpired || isCreator);
                const canDeleteRow = (row) => isCreator || (row.submittedBy === user?.uid && !isExpired);

                return (
                    <div style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                        background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
                    }}>
                        <div className="glass-panel" style={{
                            width: '95%', maxWidth: '850px', height: '85vh', background: '#1b1b1f', border: '1px solid var(--glass-border)',
                            borderRadius: '16px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '15px'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '12px' }}>
                                <div>
                                    <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--accent-gold)' }}>COLLABORATIVE SPREADSHEET VIEW</div>
                                    <h3 style={{ margin: '2px 0 0 0', fontSize: '1.2rem', color: 'white' }}>{selectedTableMessage.tableConfig.title}</h3>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                    <button
                                        onClick={() => handleExportCSV(selectedTableMessage.tableConfig, visibleRows)}
                                        style={{
                                            background: 'rgba(52, 152, 219, 0.12)', border: '1px solid rgba(52, 152, 219, 0.3)',
                                            borderRadius: '8px', padding: '6px 12px', color: '#3498db', fontSize: '0.8rem',
                                            fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
                                        }}
                                    >
                                        📥 Download CSV
                                    </button>
                                    <button onClick={() => setShowSpreadsheetGrid(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: '1.3rem', cursor: 'pointer' }}>✕</button>
                                </div>
                            </div>

                            <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.5)', display: 'flex', gap: '15px', alignItems: 'center' }}>
                                <span>📋 {selectedTableMessage.tableConfig.columns.length} Columns</span>
                                <span>•</span>
                                <span>📝 {selectedTableMessage.tableConfig.rows.length} total entries</span>
                                {!isPrivileged && (
                                    <>
                                        <span>•</span>
                                        <span style={{
                                            color: 'var(--accent-gold)',
                                            background: 'rgba(212, 175, 55, 0.12)',
                                            border: '1px solid rgba(212, 175, 55, 0.25)',
                                            padding: '2px 8px',
                                            borderRadius: '4px',
                                            fontSize: '0.7rem',
                                            fontWeight: 700
                                        }}>
                                            🔒 Showing your entry only
                                        </span>
                                    </>
                                )}
                            </div>

                            {/* Scrollable Table */}
                            <div style={{ flex: 1, overflow: 'auto', border: '1px solid var(--glass-border)', borderRadius: '8px' }}>
                                {visibleRows.length === 0 ? (
                                    <div style={{ padding: '60px 20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)' }}>
                                        <div style={{ fontSize: '2rem', marginBottom: '10px' }}>📁</div>
                                        <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>No Data Entries Yet</div>
                                        <div style={{ fontSize: '0.8rem', marginTop: 4 }}>
                                            {!isPrivileged 
                                                ? "You haven't submitted an entry yet. Click \"Add Entry\" in the chat to submit details."
                                                : "Click \"Add Entry\" in the chat to submit details."
                                            }
                                        </div>
                                    </div>
                                ) : (
                                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '600px' }}>
                                        <thead>
                                            <tr style={{ background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                                                {selectedTableMessage.tableConfig.columns.map((col, idx) => (
                                                    <th key={idx} style={{ padding: '10px 15px', fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent-gold)' }}>{col}</th>
                                                ))}
                                                <th style={{ padding: '10px 15px', fontSize: '0.8rem', fontWeight: 700, color: 'rgba(255,255,255,0.6)', width: '120px' }}>Submitted By</th>
                                                <th style={{ padding: '10px 15px', fontSize: '0.8rem', fontWeight: 700, color: '#f87171', width: '160px', textAlign: 'right' }}>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {visibleRows.map((row, rIdx) => {
                                                const isMyRow = row.submittedBy === user?.uid;
                                                return (
                                                    <tr key={row.id} style={{
                                                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                                                        background: isMyRow ? 'rgba(212, 175, 55, 0.04)' : rIdx % 2 === 1 ? 'rgba(255,255,255,0.01)' : 'transparent',
                                                        fontSize: '0.85rem'
                                                    }}>
                                                        {selectedTableMessage.tableConfig.columns.map((col, cIdx) => (
                                                            <td key={cIdx} style={{ padding: '10px 15px', color: 'white' }}>{row.values[col] || '-'}</td>
                                                        ))}
                                                        <td style={{ padding: '10px 15px', color: 'rgba(255,255,255,0.6)', fontSize: '0.75rem' }}>{row.submittedByName || 'Student'}</td>
                                                        <td style={{ padding: '10px 15px', textAlign: 'right' }}>
                                                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                                                                {canEditRow(row) && (
                                                                    <button
                                                                        onClick={() => {
                                                                            setEditingRow(row);
                                                                            setRowInputValues(row.values);
                                                                            setShowRowEditor(true);
                                                                        }}
                                                                        style={{
                                                                            background: 'none', border: 'none', color: 'var(--accent-gold)', fontSize: '0.8rem',
                                                                            cursor: 'pointer', padding: '4px 8px', borderRadius: '4px'
                                                                        }}
                                                                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.1)'}
                                                                        onMouseLeave={e => e.currentTarget.style.background = 'none'}
                                                                    >
                                                                        ✏️ Edit
                                                                    </button>
                                                                )}
                                                                {canDeleteRow(row) && (
                                                                    <button
                                                                        onClick={() => handleDeleteRow(selectedTableMessage.id, row.id)}
                                                                        style={{
                                                                            background: 'none', border: 'none', color: '#f87171', fontSize: '0.8rem',
                                                                            cursor: 'pointer', padding: '4px 8px', borderRadius: '4px'
                                                                        }}
                                                                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(248, 113, 113, 0.1)'}
                                                                        onMouseLeave={e => e.currentTarget.style.background = 'none'}
                                                                    >
                                                                        ✕ Delete
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                                <button
                                    onClick={() => setShowSpreadsheetGrid(false)}
                                    style={{
                                        padding: '10px 24px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                        borderRadius: '8px', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem'
                                    }}
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Add Column Modal */}
            {showAddColumnModal && selectedTableMessage && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
                }}>
                    <div className="glass-panel" style={{
                        width: '90%', maxWidth: '400px', background: '#1b1b1f', border: '1px solid var(--glass-border)',
                        borderRadius: '16px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '15px'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'white' }}>➕ Add Column Field</h3>
                            <button onClick={() => setShowAddColumnModal(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: '1.3rem', cursor: 'pointer' }}>✕</button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-gold)' }}>New Column Name</label>
                            <input
                                type="text"
                                placeholder="e.g. Email Address, Lab Hours..."
                                value={newTableColName}
                                onChange={e => setNewTableColName(e.target.value)}
                                style={{
                                    background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                    borderRadius: '8px', padding: '8px 12px', color: 'white', outline: 'none', fontSize: '0.85rem'
                                }}
                                autoFocus
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddTableColumn();
                                    }
                                }}
                            />
                            <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', marginTop: '4px', lineHeight: 1.4 }}>
                                This will append a new field column to the spreadsheet. Existing rows will have blank values for this column.
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                            <button
                                onClick={() => setShowAddColumnModal(false)}
                                style={{
                                    flex: 1, padding: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)',
                                    borderRadius: '8px', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAddTableColumn}
                                style={{
                                    flex: 1, padding: '10px', background: 'var(--accent-gold)', border: 'none',
                                    borderRadius: '8px', color: 'black', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem'
                                }}
                            >
                                Add Field
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Collaborate;
