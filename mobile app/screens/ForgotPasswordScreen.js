import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    Alert,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Image,
    Animated,
    Easing
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { StatusBar } from 'expo-status-bar';

const logoImage = require('../assets/icon.png');

const THEME = {
    maroon: '#7B1113',
    gold: '#D4AF37',
    white: '#FFFFFF',
    textDark: '#333333',
    textLight: '#666666',
    borderColor: '#EEEEEE'
};

const ForgotPasswordScreen = () => {
    const navigation = useNavigation();
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const gradientAnim = React.useRef(new Animated.Value(0)).current;

    React.useEffect(() => {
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
    }, []);

    const handleResetPassword = async () => {
        if (!email.trim()) {
            Alert.alert('Required', 'Please enter your email address.');
            return;
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email.trim())) {
            Alert.alert('Invalid Email', 'Please enter a valid email address.');
            return;
        }

        try {
            setLoading(true);
            await authService.resetPassword(email.trim());
            Alert.alert(
                'Email Sent',
                'A password reset link has been sent to your email. Please check your inbox.',
                [{ text: 'OK', onPress: () => navigation.navigate('Login') }]
            );
        } catch (error) {
            console.error('Reset error:', error);
            let msg = 'Failed to send reset email. Please try again.';
            if (error.code === 'auth/user-not-found') msg = 'No account found with this email.';
            Alert.alert('Error', msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <StatusBar style="dark" />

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

            <SafeAreaView style={{ flex: 1 }}>
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.keyboardView}
                >
                    <TouchableOpacity
                        style={styles.backBtn}
                        onPress={() => navigation.goBack()}
                    >
                        <Ionicons name="arrow-back" size={24} color={THEME.maroon} />
                    </TouchableOpacity>

                    <View style={styles.content}>
                        <View style={styles.header}>
                            <Image source={logoImage} style={styles.logo} />
                            <Text style={styles.title}>Reset Password</Text>
                            <Text style={styles.subtitle}>
                                Enter your email address and we'll send you a link to reset your password.
                            </Text>
                        </View>

                        <View style={styles.card}>
                            <View style={styles.inputWrapper}>
                                <Ionicons name="mail-outline" size={20} color={THEME.maroon} style={styles.inputIcon} />
                                <TextInput
                                    style={styles.input}
                                    value={email}
                                    onChangeText={setEmail}
                                    placeholder="Email Address"
                                    placeholderTextColor="#999"
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                />
                            </View>

                            <TouchableOpacity
                                style={styles.mainBtn}
                                onPress={handleResetPassword}
                                disabled={loading}
                            >
                                {loading ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <Text style={styles.mainBtnText}>SEND RESET LINK</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </SafeAreaView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: THEME.white },
    keyboardView: { flex: 1 },
    backBtn: { padding: 20 },
    content: { flex: 1, padding: 25, justifyContent: 'center' },
    header: { alignItems: 'center', marginBottom: 40 },
    logo: { width: 80, height: 80, resizeMode: 'contain', marginBottom: 20 },
    title: { fontSize: 26, fontWeight: 'bold', color: THEME.maroon, marginBottom: 10 },
    subtitle: { fontSize: 14, color: THEME.textLight, textAlign: 'center', lineHeight: 20, paddingHorizontal: 20 },
    card: {
        backgroundColor: '#fff',
        borderRadius: 24,
        padding: 25,
        shadowColor: "#7B1113",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 20,
        elevation: 8,
        borderWidth: 1,
        borderColor: '#f0f0f0'
    },
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FAFAFA',
        borderRadius: 14,
        marginBottom: 20,
        paddingHorizontal: 16,
        height: 54,
        borderWidth: 1,
        borderColor: '#EEEEEE'
    },
    inputIcon: { marginRight: 12 },
    input: { flex: 1, color: THEME.textDark, fontSize: 15 },
    mainBtn: {
        backgroundColor: THEME.maroon,
        paddingVertical: 16,
        borderRadius: 14,
        alignItems: 'center',
        shadowColor: THEME.maroon,
        shadowOpacity: 0.4,
        shadowRadius: 10,
        elevation: 6
    },
    mainBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16, letterSpacing: 1 },
    bottomGradient: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 300,
        zIndex: 0,
    },
});

export default ForgotPasswordScreen;
