import React from 'react';
import { Link } from 'react-router-dom';
import { FaMapMarkerAlt, FaPhoneAlt, FaEnvelope } from 'react-icons/fa';
import usjpLogo from '../assets/logo.png';

const Footer = () => {
    return (
        <footer className="hide-mobile" style={{
            background: 'linear-gradient(to top, var(--primary-maroon), var(--bg-dark))',
            padding: '24px 20px 16px 20px',
            borderTop: '2px solid var(--accent-gold)',
            color: 'white',
            marginTop: 'auto',
            boxShadow: '0 -4px 15px rgba(0,0,0,0.3)'
        }}>
            <div style={{
                maxWidth: '1200px',
                margin: '0 auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                gap: '24px'
            }}>
                {/* Branding Section */}
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                        <div style={{ background: 'white', padding: '4px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <img src={usjpLogo} alt="USJP Logo" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
                        </div>
                        <div>
                            <h2 style={{ 
                                margin: 0, 
                                fontSize: '1.1rem', 
                                color: 'var(--accent-gold)', 
                                fontWeight: 800,
                                textTransform: 'uppercase' 
                            }}>FHSS Connect</h2>
                            <p style={{ margin: '1px 0 0 0', fontSize: '0.65rem', color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase' }}>
                                University of Sri Jayewardenepura
                            </p>
                        </div>
                    </div>
                    <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.8rem', lineHeight: '1.45', margin: 0 }}>
                        The official digital infrastructure platform for the Faculty of Humanities and Social Sciences. Streamlining facility management and academic scheduling for students and staff.
                    </p>
                </div>

                {/* Quick Links Section */}
                <div>
                    <h3 style={{ color: 'var(--accent-gold)', fontSize: '0.95rem', marginBottom: '10px', fontWeight: 700 }}>Quick Links</h3>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <li><Link to="/dashboard" style={{ color: 'rgba(255,255,255,0.8)', textDecoration: 'none', transition: 'color 0.2s', fontSize: '0.82rem' }}>Dashboard</Link></li>
                        <li><Link to="/halls" style={{ color: 'rgba(255,255,255,0.8)', textDecoration: 'none', transition: 'color 0.2s', fontSize: '0.82rem' }}>Venues & Halls</Link></li>
                        <li><Link to="/calendar" style={{ color: 'rgba(255,255,255,0.8)', textDecoration: 'none', transition: 'color 0.2s', fontSize: '0.82rem' }}>Academic Calendar</Link></li>
                        <li><Link to="/about" style={{ color: 'rgba(255,255,255,0.8)', textDecoration: 'none', transition: 'color 0.2s', fontSize: '0.82rem' }}>About the App</Link></li>
                    </ul>
                </div>

                {/* Contact Section */}
                <div>
                    <h3 style={{ color: 'var(--accent-gold)', fontSize: '0.95rem', marginBottom: '10px', fontWeight: 700 }}>Contact Us</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', color: 'rgba(255,255,255,0.8)', fontSize: '0.82rem' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <FaMapMarkerAlt color="var(--accent-gold)" style={{ marginTop: '3px', flexShrink: 0 }} size={12} />
                            <span style={{ lineHeight: '1.4' }}>Faculty of Humanities and Social Sciences,<br />University of Sri Jayewardenepura,<br />Gangodawila, Nugegoda, Sri Lanka.</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FaPhoneAlt color="var(--accent-gold)" style={{ flexShrink: 0 }} size={12} />
                            <span>+94 11 280 2022</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FaEnvelope color="var(--accent-gold)" style={{ flexShrink: 0 }} size={12} />
                            <span>dean.fhss@sjp.ac.lk</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Copyright Strip */}
            <div style={{ 
                marginTop: '20px', 
                paddingTop: '12px', 
                borderTop: '1px solid rgba(255,255,255,0.1)', 
                textAlign: 'center', 
                color: 'rgba(255,255,255,0.4)', 
                fontSize: '0.78rem' 
            }}>
                &copy; {new Date().getFullYear()} University of Sri Jayewardenepura. All Rights Reserved.
            </div>
        </footer>
    );
};

export default Footer;
