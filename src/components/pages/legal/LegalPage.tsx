import Link from "next/link";

export interface LegalSection {
  heading: string;
  body: string;
}

interface LegalPageProps {
  title: string;
  intro: string;
  sections: LegalSection[];
}

export function LegalPage({ title, intro, sections }: LegalPageProps) {
  return (
    <main className="min-h-screen bg-[#0B1220] px-5 py-10 sm:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link href="/login" className="text-sm text-[#A5A5AB] hover:text-white transition-colors">
          Back to sign in
        </Link>
        <h1 className="text-white font-inter text-2xl sm:text-3xl font-semibold">{title}</h1>
        <p className="text-[#E9E9EA] font-inter text-sm leading-[160%]">{intro}</p>
        {sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-2">
            <h2 className="text-white font-inter text-lg font-semibold">{section.heading}</h2>
            <p className="text-[#E9E9EA] font-inter text-sm leading-[160%]">{section.body}</p>
          </section>
        ))}
        <p className="text-xs text-[#A5A5AB]">Copyright © 2026 Bright Side Car Wash</p>
      </div>
    </main>
  );
}
