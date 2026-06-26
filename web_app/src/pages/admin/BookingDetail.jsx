import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { bookingService, hallService, userService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { FaArrowLeft, FaCheckCircle, FaTimesCircle, FaUser, FaCalendarDay, FaClock, FaUniversity, FaDownload, FaUsers, FaMapMarkerAlt, FaSnowflake } from 'react-icons/fa';
import LocationView from '../../components/LocationView';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import logo from '../../assets/logo.png';

const BookingDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [userPermissions, setUserPermissions] = useState({});
    const [userRole, setUserRole] = useState(null);
    const [booking, setBooking] = useState(null);
    const [hall, setHall] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showRejectForm, setShowRejectForm] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');
    const [isExporting, setIsExporting] = useState(false);
    const receiptRef = React.useRef();

    useEffect(() => {
        loadBooking();
        checkPermissions();
    }, [id]);

    const checkPermissions = async () => {
        const user = authService.auth.currentUser;
        if (user) {
            const [role, perms] = await Promise.all([
                authService.getUserRole(user.uid),
                authService.getUserPermissions(user.uid)
            ]);
            setUserRole(role);
            setUserPermissions(perms);
        }
    };

    const isAdmin = userRole === 'admin';
    const canManageBookings = isAdmin || userPermissions.manage_bookings;

    const loadBooking = async () => {
        if (!id) return;
        setLoading(true);
        try {
            const data = await bookingService.getBooking(id);
            if (!data) {
                setBooking(null);
                setLoading(false);
                return;
            }

            // [NEW] Check department permissions for Dept Admins
            const user = authService.auth.currentUser;
            if (user) {
                const profile = await userService.getUserProfile(user.uid);
                if (profile && profile.role === 'Department_Admin' && profile.departmentId) {
                    const hDataForCheck = await hallService.getHall(data.hallId);
                    if (hDataForCheck && hDataForCheck.departmentId !== profile.departmentId) {
                        alert('You do not have permission to view bookings for this department.');
                        navigate('/admin');
                        return;
                    }
                }
            }

            setBooking(data);
            if (data && data.hallId) {
                const hData = await hallService.getHall(data.hallId);
                setHall(hData);
            }
        } catch (error) {
            console.error('Error loading booking:', error);
            setBooking(null);
        } finally {
            setLoading(false);
        }
    };

    const handleOpenLocation = () => {
        if (hall && (hall.latitude || hall.longitude)) {
            window.open(`https://www.google.com/maps?q=${hall.latitude},${hall.longitude}`, '_blank');
        }
    };

    const handleUpdateStatus = async (status) => {
        if (status === 'rejected' && !showRejectForm) {
            setShowRejectForm(true);
            return;
        }

        const confirmMsg = status === 'approved'
            ? 'Mark this booking as approved?'
            : `Mark this booking as rejected${rejectionReason ? ' with reason: ' + rejectionReason : ''}?`;

        if (!window.confirm(confirmMsg)) return;

        const updateData = { status };
        if (status === 'rejected' && rejectionReason) {
            updateData.rejectionReason = rejectionReason;
        }

        await bookingService.updateBooking(id, updateData);
        setShowRejectForm(false);
        setRejectionReason('');
        loadBooking();
    };

    const generatePDF = async () => {
        if (!receiptRef.current) return;
        setIsExporting(true);

        try {
            const mapUrl = hall && (hall.latitude || hall.longitude) ? `https://www.google.com/maps?q=${hall.latitude},${hall.longitude}` : null;

            // Get target element position before canvas capture
            const locationEl = document.getElementById('pdf-location-link');
            let linkPos = null;
            if (locationEl && mapUrl) {
                const rect = locationEl.getBoundingClientRect();
                const containerRect = receiptRef.current.getBoundingClientRect();
                linkPos = {
                    x: rect.left - containerRect.left,
                    y: rect.top - containerRect.top,
                    w: rect.width,
                    h: rect.height
                };
            }

            const canvas = await html2canvas(receiptRef.current, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff', // Match light theme background for PDF
                logging: false
            });

            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

            // Render slip with 10mm top padding
            pdf.addImage(imgData, 'PNG', 0, 10, pdfWidth, pdfHeight);

            // Add Clickable Link overlay on top of the rendered text inside the PDF
            if (linkPos && mapUrl) {
                const scale = pdfWidth / receiptRef.current.offsetWidth;
                pdf.link(
                    linkPos.x * scale,
                    (linkPos.y * scale) + 10, // Adjust by top offset
                    linkPos.w * scale,
                    linkPos.h * scale,
                    { url: mapUrl }
                );
            }

            pdf.save(`Booking_${booking.id.substr(0, 8)}.pdf`);
        } catch (error) {
            console.error('PDF Generation Error:', error);
            alert('Failed to generate PDF. Please try again.');
        } finally {
            setIsExporting(false);
        }
    };

    if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>Loading Booking Details...</div>;
    if (!booking) return <div style={{ padding: '40px', textAlign: 'center' }}>Booking not found.</div>;

    return (
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button onClick={() => navigate((isAdmin || userPermissions.view_dashboard) ? '/admin' : '/my-bookings')} style={{ background: 'none', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}><FaArrowLeft /></button>
                    <h2 style={{ color: 'var(--text-main)' }}>Booking Details</h2>
                </div>
                <button
                    onClick={generatePDF}
                    disabled={isExporting}
                    style={{
                        padding: '10px 20px',
                        borderRadius: '10px',
                        background: 'var(--accent-gold)',
                        color: 'var(--primary-maroon)',
                        border: 'none',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        transition: 'all 0.3s'
                    }}
                    onMouseEnter={e => !isExporting && (e.currentTarget.style.transform = 'scale(1.05)')}
                    onMouseLeave={e => !isExporting && (e.currentTarget.style.transform = 'scale(1)')}
                >
                    <FaDownload /> {isExporting ? 'Generating...' : 'Download PDF'}
                </button>
            </div>
 
            <div ref={receiptRef} style={{ 
                padding: '40px', 
                background: '#ffffff', 
                color: '#2c3e50', 
                borderRadius: '16px', 
                boxShadow: '0 10px 30px rgba(0,0,0,0.06)', 
                border: '1px solid #eef2f5' 
            }}>
                {/* Official University Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '30px', borderBottom: '2.5px solid var(--primary-maroon)', paddingBottom: '20px' }}>
                    <img src={logo} alt="USJP Logo" style={{ height: '70px', width: 'auto', objectFit: 'contain' }} />
                    <div style={{ textAlign: 'left' }}>
                        <div style={{ color: 'var(--primary-maroon)', fontSize: '20px', fontWeight: 'bold', letterSpacing: '0.5px', lineHeight: '1.2' }}>
                            UNIVERSITY OF SRI JAYEWARDENEPURA
                        </div>
                        <div style={{ fontSize: '13px', color: '#555', marginTop: '4px', fontWeight: 'bold' }}>
                            Faculty of Humanities and Social Sciences (FHSS)
                        </div>
                        <div style={{ fontSize: '11px', color: '#777', marginTop: '2px' }}>
                            Official Booking Verification Receipt
                        </div>
                    </div>
                </div>
 
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '30px', borderBottom: '1px solid #eaeaea', paddingBottom: '20px' }}>
                    <div>
                        <h3 style={{ fontSize: '2rem', fontWeight: 'bold', margin: '0 0 8px 0', color: 'var(--primary-maroon)' }}>{booking.hallName}</h3>
                        <div style={{ 
                            padding: '6px 14px', 
                            borderRadius: '20px', 
                            background: booking.status === 'approved' ? '#E8F8F5' : booking.status === 'rejected' ? '#FDEDEC' : booking.status === 'cancelled' ? '#FFEAD2' : '#FEF9E7', 
                            color: booking.status === 'approved' ? '#117A65' : booking.status === 'rejected' ? '#C0392B' : booking.status === 'cancelled' ? '#D35400' : '#B7950B', 
                            display: 'inline-block', 
                            fontWeight: 'bold', 
                            fontSize: '0.8rem' 
                        }}>
                            {booking.status?.toUpperCase()}
                        </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ color: '#777', fontSize: '0.9rem' }}>Reference ID</div>
                        <div style={{ fontWeight: 'bold', fontSize: '0.85rem', color: '#111' }}>{booking.id}</div>
                    </div>
                </div>
 
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '30px' }}>
                    <section>
                        <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '15px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>User Information</h4>
                        <div style={detailRow}><FaUser color="var(--primary-maroon)" /> <span>{booking.userEmail}</span></div>
                        <div style={detailRow}><FaUniversity color="var(--primary-maroon)" /> <span>{booking.userRole || 'Student'}</span></div>
                    </section>
                    <section>
                        <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '15px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Schedule</h4>
                        <div style={detailRow}><FaCalendarDay color="var(--primary-maroon)" /> <span>{booking.date}</span></div>
                        <div style={detailRow}><FaClock color="var(--primary-maroon)" /> <span>{booking.timeSlot}</span></div>
                        {booking.charges > 0 && (
                            <div style={{ marginTop: '15px', padding: '12px', background: '#fcfcfc', borderRadius: '8px', border: '1px solid #eef2f5' }}>
                                <div style={{ fontSize: '0.8rem', color: '#777' }}>Payment Status</div>
                                <div style={{ fontWeight: 'bold', color: booking.paymentStatus === 'paid' ? '#117A65' : '#B7950B' }}>
                                    {booking.paymentStatus?.toUpperCase() || 'UNPAID'}
                                </div>
                                {booking.transactionId && (
                                    <div style={{ fontSize: '0.75rem', color: '#888', marginTop: '5px' }}>ID: {booking.transactionId}</div>
                                )}
                            </div>
                        )}
                    </section>
                </div>
 
                <div style={{ marginTop: '30px', borderTop: '1px solid #eaeaea', paddingTop: '20px' }}>
                    <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '10px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Purpose</h4>
                    <p style={{ fontSize: '1.1rem', lineHeight: '1.6', color: '#333' }}>{booking.purpose || 'No purpose provided.'}</p>
 
                    {booking.notes && (
                        <div style={{ marginTop: '20px' }}>
                            <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '10px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Additional Notes</h4>
                            <p style={{ fontStyle: 'italic', color: '#555' }}>{booking.notes}</p>
                        </div>
                    )}
 
                    {booking.responsiblePersons && booking.responsiblePersons.length > 0 && (
                        <div style={{ marginTop: '30px', borderTop: '1px solid #eaeaea', paddingTop: '20px' }}>
                            <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '15px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Responsible Persons</h4>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                                {booking.responsiblePersons.map((p, i) => (
                                    <div key={i} style={{ background: '#fcfcfc', padding: '15px', borderRadius: '10px', border: '1px solid #eef2f5' }}>
                                        <div style={{ fontWeight: 'bold', fontSize: '1rem', color: 'var(--primary-maroon)' }}>{p.name}</div>
                                        <div style={{ fontSize: '0.85rem', color: '#555', marginTop: '5px' }}>{p.email}</div>
                                        <div style={{ fontSize: '0.85rem', color: '#777', marginTop: '2px' }}>Role: {p.role}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
 
                    {booking.rejectionReason && (
                        <div style={{ marginTop: '20px', padding: '15px', background: '#FDEDEC', border: '1px solid #FADBD8', borderRadius: '8px' }}>
                            <h4 style={{ color: '#C0392B', marginBottom: '5px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Rejection Reason</h4>
                            <p style={{ color: '#5D6D7E', margin: 0 }}>{booking.rejectionReason}</p>
                        </div>
                    )}
                </div>
 
                {/* Hall Information Section */}
                {hall && (
                    <div style={{ marginTop: '40px', borderTop: '1px solid #eaeaea', paddingTop: '30px' }}>
                        <h4 style={{ color: 'var(--primary-maroon)', marginBottom: '20px', textTransform: 'uppercase', fontSize: '0.85rem', fontWeight: 'bold', letterSpacing: '1px' }}>Venue Information</h4>
 
                        <div style={{ display: 'grid', gridTemplateColumns: isExporting ? '1fr' : '1fr 1fr', gap: '30px' }}>
                            <div>
                                {hall.images && hall.images[0] && (
                                    <div style={{ borderRadius: '12px', overflow: 'hidden', height: '180px', marginBottom: '15px', border: '1px solid #eaeaea', boxShadow: '0 5px 15px rgba(0,0,0,0.04)' }}>
                                        <img src={hall.images[0]} alt={hall.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    </div>
                                )}
                                <div style={{ ...detailRow, fontSize: '0.9rem' }}><FaUsers color="var(--primary-maroon)" /> <span>Capacity: {hall.capacity} Guests</span></div>
                                
                                {hall && (hall.latitude || hall.longitude) ? (
                                    <div 
                                        id="pdf-location-link"
                                        onClick={handleOpenLocation}
                                        style={{ 
                                            ...detailRow, 
                                            fontSize: '0.92rem', 
                                            marginBottom: '8px', 
                                            cursor: 'pointer', 
                                            display: 'flex', 
                                            alignItems: 'center', 
                                            gap: '12px',
                                            transition: 'all 0.2s',
                                            padding: '4px 8px',
                                            marginLeft: '-8px',
                                            borderRadius: '6px'
                                        }}
                                        onMouseEnter={e => {
                                            e.currentTarget.style.backgroundColor = '#FEF5F5';
                                            e.currentTarget.style.color = 'var(--primary-maroon)';
                                        }}
                                        onMouseLeave={e => {
                                            e.currentTarget.style.backgroundColor = 'transparent';
                                            e.currentTarget.style.color = '#333';
                                        }}
                                        title="Click to open Google Maps"
                                    >
                                        <FaMapMarkerAlt color="var(--primary-maroon)" size={16} /> 
                                        <span style={{ textDecoration: 'underline', fontWeight: 'bold' }}>
                                            {hall.location} (Click to View Map)
                                        </span>
                                    </div>
                                ) : (
                                    <div style={{ ...detailRow, fontSize: '0.9rem', marginBottom: '5px' }}>
                                        <FaMapMarkerAlt color="var(--primary-maroon)" /> 
                                        <span>{hall.location}</span>
                                    </div>
                                )}
                            </div>
                            <div>
                                <h5 style={{ color: 'var(--primary-maroon)', marginBottom: '12px', fontSize: '1rem', fontWeight: 'bold' }}>Key Amenities</h5>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    {hall.features && hall.features.map((f, i) => (
                                        <span key={i} style={{ 
                                            padding: '6px 12px', 
                                            borderRadius: '20px', 
                                            background: '#FEF5F5', 
                                            color: 'var(--primary-maroon)', 
                                            fontSize: '0.78rem', 
                                            fontWeight: 'bold',
                                            border: '1px solid #FADBD8' 
                                        }}>
                                            {f}
                                        </span>
                                    ))}
                                </div>
                                <p style={{ marginTop: '15px', fontSize: '0.88rem', color: '#555', lineHeight: '1.6' }}>
                                    {hall.description}
                                </p>
                            </div>
                        </div>
                    </div>
                )}
            </div>
 
            {/* Interactive Location Map (Not in PDF) */}
            {!isExporting && hall && (hall.latitude || hall.longitude) && (
                <div style={{ marginTop: '30px' }}>
                    <LocationView
                        lat={hall.latitude}
                        lng={hall.longitude}
                        hallName={hall.name}
                    />
                </div>
            )}
 
            {/* Admin Management Section (Not in PDF) */}
            {!isExporting && canManageBookings && booking.status === 'pending' && (
                <div style={{ marginTop: '40px' }}>
                    {!showRejectForm ? (
                        <div style={{ display: 'flex', gap: '20px' }}>
                            <button onClick={() => handleUpdateStatus('approved')} className="btn-primary" style={{ flex: 1, padding: '15px', background: '#2ecc71', borderColor: '#2ecc71', color: 'white' }}>
                                <FaCheckCircle /> Approve Booking
                            </button>
                            <button onClick={() => setShowRejectForm(true)} style={{ flex: 1, padding: '15px', borderRadius: '12px', border: '1px solid #e74c3c', background: 'transparent', color: '#e74c3c' }}>
                                <FaTimesCircle /> Reject Booking
                            </button>
                        </div>
                    ) : (
                        <div style={{ padding: '30px', background: '#ffffff', border: '1px solid #e74c3c', borderRadius: '16px', boxShadow: '0 10px 30px rgba(0,0,0,0.06)' }}>
                            <h4 style={{ color: '#e74c3c', marginBottom: '15px', fontWeight: 'bold' }}>Provide a reason for rejection</h4>
                            <textarea
                                value={rejectionReason}
                                onChange={(e) => setRejectionReason(e.target.value)}
                                placeholder="Enter rejection reason here..."
                                style={{
                                    width: '100%',
                                    background: '#ffffff',
                                    border: '1px solid #eaeaea',
                                    borderRadius: '8px',
                                    padding: '12px',
                                    color: '#333',
                                    minHeight: '100px',
                                    marginBottom: '15px'
                                }}
                            />
                            <div style={{ display: 'flex', gap: '10px' }}>
                                <button onClick={() => handleUpdateStatus('rejected')} style={{ flex: 1, padding: '12px', background: '#e74c3c', color: 'white', border: 'none', borderRadius: '8px' }}>
                                    Confirm Rejection
                                </button>
                                <button onClick={() => { setShowRejectForm(false); setRejectionReason(''); }} style={{ flex: 1, padding: '12px', background: 'transparent', color: '#666', border: '1px solid #ddd', borderRadius: '8px' }}>
                                    Cancel
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
 
const detailRow = {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '10px',
    fontSize: '1rem',
    color: '#333'
};
 
export default BookingDetail;
