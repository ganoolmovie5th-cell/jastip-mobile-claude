import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StoreProvider, useStore } from "./StoreContext";
import { seedOrders, seedAddresses, ORDER_TOTAL_STEPS } from "../data";

jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));

const wrapper = ({ children }) => <StoreProvider>{children}</StoreProvider>;
const setup = async () => {
  const hook = renderHook(() => useStore(), { wrapper });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("useStore", () => {
  it("throws outside the provider", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useStore())).toThrow(/StoreProvider/);
    spy.mockRestore();
  });
  it("loads seed addresses on first run", async () => {
    const { result } = await setup();
    expect(result.current.addresses).toEqual(seedAddresses);
  });
  it("persists addresses to AsyncStorage", async () => {
    const { result } = await setup();
    act(() => result.current.upsertAddress({ label: "Kantor", recipient: "A", phone: "1", detail: "x", city: "c", province: "p", postal: "1" }));
    await waitFor(async () => expect(JSON.parse(await AsyncStorage.getItem("jastipin.addresses"))).toHaveLength(2));
  });
});

describe("addresses", () => {
  it("keeps exactly one default when a new default is added", async () => {
    const { result } = await setup();
    act(() => result.current.upsertAddress({ label: "Kantor", isDefault: true }));
    const defaults = result.current.addresses.filter((a) => a.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].label).toBe("Kantor");
  });
  it("updates an existing address in place by id", async () => {
    const { result } = await setup();
    act(() => result.current.upsertAddress({ id: "addr-1", label: "Rumah baru" }));
    expect(result.current.addresses).toHaveLength(1);
    expect(result.current.addresses[0].label).toBe("Rumah baru");
  });
  it("promotes another address to default when the default is removed, without mutating old state", async () => {
    const { result } = await setup();
    act(() => result.current.upsertAddress({ label: "Kantor" }));
    const before = result.current.addresses;
    const second = before[1];
    expect(second.isDefault).toBeFalsy();
    act(() => result.current.removeAddress("addr-1"));
    expect(result.current.addresses).toHaveLength(1);
    expect(result.current.addresses[0].isDefault).toBe(true);
    expect(second.isDefault).toBeFalsy(); // original object untouched
  });
  it("removing the last address leaves an empty list", async () => {
    const { result } = await setup();
    act(() => result.current.removeAddress("addr-1"));
    expect(result.current.addresses).toEqual([]);
  });
});

describe("payments", () => {
  it("first payment becomes default and a new default replaces it", async () => {
    const { result } = await setup();
    const start = result.current.payments.length;
    act(() => result.current.addPayment({ label: "Baru", isDefault: true }));
    expect(result.current.payments).toHaveLength(start + 1);
    expect(result.current.payments.filter((p) => p.isDefault)).toHaveLength(1);
    expect(result.current.payments[result.current.payments.length - 1].isDefault).toBe(true);
  });
  it("setDefault switches the default payment", async () => {
    const { result } = await setup();
    act(() => result.current.addPayment({ label: "B" }));
    const target = result.current.payments.find((p) => !p.isDefault);
    act(() => result.current.setDefault("payment", target.id));
    expect(result.current.payments.find((p) => p.isDefault).id).toBe(target.id);
  });
  it("removing the default payment promotes the first remaining one", async () => {
    const { result } = await setup();
    act(() => result.current.addPayment({ label: "B" }));
    const def = result.current.payments.find((p) => p.isDefault);
    act(() => result.current.removePayment(def.id));
    expect(result.current.payments.filter((p) => p.isDefault)).toHaveLength(1);
  });
});

describe("orders", () => {
  const running = seedOrders.find((o) => o.currentStep < ORDER_TOTAL_STEPS && (o.status === "diproses" || o.status === "dikirim"));
  it("advances a running order one stage and adds a notification", async () => {
    const { result } = await setup();
    const n0 = result.current.notifications.length;
    act(() => result.current.advanceOrder(running.id));
    expect(result.current.findOrder(running.id).currentStep).toBe(running.currentStep + 1);
    expect(result.current.notifications.length).toBe(n0 + 1);
    expect(result.current.notifications[0].orderId).toBe(running.id);
  });
  it("completes an order on the last stage and clears the ETA", async () => {
    const { result } = await setup();
    for (let i = running.currentStep; i < ORDER_TOTAL_STEPS; i++) act(() => result.current.advanceOrder(running.id));
    const o = result.current.findOrder(running.id);
    expect(o.status).toBe("selesai");
    expect(o.currentStep).toBe(ORDER_TOTAL_STEPS);
    expect(o.eta).toBeNull();
  });
  it("does not advance past the last stage", async () => {
    const { result } = await setup();
    for (let i = 0; i < ORDER_TOTAL_STEPS + 3; i++) act(() => result.current.advanceOrder(running.id));
    expect(result.current.findOrder(running.id).currentStep).toBe(ORDER_TOTAL_STEPS);
  });
  it("ignores unknown ids", async () => {
    const { result } = await setup();
    const n0 = result.current.notifications.length;
    act(() => result.current.advanceOrder("nope"));
    expect(result.current.notifications.length).toBe(n0);
    expect(result.current.findOrder("nope")).toBeNull();
  });
});

describe("notifications", () => {
  it("caps at 50, newest first, and tracks unread", async () => {
    const { result } = await setup();
    for (let i = 0; i < 60; i++) act(() => result.current.addNotification({ title: `n${i}` }));
    expect(result.current.notifications).toHaveLength(50);
    expect(result.current.notifications[0].title).toBe("n59");
    expect(result.current.unreadCount).toBe(50);
  });
  it("marks one and all as read", async () => {
    const { result } = await setup();
    act(() => result.current.addNotification({ title: "a" }));
    const id = result.current.notifications[0].id;
    const before = result.current.unreadCount;
    act(() => result.current.markNotificationRead(id));
    expect(result.current.unreadCount).toBe(before - 1);
    act(() => result.current.markAllNotificationsRead());
    expect(result.current.unreadCount).toBe(0);
  });
});
