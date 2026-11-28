import { describe, expect, it } from "vitest";
import { can, permissions } from "../src/lib/rbac";
import {
  canEditCommitteeSubtask,
  canEditCommitteeTask,
  canViewCommitteeTask,
  filterTasksByCommitteeAccess,
  isGlobalTaskAdmin
} from "../src/server/auth/committee-access";
import {
  canReviewEvidence,
  canCommentOnTask,
  canUpdateTask,
  canUploadEvidence,
  canViewDashboard,
  canViewTask
} from "../src/server/permissions/assert";

const sportCommittee = "committee-sport";
const venueCommittee = "committee-venue";
const otherCommittee = "committee-other";

const committeeMember = { id: "u1", roles: ["Data Recorder", "Task Owner"] };
const evidenceReviewer = { id: "u2", roles: ["Evidence Reviewer"] };
const director = { id: "dir", roles: ["Project Director"] };
const admin = { id: "adm", roles: ["Super Admin"] };
const outsider = { id: "u9", roles: ["Viewer"] };

const memberAccess = { committeeIds: [sportCommittee], isGlobalAdmin: false };
// context ที่ระบบสร้างจริงให้ผู้บันทึกข้อมูล (เห็นทั้งคณะ) และเจ้าหน้าที่ทั่วไป (เห็นเฉพาะงานตนเอง)
const recorderAccess = { ...memberAccess, userId: "u1", seesWholeCommittee: true };
const staffAccess = { ...memberAccess, userId: "s1", seesWholeCommittee: false };
const globalAccess = { committeeIds: [], isGlobalAdmin: true };

describe("RBAC permissions", () => {
  it("allows admin wildcard", () => {
    expect(can(["Super Admin"], permissions.taskManage)).toBe(true);
  });

  it("scopes project director to review and reports", () => {
    expect(can(["Project Director"], permissions.evidenceReview)).toBe(true);
    expect(can(["Project Director"], permissions.snapshotManage)).toBe(false);
  });

  it("requires dashboard permission for shell access", () => {
    expect(canViewDashboard({ id: "v1", roles: ["Viewer"] })).toBe(true);
    expect(canViewDashboard({ id: "x1", roles: [] })).toBe(false);
  });
});

