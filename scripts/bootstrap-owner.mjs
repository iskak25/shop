// Создаёт первого владельца при сборке, если в базе нет ни одного сотрудника.
// Нужны переменные ADMIN_EMAIL и ADMIN_PASSWORD (не короче 8 символов). Без них и при наличии сотрудников ничего не делает.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) {
  console.log("[bootstrap] ADMIN_EMAIL/ADMIN_PASSWORD не заданы, владелец не создаётся");
  process.exit(0);
}
if (password.length < 8) {
  console.error("[bootstrap] ADMIN_PASSWORD короче 8 символов");
  process.exit(1);
}

const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL || process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL });
try {
  if ((await db.user.count()) > 0) {
    console.log("[bootstrap] сотрудники уже есть, пропускаем");
  } else {
    await db.user.create({ data: { name: "Владелец", email, passwordHash: await bcrypt.hash(password, 10), role: "owner" } });
    console.log(`[bootstrap] создан владелец ${email}`);
  }
} finally {
  await db.$disconnect();
}
