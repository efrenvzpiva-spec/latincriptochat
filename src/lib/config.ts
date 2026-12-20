import type { PublicConfig } from "./types";

const DEMO_USDT = "TXYZlatinCriptoChatDEMO11111111111";
const DEMO_BINANCE = "DEMO-LCC-BINANCE-PAY";
const DEMO_LIGHTNING = "donaciones@latincriptochat.demo";
const DEMO_CONTACT = "@LatinCriptoChat";

export function getPublicConfig(): PublicConfig {
  const usdt = process.env.DONATION_USDT_TRC20?.trim() || "";
  const binance = process.env.DONATION_BINANCE_PAY_ID?.trim() || "";
  const lightning = process.env.DONATION_LIGHTNING?.trim() || "";
  const contact = process.env.CONTACT_HANDLE?.trim() || "";
  const demoPayments = !usdt || !binance || !lightning;
  return {
    demoPayments,
    usdtTrc20: usdt || DEMO_USDT,
    binancePayId: binance || DEMO_BINANCE,
    lightning: lightning || DEMO_LIGHTNING,
    contact: contact || DEMO_CONTACT,
  };
}
