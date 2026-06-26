import React, { useState, useEffect } from 'react';
import Header from './Header';
import Footer from './Footer';
import BottomNavigation from './BottomNavigation';
import { Outlet, useLocation } from 'react-router-dom';
import CompulsorySetupModal from './CompulsorySetupModal';
import { authService } from '../services/auth';
import EmailVerificationGuard from './EmailVerificationGuard';

const Layout = () => {
    const [user, setUser] = useState(null);
    const [isVerified, setIsVerified] = useState(false);
    const [loading, setLoading] = useState(true);
    const location = useLocation();

    useEffect(() => {
        const unsubscribe = authService.onAuthStateChanged((u) => {
            setUser(u);
            setIsVerified(u ? u.emailVerified : false);
            setLoading(false);
        });
        return () => unsubscribe();
    }, []);

    const isPublicPath = ['/login', '/about'].includes(location.pathname);
    const isUnverifiedUser = user && !isVerified && !isPublicPath;

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', color: 'var(--accent-gold)' }}>
                <div className="loader"></div>
                <h3 style={{ marginLeft: '15px' }}>Loading...</h3>
            </div>
        );
    }

    if (isUnverifiedUser) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-dark)' }}>
                <main className="main-content" style={{ 
                    flex: 1, 
                    padding: '20px', 
                    maxWidth: '1200px', 
                    margin: '0 auto', 
                    width: '100%', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center' 
                }}>
                    <EmailVerificationGuard />
                </main>
            </div>
        );
    }

    const isProjectorPath = location.pathname === '/lecturer/attendance';

    if (isProjectorPath) {
        return <Outlet />;
    }

    return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            <Header />
            <main className="main-content" style={{ flex: 1, padding: '20px', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
                <Outlet />
            </main>
            <Footer />
            <BottomNavigation />
            <CompulsorySetupModal />
        </div>
    );
};

export default Layout;

