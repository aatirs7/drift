import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme/colors';
import { SCREEN_PAD, SHEET_RADIUS } from '@/theme/layout';
import { t } from '@/theme/type';

type Props = {
  visible: boolean;
  /** The micro-label under the drag handle, for example NEW TRIP. */
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned below the content, clear of the keyboard and the safe area. */
  footer?: ReactNode;
  /** Fraction of the screen the sheet may grow to. */
  maxHeight?: `${number}%`;
};

/**
 * The shared chrome for every modal sheet: a dimmed backdrop over the screen
 * behind, a translucent panel, a drag handle and a micro-label.
 *
 * Content is laid out, not scrolled. Sheets that need scrolling supply their
 * own list as a flexed child, which keeps a FlatList from being nested inside
 * a ScrollView.
 */
export function Sheet({ visible, label, onClose, children, footer, maxHeight = '90%' }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.fill}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.dock}
          pointerEvents="box-none"
        >
          <BlurView
            intensity={40}
            tint="dark"
            style={[
              styles.sheet,
              { maxHeight },
              // A footer carries the safe area itself. Without one the sheet
              // has to, or its last row sits under the home indicator.
              !footer && { paddingBottom: insets.bottom + 10 },
            ]}
          >
            <View style={styles.handle} />
            <Text style={[t('microLabel'), styles.label]}>{label}</Text>

            {children}

            {footer ? (
              <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>{footer}</View>
            ) : null}
          </BlurView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.scrim,
  },
  dock: {
    // Fills the modal, which is what gives the sheet's percentage maxHeight
    // something to resolve against. Without it the sheet grows to its content
    // height and the top of the form is pushed off screen.
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
    backgroundColor: colors.sheet,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.hairline,
    marginTop: 10,
  },
  label: {
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 14,
  },
  footer: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
});
