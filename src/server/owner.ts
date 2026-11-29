/**
 * Встроенный владелец: может войти без записи в базе и без переменных окружения.
 * Здесь только хеш пароля (bcrypt), сам пароль в репозиторий не попадает.
 * Сменить пароль: сгенерировать новый хеш (bcryptjs, 12 раундов) и подставить сюда.
 */
export const OWNER = {
  email: "iskak2512@gmail.com",
  name: "Владелец",
  passwordHash: "$2b$12$EOY0V6UOeEgvQAqOmIe/9eY7Uw5S8LYZP7nDbkLLyHncIttPQaOxK",
};
