/** Russian for what the server itself says. English is the key, as in the map's own dictionary. */
const RU: Record<string, string> = {
  "Sign in": "Войти",
  Name: "Имя",
  Password: "Пароль",
  "Forgot the password? Ask an owner of the map for a new link.":
    "Забыли пароль? Попросите новую ссылку у владельца карты.",
  Welcome: "Здравствуйте",
  "Welcome, {name}": "Здравствуйте, {name}",
  "Choose a password of 12 characters or more. You will sign in with your name and this password.":
    "Придумайте пароль не короче 12 символов. Входить вы будете по имени и этому паролю.",
  "Open the map": "Открыть карту",
  "This link no longer works": "Эта ссылка больше не работает",
  "This link no longer works. Ask an owner for a new one.":
    "Эта ссылка больше не работает. Попросите новую у владельца карты.",
  People: "Люди",
  "Back to the map": "Назад к карте",
  "Add a person": "Добавить человека",
  Role: "Роль",
  Owner: "Владелец",
  Editor: "Редактор",
  Viewer: "Читатель",
  "Owners also manage people. Editors decide. Viewers read and comment.":
    "Владелец ещё и управляет людьми. Редактор принимает решения. Читатель смотрит и комментирует.",
  Add: "Добавить",
  Save: "Сохранить",
  "New link": "Новая ссылка",
  "Has not joined yet": "Ещё не вошёл по ссылке",
  Remove: "Удалить",
  "Remove {name}": "Удалить: {name}",
  "{name} loses access at once. What they decided and wrote stays.":
    "{name} сразу теряет доступ. Решения и комментарии останутся.",
  "Send this link to {name}": "Отправьте эту ссылку: {name}",
  "It works once, for 7 days, and is shown only now.":
    "Она сработает один раз в течение 7 дней. Показана она только сейчас.",
  "Only owners manage people.": "Людьми управляют только владельцы.",
  "Not found": "Не найдено",
  "There is no such page.": "Такой страницы нет.",
  "This did not work": "Не получилось",
  "Something went wrong on the server. Try again.":
    "На сервере произошла ошибка. Попробуйте ещё раз.",
  "This request did not come from the map. Open {origin} and try again.":
    "Этот запрос пришёл не из карты. Откройте {origin} и попробуйте ещё раз.",
  "The name or the password is not right.": "Имя или пароль не подходят.",
  "Too many wrong passwords. Try again in 15 minutes.":
    "Слишком много неверных паролей. Попробуйте через 15 минут.",
  "The server is busy. Try again shortly.":
    "Сервер занят. Попробуйте чуть позже.",
  "The password must have 12 to 200 characters.":
    "В пароле должно быть от 12 до 200 символов.",
  "The name must have 1 to 60 characters.":
    "В имени должно быть от 1 до 60 символов.",
  "Someone with this name is already here.": "Человек с таким именем уже есть.",
  "There is no such person.": "Такого человека нет.",
  "There is no such role.": "Такой роли нет.",
  "The map needs an owner. Make someone else an owner first.":
    "Карте нужен владелец. Сначала назначьте владельцем кого-то ещё.",
};

export type Translate = (
  text: string,
  values?: Record<string, string>,
) => string;

export function translator(language: string): Translate {
  const words = language === "ru" ? RU : {};
  return (text, values = {}) =>
    (words[text] ?? text).replace(
      /\{(\w+)\}/g,
      (whole, name: string) => values[name] ?? whole,
    );
}
