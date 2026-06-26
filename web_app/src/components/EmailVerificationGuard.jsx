import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/auth';
import logo from '../assets/logo.png';
import { FaEnvelope, FaSyncAlt, FaPaperPlane, FaSignOutAlt } from 'react-icons/fa';

const EmailVerificationGuard = () => {
    const [user, setUser] = useState(null);
    const [checking, setChecking] = useState(false);
    const [resending, setResending] = useState(false);
    const [countdown, setCountdown] = useState(0);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const navigate = useNavigate();

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        const u = authService.auth.currentUser;
        setUser(u);

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    useEffect(() => {
        let timer;
        if (countdown > 0) {
            timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        }
        return () => clearTimeout(timer);
    }, [countdown]);

    const handleCheckVerification = async () => {
        setChecking(true);
        setError('');
        setMessage('');
        try {
            const currentUser = authService.auth.currentUser;
            if (currentUser) {
                await currentUser.reload();
                if (currentUser.emailVerified) {
                    setMessage('Email verified successfully! Redirecting...');
                    setTimeout(() => {
                        window.location.reload(); // Hard reload to clear all cached layouts and permissions
                    }, 1000);
                } else {
                    setError('Email is still not verified. Please check your inbox and click the verification link.');
                }
            } else {
                setError('No user session found. Please sign in again.');
            }
        } catch (err) {
            setError(authService.getFriendlyErrorMessage ? authService.getFriendlyErrorMessage(err) : (err.message || 'Error checking verification status.'));
        } finally {
            setChecking(false);
        }
    };

    const handleResendEmail = async () => {
        if (countdown > 0) return;
        setResending(true);
        setError('');
        setMessage('');
        try {
            const currentUser = authService.auth.currentUser;
            if (currentUser) {
                const { sendEmailVerification } = await import('firebase/auth');
                await sendEmailVerification(currentUser);
                setMessage('Verification email sent! Please check your spam folder if you do not see it.');
                setCountdown(60);
            } else {
                setError('No user session found. Please sign in again.');
            }
        } catch (err) {
            setError(authService.getFriendlyErrorMessage ? authService.getFriendlyErrorMessage(err) : (err.message || 'Failed to send verification email.'));
        } finally {
            setResending(false);
        }
    };

    const handleLogout = async () => {
        try {
            await authService.signOut();
            navigate('/login');
        } catch (err) {
            setError('Logout failed.');
        }
    };

    if (!user) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '50vh', color: 'var(--accent-gold)' }}>
                <div className="loader"></div>
                <h3 style={{ marginLeft: '15px' }}>Loading verification status...</h3>
            </div>
        );
    }

    return (
        <div className="glass-panel" style={{
            maxWidth: isMobile ? '100%' : '520px',
            width: '100%',
            margin: isMobile ? '10px auto' : '40px auto',
            padding: isMobile ? '30px 20px' : '40px',
            textAlign: 'center',
            position: 'relative',
            overflow: 'hidden'
        }}>
            {/* Decorative Top Bar */}
            <div style={{
                position: 'absolute', top: 0, left: 0, right: 0, height: '4px',
                background: 'linear-gradient(to right, var(--primary-maroon), var(--accent-gold))'
            }} />

            {/* Icon & Welcome */}
            <div style={{ marginBottom: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{
                    width: '100px',
                    height: '100px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '15px'
                }}>
                    <img src={logo} alt="University Logo" style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0 12px rgba(212, 175, 55, 0.3))' }} />
                </div>
                
                <div style={{
                    backgroundColor: 'rgba(212, 175, 55, 0.1)',
                    borderRadius: '50%',
                    width: '60px',
                    height: '60px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '15px',
                    color: 'var(--accent-gold)'
                }}>
                    <FaEnvelope size={30} />
                </div>
                
                <h2 style={{ fontSize: isMobile ? '1.5rem' : '1.8rem', color: 'var(--accent-gold)', marginBottom: '10px' }}>
                    Verify Your Account
                </h2>
                
                <p style={{ color: 'var(--text-muted)', fontSize: isMobile ? '0.9rem' : '1rem', lineHeight: '1.6', margin: '0 0 5px 0' }}>
                    We have sent a verification link to your email address:
                </p>
                <p style={{ color: 'white', fontSize: isMobile ? '1rem' : '1.1rem', fontWeight: 'bold', margin: '0' }}>
                    {user.email}
                </p>
                <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.8rem', marginTop: '10px' }}>
                    Please click the link in that email to activate your account.
                </p>
            </div>

            {/* Error & Message Panels */}
            {message && (
                <div style={{
                    padding: '12px',
                    background: 'rgba(46, 204, 113, 0.12)',
                    border: '1px solid rgba(46, 204, 113, 0.4)',
                    borderRadius: '8px',
                    color: '#2ecc71',
                    fontSize: '0.9rem',
                    marginBottom: '20px',
                    textAlign: 'left'
                }}>
                    {message}
                </div>
            )}

            {error && (
                <div style={{
                    padding: '12px',
                    background: 'rgba(231, 76, 60, 0.12)',
                    border: '1px solid rgba(231, 76, 60, 0.4)',
                    borderRadius: '8px',
                    color: '#ff6b6b',
                    fontSize: '0.9rem',
                    marginBottom: '20px',
                    textAlign: 'left'
                }}>
                    {error}
                </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <button
                    className="btn-primary"
                    onClick={handleCheckVerification}
                    disabled={checking}
                    style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        padding: '14px',
                        fontSize: '1rem'
                    }}
                >
                    <FaSyncAlt className={checking ? 'spin' : ''} />
                    {checking ? 'Checking Status...' : "I've Verified My Email"}
                </button>

                <div style={{ display: 'flex', gap: '12px' }}>
                    <button
                        className="btn-glass"
                        onClick={handleResendEmail}
                        disabled={resending || countdown > 0}
                        style={{
                            flex: 1,
                            justifyContent: 'center',
                            gap: '8px',
                            padding: '12px'
                        }}
                    >
                        <FaPaperPlane />
                        {resending ? 'Sending...' : countdown > 0 ? `Resend in ${countdown}s` : 'Resend Email'}
                    </button>

                    <button
                        className="btn-glass"
                        onClick={handleLogout}
                        style={{
                            flex: 1,
                            justifyContent: 'center',
                            gap: '8px',
                            padding: '12px',
                            border: '1px solid rgba(231, 76, 60, 0.4)',
                            color: '#ff6b6b'
                        }}
                    >
                        <FaSignOutAlt />
                        Logout
                    </button>
                </div>
            </div>

            {/* Internal CSS for spin animation */}
            <style>{`
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                .spin {
                    animation: spin 1s linear infinite;
                }
            `}</style>
        </div>
    );
};

export default EmailVerificationGuard;
