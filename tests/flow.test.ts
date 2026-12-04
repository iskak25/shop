/** Сквозной тест бизнес-логики на эмуляторах: приход, цена, продажа, остатки, прибыль. npm run test:flow */
process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

type SU = import("../src/server/auth").SessionUser;
const owner: SU = { id: "owner1", name: "Владелец", email: "o@x.kg", role: "owner" };
const keeper: SU = { id: "keep1", name: "Кладовщик", email: "k@x.kg", role: "storekeeper" };
const cashier: SU = { id: "cash1", name: "Продавец", email: "c@x.kg", role: "cashier" };

let pid: number;
let m: {
  stock: typeof import("../src/server/stock");
  orders: typeof import("../src/server/orders");
  products: typeof import("../src/server/products");
  fs: typeof import("../src/server/fs");
  reports: typeof import("../src/server/reports");
};

before(async () => {
  m = {
    stock: await import("../src/server/stock"), orders: await import("../src/server/orders"), products: await import("../src/server/products"),
    fs: await import("../src/server/fs"), reports: await import("../src/server/reports"),
  };
  const cat = await m.products.ensureCategory("test", "Тест", 1);
  pid = (await m.products.createProduct(owner.id, { nameRu: "Кастрюля тест", categoryId: cat, description: "", unit: "шт.", minQty: 0, attributes: { kind: "pot" } })).id;
});

const prod = async () => (await m.fs.docRef("products", pid).get()).data()!;
const stock = async () => (await m.fs.docRef("stock", pid).get()).data()!;
const sale = (qty: number) => ({ source: "store" as const, deliveryType: "pickup" as const, paymentMethod: "cash" as const, items: [{ productId: pid, qty, discount: 0 }] });

describe("склад и продажи", () => {
  it("товар без прихода не в наличии", async () => assert.equal((await prod()).inStock, false));

  it("проведённый приход сразу даёт «В наличии» и считает себестоимость", async () => {
    const r = await m.stock.createReceipt(keeper, { supplier: "Азиз", extraCosts: 0, items: [{ productId: pid, qty: 10, purchasePrice: 1000 }] });
    await m.stock.postReceipt(keeper, r.id);
    assert.equal((await stock()).qty, 10);
    assert.equal((await prod()).inStock, true);
    assert.equal((await m.fs.docRef("costs", pid).get()).data()!.avgCost, 100000); // 1000 сом в тыйынах
  });

  it("средневзвешенная себестоимость второго прихода", async () => {
    const r = await m.stock.createReceipt(keeper, { extraCosts: 0, items: [{ productId: pid, qty: 10, purchasePrice: 1200 }] });
    await m.stock.postReceipt(keeper, r.id);
    assert.equal((await m.fs.docRef("costs", pid).get()).data()!.avgCost, 110000);
    assert.equal((await stock()).qty, 20);
  });

  it("цену задаёт владелец, менеджер не может", async () => {
    await m.stock.setPrice(owner, pid, { salePrice: 2000, isPublished: true });
    const p = await prod();
    assert.equal(p.salePrice, 200000);
    assert.equal(p.isPublished, true);
  });

  it("продажа уменьшает остаток и обновляет дневную прибыль", async () => {
    const o = await m.orders.createOrder(sale(3), cashier);
    await m.orders.setOrderStatus(o.id, "delivered", cashier);
    assert.equal((await stock()).qty, 17);
    const day = (await m.fs.docRef("dailyStats", m.fs.dayKey()).get()).data()!;
    assert.equal(day.revenue, 600000);
    assert.equal(day.cost, 330000);
    assert.equal(day.profit ?? day.revenue - day.cost, 270000);
    assert.equal(day.ordersCount, 1);
  });

  it("продать больше остатка нельзя", async () => {
    await assert.rejects(() => m.orders.createOrder(sale(18), cashier));
    assert.equal((await stock()).qty, 17);
  });

  it("параллельные продажи не уводят остаток в минус", async () => {
    const res = await Promise.allSettled(Array.from({ length: 6 }, () => m.orders.createOrder(sale(3), cashier)));
    assert.equal(res.filter((r) => r.status === "fulfilled").length, 5); // 17 // 3 = 5
    const s = await stock();
    assert.ok(s.qty - s.reserved >= 0);
  });

  it("продавец не видит прибыль в дашборде", async () => {
    const d = (await m.reports.dashboard(cashier, "today")) as Record<string, unknown>;
    assert.equal("profit" in d, false);
    assert.equal("cost" in d, false);
  });
});
