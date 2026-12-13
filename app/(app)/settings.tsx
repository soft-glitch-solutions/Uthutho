import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, ScrollView, Linking, Platform, Animated } from 'react-native';
import { Bell, Lock, Info, Shield, ChevronRight, MessageSquare, FileText, HelpCircle, ExternalLink, ArrowLeft, Monitor, Moon, Sun } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme, type ThemeMode } from '../../context/ThemeContext';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '@/hook/useAuth';
import { sendPushNotificationByUserId } from '@/services/pushNotificationService';
import { useSubscription } from '@/context/SubscriptionContext';

import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

WebBrowser.maybeCompleteAuthSession();

const BRAND_COLOR = '#1ea2b1';
const NOTIFICATIONS_KEY = '@uthutho_notifications_enabled';
const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: typeof Monitor }[] = [
  { mode: 'system', label: 'System', icon: Monitor },
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
];

const SettingsSkeleton = () => {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <View style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} />
        <View style={styles.headerTitleBox}>
          <View style={{ width: 100, height: 24, backgroundColor: colors.surface, borderRadius: 4 }} />
          <View style={{ width: 80, height: 10, backgroundColor: colors.surface, borderRadius: 4, marginTop: 4 }} />
        </View>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.content}>
        {[1, 2, 3].map(i => (
          <View key={i} style={styles.section}>
            <View style={{ width: 100, height: 10, backgroundColor: colors.surface, borderRadius: 4, marginBottom: 16 }} />
            <Animated.View style={[styles.card, { opacity, height: 120, backgroundColor: colors.card, borderColor: colors.border }]} />
          </View>
        ))}
      </View>
    </View>
  );
};

