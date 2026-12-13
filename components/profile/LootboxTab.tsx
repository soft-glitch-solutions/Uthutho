
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, Map } from 'lucide-react-native';
import { useMapSkin, MAP_SKIN_OPTIONS } from '@/context/MapSkinContext';
import { useTheme } from '@/context/ThemeContext';

export function LootboxTab() {
  const { colors } = useTheme();
  const { mapSkin, setMapSkin } = useMapSkin();

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View
          style={[
            styles.headingIcon,
            { backgroundColor: `${colors.primary}18` },
          ]}
        >
          <Map size={20} color={colors.primary} />
        </View>

        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: colors.text }]}>
            Map skin locker
          </Text>
          <Text style={[styles.description, { color: colors.mutedText }]}>
            Choose a map look. Your selection is saved on this device and
            updates the home map.
          </Text>
        </View>
      </View>

      <View style={styles.grid}>
        {MAP_SKIN_OPTIONS.map((skin) => {
          const isSelected = mapSkin === skin.id;

          return (
            <TouchableOpacity
              key={skin.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${skin.name}${
                isSelected ? ', equipped' : ', equip map skin'
              }`}
              onPress={() => setMapSkin(skin.id)}
              style={[
                styles.skinCard,
                {
                  backgroundColor: colors.card,
                  borderColor: isSelected
                    ? colors.primary
                    : colors.border,
                },
              ]}
            >
              <MapPreview
                land={skin.preview.land}
                road={skin.preview.road}
                water={skin.preview.water}
                accent={skin.preview.accent}
              />

              <View style={styles.cardCopy}>
                <View style={styles.titleRow}>
                  <Text
                    style={[styles.skinName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {skin.name}
                  </Text>

                  {isSelected && (
                    <Check size={17} color={colors.primary} />
                  )}
                </View>

                <Text
                  style={[
                    styles.skinDescription,
                    { color: colors.mutedText },
                  ]}
                  numberOfLines={2}
                >
                  {skin.description}
                </Text>
              </View>

              <View
                style={[
                  styles.equipButton,
                  {
                    backgroundColor: isSelected
                      ? `${colors.primary}18`
                      : colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.equipButtonText,
                    {
                      color: isSelected
                        ? colors.primary
                        : colors.text,
                    },
                  ]}
                >
                  {isSelected ? 'Equipped' : 'Equip skin'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.note, { color: colors.mutedText }]}>
        All map looks are available to select. No random drops or purchase
        required.
      </Text>
    </View>
  );
}

function MapPreview({
  land,
  road,
  water,
  accent,
}: {
  land: string;
  road: string;
  water: string;
  accent: string;
}) {
  return (
    <View style={[styles.preview, { backgroundColor: land }]}>
      <View style={[styles.water, { backgroundColor: water }]} />

      <View style={[styles.diagonalRoad, { backgroundColor: road }]} />

      <View style={[styles.crossRoad, { backgroundColor: road }]} />

      <View style={[styles.routeLine, { backgroundColor: accent }]} />

      <View style={[styles.mapDot, { backgroundColor: accent }]} />

      <View style={styles.previewLabel}>
        <Text style={styles.previewLabelText}>UTHUTHO</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 18,
  },

  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },

  headingIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headingCopy: {
    flex: 1,
  },

  title: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 3,
  },

  description: {
    fontSize: 13,
    lineHeight: 19,
  },

  // Always display two columns
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  skinCard: {
    width: '48%',
    flexBasis: '48%',
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 0,
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 10,
    overflow: 'hidden',
  },

  preview: {
    height: 90,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },

  water: {
    position: 'absolute',
    width: '48%',
    height: '150%',
    right: -14,
    top: -20,
    borderRadius: 40,
    transform: [{ rotate: '24deg' }],
    opacity: 0.9,
  },

  diagonalRoad: {
    position: 'absolute',
    width: '130%',
    height: 13,
    left: -12,
    top: 43,
    transform: [{ rotate: '-22deg' }],
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },

  crossRoad: {
    position: 'absolute',
    width: 11,
    height: '130%',
    left: '38%',
    top: -10,
    transform: [{ rotate: '28deg' }],
    opacity: 0.86,
  },

  routeLine: {
    position: 'absolute',
    width: '67%',
    height: 3,
    left: 18,
    top: 46,
    transform: [{ rotate: '-22deg' }],
  },

  mapDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    left: '49%',
    top: 32,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#ffffff',
  },

  previewLabel: {
    position: 'absolute',
    bottom: 8,
    left: 9,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },

  previewLabelText: {
    color: '#ffffff',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },

  cardCopy: {
    paddingHorizontal: 3,
    paddingTop: 10,
    minHeight: 76,
  },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },

  skinName: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },

  skinDescription: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 5,
  },

  equipButton: {
    minHeight: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },

  equipButtonText: {
    fontSize: 13,
    fontWeight: '800',
  },

  note: {
    fontSize: 12,
    lineHeight: 18,
  },
});
