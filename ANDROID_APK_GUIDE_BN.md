# ফোন খাঁটি — GitHub থেকে Android APK বানানোর সহজ গাইড

এই প্রজেক্টে **নেটিভ Android হার্ডওয়্যার ব্রিজ (`android-native-bridge/`)**, **Capacitor কনফিগার (`capacitor.config.json`)** এবং **GitHub Actions অটো-APK বিল্ডার (`.github/workflows/build-android-apk.yml`)** আগেই সেটআপ করা আছে।

## মাত্র ৩ ধাপে APK ডাউনলোড করুন

1. **GitHub-এ পুশ করুন:** এই সম্পূর্ণ কোডটি আপনার GitHub রিপোজিটরিতে (`main` বা `master` ব্রাঞ্চে) আপলোড/পুশ করুন।
2. **Actions ট্যাবে যান:** GitHub রিপোজিটরির উপরের **Actions** ট্যাবে ক্লিক করুন — সেখানে **"Build PhoneKhati Android APK"** নিজে থেকেই চলতে শুরু করবে (সাধারণত ৩–৫ মিনিট লাগে)।
3. **APK ডাউনলোড করুন:** বিল্ড শেষ হলে (`✓` সবুজ চিহ্ন) ওই রানের ভেতরে গিয়ে নিচের **Artifacts** অংশ থেকে **`PhoneKhati-Android-APK`** ডাউনলোড করুন এবং আনজিপ করে `app-debug.apk` আপনার ফোনে ইনস্টল করুন।

## APK-তে অতিরিক্ত কী কী দেখা যাবে
- ফোনের আসল ব্র্যান্ড, মডেল, বোর্ড ও **SoC চিপসেট**
- **নিখুঁত মোট RAM ও ফ্রি RAM** (`ActivityManager`)
- **আসল মোট ইন্টারনাল স্টোরেজ ও ফ্রি স্টোরেজ** (`StatFs`)
- **ব্যাটারির তাপমাত্রা (°C), ভোল্টেজ (mV), হেলথ ও চার্জিং কারেন্ট (mA)** (`BatteryManager`)
- ফোনের সব **ফিজিক্যাল সেন্সর চিপ ও ভেন্ডর নাম** (`SensorManager`)
- সাপোর্টেড **ডিসপ্লে রিফ্রেশ রেট (60/90/120 Hz)** এবং **Camera2** লেন্স সংখ্যা
- OS অনুমতি দিলে **eMMC/UFS চিপ মডেল ও CID** (নতুন Android ফোনে SELinux ব্লক থাকলে তা পরিষ্কারভাবে জানাবে)

## পরবর্তীতে Play Store রিলিজের জন্য
- Play Store-এ আপলোড করতে GitHub Actions বা Android Studio-তে **Keystore** দিয়ে `./gradlew bundleRelease` (`.aab`) তৈরি করবেন।
- নেটিভ **Google AdMob** বসাতে `@capacitor-community/admob` প্লাগইন যুক্ত করলেই আপনার AdMob ইউনিট আইডি সরাসরি কাজ করবে।
