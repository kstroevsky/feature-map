/** The map's own dictionary is part of each built map, so what only the server adds is said here. */
const RU: Record<string, string> = {
  Comments: "Комментарии",
  "Comments, open: {n}": "Комментарии, открытых: {n}",
  "Close comments": "Закрыть комментарии",
  "Comment on “{title}”": "Комментарий к «{title}»",
  Comment: "Отправить",
  "No comments here yet.": "Здесь пока нет комментариев.",
  "Elsewhere on the map": "В других местах карты",
  "Resolved: {n}": "Решённые: {n}",
  Reply: "Ответить",
  "Reply to {name}": "Ответ: {name}",
  "Send reply": "Отправить ответ",
  Resolve: "Решено",
  Reopen: "Открыть снова",
  Delete: "Удалить",
  "Delete for good": "Удалить навсегда",
  Cancel: "Отмена",
  Someone: "Кто-то",
  "This was not saved. Try again.": "Не сохранилось. Попробуйте ещё раз.",
  "{name}: account": "{name}: аккаунт",
  Owner: "Владелец",
  Editor: "Редактор",
  Viewer: "Читатель",
  People: "Люди",
  "Download decisions": "Скачать решения",
  "Sign out": "Выйти",
  "You are signed out, so nothing you change is saved.":
    "Вы вышли, поэтому изменения не сохраняются.",
  "Sign in": "Войти",
  "Your access to this map has changed.": "Ваш доступ к карте изменился.",
  "Reload the page": "Обновить страницу",
};

export type Translate = (
  text: string,
  values?: Record<string, string | number>,
) => string;

export function translator(language: string): Translate {
  const words = language === "ru" ? RU : {};
  return (text, values = {}) =>
    (words[text] ?? text).replace(/\{(\w+)\}/g, (whole, name: string) =>
      String(values[name] ?? whole),
    );
}
