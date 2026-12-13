import type { StyleProp, ViewStyle } from 'react-native';

export interface FeedAdBannerProps {
  containerStyle?: StyleProp<ViewStyle>;
  integrated?: boolean;
  size?: 'small' | 'large';
  width?: number;
}
