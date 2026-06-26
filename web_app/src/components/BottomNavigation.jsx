import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { FaThLarge, FaBuilding, FaCalendarAlt, FaListAlt, FaUser } from 'react-icons/fa';
import { authService } from '../services/auth';

const BottomNavigation = () => {
    const location = useLocation();
    const [user, setUser] = useState(null);

    useEffect(() => {
        const unsubscribe = authService.onAuthStateChanged((u) => {
            setUser(u);
        });
        return () => unsubscribe();
    }, []);

    // Do not show the navigation bar if the user is not logged in
    // or if they are currently on the login screen
    if (!user || location.pathname === '/login') {
        return null;
    }

    const tabs = [
        {
            path: '/dashboard',
            label: 'Home',
            icon: <FaThLarge size={20} />
        },
        {
            path: '/halls',
            label: 'Venues',
            icon: <FaBuilding size={20} />
        },
        {
            path: '/my-timetable',
            label: 'Timetable',
            icon: <FaCalendarAlt size={20} />
        },
        {
            path: '/my-bookings',
            label: 'Bookings',
            icon: <FaListAlt size={20} />
        },
        {
            path: '/profile',
            label: 'Profile',
            icon: <FaUser size={20} />
        }
    ];

    return (
        <nav className="show-mobile-nav" style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: '75px',
            background: 'rgba(39, 9, 5, 0.96)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            borderTop: '1px solid rgba(212, 175, 55, 0.3)',
            display: 'flex',
            justifyContent: 'space-around',
            alignItems: 'center',
            zIndex: 1000,
            paddingBottom: 'env(safe-area-inset-bottom, 5px)',
            boxShadow: '0 -4px 20px rgba(0,0,0,0.5)'
        }}>
            {tabs.map((tab) => {
                const isActive = location.pathname === tab.path || 
                                 (tab.path === '/dashboard' && location.pathname === '/');
                
                return (
                    <NavLink
                        key={tab.path}
                        to={tab.path}
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flex: 1,
                            height: '100%',
                            color: isActive ? 'var(--accent-gold)' : 'rgba(255, 255, 255, 0.6)',
                            textDecoration: 'none',
                            transition: 'color 0.2s ease, transform 0.1s ease',
                            gap: '4px'
                        }}
                    >
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            transform: isActive ? 'scale(1.15)' : 'scale(1)',
                            transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            color: isActive ? 'var(--accent-gold)' : 'rgba(255, 255, 255, 0.6)',
                            textShadow: isActive ? '0 0 10px rgba(212, 175, 55, 0.4)' : 'none'
                        }}>
                            {tab.icon}
                        </div>
                        <span style={{
                            fontSize: '0.7rem',
                            fontWeight: isActive ? '700' : '500',
                            letterSpacing: '0.2px',
                            opacity: isActive ? 1 : 0.8,
                            transition: 'all 0.2s ease'
                        }}>
                            {tab.label}
                        </span>
                        {isActive && (
                            <div style={{
                                position: 'absolute',
                                bottom: '4px',
                                width: '4px',
                                height: '4px',
                                borderRadius: '50%',
                                backgroundColor: 'var(--accent-gold)',
                                boxShadow: '0 0 8px var(--accent-gold)'
                            }} />
                        )}
                    </NavLink>
                );
            })}
        </nav>
    );
};

export default BottomNavigation;
