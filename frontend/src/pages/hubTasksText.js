// «Hub vazifalari» (/hub-tasks) — the page's words in the four platform
// languages, beside the page (the /brak pattern). The tasks synced with the
// food-safety Hub (docs/hub-sync.md). Statuses, priorities and repeat schedules
// are the contract's codes; the Hub's own Russian labels are the `ru` set.
import { useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import { useLang } from "../context/LangContext";
import { RED, AMBER } from "../utils/statusBands";
import { FOLD_COLOR } from "../utils/chartPalette";

// A submitted result travels as a «Результат: …» comment: a tag of its own in the thread.
export const threadKinds = (T) => ({ result: { label: T.result, color: "#22c55e", Icon: CheckCircle2 } });

// What the writer must know before changing a comment the Hub already holds: the
// Hub takes no edit or deletion of one (docs/hub-sync.md).
export const threadChangeNote = (T) => (c, action) =>
  (c.in_hub ? (action === "delete" ? T.commentDeleteNote : T.commentEditNote) : null);

export const fill = (s, vars) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  title: "Hub vazifalari",
  newTask: "Yangi vazifa", search: "Vazifa yoki raqam", active: "Faol", archive: "Arxiv",
  empty: "Vazifa yo'q", loadFailed: "Vazifalar yuklanmadi", retry: "Qayta urinish",
  cNumber: "Raqam", cTask: "Vazifa", cStatus: "Holat", cDepartment: "Bo'lim", cOwner: "Mas'ul",
  cDue: "Muddat", cPriority: "Muhimlik", cSync: "Hub", cUpdated: "Yangilangan",
  dueTitle: "Ochiq vazifalar muddati",
  dueB: { overdue: "Muddati o'tgan", week: "7 kun ichida", month: "30 kun ichida", later: "Keyinroq", none: "Muddatsiz" },
  dueWords: { today: "bugun", tomorrow: "ertaga", yesterday: "kecha", inDays: "{n} kundan keyin", daysAgo: "{n} kun oldin" },
  fStatus: "Holat", fOrigin: "Qayerda yaratilgan",
  status: { new: "Yangi", progress: "Jarayonda", review: "Tekshiruvda", revision: "Qayta ishlashda", done: "Bajarildi", rejected: "Rad etildi" },
  priority: { normal: "Oddiy", high: "Yuqori", critical: "Juda muhim" },
  recurrence: { none: "Takrorlanmaydi", daily: "Har kuni", weekly: "Har hafta", monthly: "Har oy" },
  sync: { synced: "Hubda", sending: "Yuborilmoqda", failed: "Yuborilmadi", gone_in_hub: "Hubda o'chirilgan", deleted_in_hub: "Hubda o'chirilgan" },
  origin: { hub: "Hub", partner: "IMS" },
  fTitle: "Nomi", fDescription: "Tavsif", fDepartment: "Bo'lim", fOwner: "Mas'ul", fCoowners: "Hamijrochilar",
  fReviewer: "Tasdiqlovchi", fDue: "Muddat", fPriority: "Muhimlik", fStandard: "Talab yoki standart",
  fRecurrence: "Takrorlanish", fHelp: "Yordam kerak", fCountry: "Davlat",
  country: { UZ: "UZ · O'zbekiston", KZ: "KZ · Qozog'iston" },
  pick: "Tanlang", none: "—", typeName: "«{q}» deb yozish",
  needHubPerson: "{name} mas'ul yoki hamijrochi bo'lmasa, vazifa Hubga yuborilmaydi",
  dirOff: "Hubning odamlar ro'yxati olinmadi — ismni Hubdagidek yozing",
  create: "Yaratish", save: "Saqlash", cancel: "Bekor qilish", edit: "Tahrirlash",
  saved: "Saqlandi", created: "Vazifa yaratildi", back: "Hub vazifalari",
  details: "Vazifa", changeStatus: "Holatni o'zgartirish", newStatus: "Yangi holat", note: "Izoh",
  result: "Natija", apply: "O'zgartirish", decision: "Qaror", by: "{by} · {at}",
  files: "Fayllar", upload: "Fayl yuklash", stageLabel: "Fayl turi",
  stage: { before: "Tuzatishdan oldin", after: "Tuzatishdan keyin", document: "Hujjat" },
  uploading: "Hubga yuborilmoqda", uploadFailed: "Hubga yuborilmadi", noFiles: "Fayl yo'q",
  removeFile: "Faylni o'chirish", removeFileQ: "Fayl o'chirilsinmi?",
  removeFileMsg: "Fayl Hubda ham o'chiriladi va qaytib kelmaydi.", reason: "Sabab",
  comments: "Muhokama", cComments: "Izohlar", noComments: "Hali izoh yo'q", history: "Tarix",
  commentEditNote: "Matn faqat IMSda o'zgaradi — Hubda avvalgisi qoladi.",
  commentDeleteNote: "Xabar faqat IMSdan o'chiriladi — Hubda qoladi. Uni qaytarib bo'lmaydi.",
  archiveIt: "Arxivlash", unarchiveIt: "Arxivdan chiqarish", deleteIt: "O'chirish",
  deleteQ: "Vazifa o'chirilsinmi?",
  deleteMsg: "Vazifa IMSdan o'chiriladi, Hubda esa arxivga o'tadi. Buni qaytarib bo'lmaydi.",
  deletedInHub: "Bu vazifa Hubda o'chirilgan: u arxivda saqlanadi va o'zgartirilmaydi.",
  goneInHub: "Hub bu vazifani o'chirgan: u endi o'zgartirilmaydi.",
  haccp: "HACCP", participants: "Ishtirokchilar", reviewers: "Qaror qiluvchilar", round: "Raund",
  hResult: "Natija", measures: "Tuzatuvchi choralar", urgent: "Shoshilinch", yes: "Ha",
  ev: {
    "task.created": "Yaratildi", "task.updated": "O'zgartirildi", "task.status_changed": "Holat o'zgardi",
    "comment.added": "Izoh qo'shildi", "comment.edited": "Izoh o'zgartirildi", "comment.deleted": "Izoh o'chirildi", "file.added": "Fayl qo'shildi", "file.upload": "Fayl yuklandi",
    "file.removed": "Fayl o'chirildi", "task.archived": "Arxivlandi", "task.unarchived": "Arxivdan chiqarildi",
    "task.deleted": "Hubda o'chirildi", "pull.created": "Tekshiruvda olindi", "pull.repaired": "Tekshiruvda tuzatildi",
  },
  evOrigin: { hub: "Hub", partner: "IMS", pull: "kechki tekshiruv" },
  err: {
    deleted_in_hub: "Vazifa Hubda o'chirilgan", file_type: "Bu turdagi fayl yuborilmaydi: rasm, PDF, matn, MP4, DOCX, XLSX yoki PPTX",
    too_large: "Fayl 20 MB dan katta", admin_only: "Buni faqat sahifa adminlari qila oladi",
    required: "Bo'lim, mas'ul va tasdiqlovchi tanlanishi shart", due_required: "Takrorlanadigan vazifaga muddat kerak",
    not_shared: "Hubga faqat Маматов Максуджон mas'ul yoki hamijrochi bo'lgan vazifa yuboriladi",
    not_found: "Topilmadi", hub_unreachable: "Hub javob bermadi — keyinroq urinib ko'ring", failed: "Bajarilmadi",
  },
};

