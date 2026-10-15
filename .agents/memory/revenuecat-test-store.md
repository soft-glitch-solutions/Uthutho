---
name: RevenueCat Test Store setup
description: Test Store provisioning is a dashboard step, separate from RevenueCat's project and product API.
---

RevenueCat's Test Store must be created from the RevenueCat dashboard under Apps and providers. The connected project API can create app records, products, entitlements, offerings, and packages, but it does not expose Test Store creation.

**Why:** A new RevenueCat project may have no Test Store app or test API key even when project configuration APIs are available.

**How to apply:** Before promising Expo Go or sandbox purchase testing, confirm a Test Store exists and configure its public API key as `EXPO_PUBLIC_REVENUECAT_TEST_API_KEY`. Do not assume an empty app list means the Test Store is ready.
