import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { bookingService } from '../services/firestore';
import { authService } from '../services/auth';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { FaCheckCircle, FaClipboardList, FaArrowLeft, FaCreditCard, FaLock, FaCheck } from 'react-icons/fa';

const BookingForm = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { hall, date, timeSlot } = location.state || {};

    const [step, setStep] = useState(1); // 1: Form, 2: Payment Summary, 3: Processing
    const [purpose, setPurpose] = useState('');
    const [notes, setNotes] = useState('');
    const [loading, setLoading] = useState(false);
    const [paymentData, setPaymentData] = useState({
        cardNumber: '',
        expiry: '',
        cvc: '',
        nameOnCard: ''
    });

    const [responsiblePersons, setResponsiblePersons] = useState([]);
    const [personCode, setPersonCode] = useState('');
    const [loadingPerson, setLoadingPerson] = useState(false);
    const [showScanner, setShowScanner] = useState(false);
    const scannerRef = useRef(null);

    useEffect(() => {
        if (showScanner) {
            // Give the DOM a tiny moment to render the container
            const timer = setTimeout(() => {
                const scanner = new Html5QrcodeScanner(
                    "reader-web",
                    { fps: 10, qrbox: { width: 250, height: 250 } },
                    /* verbose= */ false
                );
                
                scanner.render(onScanSuccess, onScanFailure);
                scannerRef.current = scanner;
            }, 100);

            return () => {
                clearTimeout(timer);
                if (scannerRef.current) {
                    scannerRef.current.clear().catch(e => console.error(e));
                    scannerRef.current = null;
                }
            };
        }
    }, [showScanner]);

    const onScanSuccess = async (decodedText) => {
        if (!decodedText) return;
        
        // Stop scanning
        if (scannerRef.current) {
            scannerRef.current.clear().catch(e => console.error(e));
            scannerRef.current = null;
        }
        setShowScanner(false);
        
        // Trigger lookup
        await handleAddPersonByCode(decodedText);
    };

    const onScanFailure = (error) => {
        // Normal scanning noisiness, ignore
    };

    const handleAddPersonByCode = async (code) => {
        const trimmedCode = code.trim();
        if (!trimmedCode) return;
        if (responsiblePersons.some(p => p.uid === trimmedCode)) {
            alert('This person has already been added.');
            return;
        }
        if (responsiblePersons.length >= 1) {
            alert('You can only add 1 responsible person.');
            return;
        }

        setLoadingPerson(true);
        try {
            const profile = await authService.getUserProfile(trimmedCode);
            if (profile) {
                setResponsiblePersons(prev => [...prev, {
                    uid: trimmedCode,
                    name: profile.name,
                    email: profile.email,
                    role: profile.role
                }]);
            } else {
                alert('User profile not found. Make sure the code is correct.');
            }
        } catch (error) {
            console.error(error);
            alert('Error looking up profile: ' + error.message);
        } finally {
            setLoadingPerson(false);
        }
    };

    const handleAddPerson = async (e) => {
        e.preventDefault();
        await handleAddPersonByCode(personCode);
        setPersonCode('');
    };

    const handleRemovePerson = (uid) => {
        setResponsiblePersons(responsiblePersons.filter(p => p.uid !== uid));
    };

    if (!hall) return <div>Invalid Booking Data</div>;

    const hasCharges = hall.charges > 0;

    const handleFormSubmit = (e) => {
        e.preventDefault();
        if (hasCharges) {
            setStep(2);
        } else {
            processBooking('none');
        }
    };

    const handlePaymentSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        // Simulate payment processing delay
        setTimeout(() => {
            processBooking('paid');
        }, 2000);
    };

    const processBooking = async (paymentStatus = 'none') => {
        setLoading(true);
        try {
            const currentUser = authService.auth.currentUser;
            if (!currentUser) {
                alert('Please login to continue');
                navigate('/login');
                return;
            }

            const bookingData = {
                hallId: hall.id,
                hallName: hall.name,
                userId: currentUser.uid,
                userEmail: currentUser.email,
                date,
                timeSlot,
                purpose,
                notes,
                charges: hall.charges || 0,
                status: 'pending',
                paymentStatus: paymentStatus,
                responsiblePersons: location.state?.originalDate ? [] : responsiblePersons,
                originalDate: location.state?.originalDate || null, // Track the date being replaced
                courseId: location.state?.courseId || null,
                courseCode: location.state?.courseCode || null,
                type: location.state?.originalDate ? 'reschedule' : 'booking',
                transactionId: paymentStatus === 'paid' ? 'TXN-' + Math.random().toString(36).substr(2, 9).toUpperCase() : null
            };

            await bookingService.createBooking(bookingData);
            setStep(3); // Success state
            setTimeout(() => navigate('/dashboard'), 3000);

        } catch (error) {
            console.error(error);
            alert('Failed to create booking: ' + error.message);
            setStep(1);
        } finally {
            setLoading(false);
        }
    };

    if (step === 3) {
        return (
            <div style={{ textAlign: 'center', padding: '100px 20px' }}>
                <div style={{ fontSize: '5rem', color: '#2ecc71', marginBottom: '20px' }}><FaCheckCircle /></div>
                <h2 style={{ color: 'white', marginBottom: '10px' }}>Booking Confirmed!</h2>
                <p style={{ color: 'var(--text-muted)' }}>Redirecting you to dashboard...</p>
            </div>
        );
    }

    return (
        <div style={{ maxWidth: '600px', margin: '0 auto', color: 'white' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
                <button onClick={() => step === 2 ? setStep(1) : navigate(-1)} style={{ background: 'none', border: 'none', color: 'var(--accent-gold)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FaArrowLeft /> {step === 2 ? 'Back to Details' : 'Back'}
                </button>
                <div style={{ display: 'flex', gap: '10px' }}>
                    <StepIndicator active={step >= 1} current={step === 1} label="Details" />
                    {hasCharges && <StepIndicator active={step >= 2} current={step === 2} label="Payment" />}
                </div>
            </div>

            <div className="glass-panel" style={{ padding: '30px', position: 'relative', overflow: 'hidden' }}>
                {step === 1 ? (
                    <>
                        <h2 style={{ marginBottom: '25px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FaClipboardList /> Booking Details
                        </h2>

                        <div style={summaryBox}>
                            <div style={summaryRow}><span>Venue</span> <strong>{hall.name}</strong></div>
                            <div style={summaryRow}><span>Schedule</span> <strong>{date} | {timeSlot}</strong></div>
                        </div>

                        <form onSubmit={handleFormSubmit}>
                            <div style={{ marginBottom: '20px' }}>
                                <label style={labelStyle}>Purpose of Booking *</label>
                                <input required type="text" value={purpose} onChange={(e) => setPurpose(e.target.value)} style={inputStyle} placeholder="e.g. Annual General Meeting" />
                            </div>

                            {!location.state?.originalDate && (
                                <div style={{ marginBottom: '20px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '20px' }}>
                                    <label style={labelStyle}>Responsible Person (Max 1)</label>
                                    
                                    <div style={{ display: 'grid', gap: '10px', marginBottom: '15px' }}>
                                        {responsiblePersons.map(p => (
                                            <div key={p.uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.05)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
                                                <div>
                                                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>{p.name}</div>
                                                    <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)' }}>{p.email} | {p.role}</div>
                                                </div>
                                                <button type="button" onClick={() => handleRemovePerson(p.uid)} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer', fontSize: '0.9rem' }}>
                                                    Remove
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    {responsiblePersons.length < 1 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                            <div style={{ display: 'flex', gap: '10px' }}>
                                                <input 
                                                    type="text" 
                                                    value={personCode} 
                                                    onChange={(e) => setPersonCode(e.target.value)} 
                                                    style={{ ...inputStyle, flex: 1 }} 
                                                    placeholder="Paste User Profile Code..." 
                                                />
                                                <button 
                                                    type="button" 
                                                    onClick={handleAddPerson} 
                                                    disabled={loadingPerson}
                                                    style={{ background: 'var(--accent-gold)', border: 'none', color: 'var(--primary-maroon)', fontWeight: 'bold', padding: '0 20px', borderRadius: '10px', cursor: 'pointer', transition: 'opacity 0.2s' }}
                                                >
                                                    {loadingPerson ? 'Adding...' : 'Add'}
                                                </button>
                                            </div>
                                            
                                            <button 
                                                type="button"
                                                onClick={() => setShowScanner(true)}
                                                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'rgba(255, 255, 255, 0.05)', border: '1px dashed var(--accent-gold)', color: 'var(--accent-gold)', padding: '12px', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', transition: 'all 0.2s' }}
                                                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.1)'}
                                                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                                            >
                                                Scan Member QR Code
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div style={{ marginBottom: '30px' }}>
                                <label style={labelStyle}>Additional Notes</label>
                                <textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} style={inputStyle} placeholder="Any specific requirements?" />
                            </div>

                            <button className="btn-primary" style={actionBtn}>
                                {hasCharges ? 'Review & Pay' : 'Confirm Booking'}
                            </button>
                        </form>
                    </>
                ) : (
                    <form onSubmit={handlePaymentSubmit}>
                        <h2 style={{ marginBottom: '25px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FaCreditCard /> Secure Payment
                        </h2>

                        <div style={{ ...summaryBox, background: 'var(--primary-maroon)', border: '1px solid var(--accent-gold)' }}>
                            <div style={{ ...summaryRow, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '15px' }}>
                                <span>Reservation Fee</span>
                                <span style={{ fontSize: '1.4rem', color: 'var(--accent-gold)', fontWeight: 'bold' }}>Rs. {hall.charges}</span>
                            </div>
                            <div style={{ paddingTop: '10px', fontSize: '0.85rem', color: 'rgba(255,255,255,0.7)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <FaLock size={12} /> SSL Secure Encrypted Payment
                            </div>
                        </div>

                        <div style={{ display: 'grid', gap: '15px', marginBottom: '25px' }}>
                            <div>
                                <label style={labelStyle}>Cardholder Name</label>
                                <input required type="text" style={inputStyle} placeholder="As printed on card" value={paymentData.nameOnCard} onChange={e => setPaymentData({ ...paymentData, nameOnCard: e.target.value })} />
                            </div>
                            <div>
                                <label style={labelStyle}>Card Number</label>
                                <input required type="text" style={inputStyle} placeholder="0000 0000 0000 0000" maxLength="16" value={paymentData.cardNumber} onChange={e => setPaymentData({ ...paymentData, cardNumber: e.target.value })} />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                                <div>
                                    <label style={labelStyle}>Expiry (MM/YY)</label>
                                    <input required type="text" style={inputStyle} placeholder="MM/YY" maxLength="5" value={paymentData.expiry} onChange={e => setPaymentData({ ...paymentData, expiry: e.target.value })} />
                                </div>
                                <div>
                                    <label style={labelStyle}>CVC</label>
                                    <input required type="password" style={inputStyle} placeholder="123" maxLength="3" value={paymentData.cvc} onChange={e => setPaymentData({ ...paymentData, cvc: e.target.value })} />
                                </div>
                            </div>
                        </div>

                        <button className="btn-primary" style={actionBtn} disabled={loading}>
                            {loading ? 'Processing Payment...' : `Pay Rs. ${hall.charges}`}
                        </button>
                    </form>
                )}
            </div>

            {showScanner && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' }}>
                    <div style={{ background: '#1a1a1a', border: '1px solid var(--glass-border)', padding: '30px', borderRadius: '20px', width: '100%', maxWidth: '450px', position: 'relative' }}>
                        <h3 style={{ color: 'var(--accent-gold)', marginBottom: '10px', fontSize: '1.4rem' }}>Scan Profile QR</h3>
                        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem', marginBottom: '20px' }}>Align the member's profile QR code within the camera scanner frame.</p>
                        
                        <div style={{ borderRadius: '15px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: '#000', marginBottom: '20px' }}>
                            <div id="reader-web"></div>
                        </div>

                        <button 
                            type="button"
                            onClick={() => setShowScanner(false)}
                            style={{ width: '100%', padding: '12px', borderRadius: '10px', background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: 'white', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

const StepIndicator = ({ active, current, label }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: active ? 1 : 0.3 }}>
        <div style={{
            width: '24px', height: '24px', borderRadius: '50%',
            background: current ? 'var(--accent-gold)' : (active ? '#2ecc71' : 'rgba(255,255,255,0.1)'),
            color: 'var(--primary-maroon)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 'bold'
        }}>
            {active && !current ? <FaCheck /> : (label === 'Details' ? '1' : '2')}
        </div>
        <span style={{ fontSize: '0.8rem', fontWeight: current ? 'bold' : 'normal', color: current ? 'var(--accent-gold)' : 'white' }}>{label}</span>
    </div>
);

const summaryBox = {
    background: 'rgba(255,255,255,0.05)', borderRadius: '12px', padding: '20px', marginBottom: '25px', border: '1px solid var(--glass-border)'
};

const summaryRow = {
    display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '1rem'
};

const inputStyle = {
    width: '100%', padding: '14px', borderRadius: '10px',
    border: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.08)',
    color: 'white', outline: 'none', transition: 'border 0.3s ease', boxSizing: 'border-box'
};

const labelStyle = { display: 'block', marginBottom: '8px', color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem' };

const actionBtn = { width: '100%', padding: '18px', fontSize: '1.1rem', fontWeight: 'bold', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px' };

export default BookingForm;
