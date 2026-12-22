"use client";

import React, { useRef, useEffect, useState } from "react";
import Link from "next/link";
import {
  motion,
  useInView,
  useMotionValue,
  useTransform,
  animate,
  Variants,
  Transition,
} from "framer-motion";
import {
  ArrowRight,
  Users,
  Award,
  Building2,
  HeartHandshake,
  ChevronRight,
  Moon,
  Sun,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_LANDING_PAGE_CONTENT } from "@/config/landing-page-defaults";
import { cn } from "@/lib/utils";
import { getPublicNews, type PublicNewsArticle } from "@/services/news.service";
import { getPublicLandingPageContent } from "@/services/landing-page.service";
import type { LandingPageContent } from "@/types/landing-page";

// Animated Counter Component for Statistics
function Counter({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const motionValue = useMotionValue(0);
  const rounded = useTransform(motionValue, (latest) =>
    decimals > 0 ? latest.toFixed(decimals) : Math.round(latest).toString()
  );
  const isInView = useInView(ref, { once: true, margin: "-40px" });

  useEffect(() => {
    if (isInView) {
      animate(motionValue, value, {
        duration: 2.2,
        ease: [0.16, 1, 0.3, 1],
      });
    }
  }, [isInView, motionValue, value]);

  useEffect(() => {
    return rounded.on("change", (latest) => {
      if (ref.current) {
        ref.current.textContent = `${prefix}${latest}${suffix}`;
      }
    });
  }, [rounded, prefix, suffix]);

  return (
    <span ref={ref} className="tabular-nums">
      {prefix}0{suffix}
    </span>
  );
}

// Framer Motion Animation Variants using smooth spring physics
const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.08,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 100,
      damping: 20,
    },
  },
};

const springTransition: Transition = {
  type: "spring",
  stiffness: 100,
  damping: 20,
};

