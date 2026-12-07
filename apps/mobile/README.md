# Mobile app (React Native with Expo)

Create the Expo project here once, then keep the folders in this skeleton:

    cd apps\mobile
    npx create-expo-app@latest . --template default
    npm install @tanstack/react-query expo-secure-store i18next react-i18next react-native-maps react-native-razorpay

The Razorpay SDK uses native code, so test on an EAS development build, not Expo Go:

    npx eas build --profile development --platform android

Set the package name `@elite/mobile` in package.json so the root scripts work.

Folders
- `app/` Expo Router screens: `(auth)` login and OTP, `(tabs)` Home, Explore, Bookings, Profile, `space/[id]`, `checkout`, `owner/` mode
- `src/components/`, `src/hooks/`, `src/services/` (api client), `src/store/`, `src/theme/`, `src/i18n/` (en, hi, mr), `src/utils/`
