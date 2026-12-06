import type { MessageKey } from "./i18n";

/** school_admin and school_teacher belong to one school on the LMS (D11); they have none of RBC's staff rights. */
export type Role = "student" | "teacher" | "admin" | "school_admin" | "school_teacher";

export interface NavItem {
  key: MessageKey;
  href: string;
  children?: NavItem[];
}

/** Header menu, in the order Rakib approved on 23 Nov 2026. Notice is a bell icon in the header (2 Dec). */
export const MAIN_MENU: NavItem[] = [
  { key: "nav.home", href: "/" },
  {
    key: "nav.live",
    href: "/live",
    children: [
      { key: "nav.live.classes", href: "/live" },
      { key: "nav.live.prep", href: "/live/prep" },
    ],
  },
  { key: "nav.reports", href: "/reports" },
  { key: "nav.community", href: "/community" },
  { key: "nav.terms", href: "/terms" },
  { key: "nav.contact", href: "/contact" },
];

export const PROFILE_MENU: Record<Role, NavItem[]> = {
  student: [
    { key: "profile.student.profile", href: "/me/settings" },
    { key: "profile.student.dashboard", href: "/me" },
    { key: "profile.student.courses", href: "/me/courses" },
    { key: "profile.student.progress", href: "/reports" },
    { key: "profile.student.exams", href: "/reports" },
    { key: "profile.student.liveSchedule", href: "/live" },
    { key: "profile.student.subscription", href: "/me/subscription" },
    { key: "profile.student.guardian", href: "/me/guardian" },
    { key: "profile.student.help", href: "/help" },
    { key: "profile.settings", href: "/me/settings" },
    { key: "profile.logout", href: "/logout" },
  ],
  teacher: [
    { key: "profile.teacher.profile", href: "/teacher/profile" },
    { key: "profile.teacher.dashboard", href: "/teacher" },
    { key: "profile.teacher.classes", href: "/teacher/classes" },
    { key: "profile.teacher.review", href: "/teacher/review" },
    { key: "profile.teacher.studentProgress", href: "/teacher/students" },
    { key: "profile.teacher.liveSchedule", href: "/teacher/live" },
    { key: "profile.settings", href: "/teacher/settings" },
    { key: "profile.logout", href: "/logout" },
  ],
  school_admin: [
    { key: "school.nav.dashboard", href: "/school" },
    { key: "school.nav.homework", href: "/school#homework" },
    { key: "school.nav.students", href: "/school/students" },
    { key: "school.nav.teachers", href: "/school/teachers" },
    { key: "school.nav.sms", href: "/school/sms" },
    { key: "profile.logout", href: "/logout" },
  ],
  school_teacher: [
    { key: "school.nav.dashboard", href: "/school" },
    { key: "school.nav.homework", href: "/school#homework" },
    { key: "school.nav.students", href: "/school/students" },
    { key: "profile.logout", href: "/logout" },
  ],
  admin: [
    { key: "admin.title", href: "/admin" },
    { key: "admin.nav.lessons", href: "/admin/lessons" },
    { key: "admin.nav.live", href: "/admin/live" },
    { key: "admin.nav.marking", href: "/admin/marking" },
    { key: "admin.nav.results", href: "/admin/results" },
    { key: "admin.nav.teachers", href: "/admin/teachers" },
    { key: "admin.nav.schools", href: "/admin/schools" },
    { key: "admin.nav.classRequests", href: "/admin/class-requests" },
    { key: "admin.nav.notices", href: "/admin/notices" },
    { key: "admin.nav.students", href: "/admin/students" },
    { key: "admin.nav.settings", href: "/admin/settings" },
    { key: "admin.nav.site", href: "/admin/site" },
    { key: "admin.nav.messages", href: "/admin/messages" },
    { key: "profile.logout", href: "/logout" },
  ],
};
