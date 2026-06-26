import React, { useEffect, useState } from 'react';
import { firestoreService, userService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { FaArrowLeft, FaTrash, FaPlus, FaImage, FaCheckCircle, FaTimesCircle, FaEdit, FaEye } from 'react-icons/fa';
import ImageUpload from '../../components/ImageUpload';
import imageCompression from 'browser-image-compression';

const ManageSlider = () => {
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [images, setImages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [activeTab, setActiveTab] = useState('all'); // all, pending, approved

    const [newImage, setNewImage] = useState({
        title: '',
        subtitle: '',
        description: '',
        eventDate: '',
        location: '',
        linkType: 'none', // none, detail, external
        targetUrl: '',
        imageUrl: '',
        order: 0,
        status: 'pending'
    });

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        const checkPerms = async () => {
            try {
                const currentUser = authService.auth.currentUser;
                if (!currentUser) {
                    navigate('/login');
                    return;
                }
                const profile = await userService.getUserProfile(currentUser.uid);
                setUser(profile);
                const perms = await authService.getUserPermissions(currentUser.uid);
                
                // Match backend isStaff/isAdmin definitions
                const userRole = profile?.role?.toLowerCase() || 'student';
                const staffRoles = ['admin', 'board', 'slider_manager', 'slider manager'];
                const adminStatus = perms.manage_slider || staffRoles.includes(userRole);
                
                setIsAdmin(adminStatus);
                loadSlider(currentUser.uid, adminStatus);
            } catch (err) {
                console.error("Auth error in ManageSlider:", err);
                setLoading(false);
            }
        };

        checkPerms();
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const loadSlider = async (uid, admin, statusFilter) => {
        setLoading(true);
        // If admin, load everything. If student, load only their own.
        const data = await firestoreService.getSliderImages({
            isAdmin: admin || isAdmin,
            createdBy: (admin || isAdmin) ? null : (uid || (user ? user.uid : null)),
            status: statusFilter || (activeTab !== 'all' ? activeTab : null)
        });
        setImages(data);
        setLoading(false);
    };

    const handleAdd = async (e) => {
        e.preventDefault();
        if (!newImage.imageUrl) return;
        setLoading(true);
        try {
            const payload = {
                ...newImage,
                order: editingId ? newImage.order : images.length,
                createdBy: user?.uid || 'anon',
                creatorName: user?.name || 'Anonymous',
                status: isAdmin ? 'approved' : 'pending'
            };

            if (editingId) {
                await firestoreService.updateSliderImage(editingId, {
                    ...payload,
                    status: isAdmin ? payload.status : 'pending' // Re-verify on edit if not admin
                });
                alert('Slide updated successfully!');
            } else {
                await firestoreService.createSliderImage(payload);
                alert(isAdmin ? 'Slide added successfully!' : 'Slide submitted for admin review!');
            }

            setNewImage({
                title: '',
                subtitle: '',
                description: '',
                eventDate: '',
                location: '',
                linkType: 'none',
                targetUrl: '',
                imageUrl: '',
                order: 0,
                status: 'pending'
            });
            setEditingId(null);
            loadSlider();
        } catch (err) {
            alert('Error saving slide: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (item) => {
        setNewImage({
            ...item,
            status: item.status || 'pending'
        });
        setEditingId(item.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleStatusUpdate = async (id, status) => {
        if (!window.confirm(`Mark this slide as ${status}?`)) return;
        setLoading(true);
        try {
            await firestoreService.updateSliderImage(id, { status });
            loadSlider();
        } catch (err) {
            alert('Error updating status: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleImageUpload = async (file) => {
        setLoading(true);
        try {
            // Compression Options
            const options = {
                maxSizeMB: 0.19, // < 200KB
                maxWidthOrHeight: 1280,
                useWebWorker: true
            };
            const compressedFile = await imageCompression(file, options);
            const { uploadImageToCloudinary } = await import('../../services/cloudinary');
            const url = await uploadImageToCloudinary(compressedFile);
            setNewImage({ ...newImage, imageUrl: url });
        } catch (error) {
            alert('Image processing failed: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Delete this slider image?')) return;
        await firestoreService.deleteSliderImage(id);
        loadSlider();
    };

    return (
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}><FaArrowLeft /></button>
                    <h2 style={{ color: 'var(--text-main)' }}>Manage Slider Content</h2>
                </div>
                {isAdmin && <div className="badge-gold">Admin Mode</div>}
            </div>

            <form onSubmit={handleAdd} className="glass-panel" style={{ padding: '30px', marginBottom: '30px', borderRadius: '20px', border: editingId ? '1px solid var(--accent-gold)' : '1px solid var(--glass-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                    <h3 style={{ margin: 0, color: 'var(--accent-gold)' }}>{editingId ? 'Edit Slide' : 'Add New Slide'}</h3>
                    {editingId && (
                        <button type="button" onClick={() => {
                            setEditingId(null);
                            setNewImage({ title: '', subtitle: '', description: '', eventDate: '', location: '', linkType: 'none', targetUrl: '', imageUrl: '', order: 0, status: 'pending' });
                        }} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 'bold' }}>Cancel Edit</button>
                    )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '25px', marginBottom: '20px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                        <div>
                            <label style={labelStyle}>Headline (Main Title)*</label>
                            <input
                                required
                                placeholder="e.g., University Annual Gala"
                                value={newImage.title}
                                onChange={(e) => setNewImage({ ...newImage, title: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                        <div>
                            <label style={labelStyle}>Subtitle (Optional)</label>
                            <input
                                placeholder="e.g., An evening of excellence and celebration"
                                value={newImage.subtitle}
                                onChange={(e) => setNewImage({ ...newImage, subtitle: e.target.value })}
                                style={inputStyle}
                            />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                                <label style={labelStyle}>Event Date (Optional)</label>
                                <input
                                    type="date"
                                    value={newImage.eventDate}
                                    onChange={(e) => setNewImage({ ...newImage, eventDate: e.target.value })}
                                    style={inputStyle}
                                />
                            </div>
                            <div>
                                <label style={labelStyle}>Location (Optional)</label>
                                <input
                                    placeholder="e.g., Main Hall"
                                    value={newImage.location}
                                    onChange={(e) => setNewImage({ ...newImage, location: e.target.value })}
                                    style={inputStyle}
                                />
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                        <div>
                            <label style={labelStyle}>Image Upload*</label>
                            {newImage.imageUrl ? (
                                <div style={{ position: 'relative', width: '100%', height: '145px', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--accent-gold)' }}>
                                    <img src={newImage.imageUrl} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    <button
                                        type="button"
                                        onClick={() => setNewImage({ ...newImage, imageUrl: '' })}
                                        style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(231, 76, 60, 0.9)', color: 'white', border: 'none', borderRadius: '50%', width: '30px', height: '30px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}
                                    >✕</button>
                                </div>
                            ) : (
                                <div style={{ minHeight: '145px' }}>
                                    {/* Using custom upload logic to include compression */}
                                    <div
                                        onClick={() => document.getElementById('slider-file-input').click()}
                                        style={{
                                            height: '145px', border: '2px dashed var(--glass-border)', borderRadius: '12px',
                                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                            cursor: 'pointer', background: 'rgba(255,255,255,0.02)', gap: '10px'
                                        }}
                                    >
                                        <FaPlus style={{ fontSize: '24px', color: 'var(--text-muted)' }} />
                                        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Click to Upload (&lt; 200KB)</span>
                                        <input
                                            id="slider-file-input"
                                            type="file"
                                            accept="image/*"
                                            style={{ display: 'none' }}
                                            onChange={(e) => e.target.files[0] && handleImageUpload(e.target.files[0])}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                        <div>
                            <label style={labelStyle}>Interactivity (Click action)</label>
                            <select
                                value={newImage.linkType}
                                onChange={(e) => setNewImage({ ...newImage, linkType: e.target.value })}
                                style={inputStyle}
                            >
                                <option value="none">None (Static Image)</option>
                                <option value="detail">Internal (Show Detail Page)</option>
                                <option value="external">External (Link to website)</option>
                            </select>
                        </div>
                        {newImage.linkType === 'external' && (
                            <div>
                                <label style={labelStyle}>External URL</label>
                                <input
                                    type="url"
                                    placeholder="https://example.com"
                                    value={newImage.targetUrl}
                                    onChange={(e) => setNewImage({ ...newImage, targetUrl: e.target.value })}
                                    style={inputStyle}
                                />
                            </div>
                        )}
                    </div>
                </div>

                <div style={{ marginBottom: '25px' }}>
                    <label style={labelStyle}>Description / Event Details</label>
                    <textarea
                        placeholder="Provide more details about the event or advertisement..."
                        value={newImage.description}
                        onChange={(e) => setNewImage({ ...newImage, description: e.target.value })}
                        style={{ ...inputStyle, minHeight: '100px', resize: 'vertical', fontFamily: 'inherit' }}
                    />
                </div>

                <button type="submit" className="btn-primary" style={{ padding: '12px 30px', width: '100%', borderRadius: '12px' }} disabled={loading || !newImage.imageUrl}>
                    {loading ? (editingId ? 'Updating...' : 'Adding...') : <>{editingId ? <FaEdit /> : <FaPlus />} {editingId ? 'Update Slide' : 'Add New Slide'}</>}
                </button>
            </form>

            <div style={{ display: 'grid', gap: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                    <h3 style={{ margin: 0, color: 'var(--text-main)' }}>
                        {isAdmin ? 'Slider Management' : 'My Submissions'}
                    </h3>
                    
                    {isAdmin && (
                        <div style={{ display: 'flex', gap: '10px', background: 'rgba(255,255,255,0.05)', padding: '5px', borderRadius: '10px' }}>
                            {['all', 'pending', 'approved'].map(tab => (
                                <button
                                    key={tab}
                                    onClick={() => {
                                        setActiveTab(tab);
                                        loadSlider(null, true, tab === 'all' ? null : tab);
                                    }}
                                    style={{
                                        padding: '5px 15px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        fontSize: '0.8rem',
                                        fontWeight: 'bold',
                                        cursor: 'pointer',
                                        backgroundColor: activeTab === tab ? 'var(--accent-gold)' : 'transparent',
                                        color: activeTab === tab ? 'black' : 'white',
                                        transition: 'all 0.3s'
                                    }}
                                >
                                    {tab.toUpperCase()}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {images.length === 0 && !loading && (
                    <div className="glass-panel" style={{ padding: '40px', textAlign: 'center', color: '#888' }}>
                        {activeTab === 'pending' ? 'No pending submissions to review.' : 'No slides found.'}
                    </div>
                )}
                {images.map(img => (
                    <div key={img.id} className="glass-panel" style={{ padding: '20px', display: 'flex', gap: '25px', alignItems: 'flex-start', borderRadius: '16px' }}>
                        <div style={{ position: 'relative' }}>
                            <img src={img.imageUrl} alt={img.title} style={{ width: '180px', height: '100px', objectFit: 'cover', borderRadius: '12px', border: '1px solid var(--glass-border)' }} />
                            <div style={{ position: 'absolute', bottom: '5px', right: '5px', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '2px 8px', borderRadius: '10px', fontSize: '0.7rem' }}>
                                #{img.order + 1}
                            </div>
                        </div>
                        <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <div>
                                    <h4 style={{ margin: '0 0 5px 0', color: 'var(--accent-gold)', fontSize: '1.2rem' }}>{img.title || 'Untitled Slide'}</h4>
                                    <div style={{ 
                                        display: 'inline-block', 
                                        padding: '2px 8px', 
                                        borderRadius: '4px', 
                                        fontSize: '0.7rem', 
                                        fontWeight: 'bold',
                                        backgroundColor: img.status?.toLowerCase() === 'approved' ? 'rgba(46, 125, 50, 0.2)' : img.status?.toLowerCase() === 'rejected' ? 'rgba(198, 40, 40, 0.2)' : 'rgba(239, 108, 0, 0.2)',
                                        color: img.status?.toLowerCase() === 'approved' ? '#2E7D32' : img.status?.toLowerCase() === 'rejected' ? '#C62828' : '#EF6C00',
                                        marginBottom: '10px'
                                    }}>
                                        {img.status?.toUpperCase() || 'PENDING'}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <button onClick={() => navigate(`/slider/${img.id}`)} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'rgba(255, 255, 255, 0.1)', color: 'white', cursor: 'pointer' }} title="Review Details">
                                        <FaEye />
                                    </button>
                                    {isAdmin && img.status?.toLowerCase() === 'pending' && (
                                        <>
                                            <button onClick={() => handleStatusUpdate(img.id, 'approved')} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'rgba(46, 125, 50, 0.1)', color: '#2E7D32', cursor: 'pointer' }} title="Approve">
                                                <FaCheckCircle />
                                            </button>
                                            <button onClick={() => handleStatusUpdate(img.id, 'rejected')} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'rgba(198, 40, 40, 0.1)', color: '#C62828', cursor: 'pointer' }} title="Reject">
                                                <FaTimesCircle />
                                            </button>
                                        </>
                                    )}
                                    <button onClick={() => handleEdit(img)} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'rgba(52, 152, 219, 0.1)', color: '#3498db', cursor: 'pointer' }}>
                                        <FaEdit />
                                    </button>
                                    <button onClick={() => handleDelete(img.id)} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'rgba(231, 76, 60, 0.1)', color: '#e74c3c', cursor: 'pointer' }}>
                                        <FaTrash />
                                    </button>
                                </div>
                            </div>
                            {img.subtitle && <div style={{ fontSize: '0.9rem', color: '#ccc', marginBottom: '8px' }}>{img.subtitle}</div>}
                            {isAdmin && img.creatorName && <div style={{ fontSize: '0.8rem', color: 'var(--accent-gold)', marginBottom: '5px' }}>Submitted by: {img.creatorName}</div>}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '15px', color: '#888', fontSize: '0.8rem' }}>
                                {img.eventDate && <span>📅 {img.eventDate}</span>}
                                {img.location && <span>📍 {img.location}</span>}
                                <span>🔗 {img.linkType === 'none' ? 'Static' : img.linkType === 'detail' ? 'Detail Page' : 'External Link'}</span>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const labelStyle = {
    display: 'block',
    marginBottom: '8px',
    fontSize: '0.85rem',
    color: 'rgba(255,255,255,0.6)',
    fontWeight: '500'
};

const inputStyle = {
    width: '100%',
    padding: '12px',
    borderRadius: '10px',
    border: '1px solid var(--glass-border)',
    background: 'rgba(255,255,255,0.05)',
    color: 'white',
    outline: 'none',
    boxSizing: 'border-box',
    fontSize: '0.95rem'
};

export default ManageSlider;
