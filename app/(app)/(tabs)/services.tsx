import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Bus, Car, ChevronRight, Gamepad2, MapPinned, Users } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import FeedAdBanner from '@/components/ads/FeedAdBanner';

const services = [
  {
    title: 'School Transport',
    description: 'Find safe, reliable transport for school journeys.',
    icon: Bus,
    destination: '/school-transport',
  },
  {
    title: 'Long Distance',
    description: 'Plan a longer journey with the route map.',
    icon: MapPinned,
    destination: '/home',
  },
  {
    title: 'Carpool',
    description: 'Share regular trips with your community.',
    icon: Users,
    destination: '/carpool',
  },
] as const;

export default function ServicesScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>UTHUTHO</Text>
        <Text style={[styles.title, { color: colors.text }]}>Services</Text>
        <Text style={[styles.subtitle, { color: colors.mutedText }]}>
          Choose the transport service that fits your journey.
        </Text>

        <View style={styles.serviceList}>
          {services.map(({ title, description, icon: Icon, destination }) => (
            <Pressable
              key={title}
              accessibilityRole="button"
              onPress={() => router.push(destination)}
              style={({ pressed }) => [
                styles.serviceCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: `${colors.primary}20` }]}>
                <Icon color={colors.primary} size={24} />
              </View>
              <View style={styles.serviceCopy}>
                <Text style={[styles.serviceTitle, { color: colors.text }]}>{title}</Text>
                <Text style={[styles.serviceDescription, { color: colors.mutedText }]}>
                  {description}
                </Text>
              </View>
              <ChevronRight color={colors.mutedText} size={20} />
            </Pressable>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/game')}
          style={({ pressed }) => [
            styles.gameLink,
            { borderColor: colors.border, opacity: pressed ? 0.82 : 1 },
          ]}
        >
          <Car color={colors.primary} size={20} />
          <Text style={[styles.gameLinkText, { color: colors.text }]}>Play the Routes Game</Text>
          <Gamepad2 color={colors.mutedText} size={19} />
        </Pressable>

        <FeedAdBanner size="small" containerStyle={styles.adBanner} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
    paddingBottom: 36,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  title: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 24,
  },
  serviceList: {
    gap: 12,
  },
  serviceCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    minHeight: 96,
    padding: 16,
  },
  iconBox: {
    alignItems: 'center',
    borderRadius: 12,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  serviceCopy: {
    flex: 1,
    gap: 4,
  },
  serviceTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  serviceDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  gameLink: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'center',
    marginTop: 28,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  gameLinkText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  adBanner: {
    marginHorizontal: 0,
    marginTop: 24,
  },
});
