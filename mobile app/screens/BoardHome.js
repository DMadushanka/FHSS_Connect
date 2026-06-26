import React from 'react';
import { View, Text } from 'react-native';

export default function BoardHome() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
      <Text style={{ fontSize: 20, fontWeight: '700' }}>Board Dashboard</Text>
      <Text style={{ marginTop: 12 }}>Board-specific UI goes here.</Text>
    </View>
  );
}