import React, { useState, useEffect } from 'react';
import { settingsService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { FaSave, FaArrowLeft, FaMoneyBillWave, FaHistory } from 'react-icons/fa';

const ManagePricing = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [pricing, setPricing] = useState({
        internal: {
            half_day: { refundable: 3000, non_refundable: 5000, full: 8000 },
            full_day: { refundable: 7000, non_refundable: 10000, full: 17000 },
            additional_hour: 1000,
            rehearsal_hour: 2500,
            weekend_overtime: 6000
        },
        external: {
            half_day: { refundable: 10000, non_refundable: 25000, full: 35000 },
            full_day: { refundable: 10000, non_refundable: 40000, full: 50000 },
            additional_hour: 2000,
            rehearsal_hour: 2500,
            weekend_overtime: 6000
        }
    });

    useEffect(() => {
        const checkPerms = async () => {
            const user = authService.auth.currentUser;
            if (!user) {
                navigate('/login');
                return;
            }
            const perms = await authService.getUserPermissions(user.uid);
            if (!perms.manage_halls && !perms.is_admin) {
                alert('You do not have permission to manage pricing.');
                navigate('/admin/dashboard');
                return;
            }
            fetchPricing();
        };

        checkPerms();
    }, []);

    const fetchPricing = async () => {
        try {
            const data = await settingsService.getSettings('hall_charges');
            if (data) {
                // Merge with defaults to ensure all fields exist
                setPricing(prev => ({
                    internal: { ...prev.internal, ...(data.internal || {}) },
                    external: { ...prev.external, ...(data.external || {}) }
                }));
            }
        } catch (error) {
            console.error('Error fetching pricing:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (category, type, field, value) => {
        setPricing(prev => {
            const newData = { ...prev };
            if (field) {
                newData[category][type][field] = parseInt(value) || 0;
            } else {
                newData[category][type] = parseInt(value) || 0;
            }
            return newData;
        });
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            await settingsService.updateSettings('hall_charges', pricing);
            alert('Pricing updated successfully!');
        } catch (error) {
            console.error('Error saving pricing:', error);
            alert('Failed to save pricing.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div style={{ textAlign: 'center', padding: '50px', color: 'white' }}>Loading pricing data...</div>;
    }

    const inputStyle = {
        width: '100%',
        padding: '10px',
        borderRadius: '6px',
        border: '1px solid var(--glass-border)',
        background: 'rgba(255,255,255,0.05)',
        color: 'white',
        fontSize: '0.9rem'
    };

    const sectionHeaderStyle = {
        color: 'var(--accent-gold)',
        borderBottom: '1px solid var(--glass-border)',
        paddingBottom: '10px',
        marginBottom: '20px',
        marginTop: '30px',
        display: 'flex',
        alignItems: 'center',
        gap: '10px'
    };

    const tableStyle = {
        width: '100%',
        borderCollapse: 'collapse',
        marginBottom: '20px'
    };

    const thStyle = {
        textAlign: 'left',
        padding: '12px',
        fontSize: '0.8rem',
        textTransform: 'uppercase',
        color: 'var(--text-muted)'
    };

    const tdStyle = {
        padding: '10px'
    };

    return (
        <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '30px' }}>
                <button 
                    onClick={() => navigate('/admin/dashboard')} 
                    style={{ background: 'none', border: 'none', color: 'var(--text-main)', cursor: 'pointer', fontSize: '1.2rem' }}
                >
                    <FaArrowLeft />
                </button>
                <h1 style={{ color: 'var(--text-main)', margin: 0, fontSize: '1.8rem' }}>Manage Hall Booking Charges</h1>
            </div>

            <div className="glass-panel" style={{ padding: '30px' }}>
                <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>
                    Configure the standard booking rates for halls marked as "Charged". These rates apply to all charged halls across the system.
                </p>

                {/* INTERNAL FUNCTIONS */}
                <h2 style={sectionHeaderStyle}><FaMoneyBillWave /> Internal Functions (Staff/Student)</h2>
                
                <table style={tableStyle}>
                    <thead>
                        <tr>
                            <th style={thStyle}>Duration</th>
                            <th style={thStyle}>Refundable (Rs.)</th>
                            <th style={thStyle}>Non-Refundable (Rs.)</th>
                            <th style={thStyle}>Full Payment (Rs.)</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style={{ ...tdStyle, color: 'white', fontWeight: '600' }}>Half Day (4 hrs)</td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.half_day.refundable} onChange={(e) => handleChange('internal', 'half_day', 'refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.half_day.non_refundable} onChange={(e) => handleChange('internal', 'half_day', 'non_refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.half_day.full} onChange={(e) => handleChange('internal', 'half_day', 'full', e.target.value)} style={inputStyle} /></td>
                        </tr>
                        <tr>
                            <td style={{ ...tdStyle, color: 'white', fontWeight: '600' }}>Full Day (8 hrs)</td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.full_day.refundable} onChange={(e) => handleChange('internal', 'full_day', 'refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.full_day.non_refundable} onChange={(e) => handleChange('internal', 'full_day', 'non_refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.internal.full_day.full} onChange={(e) => handleChange('internal', 'full_day', 'full', e.target.value)} style={inputStyle} /></td>
                        </tr>
                    </tbody>
                </table>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Additional Hours (per hour)</label>
                        <input type="number" value={pricing.internal.additional_hour} onChange={(e) => handleChange('internal', 'additional_hour', null, e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Rehearsal (per hour)</label>
                        <input type="number" value={pricing.internal.rehearsal_hour} onChange={(e) => handleChange('internal', 'rehearsal_hour', null, e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Weekend Overtime (flat)</label>
                        <input type="number" value={pricing.internal.weekend_overtime} onChange={(e) => handleChange('internal', 'weekend_overtime', null, e.target.value)} style={inputStyle} />
                    </div>
                </div>

                {/* EXTERNAL FUNCTIONS */}
                <h2 style={sectionHeaderStyle}><FaMoneyBillWave /> External Functions</h2>
                
                <table style={tableStyle}>
                    <thead>
                        <tr>
                            <th style={thStyle}>Duration</th>
                            <th style={thStyle}>Refundable (Rs.)</th>
                            <th style={thStyle}>Non-Refundable (Rs.)</th>
                            <th style={thStyle}>Full Payment (Rs.)</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style={{ ...tdStyle, color: 'white', fontWeight: '600' }}>Half Day (4 hrs)</td>
                            <td style={tdStyle}><input type="number" value={pricing.external.half_day.refundable} onChange={(e) => handleChange('external', 'half_day', 'refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.external.half_day.non_refundable} onChange={(e) => handleChange('external', 'half_day', 'non_refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.external.half_day.full} onChange={(e) => handleChange('external', 'half_day', 'full', e.target.value)} style={inputStyle} /></td>
                        </tr>
                        <tr>
                            <td style={{ ...tdStyle, color: 'white', fontWeight: '600' }}>Full Day (8 hrs)</td>
                            <td style={tdStyle}><input type="number" value={pricing.external.full_day.refundable} onChange={(e) => handleChange('external', 'full_day', 'refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.external.full_day.non_refundable} onChange={(e) => handleChange('external', 'full_day', 'non_refundable', e.target.value)} style={inputStyle} /></td>
                            <td style={tdStyle}><input type="number" value={pricing.external.full_day.full} onChange={(e) => handleChange('external', 'full_day', 'full', e.target.value)} style={inputStyle} /></td>
                        </tr>
                    </tbody>
                </table>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '40px' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Additional Hours (per hour)</label>
                        <input type="number" value={pricing.external.additional_hour} onChange={(e) => handleChange('external', 'additional_hour', null, e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Rehearsal (per hour)</label>
                        <input type="number" value={pricing.external.rehearsal_hour} onChange={(e) => handleChange('external', 'rehearsal_hour', null, e.target.value)} style={inputStyle} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Weekend Overtime (flat)</label>
                        <input type="number" value={pricing.external.weekend_overtime} onChange={(e) => handleChange('external', 'weekend_overtime', null, e.target.value)} style={inputStyle} />
                    </div>
                </div>

                <button
                    onClick={handleSave}
                    disabled={saving}
                    style={{
                        width: '100%',
                        padding: '16px',
                        background: 'linear-gradient(135deg, var(--primary-maroon) 0%, #5A0B0D 100%)',
                        color: 'white',
                        border: 'none',
                        borderRadius: '8px',
                        fontSize: '1.1rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px'
                    }}
                >
                    <FaSave /> {saving ? 'Saving Changes...' : 'Save Pricing Rates'}
                </button>
            </div>
        </div>
    );
};

export default ManagePricing;
