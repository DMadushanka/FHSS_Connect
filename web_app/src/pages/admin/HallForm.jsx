import React, { useState, useEffect } from 'react';
import { hallService, miscService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { useNavigate, useParams } from 'react-router-dom';
import { FaSave, FaArrowLeft, FaMapMarkerAlt, FaLocationArrow } from 'react-icons/fa';
import ImageUpload from '../../components/ImageUpload';
import MapLibreLocationPicker from '../../components/MapLibreLocationPicker';
import LocationSearchBar from '../../components/LocationSearchBar';

const HallForm = () => {
    const navigate = useNavigate();
    const { id } = useParams();
    const isEdit = Boolean(id);
    const [loading, setLoading] = useState(false);
    const [fetching, setFetching] = useState(isEdit);
    const [hallData, setHallData] = useState({
        name: '',
        capacity: '',
        charges: '',
        location: '',
        latitude: null,
        longitude: null,
        description: '',
        features: [],
        images: [],
        isCharged: false,
        departmentId: '',
        departmentName: '',
        hallType: 'Lecture Hall'
    });
    const [departments, setDepartments] = useState([]);
    const [userProfile, setUserProfile] = useState(null);
    const [userRole, setUserRole] = useState(null);
    const [isGettingLocation, setIsGettingLocation] = useState(false);
    const [selectedTypes, setSelectedTypes] = useState(['Lecture Hall']);

    const venueTypeOptions = [
        { value: 'Lecture Hall', label: 'Lecture Hall', icon: '🏫' },
        { value: 'Auditorium', label: 'Auditorium', icon: '🎤' },
        { value: 'Laboratory', label: 'Laboratory', icon: '🧪' },
        { value: 'Exam Hall', label: 'Exam Hall', icon: '📝' },
        { value: 'Meeting Room', label: 'Meeting Room', icon: '👥' },
        { value: 'Other', label: 'Other', icon: '🏛️' }
    ];

    const getCategoryKey = (catStr) => {
        if (catStr === 'Lecture Hall') return 'lecture';
        if (catStr === 'Auditorium') return 'auditorium';
        if (catStr === 'Laboratory' || catStr === 'Lab') return 'lab';
        if (catStr === 'Exam Hall') return 'exam';
        if (catStr === 'Meeting Room') return 'meeting';
        return catStr.toLowerCase();
    };

    const handleToggleType = (typeVal) => {
        setSelectedTypes(prev => {
            const isSelected = prev.includes(typeVal);
            if (isSelected) {
                if (prev.length === 1) return prev;
                return prev.filter(t => t !== typeVal);
            } else {
                return [...prev, typeVal];
            }
        });
    };



    useEffect(() => {
        const checkPerms = async () => {
            const user = authService.auth.currentUser;
            if (!user) {
                navigate('/login');
                return;
            }
            const perms = await authService.getUserPermissions(user.uid);
            if (!perms.manage_halls) {
                alert('You do not have permission to add or edit halls.');
                navigate('/admin/halls');
                return;
            }
            setUserProfile(user);
            const role = await authService.getUserRole(user.uid);
            setUserRole(role);
            loadDepartments(user, role);
            if (isEdit) {
                fetchHall();
            }
        };

        checkPerms();
    }, [id]);

    const fetchHall = async () => {
        try {
            const data = await hallService.getHall(id);
            if (data) {
                let initialTypes = [];
                if (data.types && Array.isArray(data.types)) {
                    initialTypes = data.types.map(t => {
                        if (t === 'lecture') return 'Lecture Hall';
                        if (t === 'auditorium') return 'Auditorium';
                        if (t === 'lab') return 'Laboratory';
                        if (t === 'exam') return 'Exam Hall';
                        if (t === 'meeting') return 'Meeting Room';
                        return t.charAt(0).toUpperCase() + t.slice(1);
                    });
                } else if (data.hallType || data.type) {
                    const typeStr = data.hallType || data.type;
                    initialTypes = typeStr.split(',').map(s => s.trim());
                }

                setHallData({
                    name: data.name || '',
                    capacity: data.capacity || '',
                    charges: data.charges || '',
                    location: data.location || '',
                    latitude: data.latitude || null,
                    longitude: data.longitude || null,
                    description: data.description || '',
                    features: data.features || [],
                    images: data.images || [],
                    isCharged: data.isCharged || false,
                    departmentId: data.departmentId || '',
                    departmentName: data.departmentName || '',
                    hallType: data.hallType || data.type || 'Lecture Hall'
                });
                setSelectedTypes(initialTypes.length > 0 ? initialTypes : ['Lecture Hall']);
            } else {
                alert('Hall not found');
                navigate('/admin/halls');
            }
        } catch (error) {
            console.error('Error fetching hall:', error);
            alert('Error loading hall details');
        } finally {
            setFetching(false);
        }
    };

    const loadDepartments = async (user, role) => {
        try {
            const depts = await miscService.getDepartments();
            setDepartments(depts);

            // If user is a Dept Admin, auto-assign their department
            if (role === 'Department_Admin') {
                const fullUser = await firestoreService.getDoc('users', user.uid);
                if (fullUser && fullUser.departmentId) {
                    setHallData(prev => ({
                        ...prev,
                        departmentId: fullUser.departmentId,
                        departmentName: fullUser.department || fullUser.departmentName
                    }));
                }
            }
        } catch (error) {
            console.error('Error loading departments:', error);
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setHallData(prev => ({ ...prev, [name]: value }));
    };

    const handleLocationSelect = (lat, lng, address) => {
        setHallData(prev => ({
            ...prev,
            latitude: lat,
            longitude: lng,
            location: address || prev.location
        }));
    };

    const handleAddressChange = (address) => {
        setHallData(prev => ({ ...prev, location: address }));
    };

    const handleUseCurrentLocation = async () => {
        setIsGettingLocation(true);
        try {
            if (!navigator.geolocation) {
                alert('Geolocation is not supported by your browser');
                return;
            }

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    setHallData(prev => ({
                        ...prev,
                        latitude: lat,
                        longitude: lng
                    }));
                    setIsGettingLocation(false);
                },
                (error) => {
                    console.error('Geolocation error:', error);
                    alert('Unable to get your location. Please check permissions.');
                    setIsGettingLocation(false);
                }
            );
        } catch (error) {
            console.error('Location error:', error);
            setIsGettingLocation(false);
        }
    };



    const handleToggleFeature = (feature) => {
        setHallData(prev => {
            const features = prev.features.includes(feature)
                ? prev.features.filter(f => f !== feature)
                : [...prev.features, feature];
            return { ...prev, features };
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = {
                ...hallData,
                hallType: selectedTypes.join(', '),
                type: selectedTypes.join(', '),
                types: selectedTypes.map(getCategoryKey),
                capacity: parseInt(hallData.capacity) || 0,
                charges: parseInt(hallData.charges) || 0
            };

            if (isEdit) {
                await hallService.updateHall(id, data);
                alert('Hall Updated Successfully!');
            } else {
                await hallService.createHall(data);
                alert('Hall Created Successfully!');
            }
            navigate('/admin/halls');
        } catch (error) {
            console.error(error);
            alert('Error saving hall: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    const featureOptions = [
        { key: 'ac', label: 'AC', icon: '❄️' },
        { key: 'wifi', label: 'Wi-Fi', icon: '📶' },
        { key: 'projector', label: 'Projector', icon: '📽️' },
        { key: 'sound', label: 'Sound System', icon: '🔊' },
        { key: 'stage', label: 'Stage', icon: '🎭' },
        { key: 'parking', label: 'Parking', icon: '🅿️' }
    ];

    if (fetching) {
        return <div style={{ textAlign: 'center', padding: '50px', color: 'white' }}>Loading hall details...</div>;
    }

    return (
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
                <button onClick={() => navigate('/admin/halls')} style={{ background: 'none', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}><FaArrowLeft /></button>
                <h2 style={{ color: 'var(--text-main)' }}>{isEdit ? 'Edit Venue' : 'Add New Venue'}</h2>
            </div>

            <form onSubmit={handleSubmit} className="glass-panel" style={{ padding: '30px' }}>
                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Location</label>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '15px' }}>Search, use GPS, or click on map</p>

                    <LocationSearchBar onSelectLocation={handleLocationSelect} />

                    <button
                        type="button"
                        onClick={handleUseCurrentLocation}
                        disabled={isGettingLocation}
                        style={{
                            width: '100%',
                            padding: '14px 20px',
                            background: 'var(--primary-maroon)',
                            color: 'white',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '15px',
                            fontWeight: '700',
                            cursor: isGettingLocation ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '10px',
                            marginBottom: '15px',
                            opacity: isGettingLocation ? 0.6 : 1,
                            transition: 'all 0.2s'
                        }}
                    >
                        <FaLocationArrow />
                        {isGettingLocation ? 'Getting Location...' : 'Use My Current Location'}
                    </button>

                    <MapLibreLocationPicker
                        lat={hallData.latitude}
                        lng={hallData.longitude}
                        onChange={(lat, lng) => setHallData(prev => ({ ...prev, latitude: lat, longitude: lng }))}
                        onAddressChange={handleAddressChange}
                    />
                    {(hallData.latitude && hallData.longitude) && (
                        <p style={{ fontSize: '0.8rem', color: 'var(--accent-gold)', marginTop: '5px' }}>
                            <FaMapMarkerAlt /> Selected: {hallData.latitude.toFixed(4)}, {hallData.longitude.toFixed(4)}
                        </p>
                    )}

                    <input
                        name="location"
                        required
                        value={hallData.location}
                        onChange={handleChange}
                        style={{ ...inputStyle, marginTop: '15px' }}
                        placeholder="Address will auto-fill or type manually..."
                    />
                </div>

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '10px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Venue Type(s) (Select one or more) *</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        {venueTypeOptions.map(opt => {
                            const isSelected = selectedTypes.includes(opt.value);
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => handleToggleType(opt.value)}
                                    style={{
                                        padding: '12px 20px',
                                        borderRadius: '20px',
                                        border: isSelected ? '1px solid var(--accent-gold)' : '1px solid var(--glass-border)',
                                        background: isSelected ? 'var(--primary-maroon)' : 'rgba(255,255,255,0.05)',
                                        color: isSelected ? 'var(--accent-gold)' : 'white',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        transition: 'all 0.2s',
                                        boxShadow: isSelected ? '0 0 10px rgba(212,175,55,0.2)' : 'none',
                                        transform: isSelected ? 'scale(1.05)' : 'scale(1)'
                                    }}
                                >
                                    <span>{opt.icon}</span>
                                    <span>{opt.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Venue Name *</label>
                    <input
                        name="name"
                        required
                        value={hallData.name}
                        onChange={handleChange}
                        style={inputStyle}
                        placeholder="Enter venue name..."
                    />
                </div>

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Assigned Department *</label>
                    <select
                        name="departmentId"
                        required
                        value={hallData.departmentId}
                        onChange={(e) => {
                            const dept = departments.find(d => d.id === e.target.value);
                            setHallData(prev => ({ ...prev, departmentId: e.target.value, departmentName: dept?.name || '' }));
                        }}
                        disabled={userRole === 'Department_Admin' && selectedTypes.includes('Lecture Hall')}
                        style={{
                            ...inputStyle,
                            opacity: (userRole === 'Department_Admin' && selectedTypes.includes('Lecture Hall')) ? 0.6 : 1,
                            cursor: (userRole === 'Department_Admin' && selectedTypes.includes('Lecture Hall')) ? 'not-allowed' : 'pointer'
                        }}
                    >
                        <option value="" style={{ color: 'black' }}>Select Department</option>
                        <option value="all" style={{ color: 'black' }}>All Departments / Central</option>
                        {departments.map(dept => (
                            <option key={dept.id} value={dept.id} style={{ color: 'black' }}>{dept.name}</option>
                        ))}
                    </select>
                </div>

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Capacity</label>
                    <input
                        name="capacity"
                        type="number"
                        value={hallData.capacity}
                        onChange={handleChange}
                        style={inputStyle}
                        placeholder="Enter guest capacity..."
                    />
                </div>

                <div style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <input
                        type="checkbox"
                        id="isCharged"
                        name="isCharged"
                        checked={hallData.isCharged}
                        onChange={(e) => setHallData(prev => ({ ...prev, isCharged: e.target.checked }))}
                        style={{ width: '20px', height: '20px', cursor: 'pointer' }}
                    />
                    <label htmlFor="isCharged" style={{ color: 'var(--accent-gold)', fontWeight: '600', cursor: 'pointer' }}>
                        This Hall is Subject to Official Booking Charges
                    </label>
                </div>

                {hallData.isCharged && (
                    <div className="glass-panel" style={{ padding: '15px', marginBottom: '20px', border: '1px solid var(--accent-gold)', background: 'rgba(212, 175, 55, 0.05)' }}>
                        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                            <strong>Note:</strong> When enabled, booking costs will be automatically calculated based on the institution's official charging rates (Half Day/Full Day, Internal/External). You can manage these rates in the Pricing Settings.
                        </p>
                    </div>
                )}

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px' }}>Description</label>
                    <textarea name="description" rows="4" value={hallData.description} onChange={handleChange} style={{ ...inputStyle, resize: 'vertical' }} />
                </div>

                <div style={{ marginBottom: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '10px', color: 'var(--accent-gold)', fontWeight: '600', textTransform: 'uppercase', fontSize: '0.85rem', letterSpacing: '1px' }}>Amenities</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        {featureOptions.map(opt => (
                            <button
                                key={opt.key}
                                type="button"
                                onClick={() => handleToggleFeature(opt.key)}
                                style={{
                                    padding: '12px 20px',
                                    borderRadius: '20px',
                                    border: '1px solid var(--glass-border)',
                                    background: hallData.features.includes(opt.key) ? 'var(--primary-maroon)' : 'rgba(255,255,255,0.05)',
                                    color: 'white',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    fontSize: '14px',
                                    fontWeight: '600',
                                    transition: 'all 0.2s',
                                    transform: hallData.features.includes(opt.key) ? 'scale(1.05)' : 'scale(1)'
                                }}
                            >
                                <span>{opt.icon}</span>
                                <span>{opt.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div style={{ marginBottom: '30px' }}>
                    <ImageUpload
                        onUpload={(url) => setHallData(prev => ({ ...prev, images: [...prev.images, url] }))}
                        label="Add Venue Images"
                    />
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}>
                        {hallData.images.map((img, i) => (
                            <div key={i} style={{ position: 'relative' }}>
                                <img src={img} alt="preview" style={{ width: '80px', height: '60px', objectFit: 'cover', borderRadius: '8px' }} />
                                <button type="button" onClick={() => setHallData(prev => ({ ...prev, images: prev.images.filter((_, idx) => idx !== i) }))} style={{ position: 'absolute', top: '-5px', right: '-5px', width: '20px', height: '20px', borderRadius: '50%', background: 'red', color: 'white', border: 'none', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>x</button>
                            </div>
                        ))}
                    </div>
                </div>

                <button
                    className="btn-primary"
                    style={{
                        width: '100%',
                        padding: '16px',
                        fontSize: '1.2rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        background: 'linear-gradient(135deg, var(--primary-maroon) 0%, #5A0B0D 100%)',
                        fontWeight: '700',
                        letterSpacing: '0.5px'
                    }}
                    disabled={loading}
                >
                    <FaSave /> {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update Venue' : 'Finalize & Save Venue')}
                </button>
            </form>
        </div>
    );
};

const inputStyle = {
    width: '100%',
    padding: '12px',
    borderRadius: '8px',
    border: '1px solid var(--glass-border)',
    background: 'rgba(255,255,255,0.05)',
    color: 'white',
    boxSizing: 'border-box',
    outline: 'none'
};

export default HallForm;
