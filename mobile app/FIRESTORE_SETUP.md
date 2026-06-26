# Firestore Security Rules Setup

## Current Issue
Your current Firestore rules are set to expire on October 31, 2025, which may be causing connection issues.

## Solution Options

### Option 1: Development Rules (Recommended for Testing)
Use the `firestore-dev.rules` file for development and testing:

1. Go to Firebase Console → Firestore Database → Rules
2. Replace the current rules with the content from `firestore-dev.rules`
3. Click "Publish"

### Option 2: Production Rules (For Live App)
Use the `firestore-production.rules` file for a live application:

1. Go to Firebase Console → Firestore Database → Rules
2. Replace the current rules with the content from `firestore-production.rules`
3. Click "Publish"

### Option 3: Basic Rules (Simple Solution)
Use the `firestore.rules` file for a balanced approach:

1. Go to Firebase Console → Firestore Database → Rules
2. Replace the current rules with the content from `firestore.rules`
3. Click "Publish"

## How to Update Rules

### Method 1: Firebase Console (Web)
1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project: `unihbooking-9aed4`
3. Go to Firestore Database → Rules tab
4. Replace the existing rules with one of the provided rule files
5. Click "Publish"

### Method 2: Firebase CLI (Command Line)
```bash
# Install Firebase CLI
npm install -g firebase-tools

# Login to Firebase
firebase login

# Initialize Firebase in your project
firebase init firestore

# Deploy rules
firebase deploy --only firestore:rules
```

## Rule Files Explained

### firestore-dev.rules
- **Purpose**: Development and testing
- **Security**: Very permissive (allows all operations)
- **Use Case**: When you're developing and testing the app
- **Expiration**: None (permanent)

### firestore.rules
- **Purpose**: Balanced security
- **Security**: Allows read/write to specific collections
- **Use Case**: General use with some security
- **Expiration**: None (permanent)

### firestore-production.rules
- **Purpose**: Production environment
- **Security**: Requires authentication and validation
- **Use Case**: Live app with user authentication
- **Expiration**: None (permanent)

## Recommended Steps

1. **For immediate fix**: Use `firestore-dev.rules` (allows all operations)
2. **For testing**: Use `firestore.rules` (balanced approach)
3. **For production**: Use `firestore-production.rules` (secure with auth)

## Testing the Rules

After updating the rules, test your app:
1. Try to submit a booking
2. Check the Firebase console for any errors
3. Verify that data is being saved to Firestore

## Troubleshooting

If you still get errors:
1. Check the Firebase console for rule violations
2. Ensure your Firebase project is properly configured
3. Verify the API keys in your config are correct
4. Check the network connection
