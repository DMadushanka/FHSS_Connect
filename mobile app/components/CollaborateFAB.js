import React, { useState, useEffect, useRef } from 'react';
import { TouchableWithoutFeedback, StyleSheet, Text, View, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { authService } from '../services/authService';
import { chatService } from '../services/firestoreService';
import { THEME } from '../constants/Theme';

const CollaborateFAB = () => {
  const navigation = useNavigation();
  const [unreadCount, setUnreadCount] = useState(0);
  
  // Persisted animation values
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Breathing idle animation loop
  useEffect(() => {
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
      ])
    );
    breathe.start();
    return () => breathe.stop();
  }, []);

  useEffect(() => {
    let unsubscribeUnread = () => {};
    
    const init = async () => {
      const user = authService.getCurrentUser();
      if (user) {
        try {
          const profile = await authService.getUserProfile(user.uid);
          const groups = await chatService.getGroupsForUser(profile);
          
          unsubscribeUnread = chatService.subscribeToTotalUnread(user.uid, groups, (count) => {
            setUnreadCount(count);
            if (count > 0) {
              // Subtle pulse animation when new messages arrive
              Animated.sequence([
                Animated.timing(scaleAnim, { toValue: 1.25, duration: 150, useNativeDriver: true }),
                Animated.spring(scaleAnim, { toValue: 1, friction: 3, useNativeDriver: true })
              ]).start();
            }
          });
        } catch (err) {
          console.warn('FAB init error:', err);
        }
      }
    };

    init();
    return () => unsubscribeUnread();
  }, []);

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.88,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 4,
      tension: 40,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[styles.container, { transform: [{ scale: scaleAnim }, { scale: pulseAnim }] }]}>
      <TouchableWithoutFeedback
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={() => navigation.navigate('Collaborate')}
      >
        <View style={styles.fab}>
          <Ionicons name="people" size={24} color="#FFF" />
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          )}
        </View>
      </TouchableWithoutFeedback>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 80,       // Shifted up from 58 to prevent overlapping bottom tab navigation
    right: 20,
    zIndex: 1000,
  },
  fab: {
    backgroundColor: '#7B1113', // Maroon brand color
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#7B1113',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 7,
    borderWidth: 2,
    borderColor: '#D4AF37', // Gold border
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#D4AF37', // Gold
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#7B1113',
  },
  badgeText: {
    color: '#7B1113',
    fontSize: 9,
    fontWeight: 'bold',
  }
});

export default CollaborateFAB;
