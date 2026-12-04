/** Автотесты правил Firestore на эмуляторе: npm run test:rules */
import { after, before, describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";

let env: RulesTestEnvironment;
const ctx = (uid: string, role: string) => env.authenticatedContext(uid, { role }).firestore();

before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({ projectId: "demo-dada-dom", firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) } });
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc("products/1").set({ id: 1, nameRu: "Видимый", isPublished: true, salePrice: 100000 });
    await db.doc("products/2").set({ id: 2, nameRu: "Черновик", isPublished: false });
    await db.doc("costs/1").set({ avgCost: 50000 });
    await db.doc("stock/1").set({ qty: 5, reserved: 0 });
    await db.doc("orderCosts/10").set({ costTotal: 1 });
    await db.doc("dailyStats/2000-01-01").set({ revenue: 1 });
    await db.doc("orders/10").set({ id: 10, uid: "alice", status: "new" });
    await db.doc("orders/11").set({ id: 11, uid: "bob", status: "new" });
    await db.doc("users/alice").set({ name: "A", role: "customer", email: "a@x.kg" });
  });
});
after(() => env.cleanup());

describe("витрина", () => {
  it("гость читает опубликованные товары, но не черновики", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertSucceeds(db.doc("products/1").get());
    await assertFails(db.doc("products/2").get());
  });
  it("никто не пишет в products с клиента", async () => {
    await assertFails(ctx("o", "owner").doc("products/1").update({ salePrice: 1 }));
    await assertFails(ctx("m", "manager").doc("products/1").update({ salePrice: 1 }));
  });
});

describe("себестоимость и учёт", () => {
  it("покупатель не читает costs, stock, orderCosts, dailyStats", async () => {
    const db = ctx("alice", "customer");
    for (const p of ["costs/1", "stock/1", "orderCosts/10", "dailyStats/2000-01-01"]) await assertFails(db.doc(p).get());
  });
  it("менеджер не видит себестоимость и прибыль", async () => {
    const db = ctx("m", "manager");
    await assertFails(db.doc("costs/1").get());
    await assertFails(db.doc("orderCosts/10").get());
    await assertFails(db.doc("dailyStats/2000-01-01").get());
    await assertSucceeds(db.doc("stock/1").get());
  });
  it("владелец читает, но писать с клиента не может", async () => {
    const db = ctx("o", "owner");
    await assertSucceeds(db.doc("costs/1").get());
    await assertSucceeds(db.doc("dailyStats/2000-01-01").get());
    await assertFails(db.doc("stock/1").update({ qty: 999 }));
    await assertFails(db.doc("costs/1").update({ avgCost: 1 }));
    await assertFails(db.doc("movements/x").set({ qty: 1 }));
  });
});

describe("заказы и профиль", () => {
  it("покупатель видит только свои заказы", async () => {
    const db = ctx("alice", "customer");
    await assertSucceeds(db.doc("orders/10").get());
    await assertFails(db.doc("orders/11").get());
    await assertFails(db.collection("orders").get());
    await assertSucceeds(db.collection("orders").where("uid", "==", "alice").get());
  });
  it("заказ нельзя создать или изменить с клиента", async () => {
    await assertFails(ctx("alice", "customer").doc("orders/10").update({ status: "paid" }));
    await assertFails(ctx("alice", "customer").doc("orders/99").set({ uid: "alice" }));
  });
  it("пользователь правит имя, но не роль", async () => {
    const db = ctx("alice", "customer");
    await assertSucceeds(db.doc("users/alice").update({ name: "Алиса" }));
    await assertFails(db.doc("users/alice").update({ role: "owner" }));
    await assertFails(ctx("bob", "customer").doc("users/alice").get());
  });
});
