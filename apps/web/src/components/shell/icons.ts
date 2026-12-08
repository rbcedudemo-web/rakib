import {
  Bell, BookOpen, BookOpenCheck, Bot, CalendarCheck, CalendarDays, ChartColumn, ClipboardCheck, ClipboardList,
  FileText, GraduationCap, House, Library, ListChecks, MessageSquare, MessagesSquare, MonitorPlay, Printer, Radio,
  School, Settings, Shuffle, SquarePen, TrendingUp, UserCheck, Users, Video, Globe, History, Layers, ArrowUpCircle,
  Smartphone, Sparkles, Trophy, Clock, LayoutDashboard, Search, type LucideIcon,
} from "lucide-react";

/** Icons a portal menu may use, by name (names cross the server/client border; components cannot). */
export const SHELL_ICONS = {
  dashboard: LayoutDashboard, home: House, video: Video, subjects: Library, live: Radio, marking: ClipboardCheck,
  results: ChartColumn, tutor: Bot, classChange: Shuffle, notice: Bell, teachers: GraduationCap, schools: School,
  students: Users, settings: Settings, site: Globe, messages: MessagesSquare, bank: BookOpen, ai: Sparkles,
  sms: Smartphone, homework: SquarePen, attendance: UserCheck, routine: Clock, calendar: CalendarDays,
  syllabus: ListChecks, exams: Trophy, print: Printer, promotion: ArrowUpCircle, log: History, sections: Layers,
  report: FileText, checklist: ClipboardList, lessons: BookOpenCheck, chat: MessageSquare, screen: MonitorPlay,
  today: CalendarCheck, progress: TrendingUp, search: Search,
} satisfies Record<string, LucideIcon>;

export type ShellIconName = keyof typeof SHELL_ICONS;