export default function SettingsScreen() {
  const { colors, themeMode, setThemeMode } = useTheme();
  const { isAdFree, remainingPassMs, disableAdFreePass } = useSubscription();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [disablingPass, setDisablingPass] = useState(false);
  const [passActionMessage, setPassActionMessage] = useState('');
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const saved = await AsyncStorage.getItem(NOTIFICATIONS_KEY);
      if (saved !== null) {
        setNotificationsEnabled(saved === 'true');
      }
    } catch (e) {
      console.error('Error loading settings:', e);
    }
  };

  const toggleNotifications = async (value: boolean) => {
    setNotificationsEnabled(value);
    try {
      await AsyncStorage.setItem(NOTIFICATIONS_KEY, value.toString());
    } catch (e) {
      console.error('Error saving notification setting:', e);
    }
  };

  const handleDisableAdFreePass = async () => {
    setDisablingPass(true);
    setPassActionMessage('');
    try {
      await disableAdFreePass();
      setPassActionMessage('Ad-free pass disabled. Standard ads may appear in supported Android builds.');
    } catch (error) {
      console.error('Could not disable the ad-free pass:', error);
      setPassActionMessage('Could not disable the pass. Please try again.');
    } finally {
      setDisablingPass(false);
    }
  };

  if (loading) return <SettingsSkeleton />;

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.background }]} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => router.back()}
        >
          <ArrowLeft size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleBox}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Settings</Text>
          <Text style={styles.readyText}>READY TO MOVE</Text>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.content}>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>APPEARANCE</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.appearanceIntro}>
              <Text style={[styles.settingTitle, { color: colors.text, flex: 0 }]}>Theme</Text>
              <Text style={[styles.settingSubtitle, { color: colors.mutedText }]}>
                System follows your device appearance.
              </Text>
            </View>
            <View style={styles.themeOptions}>
              {THEME_OPTIONS.map(({ mode, label, icon: Icon }) => {
                const selected = themeMode === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    testID={`theme-mode-${mode}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${label} theme`}
                    onPress={() => setThemeMode(mode)}
                    style={[
                      styles.themeOption,
                      {
                        backgroundColor: selected ? colors.primary : colors.surface,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Icon size={17} color={selected ? '#ffffff' : colors.mutedText} />
                    <Text style={[styles.themeOptionLabel, { color: selected ? '#ffffff' : colors.text }]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>PREFERENCES</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.settingRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.background, borderColor: colors.border }]}><Bell size={20} color={BRAND_COLOR} /></View>
              <View style={styles.settingTexts}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Notifications</Text>
                <Text style={[styles.settingSubtitle, { color: colors.mutedText }]}>Alerts and updates</Text>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={toggleNotifications}
                trackColor={{ false: colors.border, true: BRAND_COLOR }}
                thumbColor={colors.card}
              />
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>AD TESTING</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.settingRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Info size={20} color={BRAND_COLOR} />
              </View>
              <View style={styles.settingTexts}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Ad-free pass</Text>
                <Text style={[styles.settingSubtitle, { color: colors.mutedText }]}>
                  {isAdFree
                    ? `${Math.floor(remainingPassMs / 3_600_000)}h ${Math.ceil((remainingPassMs % 3_600_000) / 60_000)}m remaining.`
                    : 'No active pass. Rewarded game ads remain available.'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              testID="disable-ad-free-pass"
              accessibilityRole="button"
              accessibilityLabel="Disable ad-free pass for ad testing"
              accessibilityState={{ disabled: !isAdFree || disablingPass }}
              disabled={!isAdFree || disablingPass}
              onPress={handleDisableAdFreePass}
              style={[
                styles.passActionButton,
                { backgroundColor: colors.primary, opacity: !isAdFree || disablingPass ? 0.55 : 1 },
              ]}
            >
              <Text style={styles.passActionText}>
                {disablingPass ? 'Disabling...' : isAdFree ? 'Disable pass for testing' : 'No active pass'}
              </Text>
            </TouchableOpacity>
            {!!passActionMessage && (
              <Text style={[styles.passActionMessage, { color: colors.mutedText }]}>
                {passActionMessage}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>PRIVACY & SECURITY</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {[
              { label: 'Privacy Policy', icon: Lock, route: '/PrivacyScreen' },
              { label: 'Security Settings', icon: Shield, route: '/SecurityScreen' },
              { label: 'Terms of Service', icon: FileText, action: () => WebBrowser.openBrowserAsync('https://uthutho.co.za/terms-and-conditions') }
            ].map((item, i) => (
              <TouchableOpacity key={i} style={[styles.settingRow, i < 2 && styles.borderBottom, i < 2 && { borderBottomColor: colors.border }]} onPress={item.action || (() => router.push(item.route as any))}>
                <View style={[styles.iconBox, { backgroundColor: colors.background, borderColor: colors.border }]}><item.icon size={20} color={BRAND_COLOR} /></View>
                <Text style={[styles.settingTitle, { color: colors.text }]}>{item.label}</Text>
                <ChevronRight size={18} color={colors.mutedText} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>SUPPORT</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {[
              { label: 'Help & FAQ', icon: HelpCircle, route: '/help' },
              { label: 'Feedback & Support', icon: MessageSquare, route: '/feedback-support' }
            ].map((item, i) => (
              <TouchableOpacity key={i} style={[styles.settingRow, i === 0 && styles.borderBottom, i === 0 && { borderBottomColor: colors.border }]} onPress={() => router.push(item.route as any)}>
                <View style={[styles.iconBox, { backgroundColor: colors.background, borderColor: colors.border }]}><item.icon size={20} color={BRAND_COLOR} /></View>
                <Text style={[styles.settingTitle, { color: colors.text }]}>{item.label}</Text>
                <ChevronRight size={18} color={colors.mutedText} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedText }]}>ABOUT</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.settingRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.background, borderColor: colors.border }]}><Info size={20} color={BRAND_COLOR} /></View>
              <View style={styles.settingTexts}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Uthutho</Text>
                <Text style={[styles.settingSubtitle, { color: colors.mutedText }]}>Version 1.8.2 — READY TO MOVE</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.devSection}>
          <Text style={[styles.devLabel, { color: colors.mutedText }]}>POWERED BY</Text>
          <Text style={styles.devName}>Soft Glitch Solutions</Text>
        </View>
      </View>
      <View style={{ height: 60 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 60, paddingBottom: 20 },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#222' },
  headerTitleBox: { alignItems: 'center' },
  headerTitle: { fontSize: 24, fontWeight: '900', color: '#FFF', fontStyle: 'italic', letterSpacing: -1 },
  readyText: { fontSize: 10, fontWeight: '900', color: BRAND_COLOR, letterSpacing: 2 },
  content: { paddingHorizontal: 24, paddingTop: 12 },
  section: { marginBottom: 32 },
  sectionTitle: { fontSize: 10, fontWeight: '900', color: '#333', letterSpacing: 2, marginBottom: 16 },
  card: { backgroundColor: '#111', borderRadius: 24, borderWidth: 1, borderColor: '#222', overflow: 'hidden' },
  settingRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: '#222' },
  appearanceIntro: { paddingHorizontal: 16, paddingTop: 18 },
  themeOptions: { flexDirection: 'row', gap: 8, padding: 16, paddingTop: 14 },
  themeOption: { flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  themeOptionLabel: { fontSize: 13, fontWeight: '700' },
  iconBox: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#222' },
  settingTexts: { flex: 1 },
  settingTitle: { fontSize: 15, fontWeight: 'bold', color: '#FFF', fontStyle: 'italic', flex: 1 },
  settingSubtitle: { fontSize: 12, fontWeight: '600', color: '#444', marginTop: 2 },
  passActionButton: { marginHorizontal: 16, marginBottom: 8, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  passActionText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  passActionMessage: { paddingHorizontal: 16, paddingBottom: 16, fontSize: 12, fontWeight: '600' },
  devSection: { alignItems: 'center', marginTop: 12 },
  devLabel: { fontSize: 9, fontWeight: '900', color: '#222', letterSpacing: 1.5 },
  devName: { fontSize: 14, fontWeight: 'bold', color: BRAND_COLOR, fontStyle: 'italic', marginTop: 4 },
});