import { Alert, Linking } from "react-native";
import { openWhatsApp } from "./whatsapp";
import { WHATSAPP_NUMBER } from "./theme";

beforeEach(() => {
  jest.restoreAllMocks();
});

describe("openWhatsApp", () => {
  it("opens wa.me with the default message url-encoded", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    openWhatsApp();
    expect(open).toHaveBeenCalledWith(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Halo Jastipin, saya mau nitip barang")}`);
  });
  it("encodes special characters in custom messages", () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    openWhatsApp("Order #12 & 50% off?");
    expect(open.mock.lastCall[0]).toBe(`https://wa.me/${WHATSAPP_NUMBER}?text=Order%20%2312%20%26%2050%25%20off%3F`);
  });
  it("uses a digits-only international number", () => {
    expect(WHATSAPP_NUMBER).toMatch(/^62\d{8,13}$/);
  });
  it("shows an alert when WhatsApp cannot be opened", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("nope"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    openWhatsApp();
    await new Promise((r) => setTimeout(r, 0));
    expect(alert).toHaveBeenCalledWith("Tidak bisa membuka WhatsApp", expect.stringContaining(WHATSAPP_NUMBER));
  });
});