const uz_cyrl = {
  title: "Hub вазифалари",
  newTask: "Янги вазифа", search: "Вазифа ёки рақам", active: "Фаол", archive: "Архив",
  empty: "Вазифа йўқ", loadFailed: "Вазифалар юкланмади", retry: "Қайта уриниш",
  cNumber: "Рақам", cTask: "Вазифа", cStatus: "Ҳолат", cDepartment: "Бўлим", cOwner: "Масъул",
  cDue: "Муддат", cPriority: "Муҳимлик", cSync: "Hub", cUpdated: "Янгиланган",
  dueTitle: "Очиқ вазифалар муддати",
  dueB: { overdue: "Муддати ўтган", week: "7 кун ичида", month: "30 кун ичида", later: "Кейинроқ", none: "Муддатсиз" },
  dueWords: { today: "бугун", tomorrow: "эртага", yesterday: "кеча", inDays: "{n} кундан кейин", daysAgo: "{n} кун олдин" },
  fStatus: "Ҳолат", fOrigin: "Қаерда яратилган",
  status: { new: "Янги", progress: "Жараёнда", review: "Текширувда", revision: "Қайта ишлашда", done: "Бажарилди", rejected: "Рад этилди" },
  priority: { normal: "Оддий", high: "Юқори", critical: "Жуда муҳим" },
  recurrence: { none: "Такрорланмайди", daily: "Ҳар куни", weekly: "Ҳар ҳафта", monthly: "Ҳар ой" },
  sync: { synced: "Hubда", sending: "Юборилмоқда", failed: "Юборилмади", gone_in_hub: "Hubда ўчирилган", deleted_in_hub: "Hubда ўчирилган" },
  origin: { hub: "Hub", partner: "IMS" },
  fTitle: "Номи", fDescription: "Тавсиф", fDepartment: "Бўлим", fOwner: "Масъул", fCoowners: "Ҳамижрочилар",
  fReviewer: "Тасдиқловчи", fDue: "Муддат", fPriority: "Муҳимлик", fStandard: "Талаб ёки стандарт",
  fRecurrence: "Такрорланиш", fHelp: "Ёрдам керак", fCountry: "Давлат",
  country: { UZ: "УЗ · Ўзбекистон", KZ: "КЗ · Қозоғистон" },
  pick: "Танланг", none: "—", typeName: "«{q}» деб ёзиш",
  needHubPerson: "{name} масъул ёки ҳамижрочи бўлмаса, вазифа Hubга юборилмайди",
  dirOff: "Hubнинг одамлар рўйхати олинмади — исмни Hubдагидек ёзинг",
  create: "Яратиш", save: "Сақлаш", cancel: "Бекор қилиш", edit: "Таҳрирлаш",
  saved: "Сақланди", created: "Вазифа яратилди", back: "Hub вазифалари",
  details: "Вазифа", changeStatus: "Ҳолатни ўзгартириш", newStatus: "Янги ҳолат", note: "Изоҳ",
  result: "Натижа", apply: "Ўзгартириш", decision: "Қарор", by: "{by} · {at}",
  files: "Файллар", upload: "Файл юклаш", stageLabel: "Файл тури",
  stage: { before: "Тузатишдан олдин", after: "Тузатишдан кейин", document: "Ҳужжат" },
  uploading: "Hubга юборилмоқда", uploadFailed: "Hubга юборилмади", noFiles: "Файл йўқ",
  removeFile: "Файлни ўчириш", removeFileQ: "Файл ўчирилсинми?",
  removeFileMsg: "Файл Hubда ҳам ўчирилади ва қайтиб келмайди.", reason: "Сабаб",
  comments: "Муҳокама", cComments: "Изоҳлар", noComments: "Ҳали изоҳ йўқ", history: "Тарих",
  commentEditNote: "Матн фақат IMSда ўзгаради — Hubда аввалгиси қолади.",
  commentDeleteNote: "Хабар фақат IMSдан ўчирилади — Hubда қолади. Уни қайтариб бўлмайди.",
  archiveIt: "Архивлаш", unarchiveIt: "Архивдан чиқариш", deleteIt: "Ўчириш",
  deleteQ: "Вазифа ўчирилсинми?",
  deleteMsg: "Вазифа IMSдан ўчирилади, Hubда эса архивга ўтади. Буни қайтариб бўлмайди.",
  deletedInHub: "Бу вазифа Hubда ўчирилган: у архивда сақланади ва ўзгартирилмайди.",
  goneInHub: "Hub бу вазифани ўчирган: у энди ўзгартирилмайди.",
  haccp: "HACCP", participants: "Иштирокчилар", reviewers: "Қарор қилувчилар", round: "Раунд",
  hResult: "Натижа", measures: "Тузатувчи чоралар", urgent: "Шошилинч", yes: "Ҳа",
  ev: {
    "task.created": "Яратилди", "task.updated": "Ўзгартирилди", "task.status_changed": "Ҳолат ўзгарди",
    "comment.added": "Изоҳ қўшилди", "comment.edited": "Изоҳ ўзгартирилди", "comment.deleted": "Изоҳ ўчирилди", "file.added": "Файл қўшилди", "file.upload": "Файл юкланди",
    "file.removed": "Файл ўчирилди", "task.archived": "Архивланди", "task.unarchived": "Архивдан чиқарилди",
    "task.deleted": "Hubда ўчирилди", "pull.created": "Текширувда олинди", "pull.repaired": "Текширувда тузатилди",
  },
  evOrigin: { hub: "Hub", partner: "IMS", pull: "кечки текширув" },
  err: {
    deleted_in_hub: "Вазифа Hubда ўчирилган", file_type: "Бу турдаги файл юборилмайди: расм, PDF, матн, MP4, DOCX, XLSX ёки PPTX",
    too_large: "Файл 20 МБ дан катта", admin_only: "Буни фақат саҳифа админлари қила олади",
    required: "Бўлим, масъул ва тасдиқловчи танланиши шарт", due_required: "Такрорланадиган вазифага муддат керак",
    not_shared: "Hubга фақат Маматов Максуджон масъул ёки ҳамижрочи бўлган вазифа юборилади",
    not_found: "Топилмади", hub_unreachable: "Hub жавоб бермади — кейинроқ уриниб кўринг", failed: "Бажарилмади",
  },
};

