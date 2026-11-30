import { describe, expect, it } from "vitest";
import {
  MAX_ENTRY_PAISE,
  MoneyError,
  addPaise,
  formatINR,
  isValidEntryAmount,
  parseRupeeString,
  subtractPaise,
  sumPaise,
  toPaise,
  type Paise,
} from "@/lib/domain/money";

const p = (n: number) => toPaise(n);

describe("toPaise", () => {
  it("accepts safe integers", () => {
    expect(toPaise(0)).toBe(0);
    expect(toPaise(-500)).toBe(-500);
  });
  it.each([1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects %s", (v) => {
    expect(() => toPaise(v)).toThrow(MoneyError);
  });
});

describe("isValidEntryAmount", () => {
  it.each([
    [1, true],
    [250000, true],
    [MAX_ENTRY_PAISE, true],
    [0, false],
    [-100, false],
    [MAX_ENTRY_PAISE + 1, false],
    [10.5, false],
  ])("%s -> %s", (v, ok) => {
    expect(isValidEntryAmount(v)).toBe(ok);
  });
});

describe("arithmetic", () => {
  it("adds and subtracts without float error", () => {
    // 0.1 + 0.2 rupees in paise
    expect(addPaise(p(10), p(20))).toBe(30);
    expect(subtractPaise(p(100000), p(40000))).toBe(60000);
  });
  it("sums a list, including an empty list", () => {
    expect(sumPaise([])).toBe(0);
    expect(sumPaise([p(1), p(2), p(3)] as Paise[])).toBe(6);
  });
});

describe("parseRupeeString", () => {
  it.each([
    ["2500", 250000],
    ["2,50,000", 25000000],
    ["₹ 1,250.50", 125050],
    ["Rs. 99.5", 9950],
    ["rs 7", 700],
    ["INR 1,00,00,000", 1000000000],
    ["0.01", 1],
    ["007", 700],
  ])("%s -> %i paise", (input, expected) => {
    expect(parseRupeeString(input)).toBe(expected);
  });

  it.each(["", "abc", "12.345", "-500", "1.2.3", "₹", "५००"])("rejects %j", (input) => {
    expect(parseRupeeString(input)).toBeNull();
  });
});

describe("formatINR", () => {
  it.each([
    [0, "₹0"],
    [100, "₹1"],
    [99900, "₹999"],
    [100000, "₹1,000"],
    [25000000, "₹2,50,000"],
    [1000000000, "₹1,00,00,000"],
    [125050, "₹1,250.50"],
    [5, "₹0.05"],
    [-60000, "-₹600"],
  ])("%i -> %s", (v, expected) => {
    expect(formatINR(p(v))).toBe(expected);
  });

  it("supports paise and symbol options", () => {
    expect(formatINR(p(100000), { paise: "always" })).toBe("₹1,000.00");
    expect(formatINR(p(125050), { paise: "never" })).toBe("₹1,250");
    expect(formatINR(p(25000000), { symbol: false })).toBe("2,50,000");
  });

  it("round-trips with parseRupeeString", () => {
    for (const v of [1, 99, 100, 123456, 987654321]) {
      const formatted = formatINR(p(v), { paise: "always" });
      expect(parseRupeeString(formatted)).toBe(v);
    }
  });
});
