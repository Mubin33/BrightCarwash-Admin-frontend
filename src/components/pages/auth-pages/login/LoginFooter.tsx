import Link from "next/link";

const FOOTER_LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/help", label: "Get Help" },
];

export function LoginFooter() {
  return (
    <div className="flex px-4 sm:px-6 py-3 sm:py-4 justify-between items-center self-stretch border-t border-white/10">
      <div className="flex flex-col sm:flex-row justify-between items-center flex-1 gap-2 sm:gap-0">
        <span className="text-[#A5A5AB] font-inter text-xs sm:text-sm leading-[112%] text-center sm:text-left">
          Copyright © 2026 Bright Side Car Wash
        </span>
        <nav aria-label="Legal and help" className="flex items-center gap-3 sm:gap-6">
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[#A5A5AB] font-inter text-xs sm:text-sm leading-[112%] hover:text-white transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