const ru = {
  title: "Задачи Hub",
  newTask: "Новая задача", search: "Задача или номер", active: "Активные", archive: "Архив",
  empty: "Задач нет", loadFailed: "Задачи не загрузились", retry: "Повторить",
  cNumber: "Номер", cTask: "Задача", cStatus: "Статус", cDepartment: "Отдел", cOwner: "Ответственный",
  cDue: "Срок", cPriority: "Приоритет", cSync: "Hub", cUpdated: "Обновлено",
  dueTitle: "Сроки открытых задач",
  dueB: { overdue: "Просрочено", week: "В течение 7 дней", month: "В течение 30 дней", later: "Позже", none: "Без срока" },
  dueWords: { today: "сегодня", tomorrow: "завтра", yesterday: "вчера", inDays: "через {n} дн.", daysAgo: "{n} дн. назад" },
  fStatus: "Статус", fOrigin: "Где создана",
  status: { new: "Новая", progress: "В работе", review: "На проверке", revision: "Доработка", done: "Выполнено", rejected: "Отклонено" },
  priority: { normal: "Обычный", high: "Высокий", critical: "Критический" },
  recurrence: { none: "Не повторяется", daily: "Ежедневно", weekly: "Еженедельно", monthly: "Ежемесячно" },
  sync: { synced: "В Hub", sending: "Отправляется", failed: "Не отправлено", gone_in_hub: "Удалена в Hub", deleted_in_hub: "Удалена в Hub" },
  origin: { hub: "Hub", partner: "IMS" },
  fTitle: "Название", fDescription: "Описание", fDepartment: "Отдел", fOwner: "Ответственный", fCoowners: "Соисполнители",
  fReviewer: "Проверяющий", fDue: "Срок", fPriority: "Приоритет", fStandard: "Требование или стандарт",
  fRecurrence: "Повтор", fHelp: "Нужна помощь", fCountry: "Страна",
  country: { UZ: "УЗ · Узбекистан", KZ: "КЗ · Казахстан" },
  pick: "Выберите", none: "—", typeName: "Записать «{q}»",
  needHubPerson: "Без {name} среди ответственных или соисполнителей задача не уйдёт в Hub",
  dirOff: "Список людей Hub не получен — пишите имя так, как в Hub",
  create: "Создать", save: "Сохранить", cancel: "Отмена", edit: "Изменить",
  saved: "Сохранено", created: "Задача создана", back: "Задачи Hub",
  details: "Задача", changeStatus: "Сменить статус", newStatus: "Новый статус", note: "Комментарий",
  result: "Результат", apply: "Сменить", decision: "Решение", by: "{by} · {at}",
  files: "Файлы", upload: "Загрузить файл", stageLabel: "Тип файла",
  stage: { before: "До исправления", after: "После исправления", document: "Документ" },
  uploading: "Отправляется в Hub", uploadFailed: "Не отправлен в Hub", noFiles: "Файлов нет",
  removeFile: "Удалить файл", removeFileQ: "Удалить файл?",
  removeFileMsg: "Файл удалится и в Hub и не вернётся.", reason: "Причина",
  comments: "Обсуждение", cComments: "Комментарии", noComments: "Комментариев пока нет", history: "История",
  commentEditNote: "Текст изменится только в IMS — в Hub останется прежний.",
  commentDeleteNote: "Сообщение удалится только из IMS — в Hub оно останется. Восстановить его будет нельзя.",
  archiveIt: "В архив", unarchiveIt: "Из архива", deleteIt: "Удалить",
  deleteQ: "Удалить задачу?",
  deleteMsg: "Задача удалится из IMS, а в Hub перейдёт в архив. Это нельзя отменить.",
  deletedInHub: "Задача удалена в Hub: она хранится в архиве и не меняется.",
  goneInHub: "Hub удалил эту задачу: её больше нельзя изменить.",
  haccp: "HACCP", participants: "Участники", reviewers: "Принимают решение", round: "Раунд",
  hResult: "Результат", measures: "Корректирующие меры", urgent: "Срочно", yes: "Да",
  ev: {
    "task.created": "Создана", "task.updated": "Изменена", "task.status_changed": "Статус изменён",
    "comment.added": "Комментарий", "comment.edited": "Комментарий изменён", "comment.deleted": "Комментарий удалён", "file.added": "Файл добавлен", "file.upload": "Файл загружен",
    "file.removed": "Файл удалён", "task.archived": "В архиве", "task.unarchived": "Из архива",
    "task.deleted": "Удалена в Hub", "pull.created": "Получена при сверке", "pull.repaired": "Исправлена при сверке",
  },
  evOrigin: { hub: "Hub", partner: "IMS", pull: "ночная сверка" },
  err: {
    deleted_in_hub: "Задача удалена в Hub", file_type: "Такой файл не отправить: фото, PDF, текст, MP4, DOCX, XLSX или PPTX",
    too_large: "Файл больше 20 МБ", admin_only: "Это могут только администраторы страницы",
    required: "Нужно выбрать отдел, ответственного и проверяющего", due_required: "У повторяющейся задачи должен быть срок",
    not_shared: "В Hub уходят только задачи, где Маматов Максуджон — ответственный или соисполнитель",
    not_found: "Не найдено", hub_unreachable: "Hub не ответил — попробуйте позже", failed: "Не выполнено",
  },
};

