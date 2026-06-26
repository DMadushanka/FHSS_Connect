import React, { useState, useEffect } from 'react';
import { authService } from '../services/auth';
import { userService, miscService, bookingService } from '../services/firestore';
import { db } from '../services/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { FaShieldAlt, FaUser, FaPhone, FaBuilding, FaGraduationCap, FaKey, FaLock, FaCheck, FaSpinner, FaEye, FaEyeSlash } from 'react-icons/fa';

const CompulsorySetupModal = () => {
    const [user, setUser] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);

    // Setup state
    const [setupStep, setSetupStep] = useState(1); // 1 = Profile, 2 = Password
    const [submitting, setSubmitting] = useState(false);

    // Form Step 1: Profile
    const [formName, setFormName] = useState('');
    const [formPhone, setFormPhone] = useState('');
    const [phoneError, setPhoneError] = useState('');
    const [isLecturer, setIsLecturer] = useState(false);
    const [lecturerType, setLecturerType] = useState('internal');
    const [formDept, setFormDept] = useState('');
    const [formDeptId, setFormDeptId] = useState('');
    const [organization, setOrganization] = useState('');
    const [qualifications, setQualifications] = useState('');
    const [departments, setDepartments] = useState([]);

    // Form Step 2: Password
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        let unsubscribeProfile = null;

        const unsubscribeAuth = authService.onAuthStateChanged(async (u) => {
            if (u) {
                setUser(u);
                
                // Real-time listener for user profile
                const userDocRef = doc(db, 'users', u.uid);
                unsubscribeProfile = onSnapshot(userDocRef, (snap) => {
                    if (snap.exists()) {
                        const data = snap.data();
                        setProfile(data);
                        
                        if (data.name) setFormName(data.name);
                        if (data.phone) setFormPhone(data.phone);
                        
                        // Set active step
                        if (data.isProfileCompleted && !data.isPasswordChanged) {
                            setSetupStep(2);
                        }
                    }
                    setLoading(false);
                });

                // Pre-load departments
                try {
                    const depts = await miscService.getDepartments();
                    setDepartments(depts || []);
                } catch (e) {
                    console.warn("Failed to load departments during setup", e);
                }
            } else {
                setUser(null);
                setProfile(null);
                setLoading(false);
                if (unsubscribeProfile) unsubscribeProfile();
            }
        });

        return () => {
            unsubscribeAuth();
            if (unsubscribeProfile) unsubscribeProfile();
        };
    }, []);

    if (loading || !user || !profile) return null;

    const isCustomStaff = profile.role && !['student', 'member', 'guest', 'lecturer', 'admin'].includes(profile.role);
    const showSetupModal = isCustomStaff && (!profile.isProfileCompleted || !profile.isPasswordChanged);

    if (!showSetupModal) return null;

    const handlePhoneChange = (val) => {
        const cleaned = val.replace(/[^0-9+]/g, '');
        setFormPhone(cleaned);
        const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
        if (cleaned && !phoneRegex.test(cleaned.trim())) {
            setPhoneError('Please enter a valid Sri Lankan phone number (e.g. 0771234567)');
        } else {
            setPhoneError('');
        }
    };

    const handleProfileSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');

        const needsDept = isLecturer && lecturerType === 'internal';
        if (!formName.trim() || !formPhone.trim() || (needsDept && !formDeptId)) {
            setErrorMsg(`Please fill in Full Name, Phone Number${needsDept ? ', and select a Department' : ''}.`);
            return;
        }

        const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
        if (!phoneRegex.test(formPhone.trim())) {
            setErrorMsg('Please enter a valid Sri Lankan phone number.');
            return;
        }

        setSubmitting(true);
        try {
            const updates = {
                name: formName.trim(),
                phone: formPhone.trim(),
                department: formDept,
                departmentId: formDeptId,
                isProfileCompleted: true,
                isLecturerRegistered: isLecturer,
            };

            if (isLecturer) {
                updates.lecturerType = lecturerType;
                updates.organization = organization.trim() || 'FHSS';
                updates.qualifications = qualifications.trim();
                updates.canLecture = true;
                updates.lecturerDetails = {
                    department: formDept || '',
                    phone: formPhone.trim(),
                    lecturerType: lecturerType,
                    organization: organization.trim() || 'FHSS',
                    qualifications: qualifications.trim(),
                    registeredAt: new Date().toISOString()
                };

                // Notify admin of lecturer console request
                await bookingService.createNotification({
                    recipientId: null,
                    forRole: 'admin',
                    title: 'Lecturer Registration Request 🎓',
                    body: `${formName.trim()} has requested access to the Lecturer Console during setup.`,
                    createdBy: user.uid
                });
            }

            await userService.updateUser(user.uid, updates);
            setSetupStep(2);
        } catch (err) {
            console.error(err);
            setErrorMsg('Failed to update profile. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handlePasswordSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');

        if (!currentPassword.trim()) {
            setErrorMsg('Please enter your temporary password.');
            return;
        }
        if (newPassword.length < 6) {
            setErrorMsg('New password must be at least 6 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setErrorMsg('New passwords do not match.');
            return;
        }

        setSubmitting(true);
        try {
            // Re-authenticate
            await authService.reauthenticateCurrentUser(currentPassword);
            // Update Password
            await authService.updateCurrentUserPassword(newPassword);
            // Mark complete in Firestore
            await userService.updateUser(user.uid, {
                isPasswordChanged: true
            });

            alert('Account setup complete! Welcome to FHSS Connect.');
        } catch (err) {
            console.error(err);
            setErrorMsg(err.message || 'Failed to update temporary password. Check current password.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 99999,
            background: 'rgba(15, 15, 20, 0.95)',
            backdropFilter: 'blur(20px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            overflowY: 'auto'
        }}>
            <style>{`
                .setup-panel {
                    background: linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.01) 100%);
                    border: 1px solid rgba(212, 175, 55, 0.2);
                    border-radius: 20px;
                    padding: 40px;
                    width: 100%;
                    max-width: 600px;
                    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
                    color: white;
                    text-align: left;
                }
                .setup-label {
                    display: block;
                    font-size: 0.85rem;
                    font-weight: bold;
                    color: var(--accent-gold);
                    margin-bottom: 8px;
                }
                .setup-input-wrapper {
                    position: relative;
                    margin-bottom: 20px;
                }
                .setup-icon {
                    position: absolute;
                    left: 14px;
                    top: 50%;
                    transform: translateY(-50%);
                    color: #aaa;
                }
                .setup-input {
                    width: 100%;
                    padding: 12px 12px 12px 42px;
                    border-radius: 8px;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    background: rgba(0, 0, 0, 0.3);
                    color: white;
                    outline: none;
                    font-size: 0.95rem;
                    transition: border-color 0.3s;
                }
                .setup-input:focus {
                    border-color: var(--accent-gold);
                }
                .setup-btn {
                    width: 100%;
                    padding: 15px;
                    background: var(--accent-gold);
                    color: var(--primary-maroon);
                    font-weight: bold;
                    border: none;
                    border-radius: 8px;
                    font-size: 1rem;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    transition: transform 0.2s, box-shadow 0.2s;
                }
                .setup-btn:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 8px 24px rgba(212, 175, 55, 0.3);
                }
                .setup-btn:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }
            `}</style>

            <div className="setup-panel">
                <div style={{ textAlign: 'center', marginBottom: '30px' }}>
                    <FaShieldAlt style={{ fontSize: '3.5rem', color: 'var(--accent-gold)', marginBottom: '15px' }} />
                    <h2 style={{ color: 'white', margin: '0 0 8px 0', fontSize: '1.75rem' }}>
                        {setupStep === 1 ? 'First-Time Setup Required' : 'Secure Your Account'}
                    </h2>
                    <p style={{ color: '#ccc', fontSize: '0.9rem', margin: 0, lineHeight: '1.5' }}>
                        {setupStep === 1 
                            ? 'Your administrator has created your staff account. Please complete your profile details below to activate your account.'
                            : 'To protect your account, you must change your temporary administrator-assigned password.'}
                    </p>
                </div>

                {errorMsg && (
                    <div style={{
                        backgroundColor: 'rgba(231, 76, 60, 0.1)',
                        border: '1px solid rgba(231, 76, 60, 0.3)',
                        color: '#e74c3c',
                        padding: '12px 15px',
                        borderRadius: '8px',
                        marginBottom: '20px',
                        fontSize: '0.9rem'
                    }}>
                        {errorMsg}
                    </div>
                )}

                {setupStep === 1 ? (
                    <form onSubmit={handleProfileSubmit}>
                        <label className="setup-label">Full Name</label>
                        <div className="setup-input-wrapper">
                            <FaUser className="setup-icon" />
                            <input
                                type="text"
                                className="setup-input"
                                placeholder="e.g. Dr. Lasantha Wickramasinghe"
                                value={formName}
                                onChange={(e) => setFormName(e.target.value)}
                                required
                            />
                        </div>

                        <label className="setup-label">Phone Number</label>
                        <div className="setup-input-wrapper">
                            <FaPhone className="setup-icon" style={{ color: phoneError ? '#e74c3c' : '#aaa' }} />
                            <input
                                type="tel"
                                className="setup-input"
                                style={{ borderColor: phoneError ? '#e74c3c' : 'rgba(255, 255, 255, 0.1)' }}
                                placeholder="e.g. 0771234567"
                                value={formPhone}
                                onChange={(e) => handlePhoneChange(e.target.value)}
                                required
                            />
                            {phoneError && <div style={{ color: '#e74c3c', fontSize: '0.8rem', marginTop: '6px' }}>{phoneError}</div>}
                        </div>

                        {/* Switch for Lecturer */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '25px', backgroundColor: 'rgba(255,255,255,0.02)', padding: '15px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <span style={{ fontSize: '0.9rem', color: '#eee' }}>I also teach as a Lecturer / Academic Staff</span>
                            <input
                                type="checkbox"
                                checked={isLecturer}
                                onChange={(e) => setIsLecturer(e.target.checked)}
                                style={{
                                    width: '20px',
                                    height: '20px',
                                    accentColor: 'var(--accent-gold)',
                                    cursor: 'pointer'
                                }}
                            />
                        </div>

                        {isLecturer && (
                            <div style={{
                                borderLeft: '3px solid var(--accent-gold)',
                                paddingLeft: '20px',
                                marginBottom: '25px',
                                animation: 'fadeIn 0.3s ease-out'
                            }}>
                                <label className="setup-label">Lecturer Position</label>
                                <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
                                    {['internal', 'visiting', 'assistant'].map(type => (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => setLecturerType(type)}
                                            style={{
                                                flex: 1,
                                                padding: '8px',
                                                borderRadius: '6px',
                                                border: '1px solid rgba(212,175,55,0.3)',
                                                background: lecturerType === type ? 'var(--accent-gold)' : 'transparent',
                                                color: lecturerType === type ? 'var(--primary-maroon)' : '#eee',
                                                fontWeight: 'bold',
                                                textTransform: 'capitalize',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            {type}
                                        </button>
                                    ))}
                                </div>

                                {lecturerType === 'internal' && (
                                    <>
                                        <label className="setup-label">Department</label>
                                        <div className="setup-input-wrapper">
                                            <FaBuilding className="setup-icon" />
                                            <select
                                                value={formDeptId}
                                                onChange={(e) => {
                                                    const id = e.target.value;
                                                    setFormDeptId(id);
                                                    const matched = departments.find(d => d.id === id);
                                                    setFormDept(matched ? matched.name : '');
                                                }}
                                                className="setup-input"
                                                style={{ appearance: 'none' }}
                                                required={lecturerType === 'internal'}
                                            >
                                                <option value="" style={{ color: 'black' }}>Select Department</option>
                                                {departments.map(dept => (
                                                    <option key={dept.id} value={dept.id} style={{ color: 'black' }}>{dept.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </>
                                )}

                                <label className="setup-label">University / Organization</label>
                                <div className="setup-input-wrapper">
                                    <FaBuilding className="setup-icon" />
                                    <input
                                        type="text"
                                        className="setup-input"
                                        placeholder="e.g. USJ"
                                        value={organization}
                                        onChange={(e) => setOrganization(e.target.value)}
                                    />
                                </div>

                                <label className="setup-label">Qualifications</label>
                                <div className="setup-input-wrapper">
                                    <FaGraduationCap className="setup-icon" />
                                    <input
                                        type="text"
                                        className="setup-input"
                                        placeholder="e.g. PhD in Sociology"
                                        value={qualifications}
                                        onChange={(e) => setQualifications(e.target.value)}
                                    />
                                </div>
                            </div>
                        )}

                        <button type="submit" className="setup-btn" disabled={submitting}>
                            {submitting ? <FaSpinner className="spin" /> : 'SUBMIT PROFILE DETAILS'}
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handlePasswordSubmit}>
                        <label className="setup-label">Current Temporary Password</label>
                        <div className="setup-input-wrapper">
                            <FaKey className="setup-icon" />
                            <input
                                type="password"
                                className="setup-input"
                                placeholder="Enter temporary password"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                            />
                        </div>

                        <label className="setup-label">New Password</label>
                        <div className="setup-input-wrapper">
                            <FaLock className="setup-icon" />
                            <input
                                type={showPassword ? "text" : "password"}
                                className="setup-input"
                                placeholder="Minimum 6 characters"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                            />
                            <div
                                onClick={() => setShowPassword(!showPassword)}
                                style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: '#aaa' }}
                            >
                                {showPassword ? <FaEyeSlash /> : <FaEye />}
                            </div>
                        </div>

                        <label className="setup-label">Confirm New Password</label>
                        <div className="setup-input-wrapper">
                            <FaLock className="setup-icon" />
                            <input
                                type={showPassword ? "text" : "password"}
                                className="setup-input"
                                placeholder="Re-enter new password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                            />
                        </div>

                        <button type="submit" className="setup-btn" disabled={submitting}>
                            {submitting ? <FaSpinner className="spin" /> : (
                                <>
                                    <FaCheck /> UPDATE PASSWORD & SECURE
                                </>
                            )}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
};

export default CompulsorySetupModal;
