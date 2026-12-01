// Ekran "Korisnici" (samo administrator): lista, novi korisnik, uloga i onemogućavanje.
// Server je odlučujući (provjera admina, zaštite posljednjeg admina, pravila lozinke). Ovdje se samo prikazuje.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n, type TKey } from '@/i18n';
import { useDialog, useToast } from '@/components/overlays';
import { BottomSheet } from '@/components/bottom-sheet';
import { Row, Section, SettingsHeader, RoundHeaderButton, ToggleRow, useSettingsStyles } from '@/components/settings-ui';
import { AuthField, PasswordField } from '@/components/auth-field';
import { PairingCodeSheet } from '@/components/pairing-code-sheet';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { listUsers, createUser, updateUser, AdminApiError, type AdminUser, type Language } from '@/api/admin';
import { useProfile } from '@/profile/use-profile';
import { passwordRuleStatus, passwordsValid, PASSWORD_RULES, type PasswordRule } from '@/profile/password-rules';

const LANGS: Language[] = ['bs', 'it', 'en', 'de'];

// Izbor u jednom redu dugmadi (bez dodatnog prozora iznad modala).
function Choice<T extends string>({ options, value, onChange, disabled }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', paddingVertical: 8, opacity: disabled ? 0.5 : 1 }}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            disabled={disabled}
            onPress={() => onChange(o.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              paddingHorizontal: 14,
              height: 40,
              borderRadius: 20,
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: active ? colors.accent : colors.border,
              backgroundColor: active ? colors.accent : 'transparent',
            }}>
            <Text style={{ color: active ? colors.accentText : colors.text, fontSize: 15 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const LANG_KEY: Record<Language, TKey> = { bs: 'langBs', it: 'langIt', en: 'langEn', de: 'langDe' };
const RULE_KEY: Record<PasswordRule, TKey> = {
  length: 'usersRuleLength',
  lower: 'usersRuleLower',
  upper: 'usersRuleUpper',
  digit: 'usersRuleDigit',
  special: 'usersRuleSpecial',
  notRepeated: 'usersRuleNotRepeated',
};

// Ključ poruke za grešku admin API-ja (tačna poruka, ne "nema veze" za greške servera).
function adminErrorKey(err: unknown): TKey {
  const code = err instanceof AdminApiError ? err.code : 'server';
  switch (code) {
    case 'network':
    case 'timeout':
      return 'profileNetwork';
    case 'email_taken':
      return 'usersEmailTaken';
    case 'last_admin':
      return 'usersLastAdmin';
    case 'rate_limited':
      return 'usersRateLimited';
    case 'forbidden':
      return 'usersForbidden';
    case 'not_found':
      return 'usersNotFound';
    case 'unauthorized':
      return 'usersForbidden';
    case 'password':
      return 'usersPasswordRule';
    case 'invalid':
      return 'usersInvalid';
    default:
      return 'errorGeneric';
  }
}

export default function UsersScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { t } = useI18n();
  const { colors } = useTheme();
  const toast = useToast();
  const dialog = useDialog();
  const { profile } = useProfile();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  // Sheet s kodom za povezivanje (admin).
  const [pairOpen, setPairOpen] = useState(false);
  const [pairKey, setPairKey] = useState(0);
  const [creating, setCreating] = useState(false);

  // Nova forma korisnika. Lozinka se čuva samo dok je modal otvoren (resetuje se pri zatvaranju).
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [language, setLanguage] = useState<Language>('bs');
  const [busy, setBusy] = useState(false);

  const reloadUsers = useCallback(async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) {
      setLoading(false);
      return;
    }
    try {
      setUsers(await listUsers(url, token));
    } catch (err) {
      toast.show(t(adminErrorKey(err)), 'error');
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  // Učitavanje se pokreće nakon iscrtavanja (ne sinhrono u efektu).
  useEffect(() => {
    const id = setTimeout(() => void reloadUsers(), 0);
    return () => clearTimeout(id);
  }, [reloadUsers]);

  const rules = useMemo(() => passwordRuleStatus(password), [password]);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canCreate = emailOk && fullName.trim().length > 0 && passwordsValid(password, confirm) && !busy;

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPassword('');
    setConfirm('');
    setRole('user');
    setLanguage('bs');
  };

  const closeCreate = () => {
    setCreating(false);
    resetForm();
  };

  const submitCreate = async () => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token || !canCreate) return;
    setBusy(true);
    try {
      await createUser(url, token, { fullName: fullName.trim(), email: email.trim(), password, role, language });
      toast.show(t('usersCreated'));
      closeCreate();
      await reloadUsers();
    } catch (err) {
      // Lozinka se nikad ne prikazuje u poruci; prikazuje se samo pravilo koje nedostaje.
      if (err instanceof AdminApiError && err.code === 'password' && err.rule) {
        const key = RULE_KEY[ruleFromServer(err.rule)];
        toast.show(t('usersPasswordRule', { rule: t(key) }), 'error');
      } else {
        toast.show(t(adminErrorKey(err)), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (target: AdminUser, next: 'user' | 'admin') => {
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token || next === target.role) return;
    try {
      const updated = await updateUser(url, token, target.id, { role: next });
      setSelected(updated);
      toast.show(t('usersRoleDone'));
      await reloadUsers();
    } catch (err) {
      toast.show(t(adminErrorKey(err)), 'error');
    }
  };

  // Onemogućavanje traži potvrdu; omogućavanje ide bez nje, uz poruku.
  const setDisabled = async (target: AdminUser, disabled: boolean) => {
    if (disabled) {
      const ok = await dialog.confirm({
        title: t('usersDisableTitle'),
        message: t('usersDisableBody'),
        confirmText: t('usersDisable'),
        cancelText: t('cancel'),
        destructive: true,
      });
      if (!ok) return;
    }
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    try {
      const updated = await updateUser(url, token, target.id, { disabled });
      setSelected(updated);
      toast.show(t(disabled ? 'usersDisabledDone' : 'usersEnabledDone'));
      await reloadUsers();
    } catch (err) {
      toast.show(t(adminErrorKey(err)), 'error');
    }
  };

  if (profile && !profile.isAdmin) {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('usersTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
        <Text style={{ color: colors.textSecondary, padding: 20 }}>{t('usersNoAccess')}</Text>
      </View>
    );
  }

  const self = selected !== null && profile !== null && selected.id === profile.id;

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader
        title={t('usersTitle')}
        leftIcon="chevron-back"
        onLeft={() => router.back()}
        right={<RoundHeaderButton icon="add" label={t('usersAdd')} onPress={() => setCreating(true)} />}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={loading ? undefined : users.length === 0 ? t('usersEmptyList') : undefined}>
          {users.map((u, index) => (
            <Row
              key={u.id}
              label={u.full_name || u.email}
              subtitle={`${u.email} · ${u.role === 'admin' ? t('roleAdmin') : t('roleUser')}${u.disabled ? ` · ${t('usersDisabledBadge')}` : ''}`}
              onPress={() => setSelected(u)}
              chevron
              last={index === users.length - 1}
            />
          ))}
        </Section>

        {/* Kod za povezivanje: samo adresa servera (vidi components/pairing-code-sheet). */}
        <Section footer={t('pairDisclaimer')}>
          <Row label={t('pairAdminRow')} value={t('pairSheetTitle')} chevron onPress={() => { setPairKey((k) => k + 1); setPairOpen(true); }} last />
        </Section>
      </ScrollView>

      <PairingCodeSheet key={pairKey} visible={pairOpen} onClose={() => setPairOpen(false)} />

      {/* Detalji korisnika: uloga i prekidač za onemogućavanje. Za vlastiti račun sve je onemogućeno. */}
      {selected ? (
        <BottomSheet visible title={selected.full_name || selected.email} onClose={() => setSelected(null)}>
          <View>
            {self ? <Text style={{ color: colors.textSecondary, paddingVertical: 8 }}>{t('usersSelfHint')}</Text> : null}
            <Text style={{ color: colors.textSecondary, paddingTop: 8 }}>{t('usersFieldRole')}</Text>
            <Choice
              disabled={self}
              value={selected.role}
              options={[
                { key: 'user' as const, label: t('roleUser') },
                { key: 'admin' as const, label: t('roleAdmin') },
              ]}
              onChange={(r) => void changeRole(selected, r)}
            />
            <ToggleRow
              label={t('usersDisabledToggle')}
              value={selected.disabled}
              last
              onChange={(v) => {
                if (self && v) return;
                void setDisabled(selected, v);
              }}
            />
          </View>
        </BottomSheet>
      ) : null}

      {/* Novi korisnik: ime, e-mail, lozinka i potvrda, uloga i jezik. Pravila lozinke se prikazuju dok se kuca. */}
      {creating ? (
      <BottomSheet visible title={t('usersNewTitle')} onClose={closeCreate}>
        <ScrollView keyboardShouldPersistTaps="handled">
          {/* Polja kao na prijavi: pilula, visina 56, lozinka sa okom. */}
          <View style={{ gap: 12, paddingVertical: 8 }}>
            <AuthField placeholder={t('usersFieldName')} value={fullName} onChangeText={setFullName} />
            <AuthField
              placeholder={t('usersFieldEmail')}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              textContentType="emailAddress"
            />
            <PasswordField placeholder={t('usersFieldPassword')} value={password} onChangeText={setPassword} textContentType="newPassword" />
            <PasswordField placeholder={t('usersFieldConfirm')} value={confirm} onChangeText={setConfirm} textContentType="newPassword" />
          </View>
          <View style={{ paddingVertical: 8, gap: 4 }}>
            {PASSWORD_RULES.map((rule) => (
              <Text key={rule} style={{ color: rules[rule] ? '#22C55E' : colors.textSecondary, fontSize: 14 }}>
                {rules[rule] ? '✓ ' : '• '}
                {t(RULE_KEY[rule])}
              </Text>
            ))}
            {confirm.length > 0 && confirm !== password ? <Text style={{ color: colors.danger, fontSize: 14 }}>{t('usersPasswordsMismatch')}</Text> : null}
          </View>
          <Text style={{ color: colors.textSecondary, paddingTop: 8 }}>{t('usersFieldRole')}</Text>
          <Choice
            value={role}
            options={[
              { key: 'user' as const, label: t('roleUser') },
              { key: 'admin' as const, label: t('roleAdmin') },
            ]}
            onChange={setRole}
          />
          <Text style={{ color: colors.textSecondary, paddingTop: 8 }}>{t('generalLanguage')}</Text>
          <Choice value={language} options={LANGS.map((code) => ({ key: code, label: t(LANG_KEY[code]) }))} onChange={setLanguage} />
          <Pressable
            onPress={() => void submitCreate()}
            disabled={!canCreate}
            style={{ marginTop: 16, paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: canCreate ? colors.accent : colors.surfaceHigh }}>
            <Text style={{ color: canCreate ? colors.accentText : colors.textSecondary, fontSize: 17, fontWeight: '600' }}>{t('usersCreate')}</Text>
          </Pressable>
        </ScrollView>
      </BottomSheet>
      ) : null}
    </View>
  );
}

// Serverski kod pravila (auth.password_*) u ključ pravila u aplikaciji.
function ruleFromServer(code: string): PasswordRule {
  const map: Record<string, PasswordRule> = {
    'auth.password_too_short': 'length',
    'auth.password_needs_lower': 'lower',
    'auth.password_needs_upper': 'upper',
    'auth.password_needs_digit': 'digit',
    'auth.password_needs_special': 'special',
    'auth.password_repeated': 'notRepeated',
  };
  return map[code] ?? 'length';
}
