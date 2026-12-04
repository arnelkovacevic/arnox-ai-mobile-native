// Akcije nad razgovorom iz izbornika (preimenuj, prikvači, obriši): lokalno odmah, pa sinhronizacija.
// Koriste ih bočni meni i ekran projekta, pa su ovdje, a ne u komponenti.
import { usePathname, useRouter } from 'expo-router';
import { useSQLiteContext } from '@/db';
import { deleteConversation, getConversationUuid, renameConversation, setPinned, type ListedConversation } from '@/db/conversations';
import { useI18n } from '@/i18n';
import { useCallWithToast, useDialog, useToast } from '@/components/overlays';
import { syncConversationDelete, syncConversationUpdate } from '@/chat/sync';
import { notifyConversationsChanged } from '@/chat/conversationsStore';
import { imagesOfConversation, purgeImagesNow } from '@/attachments/image-cleanup';

export function useChatActions() {
  const db = useSQLiteContext();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const dialog = useDialog();
  const callSafe = useCallWithToast();
  const { t } = useI18n();
  const reload = () => notifyConversationsChanged();

  const onRename = async (item: ListedConversation) => {
    const name = await dialog.prompt({
      title: t('renameTitle'),
      message: t('renamePrompt'),
      initialValue: item.title,
      confirmText: t('save'),
      cancelText: t('cancel'),
    });
    if (!name) return;
    // callSafe vraća rezultat funkcije; funkcija mora vratiti true da bi uspjeh bio vidljiv (inače se uspjeh ne javlja).
    const ok = await callSafe(async () => {
      await renameConversation(db, item.id, name);
      return true;
    }, t('errorGeneric'));
    if (ok === true) {
      // Lista se osvježava odmah, pa tek onda ide sinhronizacija (ne čeka mrežu).
      reload();
      await syncConversationUpdate(db, item.id, { title: name }, () => toast.show(t('syncLater'))).catch(() => undefined);
    }
  };

  const onTogglePin = async (item: ListedConversation) => {
    const ok = await callSafe(async () => {
      await setPinned(db, item.id, !item.pinned);
      return true;
    }, t('errorGeneric'));
    if (ok === true) {
      reload();
      await syncConversationUpdate(db, item.id, { pinned: !item.pinned }, () => toast.show(t('syncLater'))).catch(() => undefined);
    }
  };

  const onDelete = async (item: ListedConversation) => {
    const confirmed = await dialog.confirm({
      title: t('deleteTitle'),
      message: t('deleteMessage'),
      confirmText: t('delete'),
      cancelText: t('cancel'),
      destructive: true,
    });
    if (!confirmed) return;
    // UUID se uzima prije lokalnog brisanja, da se isti razgovor obriše i na serveru.
    const uuid = await getConversationUuid(db, item.id).catch(() => null);
    const ok = await callSafe(async () => {
      await purgeImagesNow(db, await imagesOfConversation(db, item.id));
      await deleteConversation(db, item.id);
      return true;
    }, t('errorGeneric'));
    if (ok !== true) return;
    // Lokalno brisanje je gotovo: lista se odmah osvježava, a ako je obrisani chat otvoren, ulazi se u novi.
    reload();
    toast.show(t('chatDeleted'));
    if (pathname === `/chat/${item.id}`) router.replace('/new');
    await syncConversationDelete(db, uuid, () => toast.show(t('syncLater'))).catch(() => undefined);
  };

  return { onRename, onTogglePin, onDelete, reload };
}
