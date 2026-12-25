import Link from "next/link";
import Image from "next/image";
import { LogOut } from "lucide-react";
import { SidebarNav } from "./SidebarNav";
import { getNavLinksByRole } from "@/config/navigation";

interface SidebarProps {
  role: string;
  onNavigate?: () => void;
}

export function Sidebar({ role, onNavigate }: SidebarProps) {
  const navLinks = getNavLinksByRole(role);

  return (
    <aside className="w-64 max-w-full bg-white dark:bg-[#1d2421] border-r border-gray-200 dark:border-[#222a26] flex flex-col justify-between h-full shrink-0 transition-colors">
      <div>
        {/* Logo Section */}
        <div className="p-5 sm:p-6 border-b border-gray-100 dark:border-transparent flex justify-center">
          <div className="inline-flex h-[64px] w-[144px] items-center justify-center overflow-hidden">
            <Image
              src="/logo.png"
              alt="Center for Adolescent Girls Health"
              width={210}
              height={122}
              className="dark:hidden h-[88px] w-auto max-w-none shrink-0 object-contain"
              unoptimized
            />
            <Image
              src="/logo-dark.png"
              alt="Center for Adolescent Girls Health"
              width={210}
              height={122}
              className="hidden dark:block h-[88px] w-auto max-w-none shrink-0 object-contain"
              unoptimized
            />
          </div>
        </div>

        {/* Dynamic Navigation Links (including Settings for all roles) */}
        <SidebarNav items={navLinks} onNavigate={onNavigate} />
      </div>

      {/* Bottom Sidebar Actions */}
      <div className="p-4 border-t border-gray-100 flex flex-col gap-1 text-sm text-gray-600">
        <Link
          href="/signout"
          onClick={onNavigate}
          className="flex items-center gap-2 px-4 py-2.5 hover:bg-red-50 rounded-lg text-red-600 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </Link>
      </div>
    </aside>
  );
}
