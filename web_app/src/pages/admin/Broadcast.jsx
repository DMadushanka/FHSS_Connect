import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { broadcastNotification, miscService } from '../../services/firestore';
import { FaArrowLeft, FaBullhorn, FaCheckCircle, FaExclamationTriangle, FaSpinner, FaInfoCircle } from 'react-icons/fa';

const Broadcast = () => {
    const navigate = useNavigate();
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [targetRole, setTargetRole] = useState('all'); // all, student, lecturer, admin
    const [selectedDept, setSelectedDept] = useState('all');
    const [departments, setDepartments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [fetchingDepts, setFetchingDepts] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    useEffect(() => {
        loadDepts();
    }, []);

    const loadDepts = async () => {
        try {
            const data = await miscService.getDepartments();
            setDepartments(data || []);
        } catch (e) {
            console.warn('Failed to load depts', e);
        } finally {
            setFetchingDepts(false);
        }
    };

    const handleSend = async (e) => {
        e.preventDefault();
        setError('');
        setSuccess('');

        if (!title.trim() || !body.trim()) {
            setError('Please provide both a title and message body.');
            return;
        }

        const confirmMsg = `Are you sure you want to send this broadcast to ${
            targetRole === 'all' ? 'everyone' : targetRole + 's'
        } in ${
            selectedDept === 'all' ? 'all departments' : 'the selected department'
        }?`;

        if (!window.confirm(confirmMsg)) return;

        setLoading(true);
        try {
            const successVal = await broadcastNotification({
                title: title.trim(),
                body: body.trim(),
                forRole: targetRole === 'all' ? null : targetRole,
                departmentId: selectedDept === 'all' ? null : selectedDept,
                data: { type: 'broadcast', screen: 'Notifications' }
            });

            if (successVal) {
                setSuccess('Broadcast message and push notifications sent successfully!');
                setTitle('');
                setBody('');
            } else {
                throw new Error('Broadcast failed');
            }
        } catch (err) {
            console.error(err);
            setError('Failed to send broadcast. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="admin-container" style={{ maxWidth: '800px', margin: '40px auto', padding: '0 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '30px' }}>
                <button
                    onClick={() => navigate('/admin')}
                    className="btn-glass"
                    style={{ padding: '10px', borderRadius: '50%', width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                    <FaArrowLeft />
                </button>
                <h1 style={{ color: 'var(--accent-gold)', margin: 0 }}>Global Admin Broadcast</h1>
            </div>

            <form onSubmit={handleSend} className="glass-panel" style={{ padding: '30px', marginBottom: '30px' }}>
                <h3 style={{ marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <FaBullhorn style={{ color: 'var(--accent-gold)' }} /> Send Broadcast Notification
                </h3>
                <p style={{ color: '#aaa', fontSize: '0.9rem', marginBottom: '25px' }}>
                    Broadcast real-time push notifications and in-app message alerts directly to selected audience segments.
                </p>

                {/* Audience Settings */}
                <div style={{ marginBottom: '25px', backgroundColor: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <h4 style={{ color: 'var(--accent-gold)', marginTop: 0, marginBottom: '15px' }}>1. Audience Settings</h4>
                    
                    <div style={{ marginBottom: '20px' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: '#ccc', marginBottom: '8px', fontWeight: 'bold' }}>Target Role</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                            {['all', 'student', 'lecturer', 'admin'].map(role => (
                                <button
                                    key={role}
                                    type="button"
                                    onClick={() => setTargetRole(role)}
                                    style={{
                                        padding: '8px 16px',
                                        borderRadius: '20px',
                                        border: '1px solid rgba(212, 175, 55, 0.3)',
                                        background: targetRole === role ? 'var(--accent-gold)' : 'transparent',
                                        color: targetRole === role ? 'var(--primary-maroon)' : '#eee',
                                        fontWeight: 'bold',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s ease',
                                        textTransform: 'capitalize'
                                    }}
                                >
                                    {role === 'all' ? 'Everyone' : role + 's'}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: '#ccc', marginBottom: '8px', fontWeight: 'bold' }}>Target Department</label>
                        {fetchingDepts ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#aaa' }}>
                                <FaSpinner className="spin" /> Loading departments...
                            </div>
                        ) : (
                            <select
                                value={selectedDept}
                                onChange={(e) => setSelectedDept(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '12px',
                                    borderRadius: '8px',
                                    backgroundColor: 'rgba(0,0,0,0.2)',
                                    color: '#fff',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    fontSize: '0.95rem',
                                    outline: 'none'
                                }}
                            >
                                <option value="all">All Departments</option>
                                {departments.map(dept => (
                                    <option key={dept.id} value={dept.id}>{dept.name}</option>
                                ))}
                            </select>
                        )}
                    </div>
                </div>

                {/* Compose Message */}
                <div style={{ marginBottom: '25px', backgroundColor: 'rgba(255,255,255,0.02)', padding: '20px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <h4 style={{ color: 'var(--accent-gold)', marginTop: 0, marginBottom: '15px' }}>2. Compose Message</h4>

                    <div style={{ marginBottom: '20px' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: '#ccc', marginBottom: '8px', fontWeight: 'bold' }}>Notification Title</label>
                        <input
                            type="text"
                            placeholder="e.g., Timetable Change, Urgent Announcement"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '12px',
                                borderRadius: '8px',
                                backgroundColor: 'rgba(0,0,0,0.2)',
                                color: '#fff',
                                border: '1px solid rgba(255,255,255,0.1)',
                                fontSize: '0.95rem',
                                outline: 'none'
                            }}
                            maxLength={80}
                            required
                        />
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', color: '#ccc', marginBottom: '8px', fontWeight: 'bold' }}>Message Body</label>
                        <textarea
                            placeholder="Type your announcement here..."
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '12px',
                                borderRadius: '8px',
                                backgroundColor: 'rgba(0,0,0,0.2)',
                                color: '#fff',
                                border: '1px solid rgba(255,255,255,0.1)',
                                fontSize: '0.95rem',
                                outline: 'none',
                                minHeight: '120px',
                                resize: 'vertical'
                            }}
                            maxLength={250}
                            required
                        />
                    </div>
                </div>

                {error && (
                    <div style={{ marginBottom: '20px', padding: '15px', borderRadius: '8px', backgroundColor: 'rgba(231, 76, 60, 0.1)', color: '#e74c3c', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <FaExclamationTriangle /> {error}
                    </div>
                )}

                {success && (
                    <div style={{ marginBottom: '20px', padding: '15px', borderRadius: '8px', backgroundColor: 'rgba(46, 204, 113, 0.1)', color: '#2ecc71', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <FaCheckCircle /> {success}
                    </div>
                )}

                {/* Preview Banner */}
                <div style={{ display: 'flex', gap: '10px', backgroundColor: 'rgba(52, 152, 219, 0.08)', border: '1px solid rgba(52, 152, 219, 0.2)', padding: '15px', borderRadius: '8px', marginBottom: '25px', color: '#ccc', fontSize: '0.85rem' }}>
                    <FaInfoCircle style={{ fontSize: '1.2rem', color: '#3498db', flexShrink: 0 }} />
                    <div>
                        <strong>Real-time push delivery enabled:</strong> This announcement will immediately trigger a push notification banner on the mobile devices of matching users, and also append directly to their notification trays.
                    </div>
                </div>

                <button
                    type="submit"
                    className="btn-glass"
                    style={{
                        width: '100%',
                        padding: '15px',
                        background: 'var(--accent-gold)',
                        color: 'var(--primary-maroon)',
                        fontWeight: 'bold',
                        fontSize: '1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        cursor: 'pointer'
                    }}
                    disabled={loading}
                >
                    {loading ? (
                        <>
                            <FaSpinner className="spin" /> Sending Broadcast...
                        </>
                    ) : (
                        <>
                            <FaBullhorn /> Dispatch Broadcast
                        </>
                    )}
                </button>
            </form>
        </div>
    );
};

export default Broadcast;
