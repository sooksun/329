import { describe, expect, it } from "vitest";
import { normalizeUsername, validatePassword, validateProfileInput, validateUsername } from "../src/lib/user-account";

describe("username rule", () => {
  it("accepts English letters in either case, at least 6 characters", () => {
    expect(validateUsername("Somchai")).toBeNull();
    expect(validateUsername("somchai")).toBeNull();
    expect(validateUsername("SOMCHAI")).toBeNull();
    expect(validateUsername("gov_staff")).toBeNull();
    expect(validateUsername("user.01-A")).toBeNull();
  });

  it("rejects short, Thai, spaced or empty names", () => {
    expect(validateUsername("admin")).not.toBeNull();
    expect(validateUsername("สมชายใจดี")).not.toBeNull();
    expect(validateUsername("som chai")).not.toBeNull();
    expect(validateUsername("")).not.toBeNull();
    expect(validateUsername("a".repeat(33))).not.toBeNull();
  });

  it("keeps the case the user typed and only trims", () => {
    expect(normalizeUsername("  SomChai ")).toBe("SomChai");
  });

  it("does not force an unchanged legacy username to meet the new rule", () => {
    expect(validateUsername("admin", "admin")).toBeNull();
    expect(validateUsername("boss", "admin")).not.toBeNull();
    expect(validateProfileInput({ name: "ก", username: "admin", currentUsername: "admin" })).toBeNull();
    expect(validateProfileInput({ name: "ก", username: "admin" })).not.toBeNull();
  });
});

describe("password rule", () => {
  it("accepts 6 or more English characters without forcing a mix", () => {
    expect(validatePassword("abcdef")).toBeNull();
    expect(validatePassword("ABCDEF")).toBeNull();
    expect(validatePassword("AbCdEf")).toBeNull();
    expect(validatePassword("abc123!?")).toBeNull();
  });

  it("rejects short, Thai or spaced passwords", () => {
    expect(validatePassword("abcde")).not.toBeNull();
    expect(validatePassword("รหัสผ่านลับ")).not.toBeNull();
    expect(validatePassword("abc def")).not.toBeNull();
    expect(validatePassword("a".repeat(129))).not.toBeNull();
  });

  it("treats an empty password as 'not changing' unless required", () => {
    expect(validatePassword("")).toBeNull();
    expect(validatePassword("", { required: true })).not.toBeNull();
  });

  it("needs the current password when changing it", () => {
    const base = { name: "ก", username: "somchai" };
    expect(validateProfileInput({ ...base, password: "newpass" })).not.toBeNull();
    expect(validateProfileInput({ ...base, password: "newpass", currentPassword: "old" })).toBeNull();
  });
});
