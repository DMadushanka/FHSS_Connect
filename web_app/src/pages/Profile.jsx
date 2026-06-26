import React, { useEffect, useState } from 'react';
import { authService } from '../services/auth';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useNavigate } from 'react-router-dom';
import { FaUser, FaEnvelope, FaPhone, FaBuilding, FaUserTag, FaSignOutAlt, FaCalendarAlt, FaGraduationCap, FaQrcode, FaCopy, FaCheck, FaTimes } from 'react-icons/fa';
import { QRCodeCanvas } from 'qrcode.react';

const Profile = () => {
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [showQRModal, setShowQRModal] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        const unsubscribe = authService.onAuthStateChanged(async (currentUser) => {
            if (currentUser) {
                try {
                    const docRef = doc(db, 'users', currentUser.uid);
                    const docSnap = await getDoc(docRef);
                    if (docSnap.exists()) {
                        setUser({
                            ...currentUser,
                            ...docSnap.data()
                        });
                    } else {
                        setUser(currentUser);
                    }
                } catch (error) {
                    console.error("Error fetching user data:", error);
                    setUser(currentUser);
                }
            } else {
                navigate('/login');
            }
            setLoading(false);
        });

        return () => {
            window.removeEventListener('resize', handleResize);
            unsubscribe();
        };
    }, [navigate]);

    const handleLogout = async () => {
        try {
            await authService.signOut();
            navigate('/login');
        } catch (error) {
            console.error("Logout error:", error);
        }
    };

    const handleCopyCode = async () => {
        if (user?.uid) {
            try {
                await navigator.clipboard.writeText(user.uid);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            } catch (err) {
                console.error("Failed to copy text: ", err);
            }
        }
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', color: 'var(--accent-gold)' }}>
                <h3>Loading Profile...</h3>
            </div>
        );
    }

    const getInitials = (name, email) => {
        if (!name) {
            if (email) return email.charAt(0).toUpperCase();
            return 'U';
        }
        return name.split(' ').map(n => n[0]).join('').toUpperCase();
    };

    return (
        <div style={{ maxWidth: '800px', margin: '0 auto', padding: isMobile ? '10px' : '20px' }}>
            <h2 style={{ marginBottom: isMobile ? '20px' : '30px', color: 'var(--accent-gold)', textAlign: isMobile ? 'center' : 'left' }}>My Profile</h2>

            <div className="glass-panel" style={{ padding: isMobile ? '20px' : '40px', position: 'relative' }}>
                {/* Profile Header */}
                <div style={{
                    display: 'flex',
                    flexDirection: isMobile ? 'column' : 'row',
                    alignItems: 'center',
                    marginBottom: '40px',
                    borderBottom: '1px solid var(--glass-border)',
                    paddingBottom: '30px',
                    textAlign: isMobile ? 'center' : 'left',
                    gap: isMobile ? '20px' : '0'
                }}>
                    <div style={{
                        width: isMobile ? '80px' : '100px',
                        height: isMobile ? '80px' : '100px',
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, var(--accent-gold), #b8860b)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: isMobile ? '2rem' : '2.5rem',
                        fontWeight: '700',
                        color: 'var(--primary-maroon)',
                        marginRight: isMobile ? '0' : '30px',
                        boxShadow: '0 4px 15px rgba(0,0,0,0.3)'
                    }}>
                        {getInitials(user?.name || user?.displayName, user?.email)}
                    </div>
                    <div>
                        <h1 style={{ color: 'white', fontSize: isMobile ? '1.5rem' : '2rem', marginBottom: '5px' }}>{user?.name || user?.displayName || 'User'}</h1>
                        <span style={{
                            background: 'var(--accent-gold)',
                            color: 'var(--primary-maroon)',
                            padding: '4px 12px',
                            borderRadius: '20px',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            textTransform: 'uppercase'
                        }}>
                            {user?.roles && user.roles.length > 0 
                                ? user.roles.join(' & ') 
                                : (user?.role || 'User')}
                        </span>
                    </div>
                </div>

                {/* Details Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))', gap: '30px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div style={{ color: 'var(--accent-gold)' }}><FaEnvelope size={isMobile ? 18 : 20} /></div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Email Address</div>
                            <div style={{ fontSize: isMobile ? '1rem' : '1.1rem', wordBreak: 'break-all' }}>{user?.email}</div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div style={{ color: 'var(--accent-gold)' }}><FaPhone size={isMobile ? 18 : 20} /></div>
                        <div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Phone Number</div>
                            <div style={{ fontSize: isMobile ? '1rem' : '1.1rem' }}>{user?.phone || 'Not provided'}</div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div style={{ color: 'var(--accent-gold)' }}><FaBuilding size={isMobile ? 18 : 20} /></div>
                        <div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Department / Unit</div>
                            <div style={{ fontSize: isMobile ? '1rem' : '1.1rem' }}>{user?.department || 'Not assigned'}</div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div style={{ color: 'var(--accent-gold)' }}><FaGraduationCap size={isMobile ? 18 : 20} /></div>
                        <div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Degree Program</div>
                            <div style={{ fontSize: isMobile ? '1rem' : '1.1rem' }}>{user?.degree || 'Not assigned'}</div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div style={{ color: 'var(--accent-gold)' }}><FaUserTag size={isMobile ? 18 : 20} /></div>
                        <div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>User Role</div>
                            <div style={{ fontSize: isMobile ? '1rem' : '1.1rem' }}>
                                {user?.roles && user.roles.length > 0 
                                    ? user.roles.map(r => r.replace(/_/g, ' ')).join(' & ') 
                                    : (user?.role || 'User').replace(/_/g, ' ')}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Account Preferences */}
                <div style={{
                    marginTop: '40px',
                    borderTop: '1px solid var(--glass-border)',
                    paddingTop: '30px'
                }}>
                    <h3 style={{ color: 'var(--accent-gold)', fontSize: '1.1rem', marginBottom: '20px', fontWeight: '700' }}>Account Preferences</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))', gap: '30px' }}>
                        <div 
                            style={{ 
                                display: 'flex', 
                                alignItems: 'center', 
                                gap: '15px', 
                                cursor: 'pointer',
                                padding: '15px',
                                borderRadius: '14px',
                                background: 'rgba(255, 255, 255, 0.02)',
                                border: '1px solid var(--glass-border)',
                                transition: 'all 0.2s ease'
                            }}
                            onClick={() => setShowQRModal(true)}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                                e.currentTarget.style.borderColor = 'var(--accent-gold)';
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)';
                                e.currentTarget.style.borderColor = 'var(--glass-border)';
                            }}
                        >
                            <div style={{ 
                                color: '#0066cc', 
                                background: '#e6f7ff', 
                                width: '38px', 
                                height: '38px', 
                                borderRadius: '10px', 
                                display: 'flex', 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                flexShrink: 0
                            }}>
                                <FaQrcode size={18} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'white', marginBottom: '2px' }}>Share Profile Code</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Generate QR code and copy profile ID</div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div style={{ marginTop: '50px', display: 'flex', gap: '15px', flexWrap: 'wrap', justifyContent: isMobile ? 'center' : 'flex-start' }}>
                    <button
                        className="btn-primary"
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', width: isMobile ? '100%' : 'auto', justifyContent: 'center' }}
                        onClick={() => navigate('/my-bookings')}
                    >
                        <FaCalendarAlt /> My Bookings
                    </button>

                    <button
                        className="btn-glass"
                        style={{ border: '1px solid #ff4444', color: '#ff4444', width: isMobile ? '100%' : 'auto', justifyContent: 'center' }}
                        onClick={handleLogout}
                    >
                        <FaSignOutAlt /> Sign Out
                    </button>
                </div>
            </div>

            {showQRModal && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.85)',
                    backdropFilter: 'blur(10px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 2000,
                    padding: '20px'
                }}>
                    <div className="glass-panel" style={{
                        maxWidth: '450px',
                        width: '100%',
                        padding: '35px 30px',
                        position: 'relative',
                        border: '1px solid var(--accent-gold)',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)'
                    }}>
                        {/* Close button */}
                        <button 
                            onClick={() => setShowQRModal(false)}
                            style={{
                                position: 'absolute',
                                top: '15px',
                                right: '15px',
                                background: 'none',
                                border: 'none',
                                color: 'rgba(255, 255, 255, 0.6)',
                                cursor: 'pointer',
                                fontSize: '1.2rem',
                                transition: 'color 0.2s'
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.color = '#ff4444'}
                            onMouseLeave={(e) => e.currentTarget.style.color = 'rgba(255, 255, 255, 0.6)'}
                        >
                            <FaTimes />
                        </button>

                        <h3 style={{ color: 'var(--accent-gold)', marginBottom: '10px', fontSize: '1.5rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '1px' }}>Share Profile</h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '25px', lineHeight: '1.5' }}>
                            Scan this QR code or copy the ID below to add as a responsible person.
                        </p>

                        {/* QR Code Container */}
                        <div style={{
                            background: '#fff',
                            padding: '16px',
                            borderRadius: '16px',
                            boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
                            marginBottom: '25px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <QRCodeCanvas
                                value={user?.uid || ''}
                                size={180}
                                level="H"
                                includeMargin={true}
                            />
                        </div>

                        {/* ID Copy Container */}
                        <div style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: 'rgba(255, 255, 255, 0.03)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: '12px',
                            padding: '12px 15px',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                        }}
                        onClick={handleCopyCode}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--accent-gold)'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--glass-border)'}
                        >
                            <span style={{
                                fontSize: '0.85rem',
                                fontWeight: '600',
                                fontFamily: 'monospace',
                                color: '#ddd',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                marginRight: '10px',
                                userSelect: 'all'
                            }}>
                                {user?.uid}
                            </span>
                            <button
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: copied ? '#2ecc71' : 'var(--accent-gold)',
                                    cursor: 'pointer',
                                    padding: '5px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    fontSize: '1rem',
                                    transition: 'color 0.2s'
                                }}
                            >
                                {copied ? <FaCheck /> : <FaCopy />}
                            </button>
                        </div>

                        {copied && (
                            <div style={{
                                marginTop: '10px',
                                fontSize: '0.8rem',
                                color: '#2ecc71',
                                fontWeight: '700',
                                animation: 'fadeIn 0.3s ease'
                            }}>
                                Copied to Clipboard!
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default Profile;
