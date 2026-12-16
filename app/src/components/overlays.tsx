// Naši overlay-i: Toast, dijalog za potvrdu i unos, i action sheet. Boje dolaze iz teme.
// Zamjenjuju Alert.alert / Alert.prompt i zeego menije.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import { getFlag } from '@/storage/settings';

// ---------- Toast ----------
type ToastKind = 'info' | 'error';
interface ToastApi {
  show: (message: string, kind?: ToastKind) => void;
}
const ToastContext = createContext<ToastApi | null>(null);

function ToastView({ message, kind, styles }: { message: string; kind: ToastKind; styles: Styles }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [opacity]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, kind === 'error' && styles.toastError, { opacity }]}>
      <Text style={[styles.toastText, kind === 'error' && styles.toastTextError]}>{message}</Text>
    </Animated.View>
  );
}

// ---------- Dialog (potvrda i unos) ----------
interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText: string;
  cancelText: string;
  destructive?: boolean;
  // Opciono: element iznad naslova (npr. ikona) i vlastiti sadržaj ispod poruke.
  header?: ReactNode;
  content?: ReactNode;
}
interface PromptOptions {
  title: string;
  message?: string;
  initialValue?: string;
  placeholder?: string;
  confirmText: string;
  cancelText: string;
}
interface DialogApi {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}
type DialogState =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (v: string | null) => void };

const DialogContext = createContext<DialogApi | null>(null);

// ---------- Action sheet ----------
export interface ActionOption {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}
interface ActionSheetApi {
  show: (options: { title?: string; cancelText: string; items: ActionOption[] }) => void;
}
const ActionSheetContext = createContext<ActionSheetApi | null>(null);

interface ActionSheetState {
  title?: string;
  cancelText: string;
  items: ActionOption[];
}

type Styles = ReturnType<typeof makeStyles>;

