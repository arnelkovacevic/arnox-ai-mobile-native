// Prijava u dva koraka (kao na slikama 16_1 i 17). Dugmad u vrhu su staklena (blur). Modal se spušta
// prevlačenjem nadolje. Tap van modala prvo skriva tastaturu. Polja se podižu iznad tastature.
// Poruke (uključujući "U pripremi") prikazuju se unutar modala, jer toast ostaje ispod modala.
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Type, type Palette } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { AuthApiError } from '@/api/auth';
import { signIn } from '@/auth/session-flow';
import { authErrorKey, checkLoginInput } from '@/chat/auth-state';

const logo = require('@/assets/images/planet.png');

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  // Poruka o nedostupnom serveru (kad je prijava otvorena zbog greške mreže), i dugme za promjenu adrese.
  serverIssue?: TKey | null;
  onChangeServer?: () => void;
}

// Staklено okruglo dugme (blur pozadina, tanka ivica), za X i strelicu nazad.
function GlassButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable style={styles.glass} onPress={onPress} accessibilityLabel={label} accessibilityRole="button">
      <BlurView intensity={45} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Ionicons name={icon} size={20} color={colors.icon} />
    </Pressable>
  );
}

export function LoginSheet({ visible, onClose, onSuccess, serverIssue = null, onChangeServer }: Props) {
  const { colors, scheme } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(serverIssue ? t(serverIssue) : null);
  // Greška mreže ili isteka vremena: nudi promjenu adrese servera.
  const [serverDown, setServerDown] = useState(serverIssue !== null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [dragY] = useState(() => new Animated.Value(0));

  // Visina tastature: polja se podižu iznad nje.
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Zatvaranje: skrije tastaturu i javi roditelju. Stanje forme se resetuje pri sljedećem otvaranju
  // (roditelj mijenja key), pa lozinka nikad ne ostaje u memoriji modala.
  const close = () => {
    Keyboard.dismiss();
    onClose();
  };

  // Tap van modala: prvo skriva tastaturu; tek bez tastature zatvara modal.
  const onBackdrop = () => {
    if (keyboardHeight > 0) Keyboard.dismiss();
    else close();
  };

  // Prevlačenje nadolje zatvara modal (ili se vraća na mjesto ako je kratko).
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 120 || g.vy > 0.9) {
            Animated.timing(dragY, { toValue: 900, duration: 180, useNativeDriver: true }).start(() => {
              dragY.setValue(0);
              onClose();
            });
          } else {
            Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
      }),
    [dragY, onClose]
  );

  const next = () => {
    const check = checkLoginInput(email, 'x');
    if (!check.ok) {
      setError(t(check.reason === 'email' ? 'loginEmailInvalid' : 'loginEmpty'));
      return;
    }
    setError(null);
    setStep(2);
  };

  const submit = async () => {
    if (busy) return;
    const check = checkLoginInput(email, password);
    if (!check.ok) {
      setError(t(check.reason === 'email' ? 'loginEmailInvalid' : 'loginEmpty'));
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      setPassword('');
      onSuccess();
    } catch (err) {
      const code = err instanceof AuthApiError ? err.code : 'server';
      if (code === 'network' || code === 'timeout') setServerDown(true);
      setError(t(authErrorKey(code)));
    } finally {
      setBusy(false);
    }
  };

  // Google, Apple i telefon još nisu aktivni: poruka se vidi unutar modala.
  const comingSoon = () => {
    Keyboard.dismiss();
    setError(t('loginComingSoon'));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={onBackdrop}>
        <BlurView intensity={35} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Animated.View
          style={[styles.sheet, { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 12 : 34, transform: [{ translateY: dragY }] }]}>
          <Pressable onPress={() => {}}>
            <View {...pan.panHandlers}>
              <View style={styles.handle} />
              <View style={styles.topRow}>
                {step === 2 ? <GlassButton icon="chevron-back" label={t('back')} onPress={() => setStep(1)} /> : <View style={styles.spacer} />}
                <GlassButton icon="close" label={t('close')} onPress={close} />
              </View>
            </View>
          </Pressable>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.hero}>
              <Image source={logo} style={styles.logo} />
              <Text style={styles.title}>{step === 1 ? t('loginTitle') : t('loginEnterCreds')}</Text>
              {step === 1 ? <Text style={styles.subtitle}>{t('loginSubtitle')}</Text> : null}
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}
            {serverDown && onChangeServer ? (
              <Pressable onPress={onChangeServer} accessibilityRole="button">
                <Text style={styles.error}>{t('srvChange')}</Text>
              </Pressable>
            ) : null}

            {step === 1 ? (
              <View style={styles.body}>
                <TextInput
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    setError(null);
                  }}
                  placeholder={t('loginEmailPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  style={styles.field}
                  onSubmitEditing={next}
                />
                <Pressable
                  style={[styles.primary, email.trim().length === 0 && styles.disabled]}
                  onPress={next}
                  disabled={email.trim().length === 0}
                  accessibilityRole="button">
                  <Text style={styles.primaryText}>{t('loginContinue')}</Text>
                </Pressable>

                <View style={styles.divider}>
                  <View style={styles.line} />
                  <Text style={styles.or}>{t('loginOr')}</Text>
                  <View style={styles.line} />
                </View>

                <Pressable style={styles.social} onPress={comingSoon} accessibilityRole="button">
                  <Ionicons name="logo-google" size={18} color={colors.text} />
                  <Text style={styles.socialText}>{t('loginWithGoogle')}</Text>
                </Pressable>
                <Pressable style={styles.social} onPress={comingSoon} accessibilityRole="button">
                  <Ionicons name="logo-apple" size={20} color={colors.text} />
                  <Text style={styles.socialText}>{t('loginWithApple')}</Text>
                </Pressable>
                <Pressable style={styles.social} onPress={comingSoon} accessibilityRole="button">
                  <Ionicons name="call-outline" size={18} color={colors.text} />
                  <Text style={styles.socialText}>{t('loginWithPhone')}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.body}>
                <TextInput
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    setError(null);
                  }}
                  placeholder={t('loginEmailPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  style={styles.field}
                  editable={!busy}
                />
                <View>
                  <TextInput
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      setError(null);
                    }}
                    placeholder={t('loginPassword')}
                    placeholderTextColor={colors.textSecondary}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="password"
                    textContentType="password"
                    style={[styles.field, styles.passwordField]}
                    editable={!busy}
                    onSubmitEditing={submit}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    style={styles.eye}
                    accessibilityLabel={showPassword ? t('loginHide') : t('loginShow')}>
                    <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.icon} />
                  </Pressable>
                </View>
                <Pressable
                  style={[styles.primary, (busy || password.length === 0) && styles.disabled]}
                  onPress={submit}
                  disabled={busy || password.length === 0}
                  accessibilityRole="button">
                  {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.primaryText}>{t('loginSubmit')}</Text>}
                </Pressable>
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '92%',
      backgroundColor: c.surface,
      borderTopLeftRadius: 32,
      borderTopRightRadius: 32,
      paddingHorizontal: 22,
      paddingTop: 10,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: c.border,
      marginBottom: 8,
    },
    topRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      height: 44,
    },
    spacer: {
      width: 44,
      height: 44,
    },
    glass: {
      width: 44,
      height: 44,
      borderRadius: 22,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    hero: {
      alignItems: 'center',
      gap: 10,
      marginTop: 12,
      marginBottom: 20,
    },
    logo: {
      width: 56,
      height: 56,
      borderRadius: 28,
    },
    title: {
      color: c.text,
      fontSize: 24,
      fontWeight: '600',
      textAlign: 'center',
    },
    subtitle: {
      color: c.textSecondary,
      fontSize: Type.body,
      textAlign: 'center',
      paddingHorizontal: 12,
    },
    body: {
      gap: 12,
      paddingBottom: 8,
    },
    field: {
      height: 56,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 20,
      color: c.text,
      fontSize: Type.body,
    },
    passwordField: {
      paddingRight: 52,
    },
    eye: {
      position: 'absolute',
      right: 18,
      top: 17,
    },
    error: {
      color: c.danger,
      fontSize: Type.small,
      textAlign: 'center',
      marginBottom: 8,
    },
    primary: {
      height: 56,
      borderRadius: 28,
      backgroundColor: c.text,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    primaryText: {
      color: c.bg,
      fontSize: 17,
      fontWeight: '600',
    },
    disabled: {
      opacity: 0.4,
    },
    divider: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginVertical: 6,
    },
    line: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
    },
    or: {
      color: c.textSecondary,
      fontSize: Type.small,
    },
    social: {
      height: 56,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    socialText: {
      color: c.text,
      fontSize: 16,
      fontWeight: '500',
    },
  });
}