const en = {
  title: "Hub tasks",
  newTask: "New task", search: "Task or number", active: "Active", archive: "Archive",
  empty: "No tasks", loadFailed: "The tasks did not load", retry: "Try again",
  cNumber: "Number", cTask: "Task", cStatus: "Status", cDepartment: "Department", cOwner: "Owner",
  cDue: "Due", cPriority: "Priority", cSync: "Hub", cUpdated: "Updated",
  dueTitle: "Open tasks by due date",
  dueB: { overdue: "Overdue", week: "Within 7 days", month: "Within 30 days", later: "Later", none: "No due date" },
  dueWords: { today: "today", tomorrow: "tomorrow", yesterday: "yesterday", inDays: "in {n} days", daysAgo: "{n} days ago" },
  fStatus: "Status", fOrigin: "Created in",
  status: { new: "New", progress: "In progress", review: "In review", revision: "Revision", done: "Done", rejected: "Rejected" },
  priority: { normal: "Normal", high: "High", critical: "Critical" },
  recurrence: { none: "Does not repeat", daily: "Daily", weekly: "Weekly", monthly: "Monthly" },
  sync: { synced: "In the Hub", sending: "Sending", failed: "Not sent", gone_in_hub: "Deleted in the Hub", deleted_in_hub: "Deleted in the Hub" },
  origin: { hub: "Hub", partner: "IMS" },
  fTitle: "Title", fDescription: "Description", fDepartment: "Department", fOwner: "Owner", fCoowners: "Co-owners",
  fReviewer: "Reviewer", fDue: "Due", fPriority: "Priority", fStandard: "Requirement or standard",
  fRecurrence: "Repeats", fHelp: "Help needed", fCountry: "Country",
  country: { UZ: "UZ · Uzbekistan", KZ: "KZ · Kazakhstan" },
  pick: "Choose", none: "—", typeName: "Write «{q}»",
  needHubPerson: "Unless {name} is the owner or a co-owner, the task does not go to the Hub",
  dirOff: "The Hub's list of people did not load — write the name as the Hub spells it",
  create: "Create", save: "Save", cancel: "Cancel", edit: "Edit",
  saved: "Saved", created: "Task created", back: "Hub tasks",
  details: "Task", changeStatus: "Change status", newStatus: "New status", note: "Note",
  result: "Result", apply: "Change", decision: "Decision", by: "{by} · {at}",
  files: "Files", upload: "Upload a file", stageLabel: "File type",
  stage: { before: "Before the fix", after: "After the fix", document: "Document" },
  uploading: "Sending to the Hub", uploadFailed: "Not sent to the Hub", noFiles: "No files",
  removeFile: "Remove the file", removeFileQ: "Remove the file?",
  removeFileMsg: "The file is removed in the Hub too and does not come back.", reason: "Reason",
  comments: "Discussion", cComments: "Comments", noComments: "No comments yet", history: "History",
  commentEditNote: "The text changes in the IMS only — the Hub keeps the old one.",
  commentDeleteNote: "It is removed from the IMS only — the Hub keeps it. This cannot be undone.",
  archiveIt: "Archive", unarchiveIt: "Unarchive", deleteIt: "Delete",
  deleteQ: "Delete the task?",
  deleteMsg: "The task is erased from the IMS and archived in the Hub. This cannot be undone.",
  deletedInHub: "This task was deleted in the Hub: it is kept in the archive and cannot change.",
  goneInHub: "The Hub deleted this task: it can no longer change.",
  haccp: "HACCP", participants: "Participants", reviewers: "Reviewers", round: "Round",
  hResult: "Result", measures: "Corrective measures", urgent: "Urgent", yes: "Yes",
  ev: {
    "task.created": "Created", "task.updated": "Edited", "task.status_changed": "Status changed",
    "comment.added": "Comment", "comment.edited": "Comment edited", "comment.deleted": "Comment deleted", "file.added": "File added", "file.upload": "File uploaded",
    "file.removed": "File removed", "task.archived": "Archived", "task.unarchived": "Unarchived",
    "task.deleted": "Deleted in the Hub", "pull.created": "Received by the nightly check", "pull.repaired": "Repaired by the nightly check",
  },
  evOrigin: { hub: "Hub", partner: "IMS", pull: "nightly check" },
  err: {
    deleted_in_hub: "The task was deleted in the Hub", file_type: "This file cannot be sent: a photo, PDF, text, MP4, DOCX, XLSX or PPTX",
    too_large: "The file is over 20 MB", admin_only: "Only the page's administrators can do this",
    required: "Pick the department, the owner and the reviewer", due_required: "A repeating task needs a due date",
    not_shared: "Only a task Маматов Максуджон owns or co-owns goes to the Hub",
    not_found: "Not found", hub_unreachable: "The Hub did not answer — try again later", failed: "Not done",
  },
};

