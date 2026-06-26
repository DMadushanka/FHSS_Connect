import React from 'react';
import { FaCalendarAlt, FaBuilding, FaFingerprint, FaInfoCircle } from 'react-icons/fa';
import logo from '../assets/logo.png';
import usjpLogo from '../assets/usjplogo.png';

const About = () => {
  return (
    <div style={{ padding: '20px 0', maxWidth: '800px', margin: '0 auto' }}>
      <div className="glass-panel" style={{
        padding: '40px',
        marginBottom: '30px',
        background: 'linear-gradient(135deg, rgba(78, 2, 5, 0.6), rgba(212, 175, 55, 0.15))',
        borderRadius: '24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        borderBottom: '4px solid var(--accent-gold)'
      }}>
        <img src={logo} alt="Logo" style={{ width: '100px', height: '100px', objectFit: 'contain', marginBottom: '20px', filter: 'drop-shadow(0 0 10px rgba(212, 175, 55, 0.5))' }} />
        <h1 style={{ color: 'white', margin: '0 0 5px 0', fontSize: '2.2rem', fontWeight: 900 }}>FHSS Connect</h1>
        <div style={{ color: 'var(--accent-gold)', fontSize: '1rem', fontWeight: 'bold', letterSpacing: '2px' }}>VERSION 2.1.0</div>
      </div>

      <div className="glass-panel" style={{ padding: '30px', borderRadius: '24px', marginBottom: '30px' }}>
        <h2 style={{ color: 'var(--text-main)', fontSize: '1.4rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '15px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <FaInfoCircle color="var(--accent-gold)" /> Application Purpose
        </h2>
        <p style={{ color: 'var(--text-muted)', lineHeight: '1.8', fontSize: '1.05rem', textAlign: 'justify' }}>
          FHSS Connect is the official digital infrastructure platform for the Faculty of Humanities and Social Sciences (FHSS) at the University of Sri Jayewardenepura. Designed to bridge the gap between students, lecturers, and academic administration, the app streamlines facility management and academic scheduling.
        </p>
      </div>

      <div className="glass-panel" style={{ padding: '30px', borderRadius: '24px', marginBottom: '30px' }}>
        <h2 style={{ color: 'var(--text-main)', fontSize: '1.4rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '15px', marginBottom: '25px' }}>Key Features</h2>
        
        <div style={{ display: 'grid', gap: '20px' }}>
          <div style={{ display: 'flex', gap: '15px', alignItems: 'flex-start' }}>
            <div style={{ width: '45px', height: '45px', background: 'rgba(212, 175, 55, 0.1)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--accent-gold)', fontSize: '1.2rem' }}>
              <FaCalendarAlt />
            </div>
            <div>
              <h3 style={{ margin: '0 0 5px 0', color: 'var(--text-main)', fontSize: '1.1rem' }}>Smart Timetabling</h3>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.5' }}>Real-time personalized schedules with instant cancellation and reschedule alerts.</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '15px', alignItems: 'flex-start' }}>
            <div style={{ width: '45px', height: '45px', background: 'rgba(212, 175, 55, 0.1)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--accent-gold)', fontSize: '1.2rem' }}>
              <FaBuilding />
            </div>
            <div>
              <h3 style={{ margin: '0 0 5px 0', color: 'var(--text-main)', fontSize: '1.1rem' }}>Venue Management</h3>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.5' }}>Efficient hall booking and availability tracking across the entire faculty campus.</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '15px', alignItems: 'flex-start' }}>
            <div style={{ width: '45px', height: '45px', background: 'rgba(212, 175, 55, 0.1)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--accent-gold)', fontSize: '1.2rem' }}>
              <FaFingerprint />
            </div>
            <div>
              <h3 style={{ margin: '0 0 5px 0', color: 'var(--text-main)', fontSize: '1.1rem' }}>Digital Attendance</h3>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.5' }}>Secure, location-verified attendance tracking for both students and lecturers.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '30px', borderRadius: '24px' }}>
        <h2 style={{ color: 'var(--text-main)', fontSize: '1.4rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '15px', marginBottom: '20px' }}>Affiliation</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{ background: 'white', padding: '10px', borderRadius: '16px' }}>
             <img src={usjpLogo} alt="University Logo" style={{ width: '60px', height: '60px', objectFit: 'contain' }} />
          </div>
          <div>
            <div style={{ fontWeight: 'bold', fontSize: '1.1rem', color: 'var(--text-main)' }}>University of Sri Jayewardenepura</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginTop: '3px' }}>Faculty of Humanities and Social Sciences</div>
            <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem', marginTop: '10px' }}>© 2026 All Rights Reserved.</div>
          </div>
        </div>
      </div>

      <div style={{ textAlign: 'center', marginTop: '30px', color: 'rgba(255,255,255,0.3)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px' }}>
        <div>Developed for FHSS Academic Hub</div>
        <div style={{ marginTop: '5px' }}>Ensuring Excellence in Education</div>
      </div>
    </div>
  );
};

export default About;
