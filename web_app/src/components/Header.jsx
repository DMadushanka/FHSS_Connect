import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaSignOutAlt, FaBell, FaBars, FaTimes, FaUsers } from 'react-icons/fa';
import logo from '../assets/logo.png';
import { authService } from '../services/auth';
import { bookingService, userService } from '../services/firestore';

const Header = () => {
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [role, setRole] = useState(null);
    const [permissions, setPermissions] = useState({});
    const [unreadCount, setUnreadCount] = useState(0);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [profileName, setProfileName] = useState('');

    useEffect(() => {
        let unsubscribeUserNotifs = () => { };
        let unsubscribeAdminNotifs = () => { };

        const unsubscribeAuth = authService.onAuthStateChanged(async (u) => {
            setUser(u);
            if (u) {
                // Fetch role and permissions together to ensure they're both loaded
                const [userRole, perms] = await Promise.all([
                    authService.getUserRole(u.uid),
                    authService.getUserPermissions(u.uid)
                ]);

                setRole(userRole);
                setPermissions(perms);

                let userUnread = 0;
                let adminUnread = 0;

                const updateCount = () => {
                    setUnreadCount(userUnread + adminUnread);
                };

                unsubscribeUserNotifs = bookingService.subscribeToNotificationsForUser(u.uid, (notifs) => {
                    userUnread = notifs.filter(n => !n.read).length;
                    updateCount();
                });

                if (userRole === 'admin' || userRole === 'board' || userRole === 'Booking_Manager' || userRole === 'lecturer' || userRole === 'lecture') {
                    unsubscribeAdminNotifs = bookingService.subscribeToNotificationsByRole(userRole, (notifs) => {
                        adminUnread = notifs.filter(n => !n.read).length;
                        updateCount();
                    });
                }

                // Fetch profile name for avatar
                const profile = await userService.getUserProfile(u.uid);
                if (profile && profile.name) {
                    setProfileName(profile.name);
                } else if (u.displayName) {
                    setProfileName(u.displayName);
                } else {
                    setProfileName(u.email ? u.email.split('@')[0] : 'User');
                }
            } else {
                setRole(null);
                setPermissions({});
                setUnreadCount(0);
                unsubscribeUserNotifs();
                unsubscribeAdminNotifs();
            }
        });

        return () => {
            unsubscribeAuth();
            unsubscribeUserNotifs();
            unsubscribeAdminNotifs();
        };
    }, []);



    const handleLogout = async () => {
        await authService.signOut();
        setIsMenuOpen(false);
        navigate('/login');
    };

    const isAdmin = role === 'admin' || role === 'board' || permissions.view_dashboard || permissions.manage_halls || permissions.manage_users || permissions.manage_bookings || permissions.manage_slider || permissions.manage_calendar || permissions.manage_roles;

    const toggleMenu = () => setIsMenuOpen(!isMenuOpen);

    const closeMenu = () => setIsMenuOpen(false);

    return (
        <header style={{
            background: 'linear-gradient(to right, var(--primary-maroon), var(--bg-dark))',
            paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)',
            paddingBottom: '1rem',
            paddingLeft: '1rem',
            paddingRight: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '2px solid var(--accent-gold)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            position: 'sticky',
            top: 0,
            zIndex: 1100
        }}>
            <div
                style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', transition: 'transform 0.2s' }}
                onClick={() => { navigate(user ? '/dashboard' : '/'); closeMenu(); }}
                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
            >
                <div style={{
                    width: '64px',
                    height: '64px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    position: 'relative',
                }}>
                    <img src={logo} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0 8px rgba(212, 175, 55, 0.4))' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <h1 style={{
                        fontSize: '1.4rem',
                        color: 'white',
                        textTransform: 'uppercase',
                        letterSpacing: '1.5px',
                        margin: 0,
                        lineHeight: 1.1,
                        fontWeight: 900,
                        background: 'linear-gradient(to right, #fff, var(--accent-gold))',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent'
                    }}>
                        FHSS Connect
                    </h1>
                    <p style={{
                        margin: '2px 0 0 0',
                        fontSize: '0.65rem',
                        color: 'var(--accent-gold)',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.8px',
                        opacity: 0.9
                    }}>
                        University of Sri Jayewardenepura
                    </p>
                </div>
            </div>



            {/* Desktop Navigation */}
            <nav className="hide-mobile" style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                <Link to="/dashboard" style={{ color: 'var(--text-main)', fontWeight: 500 }}>Dashboard</Link>
                <Link to="/halls" style={{ color: 'var(--text-main)', fontWeight: 500 }}>Venues</Link>
                <Link to="/collaborate" style={{ color: 'var(--text-main)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '5px' }}>
                    Collaborate
                </Link>

                {user ? (
                    <>
                        <Link to="/my-bookings" style={{ color: 'var(--text-main)', fontWeight: 500 }}>My Bookings</Link>
                        <Link to="/my-timetable" style={{ color: 'var(--text-main)', fontWeight: 500 }}>My Timetable</Link>
                        <Link to="/calendar" style={{ color: 'var(--text-main)', fontWeight: 500 }}>Calendar</Link>
                        <Link to="/about" style={{ color: 'var(--text-main)', fontWeight: 500 }}>About</Link>



                        <div style={{ position: 'relative', cursor: 'pointer', display: 'flex', alignItems: 'center' }} onClick={() => navigate('/notifications')}>
                            <FaBell size={20} color={unreadCount > 0 ? 'var(--accent-gold)' : 'var(--text-main)'} />
                            {unreadCount > 0 && (
                                <span style={{
                                    position: 'absolute', top: '-8px', right: '-8px',
                                    background: 'var(--accent-gold)', color: 'var(--primary-maroon)',
                                    fontSize: '0.75rem', fontWeight: '900', width: '20px', height: '20px',
                                    borderRadius: '50%', display: 'flex', alignItems: 'center',
                                    justifyContent: 'center', boxShadow: '0 0 10px rgba(212, 175, 55, 0.5)',
                                    border: '2px solid var(--primary-maroon)', zIndex: 1
                                }}>
                                    {unreadCount}
                                </span>
                            )}
                        </div>
                        {isAdmin && (
                            <Link to="/admin" style={{
                                color: 'var(--accent-gold)',
                                fontWeight: 'bold',
                                border: '1px solid var(--accent-gold)',
                                padding: '4px 10px',
                                borderRadius: '4px'
                            }}>Admin</Link>
                        )}



                        <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginLeft: '10px', borderLeft: '1px solid var(--glass-border)', paddingLeft: '15px' }}>
                            <div
                                onClick={() => navigate('/profile')}
                                style={{
                                    width: '38px',
                                    height: '38px',
                                    borderRadius: '50%',
                                    background: 'var(--accent-gold)',
                                    color: 'var(--primary-maroon)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 'bold',
                                    fontSize: '1.1rem',
                                    cursor: 'pointer',
                                    border: '2px solid rgba(255,255,255,0.2)',
                                    boxShadow: '0 2px 5px rgba(0,0,0,0.2)',
                                    transition: 'transform 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.1)'}
                                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                                title="View Profile"
                            >
                                {profileName ? profileName.charAt(0).toUpperCase() : 'U'}
                            </div>

                            <button
                                onClick={handleLogout}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'rgba(255,255,255,0.6)',
                                    padding: '5px',
                                    cursor: 'pointer',
                                    fontSize: '1.2rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    transition: 'color 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.color = '#e74c3c'}
                                onMouseLeave={(e) => e.currentTarget.style.color = 'rgba(255,255,255,0.6)'}
                                title="Logout"
                            >
                                <FaSignOutAlt />
                            </button>
                        </div>
                    </>
                ) : (
                    <Link to="/login" style={{ color: 'var(--text-main)', fontWeight: 500 }}>Login</Link>
                )}
            </nav>

            {/* Mobile Menu Actions (Simplified for Real Mobile App Feel) */}
            <div className="show-mobile" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                {user && (
                    <>


                        <div style={{ position: 'relative', cursor: 'pointer', display: 'flex', alignItems: 'center' }} onClick={() => navigate('/notifications')}>
                            <FaBell size={20} color={unreadCount > 0 ? 'var(--accent-gold)' : 'var(--text-main)'} />
                            {unreadCount > 0 && (
                                <span style={{
                                    position: 'absolute', top: '-8px', right: '-8px',
                                    background: 'var(--accent-gold)', color: 'var(--primary-maroon)',
                                    fontSize: '0.65rem', fontWeight: '900', width: '16px', height: '16px',
                                    borderRadius: '50%', display: 'flex', alignItems: 'center',
                                    justifyContent: 'center', border: '1px solid var(--primary-maroon)'
                                }}>
                                    {unreadCount}
                                </span>
                            )}
                        </div>
                        <div
                            onClick={() => navigate('/profile')}
                            style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                background: 'var(--accent-gold)',
                                color: 'var(--primary-maroon)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 'bold',
                                fontSize: '0.9rem',
                                cursor: 'pointer',
                                border: '1px solid rgba(255,255,255,0.2)',
                                boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                            }}
                        >
                            {profileName ? profileName.charAt(0).toUpperCase() : 'U'}
                        </div>
                    </>
                )}
            </div>

            {/* Mobile Navigation Drawer */}
            <div className={`mobile-nav-overlay ${isMenuOpen ? 'open' : ''}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '25px', fontSize: '1.2rem' }}>
                    <Link to="/dashboard" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>Dashboard</Link>
                    <Link to="/halls" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>Venues</Link>
                    <Link to="/collaborate" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>Collaborate</Link>

                    {user ? (
                        <>
                            <div style={{ paddingBottom: '20px', borderBottom: '1px solid var(--glass-border)', marginBottom: '10px' }}>
                                <div style={{ fontSize: '0.8rem', color: 'var(--accent-gold)', textTransform: 'uppercase', letterSpacing: '1px' }}>Greetings</div>
                                <div style={{ fontWeight: 'bold', fontSize: '1.5rem', marginTop: '5px' }}>{profileName || 'User'}</div>
                            </div>
                            <Link to="/my-bookings" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>My Bookings</Link>
                            <Link to="/my-timetable" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>My Timetable</Link>
                            <Link to="/calendar" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>Calendar</Link>
                            <Link to="/about" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>About</Link>
                            <Link to="/profile" onClick={closeMenu} style={{ color: 'white', display: 'flex', alignItems: 'center', gap: '15px' }}>Profile</Link>
                            {isAdmin && (
                                <Link to="/admin" onClick={closeMenu} style={{ color: 'var(--accent-gold)', fontWeight: 'bold' }}>Admin Panel</Link>
                            )}

                            <div style={{ height: '1px', background: 'var(--glass-border)', margin: '10px 0' }} />
                            <button
                                onClick={handleLogout}
                                style={{
                                    background: 'var(--primary-maroon)', border: '1px solid var(--accent-gold)',
                                    color: 'var(--accent-gold)', padding: '15px', borderRadius: '12px',
                                    fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px'
                                }}
                            >
                                Logout <FaSignOutAlt />
                            </button>
                        </>
                    ) : (
                        <Link to="/login" onClick={closeMenu} style={{ color: 'white' }}>Login</Link>
                    )}
                </div>
            </div>
        </header>
    );
};

export default Header;
