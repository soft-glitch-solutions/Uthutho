import React, { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AlertCircle, CheckCircle, Info } from 'lucide-react-native';
import { useTheme } from '@/context/ThemeContext';

type AppAlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type AppAlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

type AlertRequest = {
  id: number;
  title: string;
  message: string;
  buttons: AppAlertButton[];
  options?: AppAlertOptions;
};

type AlertListener = (request: AlertRequest) => void;

const pendingAlerts: AlertRequest[] = [];
const listeners = new Set<AlertListener>();
let nextAlertId = 0;

export const AppAlert = {
  alert(
    title: string,
    message?: string,
    buttons?: AppAlertButton[],
    options?: AppAlertOptions
  ) {
    const request: AlertRequest = {
      id: ++nextAlertId,
      title,
      message: message || '',
      buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      options,
    };

    if (listeners.size === 0) {
      pendingAlerts.push(request);
      return;
    }

    listeners.forEach((listener) => listener(request));
  },
};

function getAlertTone(title: string): 'error' | 'success' | 'info' {
  const normalizedTitle = title.toLowerCase();
  if (/error|failed|denied|unable|invalid/.test(normalizedTitle)) return 'error';
  if (/success|thank|complete|saved/.test(normalizedTitle)) return 'success';
  return 'info';
}

export function AppAlertHost() {
  const { colors } = useTheme();
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  const currentAlert = queue[0] || null;

  useEffect(() => {
    const receiveAlert: AlertListener = (request) => {
      setQueue((current) => [...current, request]);
    };

    listeners.add(receiveAlert);
    if (pendingAlerts.length > 0) {
      const queuedAlerts = pendingAlerts.splice(0);
      setQueue((current) => [...current, ...queuedAlerts]);
    }

    return () => {
      listeners.delete(receiveAlert);
    };
  }, []);

  const dismissCurrent = () => {
    if (!currentAlert) return;
    setQueue((current) => current.slice(1));
    currentAlert.options?.onDismiss?.();
  };

  const tone = currentAlert ? getAlertTone(currentAlert.title) : 'info';
  const toneColor =
    tone === 'error' ? '#ef4444' : tone === 'success' ? '#10b981' : colors.primary;
  const ToneIcon = tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle : Info;

  return (
    <Modal
      visible={currentAlert !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (currentAlert?.options?.cancelable !== false) dismissCurrent();
      }}
    >
      {currentAlert && (
        <View style={styles.overlay}>
          <View
            accessibilityViewIsModal
            style={[
              styles.dialog,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.iconWrap, { backgroundColor: `${toneColor}18` }]}>
              <ToneIcon size={28} color={toneColor} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>{currentAlert.title}</Text>
            {currentAlert.message ? (
              <ScrollView style={styles.messageScroll} showsVerticalScrollIndicator={false}>
                <Text style={[styles.message, { color: colors.mutedText }]}>
                  {currentAlert.message}
                </Text>
              </ScrollView>
            ) : null}
            <View style={styles.buttons}>
              {currentAlert.buttons.map((button, index) => {
                const isDestructive = button.style === 'destructive';
                const isCancel = button.style === 'cancel';
                const buttonColor = isDestructive ? '#ef4444' : colors.primary;
                return (
                  <TouchableOpacity
                    key={`${currentAlert.id}-${index}`}
                    accessibilityRole="button"
                    onPress={() => {
                      try {
                        button.onPress?.();
                      } finally {
                        dismissCurrent();
                      }
                    }}
                    style={[
                      styles.button,
                      isCancel
                        ? { backgroundColor: colors.background, borderColor: colors.border }
                        : { backgroundColor: buttonColor, borderColor: buttonColor },
                    ]}
                  >
                    <Text
                      style={[
                        styles.buttonText,
                        { color: isCancel ? colors.text : '#ffffff' },
                      ]}
                    >
                      {button.text || 'OK'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '80%',
    padding: 22,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 12,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  messageScroll: {
    flexGrow: 0,
    maxHeight: 240,
    width: '100%',
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  buttons: {
    width: '100%',
    gap: 10,
    marginTop: 22,
  },
  button: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