describe("Committee-scoped task access", () => {
  it("treats admin and director as global", () => {
    expect(isGlobalTaskAdmin(admin)).toBe(true);
    expect(isGlobalTaskAdmin(director)).toBe(true);
    expect(isGlobalTaskAdmin(committeeMember)).toBe(false);
  });

  it("allows committee member to edit only own committee tasks", () => {
    const ownTask = { committee_id: sportCommittee, owner_id: "other" };
    const foreignTask = { committee_id: venueCommittee, owner_id: "u1" };

    expect(canEditCommitteeTask(committeeMember, ownTask, memberAccess)).toBe(true);
    expect(canEditCommitteeTask(committeeMember, foreignTask, memberAccess)).toBe(false);
    expect(canUpdateTask(committeeMember, ownTask, memberAccess)).toBe(true);
    expect(canUpdateTask(committeeMember, foreignTask, memberAccess)).toBe(false);
  });

  it("limits an ordinary user to tasks they own", () => {
    const staff = { id: "s1", roles: ["Task Owner"] };
    const mine = { committee_id: sportCommittee, owner_id: "s1" };
    const colleagues = { committee_id: sportCommittee, owner_id: "s2" };
    const unowned = { committee_id: sportCommittee, owner_id: null };
    const mineElsewhere = { committee_id: venueCommittee, owner_id: "s1" };

    expect(canUpdateTask(staff, mine, memberAccess)).toBe(true);
    expect(canUpdateTask(staff, colleagues, memberAccess)).toBe(false);
    expect(canUpdateTask(staff, unowned, memberAccess)).toBe(false);
    expect(canUpdateTask(staff, mineElsewhere, memberAccess)).toBe(false);
    expect(canUploadEvidence(staff, colleagues, memberAccess)).toBe(false);
    // ยังแสดงความคิดเห็นในงานของคณะตนเองได้
    expect(canCommentOnTask(staff, colleagues, memberAccess)).toBe(true);
    expect(canCommentOnTask(staff, mineElsewhere, memberAccess)).toBe(false);
    // หัวหน้าคณะก็แก้ได้เฉพาะงานของตนเอง — ผู้บันทึกข้อมูลแก้ได้ทั้งคณะ
    const lead = { id: "l1", roles: ["Committee Lead"] };
    expect(canUpdateTask(lead, colleagues, memberAccess)).toBe(false);
    expect(canUpdateTask(lead, { committee_id: sportCommittee, owner_id: "l1" }, memberAccess)).toBe(true);
    expect(canEditCommitteeSubtask(lead, colleagues, { owner_id: "l1" }, memberAccess)).toBe(true);
    expect(canCommentOnTask(lead, colleagues, memberAccess)).toBe(true);
    expect(canUpdateTask({ id: "r1", roles: ["Data Recorder"] }, colleagues, memberAccess)).toBe(true);
    expect(canUpdateTask({ id: "r1", roles: ["Data Recorder"] }, mineElsewhere, memberAccess)).toBe(false);
  });

  it("lets a subtask owner edit only that subtask", () => {
    const staff = { id: "s1", roles: ["Task Owner"] };
    const colleagues = { committee_id: sportCommittee, owner_id: "s2" };

    expect(canEditCommitteeSubtask(staff, colleagues, { owner_id: "s1" }, memberAccess)).toBe(true);
    expect(canEditCommitteeSubtask(staff, colleagues, { owner_id: "s2" }, memberAccess)).toBe(false);
    expect(canEditCommitteeSubtask(staff, colleagues, { owner_id: null }, memberAccess)).toBe(false);
    expect(canUploadEvidence(staff, colleagues, memberAccess, { owner_id: "s1" })).toBe(true);
    expect(canUploadEvidence(staff, colleagues, memberAccess, { owner_id: "s2" })).toBe(false);
    expect(canEditCommitteeSubtask({ id: "v", roles: ["Viewer"] }, colleagues, { owner_id: "v" }, memberAccess)).toBe(false);
  });

  it("allows global admin to edit any committee", () => {
    const task = { committee_id: otherCommittee, owner_id: null };
    expect(canUpdateTask(director, task, globalAccess)).toBe(true);
    expect(canUploadEvidence(admin, task, globalAccess)).toBe(true);
  });

  it("blocks viewer without committee membership", () => {
    const task = { committee_id: sportCommittee };
    const access = { committeeIds: [], isGlobalAdmin: false };
    expect(canViewCommitteeTask(outsider, task, access)).toBe(false);
    expect(canViewTask(outsider, task, access)).toBe(false);
  });

  it("scopes evidence review to own committee unless global admin", () => {
    const sportEvidence = { committee_id: sportCommittee };
    const venueEvidence = { committee_id: venueCommittee };

    expect(canReviewEvidence(evidenceReviewer, sportEvidence, memberAccess)).toBe(true);
    expect(canReviewEvidence(evidenceReviewer, venueEvidence, memberAccess)).toBe(false);
    expect(canReviewEvidence(director, venueEvidence, globalAccess)).toBe(true);
    expect(canReviewEvidence({ id: "u3", roles: ["Task Owner"] }, sportEvidence, memberAccess)).toBe(false);
  });

  it("filters task lists for committee members", () => {
    const tasks = [
      { committee_id: sportCommittee, id: "t1" },
      { committee_id: venueCommittee, id: "t2" },
      { committee_id: otherCommittee, id: "t3" }
    ];
    const scoped = filterTasksByCommitteeAccess(tasks, recorderAccess);
    expect(scoped.map((task) => task.id)).toEqual(["t1"]);
  });

  it("shows an ordinary user only their own tasks", () => {
    const staff = { id: "s1", roles: ["Task Owner"] };
    const lead = { id: "s1", roles: ["Committee Lead"] };
    const tasks = [
      { id: "mine", committee_id: sportCommittee, owner_id: "s1" },
      { id: "review", committee_id: sportCommittee, owner_id: "s2", reviewer_id: "s1" },
      { id: "sub", committee_id: sportCommittee, owner_id: "s2", subtasks: [{ owner_id: "s3" }, { owner_id: "s1" }] },
      { id: "colleague", committee_id: sportCommittee, owner_id: "s2", subtasks: [{ owner_id: "s2" }] },
      { id: "unowned", committee_id: sportCommittee, owner_id: null },
      { id: "elsewhere", committee_id: venueCommittee, owner_id: "s1" }
    ];
    expect(filterTasksByCommitteeAccess(tasks, staffAccess).map((task) => task.id)).toEqual(["mine", "review", "sub"]);
    for (const task of tasks) {
      const expected = ["mine", "review", "sub"].includes(task.id);
      expect(canViewTask(staff, task, staffAccess)).toBe(expected);
      // หัวหน้าคณะก็เห็นเฉพาะงานของตนเอง
      expect(canViewTask(lead, task, staffAccess)).toBe(expected);
    }
    // ผู้บันทึกข้อมูล/ผู้ตรวจหลักฐานเห็นทั้งคณะ · ผู้ดูแลโครงการเห็นทุกคณะ
    expect(filterTasksByCommitteeAccess(tasks, recorderAccess)).toHaveLength(5);
    expect(canViewTask(evidenceReviewer, tasks[3], memberAccess)).toBe(true);
    expect(filterTasksByCommitteeAccess(tasks, globalAccess)).toHaveLength(6);
    // context ที่ไม่รู้ว่าใครเป็นผู้ใช้ ต้องไม่เผยงานใดเลย
    expect(filterTasksByCommitteeAccess(tasks, memberAccess)).toEqual([]);
  });
});
