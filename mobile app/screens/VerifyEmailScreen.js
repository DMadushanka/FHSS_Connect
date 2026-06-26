import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Linking } from 'react-native';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '../config/firebase';
import { useNavigation, useRoute } from '@react-navigation/native';

const VerifyEmailScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const email = route.params?.email;

  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);

  const resend = async () => {
    if (!auth.currentUser) {
      Alert.alert('Error', 'No signed in user found to resend verification.');
      return;
    }
    try {
      setSending(true);
      await sendEmailVerification(auth.currentUser);
      Alert.alert('Verification Sent', 'A new verification email was sent. Please check your inbox.');
    } catch (err) {
      console.error('Resend error', err);
      Alert.alert('Error', 'Failed to resend verification email.');
    } finally {
      setSending(false);
    }
  };

  const openMailApp = async () => {
    try {
      await Linking.openURL('mailto:' + (email || '')); // best-effort
    } catch (err) {
      console.warn('Could not open mail app', err);
      Alert.alert('Open Mail', 'Please open your email app and follow the verification link.');
    }
  };

  const checkVerified = async () => {
    if (!auth.currentUser) {
      Alert.alert('Not Signed In', 'Please sign in first.');
      return;
    }
    try {
      setChecking(true);
      await auth.currentUser.reload();
      if (auth.currentUser.emailVerified) {
        Alert.alert('Verified', 'Your email is verified. Please sign in to continue.');
        try { await auth.signOut(); } catch (e) { /* ignore */ }
        navigation.navigate('Login');
      } else {
        Alert.alert('Not Verified', 'We could not detect verification. Please check the verification link in your email.');
      }
    } catch (err) {
      console.error('Check verified error', err);
      Alert.alert('Error', 'Failed to check verification status.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={styles.container}>
        <Text style={styles.title}>Verify Your Email</Text>
        <Text style={styles.text}>We sent a verification link to:</Text>
        <Text style={styles.email}>{email || (auth.currentUser && auth.currentUser.email) || '-'}</Text>

        <View style={{ marginTop: 18 }}>
          <TouchableOpacity style={styles.button} onPress={openMailApp}>
            <Text style={styles.buttonText}>Open Email App</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.button, { marginTop: 10 }]} onPress={resend} disabled={sending}>
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Resend Verification Email</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={[styles.button, { marginTop: 10, backgroundColor: '#7B1113' }]} onPress={checkVerified} disabled={checking}>
            {checking ? <ActivityIndicator color="#fff" /> : <Text style={styles.verifybuttonText}>I Have Verified — Go to Login</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={[styles.link, { marginTop: 14 }]} onPress={() => { navigation.navigate('Login'); }}>
            <Text style={styles.linkText}>Back to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: '#7B1113', marginBottom: 8 },
  text: { fontSize: 14, color: '#666' },
  email: { marginTop: 6, fontSize: 16, color: '#333', fontWeight: '700' },
  button: { backgroundColor: '#D4AF37', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, minWidth: 220, alignItems: 'center' },
  buttonText: { color: '#7B1113', fontWeight: '800' },
  link: { alignItems: 'center' },
  linkText: { color: '#7B1113', fontWeight: '700' },
  verifybuttonText:{ color: '#D4AF37', fontWeight: '400' }
});

export default VerifyEmailScreen;
