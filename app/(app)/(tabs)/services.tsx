
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bus,
  Car,
  ChevronRight,
  Gamepad2,
  MapPinned,
  TrainFront,
  Users,
} from 'lucide-react-native';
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
    description: 'Browse South African intercity bus and minibus providers.',
    icon: MapPinned,
    destination: '/long-distance',
  },
  {
    title: 'Carpool',
    description: 'Share regular trips with your community.',
    icon: Users,
    destination: '/carpool',
  },
] as const;

const arcadeGames = [
  {
    id: 'taxi',
    title: 'Taxi Chasers',
    description: 'Dodge patrol cars and scoop up fares.',
    icon: Car,
    accent: '#f4c542',
    tag: '3D ROAD RUN',
  },
  {
    id: 'bus',
    title: 'Bus Stop Rush',
    description: 'Fit passenger groups into the grid, clear full rows and columns, and dispatch buses to beat each level.',
    icon: Bus,
    accent: '#34d399',
    tag: 'BUS PUZZLE',
  },
  {
    id: 'train',
    title: 'Signal Switch',
    description: 'Rotate track pieces to route trains to their stations.',
    icon: TrainFront,
    accent: '#38bdf8',
    tag: 'TRAIN PUZZLE',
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
        <Text style={[styles.eyebrow, { color: colors.primary }]}>
          UTHUTHO
        </Text>

        <Text style={[styles.title, { color: colors.text }]}>
          Extra
        </Text>

        <Text style={[styles.subtitle, { color: colors.mutedText }]}>
          Explore transport services, long-distance travel and games.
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
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: `${colors.primary}20` },
                ]}
              >
                <Icon color={colors.primary} size={24} />
              </View>

              <View style={styles.serviceCopy}>
                <Text style={[styles.serviceTitle, { color: colors.text }]}>
                  {title}
                </Text>
                <Text
                  style={[
                    styles.serviceDescription,
                    { color: colors.mutedText },
                  ]}
                >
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
            {
              borderColor: colors.border,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Car color={colors.primary} size={20} />
          <Text style={[styles.gameLinkText, { color: colors.text }]}>
            Play the Routes Game
          </Text>
          <Gamepad2 color={colors.mutedText} size={19} />
        </Pressable>

        <View style={styles.arcadeHeader}>
          <View style={styles.arcadeHeadingCopy}>
            <Text style={[styles.arcadeEyebrow, { color: colors.primary }]}>
              UTHUTHO ARCADE
            </Text>
            <Text style={[styles.arcadeTitle, { color: colors.text }]}>
              More ways to play
            </Text>
          </View>

          <Gamepad2 color={colors.primary} size={22} />
        </View>

        {/* Two-column arcade grid */}
        <View style={styles.arcadeGrid}>
          {arcadeGames.map(
            ({ id, title, description, icon: Icon, accent, tag }) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`Play ${title}`}
                onPress={() =>
                  router.push({
                    pathname: '/service-games',
                    params: { mode: id },
                  })
                }
                style={({ pressed }) => [
                  styles.arcadeCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.arcadeIcon,
                    { backgroundColor: `${accent}20` },
                  ]}
                >
                  <Icon color={accent} size={26} />
                </View>

                <Text style={[styles.arcadeTag, { color: accent }]}>
                  {tag}
                </Text>

                <Text
                  style={[styles.arcadeGameTitle, { color: colors.text }]}
                >
                  {title}
                </Text>

                <Text
                  style={[
                    styles.arcadeGameDescription,
                    { color: colors.mutedText },
                  ]}
                >
                  {description}
                </Text>

                <View style={styles.playIndicator}>
                  <Text style={[styles.playText, { color: colors.primary }]}>
                    PLAY NOW
                  </Text>
                  <ChevronRight color={colors.primary} size={15} />
                </View>
              </Pressable>
            ),
          )}
        </View>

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
  arcadeHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 32,
    marginBottom: 14,
  },
  arcadeHeadingCopy: {
    gap: 4,
  },
  arcadeEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  arcadeTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },

  // Two-column layout
  arcadeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  arcadeCard: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    minHeight: 190,
    justifyContent: 'flex-start',
  },
  arcadeIcon: {
    alignItems: 'center',
    borderRadius: 13,
    height: 48,
    width: 48,
    justifyContent: 'center',
    marginBottom: 12,
  },
  arcadeTag: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  arcadeGameTitle: {
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 6,
  },
  arcadeGameDescription: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  playIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    justifyContent: 'space-between',
  },
  playText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  adBanner: {
    marginHorizontal: 0,
    marginTop: 24,
  },
});
