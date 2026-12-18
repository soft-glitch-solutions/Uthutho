import React, { useCallback, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Bus, Car, ExternalLink } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';

type ProviderCategory = 'bus' | 'shuttle';

interface Provider {
  name: string;
  category: ProviderCategory;
  description: string;
  website: string;
  url: string;
}

const providers: Provider[] = [
  {
    name: 'Intercape',
    category: 'bus',
    description: 'Intercity coach routes across South Africa and Southern Africa.',
    website: 'intercape.co.za',
    url: 'https://www.intercape.co.za/book-bus-tickets-now/',
  },
  {
    name: 'Greyhound',
    category: 'bus',
    description: 'Book scheduled coach trips between major South African cities.',
    website: 'greyhound.co.za',
    url: 'https://greyhound.co.za/book-tickets/',
  },
  {
    name: 'Eagle Liner',
    category: 'bus',
    description: 'Affordable coach trips connecting major cities and regional towns.',
    website: 'eagleliner.co.za',
    url: 'https://eagleliner.co.za/',
  },
  {
    name: 'Citybug',
    category: 'shuttle',
    description: 'Pre-booked shuttle routes connecting destinations across six provinces.',
    website: 'citybug.co.za',
    url: 'https://citybug.co.za/',
  },
  {
    name: 'Intercape Inter-Connect',
    category: 'shuttle',
    description: 'Midi-bus connections to selected Intercape routes and major centres.',
    website: 'intercape.co.za/inter-connect',
    url: 'https://www.intercape.co.za/inter-connect/',
  },
  {
    name: 'Bazbus',
    category: 'shuttle',
    description: 'Hop-on, hop-off minibus passes and tours between popular destinations.',
    website: 'bazbus.com',
    url: 'https://bazbus.com/passes/',
  },
];

export default function LongDistanceScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [linkError, setLinkError] = useState<string | null>(null);

  const openWebsite = useCallback(async (url: string) => {
    setLinkError(null);
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Could not open transport provider website:', error);
      setLinkError('Could not open that website. Please try again or enter the address in your browser.');
    }
  }, []);

  const renderProviders = (category: ProviderCategory) =>
    providers
      .filter((provider) => provider.category === category)
      .map((provider) => {
        const Icon = provider.category === 'bus' ? Bus : Car;
        const accent = provider.category === 'bus' ? '#38bdf8' : '#34d399';

        return (
          <View
            key={provider.name}
            style={[
              styles.providerCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.providerIcon, { backgroundColor: `${accent}20` }]}>
              <Icon color={accent} size={22} />
            </View>
            <View style={styles.providerCopy}>
              <Text style={[styles.providerName, { color: colors.text }]}>
                {provider.name}
              </Text>
              <Text style={[styles.providerDescription, { color: colors.mutedText }]}>
                {provider.description}
              </Text>
              <Text style={[styles.providerWebsite, { color: accent }]}>
                {provider.website}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${provider.name} website`}
              onPress={() => openWebsite(provider.url)}
              style={({ pressed }) => [styles.websiteButton, { opacity: pressed ? 0.65 : 1 }]}
            >
              <ExternalLink color={accent} size={19} />
            </Pressable>
          </View>
        );
      });

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to Extra"
            onPress={() => router.back()}
            style={[styles.backButton, { borderColor: colors.border }]}
          >
            <ArrowLeft color={colors.text} size={20} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={[styles.eyebrow, { color: colors.primary }]}>TRAVEL DIRECTORY</Text>
            <Text style={[styles.title, { color: colors.text }]}>Long distance</Text>
          </View>
        </View>

        <Text style={[styles.subtitle, { color: colors.mutedText }]}>
          Find official websites for intercity buses and pre-booked minibus shuttles in South Africa.
        </Text>

        <View style={styles.sectionHeader}>
          <Bus color="#38bdf8" size={19} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Buses & coaches</Text>
        </View>
        <View style={styles.providerList}>{renderProviders('bus')}</View>

        <View style={[styles.sectionHeader, styles.shuttleHeader]}>
          <Car color="#34d399" size={19} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Minibus taxi & shuttle</Text>
        </View>
        <View style={styles.providerList}>{renderProviders('shuttle')}</View>

        <View style={[styles.notice, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.noticeTitle, { color: colors.text }]}>About long-distance taxis</Text>
          <Text style={[styles.noticeCopy, { color: colors.mutedText }]}>
            Shared minibus taxis are usually coordinated by local taxi associations, and routes or online bookings vary by area. The minibus and shuttle listings above are pre-booked services; confirm the route, pickup point and timetable directly with the operator.
          </Text>
        </View>

        {linkError ? (
          <Text accessibilityRole="alert" style={styles.errorMessage}>{linkError}</Text>
        ) : null}
        <Text style={[styles.footerNote, { color: colors.mutedText }]}>
          Routes, fares and timetables can change. Check each operator’s website before travelling.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 720,
    padding: 22,
    paddingBottom: 36,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 13,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  headerCopy: {
    gap: 3,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.8,
  },
  title: {
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 22,
    marginTop: 13,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    marginBottom: 11,
  },
  shuttleHeader: {
    marginTop: 25,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '900',
  },
  providerList: {
    gap: 10,
  },
  providerCard: {
    alignItems: 'center',
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 98,
    padding: 13,
  },
  providerIcon: {
    alignItems: 'center',
    borderRadius: 12,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  providerCopy: {
    flex: 1,
    gap: 3,
  },
  providerName: {
    fontSize: 14,
    fontWeight: '900',
  },
  providerDescription: {
    fontSize: 12,
    lineHeight: 17,
  },
  providerWebsite: {
    fontSize: 10,
    fontWeight: '800',
    marginTop: 2,
  },
  websiteButton: {
    alignItems: 'center',
    height: 42,
    justifyContent: 'center',
    width: 38,
  },
  notice: {
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 23,
    padding: 15,
  },
  noticeTitle: {
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 6,
  },
  noticeCopy: {
    fontSize: 12,
    lineHeight: 18,
  },
  errorMessage: {
    color: '#f87171',
    fontSize: 12,
    marginTop: 12,
  },
  footerNote: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 16,
  },
});
