import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Alert,
    ActivityIndicator,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    Image,
    Modal,
    Animated,
    Dimensions,
    Easing,
    StatusBar
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { authService, getFriendlyErrorMessage } from '../services/authService';
import { miscService } from '../services/firestoreService';
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';

const Stack = createNativeStackNavigator();
const logoImage = require('../assets/icon.png');
const mandalaImage = require('../assets/usj_mandala.png'); // Restoring the mandala image usage
const { width } = Dimensions.get('window');

// Theme Colors - White & Maroon
const THEME = {
    maroon: '#7B1113',
    gold: '#D4AF37',
    white: '#FFFFFF',
    lightGray: '#F5F5F5',
    textDark: '#333333',
    textLight: '#666666',
    borderColor: '#E0E0E0'
};

const LoginScreen = () => {
    const navigation = useNavigation();
    const [isLogin, setIsLogin] = useState(true);
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // Animation Values
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(50)).current;
    const logoScale = useRef(new Animated.Value(0.8)).current;
    const rotateAnim = useRef(new Animated.Value(0)).current; // Added rotation back
    const gradientAnim = useRef(new Animated.Value(0)).current;

    // Login form
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    // Sign up form
    const [signUpData, setSignUpData] = useState({
        name: '',
        email: '',
        password: '',
        confirmPassword: '',
        role: 'student',
        phone: '',

        // Student Fields
        department: '',
        departmentId: '',
        degree: '',
        afNumber: '',
        arNumber: '',
        academicYear: '',

        // Lecturer Fields
        lecturerType: 'internal', // internal, visiting, assistant
        organization: '',
        qualifications: '',
    });

    const [departments, setDepartments] = useState([]);
    const [degrees, setDegrees] = useState([]);
    const [showDeptModal, setShowDeptModal] = useState(false);
    const [showDegreeModal, setShowDegreeModal] = useState(false);
    const [deptsLoading, setDeptsLoading] = useState(true);

    const [degreesLoading, setDegreesLoading] = useState(false);

    // Academic Year State
    const [years, setYears] = useState([]);
    const [showYearModal, setShowYearModal] = useState(false);

    useEffect(() => {
        const generateAcademicYears = () => {
            const currentYear = new Date().getFullYear();
            // Generate academic years dynamically from current year down to 2021-2022
            const generatedYears = [];
            const baseYear = 2021;
            const targetYear = Math.max(currentYear, baseYear);
            for (let y = targetYear; y >= baseYear; y--) {
                generatedYears.push(`${y}-${y + 1}`);
            }
            setYears(generatedYears);
        };
        generateAcademicYears();
    }, []);

    // Validation State
    const [emailError, setEmailError] = useState('');
    const [signUpEmailError, setSignUpEmailError] = useState('');

    const validateEmail = (text) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!text) return true; // Don't show error if empty (or handle separately)
        return emailRegex.test(text);
    };

    const handleEmailChange = (text, isSignUp = false) => {
        if (isSignUp) {
            setSignUpData({ ...signUpData, email: text });
            if (text && !validateEmail(text)) {
                setSignUpEmailError('Please enter a valid email address');
            } else {
                setSignUpEmailError('');
            }
        } else {
            setEmail(text);
            if (text && !validateEmail(text)) {
                setEmailError('Please enter a valid email address');
            } else {
                setEmailError('');
            }
        }
    };

    const [phoneError, setPhoneError] = useState('');

    const handlePhoneChange = (text) => {
        setSignUpData({ ...signUpData, phone: text });
        const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
        if (text && !phoneRegex.test(text.trim())) {
            setPhoneError('Please enter a valid Sri Lankan phone number');
        } else {
            setPhoneError('');
        }
    };

    useEffect(() => {
        // Start Entrance Animations
        Animated.parallel([
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 800,
                useNativeDriver: true,
            }),
            Animated.timing(slideAnim, {
                toValue: 0,
                duration: 800,
                easing: Easing.out(Easing.exp),
                useNativeDriver: true,
            }),
            Animated.spring(logoScale, {
                toValue: 1,
                friction: 6,
                tension: 40,
                useNativeDriver: true,
            })
        ]).start();

        // Start Mandala Rotation (Restored)
        Animated.loop(
            Animated.timing(rotateAnim, {
                toValue: 1,
                duration: 20000,
                easing: Easing.linear,
                useNativeDriver: true,
            })
        ).start();

        // Start Gradient Pulse
        Animated.loop(
            Animated.sequence([
                Animated.timing(gradientAnim, {
                    toValue: 1,
                    duration: 4000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(gradientAnim, {
                    toValue: 0,
                    duration: 4000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                })
            ])
        ).start();

        // Fetch departments
        const loadDepts = async () => {
            try {
                const depts = await miscService.getDepartments();
                setDepartments(depts || []);
            } catch (err) {
                console.error(err);
            } finally {
                setDeptsLoading(false);
            }
        };
        loadDepts();
    }, []);

    // Effect to fetch degrees when department changes
    useEffect(() => {
        if (signUpData.departmentId) {
            const loadDegrees = async () => {
                setDegreesLoading(true);
                try {
                    const degs = await miscService.getDegrees(signUpData.departmentId);
                    setDegrees(degs || []);
                } catch (err) {
                    console.error('Error fetching degrees:', err);
                } finally {
                    setDegreesLoading(false);
                }
            };
            loadDegrees();
        } else {
            setDegrees([]);
        }
    }, [signUpData.departmentId]);

    const spin = rotateAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg']
    });

    useEffect(() => {
        const unsubscribe = authService.onAuthStateChanged(async (user) => {
            if (user) {
                try {
                    const profile = await authService.getUserProfile(user.uid, true);
                    if (profile && profile.isBlocked) {
                        authService.logout();
                        return;
                    }

                    if (user.emailVerified) {
                        const role = await authService.getUserRole(user.uid);
                        if (role === 'admin') {
                            navigation.replace('AdminHome');
                            return;
                        }
                        navigation.replace('Home');
                    } else {
                        Alert.alert(
                            'Email Not Verified',
                            'Please verify your email address before logging in. Check your inbox for the verification link.',
                            [
                                { 
                                    text: 'OK', 
                                    onPress: () => {
                                        navigation.navigate('VerifyEmail', { email: user.email });
                                    } 
                                }
                            ]
                        );
                    }
                } catch (e) {
                    console.error('Auth state change error:', e);
                    try {
                        await authService.logout();
                    } catch (logoutErr) {
                        // ignore
                    }
                }
            }
        });
        return unsubscribe;
    }, [navigation]);

    const handleLogin = async () => {
        if (!email.trim() || !password.trim()) {
            Alert.alert('Required Fields', 'Please enter both email and password.');
            return;
        }

        try {
            setLoading(true);
            await authService.signIn(email.trim(), password);
        } catch (error) {
            console.error('Login error:', error);
            Alert.alert('Login Error', getFriendlyErrorMessage(error));
        } finally {
            setLoading(false);
        }
    };

    const handleSignUp = async () => {
        const { name, email, password, confirmPassword, role, phone } = signUpData;

        // Common Validation
        if (!name.trim() || !email.trim() || !password.trim() || !phone.trim() || !role) {
            Alert.alert('Required Fields', 'Please fill in name, email, password, and phone.');
            return;
        }

        const phoneRegex = /^(?:\+94|0)[7][0-9]{8}$/;
        if (!phoneRegex.test(phone.trim())) {
            Alert.alert('Invalid Phone', 'Please enter a valid Sri Lankan phone number (e.g., 0771234567).');
            return;
        }
        if (password !== confirmPassword) {
            Alert.alert('Password Mismatch', 'Passwords do not match.');
            return;
        }

        // Student Validation
        if (role === 'student') {
            const { department, degree, afNumber, arNumber, academicYear } = signUpData;
            if (!department || !degree || !afNumber || !arNumber || !academicYear) {
                Alert.alert('Student Details', 'Please complete all student information (Dept, Degree, AF, AR, Year).');
                return;
            }
        }

        // Lecturer Validation
        if (role === 'lecturer') {
            const { organization, lecturerType, qualifications } = signUpData;
            if (!organization || !lecturerType || !qualifications) {
                Alert.alert('Lecturer Details', 'Please complete all lecturer information.');
                return;
            }
        }

        try {
            setLoading(true);
            const result = await authService.signUp(email.trim(), password, signUpData);
            if (result) navigation.navigate('VerifyEmail', { email: email.trim() });
        } catch (error) {
            console.error('Sign up error:', error);
            Alert.alert('Sign Up Error', getFriendlyErrorMessage(error));
        } finally {
            setLoading(false);
        }
    };

    const renderLoginForm = () => (
        <View style={styles.formContainer}>
            <View style={[styles.inputWrapper, emailError ? styles.inputError : null]}>
                <Ionicons name="mail-outline" size={20} color={emailError ? 'red' : THEME.maroon} style={styles.inputIcon} />
                <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={(t) => handleEmailChange(t, false)}
                    placeholder="Email Address"
                    placeholderTextColor="#999"
                    keyboardType="email-address"
                    autoCapitalize="none"
                />
            </View>
            {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}

            <View style={styles.inputWrapper}>
                <Ionicons name="lock-closed-outline" size={20} color={THEME.maroon} style={styles.inputIcon} />
                <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Password"
                    placeholderTextColor="#999"
                    secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                    <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={20} color="#999" />
                </TouchableOpacity>
            </View>

            <TouchableOpacity
                onPress={() => navigation.navigate('ForgotPassword')}
                style={{ alignSelf: 'flex-end', marginBottom: 20 }}
            >
                <Text style={styles.forgotPass}>Forgot Password?</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.mainBtn} onPress={handleLogin} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.mainBtnText}>SIGN IN</Text>}
            </TouchableOpacity>
        </View>
    );

    const renderSignUpForm = () => (
        <View style={styles.formContainer}>
            {/* Common Fields */}
            <View style={styles.inputWrapper}>
                <TextInput
                    style={styles.input}
                    value={signUpData.name}
                    onChangeText={(t) => setSignUpData({ ...signUpData, name: t })}
                    placeholder="Full Name"
                    placeholderTextColor="#999"
                />
            </View>
            <View style={[styles.inputWrapper, signUpEmailError ? styles.inputError : null]}>
                <TextInput
                    style={styles.input}
                    value={signUpData.email}
                    onChangeText={(t) => handleEmailChange(t, true)}
                    placeholder="Email Address"
                    placeholderTextColor="#999"
                    keyboardType="email-address"
                    autoCapitalize="none"
                />
            </View>
            {signUpEmailError ? <Text style={styles.errorText}>{signUpEmailError}</Text> : null}

            <View style={styles.row}>
                <View style={[styles.inputWrapper, { flex: 1, marginRight: 5 }]}>
                    <TextInput
                        style={styles.input}
                        value={signUpData.password}
                        onChangeText={(t) => setSignUpData({ ...signUpData, password: t })}
                        placeholder="Password"
                        placeholderTextColor="#999"
                        secureTextEntry
                    />
                </View>
                <View style={[styles.inputWrapper, { flex: 1, marginLeft: 5 }]}>
                    <TextInput
                        style={styles.input}
                        value={signUpData.confirmPassword}
                        onChangeText={(t) => setSignUpData({ ...signUpData, confirmPassword: t })}
                        placeholder="Confirm"
                        placeholderTextColor="#999"
                        secureTextEntry
                    />
                </View>
            </View>

            {/* Role Selection */}
            <Text style={styles.sectionLabel}>Select Role</Text>
            <View style={styles.roleContainer}>
                {['student', 'lecturer'].map((role) => (
                    <TouchableOpacity
                        key={role}
                        style={[styles.roleBtn, signUpData.role === role && styles.roleBtnActive]}
                        onPress={() => setSignUpData({ ...signUpData, role })}
                    >
                        <Text style={[styles.roleText, signUpData.role === role && styles.roleTextActive]}>
                            {role.charAt(0).toUpperCase() + role.slice(1)}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {/* Conditional Fields based on Role */}
            {signUpData.role === 'student' ? (
                <>
                    <TouchableOpacity style={styles.deptSelector} onPress={() => setShowDeptModal(true)}>
                        <Text style={{ color: signUpData.department ? '#333' : '#999' }}>
                            {signUpData.department || 'Select Department'}
                        </Text>
                        <Ionicons name="chevron-down" size={20} color="#999" />
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.deptSelector, !signUpData.department && { opacity: 0.5 }]}
                        onPress={() => signUpData.department && setShowDegreeModal(true)}
                        disabled={!signUpData.department}
                    >
                        {degreesLoading ? (
                            <ActivityIndicator size="small" color={THEME.maroon} />
                        ) : (
                            <Text style={{ color: signUpData.degree ? '#333' : '#999' }}>
                                {signUpData.degree || 'Select Degree Program'}
                            </Text>
                        )}
                        <Ionicons name="chevron-down" size={20} color="#999" />
                    </TouchableOpacity>

                    <View style={styles.row}>
                        <View style={[styles.inputWrapper, { flex: 1, marginRight: 5 }]}>
                            <TextInput
                                style={styles.input}
                                value={signUpData.afNumber}
                                onChangeText={(t) => setSignUpData({ ...signUpData, afNumber: t })}
                                placeholder="AF Number"
                                placeholderTextColor="#999"
                            />
                        </View>
                        <View style={[styles.inputWrapper, { flex: 1, marginLeft: 5 }]}>
                            <TextInput
                                style={styles.input}
                                value={signUpData.arNumber}
                                onChangeText={(t) => setSignUpData({ ...signUpData, arNumber: t })}
                                placeholder="AR Number"
                                placeholderTextColor="#999"
                            />
                        </View>
                    </View>

                    <TouchableOpacity style={styles.deptSelector} onPress={() => setShowYearModal(true)}>
                        <Text style={{ color: signUpData.academicYear ? '#333' : '#999' }}>
                            {signUpData.academicYear || 'Select Academic Year'}
                        </Text>
                        <Ionicons name="chevron-down" size={20} color="#999" />
                    </TouchableOpacity>
                </>
            ) : (
                // Lecturer Fields
                <>
                    <Text style={styles.sectionLabel}>Lecturer Position</Text>
                    <View style={styles.roleContainer}>
                        {['internal', 'visiting', 'assistant'].map((type) => (
                            <TouchableOpacity
                                key={type}
                                style={[styles.roleBtn, signUpData.lecturerType === type && styles.roleBtnActive]}
                                onPress={() => setSignUpData({ ...signUpData, lecturerType: type })}
                            >
                                <Text style={[styles.roleText, signUpData.lecturerType === type && styles.roleTextActive]}>
                                    {type.charAt(0).toUpperCase() + type.slice(1)}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <View style={styles.inputWrapper}>
                        <TextInput
                            style={styles.input}
                            value={signUpData.organization}
                            onChangeText={(t) => setSignUpData({ ...signUpData, organization: t })}
                            placeholder="Organization / University"
                            placeholderTextColor="#999"
                        />
                    </View>

                    <View style={styles.inputWrapper}>
                        <TextInput
                            style={styles.input}
                            value={signUpData.qualifications}
                            onChangeText={(t) => setSignUpData({ ...signUpData, qualifications: t })}
                            placeholder="Degrees / Qualifications"
                            placeholderTextColor="#999"
                        />
                    </View>
                </>
            )}

            <View style={[styles.inputWrapper, phoneError ? styles.inputError : null]}>
                <TextInput
                    style={styles.input}
                    value={signUpData.phone}
                    onChangeText={handlePhoneChange}
                    placeholder="Phone Number"
                    placeholderTextColor="#999"
                    keyboardType="phone-pad"
                />
            </View>
            {phoneError ? <Text style={styles.errorText}>{phoneError}</Text> : null}


            <TouchableOpacity style={styles.mainBtn} onPress={handleSignUp} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.mainBtnText}>CREATE ACCOUNT</Text>}
            </TouchableOpacity>
        </View>
    );

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="transparent" translucent={true} />

            {/* 
        NEW ASSET ANIMATION: Top Right, Rotating, No Overlay
      */}
            <Animated.Image
                source={mandalaImage}
                style={[
                    styles.mandala,
                    { transform: [{ rotate: spin }] }
                ]}
            />

            <Animated.View
                style={[
                    styles.bottomGradient,
                    {
                        opacity: gradientAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.3, 0.7]
                        })
                    }
                ]}
            >
                <LinearGradient
                    colors={['transparent', THEME.maroon + '40', THEME.maroon + '80']}
                    style={{ flex: 1 }}
                />
            </Animated.View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1 }}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
            >
                <ScrollView
                    contentContainerStyle={{ flexGrow: 1 }}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    <View style={styles.mainContainer}>

                        <Animated.View style={[styles.header, { opacity: fadeAnim, transform: [{ scale: logoScale }] }]}>
                            <Image source={logoImage} style={styles.logo} />
                            <Text style={styles.title}>FHSS Connect</Text>
                            <Text style={styles.subtitle}>Faculty of Humanities and Social Sciences</Text>
                        </Animated.View>

                        <Animated.View style={[
                            styles.card,
                            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }
                        ]}>

                            <View style={styles.tabContainer}>
                                <TouchableOpacity onPress={() => setIsLogin(true)} style={[styles.tab, isLogin && styles.activeTab]}>
                                    <Text style={[styles.tabText, isLogin && styles.activeTabText]}>Login</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={() => setIsLogin(false)} style={[styles.tab, !isLogin && styles.activeTab]}>
                                    <Text style={[styles.tabText, !isLogin && styles.activeTabText]}>Register</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={{ paddingBottom: 10 }}>
                                {isLogin ? renderLoginForm() : renderSignUpForm()}
                            </View>

                        </Animated.View>

                    </View>
                </ScrollView>
            </KeyboardAvoidingView>

            {/* Dept Modal */}
            <Modal visible={showDeptModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Select Department</Text>
                        <ScrollView>
                            {departments.map((dept) => (
                                <TouchableOpacity
                                    key={dept.id}
                                    onPress={() => {
                                        setSignUpData({
                                            ...signUpData,
                                            department: dept.name,
                                            departmentId: dept.id,
                                            degree: '' // Reset degree when dept changes
                                        });
                                        setShowDeptModal(false);
                                    }}
                                    style={styles.modalItem}
                                >
                                    <Text style={styles.modalItemText}>{dept.name}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowDeptModal(false)} style={styles.modalClose}>
                            <Text style={{ color: THEME.maroon }}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Degree Modal */}
            <Modal visible={showDegreeModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Select Degree Program</Text>
                        <ScrollView>
                            {degrees.length > 0 ? (
                                degrees.map((deg) => (
                                    <TouchableOpacity
                                        key={deg.id}
                                        onPress={() => {
                                            setSignUpData({ ...signUpData, degree: deg.name });
                                            setShowDegreeModal(false);
                                        }}
                                        style={styles.modalItem}
                                    >
                                        <Text style={styles.modalItemText}>{deg.name}</Text>
                                    </TouchableOpacity>
                                ))
                            ) : (
                                <Text style={{ textAlign: 'center', marginVertical: 20, color: '#999' }}>
                                    No degree programs found for this department.
                                </Text>
                            )}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowDegreeModal(false)} style={styles.modalClose}>
                            <Text style={{ color: THEME.maroon }}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Academic Year Modal */}
            <Modal visible={showYearModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Select Academic Year</Text>
                        <ScrollView>
                            {years.map((year) => (
                                <TouchableOpacity
                                    key={year}
                                    onPress={() => {
                                        setSignUpData({ ...signUpData, academicYear: year });
                                        setShowYearModal(false);
                                    }}
                                    style={styles.modalItem}
                                >
                                    <Text style={styles.modalItemText}>{year}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <TouchableOpacity onPress={() => setShowYearModal(false)} style={styles.modalClose}>
                            <Text style={{ color: THEME.maroon }}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

        </View>
    );
};

export default function AuthStack() {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        </Stack.Navigator>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: THEME.white },

    // Rotating Top Right Corner Mandala
    mandala: {
        position: 'absolute',
        top: -100,
        right: -100,
        width: 350,
        height: 350,
        // Removed transparency/tint as requested ("no overlayer")
        // If the image is transparent PNG, it will show as is.
        resizeMode: 'contain',
        zIndex: 0,
    },

    bottomGradient: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 300,
        zIndex: 0,
    },

    mainContainer: { padding: 25, paddingTop: 60, paddingBottom: 40, zIndex: 1 },
    header: { alignItems: 'center', marginBottom: 25 },
    logo: { width: 80, height: 80, resizeMode: 'contain', marginBottom: 12 },
    title: { fontSize: 26, fontWeight: 'bold', color: THEME.maroon, letterSpacing: 0.5 },
    subtitle: { fontSize: 13, color: THEME.textLight, marginTop: 5, letterSpacing: 0.5, textAlign: 'center' },

    card: {
        backgroundColor: '#fff',
        borderRadius: 24,
        padding: 25,
        paddingBottom: 5, // Reduced to handle inner scrollview padding
        shadowColor: "#7B1113",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 20,
        elevation: 8,
        borderWidth: 1,
        borderColor: '#f0f0f0',
        marginBottom: 10
    },
    tabContainer: { flexDirection: 'row', marginBottom: 25, backgroundColor: '#F7F7F7', borderRadius: 14, padding: 5 },
    tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 12 },
    activeTab: { backgroundColor: '#fff', shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
    tabText: { color: '#888', fontWeight: '600', fontSize: 14 },
    activeTabText: { color: THEME.maroon, fontWeight: 'bold' },

    formContainer: {},
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FAFAFA',
        borderRadius: 14,
        marginBottom: 16,
        paddingHorizontal: 16,
        height: 54,
        borderWidth: 1,
        borderColor: '#EEEEEE'
    },
    inputIcon: { marginRight: 12 },
    input: { flex: 1, color: THEME.textDark, fontSize: 15 },
    sectionLabel: { fontSize: 12, color: THEME.textLight, fontWeight: '700', marginBottom: 8, marginTop: 10, textTransform: 'uppercase' },

    inputError: { borderColor: 'red', borderWidth: 1 },
    errorText: { color: 'red', fontSize: 12, marginLeft: 16, marginTop: -12, marginBottom: 12 },

    forgotPass: { color: THEME.maroon, fontSize: 13, fontWeight: '600' },

    mainBtn: {
        backgroundColor: THEME.maroon,
        paddingVertical: 16,
        borderRadius: 14,
        alignItems: 'center',
        marginTop: 15,
        shadowColor: THEME.maroon,
        shadowOpacity: 0.4,
        shadowRadius: 10,
        elevation: 6
    },
    mainBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16, letterSpacing: 1 },

    row: { flexDirection: 'row' },
    deptSelector: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        backgroundColor: '#FAFAFA', borderRadius: 14, marginBottom: 16, paddingHorizontal: 16, height: 54,
        borderWidth: 1, borderColor: '#EEEEEE'
    },
    roleContainer: { flexDirection: 'row', gap: 10, marginBottom: 15 },
    roleBtn: { flex: 1, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#EEEEEE', alignItems: 'center', backgroundColor: '#FAFAFA' },
    roleBtnActive: { backgroundColor: THEME.maroon, borderColor: THEME.maroon },
    roleText: { color: '#666', fontSize: 13, fontWeight: '500' },
    roleTextActive: { color: '#fff', fontWeight: 'bold' },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', borderRadius: 20, padding: 25, maxHeight: 450 },
    modalTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 20, textAlign: 'center', color: THEME.maroon },
    modalItem: { paddingVertical: 16, borderBottomWidth: 1, borderColor: '#f5f5f5' },
    modalItemText: { fontSize: 16, color: THEME.textDark },
    modalClose: { marginTop: 20, alignItems: 'center', padding: 10 }
});
