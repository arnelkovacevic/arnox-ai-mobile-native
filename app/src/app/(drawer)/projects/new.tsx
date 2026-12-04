// Novi ili uređen projekat: naziv i upute. X lijevo (odustani), plava kvačica desno (sačuvaj), kao na slici 38.
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSQLiteContext } from '@/db';
import { cleanProjectName, createProject, getProject, updateProject } from '@/db/projects';
import { SettingsHeader, useSettingsStyles } from '@/components/settings-ui';
import { useCallWithToast, useToast } from '@/components/overlays';
import { notifyConversationsChanged } from '@/chat/conversationsStore';
import { useOwner } from '@/projects/use-projects';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { Palette } from '@/constants/tokens';

export default function ProjectFormScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const local = useMemo(() => makeStyles(colors), [colors]);
  const toast = useToast();
  const callSafe = useCallWithToast();
  const { owner } = useOwner();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const parsedId = id ? Number(id) : NaN;
  const editId: number | null = Number.isFinite(parsedId) ? parsedId : null;

  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');

  // Pri uređivanju učitava se postojeći projekat.
  useEffect(() => {
    if (editId === null) return;
    let alive = true;
    getProject(db, editId)
      .then((p) => {
        if (!alive || !p) return;
        setName(p.name);
        setInstructions(p.instructions);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [db, editId]);

  const onSave = async () => {
    const clean = cleanProjectName(name);
    if (clean === '') {
      toast.show(t('projectNameRequired'));
      return;
    }
    if (owner === null) {
      toast.show(t('errorGeneric'));
      return;
    }
    const ok = await callSafe(async () => {
      if (editId !== null) await updateProject(db, editId, clean, instructions);
      else await createProject(db, owner, clean, instructions);
      return true;
    }, t('errorGeneric'));
    if (ok === true) {
      notifyConversationsChanged();
      router.back();
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.page, { paddingTop: top + 8 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SettingsHeader
        title={editId !== null ? t('projectEditTitle') : t('projectNewTitle')}
        leftIcon="close"
        onLeft={() => router.back()}
        right={
          <Pressable style={local.save} onPress={() => void onSave()} accessibilityLabel={t('save')}>
            <Ionicons name="checkmark" size={24} color={colors.accentText} />
          </Pressable>
        }
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={local.iconWrap}>
          <Ionicons name="folder-outline" size={44} color={colors.icon} />
        </View>

        <Text style={local.label}>{t('projectName')}</Text>
        <TextInput
          style={local.nameInput}
          value={name}
          onChangeText={setName}
          placeholder={t('projectNamePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          maxLength={200}
          returnKeyType="next"
        />

        <Text style={local.label}>{t('projectInstructions')}</Text>
        <TextInput
          style={local.instructionsInput}
          value={instructions}
          onChangeText={setInstructions}
          placeholder={t('projectInstructionsPlaceholder')}
          placeholderTextColor={colors.textSecondary}
          multiline
          textAlignVertical="top"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    save: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconWrap: {
      alignSelf: 'center',
      width: 104,
      height: 104,
      borderRadius: 30,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 18,
      marginBottom: 10,
    },
    label: {
      fontSize: 14,
      color: c.textSecondary,
      marginHorizontal: 24,
      marginTop: 18,
      marginBottom: 8,
    },
    nameInput: {
      height: 54,
      marginHorizontal: 16,
      borderRadius: 27,
      paddingHorizontal: 20,
      backgroundColor: c.surface,
      color: c.text,
      fontSize: 17,
    },
    instructionsInput: {
      minHeight: 170,
      marginHorizontal: 16,
      borderRadius: 22,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 16,
      backgroundColor: c.surface,
      color: c.text,
      fontSize: 17,
      lineHeight: 23,
    },
  });
}