export default function LandingPage() {
  const [landingPageContent, setLandingPageContent] = useState<LandingPageContent>(
    DEFAULT_LANDING_PAGE_CONTENT
  );
  const [news, setNews] = useState<PublicNewsArticle[]>([]);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("cbcm_landing_theme");
      if (saved === "dark") {
        setIsDark(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("cbcm_landing_theme", next ? "dark" : "light");
      } catch {
        // Ignore storage access restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let active = true;

    getPublicLandingPageContent()
      .then((result) => {
        if (active) setLandingPageContent(result);
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Unable to load managed landing page content; showing the default content.", error);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    getPublicNews()
      .then((result) => {
        if (active) setNews(result.items);
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Unable to load public news.", error);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const hasNews = news.length > 0;

  const content = landingPageContent;
  const heroImageUrl =
    !content.hero.image_url || content.hero.image_url === "/image.png"
      ? "/image1.jpg"
      : content.hero.image_url;
  const heroImageAlt =
    !content.hero.image_url || content.hero.image_url === "/image.png"
      ? "Senior midwife mentor and mentee reviewing a tablet in the maternity ward"
      : content.hero.image_alt;

  const howItWorksCards = content.how_it_works.cards.map((card, index) => {
    const isSecondCard = index === 1 || card.id === "standardized-curriculum";
    const usesLegacyImage =
      !card.image_url ||
      card.image_url.includes("pinimg.com") ||
      card.image_url === "/image3.jpg";
    if (isSecondCard && usesLegacyImage) {
      return {
        ...card,
        image_url: "/image5.jpeg",
        image_alt: card.image_alt || "Midwife conducting antenatal consultation in the clinic",
      };
    }
    return card;
  });

  // Ensure role cards never repeat the same photograph even if CMS seed data had duplicates
  const roleCards = (() => {
    const fallbackImages = ["/image3.jpg", "/image6.jpg", "/image2.jpg", "/image4.jpg"];
    const usedImages = new Set<string>();
    return content.roles.cards.map((role) => {
      let imageUrl = role.image_url;
      if (
        role.id === "facility_admin" &&
        (!imageUrl || imageUrl === "/image3.jpg" || imageUrl === "/image.png")
      ) {
        imageUrl = "/image6.jpg";
      }
      if (!imageUrl || usedImages.has(imageUrl)) {
        const nextUnused = fallbackImages.find((candidate) => !usedImages.has(candidate));
        if (nextUnused) imageUrl = nextUnused;
      }
      if (imageUrl) usedImages.add(imageUrl);
      return { ...role, image_url: imageUrl };
    });
  })();

  return (
    <div
      className={cn(
        "min-h-screen transition-colors duration-300 selection:bg-[#FDD028]/30 selection:text-[#194611] overflow-x-clip",
        isDark ? "dark bg-[#0a100c] text-slate-100" : "bg-[#FDFDFE] text-slate-900"
      )}
    >
      {/* ───────────────────────────────────────────────────────────
          FLOATING FROSTED GLASS NAVIGATION BAR
      ──────────────────────────────────────────────────────────── */}
      <header className="fixed top-3 inset-x-0 z-50 px-4 sm:px-6 lg:px-8 pointer-events-none">
        <div
          className={cn(
            "pointer-events-auto mx-auto flex h-14 max-w-7xl items-center justify-between overflow-hidden rounded-2xl border pr-4 sm:pr-5 backdrop-blur-xl transition-all duration-300",
            isDark
              ? cn(
                  "pl-2.5 sm:pl-3",
                  isScrolled
                    ? "border-white/12 bg-[#0d1611]/92 shadow-lg shadow-black/40"
                    : "border-white/15 bg-[#0c1510]/72 shadow-lg shadow-black/30"
                )
              : cn(
                  "pl-3 sm:pl-4",
                  isScrolled
                    ? "border-slate-200/80 bg-white/92 shadow-lg shadow-slate-900/8"
                    : "border-white/55 bg-white/70 shadow-lg shadow-black/10"
                )
          )}
        >
          <Link href="/" className="flex h-full items-center gap-2.5 overflow-hidden group">
            {isDark ? (
              <span className="inline-flex h-10 items-center overflow-hidden rounded-xl bg-white/95 px-2 shadow-xs">
                <img
                  src="/logo.png"
                  alt="Center for Adolescent Girls Health"
                  className="h-12 w-auto max-w-none shrink-0 object-contain transition-transform duration-300 group-hover:scale-102"
                />
              </span>
            ) : (
              <img
                src="/logo.png"
                alt="Center for Adolescent Girls Health"
                className="-ml-2.5 h-[66px] w-auto max-w-none shrink-0 object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-102"
              />
            )}
            <div
              className={cn(
                "hidden h-5 w-px sm:block transition-colors",
                isDark ? "bg-white/20" : "bg-slate-300/80"
              )}
            />
            <span
              className={cn(
                "hidden sm:inline font-bold text-sm tracking-tight transition-colors",
                isDark ? "text-white" : "text-[#194611]"
              )}
            >
              CBCM
            </span>
          </Link>

          <nav className="flex items-center gap-3 sm:gap-5">
            <div
              className={cn(
                "hidden md:flex items-center gap-6 text-sm font-medium transition-colors",
                isDark ? "text-slate-200" : "text-slate-700"
              )}
            >
              <a
                href="#how-it-works"
                className={cn(
                  "transition-colors",
                  isDark ? "hover:text-[#FDD028]" : "hover:text-[#194611]"
                )}
              >
                How It Works
              </a>
              <a
                href="#roles"
                className={cn(
                  "transition-colors",
                  isDark ? "hover:text-[#FDD028]" : "hover:text-[#194611]"
                )}
              >
                Roles
              </a>
              <a
                href="#impact"
                className={cn(
                  "transition-colors",
                  isDark ? "hover:text-[#FDD028]" : "hover:text-[#194611]"
                )}
              >
                Impact
              </a>
              {hasNews && (
                <a
                  href="#news"
                  className={cn(
                    "transition-colors",
                    isDark ? "hover:text-[#FDD028]" : "hover:text-[#194611]"
                  )}
                >
                  News
                </a>
              )}
              <a
                href="#security"
                className={cn(
                  "transition-colors",
                  isDark ? "hover:text-[#FDD028]" : "hover:text-[#194611]"
                )}
              >
                Governance
              </a>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className={cn(
                "inline-flex h-8.5 w-8.5 items-center justify-center rounded-xl border transition-colors cursor-pointer",
                isDark
                  ? "border-white/15 bg-white/10 text-[#FDD028] hover:bg-white/20"
                  : "border-slate-300/70 bg-white/65 text-slate-700 hover:bg-white hover:text-[#194611]"
              )}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "default" }),
                "font-semibold shadow-xs hover:shadow-md transition-all rounded-xl px-4 h-8.5 text-sm flex items-center gap-1.5 cursor-pointer",
                isDark
                  ? "bg-[#FDD028] hover:bg-[#eec01c] text-[#194611]"
                  : "bg-[#194611] hover:bg-[#13380d] text-white"
              )}
            >
              <span>Log In</span>
              <ArrowRight
                className={cn(
                  "h-3.5 w-3.5",
                  isDark ? "text-[#194611]" : "text-[#FDD028]"
                )}
              />
            </Link>
          </nav>
        </div>
      </header>

      {/* ───────────────────────────────────────────────────────────
          HERO SECTION (BALANCED BLURRED FULL-BLEED BACKGROUND)
      ──────────────────────────────────────────────────────────── */}
      <section className="relative isolate flex min-h-[100svh] items-center overflow-hidden bg-slate-900 pt-28 pb-16 sm:pt-32 sm:pb-20">
        {/* Full-bleed softly blurred hero background photo */}
        <img
          src={heroImageUrl}
          alt={heroImageAlt}
          className={cn(
            "absolute inset-0 -z-20 h-full w-full scale-[1.03] object-cover object-[70%_25%] sm:object-center blur-[3px] transition-all duration-300",
            isDark ? "brightness-[0.72]" : "brightness-95"
          )}
          loading="eager"
        />

        {/* Balanced translucent emerald-neutral gradient preserving natural brightness */}
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-0 -z-10 transition-colors duration-300",
            isDark
              ? "bg-gradient-to-r from-[#060d09]/82 via-[#0a160f]/58 to-[#060d09]/35"
              : "bg-gradient-to-r from-[#0e260b]/55 via-[#132d0f]/35 to-[#0e260b]/15"
          )}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-t from-black/30 via-transparent to-black/15"
        />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            className={cn(
              "max-w-xl rounded-3xl border p-7 sm:p-10 backdrop-blur-md shadow-2xl transition-colors duration-300",
              isDark
                ? "border-white/15 bg-slate-950/55"
                : "border-white/25 bg-slate-950/35"
            )}
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springTransition}
          >
            <h1 className="text-3xl sm:text-4xl lg:text-[2.6rem] font-bold text-white tracking-tight leading-[1.16] mb-4">
              {content.hero.title}{" "}
              <span className="text-[#FDD028]">
                {content.hero.highlight}
              </span>
            </h1>

            <p className="text-sm sm:text-base text-white/90 font-normal leading-relaxed mb-7 max-w-lg">
              {content.hero.description}
            </p>

            {/* Primary CTA Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
              <Link
                href="/login"
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "bg-[#FDD028] hover:bg-[#eec01c] text-[#194611] font-semibold shadow-lg shadow-black/20 hover:shadow-xl transition-all rounded-xl h-11 px-6 text-sm flex items-center justify-center gap-2 cursor-pointer"
                )}
              >
                <span>Log In to Platform</span>
                <ArrowRight className="h-4 w-4 text-[#194611]" />
              </Link>

              <a
                href="#how-it-works"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "border-white/35 bg-white/15 text-white hover:bg-white/25 hover:text-white backdrop-blur-sm h-11 px-5 rounded-xl font-medium text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                )}
              >
                <span>Explore System</span>
                <ChevronRight className="h-4 w-4 text-white/80" />
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────────
          HOW IT WORKS (3 MINIMALISTIC MODERN CARDS)
      ──────────────────────────────────────────────────────────── */}
      <section id="how-it-works" className="py-16 sm:py-20 bg-white dark:bg-[#0d1410] border-b border-slate-200/80 dark:border-white/10 scroll-mt-20 relative overflow-hidden transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={springTransition}
            >
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight mb-2.5 leading-snug">
                {content.how_it_works.title}{" "}
                <span className="text-[#194611] dark:text-[#4ade80]">
                  {content.how_it_works.highlight}
                </span>
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {content.how_it_works.description}
              </p>
            </motion.div>
          </div>

          <motion.div
            className={cn(
              "grid grid-cols-1 gap-6 items-stretch",
              howItWorksCards.length === 1
                ? "mx-auto max-w-md"
                : howItWorksCards.length === 2
                  ? "mx-auto max-w-4xl md:grid-cols-2"
                  : howItWorksCards.length === 4
                    ? "sm:grid-cols-2 lg:grid-cols-4"
                    : "md:grid-cols-3"
            )}
            variants={containerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-50px" }}
          >
            {howItWorksCards.map((card, index) => (
              <motion.div key={`${card.id}-${index}`} variants={itemVariants} className="h-full">
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#131d17] shadow-xs dark:shadow-black/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    {card.image_url && (
                      <img
                        src={card.image_url}
                        alt={card.image_alt}
                        className="h-full w-full object-cover object-[50%_20%] transition-transform duration-500 group-hover:scale-103"
                      />
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/15 via-transparent to-transparent" />
                  </div>

                  <div className="flex flex-1 flex-col p-5 sm:p-6">
                    <h3 className="mb-1.5 text-base sm:text-lg font-semibold leading-snug text-slate-900 dark:text-white transition-colors group-hover:text-[#194611] dark:group-hover:text-[#FDD028]">
                      {card.title}
                    </h3>
                    <p className="line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {card.description}
                    </p>
                  </div>
                </article>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {hasNews && (
        <section id="news" className="scroll-mt-20 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-[#101914] py-16 sm:py-20 transition-colors duration-300">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <h2 className="mb-2.5 text-2xl font-bold leading-snug tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                Program{" "}
                <span className="text-[#c89600] dark:text-[#FDD028]">
                  News
                </span>
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Latest updates and announcements from the clinical mentorship program.
              </p>
            </div>

            {news.length === 1 ? (
              (() => {
                const article = news[0];
                const publishedDate = new Date(article.published_at);
                const formattedDate = Number.isNaN(publishedDate.getTime())
                  ? null
                  : new Intl.DateTimeFormat(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    }).format(publishedDate);

                return (
                  <article className="mx-auto grid max-w-4xl overflow-hidden rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#15201a] shadow-xs transition-shadow hover:shadow-md md:grid-cols-12">
                    {article.cover_image_url && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 md:col-span-5 md:aspect-auto md:h-full">
                        <img
                          src={article.cover_image_url}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div
                      className={cn(
                        "flex flex-col justify-center p-6 sm:p-8",
                        article.cover_image_url ? "md:col-span-7" : "md:col-span-12 border-t-4 border-t-[#194611] dark:border-t-[#FDD028]"
                      )}
                    >
                      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {article.category && (
                          <span className="font-semibold text-[#194611] dark:text-[#FDD028]">{article.category}</span>
                        )}
                        {article.category && formattedDate && <span aria-hidden="true">•</span>}
                        {formattedDate && <time dateTime={article.published_at}>{formattedDate}</time>}
                      </div>
                      <h3 className="text-lg font-semibold leading-snug text-slate-900 dark:text-white sm:text-xl">
                        {article.title}
                      </h3>
                      {article.summary && (
                        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {article.summary}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })()
            ) : (
              <div
                className={cn(
                  "mx-auto grid grid-cols-1 gap-6 items-stretch",
                  news.length === 2 ? "max-w-4xl md:grid-cols-2" : "md:grid-cols-2 lg:grid-cols-3"
                )}
              >
                {news.map((article) => {
                  const publishedDate = new Date(article.published_at);
                  const formattedDate = Number.isNaN(publishedDate.getTime())
                    ? null
                    : new Intl.DateTimeFormat(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      }).format(publishedDate);

                  return (
                    <article
                      key={article.id}
                      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#15201a] shadow-xs transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                    >
                      {article.cover_image_url ? (
                        <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                          <img
                            src={article.cover_image_url}
                            alt=""
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-103"
                          />
                        </div>
                      ) : (
                        <div className="h-1.5 w-full bg-[#194611] dark:bg-[#FDD028]" aria-hidden="true" />
                      )}
                      <div className="flex flex-1 flex-col p-6">
                        <div className="mb-2.5 flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                          {article.category && (
                            <span className="font-semibold text-[#194611] dark:text-[#FDD028]">
                              {article.category}
                            </span>
                          )}
                          {article.category && formattedDate && <span aria-hidden="true">•</span>}
                          {formattedDate && <time dateTime={article.published_at}>{formattedDate}</time>}
                        </div>
                        <h3 className="mb-1.5 line-clamp-2 text-base sm:text-lg font-semibold leading-snug text-slate-900 dark:text-white transition-colors group-hover:text-[#194611] dark:group-hover:text-[#FDD028]">
                          {article.title}
                        </h3>
                        {article.summary && (
                          <p className="line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {article.summary}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ───────────────────────────────────────────────────────────
          ROLE-BASED ECOSYSTEM (LIGHT FROSTED GLASS MARQUEE)
      ──────────────────────────────────────────────────────────── */}
      <section
        id="roles"
        className="relative isolate scroll-mt-20 overflow-hidden border-y border-[#194611]/10 dark:border-white/10 bg-gradient-to-br from-[#eef3ec] via-[#e4ede1] to-[#f1f4ea] dark:from-[#0f1c14] dark:via-[#0b150f] dark:to-[#111b13] py-20 sm:py-24 transition-colors duration-300"
      >
        {/* Subtle blurred emerald & gold atmospheric accents echoing the Hero palette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/4 -z-10 h-80 w-80 rounded-full bg-[#194611]/12 dark:bg-[#22c55e]/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 right-1/4 -z-10 h-80 w-80 rounded-full bg-[#FDD028]/18 dark:bg-[#FDD028]/10 blur-3xl"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2 className="mb-2.5 text-2xl font-bold leading-snug tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              {content.roles.title}{" "}
              <span className="text-[#c89600] dark:text-[#FDD028]">
                {content.roles.highlight}
              </span>
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {content.roles.description}
            </p>
          </div>

          {roleCards.length > 0 ? (
            <div className="group relative overflow-hidden py-2 [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]">
              <div className="flex w-max animate-role-marquee group-hover:[animation-play-state:paused]">
                {[...roleCards, ...roleCards].map((role, index) => {
                  const isDuplicate = index >= roleCards.length;
                  return (
                    <div
                      key={`${role.id}-${index}`}
                      aria-hidden={isDuplicate}
                      className="w-[340px] shrink-0 pr-6 sm:w-[540px]"
                    >
                      <article className="flex h-[196px] sm:h-[236px] flex-row overflow-hidden rounded-2xl border border-[#194611]/12 dark:border-white/12 bg-white/90 dark:bg-[#142019]/90 shadow-xs dark:shadow-black/30 backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:border-[#194611]/30 dark:hover:border-[#FDD028]/35 hover:shadow-md">
                        <div className="relative h-full w-[42%] shrink-0 bg-slate-100 dark:bg-slate-800 sm:w-[48%]">
                          {role.image_url && (
                            <img
                              src={role.image_url}
                              alt={isDuplicate ? "" : role.image_alt}
                              className="h-full w-full object-cover object-[50%_20%]"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/10" />
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col justify-center p-4 sm:p-5">
                          <p className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#194611] dark:text-[#4ade80]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#FDD028]" aria-hidden="true" />
                            <span className="truncate">{role.label}</span>
                          </p>
                          <h3 className="mb-1.5 line-clamp-2 text-sm sm:text-base font-semibold leading-snug text-slate-900 dark:text-white">
                            {role.title}
                          </h3>
                          <p className="line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {role.description}
                          </p>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#142019]/80 p-8 text-center text-sm text-slate-600 dark:text-slate-300 backdrop-blur-md">
              Role information is not available at this time.
            </p>
          )}
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────────
          IMPACT / RECOMMENDED SECTION (ANIMATED COUNT-UP STATS)
      ──────────────────────────────────────────────────────────── */}
      <section
        id="impact"
        className="py-16 sm:py-20 bg-white dark:bg-[#0b110d] relative overflow-hidden scroll-mt-20 transition-colors duration-300"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={springTransition}
            >
              <h2 className="text-2xl sm:text-3xl font-bold text-[#194611] dark:text-white tracking-tight mb-2.5 leading-snug">
                {content.impact.title}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {content.impact.description}
              </p>
            </motion.div>
          </div>

          <motion.div
            className="mb-16 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4"
            variants={containerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-50px" }}
          >
            {content.impact.stats.map((stat, index) => {
              const StatIcon = [Building2, Award, Users, HeartHandshake][index % 4];
              return (
                <motion.div
                  key={`${stat.id}-${index}`}
                  variants={itemVariants}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#131c16] p-5 sm:p-6 text-center transition-all hover:-translate-y-1 hover:border-[#194611]/20 dark:hover:border-[#FDD028]/25 hover:shadow-md"
                >
                  <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDD028]/20 dark:bg-[#FDD028]/15 text-[#194611] dark:text-[#FDD028] ring-1 ring-[#FDD028]/40 dark:ring-[#FDD028]/30">
                    <StatIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mb-1 text-2xl font-bold text-[#194611] dark:text-white sm:text-3xl">
                    <Counter value={stat.value} suffix={stat.suffix} />
                  </p>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 sm:text-sm">{stat.label}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{stat.description}</p>
                </motion.div>
              );
            })}
          </motion.div>

          {/* ───────────────────────────────────────────────────────────
              FINAL HIGH-IMPACT LOGIN CTA BANNER (SPRING SCALE-UP REVEAL)
          ──────────────────────────────────────────────────────────── */}
          <motion.div
            className="relative rounded-3xl border border-transparent dark:border-white/10 bg-gradient-to-br from-[#194611] via-[#143d0d] to-[#0c2408] p-8 sm:p-12 text-white shadow-2xl shadow-[#194611]/25 overflow-hidden"
            initial={{ opacity: 0, scale: 0.94, y: 30 }}
            whileInView={{ opacity: 1, scale: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={springTransition}
          >
            {/* Subtle warm ambient shapes */}
            <div className="absolute top-0 right-0 w-96 h-96 bg-[#FDD028]/12 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-80 h-80 bg-white/5 rounded-full blur-2xl pointer-events-none" />

            <div className="relative z-10 max-w-2xl mx-auto text-center flex flex-col items-center">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight leading-snug mb-4">
                {content.impact.cta.title}
              </h2>

              <p className="text-sm sm:text-base text-white/80 max-w-xl mb-7 leading-relaxed font-normal">
                {content.impact.cta.description}
              </p>

              {/* Exclusive Login Button */}
              <Link
                href="/login"
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "bg-[#FDD028] hover:bg-[#eabf20] text-[#194611] font-semibold shadow-lg shadow-black/20 hover:shadow-xl transition-all rounded-xl h-11 px-7 text-sm sm:text-base flex items-center gap-2.5 cursor-pointer"
                )}
              >
                <span>{content.impact.cta.button_label}</span>
                <ArrowRight className="h-4 w-4 text-[#194611]" />
              </Link>

              <p className="text-xs text-white/60 mt-5">
                Authorized access only. Accounts are issued by designated facility administrators.
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────────
          FOOTER
      ──────────────────────────────────────────────────────────── */}
      <footer id="security" className="bg-gray-900 dark:bg-[#070b09] text-gray-300 py-6 border-t border-gray-800 dark:border-white/10 transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 pb-4 border-b border-gray-800">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-lg bg-white/95 px-2 py-0.5">
                <img
                  src="/logo.png"
                  alt="Center for Adolescent Girls Health"
                  className="h-7 w-auto object-contain"
                />
              </span>
              <span className="font-semibold text-white text-sm">CBCM Platform</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-5 text-xs sm:text-sm text-gray-400">
              <Link href="/login" className="hover:text-white transition-colors font-medium">
                Platform Login
              </Link>
              <a href="#how-it-works" className="hover:text-white transition-colors font-medium">
                How It Works
              </a>
              <a href="#roles" className="hover:text-white transition-colors font-medium">
                Roles
              </a>
              <a href="#impact" className="hover:text-white transition-colors font-medium">
                Performance Metrics
              </a>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500">
            <p>© {new Date().getFullYear()} CBCM Digital Platform • Center for Adolescent Girls Health.</p>
            <p className="text-center sm:text-right">
              Confidential Clinical Operations • Facility-Scoped Access
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
