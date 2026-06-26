import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getInviteByToken, consumeInvite } from '../services/firestoreService';
import { authService, getFriendlyErrorMessage } from '../services/authService';
import BackButton from '../components/BackButton';

const InviteRegisterScreen = ({ route, navigation }) => {
  const params = route.params || {};
  const [token, setToken] = useState(params.token || '');
  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (token) {
      loadInvite(token);
    }
  }, [token]);

  const loadInvite = async (t) => {
    setLoading(true);
    try {
      const res = await getInviteByToken(t);
      if (!res) {
        Alert.alert('Invalid', 'Invite not found');
        setInvite(null);
      } else if (!res.valid) {
        Alert.alert('Invalid Invite', res.reason || 'Invite is no longer valid');
        setInvite(null);
      } else {
        setInvite(res);
      }
    } catch (e) {
      console.error('loadInvite error', e);
      Alert.alert('Error', 'Failed to load invite');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!invite) return Alert.alert('No invite', 'Please provide a valid invite token');
    if (!email || !password) return Alert.alert('Validation', 'Provide email and password');

    setLoading(true);
    try {
      const userData = { name: name || '', role: invite.roleName };
      const { user, verificationSent } = await authService.signUp(email, password, userData);

      // mark invite used
      await consumeInvite({ inviteId: invite.id, token: invite.token, usedBy: user.uid });

      Alert.alert('Success', 'Account created. Please verify your email before signing in.');
      navigation.navigate('Auth');
    } catch (error) {
      console.error('Register error', error);
      Alert.alert('Error', getFriendlyErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <BackButton title="Invite" />
      <View style={styles.inner}>
        <Text style={styles.title}>Register with Invite</Text>
        <Text style={styles.label}>Invite Token</Text>
        <TextInput style={styles.input} value={token} onChangeText={setToken} placeholder="Paste invite token or open link" />
        {invite && (
          <View style={styles.inviteBox}>
            <Text style={styles.inviteText}>Role: {invite.roleName}</Text>
            <Text style={styles.inviteText}>Permission: {invite.permission}</Text>
          </View>
        )}

        <Text style={styles.label}>Full name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your full name" />

        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" autoCapitalize="none" />

        <Text style={styles.label}>Password</Text>
        <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry />

        <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create account</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  inner: { padding: 20 },
  title: { fontSize: 20, fontWeight: '800', color: '#7B1113', marginBottom: 12 },
  label: { marginTop: 10, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, marginTop: 6 },
  button: { backgroundColor: '#7B1113', padding: 12, borderRadius: 8, marginTop: 16, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '800' },
  inviteBox: { padding: 10, backgroundColor: '#f6ead3', borderRadius: 8, marginTop: 8 },
  inviteText: { fontWeight: '700' },
});

export default InviteRegisterScreen;
