import { NavItem, UserRole } from "@/types/navigation";
import newsManagement from "@/lib/news-management";

export const superAdminNavLinks: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { name: "Landing Page", href: "/super-admin/landing-page", icon: "landing-page" },
  { name: "Facilities", href: "/facilities", icon: "facilities" },
  { name: "Facility Admins", href: "/facility-admins", icon: "users" },
  { name: "Thematic Areas", href: "/thematic-areas", icon: "thematic" },
  { name: "Learning Materials", href: "/learning/modules", icon: "learning" },
  { name: "Passing Rules", href: "/assessment-passing-rules", icon: "passing-rules" },
  { name: "Certificates", href: "/certificates", icon: "certificates" },
  { name: "Reports", href: "/reports", icon: "reports" },
  { name: "Settings", href: "/settings", icon: "settings" },
];

export const adminNavLinks: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { name: "Mentors", href: "/mentors", icon: "mentor" },
  { name: "Mentees", href: "/mentees", icon: "mentee" },
  { name: "Assignments", href: "/assignments", icon: "assignments" },
  { name: "Cycles", href: "/cycles", icon: "cycles" },
  { name: "Passing Rules", href: "/assessment-passing-rules", icon: "passing-rules" },
  { name: "Certificates", href: "/certificates", icon: "certificates" },
  { name: "Reports", href: "/reports", icon: "reports" },
  { name: "Settings", href: "/settings", icon: "settings" },
];

export const mentorNavLinks: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { name: "Mentees", href: "/my-mentees", icon: "mentee" },
  { name: "Learning Materials", href: "/learning/modules", icon: "learning" },
  { name: "Assessments", href: "/my-assessments", icon: "assessments" },
  { name: "Certificates", href: "/certificates", icon: "certificates" },
  { name: "Clinical Assistant", href: "/ai-assistant", icon: "assistant" },
  { name: "Sessions", href: "/sessions", icon: "sessions" },
  { name: "Settings", href: "/settings", icon: "settings" },
];

export const menteeNavLinks: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { name: "My Mentor", href: "/my-mentor", icon: "mentor" },
  { name: "Progress", href: "/progress", icon: "progress" },
  { name: "Learning Materials", href: "/learning/modules", icon: "learning" },
  { name: "Certificates", href: "/certificates", icon: "certificates" },
  { name: "Clinical Assistant", href: "/ai-assistant", icon: "assistant" },
  { name: "Sessions", href: "/mentee/sessions", icon: "sessions" },
  { name: "Settings", href: "/settings", icon: "settings" },
];

export function getNavLinksByRole(role?: UserRole | string): NavItem[] {
  const normalized = (role || "").toLowerCase().replace(/[-_\s]/g, "");
  if (newsManagement.isNewsAdminRole(role)) {
    return superAdminNavLinks;
  }
  if (normalized.includes("facilityadmin") || role === "facility_admin") {
    return adminNavLinks;
  }
  if (normalized.includes("mentor")) {
    return mentorNavLinks;
  }
  return menteeNavLinks;
}