export function AppOverlays({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [sheet, setSheet] = useState<ActionSheetState | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toastApi = useMemo<ToastApi>(
    () => ({
      show: (message, kind = 'info') => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        const id = Date.now();
        setToast({ message, kind, id });
        // Opcija "Zadrži obavještenja": duže na ekranu.
        const duration = getFlag('toastSticky', false) ? 6000 : 2600;
        toastTimer.current = setTimeout(() => setToast(null), duration);
      },
    }),
    []
  );

  const dialogApi = useMemo<DialogApi>(
    () => ({
      confirm: (options) =>
        new Promise<boolean>((resolve) => setDialog({ kind: 'confirm', options, resolve })),
      prompt: (options) =>
        new Promise<string | null>((resolve) => {
          setPromptValue(options.initialValue ?? '');
          setDialog({ kind: 'prompt', options, resolve });
        }),
    }),
    []
  );

  const sheetApi = useMemo<ActionSheetApi>(() => ({ show: (options) => setSheet(options) }), []);

  const closeDialog = (result: boolean | string | null) => {
    if (!dialog) return;
    if (dialog.kind === 'confirm') dialog.resolve(result === true);
    else dialog.resolve(typeof result === 'string' ? result : null);
    setDialog(null);
  };

  return (
    <ToastContext.Provider value={toastApi}>
      <DialogContext.Provider value={dialogApi}>
        <ActionSheetContext.Provider value={sheetApi}>
          {children}

          {toast && (
            <View pointerEvents="none" style={styles.toastHost}>
              <ToastView key={toast.id} message={toast.message} kind={toast.kind} styles={styles} />
            </View>
          )}

          <Modal
            visible={dialog !== null}
            transparent
            animationType="fade"
            onRequestClose={() => closeDialog(dialog?.kind === 'prompt' ? null : false)}>
            <Pressable
              style={styles.backdrop}
              onPress={() => closeDialog(dialog?.kind === 'prompt' ? null : false)}>
              <BlurView intensity={35} tint={colors.bg === '#000000' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
              <Pressable style={styles.dialog} onPress={() => {}}>
                {dialog && (
                  <>
                    {dialog.kind === 'confirm' ? dialog.options.header : null}
                    <Text style={styles.dialogTitle}>{dialog.options.title}</Text>
                    {dialog.options.message ? (
                      <Text style={styles.dialogMessage}>{dialog.options.message}</Text>
                    ) : null}
                    {dialog.kind === 'confirm' ? dialog.options.content : null}
                    {dialog.kind === 'prompt' && (
                      <TextInput
                        autoFocus
                        value={promptValue}
                        onChangeText={setPromptValue}
                        placeholder={dialog.options.placeholder}
                        placeholderTextColor={colors.textSecondary}
                        style={styles.dialogInput}
                        onSubmitEditing={() => closeDialog(promptValue.trim() || null)}
                      />
                    )}
                    <View style={styles.dialogButtons}>
                      <Pressable
                        style={[styles.dialogBtn, styles.dialogBtnGhost]}
                        onPress={() => closeDialog(dialog.kind === 'prompt' ? null : false)}>
                        <Text style={styles.dialogBtnGhostText}>{dialog.options.cancelText}</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.dialogBtn,
                          dialog.kind === 'confirm' && dialog.options.destructive
                            ? styles.dialogBtnDanger
                            : styles.dialogBtnPrimary,
                        ]}
                        onPress={() =>
                          closeDialog(dialog.kind === 'prompt' ? promptValue.trim() || null : true)
                        }>
                        <Text style={styles.dialogBtnPrimaryText}>{dialog.options.confirmText}</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </Pressable>
            </Pressable>
          </Modal>

          <Modal
            visible={sheet !== null}
            transparent
            animationType="slide"
            onRequestClose={() => setSheet(null)}>
            <Pressable style={styles.sheetBackdrop} onPress={() => setSheet(null)}>
              <Pressable style={styles.sheet} onPress={() => {}}>
                {sheet?.title ? <Text style={styles.sheetTitle}>{sheet.title}</Text> : null}
                {sheet?.items.map((item) => (
                  <Pressable
                    key={item.label}
                    style={styles.sheetItem}
                    onPress={() => {
                      setSheet(null);
                      item.onPress();
                    }}>
                    <Text style={[styles.sheetItemText, item.destructive && styles.danger]}>{item.label}</Text>
                  </Pressable>
                ))}
                <Pressable style={[styles.sheetItem, styles.sheetCancel]} onPress={() => setSheet(null)}>
                  <Text style={styles.sheetCancelText}>{sheet?.cancelText}</Text>
                </Pressable>
              </Pressable>
            </Pressable>
          </Modal>
        </ActionSheetContext.Provider>
      </DialogContext.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast mora biti unutar AppOverlays');
  return ctx;
}

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog mora biti unutar AppOverlays');
  return ctx;
}

export function useActionSheet(): ActionSheetApi {
  const ctx = useContext(ActionSheetContext);
  if (!ctx) throw new Error('useActionSheet mora biti unutar AppOverlays');
  return ctx;
}

// Poziv koji može pasti prikazuje toast umjesto da ruši ekran.
export function useCallWithToast() {
  const toast = useToast();
  return useCallback(
    async <T,>(fn: () => Promise<T>, errorMessage: string): Promise<T | undefined> => {
      try {
        return await fn();
      } catch {
        toast.show(errorMessage, 'error');
        return undefined;
      }
    },
    [toast]
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    // Poruke su uvijek iznad prozora i ekrana (inače se sakriju ispod donjeg prozora, a ekran ostaje blokiran).
    toastHost: {
      position: 'absolute',
      top: 60,
      left: 0,
      right: 0,
      alignItems: 'center',
      zIndex: 1000,
      elevation: 1000,
    },
    toast: {
      backgroundColor: c.surfaceHigh,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: Radius.pill,
      maxWidth: '90%',
    },
    toastError: {
      backgroundColor: c.danger,
    },
    toastText: {
      color: c.text,
      fontSize: Type.body,
    },
    toastTextError: {
      color: '#FFFFFF',
    },
    backdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      padding: 24,
    },
    dialog: {
      backgroundColor: c.surface,
      borderRadius: 26,
      padding: 24,
      gap: 10,
    },
    dialogTitle: {
      fontSize: 18,
      fontWeight: '600',
      color: c.text,
      textAlign: 'center',
    },
    dialogMessage: {
      fontSize: Type.body,
      color: c.textSecondary,
      textAlign: 'center',
      lineHeight: 21,
      marginBottom: 6,
    },
    dialogInput: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: Type.body,
      marginTop: 6,
      backgroundColor: c.surfaceHigh,
      color: c.text,
    },
    dialogButtons: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 10,
    },
    dialogBtn: {
      flex: 1,
      height: 48,
      borderRadius: Radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogBtnGhost: {
      backgroundColor: c.surfaceHigh,
    },
    dialogBtnGhostText: {
      color: c.text,
      fontSize: Type.body,
      fontWeight: '500',
    },
    dialogBtnPrimary: {
      backgroundColor: c.accent,
    },
    dialogBtnDanger: {
      backgroundColor: c.danger,
    },
    dialogBtnPrimaryText: {
      color: c.accentText,
      fontSize: Type.body,
      fontWeight: '600',
    },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      padding: 14,
      paddingBottom: 32,
      gap: 8,
    },
    sheetTitle: {
      textAlign: 'center',
      color: c.textSecondary,
      fontSize: 14,
      marginBottom: 4,
    },
    sheetItem: {
      paddingVertical: 14,
      borderRadius: 14,
      backgroundColor: c.surfaceHigh,
    },
    sheetItemText: {
      fontSize: 17,
      color: c.text,
      textAlign: 'center',
    },
    sheetCancel: {
      marginTop: 6,
    },
    sheetCancelText: {
      fontSize: 17,
      fontWeight: '600',
      textAlign: 'center',
      color: c.accent,
    },
    danger: {
      color: c.danger,
    },
  });
}
