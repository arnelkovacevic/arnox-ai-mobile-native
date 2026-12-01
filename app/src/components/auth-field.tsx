// Polja za unos kao na prijavi: pilulasta, visina 56, okvir u boji ruba. Lozinka ima dugme oka za prikaz.
// Isti izgled se koristi u formama za račune (npr. kreiranje korisnika).
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

type Props = Omit<TextInputProps, 'style'>;

// Okvir je u boji teme dok je polje u fokusu.
export function AuthField(props: Props) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={colors.textSecondary}
      autoCorrect={false}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[styles.field, { borderColor: focused ? colors.accent : colors.border, color: colors.text }]}
    />
  );
}

// Lozinka sa dugmetom oka (prikaz i skrivanje), isto kao na prijavi.
export function PasswordField(props: Props) {
  const { colors } = useTheme();
  const [show, setShow] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <TextInput
        placeholderTextColor={colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={!show}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.field, styles.passwordField, { borderColor: focused ? colors.accent : colors.border, color: colors.text }]}
      />
      <Pressable onPress={() => setShow((v) => !v)} hitSlop={8} style={styles.eye} accessibilityLabel={show ? 'hide' : 'show'}>
        <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.icon} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  field: {
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 20,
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
});
