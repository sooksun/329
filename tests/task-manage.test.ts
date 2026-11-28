import { describe, expect, it, vi } from "vitest";
import { canMarkDone, isCompletionMode, taskDoneBlockers } from "../src/lib/rules";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const access = (isGlobalAdmin = false, committeeIds = ["c1"]) => ({ committeeIds, isGlobalAdmin });

describe("completion mode: closing a task", () => {
  const noEvidence = { hasApprovedEvidence: false, hasReviewer: false, verified_progress: 0 };

  it("keeps the evidence gate by default", () => {
    expect(canMarkDone(noEvidence)).toBe(false);
    expect(canMarkDone({ ...noEvidence, completion_mode: "EVIDENCE", confirmedByOwner: true })).toBe(false);
    expect(canMarkDone({ hasApprovedEvidence: true, hasReviewer: true, verified_progress: 100 })).toBe(true);
    expect(taskDoneBlockers(noEvidence)).toHaveLength(3);
  });

  it("lets the owner confirm without evidence in OWNER_CONFIRM mode", () => {
    expect(canMarkDone({ ...noEvidence, completion_mode: "OWNER_CONFIRM", confirmedByOwner: true })).toBe(true);
    expect(taskDoneBlockers({ ...noEvidence, completion_mode: "OWNER_CONFIRM", confirmedByOwner: true })).toEqual([]);
  });

  it("blocks someone who is not the owner even in OWNER_CONFIRM mode", () => {
    expect(canMarkDone({ ...noEvidence, completion_mode: "OWNER_CONFIRM", confirmedByOwner: false })).toBe(false);
    expect(canMarkDone({ ...noEvidence, completion_mode: "OWNER_CONFIRM" })).toBe(false);
    expect(taskDoneBlockers({ ...noEvidence, completion_mode: "OWNER_CONFIRM" })).toHaveLength(1);
  });

  it("validates the mode value", () => {
    expect(isCompletionMode("OWNER_CONFIRM")).toBe(true);
    expect(isCompletionMode("EVIDENCE")).toBe(true);
    expect(isCompletionMode("NONE")).toBe(false);
    expect(isCompletionMode(undefined)).toBe(false);
  });
});

describe("who may confirm and who may edit task structure", () => {
  it("owner or project admin confirms; other committee members do not", async () => {
    const { canConfirmDoneAsOwner } = await import("../src/server/tasks/manage");
    expect(canConfirmDoneAsOwner({ id: "u1", roles: ["Task Owner"] }, { owner_id: "u1" }, access())).toBe(true);
    expect(canConfirmDoneAsOwner({ id: "u2", roles: ["Committee Lead"] }, { owner_id: "u1" }, access())).toBe(false);
    expect(canConfirmDoneAsOwner({ id: "d", roles: ["Project Director"] }, { owner_id: "u1" }, access(true))).toBe(true);
    expect(canConfirmDoneAsOwner({ id: "u1", roles: ["Task Owner"] }, { owner_id: null }, access())).toBe(false);
  });

  it("only task managers of that committee (or project admins) add, edit or delete tasks", async () => {
    const { canManageTaskStructure } = await import("../src/server/tasks/manage");
    expect(canManageTaskStructure({ id: "l", roles: ["Committee Lead"] }, "c1", access())).toBe(true);
    expect(canManageTaskStructure({ id: "l", roles: ["Committee Lead"] }, "c2", access())).toBe(false);
    expect(canManageTaskStructure({ id: "o", roles: ["Task Owner"] }, "c1", access())).toBe(false);
    expect(canManageTaskStructure({ id: "v", roles: ["Viewer"] }, "c1", access())).toBe(false);
    expect(canManageTaskStructure({ id: "a", roles: ["Super Admin"] }, "c9", access(true, []))).toBe(true);
  });

  it("a committee lead edits or deletes only the tasks they own; adding tasks stays per committee", async () => {
    const { canManageTask, canManageTaskStructure } = await import("../src/server/tasks/manage");
    const lead = { id: "l", roles: ["Committee Lead"] };
    expect(canManageTask(lead, { committee_id: "c1", owner_id: "l" }, access())).toBe(true);
    expect(canManageTask(lead, { committee_id: "c1", owner_id: "someone" }, access())).toBe(false);
    expect(canManageTask(lead, { committee_id: "c1", owner_id: null }, access())).toBe(false);
    expect(canManageTaskStructure(lead, "c1", access())).toBe(true);
    // เจ้าของงานที่ไม่ใช่หัวหน้าคณะ แก้โครงสร้างไม่ได้แม้เป็นงานของตนเอง
    expect(canManageTask({ id: "o", roles: ["Task Owner"] }, { committee_id: "c1", owner_id: "o" }, access())).toBe(false);
    expect(canManageTask({ id: "r", roles: ["Data Recorder"] }, { committee_id: "c1", owner_id: "someone" }, access())).toBe(true);
    expect(canManageTask({ id: "a", roles: ["Super Admin"] }, { committee_id: "c9", owner_id: null }, access(true, []))).toBe(true);
  });

  it("parses date-only input in Bangkok time and rejects junk", async () => {
    const { parseDateInput, isPriority } = await import("../src/server/tasks/manage");
    expect(parseDateInput("2027-03-10")?.toISOString()).toBe("2027-03-10T02:00:00.000Z");
    expect(parseDateInput("2027-03-10", true)?.toISOString()).toBe("2027-03-10T10:00:00.000Z");
    expect(parseDateInput("not a date")).toBeNull();
    expect(parseDateInput(123)).toBeNull();
    expect(isPriority("HIGH")).toBe(true);
    expect(isPriority("URGENT")).toBe(false);
  });
});