const TXT = { uz, uz_cyrl, ru, en };

export function useHubTasksText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}

export const STATUS_COLOR = {
  new: "#94a3b8", progress: "#3b82f6", review: "#eab308", revision: "#f97316", done: "#22c55e", rejected: "#ef4444",
};
export const PRIORITY_COLOR = { normal: "#94a3b8", high: "#f97316", critical: "#ef4444" };

// The due horizon an OPEN task sits on (a closed one has none) — the list's
// strip, its due filter and the cell's tint all read it from here.
export const DUE_BUCKETS = ["overdue", "week", "month", "later", "none"];
export const DUE_COLOR = { overdue: RED, week: AMBER, month: "#6366f1", later: "#14b8a6", none: FOLD_COLOR };
export const DUE_INK = { overdue: "var(--status-bad)", week: "var(--status-warn)" };
const CLOSED = new Set(["done", "rejected"]);
// Tashkent is UTC+5 all year (no summer time): today without any locale data.
export const tashkentToday = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
const daysUntil = (iso, today) => Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(today)) / 86_400_000);
export function dueBucket(t, today) {
  if (CLOSED.has(t.status)) return null;
  if (!t.due) return "none";
  const d = daysUntil(t.due, today);
  return d < 0 ? "overdue" : d <= 7 ? "week" : d <= 30 ? "month" : "later";
}

