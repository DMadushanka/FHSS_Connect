import React from 'react';
import { TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

const BackButton = ({ title, onPress, style, color = '#08112A' }) => {
  const navigation = useNavigation();
  const handlePress = () => {
    if (onPress) return onPress();
    if (navigation && navigation.canGoBack()) navigation.goBack();
  };

  return (
    <View style={[styles.container, style]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={title ? `Back, ${title}` : 'Back'}
        onPress={handlePress}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={styles.button}
      >
        <Text style={[styles.arrow, { color }]}>‹</Text>
        {title ? <Text style={[styles.title, { color }]} numberOfLines={1}>{title}</Text> : null}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  arrow: {
    fontSize: 28,
    marginRight: 6,
    lineHeight: 28,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
});

export default BackButton;