export const inputCls = "w-full rounded-xl px-3 py-2 text-sm max-sm:text-base outline-none";
export const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

// The month in a spelled date — the comment thread's spellings (CommentsModal).
const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  uz_cyrl: ["январ", "феврал", "март", "апрел", "май", "июн", "июл", "август", "сентябр", "октябр", "ноябр", "декабр"],
};

const LOCALE = { uz: "uz-Latn", uz_cyrl: "uz-Cyrl", ru: "ru-RU", en: "en-GB" };

export function useFmt() {
  const { lang } = useLang();
  return useMemo(() => {
    const loc = LOCALE[lang] || "ru-RU";
    const at = new Intl.DateTimeFormat(loc, {
      day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent",
    });
    const w = (TXT[lang] || TXT.uz).dueWords;
    const months = MONTHS[lang] || MONTHS.uz;
    return {
      at: (s) => (s ? at.format(new Date(s)) : "—"),
      due: (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : "—"),
      // The list's due date: an open task's past days and next week counted
      // in days («3 days ago», «tomorrow»), the rest a date, its year only
      // when it is more than half a year off. Our own words, never Intl's:
      // a browser without Uzbek data printed «+5 d» and «M12 18».
      dueSay: (s, open, today) => {
        if (!s) return "—";
        const d = daysUntil(s, today);
        if (open && d <= 7) {
          if (d === 0) return w.today;
          if (d === 1) return w.tomorrow;
          if (d === -1) return w.yesterday;
          return fill(d > 0 ? w.inDays : w.daysAgo, { n: Math.abs(d) });
        }
        const [y, m, day] = s.slice(0, 10).split("-").map(Number);
        const dm = lang === "en" || lang === "ru" ? `${day} ${months[m - 1]}` : `${day}-${months[m - 1]}`;
        return Math.abs(d) <= 180 ? dm : lang === "en" || lang === "ru" ? `${dm} ${y}` : `${dm}, ${y}`;
      },
    };
  }, [lang]);
}

// The server's refusal in the reader's words; anything unnamed reads as «not done».
export const errText = (T, e) => T.err[e?.response?.data?.detail] || T.err.failed;
